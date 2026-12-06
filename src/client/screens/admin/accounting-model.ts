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

export function visibleAccountingReports(permissions: readonly string[]): readonly AccountingReportDefinition[] {
  const granted = new Set(permissions);
  return ACCOUNTING_REPORTS.filter((report) => granted.has(report.permission));
}

function groupedThousands(unsignedInteger: string): string {
  let output = '';
  for (let index = 0; index < unsignedInteger.length; index += 1) {
    const remaining = unsignedInteger.length - index;
    output += unsignedInteger[index];
    if (remaining > 1 && remaining % 3 === 1) output += '.';
  }
  return output;
}

/** Formats canonical minor-unit strings exactly; bigint-scale values never pass through Number. */
export function formatMinorUnits(minor: string): string {
  if (!/^-?\d+$/.test(minor)) return '—';
  const negative = minor.startsWith('-');
  const digits = negative ? minor.slice(1) : minor;
  const padded = digits.padStart(3, '0');
  const integer = groupedThousands(padded.slice(0, -2).replace(/^0+(?=\d)/, ''));
  const cents = padded.slice(-2);
  return `${negative ? '-' : ''}Rp${integer},${cents}`;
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
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function csvText(rows: readonly (readonly unknown[])[]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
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
