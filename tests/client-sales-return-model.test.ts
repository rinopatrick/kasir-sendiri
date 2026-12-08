import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCreateSalesReturnBody,
  compareExactQty,
  createReturnWorkflow,
  normalizeReturnQtyInput,
  returnLineErrors,
  selectedReturnLines,
  settlementOptionsForSale,
  settlementSubmitBlockReason,
  type ReturnLineDraft,
} from '../src/client/screens/sales-return-model.ts';
import type { ReturnableSaleReadModel } from '../src/client/sales-return-api.ts';
import { ApiError } from '../src/client/types.ts';
import { readFileSync } from 'node:fs';

const saleRead: ReturnableSaleReadModel = {
  sale: {
    refId: '1/JL/LOC/1226',
    locationId: 1,
    createdAt: '2026-12-02T04:32:41.000Z',
    totalMinor: '1000000',
    totalPaidMinor: '1000000',
    totalFinancedMinor: '0',
    changeMinor: '0',
    payments: [
      { allocationId: 9, channelCode: 'cash', bankId: null, amountMinor: '600000', createsReceivable: false },
      { allocationId: 10, channelCode: 'qris', bankId: 1, amountMinor: '400000', createsReceivable: false },
    ],
    eligibility: { status: 'eligible', reasons: [] },
  },
  lines: [{
    originalMovementId: 123,
    itemId: 45,
    sku: 'ABC',
    name: 'Item uji',
    originalQtyText: '2.000000',
    returnedQty: '0.500000',
    remainingQty: '1.500000',
    unitPriceText: '5000.00',
    discountPercentText: '0.000000',
    eligibility: { status: 'eligible', reasons: [] },
  }],
};

test('return qty input normalizes only exact positive scale-6 decimal strings', () => {
  assert.equal(normalizeReturnQtyInput('1'), '1.000000');
  assert.equal(normalizeReturnQtyInput('1,5'), '1.500000');
  assert.equal(normalizeReturnQtyInput(' 1.25 '), '1.250000');
  assert.equal(normalizeReturnQtyInput('0'), null);
  assert.equal(normalizeReturnQtyInput('-1'), null);
  assert.equal(normalizeReturnQtyInput('1.0000001'), null);
  assert.equal(normalizeReturnQtyInput('abc'), null);
});

test('exact quantity comparison does not pass through binary floating point', () => {
  assert.equal(compareExactQty('0.300000', '0.3'), 0);
  assert.equal(compareExactQty('1.010000', '1.009999'), 1);
  assert.equal(compareExactQty('0.999999', '1.000000'), -1);
});

test('line validation blocks over-remaining qty visibly and preserves exact qty strings', () => {
  const valid: ReturnLineDraft = { qty: '1.5', condition: 'sellable', inspectionNote: 'segel utuh', selected: true };
  assert.deepEqual(selectedReturnLines(saleRead.lines, { 123: valid }), [
    { originalMovementId: 123, qty: '1.500000', condition: 'sellable', inspectionNote: 'segel utuh' },
  ]);
  const over: ReturnLineDraft = { ...valid, qty: '1.500001' };
  assert.deepEqual(returnLineErrors(saleRead.lines, { 123: over }), { 123: 'Qty melebihi sisa yang dapat diretur.' });
});

test('empty selected line validation uses the required operational copy', () => {
  assert.deepEqual(returnLineErrors(saleRead.lines, {}), { form: 'Pilih minimal satu item retur.' });
});

test('settlement choices are explicit original-payment allocations and separate cash from external claims', () => {
  assert.deepEqual(settlementOptionsForSale(saleRead.sale), [
    { key: 'allocation-9', originalPaymentAllocationId: 9, channelCode: 'cash', bankId: null, amountMinor: '600000', settlementKind: 'drawer_cash_out' },
    { key: 'allocation-10', originalPaymentAllocationId: 10, channelCode: 'qris', bankId: 1, amountMinor: '400000', settlementKind: 'external_repayment_claim' },
  ]);
});

test('cash settlement explains missing open session before submit without inventing exact cash availability', () => {
  const cash = settlementOptionsForSale(saleRead.sale)[0];
  const qris = settlementOptionsForSale(saleRead.sale)[1];
  assert.equal(settlementSubmitBlockReason({ settlement: cash, hasOpenCashSession: false }), 'Refund tunai membutuhkan sesi laci terbuka. Server tetap memvalidasi saldo kas exact saat menyimpan.');
  assert.equal(settlementSubmitBlockReason({ settlement: cash, hasOpenCashSession: true }), null);
  assert.equal(settlementSubmitBlockReason({ settlement: qris, hasOpenCashSession: false }), null);
});

test('cashier workflow exposes the contract state machine and keeps success immutable', () => {
  assert.deepEqual(createReturnWorkflow({ status: 'idle' }, { type: 'lookup' }), { status: 'loadingSale' });
  assert.deepEqual(createReturnWorkflow({ status: 'loadingSale' }, { type: 'saleLoaded' }), { status: 'saleReady' });
  assert.deepEqual(createReturnWorkflow({ status: 'saleReady' }, { type: 'submit' }), { status: 'posting' });
  assert.deepEqual(createReturnWorkflow({ status: 'posting' }, { type: 'approvalRequired' }), { status: 'approvalRequired' });
  assert.deepEqual(createReturnWorkflow({ status: 'posting' }, { type: 'succeeded' }), { status: 'success' });
  assert.deepEqual(createReturnWorkflow({ status: 'success' }, { type: 'submit' }), { status: 'success' });
});

