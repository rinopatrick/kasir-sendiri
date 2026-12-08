import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimVerificationSubmission,
  refundClaimsQuery,
  reversalEligibility,
  salesReturnChainView,
  salesReturnsQuery,
} from '../src/client/screens/admin/sales-return-admin-model.ts';
import type { RefundRepaymentClaim, SalesReturnDetail, SalesReturnListItem } from '../src/client/sales-return-api.ts';
import type { AuthMe } from '../src/client/types.ts';
import { readFileSync } from 'node:fs';

const me: AuthMe = {
  userId: 'u', username: 'u', displayName: 'u', mustChangePassword: false,
  roles: [], permissions: ['sales_return.read', 'sales_return.reverse', 'sales_return.claim.verify'], deviceId: 'd', deviceType: 'backoffice', locationId: null,
  locationScopeMode: 'all', locationScopeIds: [], isRemote: false, csrfToken: 'csrf',
};

const listItem: SalesReturnListItem = {
  returnId: 'srt_12345678', refId: '1/RJ/LOC/1226', referenceSaleRef: '1/JL/LOC/1226', locationId: 1, cashSessionId: 7,
  status: 'posted', reasonCategory: 'defective', reasonNote: 'rusak', refundTotalMinor: '120000',
  settlementKind: 'external_repayment_claim', refundAllocationId: 'rfa_12345678', claimId: 'rfc_12345678', claimStatus: 'unverified',
  reversalId: null, reversalRefId: null, actor: { userId: 'cashier', deviceId: 'counter' }, createdAt: '2026-12-02T04:32:41.000Z',
};

const unverifiedClaim: RefundRepaymentClaim = {
  claimId: 'rfc_12345678', refundAllocationId: 'rfa_12345678', returnId: listItem.returnId, returnRefId: listItem.refId,
  locationId: 1, status: 'unverified', amountMinor: '120000', channelCode: 'qris', bankId: 1, settlementKind: 'external_repayment_claim',
  verificationMethod: null, verificationReference: null, verificationReason: null, verifiedByUserId: null, verifiedAt: null,
  verificationJournalId: null, cancelledByUserId: null, cancelledAt: null, cancellationReason: null,
  createdAt: listItem.createdAt, updatedAt: listItem.createdAt,
};

const detail: SalesReturnDetail = {
  returnId: listItem.returnId, refId: listItem.refId, status: 'posted', receiptMode: 'anchored', referenceSaleRef: listItem.referenceSaleRef,
  locationId: 1, cashSessionId: 7, reasonCategory: 'defective', reasonNote: 'rusak', refundTotalMinor: '120000', journalId: 'jrn_1', approvalId: null,
  createdAt: listItem.createdAt, actor: listItem.actor,
  lines: [{ lineId: 'srl_1', lineNo: 1, originalMovementId: 123, itemId: 45, qty: '1.000000', unitPriceText: '1200.00', discountPercentText: '0.000000', grossReversalMinor: '120000', discountReversalMinor: '0', refundMinor: '120000', condition: 'damaged', inventoryMovementId: 55, inspectionNote: 'retak' }],
  refundAllocation: { id: 'rfa_12345678', allocationNo: 1, originalPaymentAllocationId: 10, channelCode: 'qris', bankId: 1, amountMinor: '120000', custodySnapshot: 'bank', affectsCashDrawerSnapshot: false, settlementKind: 'external_repayment_claim', cashSessionId: null, journalId: 'jrn_1', createdAt: listItem.createdAt },
  claim: unverifiedClaim,
  reversal: null,
};

test('admin list queries are exact, additive, and omit blank filters', () => {
  assert.equal(salesReturnsQuery({ status: 'posted', settlementKind: 'external_repayment_claim', claimStatus: 'unverified', locationId: 2, limit: 50, cursor: 'cursor-1' }), 'locationId=2&status=posted&settlementKind=external_repayment_claim&claimStatus=unverified&limit=50&cursor=cursor-1');
  assert.equal(salesReturnsQuery({}), '');
  assert.equal(refundClaimsQuery({ claimStatus: 'unverified', locationId: 1 }), 'locationId=1&claimStatus=unverified');
});

