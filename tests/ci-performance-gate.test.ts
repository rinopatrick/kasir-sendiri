import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { CI_CRITICAL_PERFORMANCE_BUDGETS, CI_SCALE_PROFILE, evaluatePerformanceBudgets, runCiPerformanceGate } from '../scripts/scale/ci-performance-gate.ts';
import type { ScaleRehearsalReport } from '../scripts/scale/rehearse-production-scale.ts';

test('performance budget evaluation passes when every critical measurement is within budget', () => {
  const benchmarks = CI_CRITICAL_PERFORMANCE_BUDGETS.map((budget) => ({
    name: budget.name,
    ms: { p50: budget.budgetMs },
  }));

  const evaluation = evaluatePerformanceBudgets(benchmarks);

  assert.equal(evaluation.passed, true);
  assert.deepEqual(evaluation.failures, []);
  assert.equal(evaluation.results.length, CI_CRITICAL_PERFORMANCE_BUDGETS.length);
});

test('performance budget evaluation fails when a critical measurement exceeds budget', () => {
  const budget = CI_CRITICAL_PERFORMANCE_BUDGETS[0];
  const evaluation = evaluatePerformanceBudgets([{ name: budget.name, ms: { p50: budget.budgetMs + 0.001 } }]);

  assert.equal(evaluation.passed, false);
  assert.equal(evaluation.failures.length, CI_CRITICAL_PERFORMANCE_BUDGETS.length);
  assert.equal(evaluation.failures[0]?.name, budget.name);
  assert.equal(evaluation.failures[0]?.measuredP50Ms, budget.budgetMs + 0.001);
});

test('performance budget evaluation reports missing critical measurements as failures', () => {
  const evaluation = evaluatePerformanceBudgets([]);

  assert.equal(evaluation.passed, false);
  assert.equal(evaluation.failures.length, CI_CRITICAL_PERFORMANCE_BUDGETS.length);
  assert.ok(evaluation.failures.every((failure) => failure.missing));
});

test('ci scale profile keeps the production catalog shape while reducing sales volume', () => {
  assert.equal(CI_SCALE_PROFILE.sales, 10_000);
  assert.equal(CI_SCALE_PROFILE.items, 10_000);
  assert.equal(CI_SCALE_PROFILE.customers, 500);
  assert.equal(CI_SCALE_PROFILE.days, 120);
  assert.equal(CI_SCALE_PROFILE.transferPairs, 100);
});

test('critical budgets preserve documented baselines with roughly 2.5x CI headroom', () => {
  const expected = new Map([
    ['kasir-scan-search', { baselineMs: 3.815, budgetMs: 10 }],
    ['kasir-bootstrap-catalog', { baselineMs: 340.559, budgetMs: 860 }],
    ['piutang-open-items', { baselineMs: 64.359, budgetMs: 170 }],
    ['report-trial-balance', { baselineMs: 1_360.681, budgetMs: 3_410 }],
  ]);
  assert.equal(CI_CRITICAL_PERFORMANCE_BUDGETS.length, expected.size);
  for (const budget of CI_CRITICAL_PERFORMANCE_BUDGETS) {
    assert.deepEqual({ baselineMs: budget.baselineMs, budgetMs: budget.budgetMs }, expected.get(budget.name));
    const headroom = budget.budgetMs / budget.baselineMs;
    assert.ok(headroom >= 2 && headroom <= 3, `${budget.name} headroom ${headroom}`);
  }
});

test('ci performance gate writes a pass report from rehearsal benchmarks', async (t) => {
  const artifactRoot = mkdtempSync(join(tmpdir(), 'kasir-ci-perf-gate-test-'));
  t.after(() => rmSync(artifactRoot, { recursive: true, force: true }));
  const rehearsalReport = {
    generatedAt: '2026-12-14T00:00:00.000Z',
    profile: CI_SCALE_PROFILE,
    seed: { counts: { saleDocuments: 10_000 }, seedMs: 1, datasetHash: 'seed-hash' },
    databaseBytes: 123,
    benchmarks: CI_CRITICAL_PERFORMANCE_BUDGETS.map((budget) => ({
      name: budget.name,
      path: `test:${budget.name}`,
      iterations: 1,
      ms: { min: budget.budgetMs, p50: budget.budgetMs, p95: budget.budgetMs, max: budget.budgetMs, mean: budget.budgetMs },
      rowsOrBytes: 1,
      thresholdMs: budget.budgetMs,
      withinThreshold: true,
    })),
    writeOperations: [],
    backup: { durationMs: 1, bytes: 1, sha256: 'sha', backupId: 'backup', formatVersion: 2, verifyDurationMs: 1, verificationResult: 'pass', drillDurationMs: null, drillResult: null, withinThreshold: true, thresholdMs: 1 },
    memory: { rounds: 1, samples: [], rssDeltaMaxBytes: 0, rssDeltaLastBytes: 0, thresholdBytes: 1, withinThreshold: true },
    thresholds: { benchmarks: {}, memoryRssGrowthBytes: 1, backupDurationMs: 1 },
    verifyNotes: [],
  } as unknown as ScaleRehearsalReport;

  const report = await runCiPerformanceGate({
    artifactRoot,
    benchmarkIterations: 1,
    runRehearsal: async () => rehearsalReport,
  });

  assert.equal(report.passed, true);
  assert.equal(report.profile.sales, 10_000);
  const written = JSON.parse(readFileSync(join(artifactRoot, 'ci-performance-gate-report.json'), 'utf8')) as { passed: boolean; results: unknown[] };
  assert.equal(written.passed, true);
  assert.equal(written.results.length, CI_CRITICAL_PERFORMANCE_BUDGETS.length);
});

