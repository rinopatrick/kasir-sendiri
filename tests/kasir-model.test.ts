import test from 'node:test';
import assert from 'node:assert/strict';
import { lineSubtotal, paymentSettlement, paymentTotal, saleTotal } from '../src/client/screens/kasir-model.ts';

const item = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, unit: 'pcs' };
test('sale total uses raw discounted values', () => {
  assert.equal(saleTotal([{ item, qty: 2, unitPrice: 12000, discountPercent: 10 }]), 21600);
  assert.ok(Math.abs(lineSubtotal({ item, qty: 1, unitPrice: 10000, discountPercent: 33.333 }) - 6666.7) < 1e-9);
});

test('payment total sums independent channel rows and computes shortage or change', () => {
  const rows = [{ channelCode: 'cash', amount: 15000 }, { channelCode: 'qris', amount: 10000, bankId: 1 }];
  assert.equal(paymentTotal(rows), 25000);
  assert.deepEqual(paymentSettlement(24000, rows), { totalPaid: 25000, shortage: 0, change: 1000 });
  assert.deepEqual(paymentSettlement(30000, rows), { totalPaid: 25000, shortage: 5000, change: 0 });
});
