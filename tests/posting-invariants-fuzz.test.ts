import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generatePostingFuzzPlan,
  runPostingInvariantFuzz,
} from './helpers/posting-invariant-fuzz.ts';

const seeds = [20260211, 914777, 556677] as const;
const operationCount = 320;

test('posting fuzz operation plans are reproducible for fixed seeds', () => {
  for (const seed of seeds) {
    assert.deepEqual(
      generatePostingFuzzPlan(seed, operationCount),
      generatePostingFuzzPlan(seed, operationCount),
    );
  }
  assert.notDeepEqual(
    generatePostingFuzzPlan(seeds[0], operationCount),
    generatePostingFuzzPlan(seeds[1], operationCount),
  );
});

test(
  'seeded posting invariant fuzz preserves money stock and drawer invariants',
  { timeout: 240_000 },
  () => {
    const summaries = seeds.map((seed) =>
      runPostingInvariantFuzz({ seed, operationCount }),
    );
    const totals = summaries.reduce(
      (sum, summary) => ({
        operations: sum.operations + summary.executedOperations,
        refunds: sum.refunds + summary.coverage.refunds,
        creditSales: sum.creditSales + summary.coverage.creditSales,
        creditPayments: sum.creditPayments + summary.coverage.creditPayments,
        creditPaymentInterleavings:
          sum.creditPaymentInterleavings +
          summary.coverage.creditPaymentInterleavings,
        opnames: sum.opnames + summary.coverage.opnames,
        fractionalQuantities:
          sum.fractionalQuantities + summary.coverage.fractionalQuantities,
        largeQuantities: sum.largeQuantities + summary.coverage.largeQuantities,
        maxReverseStreak: Math.max(
          sum.maxReverseStreak,
          summary.coverage.maxReverseStreak,
        ),
      }),
      {
        operations: 0,
        refunds: 0,
        creditSales: 0,
        creditPayments: 0,
        creditPaymentInterleavings: 0,
        opnames: 0,
        fractionalQuantities: 0,
        largeQuantities: 0,
        maxReverseStreak: 0,
      },
    );

    assert.equal(totals.operations, seeds.length * operationCount);
    assert.ok(totals.refunds > 0, 'fuzz must execute refund operations');
    assert.ok(
      totals.creditSales > 0,
      'fuzz must execute credit sale operations',
    );
    assert.ok(
      totals.creditPayments > 0,
      'fuzz must execute credit payment operations',
    );
    assert.ok(
      totals.creditPaymentInterleavings > 0,
      'fuzz must interleave credit sale/payment activity',
    );
    assert.ok(totals.opnames > 0, 'fuzz must execute stock opname operations');
    assert.ok(
      totals.fractionalQuantities > 0,
      'fuzz must execute fractional quantity operations',
    );
    assert.ok(
      totals.largeQuantities > 0,
      'fuzz must execute large quantity operations',
    );
    assert.ok(
      totals.maxReverseStreak >= 3,
      'fuzz must execute consecutive reversal operations',
    );
  },
);
