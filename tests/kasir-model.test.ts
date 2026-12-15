import test from 'node:test';
import assert from 'node:assert/strict';
import { buildItemSkuLookup, createCartIdempotencySession, drawerPanelState, findItemByScan, lineSubtotalMinor, paymentSettlement, paymentTotalMinor, saleSubmissionPayload, saleTotalMinor } from '../src/client/screens/kasir-model.ts';

const item = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, priceMinor: '1200000', unit: 'pcs' };

test('sale exact preview uses minor-string arithmetic and explicit half-up rounding', () => {
  const line = { item, qtyExact: '2', unitPriceMinor: '1200000', discountPercentExact: '10' };
  assert.equal(lineSubtotalMinor(line), '2160000');
  assert.equal(saleTotalMinor([line]), '2160000');
  assert.equal(lineSubtotalMinor({ item, qtyExact: '1', unitPriceMinor: '1000000', discountPercentExact: '33.333' }), '666670');
});

test('payment exact preview sums independent channel rows and computes shortage or change in minor units', () => {
  const rows = [{ channelCode: 'cash', amountMinor: '1500000' }, { channelCode: 'qris', amountMinor: '1000000', bankId: 1 }];
  assert.equal(paymentTotalMinor(rows), '2500000');
  assert.deepEqual(paymentSettlement('2400000', rows), { totalPaidMinor: '2500000', shortageMinor: '0', changeMinor: '100000' });
  assert.deepEqual(paymentSettlement('3000000', rows), { totalPaidMinor: '2500000', shortageMinor: '500000', changeMinor: '0' });
});

test('payment exact preview stays accurate above the JavaScript safe integer boundary', () => {
  assert.equal(paymentTotalMinor([{ channelCode: 'cash', amountMinor: '9007199254740993' }, { channelCode: 'cash', amountMinor: '1' }]), '9007199254740994');
});

test('sale submission payload emits only exact money quantity and percent fields', () => {
  const payload = saleSubmissionPayload({
    locationId: 1,
    cashSessionId: 7,
    idempotencyKey: 'sale-key',
    lines: [{ item, qtyExact: '0.5', unitPriceMinor: '1200000', discountPercentExact: '10' }],
    payments: [{ channelCode: 'cash', amountMinor: '540000' }],
  }) as Record<string, unknown>;
  const line = (payload.lines as Array<Record<string, unknown>>)[0];
  const payment = (payload.payments as Array<Record<string, unknown>>)[0];
  assert.equal(line.qtyExact, '0.5');
  assert.equal(line.unitPriceMinor, '1200000');
  assert.equal(line.discountPercentExact, '10');
  assert.equal(payment.amountMinor, '540000');
  for (const legacy of ['qty', 'unitPrice', 'discountPercent']) assert.equal(legacy in line, false, `${legacy} must not be submitted`);
  assert.equal('amount' in payment, false);
});

test('cart idempotency session reuses one key for identical repeated submissions and rotates only for a new cart', () => {
  const generated: string[] = [];
  const session = createCartIdempotencySession(() => {
    const key = `cart-key-${generated.length + 1}`;
    generated.push(key);
    return key;
  });
  const input = {
    locationId: 1,
    cashSessionId: 7,
    lines: [{ item, qtyExact: '0.5', unitPriceMinor: '1200000', discountPercentExact: '10' }],
    payments: [{ channelCode: 'cash', amountMinor: '540000' }],
  };

  const first = saleSubmissionPayload({ ...input, idempotencyKey: session.keyForSubmit() });
  const retry = saleSubmissionPayload({ ...input, idempotencyKey: session.keyForSubmit() });
  assert.equal(retry.idempotencyKey, first.idempotencyKey);
  assert.deepEqual(retry, first);
  assert.equal(generated.length, 1, 'repeated submits of one cart must not mint another key');

  session.finishCart();
  const newCart = saleSubmissionPayload({ ...input, idempotencyKey: session.keyForSubmit() });
  assert.notEqual(newCart.idempotencyKey, first.idempotencyKey);
  assert.equal(generated.length, 2, 'a genuinely new cart gets exactly one new key');
  assert.equal(saleSubmissionPayload({ ...input, idempotencyKey: session.keyForSubmit() }).idempotencyKey, newCart.idempotencyKey);
  assert.equal(generated.length, 2);
});

test('cashier scan lookup preserves exact SKU behavior, case folding, trimming, and first bootstrap match', () => {
  const first = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, priceMinor: '1200000', unit: 'pcs' };
  const duplicateLater = { id: 2, sku: 'sp-59', name: 'duplikat fixture yang tidak mungkin melalui database production', price: 1, priceMinor: '100', unit: 'pcs' };
  const other = { id: 3, sku: 'ABC', name: 'item lain', price: 500, priceMinor: '50000', unit: 'pcs' };
  const lookup = buildItemSkuLookup([first, duplicateLater, other]);

  assert.equal(findItemByScan(lookup, 'SP-59'), first);
  assert.equal(findItemByScan(lookup, 'sp-59'), first, 'input case folds exactly like the existing cashier scan');
  assert.equal(findItemByScan(lookup, '  Sp-59  '), first, 'input trims exactly like the existing cashier scan');
  assert.equal(findItemByScan(lookup, 'ABC'), other);
  assert.equal(findItemByScan(lookup, 'SP'), undefined, 'partial SKU input remains a miss');
  assert.equal(findItemByScan(lookup, 'missing-scan'), undefined);
  assert.equal(findItemByScan(lookup, ''), undefined);
});

test('drawer panel degrades to the honest empty state when no location is operable — even with full permissions', () => {
  assert.deepEqual(
    drawerPanelState({ activeLocationId: null, hasOpenSession: false, canOpenDrawer: true, canCloseDrawer: false }),
    { kind: 'no-operable-location' },
  );
  assert.deepEqual(
    drawerPanelState({ activeLocationId: null, hasOpenSession: true, canOpenDrawer: true, canCloseDrawer: true }),
    { kind: 'no-operable-location' },
  );
});

test('drawer panel renders the open form only with a real working location and open permission', () => {
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 1, hasOpenSession: false, canOpenDrawer: true, canCloseDrawer: false }),
    { kind: 'open-form' },
  );
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 1, hasOpenSession: false, canOpenDrawer: false, canCloseDrawer: false }),
    { kind: 'open-forbidden' },
  );
});

test('drawer panel renders the close form only when the actor may close the open session', () => {
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 2, hasOpenSession: true, canOpenDrawer: true, canCloseDrawer: true }),
    { kind: 'close-form' },
  );
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 2, hasOpenSession: true, canOpenDrawer: true, canCloseDrawer: false }),
    { kind: 'session-readonly' },
  );
});
