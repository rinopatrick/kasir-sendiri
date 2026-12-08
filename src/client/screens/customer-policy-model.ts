import { formatMoneyMinorString, parseMoneyMajorDecimalString } from '../../lib/exact-values.ts';
import { rupiahAccountingMinor } from '../format.ts';

export type PolicyMode = 'inherit' | 'unlimited' | 'value';
export type PolicyAction = 'inherit' | 'allow' | 'warn' | 'block';
export type LimitDimension = 'max_outstanding_amount' | 'max_open_document_count' | 'max_overdue_days';
export interface DimensionDraft {
  limit: { mode: PolicyMode; value: string };
  action: PolicyAction;
}
export interface PolicyDraft {
  defaultDueDays: string;
  creditEnabled: 'unchanged' | 'true' | 'false' | 'inherit' | 'enabled' | 'disabled';
  reason: string;
  dimensions: Record<LimitDimension, DimensionDraft>;
}
export interface GlobalPolicyDraft {
  defaultDueDays: string;
  defaultCreditEnabled: 'true' | 'false';
  reason: string;
  dimensions: Record<LimitDimension, { value: string; action: 'allow' | 'warn' | 'block' }>;
}
export type SerializeResult = { ok: true; patch: Record<string, unknown> } | { ok: false; errors: Array<{ field: string; message: string }> };

const DIMENSIONS: readonly LimitDimension[] = ['max_outstanding_amount', 'max_open_document_count', 'max_overdue_days'];
const CANONICAL_MINOR = /^(0|[1-9][0-9]*)$/;

function canonicalizeDigits(digits: string): string {
  const normalized = digits.replace(/^0+(?=\d)/, '');
  if (!CANONICAL_MINOR.test(normalized)) throw new Error('format nominal tidak valid');
  return normalized;
}

export function parseIdrInputToMinorString(input: string): string {
  const text = input.trim();
  if (text === '') throw new Error('nominal wajib diisi');
  if (text.startsWith('-')) throw new Error('nominal tidak boleh negatif');
  if (!/^[0-9.,]+$/.test(text)) throw new Error('format nominal tidak valid');
  const commaParts = text.split(',');
  if (commaParts.length > 2 || (commaParts[1] !== undefined && !/^\d{1,2}$/.test(commaParts[1]))) throw new Error('format nominal tidak valid');
  const whole = commaParts[0];
  if (whole === '') throw new Error('format nominal tidak valid');
  if (whole.includes('.')) {
    const groups = whole.split('.');
    if (!/^[1-9]\d{0,2}$/.test(groups[0]) || groups.slice(1).some((group) => !/^\d{3}$/.test(group))) throw new Error('format nominal tidak valid');
  } else if (!/^\d+$/.test(whole)) throw new Error('format nominal tidak valid');
  const wholeDigits = canonicalizeDigits(whole.replaceAll('.', ''));
  const sen = commaParts[1] ?? '';
  const canonicalMajor = sen === '' ? wholeDigits : `${wholeDigits}.${sen}`;
  return formatMoneyMinorString(parseMoneyMajorDecimalString(canonicalMajor));
}

export function formatPolicyMoneyMinor(value: string | null): string {
  return value === null ? 'Tanpa limit' : rupiahAccountingMinor(value);
}

function integerField(raw: string, field: string, label: string, positive: boolean): { value?: number; error?: { field: string; message: string } } {
  if (!/^\d+$/.test(raw.trim())) return { error: { field, message: `${label} harus bilangan bulat.` } };
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < 0 || (positive && value === 0) || value > 3650) {
    return { error: { field, message: positive ? `${label} harus integer positif maksimal 3650.` : `${label} harus integer nol atau positif.` } };
  }
  return { value };
}

