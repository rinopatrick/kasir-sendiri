import { useEffect, useState, type FormEvent } from 'react';
import { humanizeApiError } from '../../auth.ts';
import { formatDateTime, rupiahAccountingMinor } from '../../format.ts';
import {
  approvalRequestFromApiError,
  getSalesReturnDetail,
  listRefundRepaymentClaims,
  listSalesReturns,
  reverseSalesReturn,
  verifyRefundRepaymentClaim,
  type RefundRepaymentClaim,
  type SalesReturnDetail,
  type SalesReturnListFilter,
  type SalesReturnListItem,
} from '../../sales-return-api.ts';
import type { AuthMe, Bank, LocationRow } from '../../types.ts';
import {
  claimStatusLabel,
  claimVerificationEligibility,
  claimVerificationSubmission,
  reversalEligibility,
  salesReturnChainView,
  settlementKindLabel,
  verificationMethodLabel,
} from './sales-return-admin-model.ts';

function bankLabel(bankId: number | null, banks: readonly Bank[]): string {
  if (bankId === null) return '—';
  return banks.find((bank) => bank.id === bankId)?.name ?? `bank ID ${bankId}`;
}

function locationLabel(locationId: number, locations: readonly LocationRow[]): string {
  return locations.find((location) => location.id === locationId)?.name ?? `lokasi ID ${locationId}`;
}

function ageLabel(createdAt: string): string {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return '—';
  const days = Math.max(0, Math.floor((Date.now() - created) / 86400000));
  return days === 0 ? 'hari ini' : `${days} hari`;
}

function approvalPayloadLines(payload: Record<string, unknown> | undefined): string {
  if (payload === undefined) return 'Payload approval tidak tersedia.';
  const amount = typeof payload.amountMinor === 'string' ? payload.amountMinor : typeof payload.refundTotalMinor === 'string' ? payload.refundTotalMinor : null;
  const ref = typeof payload.returnRefId === 'string' ? payload.returnRefId : typeof payload.referenceSaleRef === 'string' ? payload.referenceSaleRef : '—';
  return `Ref ${ref}; amount server ${amount === null ? '—' : rupiahAccountingMinor(amount)}; action ${String(payload.actionType ?? '—')}.`;
}

function ApprovalFields({ approvalId, approvalCode, disabled, onApprovalId, onApprovalCode }: {
  approvalId: string;
  approvalCode: string;
  disabled: boolean;
  onApprovalId: (value: string) => void;
  onApprovalCode: (value: string) => void;
}) {
  return <fieldset className="admin-fieldset">
    <legend>Approval exception</legend>
    <label>Approval ID<input value={approvalId} disabled={disabled} autoComplete="off" onChange={(event) => onApprovalId(event.target.value)} /></label>
    <label>Kode approval<input value={approvalCode} disabled={disabled} autoComplete="off" inputMode="numeric" onChange={(event) => onApprovalCode(event.target.value)} /></label>
  </fieldset>;
}

