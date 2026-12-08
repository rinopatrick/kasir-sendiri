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
