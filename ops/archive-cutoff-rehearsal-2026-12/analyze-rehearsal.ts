import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGET_PRODUCTION_SALES = 2_900_000;
const MOVEMENTS_PER_SALE = 1.73895;
const CORE_ROWS_PER_SALE = 10.02841;
const DEFAULT_SAMPLE_ITEMS = 256;
const DAY_COUNT_14D = 14;

const T95: Record<number, number> = {
  1: 12.7062047364, 2: 4.3026527299, 3: 3.1824463053, 4: 2.7764451052,
  5: 2.5705818356, 6: 2.4469118511, 7: 2.3646242516, 8: 2.3060041352,
  9: 2.262157163, 10: 2.228138852, 11: 2.20098516, 12: 2.17881283,
  13: 2.16036866, 14: 2.14478669, 15: 2.13144955, 16: 2.1199053,
  17: 2.10981558, 18: 2.10092204, 19: 2.09302405, 20: 2.08596345,
  21: 2.07961384, 22: 2.07387307, 23: 2.06865761, 24: 2.06389856,
  25: 2.05953855, 26: 2.05552944, 27: 2.05183052, 28: 2.04840714,
  29: 2.04522964, 30: 2.04227246,
};

function tCritical(df: number): number {
  if (df <= 0) return 0;
  if (df <= 30) return T95[Math.max(1, Math.floor(df))] ?? 2.04227246;
  if (df <= 40) return 2.02107539;
  if (df <= 60) return 2.00029782;
  if (df <= 120) return 1.97993041;
  return 1.959963985;
}

export interface Estimate {
  label: string;
  targetMs: number;
  ci95Ms: [number, number];
  variance: number;
  residualDf: number;
}

export interface StrictLinearFit extends Estimate {
  slope: number;
  r2Arithmetic: number;
  pointCount: number;
}

export function fitStrictLinear(points: Array<{ x: number; y: number }>, x0: number): StrictLinearFit {
  const usable = points.filter((point) => point.x !== 0);
  if (usable.length < 2) throw new Error('strict linear fit requires at least two nonzero points');
  const xx = usable.reduce((sum, point) => sum + point.x * point.x, 0);
  const slope = usable.reduce((sum, point) => sum + point.x * point.y, 0) / xx;
  const predictions = usable.map((point) => slope * point.x);
  const sse = usable.reduce((sum, point, index) => sum + (point.y - predictions[index]) ** 2, 0);
  const yMean = usable.reduce((sum, point) => sum + point.y, 0) / usable.length;
  const sst = usable.reduce((sum, point) => sum + (point.y - yMean) ** 2, 0);
  const residualDf = usable.length - 1;
  const residualVariance = residualDf > 0 ? sse / residualDf : 0;
  const predictionVariance = residualVariance * (x0 * x0) / xx;
  const target = slope * x0;
  const halfWidth = tCritical(residualDf) * Math.sqrt(Math.max(0, predictionVariance));
  return {
    label: 'strict-linear-origin',
    slope,
    r2Arithmetic: sst === 0 ? 1 : 1 - sse / sst,
    pointCount: usable.length,
    targetMs: target,
    ci95Ms: [target - halfWidth, target + halfWidth],
    variance: predictionVariance,
    residualDf,
  };
}

export interface BivariateFit extends Estimate {
  coefficients: { x1: number; x2: number };
  r2Arithmetic: number;
  pointCount: number;
  constrainedNonNegative: boolean;
}

function fitUnivariate(points: Array<{ x1: number; x2: number; y: number }>, axis: 'x1' | 'x2', x0: { x1: number; x2: number }): BivariateFit {
  const strict = fitStrictLinear(points.map((point) => ({ x: point[axis], y: point.y })), x0[axis]);
  return {
    ...strict,
    label: `nonnegative-constrained-${axis}-only`,
    coefficients: axis === 'x1' ? { x1: strict.slope, x2: 0 } : { x1: 0, x2: strict.slope },
    pointCount: points.length,
    constrainedNonNegative: true,
  };
}