test('ci performance gate resolves a relative artifact root before entering the scale rehearsal', async (t) => {
  const artifactParent = join(process.cwd(), 'artifacts');
  mkdirSync(artifactParent, { recursive: true });
  const artifactRoot = mkdtempSync(join(artifactParent, 'ci-perf-gate-test-'));
  t.after(() => rmSync(artifactRoot, { recursive: true, force: true }));
  const relativeArtifactRoot = relative(process.cwd(), artifactRoot);
  assert.equal(isAbsolute(relativeArtifactRoot), false, 'test fixture must exercise a relative artifact root');
  const expectedArtifactRoot = artifactRoot;
  const rehearsalReport = {
    generatedAt: '2026-12-14T00:00:00.000Z',
    profile: CI_SCALE_PROFILE,
    seed: { counts: { saleDocuments: 10_000 }, seedMs: 1, datasetHash: 'seed-hash' },
    databaseBytes: 123,
    benchmarks: CI_CRITICAL_PERFORMANCE_BUDGETS.map((budget) => ({
      name: budget.name,
      path: `test:${budget.name}`,
      iterations: 1,
      ms: { min: budget.budgetMs, p50: budget.budgetMs, p95: budget.budgetMs, max: budget.budgetMs, mean: budget.budgetMs },
      rowsOrBytes: 1,
      thresholdMs: budget.budgetMs,
      withinThreshold: true,
    })),
    writeOperations: [],
    backup: { durationMs: 1, bytes: 1, sha256: 'sha', backupId: 'backup', formatVersion: 2, verifyDurationMs: 1, verificationResult: 'pass', drillDurationMs: null, drillResult: null, withinThreshold: true, thresholdMs: 1 },
    memory: { rounds: 1, samples: [], rssDeltaMaxBytes: 0, rssDeltaLastBytes: 0, thresholdBytes: 1, withinThreshold: true },
    thresholds: { benchmarks: {}, memoryRssGrowthBytes: 1, backupDurationMs: 1 },
    verifyNotes: [],
  } as unknown as ScaleRehearsalReport;
  let rehearsalArtifactRoot: string | undefined;

  const report = await runCiPerformanceGate({
    artifactRoot: relativeArtifactRoot,
    benchmarkIterations: 1,
    runRehearsal: async (options) => {
      rehearsalArtifactRoot = options.artifactRoot;
      return rehearsalReport;
    },
  });

  assert.equal(rehearsalArtifactRoot, expectedArtifactRoot);
  assert.equal(isAbsolute(rehearsalArtifactRoot ?? ''), true);
  assert.equal(report.scaleRehearsalReportPath, join(expectedArtifactRoot, 'scale-rehearsal-report.json'));
  assert.equal(isAbsolute(report.scaleRehearsalReportPath), true);
});

test('ci performance gate rejects an empty artifact root before entering the scale rehearsal', async () => {
  let rehearsalStarted = false;

  await assert.rejects(
    runCiPerformanceGate({
      artifactRoot: '',
      benchmarkIterations: 1,
      runRehearsal: async () => {
        rehearsalStarted = true;
        throw new Error('rehearsal should not start');
      },
    }),
    /performance artifact path must be a non-empty local path without NUL/,
  );
  assert.equal(rehearsalStarted, false);
});

test('ci performance gate returns a failing report instead of throwing when budgets are exceeded', async (t) => {
  const artifactRoot = mkdtempSync(join(tmpdir(), 'kasir-ci-perf-gate-test-'));
  t.after(() => rmSync(artifactRoot, { recursive: true, force: true }));
  const rehearsalReport = {
    generatedAt: '2026-12-14T00:00:00.000Z',
    profile: CI_SCALE_PROFILE,
    seed: { counts: { saleDocuments: 10_000 }, seedMs: 1, datasetHash: 'seed-hash' },
    databaseBytes: 123,
    benchmarks: [{ name: 'kasir-bootstrap-catalog', path: '/api/bootstrap', iterations: 1, ms: { min: 9999, p50: 9999, p95: 9999, max: 9999, mean: 9999 }, rowsOrBytes: 1, thresholdMs: 1, withinThreshold: false }],
    writeOperations: [],
    backup: { durationMs: 1, bytes: 1, sha256: 'sha', backupId: 'backup', formatVersion: 2, verifyDurationMs: 1, verificationResult: 'pass', drillDurationMs: null, drillResult: null, withinThreshold: true, thresholdMs: 1 },
    memory: { rounds: 1, samples: [], rssDeltaMaxBytes: 0, rssDeltaLastBytes: 0, thresholdBytes: 1, withinThreshold: true },
    thresholds: { benchmarks: {}, memoryRssGrowthBytes: 1, backupDurationMs: 1 },
    verifyNotes: [],
  } as unknown as ScaleRehearsalReport;

  const report = await runCiPerformanceGate({
    artifactRoot,
    benchmarkIterations: 1,
    runRehearsal: async () => rehearsalReport,
  });

  assert.equal(report.passed, false);
  assert.ok(report.failures.some((failure) => failure.name === 'kasir-bootstrap-catalog' && failure.measuredP50Ms === 9999));
  assert.ok(report.failures.some((failure) => failure.name === 'report-trial-balance' && failure.missing));
});
