import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReturnLineComputation, legacyQuantityNumber, parseQuantityText, quantityText, scaledUnitsFromDecimalText } from '../src/sales-returns/exact-math.ts';
import type { OriginalSaleLineEvidence } from '../src/sales-returns/types.ts';

function evidence(overrides: Partial<OriginalSaleLineEvidence> = {}): OriginalSaleLineEvidence {
  return {
    originalMovementId: 1, itemId: 2, originalQtyScaled: 3_000000n, originalQtyText: '3.000000',
    unitPriceText: '10000.00', discountPercentText: '10.000000', unitCostText: '4321.123456789', legacyRejectionReasons: [],
    ...overrides,
  };
}

test('cumulative exact return math is monotonic and full return equals original line', () => {
  const e = evidence();
  const first = computeReturnLineComputation({ evidence: e, qtyBeforeScaled: 0n, qtyAfterScaled: 1_250000n, condition: 'sellable' });
  assert.equal(first.qtyText, '1.250000');
  assert.equal(first.grossReversalMinor, 1_250000n);
  assert.equal(first.discountReversalMinor, 125000n);
  assert.equal(first.refundMinor, 1_125000n);
  const second = computeReturnLineComputation({ evidence: e, qtyBeforeScaled: 1_250000n, qtyAfterScaled: 3_000000n, condition: 'sellable' });
  assert.equal(first.grossReversalMinor + second.grossReversalMinor, 3_000000n);
  assert.equal(first.discountReversalMinor + second.discountReversalMinor, 300000n);
  assert.equal(first.costReversalMinor + second.costReversalMinor, 1_296337n);
});

test('damaged lines never reverse cost and zero refund is rejected', () => {
  const damaged = computeReturnLineComputation({ evidence: evidence(), qtyBeforeScaled: 0n, qtyAfterScaled: 1_000000n, condition: 'damaged' });
  assert.equal(damaged.costReversalMinor, 0n);
  assert.throws(() => computeReturnLineComputation({ evidence: evidence({ unitPriceText: '0.01' }), qtyBeforeScaled: 0n, qtyAfterScaled: 1n, condition: 'sellable' }), /refund_amount_zero/);
});

test('quantity and legacy precision are exact and fail closed', () => {
  assert.equal(parseQuantityText('1.000001'), 1_000001n);
  assert.throws(() => parseQuantityText('1.0000001'), /scale|malformed/i);
  assert.equal(quantityText(1_000001n), '1.000001');
  assert.equal(scaledUnitsFromDecimalText('2.5', 6, 'qty'), 2_500000n);
  assert.throws(() => scaledUnitsFromDecimalText('2.5000001', 6, 'qty'), /legacy_precision_unsupported/);
  assert.throws(() => legacyQuantityNumber(9_007_199_254_740_991n), /cannot be represented in legacy movement projection/, 'finite-but-inexact REAL projections must fail closed');
});
