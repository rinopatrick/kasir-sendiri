import { useState, type FormEvent } from 'react';
import { rupiahAccountingMinor } from '../../format.ts';
import type { CreditEvaluationDimension, CustomerAdminSummary, CustomerCreditEvaluationResult } from '../../customer-api.ts';
import { creditDecisionLabel, creditEvaluationAvailability, serializeCreditEvaluationDraft } from '../customer-evaluation-model.ts';
import { formatPolicyMoneyMinor, policyActionLabel } from '../customer-policy-model.ts';

function text(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
}

function isoDayAfter(base: string, days: number): string {
  const date = new Date(`${base}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function defaultDates(summary: CustomerAdminSummary): { transactionDate: string; dueDate: string } {
  const transactionDate = new Date().toISOString().slice(0, 10);
  const effective = summary.effectivePolicy as { defaultDueDays?: { value?: unknown } };
  const dueDays = typeof effective.defaultDueDays?.value === 'number' ? effective.defaultDueDays.value : null;
  return { transactionDate, dueDate: dueDays === null ? '' : isoDayAfter(transactionDate, dueDays) };
}

function dimensionLabel(dimension: string): string {
  if (dimension === 'max_outstanding_amount') return 'Maksimum outstanding';
  if (dimension === 'max_open_document_count') return 'Maksimum dokumen terbuka';
  return 'Maksimum hari overdue';
}

function dimensionValue(dimension: string, value: string | number): string {
  return dimension === 'max_outstanding_amount' ? formatPolicyMoneyMinor(String(value)) : String(value);
}

function dimensionRow(dimension: string, row: CreditEvaluationDimension<string | number>) {
  return <tr key={dimension}>
    <td data-label="Dimensi">{dimensionLabel(dimension)}</td>
    <td data-label="Proyeksi"><strong>{dimensionValue(dimension, row.projectedValue)}</strong></td>
    <td data-label="Limit">{row.limit.kind === 'unlimited' ? 'Tanpa limit' : dimensionValue(dimension, row.limit.value ?? 0)}</td>
    <td data-label="Sumber limit"><span className="status-badge neutral">{row.limit.source}</span></td>
    <td data-label="Aksi">{policyActionLabel(row.action.value)}</td>
    <td data-label="Sumber aksi"><span className="status-badge neutral">{row.action.source}</span></td>
    <td data-label="Status">{row.triggered ? <span className="status-badge hold-on">terlampaui</span> : <span className="status-badge hold-off">dalam limit</span>}</td>
  </tr>;
}

function EvaluationResultView(props: { result: CustomerCreditEvaluationResult }) {
  const { result } = props;
  const dimensions = Object.entries(result.dimensions) as Array<[string, CreditEvaluationDimension<string | number>]>;
  return <section className="credit-evaluation-result" aria-labelledby="evaluation-result-title">
    <div className="customer-panel-heading compact"><div><h3 id="evaluation-result-title">Hasil evaluasi terakhir</h3><p>Evidence immutable tersimpan server-side dengan hash input dan policy.</p></div><span className={result.decision === 'allowed' ? 'status-badge hold-off' : result.decision === 'warned' ? 'status-badge neutral' : 'status-badge hold-on'}>{creditDecisionLabel(result.decision)}</span></div>
    <dl className="customer-facts">
      <div><dt>Proyeksi outstanding</dt><dd><strong>{rupiahAccountingMinor(result.projectedOutstandingAmountMinor)}</strong></dd></div>
      <div><dt>Proyeksi dokumen terbuka</dt><dd>{result.projectedOpenDocumentCount}</dd></div>
      <div><dt>Maks. overdue saat ini</dt><dd>{result.currentMaxOverdueDays} hari</dd></div>
      <div><dt>Approval override</dt><dd>{result.approvalCanOverride ? 'Dapat diminta bila izin approval terpenuhi' : 'Tidak tersedia untuk keputusan ini'}</dd></div>
    </dl>
    <div className="table-scroll"><table className="dense-table small customer-table policy-lineage-table"><thead><tr><th>Dimensi</th><th>Proyeksi</th><th>Limit</th><th>Sumber limit</th><th>Aksi</th><th>Sumber aksi</th><th>Status</th></tr></thead><tbody>
      {dimensions.map(([dimension, row]) => dimensionRow(dimension, row))}
    </tbody></table></div>
    {result.blockingReasons.length > 0 && <section className="evaluation-reasons blocking" aria-label="Alasan blokir"><h4>Alasan blokir</h4><ul>{result.blockingReasons.map((reason) => <li key={`${reason.code}-${reason.dimension ?? 'customer'}`}>{reason.message}</li>)}</ul></section>}
    {result.warningReasons.length > 0 && <section className="evaluation-reasons warning" aria-label="Peringatan"><h4>Peringatan</h4><ul>{result.warningReasons.map((reason) => <li key={`${reason.code}-${reason.dimension ?? 'customer'}`}>{reason.message}</li>)}</ul></section>}
    {result.blockingReasons.length === 0 && result.warningReasons.length === 0 && <p className="compact-empty">Tidak ada alasan blokir atau peringatan dari kebijakan efektif.</p>}
    <dl className="customer-facts hash-facts">
      <div><dt>Hash input</dt><dd><code>{result.inputHash}</code></dd></div>
      <div><dt>Hash policy</dt><dd><code>{result.policyHash}</code></dd></div>
      <div><dt>ID evaluasi</dt><dd><code>{result.evaluationId}</code></dd></div>
    </dl>
  </section>;
}

export function CreditEvaluationPanel(props: {
  summary: CustomerAdminSummary;
  canCreateEvaluation: boolean;
  busy: boolean;
  result: CustomerCreditEvaluationResult | null;
  onEvaluate(input: Record<string, unknown>): Promise<boolean>;
}) {
  const { summary } = props;
  const [errors, setErrors] = useState<Array<{ field: string; message: string }>>([]);
  const availability = creditEvaluationAvailability(summary.exposure);
  const dates = defaultDates(summary);
  const errorFor = (field: string): string | undefined => errors.find((error) => error.field === field)?.message;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const serialized = serializeCreditEvaluationDraft({
      proposedFinancedAmount: text(form, 'proposedFinancedAmount'),
      transactionDate: text(form, 'transactionDate'),
      dueDate: text(form, 'dueDate'),
      sourceDocumentHash: text(form, 'sourceDocumentHash'),
    });
    if (!serialized.ok) { setErrors(serialized.errors); return; }
    setErrors([]);
    void props.onEvaluate(serialized.patch);
  }

  return <section className="customer-card credit-evaluation-panel" aria-labelledby="credit-evaluation-title">
    <h2 id="credit-evaluation-title">Evaluasi kredit proyeksi</h2>
    <p>Evaluasi ini memakai exposure piutang yang dibaca ulang server-side di dalam transaksi. Nilai di layar adalah proyeksi administratif; keputusan finansial akhir tetap dibuat server-side pada flow penjualan kredit.</p>
    {availability.evaluationAvailability === 'unavailable' && <p className="admin-warning" role="alert"><strong>{availability.reason}</strong></p>}
    {availability.evaluationAvailability === 'ready' && <dl className="customer-facts">
      <div><dt>Exposure saat ini</dt><dd>{summary.exposure.outstandingAmountMinor === null ? 'Belum tersedia' : rupiahAccountingMinor(summary.exposure.outstandingAmountMinor)}</dd></div>
      <div><dt>Dokumen terbuka</dt><dd>{summary.exposure.openDocumentCount ?? 'Belum tersedia'}</dd></div>
      <div><dt>Per tanggal</dt><dd>{summary.exposure.asOfBusinessDate ?? 'Belum tersedia'}</dd></div>
    </dl>}

    {!props.canCreateEvaluation && <p className="compact-empty">Mode baca saja: akun ini tidak memiliki izin customer.credit_evaluation.create. Server tetap menolak evaluasi tanpa izin ini.</p>}
    {props.canCreateEvaluation && <form className="credit-evaluation-form" onSubmit={submit}>
      {errors.length > 0 && <div className="error-banner" role="alert"><p>Periksa isian evaluasi kredit:</p><ul>{errors.map((error) => <li key={`${error.field}-${error.message}`}>{error.message}</li>)}</ul></div>}
      <div className="customer-edit-grid evaluation-input-grid">
        <label>Nominal pembiayaan
          <input name="proposedFinancedAmount" inputMode="decimal" placeholder="contoh: 1.250.000,00" defaultValue="" aria-invalid={errorFor('proposedFinancedAmount') !== undefined} aria-describedby={errorFor('proposedFinancedAmount') === undefined ? 'evaluation-amount-help' : 'evaluation-amount-help evaluation-amount-error'} />
          <span className="field-help" id="evaluation-amount-help">Gunakan rupiah dengan dua desimal sen; server menerima minor string canonical.</span>
          {errorFor('proposedFinancedAmount') !== undefined && <span className="field-error" id="evaluation-amount-error">{errorFor('proposedFinancedAmount')}</span>}
        </label>
        <label>Tanggal transaksi
          <input name="transactionDate" type="date" defaultValue={dates.transactionDate} aria-invalid={errorFor('transactionDate') !== undefined} aria-describedby={errorFor('transactionDate') === undefined ? undefined : 'evaluation-transaction-error'} />
          {errorFor('transactionDate') !== undefined && <span className="field-error" id="evaluation-transaction-error">{errorFor('transactionDate')}</span>}
        </label>
        <label>Tanggal jatuh tempo
          <input name="dueDate" type="date" defaultValue={dates.dueDate} aria-invalid={errorFor('dueDate') !== undefined} aria-describedby={errorFor('dueDate') === undefined ? 'evaluation-due-help' : 'evaluation-due-help evaluation-due-error'} />
          <span className="field-help" id="evaluation-due-help">Prefill mengikuti default tempo efektif bila tersedia; tetap dapat diubah.</span>
          {errorFor('dueDate') !== undefined && <span className="field-error" id="evaluation-due-error">{errorFor('dueDate')}</span>}
        </label>
        <label className="wide">Hash dokumen sumber
          <input name="sourceDocumentHash" spellCheck={false} placeholder="64 karakter hex lowercase" defaultValue="" aria-invalid={errorFor('sourceDocumentHash') !== undefined} aria-describedby={errorFor('sourceDocumentHash') === undefined ? 'evaluation-hash-help' : 'evaluation-hash-help evaluation-hash-error'} />
          <span className="field-help" id="evaluation-hash-help">Hash mengikat evidence evaluasi ke dokumen/simulasi sumber; jangan dibuat sembarangan untuk keputusan final.</span>
          {errorFor('sourceDocumentHash') !== undefined && <span className="field-error" id="evaluation-hash-error">{errorFor('sourceDocumentHash')}</span>}
        </label>
      </div>
      <div className="admin-button-row"><button type="submit" className="primary-action" disabled={props.busy || availability.evaluationAvailability !== 'ready'}>Evaluasi proyeksi kredit</button></div>
      <p className="form-note">UI tidak mengirim openDocuments. Daftar dokumen piutang dibaca ulang server-side agar evaluasi race-free dan tidak dapat dipalsukan client.</p>
    </form>}

    {props.result !== null && <EvaluationResultView result={props.result} />}
  </section>;
}
