import { parseIdrInputToMinorString } from './customer-policy-model.ts';

export type CreditEvaluationSerializeResult =
  | { ok: true; patch: Record<string, unknown> }
  | { ok: false; errors: Array<{ field: string; message: string }> };

export function creditEvaluationCapabilities(me: { permissions: readonly string[] }): { canCreateEvaluation: boolean } {
  return { canCreateEvaluation: me.permissions.includes('customer.credit_evaluation.create') };
}

export function creditEvaluationAvailability(exposure: { status: 'exact' | 'unavailable'; reason?: string | null; outstandingAmountMinor?: string | null; openDocumentCount?: number | null }): {
  evaluationAvailability: 'ready' | 'unavailable';
  reason: string | null;
} {
  if (exposure.status !== 'exact') {
    return { evaluationAvailability: 'unavailable', reason: 'Exposure piutang belum tersedia; evaluasi proyeksi tidak dapat dianggap final' };
  }
  return { evaluationAvailability: 'ready', reason: null };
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

function utcDayNumber(value: string): number {
  return Math.floor(Date.parse(`${value}T00:00:00Z`) / 86400000);
}

export function serializeCreditEvaluationDraft(draft: {
  proposedFinancedAmount: string;
  transactionDate: string;
  dueDate: string;
  sourceDocumentHash: string;
}): CreditEvaluationSerializeResult {
  const errors: Array<{ field: string; message: string }> = [];
  let proposedFinancedAmountMinor: string | null = null;
  try {
    proposedFinancedAmountMinor = parseIdrInputToMinorString(draft.proposedFinancedAmount);
    if (BigInt(proposedFinancedAmountMinor) <= 0n) errors.push({ field: 'proposedFinancedAmount', message: 'Nominal pembiayaan harus lebih besar dari nol.' });
  } catch {
    errors.push({ field: 'proposedFinancedAmount', message: 'Nominal pembiayaan harus memakai format rupiah Indonesia yang valid.' });
  }
  const transactionDate = draft.transactionDate.trim();
  const dueDate = draft.dueDate.trim();
  const sourceDocumentHash = draft.sourceDocumentHash.trim();
  if (!validBusinessDate(transactionDate)) errors.push({ field: 'transactionDate', message: 'Tanggal transaksi harus memakai format YYYY-MM-DD yang valid.' });
  if (!validBusinessDate(dueDate)) errors.push({ field: 'dueDate', message: 'Tanggal jatuh tempo harus memakai format YYYY-MM-DD yang valid.' });
  else if (validBusinessDate(transactionDate) && utcDayNumber(dueDate) < utcDayNumber(transactionDate)) errors.push({ field: 'dueDate', message: 'Tanggal jatuh tempo tidak boleh mendahului tanggal transaksi.' });
  if (!/^[0-9a-f]{64}$/.test(sourceDocumentHash)) errors.push({ field: 'sourceDocumentHash', message: 'Hash dokumen sumber harus 64 karakter hex lowercase.' });
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    patch: {
      proposedFinancedAmountMinor,
      transactionDate,
      dueDate,
      sourceDocumentHash,
    },
  };
}

export function creditDecisionLabel(decision: string): string {
  if (decision === 'allowed') return 'Diizinkan';
  if (decision === 'warned') return 'Diizinkan dengan peringatan';
  if (decision === 'blocked') return 'Diblokir';
  if (decision === 'override_required') return 'Butuh approval override';
  return decision;
}