function serializeDimensions(draft: PolicyDraft, errors: Array<{ field: string; message: string }>): Record<string, unknown> {
  const dimensions: Record<string, unknown> = {};
  for (const key of DIMENSIONS) {
    const row = draft.dimensions[key];
    let value: string | number | null = null;
    if (row.limit.mode === 'value') {
      try {
        value = key === 'max_outstanding_amount' ? parseIdrInputToMinorString(row.limit.value) : integerField(row.limit.value, key, 'Nilai maksimum', false).value!;
      } catch {
        errors.push({ field: key, message: key === 'max_outstanding_amount' ? 'Nominal limit harus memakai format rupiah Indonesia yang valid.' : 'Nilai maksimum harus integer nol atau positif.' });
      }
      if (key !== 'max_outstanding_amount') {
        const parsed = integerField(row.limit.value, key, 'Nilai maksimum', false);
        if (parsed.error) errors.push(parsed.error);
        else value = parsed.value!;
      }
    }
    dimensions[key] = { limit: { mode: row.limit.mode, value }, action: row.action };
  }
  return dimensions;
}

export function serializeLevelPolicyDraft(draft: PolicyDraft, options: { level: 'tier' | 'customer'; creditEnabledChanged: boolean }): SerializeResult {
  const errors: Array<{ field: string; message: string }> = [];
  const due = draft.defaultDueDays.trim() === '' ? { value: null as number | null } : integerField(draft.defaultDueDays, 'defaultDueDays', 'Default tempo', true);
  if ('error' in due && due.error) errors.push(due.error);
  if (options.creditEnabledChanged && draft.reason.trim() === '') errors.push({ field: 'reason', message: 'Alasan wajib diisi saat mengubah status/default kredit.' });
  const dimensions = serializeDimensions(draft, errors);
  if (errors.length > 0) return { ok: false, errors };
  const patch: Record<string, unknown> = { defaultDueDays: due.value, dimensions };
  if (draft.reason.trim() !== '') patch.reason = draft.reason.trim();
  if (draft.creditEnabled !== 'unchanged') {
    patch[options.level === 'tier' ? 'defaultCreditEnabled' : 'creditEnabled'] = options.level === 'tier'
      ? draft.creditEnabled
      : draft.creditEnabled === 'true';
  }
  return { ok: true, patch };
}

export function serializeGlobalPolicyDraft(draft: GlobalPolicyDraft, options: { defaultCreditEnabledChanged?: boolean } = {}): SerializeResult {
  const errors: Array<{ field: string; message: string }> = [];
  const due = integerField(draft.defaultDueDays, 'defaultDueDays', 'Default tempo', true);
  if (due.error) errors.push(due.error);
  if (options.defaultCreditEnabledChanged === true && draft.reason.trim() === '') errors.push({ field: 'reason', message: 'Alasan wajib diisi saat mengubah status/default kredit.' });
  const dimensions: Record<string, unknown> = {};
  for (const key of DIMENSIONS) {
    const row = draft.dimensions[key];
    let value: string | number | null = null;
    if (row.value.trim() !== '') {
      if (key === 'max_outstanding_amount') {
        try { value = parseIdrInputToMinorString(row.value); }
        catch { errors.push({ field: key, message: 'Nominal limit harus memakai format rupiah Indonesia yang valid.' }); }
      } else {
        const parsed = integerField(row.value, key, 'Nilai maksimum', false);
        if (parsed.error) errors.push(parsed.error);
        else value = parsed.value!;
      }
    }
    dimensions[key] = { value, action: row.action };
  }
  if (errors.length > 0) return { ok: false, errors };
  const patch: Record<string, unknown> = { defaultDueDays: due.value, defaultCreditEnabled: draft.defaultCreditEnabled === 'true', dimensions };
  if (draft.reason.trim() !== '') patch.reason = draft.reason.trim();
  return { ok: true, patch };
}

export function creditPolicyCapabilities(me: { permissions: readonly string[] }): { canRead: boolean; canWrite: boolean; canWritePolicy: boolean } {
  return {
    canRead: me.permissions.includes('customer.read'),
    canWrite: me.permissions.includes('customer.write'),
    canWritePolicy: me.permissions.includes('customer.credit_policy.write'),
  };
}

export function policyActionLabel(action: string): string {
  if (action === 'allow') return 'Izinkan';
  if (action === 'warn') return 'Peringatkan';
  if (action === 'block') return 'Blokir';
  return 'Ikut level di atas';
}