export function fitBivariateNoIntercept(points: Array<{ x1: number; x2: number; y: number }>, x0: { x1: number; x2: number }): BivariateFit {
  if (points.length < 3) throw new Error('bivariate fit requires at least three points');
  const a = points.reduce((sum, point) => sum + point.x1 * point.x1, 0);
  const b = points.reduce((sum, point) => sum + point.x1 * point.x2, 0);
  const c = points.reduce((sum, point) => sum + point.x2 * point.x2, 0);
  const u = points.reduce((sum, point) => sum + point.x1 * point.y, 0);
  const v = points.reduce((sum, point) => sum + point.x2 * point.y, 0);
  const determinant = a * c - b * b;
  if (Math.abs(determinant) < 1e-12) {
    return fitUnivariate(points, a >= c ? 'x1' : 'x2', x0);
  }
  const inverseA = c / determinant;
  const inverseB = -b / determinant;
  const inverseC = a / determinant;
  let beta1 = inverseA * u + inverseB * v;
  let beta2 = inverseB * u + inverseC * v;
  if (beta1 < 0 || beta2 < 0) {
    const x1Only = fitUnivariate(points, 'x1', x0);
    const x2Only = fitUnivariate(points, 'x2', x0);
    return x1Only.r2Arithmetic >= x2Only.r2Arithmetic ? x1Only : x2Only;
  }
  const predictions = points.map((point) => beta1 * point.x1 + beta2 * point.x2);
  const sse = points.reduce((sum, point, index) => sum + (point.y - predictions[index]) ** 2, 0);
  const yMean = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const sst = points.reduce((sum, point) => sum + (point.y - yMean) ** 2, 0);
  const residualDf = points.length - 2;
  const residualVariance = residualDf > 0 ? sse / residualDf : 0;
  const predictionVariance = residualVariance * (
    x0.x1 * x0.x1 * inverseA + 2 * x0.x1 * x0.x2 * inverseB + x0.x2 * x0.x2 * inverseC
  );
  const target = beta1 * x0.x1 + beta2 * x0.x2;
  const halfWidth = tCritical(residualDf) * Math.sqrt(Math.max(0, predictionVariance));
  return {
    label: 'bivariate-no-intercept-scan-plus-copy',
    coefficients: { x1: beta1, x2: beta2 },
    r2Arithmetic: sst === 0 ? 1 : 1 - sse / sst,
    pointCount: points.length,
    targetMs: target,
    ci95Ms: [target - halfWidth, target + halfWidth],
    variance: Math.max(0, predictionVariance),
    residualDf,
    constrainedNonNegative: false,
  };
}

export interface CombinedEstimate {
  targetMs: number;
  ci95Ms: [number, number];
  variance: number;
  effectiveDf: number;
  conservativeFullyCorrelatedLowerMs: number;
  conservativeFullyCorrelatedUpperMs: number;
}

export function combineIndependentEstimates(estimates: Estimate[]): CombinedEstimate {
  const targetMs = estimates.reduce((sum, estimate) => sum + estimate.targetMs, 0);
  const variance = estimates.reduce((sum, estimate) => sum + estimate.variance, 0);
  const denominator = estimates.reduce((sum, estimate) => {
    if (estimate.residualDf <= 0 || estimate.variance === 0) return sum;
    return sum + (estimate.variance * estimate.variance) / estimate.residualDf;
  }, 0);
  const effectiveDf = denominator === 0 || variance === 0 ? 120 : (variance * variance) / denominator;
  const halfWidth = tCritical(effectiveDf) * Math.sqrt(variance);
  return {
    targetMs,
    ci95Ms: [targetMs - halfWidth, targetMs + halfWidth],
    variance,
    effectiveDf,
    conservativeFullyCorrelatedLowerMs: estimates.reduce((sum, estimate) => sum + estimate.ci95Ms[0], 0),
    conservativeFullyCorrelatedUpperMs: estimates.reduce((sum, estimate) => sum + estimate.ci95Ms[1], 0),
  };
}

interface EvidenceRun {
  path: string;
  scaleSales: number;
  windowKey: string;
  repeatIndex: number;
  sourceBytes: number;
  sourceCounts: Record<string, number>;
  selection: Record<string, number>;
  copiedRows: Record<string, number>;
  volumeAssessment: Record<string, unknown>;
  invariant: Record<string, unknown>;
  stages: Map<string, number>;
  totalWallTimeMs: number;
  targetBytes: number;
}

