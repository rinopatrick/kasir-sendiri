import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combineIndependentEstimates,
  fitBivariateNoIntercept,
  fitStrictLinear,
} from '../ops/archive-cutoff-rehearsal-2026-12/analyze-rehearsal.ts';

test('strict linear regression through origin fits exact proportional evidence', () => {
  const fit = fitStrictLinear([
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 3, y: 6 },
  ], 10);
  assert.equal(fit.slope, 2);
  assert.equal(fit.targetMs, 20);
  assert.deepEqual(fit.ci95Ms, [20, 20]);
  assert.equal(fit.residualDf, 2);
});

test('bivariate no-intercept regression fits additive scan plus copy evidence', () => {
  const fit = fitBivariateNoIntercept([
    { x1: 1, x2: 10, y: 3 + 50 },
    { x1: 2, x2: 5, y: 6 + 25 },
    { x1: 4, x2: 2, y: 12 + 10 },
    { x1: 3, x2: 7, y: 9 + 35 },
  ], { x1: 2, x2: 4 });
  assert.equal(Math.round(fit.coefficients.x1 * 1e9) / 1e9, 3);
  assert.equal(Math.round(fit.coefficients.x2 * 1e9) / 1e9, 5);
  assert.equal(Math.round(fit.targetMs * 1e9) / 1e9, 26);
  assert.equal(fit.coefficients.x1 >= 0, true);
  assert.equal(fit.coefficients.x2 >= 0, true);
});

test('independent estimate combination sums means and variances without summing upper bounds', () => {
  const combined = combineIndependentEstimates([
    { label: 'a', targetMs: 100, ci95Ms: [90, 110], variance: 25, residualDf: 5 },
    { label: 'b', targetMs: 50, ci95Ms: [40, 60], variance: 25, residualDf: 5 },
  ]);
  assert.equal(combined.targetMs, 150);
  assert.equal(combined.variance, 50);
  assert.equal(combined.conservativeFullyCorrelatedUpperMs, 170);
  assert.equal(combined.ci95Ms[1] < 170, true);
});
