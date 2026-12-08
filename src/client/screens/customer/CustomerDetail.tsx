import type { FormEvent } from 'react';
import { rupiahAccountingMinor } from '../../format.ts';
import type { CustomerAdminSummary, CustomerCreditEvaluationResult, CustomerTier, CustomerType } from '../../customer-api.ts';
import { customerDuplicateReasonLabel, customerEditableNullableText, customerSearchFromRoute, customerStatusLabel, type CustomerDetailTab, type CustomerRouteFilters } from '../customer-model.ts';
import { ContactPersonsPanel } from './ContactPersonsPanel.tsx';
import { CreditEvaluationPanel } from './CreditEvaluationPanel.tsx';
import { CreditPolicyEditor } from './CreditPolicyEditor.tsx';
import { EffectivePolicyPanel } from './EffectivePolicyPanel.tsx';
import { ManualHoldPanel } from './ManualHoldPanel.tsx';

function clean(form: FormData, key: string): string | undefined {
  const value = form.get(key);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
function nullableClean(form: FormData, key: string): string | null {
  return customerEditableNullableText(form.get(key));
}
const tabs: Array<[CustomerDetailTab, string]> = [['ringkasan', 'Ringkasan'], ['kontak', 'Kontak'], ['kredit', 'Kredit'], ['hold', 'Hold'], ['evaluasi', 'Evaluasi'], ['audit', 'Audit']];

export function CustomerDetail(props: {
  summary: CustomerAdminSummary;
  tab: CustomerDetailTab;
  filters: CustomerRouteFilters;
  types: CustomerType[];
  tiers: CustomerTier[];
  canWrite: boolean;
  canWritePolicy: boolean;
  canWriteHold: boolean;
  canCreateEvaluation: boolean;
  busy: boolean;
  evaluationResult: CustomerCreditEvaluationResult | null;
  onUpdate(input: Record<string, unknown>): void;
  onSaveContact(input: Record<string, unknown>): Promise<boolean>;
  onSavePolicy(input: Record<string, unknown>): Promise<boolean>;
  onSaveHold(input: Record<string, unknown>): Promise<boolean>;
  onEvaluate(input: Record<string, unknown>): Promise<boolean>;
}) {
  const { summary } = props;
  function href(tab: CustomerDetailTab): string {
    return `#/pelanggan?${customerSearchFromRoute({ section: 'detail', customerId: summary.id, tab, filters: props.filters, notice: null })}`;
  }
  function submitCustomer(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    props.onUpdate({
      displayName: clean(form, 'displayName'), legalName: nullableClean(form, 'legalName'), typeKey: clean(form, 'typeKey'), tierCode: clean(form, 'tierCode') ?? null,
      phone: nullableClean(form, 'phone'), email: nullableClean(form, 'email'), address: nullableClean(form, 'address'), notes: nullableClean(form, 'notes'),
      status: clean(form, 'status'), verificationStatus: clean(form, 'verificationStatus'),
    });
  }
  return <section className="customer-detail-panel" aria-labelledby="customer-detail-title">
    <div className="customer-panel-heading"><div><h1 id="customer-detail-title">{summary.displayName}</h1><p>{summary.code} · {summary.typeName ?? props.types.find((type) => type.key === summary.typeKey)?.name ?? summary.typeKey}{(summary.tierName ?? props.tiers.find((tier) => tier.code === summary.tierCode)?.name) ? ` · ${summary.tierName ?? props.tiers.find((tier) => tier.code === summary.tierCode)?.name}` : ''}</p></div><a className="button-link" href={`#/pelanggan${Object.keys(props.filters).length > 0 ? `?${customerSearchFromRoute({ section: 'list', filters: props.filters, notice: null })}` : ''}`}>← Daftar customer</a></div>
    <div className="customer-tabs" role="tablist" aria-label="Detail customer">{tabs.map(([key, label]) => <a key={key} role="tab" aria-selected={props.tab === key} href={href(key)}>{label}</a>)}</div>

    {props.tab === 'ringkasan' && <section className="customer-card"><h2>Ringkasan customer</h2>
      <dl className="customer-facts"><div><dt>Status</dt><dd>{customerStatusLabel(summary.status)}</dd></div><div><dt>Verifikasi</dt><dd>{summary.verificationStatus === 'verified' ? 'Terverifikasi' : 'Belum verifikasi'}</dd></div><div><dt>Kredit</dt><dd>{summary.creditPolicy.creditEnabled ? 'Aktif' : 'Nonaktif'}</dd></div><div><dt>Hold</dt><dd>{summary.creditPolicy.holdActive ? 'HOLD manual aktif' : 'Tidak ada hold'}</dd></div></dl>
      {summary.duplicateWarnings.length > 0 && <section className="customer-duplicate-warning" aria-labelledby="duplicate-warning-title"><h3 id="duplicate-warning-title">Peringatan duplikat</h3><p>Customer ini mirip dengan master lain. Periksa sebelum mengubah status, tier, atau melanjutkan proses merge.</p><ul>{summary.duplicateWarnings.map((warning) => <li key={warning.customerId}><strong>{warning.displayName}</strong> · {warning.code} · {warning.reasons.map((reason) => <span key={reason} className="status-badge protected">{customerDuplicateReasonLabel(reason)}</span>)}</li>)}</ul></section>}
      {props.canWrite ? <form onSubmit={submitCustomer} className="customer-edit-grid" key={summary.id}>
        <label>Nama display<input name="displayName" required defaultValue={summary.displayName} /></label>
        <label>Nama legal<input name="legalName" defaultValue={summary.legalName ?? ''} /></label>
        <label>Type<select name="typeKey" defaultValue={summary.typeKey}>{props.types.filter((type) => type.active || type.key === summary.typeKey).map((type) => <option key={type.key} value={type.key}>{type.name}{type.active ? '' : ' (nonaktif)'}</option>)}</select></label>
        <label>Tier<select name="tierCode" defaultValue={summary.tierCode ?? ''}><option value="">Tanpa tier</option>{props.tiers.filter((tier) => tier.active || tier.code === summary.tierCode).map((tier) => <option key={tier.code} value={tier.code}>{tier.name}{tier.active ? '' : ' (nonaktif)'}</option>)}</select></label>
        <label>Status<select name="status" defaultValue={summary.status}><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="archived">Arsip</option></select></label>
        <label>Verifikasi<select name="verificationStatus" defaultValue={summary.verificationStatus}><option value="unverified">Belum verifikasi</option><option value="verified">Terverifikasi</option></select></label>
        <label>Telepon<input name="phone" defaultValue={summary.phone ?? ''} /></label>
        <label>Email<input name="email" type="email" defaultValue={summary.email ?? ''} /></label>
        <label className="wide">Alamat<textarea name="address" rows={2} defaultValue={summary.address ?? ''} /></label>
        <label className="wide">Catatan internal<textarea name="notes" rows={2} defaultValue={summary.notes ?? ''} /></label>
        <button type="submit" className="primary-action" disabled={props.busy}>Simpan perubahan customer</button>
        <p className="form-note">Perubahan verifikasi hanya mengubah status master dan audit; tidak otomatis mengaktifkan atau memblokir kredit.</p>
      </form> : <p className="compact-empty">Mode baca saja: Anda tidak punya izin customer.write.</p>}
    </section>}

    {props.tab === 'kontak' && <ContactPersonsPanel summary={summary} canWrite={props.canWrite} busy={props.busy} onSave={props.onSaveContact} />}

    {props.tab === 'kredit' && <div className="customer-policy-stack"><section className="customer-card"><h2>Kredit dan exposure</h2>
      <dl className="customer-facts"><div><dt>Status kredit</dt><dd>{summary.creditPolicy.creditEnabled ? 'Kredit aktif' : 'Kredit nonaktif'}</dd></div><div><dt>Default tempo</dt><dd>{summary.creditPolicy.defaultDueDays === null ? 'Mengikuti kebijakan' : `${summary.creditPolicy.defaultDueDays} hari`}</dd></div><div><dt>Exposure</dt><dd>{summary.exposure.status === 'exact' && summary.exposure.outstandingAmountMinor !== null ? rupiahAccountingMinor(summary.exposure.outstandingAmountMinor) : 'Belum tersedia'}</dd></div><div><dt>Dokumen terbuka</dt><dd>{summary.exposure.openDocumentCount ?? 'Belum tersedia'}</dd></div><div><dt>Maks. overdue</dt><dd>{summary.exposure.maxOverdueDays ?? 'Belum tersedia'}</dd></div><div><dt>Per tanggal</dt><dd>{summary.exposure.asOfBusinessDate ?? 'Belum tersedia'}</dd></div></dl>
      {summary.exposure.status === 'unavailable' && <p className="form-note">Exposure piutang belum tersedia. Nilai null berarti tidak diketahui, bukan nol.</p>}
    </section>
      <EffectivePolicyPanel effectivePolicy={summary.effectivePolicy} />
      <CreditPolicyEditor
        level="customer" title="Override kebijakan customer" customerPolicy={summary.creditPolicy} customerCreditEnabled={summary.creditPolicy.creditEnabled}
        canWritePolicy={props.canWritePolicy} busy={props.busy} disabledReason={summary.status === 'merged' ? 'Customer merged bersifat terminal dan kebijakan tidak dapat diubah.' : null}
        onSave={props.onSavePolicy}
      />
    </div>}

    {props.tab === 'hold' && <ManualHoldPanel key={`${summary.id}-${summary.creditPolicy.version ?? 0}`} summary={summary} canWriteHold={props.canWriteHold} busy={props.busy} onSave={props.onSaveHold} />}

    {props.tab === 'evaluasi' && <CreditEvaluationPanel key={summary.id} summary={summary} canCreateEvaluation={props.canCreateEvaluation} busy={props.busy} result={props.evaluationResult} onEvaluate={props.onEvaluate} />}
    {props.tab === 'audit' && <section className="customer-card"><h2>Audit dan metadata</h2><dl className="customer-facts"><div><dt>Hold diset oleh</dt><dd>{summary.holdMetadata.setByUserId ?? '—'}</dd></div><div><dt>Hold diset pada</dt><dd>{summary.holdMetadata.setAt ?? '—'}</dd></div><div><dt>Hold diubah pada</dt><dd>{summary.holdMetadata.updatedAt ?? '—'}</dd></div></dl><p className="form-note">Event perubahan master dicatat server-side di audit trail. Gunakan modul Audit untuk penelusuran lintas objek bila akun memiliki izin.</p></section>}
  </section>;
}
