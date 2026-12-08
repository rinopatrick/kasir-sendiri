import test from 'node:test';
import assert from 'node:assert/strict';
import { locationColumns, movementTypeLabel, stockDrillUsable } from '../src/client/screens/stock-model.ts';

test('location columns exclude in-transit and keep physical locations in id order', () => {
  const columns = locationColumns([{ id: 0, name: 'in-transit' }, { id: 3, name: 'gudang' }, { id: 1, name: 'utama' }, { id: 2, name: 'cabang' }], [1, 2, 3]);
  assert.deepEqual(columns.map((column) => column.name), ['utama', 'cabang', 'gudang']);
});

test('location columns never expose inaccessible locations as zero-stock columns', () => {
  // The server omits inaccessible quantity keys; absence is a visibility
  // boundary, not evidence that stock is zero. Columns and drill actions are
  // therefore derived from the same accessible operational scope as the data.
  const columns = locationColumns([{ id: 1, name: 'utama' }, { id: 2, name: 'cabang' }, { id: 3, name: 'gudang' }], [2]);
  assert.deepEqual(columns.map((column) => column.name), ['cabang']);
  assert.deepEqual(locationColumns([{ id: 1, name: 'utama' }], []), []);
});

test('stock drilldown is usable only inside accessible scope with movement-read authority', () => {
  assert.equal(stockDrillUsable(true, 2, [1, 2]), true);
  assert.equal(stockDrillUsable(false, 2, [1, 2]), false, 'movement authority is required even when stock summary is visible');
  assert.equal(stockDrillUsable(true, 3, [1, 2]), false, 'inaccessible locations never become drill targets');
  assert.equal(stockDrillUsable(true, 2, []), false);
});

test('movement type labels are operational Indonesian', () => {
  assert.equal(movementTypeLabel('sale'), 'penjualan');
  assert.equal(movementTypeLabel('purchase'), 'pembelian');
  assert.equal(movementTypeLabel('reversal'), 'reversal');
});

test('stock card in/out quantity text consumes row qtyExact exactly before legacy compatibility values', async () => {
  const { movementInOutQtyText } = await import('../src/client/screens/stock-model.ts');
  assert.deepEqual(movementInOutQtyText({ qtyExact: '1.25', exactStatus: { qtyExact: 'exact' }, masuk: 1.25, keluar: 0 }), { masukText: '1.25', keluarText: '', exact: true });
  assert.deepEqual(movementInOutQtyText({ qtyExact: '-2.500000', exactStatus: { qtyExact: 'exact' }, masuk: 0, keluar: 2.5 }), { masukText: '', keluarText: '2.5', exact: true });
  assert.deepEqual(movementInOutQtyText({ qtyExact: '1.25', exactStatus: { qtyExact: 'legacy_only' }, masuk: 1.25, keluar: 0 }), { masukText: 'legacy-only 1.25', keluarText: '', exact: false });
  assert.deepEqual(movementInOutQtyText({ qtyExact: undefined, masuk: 0.1234567, keluar: 0 }), { masukText: 'legacy dirty — exact tidak tersedia', keluarText: '', exact: false });
});