test('cashier workflow can deliberately start a fresh return after immutable success', () => {
  assert.deepEqual(createReturnWorkflow({ status: 'success' }, { type: 'submit' }), { status: 'success' }, 'success must never be overwritten by accidental resubmit');
  assert.deepEqual(createReturnWorkflow({ status: 'success' }, { type: 'reset' }), { status: 'idle' }, 'only explicit reset starts the next independent return');
});

test('cashier workflow allows a corrected retry after a submit failure', () => {
  assert.deepEqual(createReturnWorkflow({ status: 'saleReady' }, { type: 'submit' }), { status: 'posting' });
  assert.deepEqual(createReturnWorkflow({ status: 'posting' }, { type: 'failed' }), { status: 'error' });
  assert.deepEqual(createReturnWorkflow({ status: 'error' }, { type: 'submit' }), { status: 'posting' }, 'corrected input must be resubmittable after validation/conflict failure');
  assert.deepEqual(createReturnWorkflow({ status: 'approvalRequired' }, { type: 'submit' }), { status: 'posting' });
  assert.deepEqual(createReturnWorkflow({ status: 'posting' }, { type: 'approvalFailed' }), { status: 'approvalRequired' }, 'approval-invalid must keep modal payload visible for correction');
});

test('create body is exact, approval-aware, and never carries cost/HPP or client-computed totals', () => {
  const body = buildCreateSalesReturnBody({
    idempotencyKey: 'idem-1',
    sale: saleRead,
    cashSessionId: 7,
    reasonCategory: 'defective',
    reasonNote: 'barang tidak berfungsi',
    lines: [{ originalMovementId: 123, qty: '1.000000', condition: 'damaged', inspectionNote: 'retak' }],
    settlement: settlementOptionsForSale(saleRead.sale)[1],
    approval: { approvalId: 'apr-1', code: '123456' },
  });
  assert.deepEqual(body, {
    idempotencyKey: 'idem-1',
    receiptMode: 'anchored',
    referenceSaleRef: '1/JL/LOC/1226',
    locationId: 1,
    reasonCategory: 'defective',
    reasonNote: 'barang tidak berfungsi',
    lines: [{ originalMovementId: 123, qty: '1.000000', condition: 'damaged', inspectionNote: 'retak' }],
    refund: { channelCode: 'qris', bankId: 1, originalPaymentAllocationId: 10 },
    approval: { approvalId: 'apr-1', code: '123456' },
  });
  assert.equal(JSON.stringify(body).includes('cost'), false);
  assert.equal(JSON.stringify(body).includes('refundTotal'), false);
  assert.ok(!('cashSessionId' in body), 'external repayment claims must not allocate a drawer session');
});

test('cash settlement body carries the open drawer session', () => {
  const body = buildCreateSalesReturnBody({
    idempotencyKey: 'idem-cash',
    sale: saleRead,
    cashSessionId: 7,
    reasonCategory: 'defective',
    reasonNote: 'barang tidak berfungsi',
    lines: [{ originalMovementId: 123, qty: '1.000000', condition: 'sellable' }],
    settlement: settlementOptionsForSale(saleRead.sale)[0],
  });
  assert.equal(body.cashSessionId, 7);
  assert.equal(body.refund.channelCode, 'cash');
});

test('approval-required error payload remains available for the modal instead of being flattened away', () => {
  const body = { error: 'approval required', code: 'APPROVAL_REQUIRED', approvalRequest: { actionType: 'sales_return.create', reason: 'x', payload: { version: 'sales-return-v1' } } };
  const error = new ApiError('approval required', 403, 'APPROVAL_REQUIRED', body);
  assert.equal(error.body, body);
});


test('cashier refund screen wiring keeps permission copy, exact states, noncash claim doctrine, and no money arithmetic', () => {
  const app = String(readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8'));
  const auth = String(readFileSync(new URL('../src/client/auth.ts', import.meta.url), 'utf8'));
  const screen = String(readFileSync(new URL('../src/client/screens/SalesReturnScreen.tsx', import.meta.url), 'utf8'));
  assert.ok(auth.includes("'#/retur'"), 'cashier retur hash module must be registered additively');
  assert.ok(app.includes("activeRoute === '#/retur' && <SalesReturnScreen"), 'cashier retur screen must be routed');
  assert.match(screen, /Akun ini tidak punya izin membuat retur\./);
  assert.match(screen, /Masukkan atau scan nomor struk untuk memulai retur\./);
  assert.match(screen, /Memuat struk…/);
  assert.match(screen, /role="status"/);
  assert.match(screen, /role="alert"/);
  assert.match(screen, /Pilih minimal satu item retur\./);
  assert.match(screen, /Refund non-tunai dicatat sebagai klaim pembayaran eksternal sampai diverifikasi; bukti foto tidak otomatis memverifikasi\./);
  assert.match(screen, /tidak ada edit atau hapus riwayat/i, 'reversal-only doctrine must be visible');
  assert.match(screen, /Total refund final dihitung server/, 'client must not fabricate authoritative refund arithmetic');
  assert.match(screen, /submitDisabled = busy \|\| workflow\.status === 'success' \|\| saleRead === null \|\| saleBlocked \|\| Object\.keys\(lineErrors\)\.length > 0/, 'mixed valid/invalid selected lines must block submit instead of silently dropping invalid lines');
  assert.doesNotMatch(screen, /refundTotalMinor\s*[+*\/-]/, 'screen must not derive refund money client-side');
  assert.doesNotMatch(screen, /Hapus retur|Edit retur/, 'return history must not expose edit/delete affordances');
});