test('claim verification validation requires method, reference, and reason before mutation', () => {
  assert.deepEqual(claimVerificationSubmission({ verificationMethod: '', verificationReference: 'mutasi', reason: 'cek' }), { ok: false, error: 'Pilih metode verifikasi klaim.' });
  assert.deepEqual(claimVerificationSubmission({ verificationMethod: 'bank_mutation_reference', verificationReference: ' ', reason: 'cek' }), { ok: false, error: 'Referensi verifikasi wajib diisi.' });
  assert.deepEqual(claimVerificationSubmission({ verificationMethod: 'bank_mutation_reference', verificationReference: 'mutasi 2 Des', reason: ' ' }), { ok: false, error: 'Alasan verifikasi wajib diisi.' });
  assert.deepEqual(claimVerificationSubmission({ verificationMethod: 'bank_mutation_reference', verificationReference: 'mutasi 2 Des', reason: 'owner memeriksa mutasi' }), {
    ok: true,
    body: { verificationMethod: 'bank_mutation_reference', verificationReference: 'mutasi 2 Des', reason: 'owner memeriksa mutasi' },
  });
});

test('verified claims block reversal with explanation; local permissioned actors can reverse posted returns', () => {
  assert.deepEqual(reversalEligibility({ detail, me }), { kind: 'eligible' });
  const verified: SalesReturnDetail = { ...detail, claim: { ...unverifiedClaim, status: 'verified' } };
  assert.deepEqual(reversalEligibility({ detail: verified, me }), { kind: 'blocked', reason: 'Klaim refund sudah diverifikasi; retur tidak dapat dibalik. Gunakan koreksi/chain akuntansi yang tersedia, bukan edit atau hapus riwayat.' });
  assert.deepEqual(reversalEligibility({ detail, me: { ...me, isRemote: true } }), { kind: 'hidden' });
  assert.deepEqual(reversalEligibility({ detail, me: { ...me, permissions: ['sales_return.read'] } }), { kind: 'hidden' });
});

test('chain view exposes sale-return-allocation-claim-reversal facts without manufacturing edit/delete affordances', () => {
  assert.deepEqual(salesReturnChainView(detail), [
    { key: 'sale', label: 'Penjualan asal', value: '1/JL/LOC/1226' },
    { key: 'return', label: 'Retur', value: '1/RJ/LOC/1226' },
    { key: 'journal', label: 'Jurnal posting', value: 'jrn_1' },
    { key: 'allocation', label: 'Alokasi refund', value: 'rfa_12345678' },
    { key: 'claim', label: 'Klaim pembayaran eksternal', value: 'rfc_12345678 — unverified' },
    { key: 'reversal', label: 'Reversal', value: 'belum ada' },
  ]);
});


test('admin refund screen wiring exposes list-detail-claims verification and reversal without edit/delete', () => {
  const app = String(readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8'));
  const auth = String(readFileSync(new URL('../src/client/auth.ts', import.meta.url), 'utf8'));
  const screen = String(readFileSync(new URL('../src/client/screens/admin/SalesReturnsScreen.tsx', import.meta.url), 'utf8'));
  assert.ok(auth.includes("'#/admin/retur'"), 'admin retur hash module must be registered additively');
  assert.ok(app.includes("activeRoute === '#/admin/retur' && <SalesReturnsScreen"), 'admin retur screen must be routed');
  assert.match(screen, /Tidak ada retur pada filter ini\./);
  assert.match(screen, /Tidak ada klaim refund non-tunai terbuka\./);
  assert.match(screen, /Memverifikasi…/);
  assert.match(screen, /Klaim refund sudah diverifikasi/);
  assert.match(screen, /role="status"/);
  assert.match(screen, /role="alert"/);
  assert.match(screen, /reversal/i);
  assert.match(screen, /<SalesReturnDetailPanel key=\{detail\.returnId\}/, 'detail form state must reset when the selected return changes');
  assert.match(screen, /tidak ada edit atau hapus/i);
  assert.doesNotMatch(screen, /Hapus retur|Edit retur/);
});
