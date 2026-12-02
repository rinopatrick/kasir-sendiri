import test from 'node:test';
import assert from 'node:assert/strict';
import { lineSubtotal, saleTotal } from '../src/client/screens/kasir-model.ts';

const item = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, unit: 'pcs' };
test('sale total uses raw discounted values', () => {
  assert.equal(saleTotal([{ item, qty: 2, unitPrice: 12000, discountPercent: 10 }]), 21600);
  assert.ok(Math.abs(lineSubtotal({ item, qty: 1, unitPrice: 10000, discountPercent: 33.333 }) - 6666.7) < 1e-9);
});
