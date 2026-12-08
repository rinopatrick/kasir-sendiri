import { useRef, useState, type FormEvent } from 'react';
import { humanizeApiError } from '../auth.ts';
import { formatDateTime, rupiahExactMinor } from '../format.ts';
import { defaultWorkingLocationId, operableLocations, workingLocationId } from '../locations.ts';
import {
  approvalRequestFromApiError,
  createSalesReturn,
  getReturnableSale,
  requestSalesReturnApproval,
  type CreateSalesReturnResult,
  type ReturnableSaleLine,
  type ReturnableSaleReadModel,
  type SalesReturnApprovalRequest,
} from '../sales-return-api.ts';
import type { AuthMe, Bootstrap } from '../types.ts';
import {
  buildCreateSalesReturnBody,
  createReturnWorkflow,
  normalizeReturnQtyInput,
  reasonCategoryLabel,
  returnLineErrors,
  selectedReturnLines,
  settlementOptionsForSale,
  settlementSubmitBlockReason,
  type ReturnLineDraft,
  type ReturnSettlementOption,
  type SalesReturnWorkflowState,
} from './sales-return-model.ts';

const emptyDraft: ReturnLineDraft = { qty: '', condition: 'sellable', inspectionNote: '', selected: false };

function eligibilityReasonLabel(reason: string): string {
  const labels: Record<string, string> = {
    sale_already_inventory_reversed: 'inventory penjualan asal sudah pernah dibalik secara legacy',
    legacy_inventory_reversed_sale: 'inventory penjualan asal sudah pernah dibalik secara legacy',
    legacy_precision_unsupported: 'evidence lama tidak exact sehingga retur ditolak demi kebenaran uang/qty',
    missing_cost_evidence: 'evidence biaya sellable belum lengkap',
    missing_sellable_cost_evidence: 'evidence biaya sellable belum lengkap',
    unsupported_taxed_sale: 'penjualan berpajak belum didukung retur V1',
    unsupported_financed_sale: 'penjualan kredit/piutang belum didukung retur V1',
    unsupported_composite_sale_shape: 'bentuk bundle/komposit belum didukung retur V1',
    unsupported_legacy_evidence: 'evidence penjualan lama tidak konsisten exact',
    missing_sale_journal: 'jurnal penjualan asal tidak ditemukan',
    payment_allocation_sum_mismatch: 'jumlah alokasi pembayaran asal tidak konsisten',
    change_invariant_mismatch: 'invariant kembalian penjualan asal tidak konsisten',
    return_qty_exhausted: 'seluruh qty item sudah diretur',
    location_scope_mismatch: 'lokasi struk berada di luar scope akun',
  };
  return labels[reason] ?? reason.replaceAll('_', ' ');
}

function itemLabel(line: ReturnableSaleLine, bootstrap: Bootstrap): string {
  if (line.sku !== undefined || line.name !== undefined) return `${line.sku ?? ''} ${line.name ?? ''}`.trim();
  const item = bootstrap.items.find((candidate) => candidate.id === line.itemId);
  return item === undefined ? `Item ID ${line.itemId}` : `${item.sku} — ${item.name}`;
}

function payloadText(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === 'string' ? value : null;
}

