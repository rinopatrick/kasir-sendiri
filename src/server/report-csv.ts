import { Buffer } from 'node:buffer';

export type CsvRow = readonly unknown[];

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  const numericText = /^-?\d+(?:\.\d+)?$/.test(text);
  if (!numericText && /^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function csvText(rows: readonly CsvRow[]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function csvBinary(rows: readonly CsvRow[]): Uint8Array {
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csvText(rows), 'utf8')]);
}

export function csvAttachmentHeaders(filename: string): Record<string, string> {
  if (!/^[a-z0-9][a-z0-9.-]*\.csv$/.test(filename)) throw new TypeError('csv filename must be a safe lowercase csv file name');
  return {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${filename}"`,
  };
}

export interface TrialBalanceCsvReport {
  rows: readonly {
    accountCode: string;
    accountName: string;
    accountType: string;
    normalBalance: string;
    debitMinor: string;
    creditMinor: string;
    balanceMinor: string;
  }[];
  totals: { debitMinor: string; creditMinor: string };
}

export function trialBalanceCsvRows(report: TrialBalanceCsvReport): CsvRow[] {
  return [
    ['Kode Akun', 'Nama Akun', 'Tipe Akun', 'Saldo Normal', 'Debit (minor)', 'Kredit (minor)', 'Saldo (minor)'],
    ...report.rows.map((row) => [row.accountCode, row.accountName, row.accountType, row.normalBalance, row.debitMinor, row.creditMinor, row.balanceMinor]),
    ['TOTAL', '', '', '', report.totals.debitMinor, report.totals.creditMinor, ''],
  ];
}

interface IncomeStatementRow {
  accountCode: string;
  accountName: string;
  amountMinor: string;
}

export interface IncomeStatementCsvReport {
  sections: {
    revenue: readonly IncomeStatementRow[];
    contraRevenue: readonly IncomeStatementRow[];
    expense: readonly IncomeStatementRow[];
    income: readonly IncomeStatementRow[];
  };
  totals: {
    grossRevenueMinor: string;
    contraRevenueMinor: string;
    netRevenueMinor: string;
    otherIncomeMinor: string;
    expenseMinor: string;
    netIncomeMinor: string;
  };
}

function incomeRows(label: string, rows: readonly IncomeStatementRow[]): CsvRow[] {
  return rows.map((row) => [label, row.accountCode, row.accountName, row.amountMinor]);
}

export function incomeStatementCsvRows(report: IncomeStatementCsvReport): CsvRow[] {
  return [
    ['Bagian', 'Kode Akun', 'Nama Akun', 'Nilai (minor)'],
    ...incomeRows('Pendapatan', report.sections.revenue),
    ...incomeRows('Pengurang pendapatan', report.sections.contraRevenue),
    ...incomeRows('Beban', report.sections.expense),
    ...incomeRows('Pendapatan lain', report.sections.income),
    ['TOTAL PENDAPATAN BRUTO', '', '', report.totals.grossRevenueMinor],
    ['TOTAL PENGURANG PENDAPATAN', '', '', report.totals.contraRevenueMinor],
    ['PENDAPATAN BERSIH', '', '', report.totals.netRevenueMinor],
    ['TOTAL PENDAPATAN LAIN', '', '', report.totals.otherIncomeMinor],
    ['TOTAL BEBAN', '', '', report.totals.expenseMinor],
    ['LABA BERSIH', '', '', report.totals.netIncomeMinor],
  ];
}
