import test from 'node:test';
import assert from 'node:assert/strict';
import { optionalIdrInputToMinorString, positiveQuantityInputToExactString } from '../src/client/exact-input.ts';

test('cashier IDR input converts Indonesian major-unit text to exact minor strings without Number', () => {
  assert.equal(optionalIdrInputToMinorString(''), '0');
  assert.equal(optionalIdrInputToMinorString('15.000'), '1500000');
  assert.equal(optionalIdrInputToMinorString('125.000,50'), '12500050');
  assert.equal(optionalIdrInputToMinorString('7'), '700');
  assert.throws(() => optionalIdrInputToMinorString('-1'), /negatif/i);
  assert.throws(() => optionalIdrInputToMinorString('1e6'), /format/i);
});

test('quantity operator input canonicalizes exact scale-6 decimal text and rejects lossy input', () => {
  assert.equal(positiveQuantityInputToExactString('1.250000'), '1.25');
  assert.equal(positiveQuantityInputToExactString('1,25'), '1.25');
  assert.equal(positiveQuantityInputToExactString('2'), '2');
  assert.throws(() => positiveQuantityInputToExactString('0'), /lebih dari nol/i);
  assert.throws(() => positiveQuantityInputToExactString('0.0000001'), /scale 6/i);
  assert.throws(() => positiveQuantityInputToExactString('1e0'), /decimal/i);
});
