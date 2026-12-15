import { Buffer } from 'node:buffer';
import { legacyQuantityProjectionText } from '../lib/quantity-projection.ts';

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

type IncomeStatementRow = Record<string, string | number>;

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

export function csvDownload(filename: string, rows: readonly CsvRow[]): { status: number; binaryBody: Uint8Array; headers: Record<string, string> } {
  return { status: 200, binaryBody: csvBinary(rows), headers: csvAttachmentHeaders(filename) };
}

export interface ReceivableAgingCsvItem {
  invoiceId: string;
  documentNo: string;
  customerId: string;
  customerName: string;
  documentDate: string;
  dueDate: string;
  originalAmountMinor: string | null;
  originalAmountUnknown: boolean;
  initialOutstandingMinor: string;
  outstandingAmountMinor: string;
  daysOverdue: number;
  originLocationId: number;
  sourceType: 'sale' | 'opening_balance';
  status: 'cancelled' | 'paid' | 'partial' | 'open';
  lastPaymentDate: string | null;
}

function receivableStatusLabel(status: ReceivableAgingCsvItem['status']): string {
  return { cancelled: 'dibatalkan', paid: 'lunas', partial: 'sebagian', open: 'terbuka' }[status];
}

function receivableSourceLabel(sourceType: ReceivableAgingCsvItem['sourceType']): string {
  return sourceType === 'sale' ? 'penjualan' : 'saldo awal';
}

export function receivableAgingCsvRows(items: readonly ReceivableAgingCsvItem[]): CsvRow[] {
  const totalOutstanding = items.reduce((sum, item) => sum + BigInt(item.outstandingAmountMinor), 0n).toString();
  return [
    ['ID Invoice', 'Nomor Dokumen', 'ID Pelanggan', 'Nama Pelanggan', 'Tanggal Dokumen', 'Jatuh Tempo', 'Hari Keterlambatan', 'Nilai Dokumen (minor)', 'Nilai Dokumen Tidak Diketahui', 'Piutang Awal (minor)', 'Sisa Piutang (minor)', 'Status', 'Lokasi Asal', 'Sumber', 'Pembayaran Terakhir'],
    ...items.map((item) => [
      item.invoiceId,
      item.documentNo,
      item.customerId,
      item.customerName,
      item.documentDate,
      item.dueDate,
      item.daysOverdue,
      item.originalAmountMinor ?? '',
      item.originalAmountUnknown ? 'ya' : 'tidak',
      item.initialOutstandingMinor,
      item.outstandingAmountMinor,
      receivableStatusLabel(item.status),
      item.originLocationId,
      receivableSourceLabel(item.sourceType),
      item.lastPaymentDate ?? '',
    ]),
    ['TOTAL', '', '', '', '', '', '', '', '', '', totalOutstanding, '', '', '', ''],
  ];
}

export interface StockCardCsvRow {
  createdAt: string;
  type: string;
  refId: string | null;
  note: string | null;
  masuk: number;
  keluar: number;
  saldo: number;
  qtyExact?: string;
  exactStatus?: { qtyExact?: string };
  unitCostMinor?: string | null;
  unitPriceMinor?: string | null;
  discountPercentExact?: string | null;
}

export interface StockCardCsvReport {
  saldoAwal: number;
  totalMasuk: number;
  totalKeluar: number;
  saldoAkhir: number;
  rows: readonly StockCardCsvRow[];
}

function movementTypeCsvLabel(type: string): string {
  const labels: Record<string, string> = { sale: 'penjualan', purchase: 'pembelian', transfer: 'transfer', adjust: 'penyesuaian', reversal: 'reversal', bundle_out: 'bundle keluar' };
  return labels[type] ?? type;
}

function quantityStatusCsvLabel(status: string | undefined): string {
  if (status === 'exact') return 'exact';
  if (status === 'legacy_only') return 'legacy-only';
  if (status === 'dirty_legacy') return 'legacy kotor';
  if (status === 'unavailable') return 'tidak tersedia';
  return '';
}

function legacyQuantityCell(value: number): string {
  return value === 0 ? '' : legacyQuantityProjectionText(value);
}

function movementInOutCsvCells(row: StockCardCsvRow): { masuk: string; keluar: string } {
  if (row.qtyExact !== undefined && row.exactStatus?.qtyExact === 'exact') {
    if (row.qtyExact.startsWith('-')) return { masuk: '', keluar: row.qtyExact.slice(1) };
    if (/^0(?:\.0+)?$/.test(row.qtyExact)) return { masuk: '', keluar: '' };
    return { masuk: row.qtyExact, keluar: '' };
  }
  return { masuk: legacyQuantityCell(row.masuk), keluar: legacyQuantityCell(row.keluar) };
}

export function stockCardCsvRows(report: StockCardCsvReport, meta: { itemId: number; locationName: string }): CsvRow[] {
  return [
    ['Tanggal', 'Kantor', 'Jenis', 'No/Ref', 'Keterangan', 'Masuk', 'Keluar', 'Saldo', 'Status Kuantitas', 'Biaya Satuan (minor)', 'Harga Jual (minor)', 'Diskon (%)'],
    ...report.rows.map((row) => {
      const qty = movementInOutCsvCells(row);
      return [
        row.createdAt.slice(0, 16).replace('T', ' '),
        meta.locationName,
        movementTypeCsvLabel(row.type),
        row.refId ?? '',
        row.note ?? '',
        qty.masuk,
        qty.keluar,
        legacyQuantityProjectionText(row.saldo),
        quantityStatusCsvLabel(row.exactStatus?.qtyExact),
        row.unitCostMinor ?? '',
        row.unitPriceMinor ?? '',
        row.discountPercentExact ?? '',
      ];
    }),
    ['RINGKASAN'],
    ['Item ID', meta.itemId],
    ['Lokasi', meta.locationName],
    ['Saldo awal', legacyQuantityProjectionText(report.saldoAwal)],
    ['Total masuk', legacyQuantityProjectionText(report.totalMasuk)],
    ['Total keluar', legacyQuantityProjectionText(report.totalKeluar)],
    ['Saldo akhir', legacyQuantityProjectionText(report.saldoAkhir)],
  ];
}
