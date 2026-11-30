import test from 'node:test';
import assert from 'node:assert/strict';
import { movementLocationLabel, rupiah } from '../src/client/format.ts';

test('formats rupiah without rounding movement values', () => {
  assert.equal(rupiah(12000), 'Rp12.000');
  assert.equal(rupiah(12000.5), 'Rp12.000,5');
});
test('labels transfer endpoints compactly', () => {
  assert.equal(movementLocationLabel('utama', null), 'utama → luar');
  assert.equal(movementLocationLabel(null, 'gudang'), 'luar → gudang');
});