function SalesReturnDetailPanel({ detail, me, locations, banks, onChanged }: {
  detail: SalesReturnDetail;
  me: AuthMe;
  locations: readonly LocationRow[];
  banks: readonly Bank[];
  onChanged: () => void;
}) {
  const [verifyMethod, setVerifyMethod] = useState('bank_mutation_reference');
  const [verifyReference, setVerifyReference] = useState('');
  const [verifyReason, setVerifyReason] = useState('');
  const [verifyApprovalId, setVerifyApprovalId] = useState('');
  const [verifyApprovalCode, setVerifyApprovalCode] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyApprovalPayload, setVerifyApprovalPayload] = useState<Record<string, unknown> | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseApprovalId, setReverseApprovalId] = useState('');
  const [reverseApprovalCode, setReverseApprovalCode] = useState('');
  const [reverseBusy, setReverseBusy] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [reverseNotice, setReverseNotice] = useState<string | null>(null);
  const [reverseApprovalPayload, setReverseApprovalPayload] = useState<Record<string, unknown> | null>(null);
  const verifyEligibility = claimVerificationEligibility({ claim: detail.claim, me });
  const reverseEligibility = reversalEligibility({ detail, me });
  const hasCost = detail.inventoryCostTotalMinor !== undefined;

  async function submitVerification(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (detail.claim === null) return;
    const submission = claimVerificationSubmission({ verificationMethod: verifyMethod, verificationReference: verifyReference, reason: verifyReason });
    if (!submission.ok) { setVerifyError(submission.error); return; }
    setVerifyBusy(true); setVerifyError(null); setVerifyNotice(null);
    try {
      const result = await verifyRefundRepaymentClaim(detail.claim.claimId, {
        idempotencyKey: crypto.randomUUID(),
        ...submission.body,
        attachmentId: null,
        ...(verifyApprovalId.trim() !== '' && verifyApprovalCode.trim() !== '' ? { approval: { approvalId: verifyApprovalId.trim(), code: verifyApprovalCode.trim() } } : {}),
      }, me.csrfToken);
      setVerifyNotice(`Klaim terverifikasi. Journal verifikasi ${result.verificationJournalId}.`);
      setVerifyReference(''); setVerifyReason(''); setVerifyApprovalCode('');
      onChanged();
    } catch (err) {
      const required = approvalRequestFromApiError(err);
      if (required !== null) {
        setVerifyApprovalPayload(required.payload);
        setVerifyError('Verifikasi membutuhkan approval. Masukkan approval ID dan kode untuk payload exact yang ditampilkan.');
      } else {
        setVerifyError(humanizeApiError(err, 'Verifikasi klaim belum tersimpan.'));
      }
    } finally {
      setVerifyBusy(false);
    }
  }

  async function submitReversal(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (reverseReason.trim() === '') { setReverseError('Alasan reversal wajib diisi.'); return; }
    setReverseBusy(true); setReverseError(null); setReverseNotice(null);
    try {
      const result = await reverseSalesReturn(detail.returnId, {
        idempotencyKey: crypto.randomUUID(),
        reason: reverseReason.trim(),
        ...(reverseApprovalId.trim() !== '' && reverseApprovalCode.trim() !== '' ? { approval: { approvalId: reverseApprovalId.trim(), code: reverseApprovalCode.trim() } } : {}),
      }, me.csrfToken);
      setReverseNotice(`Reversal ${result.reversalRefId} tersimpan. Journal ${result.journalId}.`);
      setReverseReason(''); setReverseApprovalCode('');
      onChanged();
    } catch (err) {
      const required = approvalRequestFromApiError(err);
      if (required !== null) {
        setReverseApprovalPayload(required.payload);
        setReverseError('Reversal membutuhkan approval. Masukkan approval ID dan kode untuk payload exact yang ditampilkan.');
      } else {
        setReverseError(humanizeApiError(err, 'Reversal retur belum tersimpan.'));
      }
    } finally {
      setReverseBusy(false);
    }
  }

  return <aside className="admin-detail-panel" aria-labelledby="return-detail-title">
    <h2 id="return-detail-title" tabIndex={-1}>Detail retur {detail.refId}</h2>
    <p className="admin-copy">Dokumen retur immutable. Tidak ada edit atau hapus riwayat; koreksi hanya melalui reversal whole-document yang membuat chain audit/jurnal/inventory baru.</p>
    <dl className="admin-summary">
      <div><dt>Status</dt><dd>{detail.status}</dd></div>
      <div><dt>Lokasi</dt><dd>{locationLabel(detail.locationId, locations)}</dd></div>
      <div><dt>Dibuat</dt><dd>{formatDateTime(detail.createdAt)}</dd></div>
      <div><dt>Actor</dt><dd>{detail.actor.userId}</dd></div>
      <div><dt>Total refund</dt><dd><strong>{rupiahAccountingMinor(detail.refundTotalMinor)}</strong></dd></div>
      <div><dt>Settlement</dt><dd>{settlementKindLabel(detail.refundAllocation.settlementKind)}</dd></div>
      {hasCost && <div><dt>Total HPP reversal</dt><dd>{rupiahAccountingMinor(detail.inventoryCostTotalMinor as string)}</dd></div>}
    </dl>

    <section className="admin-subpanel" aria-labelledby="return-chain-title">
      <h3 id="return-chain-title">Chain dokumen</h3>
      <div className="table-scroll"><table className="dense-table small"><tbody>
        {salesReturnChainView(detail).map((row) => <tr key={row.key}><th>{row.label}</th><td><code>{row.value}</code></td></tr>)}
      </tbody></table></div>
    </section>

    <section className="admin-subpanel" aria-labelledby="return-lines-detail-title">
      <h3 id="return-lines-detail-title">Lines immutable</h3>
      <div className="table-scroll" role="region" aria-label="Daftar line retur" tabIndex={0}><table className="dense-table small">
        <thead><tr><th>Item</th><th className="num">Qty</th><th>Kondisi</th><th className="num">Refund server</th><th>Movement</th>{hasCost && <th className="num">HPP</th>}</tr></thead>
        <tbody>{detail.lines.map((line) => <tr key={line.lineId}>
          <td>Item ID {line.itemId}</td><td className="num">{line.qty}</td><td>{line.condition}</td><td className="num">{rupiahAccountingMinor(line.refundMinor)}</td><td><code>{line.inventoryMovementId ?? '—'}</code></td>{hasCost && <td className="num">{line.costReversalMinor === undefined ? '—' : rupiahAccountingMinor(line.costReversalMinor)}</td>}
        </tr>)}</tbody>
      </table></div>
    </section>

    <section className="admin-subpanel" aria-labelledby="return-claim-title">
      <h3 id="return-claim-title">Klaim pembayaran eksternal</h3>
      {detail.claim === null ? <p className="empty-state compact-empty">Tidak ada klaim; settlement refund tunai dari laci.</p> : <>
        <dl className="admin-summary">
          <div><dt>Status</dt><dd>{claimStatusLabel(detail.claim.status)}</dd></div>
          <div><dt>Nominal</dt><dd>{rupiahAccountingMinor(detail.claim.amountMinor)}</dd></div>
          <div><dt>Kanal</dt><dd>{detail.claim.channelCode}</dd></div>
          <div><dt>Bank</dt><dd>{bankLabel(detail.claim.bankId, banks)}</dd></div>
          <div><dt>Metode</dt><dd>{detail.claim.verificationMethod === null ? '—' : verificationMethodLabel(detail.claim.verificationMethod)}</dd></div>
          <div><dt>Referensi</dt><dd>{detail.claim.verificationReference ?? '—'}</dd></div>
          <div><dt>Journal verifikasi</dt><dd>{detail.claim.verificationJournalId ?? '—'}</dd></div>
        </dl>
        <p className="field-help">Attachment verification object masih reserved/future. Bukti foto atau file tidak otomatis memverifikasi klaim; method/reference/reason manual wajib.</p>
        {verifyEligibility.kind === 'eligible' && <form className="admin-form" onSubmit={submitVerification}>
          <label>Metode verifikasi<select value={verifyMethod} disabled={verifyBusy} onChange={(event) => setVerifyMethod(event.target.value)}>
            <option value="bank_mutation_reference">Referensi mutasi bank</option>
            <option value="provider_export_reference">Referensi export provider</option>
            <option value="owner_attestation">Pernyataan owner</option>
          </select></label>
          <label>Referensi verifikasi<input value={verifyReference} maxLength={500} disabled={verifyBusy} onChange={(event) => setVerifyReference(event.target.value)} required /></label>
          <label>Alasan<input value={verifyReason} maxLength={500} disabled={verifyBusy} onChange={(event) => setVerifyReason(event.target.value)} required /></label>
          {verifyApprovalPayload !== null && <>
            <p className="admin-warning">{approvalPayloadLines(verifyApprovalPayload)}</p>
            <ApprovalFields approvalId={verifyApprovalId} approvalCode={verifyApprovalCode} disabled={verifyBusy} onApprovalId={setVerifyApprovalId} onApprovalCode={setVerifyApprovalCode} />
          </>}
          <button type="submit" disabled={verifyBusy}>{verifyBusy ? 'Memverifikasi…' : 'Verifikasi klaim'}</button>
        </form>}
        {verifyEligibility.kind === 'blocked' && <p className="admin-warning" role="status">{verifyEligibility.reason}</p>}
      </>}
      {verifyNotice && <p className="success-banner" role="status">{verifyNotice}</p>}
      {verifyError && <p className="error-banner" role="alert">{verifyError}</p>}
    </section>

    <section className="admin-subpanel" aria-labelledby="return-reversal-title">
      <h3 id="return-reversal-title">Reversal whole-document</h3>
      <p className="field-help">Klaim refund sudah diverifikasi tidak dapat dibalik langsung; gunakan koreksi/chain akuntansi yang tersedia, bukan edit atau hapus riwayat.</p>
      {detail.reversal !== null && <dl className="admin-summary">
        <div><dt>Reversal</dt><dd>{detail.reversal.refId}</dd></div>
        <div><dt>Journal reversal</dt><dd>{detail.reversal.journalId}</dd></div>
        <div><dt>Alasan</dt><dd>{detail.reversal.reason}</dd></div>
      </dl>}
      {reverseEligibility.kind === 'blocked' && <p className="admin-warning" role="status">{reverseEligibility.reason}</p>}
      {reverseEligibility.kind === 'eligible' && <form className="admin-form" onSubmit={submitReversal}>
        <p className="admin-warning">Reversal membatalkan seluruh retur lewat dokumen inverse baru. Ini bukan edit dan bukan hapus; chain asal tetap ada.</p>
        <label>Alasan reversal<input value={reverseReason} maxLength={500} disabled={reverseBusy} onChange={(event) => setReverseReason(event.target.value)} required /></label>
        {reverseApprovalPayload !== null && <>
          <p className="admin-warning">{approvalPayloadLines(reverseApprovalPayload)}</p>
          <ApprovalFields approvalId={reverseApprovalId} approvalCode={reverseApprovalCode} disabled={reverseBusy} onApprovalId={setReverseApprovalId} onApprovalCode={setReverseApprovalCode} />
        </>}
        <button type="submit" disabled={reverseBusy}>{reverseBusy ? 'Membalik retur…' : 'Balikkan retur'}</button>
      </form>}
      {reverseNotice && <p className="success-banner" role="status">{reverseNotice}</p>}
      {reverseError && <p className="error-banner" role="alert">{reverseError}</p>}
    </section>
  </aside>;
}

