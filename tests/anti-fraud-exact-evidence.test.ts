import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareObservedToThreshold,
  legacyMajorRupiahEvidenceToMoneyMinor,
  legacyPercentEvidenceToPercentRate,
  legacyQuantityEvidenceToQuantity,
  moneyMinorToApiString,
  percentToApiString,
  quantityToApiString,
} from '../src/fraud/exact-evidence.ts';
import { moneyMinorFromUnits, percentFromUnits, quantityFromUnits } from '../src/lib/exact-values.ts';

test('legacy numeric evidence converts exactly to canonical scaled units', () => {
  assert.equal(moneyMinorToApiString(legacyMajorRupiahEvidenceToMoneyMinor('12000.50', 'sale total')), '1200050');
  assert.equal(quantityToApiString(legacyQuantityEvidenceToQuantity('2.5', 'qty')), '2.5');
  assert.equal(percentToApiString(legacyPercentEvidenceToPercentRate('12.5')), '12.5');
  assert.equal(moneyMinorToApiString(legacyMajorRupiahEvidenceToMoneyMinor(-1000, 'cash difference')), '-100000');
});

test('legacy numeric evidence rejects non-finite malformed negative-zero and precision overflow', () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 'abc', '-0', '-0.00']) {
    assert.throws(() => legacyMajorRupiahEvidenceToMoneyMinor(value, 'money'), /finite|decimal|negative zero|malformed/i, String(value));
  }
  assert.throws(() => legacyMajorRupiahEvidenceToMoneyMinor('1.001', 'money'), /scale 2/i);
  assert.throws(() => legacyQuantityEvidenceToQuantity('1.0000001', 'qty'), /scale 6/i);
  assert.throws(() => legacyPercentEvidenceToPercentRate('1.0000001'), /scale 6/i);
});

test('threshold comparison is exact and explicit by kind and comparator', () => {
  const money1 = moneyMinorFromUnits(1000000n);
  const money2 = moneyMinorFromUnits(1000000n);
  assert.equal(compareObservedToThreshold(money1, money2, 'gte'), true);
  assert.equal(compareObservedToThreshold(money1, money2, 'gt'), false);
  assert.equal(compareObservedToThreshold(quantityFromUnits(3000000n), quantityFromUnits(3000000n), 'eq'), true);
  assert.equal(compareObservedToThreshold(percentFromUnits(1000000n), percentFromUnits(999999n), 'gt'), true);
  assert.throws(() => compareObservedToThreshold(money1, quantityFromUnits(1n), 'gte'), /kind mismatch/i);
  assert.throws(() => compareObservedToThreshold({ ...money1, scale: 3 } as never, money2, 'gte'), /scale mismatch/i);
});