function repeatFromPath(path: string): number {
  const match = /-r(\d+)\.json$/.exec(path);
  return match === null ? 1 : Number(match[1]);
}

function windowFromPath(path: string): string {
  const match = /scale-\d+-(14d|1m|3m)-r\d+\.json$/.exec(path);
  if (match === null) throw new Error(`cannot parse window from evidence path: ${path}`);
  return match[1];
}

function loadRun(path: string): EvidenceRun {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as {
    status: string;
    fixture: Record<string, unknown>;
    boundary: Record<string, unknown>;
    selection: Record<string, number>;
    copiedRows: Record<string, number>;
    sourceCounts: Record<string, number>;
    volumeAssessment: Record<string, unknown>;
    invariant: Record<string, unknown>;
    hashes: Record<string, { bytes?: number }>;
    stages: Array<{ name: string; durationMs: number }>;
    totalWallTimeMs: number;
  };
  if (raw.status !== 'pass') throw new Error(`evidence run did not pass: ${path}`);
  const stages = new Map<string, number>();
  for (const stage of raw.stages) stages.set(stage.name, stage.durationMs);
  const fileName = path.split(/[\\/]/).at(-1) ?? path;
  const scaleMatch = /scale-(\d+)-/.exec(fileName);
  if (scaleMatch === null) throw new Error(`cannot parse scale from evidence path: ${path}`);
  return {
    path,
    scaleSales: Number(scaleMatch[1]),
    windowKey: windowFromPath(fileName),
    repeatIndex: repeatFromPath(fileName),
    sourceBytes: Number(raw.fixture.bytes),
    sourceCounts: raw.sourceCounts,
    selection: raw.selection,
    copiedRows: raw.copiedRows,
    volumeAssessment: raw.volumeAssessment,
    invariant: raw.invariant,
    stages,
    totalWallTimeMs: raw.totalWallTimeMs,
    targetBytes: Number(raw.hashes.copyForwardTarget?.bytes ?? 0),
  };
}

export function loadEvidenceRuns(evidenceDir: string): EvidenceRun[] {
  if (!existsSync(evidenceDir)) return [];
  return readdirSync(evidenceDir)
    .filter((name) => /^scale-\d+-(14d|1m|3m)-r\d+\.json$/.test(name))
    .sort()
    .map((name) => loadRun(join(evidenceDir, name)));
}

function stage(run: EvidenceRun, name: string): number {
  const value = run.stages.get(name);
  if (value === undefined) throw new Error(`missing stage ${name} in ${run.path}`);
  return value;
}

function sumStages(run: EvidenceRun, names: string[]): number {
  return names.reduce((sum, name) => sum + stage(run, name), 0);
}

function positive(value: unknown, fallback = 0): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function minutes(ms: number): number {
  return round4(ms / 60_000);
}

function estimateToJson(fit: Estimate): Record<string, unknown> {
  return {
    targetMs: round4(fit.targetMs),
    targetMinutes: minutes(fit.targetMs),
    ci95Ms: [round4(Math.max(0, fit.ci95Ms[0])), round4(fit.ci95Ms[1])],
    ci95Minutes: [minutes(Math.max(0, fit.ci95Ms[0])), minutes(fit.ci95Ms[1])],
    residualDf: round4(fit.residualDf),
    variance: round4(fit.variance),
  };
}

