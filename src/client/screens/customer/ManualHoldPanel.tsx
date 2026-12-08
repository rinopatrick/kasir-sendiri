import { useState, type FormEvent } from 'react';
import { formatDateTime } from '../../format.ts';
import type { CustomerAdminSummary } from '../../customer-api.ts';
import { manualHoldEditorState, serializeManualHoldDraft } from '../customer-hold-model.ts';

function text(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
}

function eventLabel(eventType: string): string {
  if (eventType === 'set') return 'Hold diaktifkan';
  if (eventType === 'change') return 'Hold diperbarui';
  if (eventType === 'cleared') return 'Hold dilepas';
  return eventType;
}

function nullableDateTime(value: string | null): string {
  return value === null ? '—' : formatDateTime(value);
}

export function ManualHoldPanel(props: {
  summary: CustomerAdminSummary;
  canWriteHold: boolean;
  busy: boolean;
  onSave(input: Record<string, unknown>): Promise<boolean>;
}) {
  const { summary } = props;
  const [action, setAction] = useState<'set' | 'clear'>('set');
  const [errors, setErrors] = useState<Array<{ field: string; message: string }>>([]);
  const editor = manualHoldEditorState({ canWriteHold: props.canWriteHold, customerStatus: summary.status });
  const active = summary.creditPolicy.holdActive;
  const redacted = summary.redaction.holdReason;
  const errorFor = (field: string): string | undefined => errors.find((error) => error.field === field)?.message;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const serialized = serializeManualHoldDraft({
      active: text(form, 'action') !== 'clear',
      reason: text(form, 'reason'),
      validUntil: text(form, 'validUntil'),
      approvalId: text(form, 'approvalId'),
      approvalCode: text(form, 'approvalCode'),
    });
    if (!serialized.ok) { setErrors(serialized.errors); return; }
    setErrors([]);
    void props.onSave(serialized.patch);
  }

  return <section className="customer-card manual-hold-panel" aria-labelledby="manual-hold-title">
    <h2 id="manual-hold-title">Manual hold</h2>
    <div className="manual-hold-status-row">
      <span className={active ? 'status-badge hold-on' : 'status-badge hold-off'}>{active ? 'HOLD manual aktif' : 'Tidak ada hold aktif'}</span>
      <span className="status-badge neutral">Mode block-only</span>
    </div>
    <dl className="customer-facts">
      <div><dt>Alasan saat ini</dt><dd>{summary.creditPolicy.holdReason ?? (redacted && active ? 'Disembunyikan oleh permission' : '—')}</dd></div>
      <div><dt>Berlaku sampai</dt><dd>{summary.creditPolicy.holdValidUntil ?? 'Tanpa tanggal berakhir'}</dd></div>
      <div><dt>Diset oleh</dt><dd>{summary.holdMetadata.setByUserId ?? '—'}</dd></div>
      <div><dt>Diset pada</dt><dd>{nullableDateTime(summary.holdMetadata.setAt)}</dd></div>
      <div><dt>Terakhir diubah oleh</dt><dd>{summary.holdMetadata.updatedByUserId ?? '—'}</dd></div>
      <div><dt>Terakhir diubah pada</dt><dd>{nullableDateTime(summary.holdMetadata.updatedAt)}</dd></div>
    </dl>
    {redacted && <p className="form-note">Fakta hold tetap terlihat, tetapi alasan internal disembunyikan server karena akun ini tidak memiliki izin customer.credit_hold.write.</p>}
    <p className="admin-warning"><strong>Batas dampak hold:</strong> hold hanya memblokir kredit baru. Cash sale dan pembayaran kewajiban/piutang tidak diblokir.</p>
    {summary.status === 'inactive' && <p className="form-note">Customer sedang nonaktif. Perubahan hold tidak mengaktifkan customer atau kreditnya.</p>}

    {!editor.visible && <p className="compact-empty">Mode baca saja: akun ini tidak memiliki izin customer.credit_hold.write. Server tetap menolak perubahan tanpa izin ini.</p>}
    {editor.visible && editor.disabled && <p className="compact-empty">{editor.disabledReason}</p>}
    {editor.visible && !editor.disabled && <form className="manual-hold-form" onSubmit={submit}>
      {errors.length > 0 && <div className="error-banner" role="alert"><p>Periksa isian manual hold:</p><ul>{errors.map((error) => <li key={`${error.field}-${error.message}`}>{error.message}</li>)}</ul></div>}
      <fieldset className="manual-hold-actions">
        <legend>Aksi hold</legend>
        <label><input type="radio" name="action" value="set" checked={action === 'set'} onChange={() => setAction('set')} /> Tahan atau perbarui kredit</label>
        <label><input type="radio" name="action" value="clear" checked={action === 'clear'} onChange={() => setAction('clear')} /> Lepas hold</label>
      </fieldset>
      <div className="customer-edit-grid manual-hold-input-grid">
        <label className="wide">Alasan manual hold
          <textarea name="reason" rows={3} maxLength={500} defaultValue="" placeholder={action === 'clear' ? 'contoh: pembayaran dan dokumen sudah diverifikasi' : 'contoh: dokumen usaha sedang direview'} aria-invalid={errorFor('reason') !== undefined} aria-describedby={errorFor('reason') === undefined ? 'manual-hold-reason-help' : 'manual-hold-reason-help manual-hold-reason-error'} />
          <span className="field-help" id="manual-hold-reason-help">Wajib juga saat melepas hold karena event audit immutable.</span>
          {errorFor('reason') !== undefined && <span className="field-error" id="manual-hold-reason-error">{errorFor('reason')}</span>}
        </label>
        <label>Berlaku sampai (opsional)
          <input name="validUntil" type="date" defaultValue={summary.creditPolicy.holdValidUntil ?? ''} disabled={action === 'clear'} aria-invalid={errorFor('validUntil') !== undefined} aria-describedby={errorFor('validUntil') === undefined ? 'manual-hold-valid-help' : 'manual-hold-valid-help manual-hold-valid-error'} />
          <span className="field-help" id="manual-hold-valid-help">Setelah tanggal ini hold tidak efektif untuk transaksi kredit baru.</span>
          {errorFor('validUntil') !== undefined && <span className="field-error" id="manual-hold-valid-error">{errorFor('validUntil')}</span>}
        </label>
        <label>Approval ID (setelah request dibuat)
          <input name="approvalId" autoComplete="off" placeholder="apr-..." aria-invalid={errorFor('approval') !== undefined} />
        </label>
        <label>Kode approval satu kali
          <input name="approvalCode" autoComplete="one-time-code" inputMode="numeric" placeholder="6 digit" aria-invalid={errorFor('approval') !== undefined} />
          {errorFor('approval') !== undefined && <span className="field-error">{errorFor('approval')}</span>}
        </label>
      </div>
      <div className="admin-button-row"><button type="submit" className="primary-action" disabled={props.busy}>{action === 'clear' ? 'Lepas hold' : 'Simpan hold aktif'}</button></div>
      <p className="form-note">Submit pertama tanpa kode akan ditolak server dan membuat approval request dengan payload exact. Approver memutuskan lewat antrean approval; masukkan Approval ID dan kode satu kali, lalu submit ulang draft ini. Server memvalidasi permission, policy, payload hash, expiry, dan consume atomik.</p>
    </form>}

    <h3>Event hold terbaru</h3>
    {summary.manualHoldEvents.length === 0 ? <p className="compact-empty">Belum ada event manual hold.</p> : <ul className="customer-event-list">
      {summary.manualHoldEvents.map((event) => <li key={event.id}>
        <strong>{eventLabel(event.eventType)}</strong> · {formatDateTime(event.occurredAt)} · actor {event.actorUserId} · {event.activeAfter ? 'aktif' : 'nonaktif'}
        {event.validUntilAfter !== null ? ` · berlaku sampai ${event.validUntilAfter}` : ''}
        {typeof event.reasonAfter === 'string' ? ` · ${event.reasonAfter}` : summary.redaction.manualHoldEventReasons ? ' · alasan disembunyikan permission' : ''}
      </li>)}
    </ul>}
  </section>;
}
