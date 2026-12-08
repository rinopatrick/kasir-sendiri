export type ManualHoldSerializeResult =
  | { ok: true; patch: Record<string, unknown> }
  | { ok: false; errors: Array<{ field: string; message: string }> };

export function manualHoldCapabilities(me: { permissions: readonly string[] }): { canWriteHold: boolean } {
  return { canWriteHold: me.permissions.includes('customer.credit_hold.write') };
}

export function manualHoldEditorState(input: { canWriteHold: boolean; customerStatus: string }): {
  visible: boolean;
  disabled: boolean;
  disabledReason: string | null;
} {
  if (!input.canWriteHold) return { visible: false, disabled: false, disabledReason: null };
  if (input.customerStatus === 'merged') {
    return { visible: true, disabled: true, disabledReason: 'Customer merged bersifat terminal dan manual hold tidak dapat diubah.' };
  }
  return { visible: true, disabled: false, disabledReason: null };
}

function validBusinessDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function serializeManualHoldDraft(draft: { active: boolean; reason: string; validUntil: string; approvalId?: string; approvalCode?: string }): ManualHoldSerializeResult {
  const errors: Array<{ field: string; message: string }> = [];
  const reason = draft.reason.trim();
  const validUntil = draft.validUntil.trim();
  const approvalId = (draft.approvalId ?? '').trim();
  const approvalCode = (draft.approvalCode ?? '').trim();
  if (reason === '') errors.push({ field: 'reason', message: 'Alasan manual hold wajib diisi.' });
  else if (reason.length > 500) errors.push({ field: 'reason', message: 'Alasan manual hold maksimal 500 karakter.' });
  if (validUntil !== '' && !validBusinessDate(validUntil)) errors.push({ field: 'validUntil', message: 'Tanggal berlaku harus memakai format YYYY-MM-DD yang valid.' });
  else if (!draft.active && validUntil !== '') errors.push({ field: 'validUntil', message: 'Tanggal berlaku hanya dipakai saat hold aktif.' });
  if ((approvalId === '') !== (approvalCode === '')) errors.push({ field: 'approval', message: 'Approval ID dan kode satu kali harus diisi bersama, atau dikosongkan untuk meminta approval baru.' });
  if (errors.length > 0) return { ok: false, errors };
  const patch: Record<string, unknown> = { active: draft.active, reason, validUntil: draft.active && validUntil !== '' ? validUntil : null };
  if (approvalId !== '') patch.approval = { approvalId, code: approvalCode };
  return { ok: true, patch };
}