function mean(values: number[]): number {
  if (values.length === 0) throw new Error('mean requires values');
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function fitCopyForward(runs: EvidenceRun[], copiedRowsTotalProduction: number): BivariateFit {
  return fitBivariateNoIntercept(runs.map((run) => ({
    x1: run.scaleSales,
    x2: positive(run.volumeAssessment.copiedRowsTotal),
    y: stage(run, 'copy-forward-recent-plus-state-closure-rows'),
  })), { x1: TARGET_PRODUCTION_SALES, x2: copiedRowsTotalProduction });
}

function volumeRows(runs: EvidenceRun[]): Array<Record<string, unknown>> {
  const grouped = new Map<string, EvidenceRun[]>();
  for (const run of runs) {
    const key = `${run.scaleSales}|${run.windowKey}`;
    grouped.set(key, [...(grouped.get(key) ?? []), run]);
  }
  return [...grouped.entries()].sort().map(([key, rows]) => {
    const [scaleSales, windowKey] = key.split('|');
    const ratios = rows.map((row) => positive(row.volumeAssessment.closureInflationRatioVsDateOnly, 1));
    return {
      scaleSales: Number(scaleSales),
      windowKey,
      repeats: rows.length,
      dateWindowSaleDocumentsMean: round4(mean(rows.map((row) => positive(row.selection.salesDateOnly)))),
      dateWindowCoreRowsMean: round4(mean(rows.map((row) => positive(row.selection.coreRowsDateOnly)))),
      selectedCoreRowsIncludingClosureMean: round4(mean(rows.map((row) => positive(row.volumeAssessment.selectedCoreRowsIncludingClosure)))),
      copiedRowsTotalMean: round4(mean(rows.map((row) => positive(row.volumeAssessment.copiedRowsTotal)))),
      closureInflationRatioMean: round4(mean(ratios)),
      closureInflationRatioMin: round4(Math.min(...ratios)),
      closureInflationRatioMax: round4(Math.max(...ratios)),
      evidenceZone: rows[0]?.volumeAssessment.evidenceZoneByDateWindowSaleDocuments,
      invariantCheckedItemsMean: round4(mean(rows.map((row) => positive(row.invariant.checkedItems)))),
      invariantMismatchCountMax: Math.max(...rows.map((row) => positive(row.invariant.mismatchCount))),
    };
  });
}

export interface ProductionScenarioOptions {
  key: string;
  label: string;
  salesPerDay: number;
  closureRatio: number;
  copiedTotalRatio: number;
}

function productionExposure(options: ProductionScenarioOptions): Record<string, number> {
  const hotSaleDocs = options.salesPerDay * DAY_COUNT_14D;
  const dateOnlyCoreRows = hotSaleDocs * CORE_ROWS_PER_SALE;
  const selectedCoreRows = dateOnlyCoreRows * options.closureRatio;
  const copiedRowsTotal = selectedCoreRows * options.copiedTotalRatio;
  const copiedMovements = hotSaleDocs * MOVEMENTS_PER_SALE * options.closureRatio;
  const totalMovements = TARGET_PRODUCTION_SALES * MOVEMENTS_PER_SALE;
  return {
    hotSaleDocs,
    dateOnlyCoreRows,
    selectedCoreRows,
    copiedRowsTotal,
    copiedMovements,
    preCutoffMovements: Math.max(0, totalMovements - copiedMovements),
  };
}

function estimateProductionScenario(runs: EvidenceRun[], sourceBytesProduction: number, options: ProductionScenarioOptions): Record<string, unknown> {
  const exposure = productionExposure(options);
  const archiveFit = fitStrictLinear(runs.map((run) => ({
    x: run.sourceBytes,
    y: sumStages(run, ['copy-source-fixture-to-disposable-copy', 'hash-disposable-source-copy-sha256']),
  })), sourceBytesProduction);
  const profileSelectionFit = fitStrictLinear(runs.map((run) => ({
    x: run.scaleSales,
    y: sumStages(run, ['profile-source-and-resolve-cutoff-boundary', 'selection-and-open-state-closure-analysis']),
  })), TARGET_PRODUCTION_SALES);
  const copyForwardFit = fitCopyForward(runs, exposure.copiedRowsTotal);
  const baselineFit = fitStrictLinear(runs.map((run) => ({
    x: Math.max(1, positive(run.sourceCounts.movements) - positive(run.selection.movementsDateOnly)),
    y: stage(run, 'derive-opening-moving-average-baseline'),
  })), exposure.preCutoffMovements);
  const verificationFit = fitStrictLinear(runs.map((run) => ({
    x: Math.max(1, positive(run.copiedRows.movements) * positive(run.invariant.checkedItems, DEFAULT_SAMPLE_ITEMS)),
    y: stage(run, 'verify-moving-average-opening-baseline-samples'),
  })), exposure.copiedMovements * DEFAULT_SAMPLE_ITEMS);
  const targetHashFit = fitStrictLinear(runs.map((run) => ({
    x: Math.max(1, positive(run.volumeAssessment.copiedRowsTotal)),
    y: stage(run, 'hash-copy-forward-target-sha256'),
  })), exposure.copiedRowsTotal);
  const estimates = [
    { ...archiveFit, label: 'archive byte-copy + SHA-256 of source' },
    { ...profileSelectionFit, label: 'source profiling + boundary/open-state selection' },
    { ...copyForwardFit, label: 'copy-forward recent rows + state closure' },
    { ...baselineFit, label: 'derive opening moving-average baseline' },
    { ...verificationFit, label: 'sampled moving-average invariant verification (CTAS/no-index harness)' },
    { ...targetHashFit, label: 'hash copy-forward target artifact' },
  ];
  const combined = combineIndependentEstimates(estimates);
  return {
    key: options.key,
    label: options.label,
    salesPerDay: options.salesPerDay,
    closureRatio: round4(options.closureRatio),
    exposure: Object.fromEntries(Object.entries(exposure).map(([key, value]) => [key, round4(value)])),
    stages: Object.fromEntries(estimates.map((estimate) => [estimate.label, estimateToJson(estimate)])),
    total: {
      targetMs: round4(combined.targetMs),
      targetMinutes: minutes(combined.targetMs),
      ci95Ms: [round4(Math.max(0, combined.ci95Ms[0])), round4(combined.ci95Ms[1])],
      ci95Minutes: [minutes(Math.max(0, combined.ci95Ms[0])), minutes(combined.ci95Ms[1])],
      effectiveDf: round4(combined.effectiveDf),
      conservativeFullyCorrelatedLowerMs: round4(Math.max(0, combined.conservativeFullyCorrelatedLowerMs)),
      conservativeFullyCorrelatedUpperMs: round4(combined.conservativeFullyCorrelatedUpperMs),
      conservativeFullyCorrelatedLowerMinutes: minutes(Math.max(0, combined.conservativeFullyCorrelatedLowerMs)),
      conservativeFullyCorrelatedUpperMinutes: minutes(combined.conservativeFullyCorrelatedUpperMs),
    },
  };
}

function uniqueFixtureBytePoints(runs: EvidenceRun[]): Array<{ x: number; y: number }> {
  const byScale = new Map<number, number>();
  for (const run of runs) byScale.set(run.scaleSales, run.sourceBytes);
  return [...byScale.entries()].sort(([left], [right]) => left - right).map(([sales, bytes]) => ({ x: sales, y: bytes }));
}

export function analyzeEvidence(evidenceDir: string): Record<string, unknown> {
  const runs = loadEvidenceRuns(evidenceDir);
  if (runs.length < 6) throw new Error(`need at least six passing evidence runs; found ${runs.length}`);
  const sourceBytesFit = fitStrictLinear(uniqueFixtureBytePoints(runs), TARGET_PRODUCTION_SALES);
  const sourceBytesProduction = sourceBytesFit.targetMs;
  const runs14d = runs.filter((run) => run.windowKey === '14d');
  const closureRatios14d = runs14d.map((run) => positive(run.volumeAssessment.closureInflationRatioVsDateOnly, 1));
  const copiedTotalRatios14d = runs14d.map((run) => positive(run.volumeAssessment.copiedRowsTotal) / Math.max(1, positive(run.volumeAssessment.selectedCoreRowsIncludingClosure)));
  const meanClosureRatio14d = mean(closureRatios14d);
  const maxClosureRatio14d = Math.max(...closureRatios14d);
  const copiedTotalRatio = mean(copiedTotalRatios14d);
  const scenarios: ProductionScenarioOptions[] = [
    { key: 'date-only-800', label: '14d at 800 sales/day, no open-state tail inflation', salesPerDay: 800, closureRatio: 1, copiedTotalRatio },
    { key: 'fixture-closure-800', label: '14d at 800 sales/day, measured fixture closure inflation mean', salesPerDay: 800, closureRatio: meanClosureRatio14d, copiedTotalRatio },
    { key: 'fixture-closure-4000', label: '14d at 4,000 sales/day, measured fixture closure inflation mean', salesPerDay: 4_000, closureRatio: meanClosureRatio14d, copiedTotalRatio },
    { key: 'worst-fixture-closure-4000', label: '14d at 4,000 sales/day, maximum measured fixture closure inflation', salesPerDay: 4_000, closureRatio: maxClosureRatio14d, copiedTotalRatio },
  ];
  const scenarioResults = scenarios.map((scenario) => estimateProductionScenario(runs, sourceBytesProduction, scenario));
  return {
    analysisFormatVersion: 1,
    lane: 'archive-cutoff-rehearsal-2026-12',
    generatedAt: new Date().toISOString(),
    input: {
      evidenceDir,
      passingRuns: runs.length,
      scales: [...new Set(runs.map((run) => run.scaleSales))].sort((left, right) => left - right),
      windows: [...new Set(runs.map((run) => run.windowKey))].sort(),
      repeatsPerScaleWindow: runs.length / 6,
    },
    fixtureVolumeSummary: volumeRows(runs),
    productionSourceBytesEstimate: {
      bytes: Math.round(sourceBytesProduction),
      gibibytes: round4(sourceBytesProduction / (1024 ** 3)),
      ci95Bytes: [Math.round(Math.max(0, sourceBytesFit.ci95Ms[0])), Math.round(sourceBytesFit.ci95Ms[1])],
      ci95Gibibytes: [round4(Math.max(0, sourceBytesFit.ci95Ms[0]) / (1024 ** 3)), round4(sourceBytesFit.ci95Ms[1] / (1024 ** 3))],
      bytesPerSaleSlope: round4(sourceBytesFit.slope),
      residualDf: sourceBytesFit.residualDf,
      note: 'linear fixture-size projection only; production bytes/distribution are not measured; byte uncertainty is not propagated into stage intervals',
    },
    productionEstimateAssumptions: {
      targetProductionSales: TARGET_PRODUCTION_SALES,
      cutoffWindow: '14 calendar days',
      fixtureRowsPerSale: {
        movements: MOVEMENTS_PER_SALE,
        coreFactRows: CORE_ROWS_PER_SALE,
      },
      sampleItems: DEFAULT_SAMPLE_ITEMS,
      closureRatioMean14d: round4(meanClosureRatio14d),
      closureRatioMax14d: round4(maxClosureRatio14d),
      copiedRowsTotalPerSelectedCoreRow: round4(copiedTotalRatio),
    },
    productionEstimates: Object.fromEntries(scenarioResults.map((scenario) => [scenario.key as string, scenario])),
    recommendedPlanningEstimateKey: 'fixture-closure-800',
    statisticalCaveat: 'Intervals are small-sample mean-confidence intervals against synthetic deterministic fixtures on one Windows/Ryzen machine. Repeats share hardware and data generation shape, open-receivable tail closure is not production-measured, and SQLite CTAS target tables lack production constraints/indexes. Treat totals as mechanism rehearsal estimates/lower bounds, never as production GO evidence.',
    scopeExclusions: [
      'EM6 exact-money conversion defect redesign and downstream EM7-EM10 migration steps',
      'accounting/clearing opening baseline correctness proof',
      'federated archive reporting bridge implementation/proof',
      'production histogram, production open-state tail, owner human gates, signing ceremony, protected backup/restore drills',
      'target production schema constraints and index build strategy',
    ],
  };
}

function dirnameImportMeta(): string {
  return fileURLToPath(new URL('.', import.meta.url));
}

export function analyzeCli(argv: string[] = process.argv.slice(2)): void {
  const scriptDir = resolve(dirnameImportMeta());
  const evidenceDir = argv[0] ?? join(scriptDir, 'evidence');
  const analysis = analyzeEvidence(evidenceDir);
  const outPath = argv[1] ?? join(scriptDir, 'analysis.json');
  writeFileSync(outPath, `${JSON.stringify(analysis, null, 2)}\n`);
  const recommended = (analysis.productionEstimates as Record<string, { total: { targetMinutes: number; ci95Minutes: [number, number] } }>)[analysis.recommendedPlanningEstimateKey as string];
  console.log(JSON.stringify({
    status: 'pass',
    outPath,
    passingRuns: (analysis.input as { passingRuns: number }).passingRuns,
    recommendedPlanningEstimateKey: analysis.recommendedPlanningEstimateKey,
    recommendedMinutes: recommended.total.targetMinutes,
    ci95Minutes: recommended.total.ci95Minutes,
  }, null, 2));
}

const invokedAsScript = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedAsScript) analyzeCli();
