import type { CustomerCreditEvaluation, CustomerListRow, EffectiveCreditPolicy } from '../types.ts';
import { rupiahExactMinor } from '../format.ts';
import { creditEvaluationView } from './kasir-model.ts';

function sourceLabel(source: string): string {
  if (source === 'transaction_override') return 'override transaksi';
  if (source === 'customer') return 'pelanggan';
  if (source === 'tier') return 'tier pelanggan';
  return 'global';
}

export function KasirCreditPanel({
  customers,
  customersLoading,
  customersError,
  selectedCustomerId,
  onCustomerChange,
  policy,
  evaluation,
  evaluationStale,
  evaluationBusy,
  evaluationError,
  evaluationEndpointAllowed,
  dueDatePreview,
  dueDateSource,
  canOverrideDueDate,
  dueDateOverride,
  dueDateOverrideReason,
  onDueDateOverride,
  onDueDateOverrideReason,
  approvalId,
  approvalCode,
  approvalReason,
  onApprovalId,
  onApprovalCode,
  onApprovalReason,
  approvalBusy,
  approvalNotice,
  approvalRequestPayloadReady,
  approvalRequestAllowed,
  exposureReadable,
  warningRecorded,
  preflightErrors,
  onEvaluate,
  onRequestApproval,
}: {
  customers: CustomerListRow[];
  customersLoading: boolean;
  customersError: string | null;
  selectedCustomerId: string;
  onCustomerChange: (customerId: string) => void;
  policy: EffectiveCreditPolicy | null;
  evaluation: CustomerCreditEvaluation | null;
  evaluationStale: boolean;
  evaluationBusy: boolean;
  evaluationError: string | null;
  evaluationEndpointAllowed: boolean;
  dueDatePreview: string | null;
  dueDateSource: string | null;
  canOverrideDueDate: boolean;
  dueDateOverride: string;
  dueDateOverrideReason: string;
  onDueDateOverride: (value: string) => void;
  onDueDateOverrideReason: (value: string) => void;
  approvalId: string;
  approvalCode: string;
  approvalReason: string;
  onApprovalId: (value: string) => void;
  onApprovalCode: (value: string) => void;
  onApprovalReason: (value: string) => void;
  approvalBusy: boolean;
  approvalNotice: string | null;
  approvalRequestPayloadReady: boolean;
  approvalRequestAllowed: boolean;
  exposureReadable: boolean;
  warningRecorded: boolean;
  preflightErrors: string[];
  onEvaluate: () => void;
  onRequestApproval: () => void;
}) {
  const selected = customers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const evaluationView = evaluation === null ? null : creditEvaluationView(evaluation);
  return <section className="credit-panel" aria-labelledby="credit-panel-title">
    <div className="credit-panel-heading">
      <div>
        <h3 id="credit-panel-title">Kredit pelanggan</h3>
        <p>Kredit / membuat piutang — bukan uang masuk. Bagian ini tidak masuk laci atau settlement bank.</p>
      </div>
      {evaluationEndpointAllowed && <button type="button" className="secondary-action" onClick={onEvaluate} disabled={evaluationBusy || selectedCustomerId === '' || !exposureReadable}>
        {evaluationBusy ? 'Mengevaluasi…' : 'Evaluasi kredit'}
      </button>}
    </div>

    <div className="credit-grid">
      <label>Pelanggan kredit
        <select value={selectedCustomerId} onChange={(event) => onCustomerChange(event.target.value)} aria-describedby="credit-customer-help">
          <option value="">Pilih pelanggan</option>
          {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.displayName} · {customer.code}</option>)}
        </select>
      </label>
      <div className="credit-fact" id="credit-customer-help">
        <span>Status pelanggan</span>
        {selected === null ? <strong>Belum dipilih</strong> : <strong>{selected.creditEnabled ? 'Kredit aktif' : 'Kredit belum aktif'}{selected.holdActive ? ' · hold aktif' : ''}</strong>}
        {selected?.holdActive && <small>Hold pelanggan akan dievaluasi server; alasan teknis tidak ditampilkan di kasir.</small>}
      </div>
      <div className="credit-fact">
        <span>Jatuh tempo final</span>
        <strong>{dueDatePreview ?? '—'}</strong>
        <small>Sumber: {dueDateSource === null ? '—' : sourceLabel(dueDateSource)}</small>
      </div>
      <div className="credit-fact">
        <span>Exposure global proyeksi</span>
        <strong>{evaluationView === null ? '—' : rupiahExactMinor(evaluationView.projectedOutstandingAmountMinor)}</strong>
        <small>{evaluationView === null ? 'Evaluasi belum dijalankan.' : `${evaluationView.projectedOpenDocumentCount} dokumen terbuka lintas lokasi · overdue maks ${evaluationView.currentMaxOverdueDays} hari`}</small>
      </div>
    </div>

    {customersLoading && <p className="loading" role="status">Memuat pelanggan kredit…</p>}
    {customersError && <p className="error-banner" role="alert">{customersError}</p>}
    {!evaluationEndpointAllowed && <p className="admin-warning">Akun ini tidak punya izin menjalankan evaluasi kredit advisory. Transaksi masih dapat dikirim; server mengevaluasi ulang kebijakan kredit secara otoritatif saat posting.</p>}
    {evaluationEndpointAllowed && !exposureReadable && <p className="admin-warning">Exposure global piutang tidak dapat dibaca akun ini, jadi evaluasi advisory kasir tidak tersedia. Transaksi masih dapat dikirim; server mengevaluasi ulang kebijakan kredit secara otoritatif saat posting.</p>}

    {policy !== null && <dl className="credit-policy-line">
      <div><dt>Default jatuh tempo</dt><dd>{policy.defaultDueDays.value} hari · sumber {sourceLabel(policy.defaultDueDays.source)}</dd></div>
      <div><dt>Kebijakan kredit</dt><dd>{policy.creditEnabled ? 'aktif' : 'nonaktif'}{policy.manualHold.active ? ' · hold manual aktif' : ''}</dd></div>
    </dl>}

    {canOverrideDueDate && <div className="credit-override-grid">
      <label>Tanggal jatuh tempo override<input type="date" value={dueDateOverride} onChange={(event) => onDueDateOverride(event.target.value)} /></label>
      <label>Alasan override jatuh tempo<input value={dueDateOverrideReason} maxLength={300} onChange={(event) => onDueDateOverrideReason(event.target.value)} placeholder="Wajib bila tanggal dioverride" /></label>
    </div>}

    {evaluationError && <p className="error-banner" role="alert">{evaluationError}</p>}
    {evaluationStale && evaluation !== null && <p className="admin-warning" role="status">Isian penjualan berubah setelah evaluasi terakhir. Jalankan evaluasi kredit ulang sebelum posting.</p>}
    {evaluationView !== null && <div className={evaluationView.state === 'blocked' ? 'credit-evaluation blocked' : evaluationView.state === 'warning' ? 'credit-evaluation warning' : 'credit-evaluation ready'} role="status">
      <strong>{evaluationView.summary}</strong>
      {evaluationView.reasons.length > 0 && <ul>{evaluationView.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
      {warningRecorded && <p>Warning tidak memblokir, tetapi evaluasi dan warning ini tercatat sebagai evidence kredit.</p>}
    </div>}

    {evaluationView?.canRequestApproval && approvalRequestAllowed && <div className="credit-approval-request">
      <label>Alasan permintaan approval<input value={approvalReason} maxLength={300} onChange={(event) => onApprovalReason(event.target.value)} placeholder="Contoh: pelanggan langganan, limit sedang direview owner" /></label>
      <button type="button" onClick={onRequestApproval} disabled={approvalBusy || !approvalRequestPayloadReady || approvalReason.trim() === ''}>{approvalBusy ? 'Mengirim…' : 'Minta approval kredit'}</button>
    </div>}
    {approvalNotice && <p className="success-banner" role="status">{approvalNotice}</p>}

    {(evaluationView?.canRequestApproval || approvalId !== '' || approvalCode !== '') && <div className="credit-override-grid">
      <label>Approval ID<input value={approvalId} autoComplete="off" onChange={(event) => onApprovalId(event.target.value)} /></label>
      <label>Kode approval<input value={approvalCode} autoComplete="off" onChange={(event) => onApprovalCode(event.target.value)} /></label>
    </div>}

    {preflightErrors.length > 0 && <ul className="credit-preflight-errors" aria-label="Masalah kredit yang harus diperbaiki">
      {preflightErrors.map((message) => <li key={message}>{message}</li>)}
    </ul>}
  </section>;
}
