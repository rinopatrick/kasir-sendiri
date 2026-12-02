import test from 'node:test';
import assert from 'node:assert/strict';
import { locationColumns, movementTypeLabel } from '../src/client/screens/stock-model.ts';

test('location columns exclude in-transit and keep physical locations in id order', () => {
  const columns = locationColumns([{ id: 0, name: 'in-transit' }, { id: 3, name: 'gudang' }, { id: 1, name: 'utama' }, { id: 2, name: 'cabang' }]);
  assert.deepEqual(columns.map((column) => column.name), ['utama', 'cabang', 'gudang']);
});

test('movement type labels are operational Indonesian', () => {
  assert.equal(movementTypeLabel('sale'), 'penjualan');
  assert.equal(movementTypeLabel('purchase'), 'pembelian');
  assert.equal(movementTypeLabel('reversal'), 'reversal');
});
