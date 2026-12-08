import type {
  RefundClaimListFilter,
  RefundVerificationMethod,
  SalesReturnDetail,
  SalesReturnListFilter,
} from '../../sales-return-api.ts';
import type { AuthMe } from '../../types.ts';

function encodeQuery(entries: Array<[string, string | number | undefined]>): string {
  const query = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return query.toString();
}

export function salesReturnsQuery(filter: SalesReturnListFilter): string {
  return encodeQuery([
    ['locationId', filter.locationId],
    ['status', filter.status],
    ['settlementKind', filter.settlementKind],
    ['claimStatus', filter.claimStatus],
    ['limit', filter.limit],
    ['cursor', filter.cursor],
  ]);
}

export function refundClaimsQuery(filter: RefundClaimListFilter): string {
  return encodeQuery([
    ['locationId', filter.locationId],
    ['claimStatus', filter.claimStatus],
    ['settlementKind', filter.settlementKind],
    ['limit', filter.limit],
    ['cursor', filter.cursor],
  ]);
}

export type ClaimVerificationSubmission =
  | { ok: true; body: { verificationMethod: RefundVerificationMethod; verificationReference: string; reason: string } }
  | { ok: false; error: string };

export function claimVerificationSubmission(input: { verificationMethod: string; verificationReference: string; reason: string }): ClaimVerificationSubmission {
  if (!['owner_attestation', 'bank_mutation_reference', 'provider_export_reference'].includes(input.verificationMethod)) {
    return { ok: false, error: 'Pilih metode verifikasi klaim.' };
  }
  const verificationReference = input.verificationReference.trim();
  if (verificationReference === '') return { ok: false, error: 'Referensi verifikasi wajib diisi.' };
  const reason = input.reason.trim();
  if (reason === '') return { ok: false, error: 'Alasan verifikasi wajib diisi.' };
  return {
    ok: true,
    body: {
      verificationMethod: input.verificationMethod as RefundVerificationMethod,
      verificationReference,
      reason,
    },
  };
}

export type ReversalEligibility =
  | { kind: 'eligible' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'hidden' };

export function reversalEligibility(input: { detail: SalesReturnDetail; me: AuthMe }): ReversalEligibility {
  if (!input.me.permissions.includes('sales_return.reverse') || input.me.isRemote) return { kind: 'hidden' };
  if (input.detail.status === 'reversed' || input.detail.reversal !== null) {
    return { kind: 'blocked', reason: 'Retur ini sudah memiliki reversal. Riwayat tetap immutable; tidak ada edit atau hapus retur.' };
  }
  if (input.detail.claim?.status === 'verified') {
    return { kind: 'blocked', reason: 'Klaim refund sudah diverifikasi; retur tidak dapat dibalik. Gunakan koreksi/chain akuntansi yang tersedia, bukan edit atau hapus riwayat.' };
  }
  return { kind: 'eligible' };
}

export function claimVerificationEligibility(input: { claim: SalesReturnDetail['claim'] | null; me: AuthMe }): ReversalEligibility {
  if (!input.me.permissions.includes('sales_return.claim.verify') || input.me.isRemote) return { kind: 'hidden' };
  if (input.claim === null) return { kind: 'hidden' };
  if (input.claim.status !== 'unverified') {
    return { kind: 'blocked', reason: `Klaim berstatus ${input.claim.status}; verifikasi baru tidak dapat dibuat.` };
  }
  return { kind: 'eligible' };
}

export interface SalesReturnChainRow {
  key: 'sale' | 'return' | 'journal' | 'allocation' | 'claim' | 'reversal';
  label: string;
  value: string;
}

export function salesReturnChainView(detail: SalesReturnDetail): SalesReturnChainRow[] {
  return [
    { key: 'sale', label: 'Penjualan asal', value: detail.referenceSaleRef ?? '—' },
    { key: 'return', label: 'Retur', value: detail.refId },
    { key: 'journal', label: 'Jurnal posting', value: detail.journalId },
    { key: 'allocation', label: 'Alokasi refund', value: detail.refundAllocation.id },
    { key: 'claim', label: 'Klaim pembayaran eksternal', value: detail.claim === null ? 'tidak ada — settlement tunai' : `${detail.claim.claimId} — ${detail.claim.status}` },
    { key: 'reversal', label: 'Reversal', value: detail.reversal === null ? 'belum ada' : `${detail.reversal.refId} — ${detail.reversal.journalId}` },
  ];
}

export function settlementKindLabel(kind: string): string {
  return kind === 'drawer_cash_out' ? 'Tunai dari laci' : 'Klaim pembayaran eksternal';
}

export function claimStatusLabel(status: string | null): string {
  switch (status) {
    case 'unverified': return 'belum diverifikasi';
    case 'verified': return 'terverifikasi';
    case 'cancelled': return 'dibatalkan reversal';
    case null: return 'tidak ada klaim';
    default: return status;
  }
}

export function verificationMethodLabel(method: string): string {
  switch (method) {
    case 'owner_attestation': return 'Pernyataan owner';
    case 'bank_mutation_reference': return 'Referensi mutasi bank';
    case 'provider_export_reference': return 'Referensi export provider';
    default: return method;
  }
}
