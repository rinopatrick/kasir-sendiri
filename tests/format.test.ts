import test from 'node:test';
import assert from 'node:assert/strict';
import { rupiah } from '../src/client/format.ts';

test('rupiah places a negative sign before the currency prefix', () => {
  assert.equal(rupiah(-500), '-Rp500');
  assert.equal(rupiah(114000), 'Rp114.000');
});
