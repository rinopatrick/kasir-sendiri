import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function source(path: string): string {
  return readFileSync(new URL(`../src/client/${path}`, import.meta.url), 'utf8');
}

test('cashier submits exact-only sale and drawer mutation fields while legacy server compatibility remains server-side', () => {
  const kasir = source('screens/KasirScreen.tsx');
  assert.ok(kasir.includes('saleSubmissionPayload('), 'sale payload must be built through the exact submission seam');
  assert.ok(kasir.includes('openingFloatMinor: parseIdrInputToMinorString(openingFloat)'));
  assert.ok(kasir.includes('countedCashMinor: parseIdrInputToMinorString(countedCash)'));
  assert.equal(kasir.includes('openingFloat: Number('), false);
  assert.equal(kasir.includes('countedCash: Number('), false);
  assert.equal(kasir.includes('qty: line.qty'), false);
  assert.equal(kasir.includes('unitPrice: line.unitPrice'), false);
  assert.equal(kasir.includes('discountPercent: line.discountPercent'), false);
  assert.equal(kasir.includes('amount: moneyInput'), false);
});

test('cashier renders exact minor money through decision-0016 formatter instead of legacy numeric fields', () => {
  const kasir = source('screens/KasirScreen.tsx');
  assert.ok(kasir.includes('rupiahExactMinor'));
  assert.ok(kasir.includes('session.openingFloatMinor'));
  assert.ok(kasir.includes('closeReport.expectedCashMinor'));
  assert.ok(kasir.includes('closeReport.countedCashMinor'));
  assert.ok(kasir.includes('closeReport.differenceMinor'));
  assert.ok(kasir.includes('result.changeMinor'));
  assert.equal(kasir.includes('rupiah(session.openingFloat)'), false);
  assert.equal(kasir.includes('rupiah(result.change)'), false);
  assert.equal(kasir.includes('rupiah(line.unitPrice)'), false);
});

test('transfer submits qtyExact and renders exact quantities exact-first', () => {
  const transfer = source('screens/TransferScreen.tsx');
  assert.ok(transfer.includes('positiveQuantityInputToExactString(qty)'));
  assert.ok(transfer.includes('transferSubmissionPayload('));
  assert.ok(transfer.includes('transfer.qtyExact'));
  assert.equal(transfer.includes('qty: quantity'), false);
});

test('payment evidence targets carry exact amountMinor strings end to end', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  const model = source('screens/attachment-model.ts');
  assert.ok(model.includes('amountMinor: string'));
  assert.ok(panel.includes('rupiahExactMinor(target.amountMinor)'));
  assert.equal(panel.includes('rupiah(target.amount)'), false);
});


test('exact minor display implementation is shared rather than divergently duplicated', () => {
  const accountingModel = source('screens/admin/accounting-model.ts');
  assert.ok(accountingModel.includes('rupiahAccountingMinor'));
  assert.equal(accountingModel.includes('function groupedThousands'), false, 'accounting must not keep a private minor-unit grouping implementation');
  assert.equal(accountingModel.includes('padStart(3'), false, 'accounting must not keep private scale-2 splitting logic');
});

test('backoffice money surfaces use fixed two-decimal accounting formatting while cashier stays retail', () => {
  for (const path of ['screens/PiutangScreen.tsx', 'screens/OpnameScreen.tsx', 'screens/admin/AttachmentsScreen.tsx', 'screens/admin/SalesReturnsScreen.tsx']) {
    const text = source(path);
    assert.ok(text.includes('rupiahAccountingMinor'), `${path} must use fixed-scale backoffice money formatting`);
    assert.equal(text.includes('rupiahExactMinor'), false, `${path} must not hide trailing ,00 on a backoffice surface`);
  }
  const cashier = source('screens/KasirScreen.tsx');
  assert.ok(cashier.includes('rupiahExactMinor'), 'cashier/retail may hide trailing ,00 under decision 0016');
});

test('stock and transfer quantity rendering pass through canonical exact/projection text seams', () => {
  const stock = source('screens/StockScreen.tsx');
  const transfer = source('screens/TransferScreen.tsx');
  assert.ok(stock.includes('legacyQuantityProjectionText'));
  assert.ok(transfer.includes('legacyQuantityProjectionText'));
  assert.equal(stock.includes('{item.total}'), false);
  assert.equal(stock.includes('{card.saldoAwal}'), false);
  assert.equal(stock.includes('{row.saldo}'), false);
  assert.equal(transfer.includes('legacy-only ${transfer.qty}'), false);
});

test('exact client input helpers never route exact money or quantity through Number or parseFloat', () => {
  const input = source('exact-input.ts');
  assert.equal(input.includes('Number('), false);
  assert.equal(input.includes('parseFloat'), false);
});