export function SalesReturnsScreen({ me, locations, banks = [] }: { me: AuthMe; locations: readonly LocationRow[]; banks?: readonly Bank[] }) {
  const [tab, setTab] = useState<'returns' | 'claims'>('returns');
  const [locationFilter, setLocationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [settlementFilter, setSettlementFilter] = useState('');
  const [claimStatusFilter, setClaimStatusFilter] = useState('');
  const [rows, setRows] = useState<SalesReturnListItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadGeneration, setReloadGeneration] = useState(0);
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SalesReturnDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [claims, setClaims] = useState<RefundRepaymentClaim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState<string | null>(null);

  const parsedLocation = locationFilter === '' ? undefined : Number.parseInt(locationFilter, 10);
  const returnFilter: SalesReturnListFilter = {
    ...(parsedLocation !== undefined && Number.isSafeInteger(parsedLocation) ? { locationId: parsedLocation } : {}),
    ...(statusFilter === 'posted' || statusFilter === 'reversed' ? { status: statusFilter } : {}),
    ...(settlementFilter === 'drawer_cash_out' || settlementFilter === 'external_repayment_claim' ? { settlementKind: settlementFilter } : {}),
    ...(claimStatusFilter === 'unverified' || claimStatusFilter === 'verified' || claimStatusFilter === 'cancelled' || claimStatusFilter === 'none' ? { claimStatus: claimStatusFilter } : {}),
    limit: 50,
  };

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setListLoading(true); setListError(null);
      try {
        const page = await listSalesReturns(returnFilter);
        if (cancelled) return;
        setRows(page.items);
        setSelectedReturnId((current) => current !== null && page.items.some((row) => row.returnId === current) ? current : page.items[0]?.returnId ?? null);
      } catch (err) {
        if (!cancelled) setListError(humanizeApiError(err, 'Gagal memuat daftar retur.'));
      } finally {
        if (!cancelled) setListLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [locationFilter, statusFilter, settlementFilter, claimStatusFilter, reloadGeneration]);

  useEffect(() => {
    if (selectedReturnId === null) { setDetail(null); return; }
    let cancelled = false;
    async function load(): Promise<void> {
      setDetailLoading(true); setDetailError(null);
      try {
        const next = await getSalesReturnDetail(selectedReturnId as string);
        if (!cancelled) setDetail(next);
      } catch (err) {
        if (!cancelled) { setDetail(null); setDetailError(humanizeApiError(err, 'Gagal memuat detail retur.')); }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [selectedReturnId, reloadGeneration]);

  useEffect(() => {
    if (tab !== 'claims') return;
    let cancelled = false;
    async function load(): Promise<void> {
      setClaimsLoading(true); setClaimsError(null);
      try {
        const page = await listRefundRepaymentClaims({ ...(parsedLocation !== undefined ? { locationId: parsedLocation } : {}), claimStatus: 'unverified', limit: 50 });
        if (!cancelled) setClaims(page.items);
      } catch (err) {
        if (!cancelled) setClaimsError(humanizeApiError(err, 'Gagal memuat klaim refund.'));
      } finally {
        if (!cancelled) setClaimsLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [tab, locationFilter, reloadGeneration]);

  function reloadAll(): void {
    setReloadGeneration((generation) => generation + 1);
  }

  if (!me.permissions.includes('sales_return.claim.read')) {
    return <section className="module-screen admin-screen"><h1>Retur & klaim refund</h1><p className="empty-state">Akun ini tidak punya izin membaca retur.</p></section>;
  }

  return <section className="module-screen admin-screen" aria-labelledby="sales-returns-title">
    <div className="admin-section-heading"><div><h1 id="sales-returns-title">Retur & klaim refund</h1><p className="admin-copy">Review evidence chain, verifikasi klaim non-tunai, dan reversal whole-document. Riwayat immutable: tidak ada edit atau hapus retur.</p></div>
      <div className="accounting-tabs" role="tablist" aria-label="Area retur"><button type="button" role="tab" aria-selected={tab === 'returns'} onClick={() => setTab('returns')}>Retur</button><button type="button" role="tab" aria-selected={tab === 'claims'} onClick={() => setTab('claims')}>Klaim terbuka</button></div>
    </div>
    <form className="accounting-filter return-admin-filter" onSubmit={(event) => { event.preventDefault(); reloadAll(); }}>
      <label>Lokasi<select value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)}><option value="">Semua scope</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      {tab === 'returns' && <>
        <label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">Semua</option><option value="posted">posted</option><option value="reversed">reversed</option></select></label>
        <label>Settlement<select value={settlementFilter} onChange={(event) => setSettlementFilter(event.target.value)}><option value="">Semua</option><option value="drawer_cash_out">tunai laci</option><option value="external_repayment_claim">klaim eksternal</option></select></label>
        <label>Klaim<select value={claimStatusFilter} onChange={(event) => setClaimStatusFilter(event.target.value)}><option value="">Semua</option><option value="unverified">unverified</option><option value="verified">verified</option><option value="cancelled">cancelled</option><option value="none">tanpa klaim</option></select></label>
      </>}
      <button type="submit">Terapkan filter</button>
    </form>

    {tab === 'returns' && <div className="admin-layout">
      <section className="admin-list-panel" aria-labelledby="return-list-title">
        <div className="admin-section-heading"><h2 id="return-list-title">Daftar retur</h2>{listLoading && <p className="loading" role="status">Memuat retur…</p>}</div>
        {listError && <p className="error-banner" role="alert">{listError}</p>}
        {!listLoading && rows.length === 0 && <p className="empty-state">Tidak ada retur pada filter ini.</p>}
        {rows.length > 0 && <div className="table-scroll" role="region" aria-label="Daftar retur penjualan" tabIndex={0}><table className="dense-table small">
          <thead><tr><th>Retur</th><th>Struk asal</th><th>Status</th><th>Settlement</th><th>Klaim</th><th className="num">Refund</th><th>Dibuat</th><th>Aksi</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.returnId} className={row.returnId === selectedReturnId ? 'admin-row-selected' : undefined}>
            <td><code>{row.refId}</code></td><td>{row.referenceSaleRef ?? '—'}</td><td>{row.status}</td><td>{settlementKindLabel(row.settlementKind)}</td><td>{claimStatusLabel(row.claimStatus)}</td><td className="num strong">{rupiahAccountingMinor(row.refundTotalMinor)}</td><td>{formatDateTime(row.createdAt)}</td><td><button type="button" onClick={() => setSelectedReturnId(row.returnId)}>Lihat chain</button></td>
          </tr>)}</tbody>
        </table></div>}
      </section>
      {detailLoading && <aside className="admin-detail-panel"><p className="loading" role="status">Memuat detail retur…</p></aside>}
      {detailError && <aside className="admin-detail-panel"><p className="error-banner" role="alert">{detailError}</p></aside>}
      {!detailLoading && detail === null && detailError === null && <aside className="admin-detail-panel"><p className="empty-state">Pilih retur untuk melihat chain dan reversal status.</p></aside>}
      {!detailLoading && detail !== null && <SalesReturnDetailPanel key={detail.returnId} detail={detail} me={me} locations={locations} banks={banks} onChanged={reloadAll} />}
    </div>}

    {tab === 'claims' && <section className="admin-list-panel" aria-labelledby="claims-title">
      <div className="admin-section-heading"><h2 id="claims-title">Klaim refund non-tunai terbuka</h2>{claimsLoading && <p className="loading" role="status">Memuat klaim…</p>}</div>
      {claimsError && <p className="error-banner" role="alert">{claimsError}</p>}
      {!claimsLoading && claims.length === 0 && <p className="empty-state">Tidak ada klaim refund non-tunai terbuka.</p>}
      {claims.length > 0 && <div className="table-scroll" role="region" aria-label="Daftar klaim refund terbuka" tabIndex={0}><table className="dense-table small">
        <thead><tr><th>Klaim</th><th>Retur</th><th>Lokasi</th><th>Kanal</th><th>Bank</th><th>Umur</th><th className="num">Nominal</th><th>Dibuat</th><th>Aksi</th></tr></thead>
        <tbody>{claims.map((claim) => <tr key={claim.claimId}>
          <td><code>{claim.claimId}</code></td><td><code>{claim.returnRefId}</code></td><td>{locationLabel(claim.locationId, locations)}</td><td>{claim.channelCode}</td><td>{bankLabel(claim.bankId, banks)}</td><td>{ageLabel(claim.createdAt)}</td><td className="num strong">{rupiahAccountingMinor(claim.amountMinor)}</td><td>{formatDateTime(claim.createdAt)}</td>
          <td><button type="button" onClick={() => { setSelectedReturnId(claim.returnId); setTab('returns'); }}>Review & verifikasi</button></td>
        </tr>)}</tbody>
      </table></div>}
    </section>}
  </section>;
}
