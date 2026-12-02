import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTime, movementLocationLabel, rupiah } from '../src/client/format.ts';

test('formats rupiah without rounding movement values', () => {
  assert.equal(rupiah(12000), 'Rp12.000');
  assert.equal(rupiah(12000.5), 'Rp12.000,5');
});
test('labels transfer endpoints compactly', () => {
  assert.equal(movementLocationLabel('utama', null), 'utama → luar');
  assert.equal(movementLocationLabel(null, 'gudang'), 'luar → gudang');
});

test('formats movement datetime to minute precision', () => {
  assert.equal(formatDateTime('2026-12-02T04:32:41.123Z'), '2026-12-02 04:32');
});
