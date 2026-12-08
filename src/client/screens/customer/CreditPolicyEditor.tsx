import { useState, type FormEvent } from 'react';
import type { CreditDimensionLevels, CustomerCreditPolicyView, GlobalCreditPolicy, TierCreditPolicy, CreditLimitDimension } from '../../customer-api.ts';
import { serializeGlobalPolicyDraft, serializeLevelPolicyDraft, type PolicyDraft, type GlobalPolicyDraft } from '../customer-policy-model.ts';
import { PolicyDimensionInput } from './PolicyDimensionInput.tsx';

const DIMENSIONS: readonly CreditLimitDimension[] = ['max_outstanding_amount', 'max_open_document_count', 'max_overdue_days'];
function text(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}
function initialLevelDraft(level: 'tier' | 'customer', policy: TierCreditPolicy | CustomerCreditPolicyView): PolicyDraft {
  return {
    defaultDueDays: policy.defaultDueDays === null ? '' : String(policy.defaultDueDays),
    creditEnabled: level === 'tier' ? (policy as TierCreditPolicy).defaultCreditEnabled : 'unchanged',
    reason: '',
    dimensions: Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, {
      limit: { mode: policy.dimensions![dimension].limit.mode, value: '' },
      action: policy.dimensions![dimension].action,
    }])) as PolicyDraft['dimensions'],
  };
}

