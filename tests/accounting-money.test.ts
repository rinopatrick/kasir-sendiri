import test from 'node:test';
import assert from 'node:assert/strict';
import { divideExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits, rupiahToMinorUnits } from '../src/lib/exact-number.ts';

test('legacy decimal boundary converts exactly without binary float drift', () => {
  assert.equal(rupiahToMinorUnits(0.1 + 0.2), 30n);
  assert.equal(rupiahToMinorUnits('4999.995'), 500000n);
  assert.equal(rupiahToMinorUnits('0.005'), 1n);
});

test('inclusive tax division is exact rational before rounding', () => {
  const net = parseExactDecimal('100000');
  const divisor = parseExactDecimal('1.11');
  assert.equal(roundHalfUpToMinorUnits(divideExactDecimal(net, divisor)), 9009009n);
});

test('malformed non finite and exponent-like inputs are rejected', () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 'abc', '1e3', '', '  ']) {
    assert.throws(() => rupiahToMinorUnits(value as number | string));
  }
});
