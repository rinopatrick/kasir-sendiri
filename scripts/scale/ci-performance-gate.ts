import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertLocalWorkingPath } from '../../src/lib/local-paths.ts';
import { PRODUCTION_SCALE_PROFILE, type ScaleSeedProfile } from './seed-production-scale.ts';
import { runScaleRehearsal, type ScaleRehearsalOptions, type ScaleRehearsalReport } from './rehearse-production-scale.ts';


export const CI_SCALE_PROFILE: ScaleSeedProfile = Object.freeze({
  ...PRODUCTION_SCALE_PROFILE,
  sales: 10_000,
  transferPairs: 100,
  opnameSessions: 1,
  opnameLinesPerSession: 10,
});

export interface CriticalPerformanceBudget {
  name: string;
  baselineMs: number;
  budgetMs: number;
  baselineSource: string;
}

export interface PerformanceBenchmarkSample {
  name: string;
  ms: { p50: number };
}

export interface PerformanceBudgetResult {
  name: string;
  baselineMs: number;
  budgetMs: number;
  measuredP50Ms: number | null;
  withinBudget: boolean;
  missing: boolean;
  baselineSource: string;
}

export interface PerformanceBudgetEvaluation {
  passed: boolean;
  results: PerformanceBudgetResult[];
  failures: PerformanceBudgetResult[];
}

export const CI_CRITICAL_PERFORMANCE_BUDGETS: readonly CriticalPerformanceBudget[] = Object.freeze([
  Object.freeze({
    name: 'kasir-scan-search',
    baselineMs: 3.815,
    budgetMs: 10,
    baselineSource: 'docs/reviews/scale-revalidation-2026-12.md §3: build lookup p50 3.565 ms plus 10k worst-case lookups at p50 0.000025 ms each',
  }),
  Object.freeze({
    name: 'kasir-bootstrap-catalog',
    baselineMs: 340.559,
    budgetMs: 860,
    baselineSource: 'docs/reviews/scale-revalidation-2026-12.md §3: warm endpoint p50 340.559 ms',
  }),
  Object.freeze({
    name: 'piutang-open-items',
    baselineMs: 64.359,
    budgetMs: 170,
    baselineSource: 'docs/reviews/scale-revalidation-2026-12.md §3: warm endpoint p50 64.359 ms',
  }),
  Object.freeze({
    name: 'report-trial-balance',
    baselineMs: 1_360.681,
    budgetMs: 3_410,
    baselineSource: 'docs/reviews/scale-revalidation-2026-12.md §2: endpoint p50 1,360.681 ms',
  }),
]);

export function evaluatePerformanceBudgets(
  benchmarks: readonly PerformanceBenchmarkSample[],
  budgets: readonly CriticalPerformanceBudget[] = CI_CRITICAL_PERFORMANCE_BUDGETS,
): PerformanceBudgetEvaluation {
  const byName = new Map(benchmarks.map((benchmark) => [benchmark.name, benchmark]));
  const results = budgets.map((budget) => {
    const benchmark = byName.get(budget.name);
    const measuredP50Ms = benchmark?.ms.p50 ?? null;
    const withinBudget = measuredP50Ms !== null && measuredP50Ms <= budget.budgetMs;
    return {
      name: budget.name,
      baselineMs: budget.baselineMs,
      budgetMs: budget.budgetMs,
      measuredP50Ms,
      withinBudget,
      missing: benchmark === undefined,
      baselineSource: budget.baselineSource,
    };
  });
  const failures = results.filter((result) => !result.withinBudget);
  return { passed: failures.length === 0, results, failures };
}

export interface CiPerformanceGateReport {
  generatedAt: string;
  passed: boolean;
  profile: ScaleSeedProfile;
  benchmarkIterations: number;
  seedMs: number;
  databaseBytes: number;
  saleDocuments: number;
  scaleRehearsalReportPath: string;
  results: PerformanceBudgetResult[];
  failures: PerformanceBudgetResult[];
}

export interface RunCiPerformanceGateOptions {
  artifactRoot: string;
  benchmarkIterations?: number;
  memoryRounds?: number;
  runRehearsal?: (options: ScaleRehearsalOptions) => Promise<ScaleRehearsalReport>;
}

export async function runCiPerformanceGate(options: RunCiPerformanceGateOptions): Promise<CiPerformanceGateReport> {
  const artifactRoot = assertLocalWorkingPath(options.artifactRoot, { noun: 'performance artifact' });
  mkdirSync(artifactRoot, { recursive: true });
  const benchmarkIterations = options.benchmarkIterations ?? 7;
  const runRehearsal = options.runRehearsal ?? runScaleRehearsal;
  const rehearsal = await runRehearsal({
    profile: CI_SCALE_PROFILE,
    artifactRoot,
    benchmarkIterations,
    memoryRounds: options.memoryRounds ?? 2,
    backupDrill: false,
    writeRehearsal: false,
  });
  const evaluation = evaluatePerformanceBudgets(rehearsal.benchmarks);
  const report: CiPerformanceGateReport = {
    generatedAt: new Date().toISOString(),
    passed: evaluation.passed,
    profile: rehearsal.profile,
    benchmarkIterations,
    seedMs: rehearsal.seed.seedMs,
    databaseBytes: rehearsal.databaseBytes,
    saleDocuments: rehearsal.seed.counts.saleDocuments,
    scaleRehearsalReportPath: join(artifactRoot, 'scale-rehearsal-report.json'),
    results: evaluation.results,
    failures: evaluation.failures,
  };
  writeFileSync(join(artifactRoot, 'ci-performance-gate-report.json'), JSON.stringify(report, null, 2));
  return report;
}

function formatMeasuredMs(value: number | null): string {
  return value === null ? 'missing' : `${value.toFixed(3)} ms`;
}

const invokedAsScript = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedAsScript) {
  const artifactRoot = process.env.KASIR_PERF_CI_ARTIFACT_ROOT ?? mkdtempSync(join(tmpdir(), 'kasir-ci-performance-gate-'));
  try {
    const report = await runCiPerformanceGate({
      artifactRoot,
      benchmarkIterations: Number(process.env.KASIR_PERF_CI_BENCHMARK_ITERATIONS ?? 7),
    });
    console.log(`performance gate artifact root: ${artifactRoot}`);
    for (const result of report.results) {
      const status = result.withinBudget ? 'PASS' : 'FAIL';
      console.log(`${status} ${result.name}: p50 ${formatMeasuredMs(result.measuredP50Ms)} / budget ${result.budgetMs} ms (baseline ${result.baselineMs} ms)`);
    }
    if (!report.passed) {
      console.error(`performance regression gate failed for ${report.failures.length} critical measurement(s); see ${join(artifactRoot, 'ci-performance-gate-report.json')}`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
    process.exitCode = 1;
  }
}