export function CreditPolicyEditor(props: {
  level: 'global' | 'tier' | 'customer';
  title: string;
  globalPolicy?: GlobalCreditPolicy;
  tierPolicy?: TierCreditPolicy;
  customerPolicy?: CustomerCreditPolicyView;
  customerCreditEnabled?: boolean;
  canWritePolicy: boolean;
  busy: boolean;
  disabledReason?: string | null;
  onSave(patch: Record<string, unknown>): Promise<boolean>;
}) {
  const [errors, setErrors] = useState<Array<{ field: string; message: string }>>([]);
  const disabledReason = props.disabledReason ?? null;
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dimensions = Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, props.level === 'global'
      ? { value: text(form, `${dimension}.value`), action: text(form, `${dimension}.action`) }
      : { limit: { mode: text(form, `${dimension}.mode`), value: text(form, `${dimension}.value`) }, action: text(form, `${dimension}.action`) },
    ]));
    const serialized = props.level === 'global'
      ? serializeGlobalPolicyDraft({
        defaultDueDays: text(form, 'defaultDueDays'),
        defaultCreditEnabled: text(form, 'defaultCreditEnabled') === 'true' ? 'true' : 'false',
        reason: text(form, 'reason'),
        dimensions: dimensions as GlobalPolicyDraft['dimensions'],
      }, { defaultCreditEnabledChanged: (text(form, 'defaultCreditEnabled') === 'true') !== props.globalPolicy?.defaultCreditEnabled })
      : serializeLevelPolicyDraft({
        defaultDueDays: text(form, 'defaultDueDays'),
        creditEnabled: text(form, 'creditEnabled') as PolicyDraft['creditEnabled'],
        reason: text(form, 'reason'),
        dimensions: dimensions as PolicyDraft['dimensions'],
      }, { level: props.level as 'tier' | 'customer', creditEnabledChanged: props.level === 'tier' ? text(form, 'creditEnabled') !== props.tierPolicy?.defaultCreditEnabled : text(form, 'creditEnabled') !== 'unchanged' });
    if (!serialized.ok) { setErrors(serialized.errors); return; }
    setErrors([]);
    void props.onSave(serialized.patch);
  }

  if (!props.canWritePolicy) {
    return <section className="customer-card"><h2>{props.title}</h2><p className="compact-empty">Mode baca saja: akun ini tidak memiliki izin customer.credit_policy.write. Server tetap menolak perubahan tanpa izin ini.</p></section>;
  }
  if (disabledReason !== null) {
    return <section className="customer-card"><h2>{props.title}</h2><p className="compact-empty">{disabledReason}</p></section>;
  }
  const level = props.level;
  const globalPolicy = props.globalPolicy;
  const levelPolicy = level === 'tier' ? props.tierPolicy : props.customerPolicy;
  const initialLevel = level === 'global' ? null : levelPolicy ? initialLevelDraft(level as 'tier' | 'customer', levelPolicy) : null;
  if (level === 'global' && !globalPolicy) return null;
  if (level !== 'global' && !initialLevel) return null;

  const controlPrefix = `${level}-${props.tierPolicy?.tierId ?? 'policy'}`;
  const errorFor = (field: string): string | undefined => errors.find((error) => error.field === field)?.message;

  return <section className="customer-card credit-policy-editor" aria-labelledby={`policy-${level}-title`}>
    <h2 id={`policy-${level}-title`}>{props.title}</h2>
    {errors.length > 0 && <div className="error-banner" role="alert"><p>Periksa isian kebijakan:</p><ul>{errors.map((error) => <li key={`${error.field}-${error.message}`}>{error.message}</li>)}</ul></div>}
    <form onSubmit={submit} className="policy-editor-form" key={`${level}-${levelPolicy?.version ?? globalPolicy?.version ?? 0}`}>
      <div className="customer-edit-grid policy-top-grid">
        <label>Default tempo (hari)<input name="defaultDueDays" inputMode="numeric" defaultValue={level === 'global' ? String(globalPolicy!.defaultDueDays) : initialLevel!.defaultDueDays} placeholder={level === 'global' ? '10' : 'kosong = ikut level atas'} required={level === 'global'} aria-invalid={errorFor('defaultDueDays') !== undefined} aria-describedby={errorFor('defaultDueDays') === undefined ? undefined : `${controlPrefix}-defaultDueDays-error`} />{errorFor('defaultDueDays') !== undefined && <span className="field-error" id={`${controlPrefix}-defaultDueDays-error`}>{errorFor('defaultDueDays')}</span>}</label>
        {level === 'global' && <label>Default kredit customer baru<select name="defaultCreditEnabled" defaultValue={globalPolicy!.defaultCreditEnabled ? 'true' : 'false'}><option value="false">Nonaktif default</option><option value="true">Aktif default</option></select></label>}
        {level === 'tier' && <label>Default kredit tier<select name="creditEnabled" defaultValue={props.tierPolicy!.defaultCreditEnabled}><option value="inherit">Ikut global</option><option value="enabled">Aktif default</option><option value="disabled">Nonaktif default</option></select></label>}
        {level === 'customer' && <label>Status kredit customer<select name="creditEnabled" defaultValue="unchanged"><option value="unchanged">Tetap ({props.customerCreditEnabled ? 'aktif' : 'nonaktif'})</option><option value="true">Aktifkan kredit</option><option value="false">Nonaktifkan kredit</option></select></label>}
        <label className="wide">Alasan audit<input name="reason" defaultValue="" placeholder="wajib bila status/default kredit berubah" aria-invalid={errorFor('reason') !== undefined} aria-describedby={errorFor('reason') === undefined ? undefined : `${controlPrefix}-reason-error`} />{errorFor('reason') !== undefined && <span className="field-error" id={`${controlPrefix}-reason-error`}>{errorFor('reason')}</span>}</label>
      </div>
      <div className="table-scroll"><table className="dense-table small customer-table policy-editor-table"><thead><tr><th>Dimensi</th>{level !== 'global' && <th>Mode</th>}<th>Nilai</th><th>Aksi bila lewat</th></tr></thead><tbody>
        {DIMENSIONS.map((dimension) => <PolicyDimensionInput key={dimension} dimension={dimension} scope={level === 'global' ? 'global' : 'level'} idPrefix={`${level}-${props.tierPolicy?.tierId ?? 'policy'}`} globalValue={globalPolicy?.dimensions[dimension]} levelValue={levelPolicy?.dimensions?.[dimension] as CreditDimensionLevels[CreditLimitDimension] | undefined} error={errorFor(dimension)} />)}
      </tbody></table></div>
      <div className="admin-button-row"><button type="submit" className="primary-action" disabled={props.busy}>Simpan kebijakan {level}</button></div>
      <p className="form-note">Draft tidak dikosongkan saat server menolak. Nilai uang dikirim sebagai exact minor string; count/days tetap integer non-money.</p>
    </form>
  </section>;
}