function ApprovalDialog({ approvalRequest, approvalId, approvalCode, busy, error, notice, onApprovalId, onApprovalCode, onRequest, onSubmit, onCancel }: {
  approvalRequest: SalesReturnApprovalRequest;
  approvalId: string;
  approvalCode: string;
  busy: boolean;
  error: string | null;
  notice: string | null;
  onApprovalId: (value: string) => void;
  onApprovalCode: (value: string) => void;
  onRequest: () => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const payload = approvalRequest.payload;
  const lines = Array.isArray(payload.lines) ? payload.lines as Array<Record<string, unknown>> : [];
  const refundTotal = payloadText(payload, 'refundTotalMinor');
  return <div className="return-approval-backdrop">
    <section className="return-approval-dialog" role="dialog" aria-modal="true" aria-labelledby="return-approval-title">
      <h2 id="return-approval-title">Approval retur diperlukan</h2>
      <p className="admin-copy">Server menolak posting langsung dan mengembalikan payload exact ini. Approver harus menyetujui payload yang sama; kode approval tidak pernah disimpan sebagai bagian retur.</p>
      <dl className="admin-summary">
        <div><dt>Struk asal</dt><dd>{payloadText(payload, 'referenceSaleRef') ?? '—'}</dd></div>
        <div><dt>Lokasi</dt><dd>{String(payload.locationId ?? '—')}</dd></div>
        <div><dt>Sesi laci</dt><dd>{String(payload.cashSessionId ?? '—')}</dd></div>
        <div><dt>Total refund server</dt><dd>{refundTotal === null ? '—' : rupiahExactMinor(refundTotal)}</dd></div>
        <div><dt>Alasan</dt><dd>{approvalRequest.reason}</dd></div>
      </dl>
      <div className="table-scroll"><table className="dense-table small">
        <thead><tr><th>Movement</th><th className="num">Qty</th><th>Kondisi</th><th>Catatan inspeksi</th></tr></thead>
        <tbody>{lines.map((line, index) => <tr key={`${String(line.originalMovementId)}-${index}`}>
          <td><code>{String(line.originalMovementId ?? '—')}</code></td>
          <td className="num">{String(line.qty ?? '—')}</td>
          <td>{String(line.condition ?? '—')}</td>
          <td>{String(line.inspectionNote ?? '—')}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="field-help">Settlement: <code>{String((payload.refund as Record<string, unknown> | undefined)?.channelCode ?? '—')}</code>. Total di atas berasal dari payload server, bukan hitungan browser.</p>
      {notice && <p className="success-banner" role="status">{notice}</p>}
      {error && <p className="error-banner" role="alert">{error}</p>}
      <div className="admin-button-row">
        <button type="button" disabled={busy} onClick={onRequest}>Buat permintaan approval</button>
        <button type="button" disabled={busy} onClick={onCancel}>Kembali ke isian</button>
      </div>
      <label>Approval ID<input value={approvalId} disabled={busy} onChange={(event) => onApprovalId(event.target.value)} autoComplete="off" /></label>
      <label>Kode approval<input value={approvalCode} disabled={busy} onChange={(event) => onApprovalCode(event.target.value)} autoComplete="off" inputMode="numeric" /></label>
      <button type="button" disabled={busy || approvalId.trim() === '' || approvalCode.trim() === ''} onClick={onSubmit}>{busy ? 'Menyimpan retur…' : 'Simpan retur dengan approval'}</button>
    </section>
  </div>;
}

export function SalesReturnScreen({ bootstrap, onPosted, me }: { bootstrap: Bootstrap; onPosted: () => void; me: AuthMe }) {
  const [preferredLocationId, setPreferredLocationId] = useState<number | null>(() => defaultWorkingLocationId(me, bootstrap.locations, bootstrap.accessibleLocationIds));
  const [referenceInput, setReferenceInput] = useState('');
  const [workflow, setWorkflow] = useState<SalesReturnWorkflowState>({ status: 'idle' });
  const [saleRead, setSaleRead] = useState<ReturnableSaleReadModel | null>(null);
  const [lineDrafts, setLineDrafts] = useState<Record<number, ReturnLineDraft>>({});
  const [settlementKey, setSettlementKey] = useState('');
  const [reasonCategory, setReasonCategory] = useState<'customer_changed_mind' | 'defective' | 'wrong_item' | 'pricing_error' | 'expired' | 'other'>('defective');
  const [reasonNote, setReasonNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateSalesReturnResult | null>(null);
  const [approvalRequest, setApprovalRequest] = useState<SalesReturnApprovalRequest | null>(null);
  const [approvalId, setApprovalId] = useState('');
  const [approvalCode, setApprovalCode] = useState('');
  const [approvalNotice, setApprovalNotice] = useState<string | null>(null);
  const idempotencyKey = useRef(crypto.randomUUID());
  const postingInFlight = useRef(false);
  const operable = operableLocations(bootstrap.locations, bootstrap.accessibleLocationIds);
  const activeLocationId = workingLocationId(preferredLocationId, me, bootstrap.locations, bootstrap.accessibleLocationIds);
  const operativeLocationId = saleRead?.sale.locationId ?? activeLocationId;
  const session = operativeLocationId === null ? null : (bootstrap.openDrawerSessions ?? []).find((candidate) => candidate.locationId === operativeLocationId) ?? null;
  const settlementOptions = saleRead === null ? [] : settlementOptionsForSale(saleRead.sale);
  const settlement = settlementOptions.find((option) => option.key === settlementKey) ?? settlementOptions[0] ?? null;
  const lineErrors = saleRead === null ? {} : returnLineErrors(saleRead.lines, lineDrafts);
  const selectedLines = saleRead === null ? [] : selectedReturnLines(saleRead.lines, lineDrafts);
  const saleBlocked = saleRead !== null && saleRead.sale.eligibility.status !== 'eligible';
  const settlementBlock = settlementSubmitBlockReason({ settlement, hasOpenCashSession: session !== null });
  const busy = workflow.status === 'posting' || workflow.status === 'loadingSale';
  const canCreate = me.permissions.includes('sales_return.create');

  if (!canCreate) {
    return <section className="module-screen"><h1>Retur Penjualan</h1><p className="empty-state">Akun ini tidak punya izin membuat retur.</p></section>;
  }

  function draftFor(line: ReturnableSaleLine): ReturnLineDraft {
    return lineDrafts[line.originalMovementId] ?? emptyDraft;
  }
  function patchDraft(line: ReturnableSaleLine, patch: Partial<ReturnLineDraft>): void {
    setLineDrafts((current) => ({ ...current, [line.originalMovementId]: { ...emptyDraft, ...current[line.originalMovementId], ...patch } }));
  }

  async function lookupSale(event: FormEvent): Promise<void> {
    event.preventDefault();
    const refId = referenceInput.trim();
    if (refId === '') { setError('Masukkan nomor struk dulu.'); return; }
    setWorkflow((current) => createReturnWorkflow(current, { type: 'lookup' }));
    setError(null); setResult(null); setApprovalRequest(null); setApprovalNotice(null);
    try {
      const read = await getReturnableSale(refId);
      setSaleRead(read);
      setLineDrafts({});
      setSettlementKey(settlementOptionsForSale(read.sale)[0]?.key ?? '');
      setWorkflow((current) => createReturnWorkflow(current, { type: 'saleLoaded' }));
    } catch (err) {
      setSaleRead(null);
      setWorkflow((current) => createReturnWorkflow(current, { type: 'failed' }));
      setError(humanizeApiError(err, 'Struk tidak dapat dimuat.'));
    }
  }

  async function requestApproval(): Promise<void> {
    if (approvalRequest === null) return;
    setError(null); setApprovalNotice(null);
    try {
      const response = await requestSalesReturnApproval(approvalRequest, me.csrfToken);
      setApprovalId(response.approval.id);
      setApprovalNotice(`Permintaan approval ${response.approval.id} dibuat. Minta approver memutuskan payload exact ini, lalu masukkan kode sekali tampil.`);
    } catch (err) {
      setError(humanizeApiError(err, 'Permintaan approval belum dapat dibuat. Approver tetap harus memakai payload exact yang tampil.'));
    }
  }

  async function submitReturn(): Promise<void> {
    if (saleRead === null || settlement === null || postingInFlight.current || workflow.status === 'success') return;
    if (saleBlocked) { setError('Struk tidak eligible untuk retur. Periksa alasan pada ringkasan struk.'); return; }
    if (Object.keys(lineErrors).length > 0 || selectedLines.length === 0) { setError(lineErrors.form ?? 'Periksa qty item retur yang ditandai.'); return; }
    if (settlementBlock !== null) { setError(settlementBlock); return; }
    if (reasonNote.trim() === '') { setError('Catatan alasan retur wajib diisi.'); return; }
    if (workflow.status === 'approvalRequired' && (approvalId.trim() === '' || approvalCode.trim() === '')) { setError('Approval ID dan kode approval wajib diisi.'); return; }
    postingInFlight.current = true;
    setWorkflow((current) => createReturnWorkflow(current, { type: 'submit' }));
    setError(null); setApprovalNotice(null);
    try {
      const body = buildCreateSalesReturnBody({
        idempotencyKey: idempotencyKey.current,
        sale: saleRead,
        ...(session !== null ? { cashSessionId: session.sessionId } : {}),
        reasonCategory,
        reasonNote: reasonNote.trim(),
        lines: selectedLines,
        settlement,
        ...(approvalId.trim() !== '' && approvalCode.trim() !== '' ? { approval: { approvalId: approvalId.trim(), code: approvalCode.trim() } } : {}),
      });
      const created = await createSalesReturn(body, me.csrfToken);
      setResult(created);
      setWorkflow((current) => createReturnWorkflow(current, { type: 'succeeded' }));
      setApprovalRequest(null);
      onPosted();
    } catch (err) {
      const required = approvalRequestFromApiError(err);
      if (required !== null) {
        setApprovalRequest(required);
        setWorkflow((current) => createReturnWorkflow(current, { type: 'approvalRequired' }));
        setError(null);
      } else {
        setWorkflow((current) => createReturnWorkflow(current, { type: approvalRequest === null ? 'failed' : 'approvalFailed' }));
        setError(humanizeApiError(err, 'Retur belum tersimpan. Periksa isian, lalu coba lagi.'));
      }
    } finally {
      postingInFlight.current = false;
    }
  }

  function startNewReturn(): void {
    idempotencyKey.current = crypto.randomUUID();
    setWorkflow((current) => createReturnWorkflow(current, { type: 'reset' }));
    setReferenceInput(''); setSaleRead(null); setLineDrafts({}); setSettlementKey(''); setReasonNote('');
    setError(null); setResult(null); setApprovalRequest(null); setApprovalId(''); setApprovalCode(''); setApprovalNotice(null);
  }

  const submitDisabled = busy || workflow.status === 'success' || saleRead === null || saleBlocked || Object.keys(lineErrors).length > 0 || selectedLines.length === 0 || settlementBlock !== null || reasonNote.trim() === '';

  return <section className="module-screen return-screen" aria-labelledby="sales-return-title">
    <div>
      <h1 id="sales-return-title">Retur Penjualan</h1>
      <p className="admin-copy">Retur adalah dokumen immutable. Kesalahan operasional dikoreksi lewat reversal berjenjang, tidak ada edit atau hapus riwayat retur.</p>
    </div>
    <form className="scan-form return-lookup-form" onSubmit={lookupSale}>
      <label>Nomor struk<input value={referenceInput} onChange={(event) => setReferenceInput(event.target.value)} placeholder="contoh 1/JL/LOC/1226" disabled={busy} /></label>
      <label>Lokasi kerja<select value={activeLocationId ?? ''} disabled={busy || operable.length === 0} onChange={(event) => setPreferredLocationId(event.target.value === '' ? null : Number.parseInt(event.target.value, 10))}>
        {operable.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
      </select></label>
      <button type="submit" disabled={busy}>{workflow.status === 'loadingSale' ? 'Memuat struk…' : 'Cari struk'}</button>
    </form>
    {workflow.status === 'idle' && <p className="empty-state">Masukkan atau scan nomor struk untuk memulai retur.</p>}
    {workflow.status === 'loadingSale' && <p className="loading" role="status">Memuat struk…</p>}
    {error && workflow.status !== 'approvalRequired' && <p className="error-banner" role="alert">{error}</p>}

    {saleRead !== null && workflow.status !== 'success' && <div className="return-workspace">
      <section className="return-lines-panel" aria-labelledby="return-lines-title">
        <h2 id="return-lines-title">Item struk {saleRead.sale.refId}</h2>
        <dl className="admin-summary">
          <div><dt>Tanggal struk</dt><dd>{formatDateTime(saleRead.sale.createdAt)}</dd></div>
          <div><dt>Total struk</dt><dd>{rupiahExactMinor(saleRead.sale.totalMinor)}</dd></div>
          <div><dt>Total dibayar</dt><dd>{rupiahExactMinor(saleRead.sale.totalPaidMinor)}</dd></div>
          <div><dt>Lokasi struk</dt><dd>{saleRead.sale.locationId}</dd></div>
        </dl>
        {saleBlocked && <div className="error-banner" role="alert">
          Struk tidak eligible untuk retur: {saleRead.sale.eligibility.reasons.map(eligibilityReasonLabel).join('; ')}. Input diblokir agar tidak mengirim transaksi yang pasti gagal.
        </div>}
        <div className="table-scroll" role="region" aria-label="Daftar item yang dapat diretur" tabIndex={0}><table className="dense-table">
          <thead><tr><th>Pilih</th><th>Item</th><th className="num">Qty struk</th><th className="num">Sudah retur</th><th className="num">Sisa</th><th>Qty retur</th><th>Kondisi</th><th>Inspeksi</th></tr></thead>
          <tbody>{saleRead.lines.map((line) => {
            const draft = draftFor(line);
            const disabled = busy || saleBlocked || line.eligibility.status !== 'eligible';
            const lineError = lineErrors[line.originalMovementId];
            return <tr key={line.originalMovementId}>
              <td><input type="checkbox" aria-label={`Pilih ${itemLabel(line, bootstrap)}`} checked={draft.selected} disabled={disabled} onChange={(event) => patchDraft(line, { selected: event.target.checked, qty: event.target.checked && draft.qty === '' ? line.remainingQty : draft.qty })} /></td>
              <td><strong>{itemLabel(line, bootstrap)}</strong>{line.eligibility.status !== 'eligible' && <><br /><span className="muted">{line.eligibility.reasons.map(eligibilityReasonLabel).join('; ')}</span></>}</td>
              <td className="num">{line.originalQtyText}</td>
              <td className="num">{line.returnedQty}</td>
              <td className="num strong">{line.remainingQty}</td>
              <td><input aria-label={`Qty retur ${itemLabel(line, bootstrap)}`} inputMode="decimal" value={draft.qty} disabled={disabled || !draft.selected} onChange={(event) => patchDraft(line, { qty: event.target.value })} />{lineError !== undefined && <p className="error-banner" role="alert">{lineError}</p>}</td>
              <td><select aria-label={`Kondisi ${itemLabel(line, bootstrap)}`} value={draft.condition} disabled={disabled || !draft.selected} onChange={(event) => patchDraft(line, { condition: event.target.value === 'damaged' ? 'damaged' : 'sellable' })}><option value="sellable">Layak jual</option><option value="damaged">Rusak</option></select></td>
              <td><input aria-label={`Catatan inspeksi ${itemLabel(line, bootstrap)}`} value={draft.inspectionNote} disabled={disabled || !draft.selected} onChange={(event) => patchDraft(line, { inspectionNote: event.target.value })} placeholder="opsional" /></td>
            </tr>;
          })}</tbody>
        </table></div>
        {lineErrors.form !== undefined && <p className="empty-state">{lineErrors.form}</p>}
      </section>

      <aside className="payment-panel return-settlement-panel" aria-labelledby="return-settlement-title">
        <h2 id="return-settlement-title">Settlement refund</h2>
        <p className="admin-copy">Refund non-tunai dicatat sebagai klaim pembayaran eksternal sampai diverifikasi; bukti foto tidak otomatis memverifikasi.</p>
        <p className="field-help">Total refund final dihitung server saat menyimpan. Layar tidak menjumlahkan uang di browser dan tidak memakai preview sebagai otoritas.</p>
        <fieldset className="admin-fieldset">
          <legend>Kanal settlement</legend>
          {settlementOptions.map((option: ReturnSettlementOption) => <label key={option.key} className="admin-check-inline">
            <input type="radio" name="return-settlement" checked={settlement?.key === option.key} disabled={busy} onChange={() => setSettlementKey(option.key)} />
            <span><code>{option.channelCode}</code> — alokasi asal {rupiahExactMinor(option.amountMinor)}</span>
          </label>)}
        </fieldset>
        {settlement?.settlementKind === 'external_repayment_claim' && <p className="admin-warning">Klaim tetap terbuka sampai admin/owner memverifikasi pembayaran eksternal dengan referensi nyata.</p>}
        {settlementBlock !== null && <p className="admin-warning" role="status">{settlementBlock}</p>}
        {session === null && settlement?.settlementKind === 'drawer_cash_out' && <p className="field-help">Buka sesi laci pada lokasi struk sebelum memilih refund tunai.</p>}
        <label>Kategori alasan<select value={reasonCategory} disabled={busy} onChange={(event) => setReasonCategory(event.target.value as typeof reasonCategory)}>
          {(['customer_changed_mind', 'defective', 'wrong_item', 'pricing_error', 'expired', 'other'] as const).map((reason) => <option key={reason} value={reason}>{reasonCategoryLabel(reason)}</option>)}
        </select></label>
        <label>Catatan alasan<input value={reasonNote} maxLength={500} disabled={busy} onChange={(event) => setReasonNote(event.target.value)} required /></label>
        {lineErrors.form !== undefined && <p className="field-help">Pilih minimal satu item retur.</p>}
        <button type="button" disabled={submitDisabled} onClick={() => void submitReturn()}>{busy ? 'Menyimpan retur…' : 'Simpan Retur'}</button>
        {submitDisabled && saleRead !== null && !busy && <p className="field-help">Tombol nonaktif karena struk tidak eligible, belum ada item valid, alasan kosong, atau syarat settlement belum terpenuhi.</p>}
      </aside>
    </div>}

    {workflow.status === 'success' && result !== null && <section className="success-banner return-success" role="status" aria-labelledby="return-success-title">
      <h2 id="return-success-title">Retur tersimpan immutable</h2>
      <p>Ref {result.refId}; refund server exact <strong>{rupiahExactMinor(result.refundTotalMinor)}</strong>; journal <code>{result.journalId}</code>.</p>
      <p>Settlement: {result.refundAllocation.settlementKind === 'drawer_cash_out' ? 'tunai dari laci' : `klaim pembayaran eksternal ${result.claim?.id ?? ''}`}. Riwayat ini tidak dapat diedit/dihapus; koreksi hanya lewat reversal.</p>
      <div><button type="button" onClick={startNewReturn}>Retur baru</button></div>
    </section>}

    {workflow.status === 'approvalRequired' && approvalRequest !== null && <ApprovalDialog
      approvalRequest={approvalRequest}
      approvalId={approvalId}
      approvalCode={approvalCode}
      busy={postingInFlight.current}
      error={error}
      notice={approvalNotice}
      onApprovalId={setApprovalId}
      onApprovalCode={setApprovalCode}
      onRequest={() => void requestApproval()}
      onSubmit={() => void submitReturn()}
      onCancel={() => { setWorkflow({ status: 'saleReady' }); setApprovalRequest(null); setError(null); }}
    />}
  </section>;
}
