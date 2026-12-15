import { rupiahAccountingMinor } from '../../format.ts';
export type AccountingReportKey =
  | 'journal'
  | 'gl'
  | 'trial-balance'
  | 'income-statement'
  | 'balance-sheet'
  | 'cash-flow'
  | 'cash-position'
  | 'inventory-valuation'
  | 'clearing-aging';

export interface AccountingReportDefinition {
  key: AccountingReportKey;
  label: string;
  permission: 'accounting.journal.read' | 'accounting.reconciliation.read';
  endpoint: string;
  periodMode: 'range' | 'as-of' | 'journal';
}

export const ACCOUNTING_REPORTS: readonly AccountingReportDefinition[] = Object.freeze([
  Object.freeze({ key: 'journal', label: 'Jurnal', permission: 'accounting.journal.read', endpoint: '/api/accounting/journal', periodMode: 'journal' }),
  Object.freeze({ key: 'gl', label: 'Buku besar', permission: 'accounting.journal.read', endpoint: '/api/accounting/gl', periodMode: 'range' }),
  Object.freeze({ key: 'trial-balance', label: 'Neraca saldo', permission: 'accounting.journal.read', endpoint: '/api/accounting/trial-balance', periodMode: 'range' }),
  Object.freeze({ key: 'income-statement', label: 'Laba rugi', permission: 'accounting.journal.read', endpoint: '/api/accounting/income-statement', periodMode: 'range' }),
  Object.freeze({ key: 'balance-sheet', label: 'Neraca', permission: 'accounting.journal.read', endpoint: '/api/accounting/balance-sheet', periodMode: 'as-of' }),
  Object.freeze({ key: 'cash-flow', label: 'Arus kas', permission: 'accounting.journal.read', endpoint: '/api/accounting/cash-flow', periodMode: 'range' }),
  Object.freeze({ key: 'cash-position', label: 'Posisi kas/bank', permission: 'accounting.reconciliation.read', endpoint: '/api/accounting/reconciliation/cash-bank', periodMode: 'as-of' }),
  Object.freeze({ key: 'inventory-valuation', label: 'Valuasi persediaan', permission: 'accounting.reconciliation.read', endpoint: '/api/accounting/reconciliation/inventory', periodMode: 'as-of' }),
  Object.freeze({ key: 'clearing-aging', label: 'Aging clearing', permission: 'accounting.reconciliation.read', endpoint: '/api/accounting/reconciliation/clearing', periodMode: 'as-of' }),
]);

export function accountingReportFromSearch(search: string): AccountingReportKey {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const key = params.get('report') ?? 'journal';
  return ACCOUNTING_REPORTS.some((report) => report.key === key) ? key as AccountingReportKey : 'journal';
}

export function accountingReportDefinition(key: AccountingReportKey): AccountingReportDefinition {
  return ACCOUNTING_REPORTS.find((report) => report.key === key) ?? ACCOUNTING_REPORTS[0];
}

export interface AccountingServerExportFilter {
  from: string | null;
  to: string | null;
  locationId: number | null;
}

/** Server CSV is authoritative for the primary accountant accounting reports; other report kinds keep the legacy client export fallback. */
export function accountingReportServerExportPath(report: AccountingReportKey, filter: AccountingServerExportFilter): string | null {
  if (report !== 'trial-balance' && report !== 'income-statement') return null;
  const params = new URLSearchParams();
  if (filter.from !== null) params.set('from', filter.from);
  if (filter.to !== null) params.set('to', filter.to);
  if (filter.locationId !== null) params.set('locationId', String(filter.locationId));
  const query = params.toString();
  const endpoint = `${accountingReportDefinition(report).endpoint}/export`;
  return query === '' ? endpoint : `${endpoint}?${query}`;
}

export function visibleAccountingReports(permissions: readonly string[]): readonly AccountingReportDefinition[] {
  const granted = new Set(permissions);
  return ACCOUNTING_REPORTS.filter((report) => granted.has(report.permission));
}

/** Formats canonical minor-unit strings exactly through the shared decision-0016 accounting formatter. */
export function formatMinorUnits(minor: string): string {
  return rupiahAccountingMinor(minor);
}

export function costAmountLabel(minor: string | null): string {
  return minor === null ? 'Disembunyikan' : formatMinorUnits(minor);
}

export interface AccountingPeriodDraft {
  report: AccountingReportKey;
  from: string;
  to: string;
  locationId: string;
  accountId: string;
}

export type AccountingPeriodSerialization = { ok: true; query: string } | { ok: false; error: string };

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

function positiveIntegerText(value: string): boolean {
  if (!/^\d+$/.test(value)) return false;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0;
}

/** Input hygiene for report query strings. Server remains the authorization and accounting authority. */
export function serializeAccountingPeriod(draft: AccountingPeriodDraft): AccountingPeriodSerialization {
  const params = new URLSearchParams();
  if (draft.from !== '') {
    if (!validDate(draft.from)) return { ok: false, error: 'Tanggal awal laporan tidak valid.' };
    params.append('from', draft.from);
  }
  if (draft.to !== '') {
    if (!validDate(draft.to)) return { ok: false, error: 'Tanggal akhir laporan tidak valid.' };
    params.append('to', draft.to);
  }
  if (draft.from !== '' && draft.to !== '' && draft.from > draft.to) {
    return { ok: false, error: 'Tanggal awal tidak boleh setelah tanggal akhir.' };
  }
  if (draft.locationId !== '') {
    if (!positiveIntegerText(draft.locationId)) return { ok: false, error: 'ID lokasi harus berupa bilangan bulat positif.' };
    params.append('locationId', String(Number(draft.locationId)));
  }
  if (draft.accountId !== '') {
    if (!positiveIntegerText(draft.accountId)) return { ok: false, error: 'Akun buku besar harus dipilih.' };
    params.append('accountId', String(Number(draft.accountId)));
  }
  if (draft.report === 'gl' && draft.accountId === '') return { ok: false, error: 'Pilih akun untuk membuka buku besar.' };
  return { ok: true, query: params.toString() };
}

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  const numericText = /^-?\d+(?:\.\d+)?$/.test(text);
  if (!numericText && /^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function csvText(rows: readonly (readonly unknown[])[]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}


export type KeyedReportState<T> =
  | { status: 'idle'; reportKey: AccountingReportKey }
  | { status: 'loading'; reportKey: AccountingReportKey }
  | { status: 'error'; reportKey: AccountingReportKey; error: string }
  | { status: 'ready'; reportKey: AccountingReportKey; data: T };

/** Prevents one report's payload from being rendered under another tab while the next request is in flight. */
export function selectKeyedReportState<T>(state: KeyedReportState<T>, reportKey: AccountingReportKey): KeyedReportState<T> {
  if (state.reportKey === reportKey) return state;
  return { status: 'loading', reportKey };
}


/** Reversal is a once-only forward chain action; the server remains the enforcement authority. */
export function journalReversalAvailable(entry: { reversalOf: string | null; reversals: readonly unknown[] }, canReverse: boolean): boolean {
  return canReverse && entry.reversalOf === null && entry.reversals.length === 0;
}

export function journalChainLabel(entry: { reversalOf: string | null; correctionOf: string | null }): string {
  if (entry.reversalOf !== null) return `Reversal dari ${entry.reversalOf}`;
  if (entry.correctionOf !== null) return `Koreksi dari ${entry.correctionOf}`;
  return 'Jurnal asli';
}

export type DrawerDecisionSubmission =
  | { ok: true; body: { cashSessionId: number; decision: 'accept_short' | 'accept_over' | 'no_variance'; reason: string; idempotencyKey: string; approval?: { approvalId: string; code: string } } }
  | { ok: false; error: string };

/** Input hygiene only; decision authorization, sign validation, approval consumption, and audit remain server-owned. */
export function drawerVarianceDecisionSubmission(input: {
  cashSessionId: number;
  varianceMinor: string;
  decision: string;
  reason: string;
  approvalCode: string;
  approvalId?: string;
  idempotencyKey: string;
}): DrawerDecisionSubmission {
  if (!/^-?\d+$/.test(input.varianceMinor)) return { ok: false, error: 'Selisih kas tidak valid.' };
  if (input.decision !== 'accept_short' && input.decision !== 'accept_over' && input.decision !== 'no_variance') {
    return { ok: false, error: 'Pilih keputusan selisih kas.' };
  }
  const negative = input.varianceMinor.startsWith('-') && input.varianceMinor !== '-0';
  const positive = /^[1-9]/.test(input.varianceMinor);
  if ((input.decision === 'accept_short' && !negative) || (input.decision === 'accept_over' && !positive) || (input.decision === 'no_variance' && (negative || positive))) {
    return { ok: false, error: 'Keputusan tidak cocok dengan tanda selisih kas.' };
  }
  const reason = input.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan keputusan wajib diisi.' };
  const approvalCode = input.approvalCode.trim();
  if (approvalCode.length > 0 && !/^[A-Za-z0-9-]{6,80}$/.test(approvalCode)) {
    return { ok: false, error: 'Format kode approval tidak valid.' };
  }
  const result: { cashSessionId: number; decision: 'accept_short' | 'accept_over' | 'no_variance'; reason: string; idempotencyKey: string; approval?: { approvalId: string; code: string } } = {
    cashSessionId: input.cashSessionId,
    decision: input.decision,
    reason,
    idempotencyKey: input.idempotencyKey,
  };
  if (approvalCode.length > 0) {
    const approvalId = input.approvalId?.trim() ?? '';
    if (approvalId.length === 0) return { ok: false, error: 'Approval ID wajib diisi bersama kode approval.' };
    result.approval = { approvalId, code: approvalCode };
  }
  return { ok: true, body: result };
}

export function drawerDecisionLabel(decision: string): string {
  if (decision === 'accept_short') return 'terima kekurangan kas';
  if (decision === 'accept_over') return 'terima kelebihan kas';
  return 'tidak ada selisih';
}
