import fs from 'node:fs';

const outDir = 'ops/migration-timing-analysis-2026-12';
const final = JSON.parse(fs.readFileSync('ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-final-evidence.json', 'utf8'));
const prelim = JSON.parse(fs.readFileSync('ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-first-run-final-backup-missing-evidence.json', 'utf8'));
const positive = JSON.parse(fs.readFileSync('ops/exact-money-positive-chain/evidence/frozen-head-762dc17-summary.json', 'utf8'));
const realistic = JSON.parse(fs.readFileSync('ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json', 'utf8'));

const prelimSteps = Object.fromEntries((prelim.steps || []).map((s) => [s.id, s]));
const prelimIdForFinalId = (id) => (id === '16-post-migration-smoke' ? '15-post-migration-smoke' : id);
const dryrunSteps = final.steps.map((s) => {
  const prelimStep = prelimSteps[prelimIdForFinalId(s.id)];
  return {
    id: s.id,
    phase: s.phase,
    finalExitCode: s.exitCode,
    finalDurationMs: s.durationMs,
    preliminaryStepId: prelimStep?.id ?? null,
    preliminaryExitCode: prelimStep?.exitCode ?? null,
    preliminaryDurationMs: prelimStep?.durationMs ?? null,
    finalMinusPreliminaryMs: prelimStep?.durationMs == null ? null : s.durationMs - prelimStep.durationMs,
    measurementNote: s.id === '12-power-loss-prepare'
      ? 'invalid as operational drill duration: harness timeout/pipe adaptation around detached writer; not physical power-pull evidence'
      : 'PowerShell process wall-clock including process startup and harness capture overhead',
  };
});

const positiveSteps = positive.steps.map((s) => ({
  name: s.name,
  kind: s.kind,
  schemaBefore: s.schemaBefore,
  schemaAfter: s.schemaAfter,
  durationMs: s.durationMs,
  exitCode: s.exit,
  startedAt: s.startedAt,
}));
const realisticSteps = realistic.steps.map((s) => ({
  name: s.name,
  kind: s.kind,
  schemaBefore: s.schemaBefore,
  schemaAfter: s.schemaAfter,
  durationMs: s.durationMs,
  exitCode: s.exitCode,
  startedAt: s.startedAt,
}));
const positiveBy = Object.fromEntries(positive.steps.map((s) => [s.name, s.durationMs]));
const realisticBy = Object.fromEntries(realistic.steps.map((s) => [s.name, s.durationMs]));

const laneDefs = [
  ['T+10–T+16', 'EM-6 lane evidence+migrate', 'evidence-em6', 'em6-migrate', 360000],
  ['T+16–T+22', 'EM-7 lane evidence+migrate', 'evidence-em7', 'em7-migrate', 360000],
  ['T+22–T+28', 'EM-8 lane evidence+migrate', 'evidence-em8', 'em8-migrate', 360000],
  ['T+28–T+29', 'EM-9 control DDL', 'em9-control-ddl', null, 60000],
  ['T+29–T+37', 'EM-9 evidence+activation', 'evidence-em9', 'em9-activate', 480000],
  ['T+37–T+38', 'EM-10 control DDL', 'em10-control-ddl', null, 60000],
  ['T+38–T+46', 'EM-10 evidence+retirement', 'evidence-em10', 'em10-retire', 480000],
];
const laneComparisons = laneDefs.map(([window, label, a, b, budgetMs]) => {
  const realisticMs = realisticBy[a] + (b ? realisticBy[b] : 0);
  const positiveMs = positiveBy[a] + (b ? positiveBy[b] : 0);
  return {
    window,
    label,
    budgetMs,
    realistic3kMs: realisticMs,
    positiveFixtureMs: positiveMs,
    realisticMinusPositiveMs: realisticMs - positiveMs,
    budgetMinusRealisticMs: budgetMs - realisticMs,
    realisticPctOfBudget: realisticMs / budgetMs,
  };
});

const scaleFactor = 100000 / 3000;
const floorMs = realistic.totals.quietObservationFloorMs;
const evidenceNonQuietMs = realistic.totals.evidenceMs - floorMs;
const migrationMs = realistic.totals.migrationMs;
const variableMs = realistic.totals.measuredVariableMs;
const strictScaledVariableMs = variableMs * scaleFactor;
const strictBaselineMs = floorMs + strictScaledVariableMs;
const strictContingencyMs = strictBaselineMs * 1.5;
const positiveStepMs = positive.steps.reduce((a, s) => a + s.durationMs, 0);
const positiveVariableMs = positiveStepMs - floorMs;
const scaleSensitiveDeltaMs = variableMs - positiveVariableMs;
const twoPointVariableMs = positiveVariableMs + scaleSensitiveDeltaMs * scaleFactor;
const twoPointBaselineMs = floorMs + twoPointVariableMs;
const twoPointContingencyMs = twoPointBaselineMs * 1.5;
const positiveWallMs = new Date(positive.finishedAt) - new Date(positive.startedAt);
const dryFinalChainMs = final.steps.find((s) => s.id === '14-exact-money-literal-chain').durationMs;
const dryPrelimChainMs = prelim.steps.find((s) => s.id === '14-exact-money-literal-chain').durationMs;
const hardGateMinute = 68;
const chainStartMinute = 10;

const result = {
  schemaVersion: 1,
  lane: 'validate-migration-timing',
  generatedAt: new Date().toISOString(),
  status: 'analysis-complete',
  sources: {
    dryrunFinal: 'ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-final-evidence.json',
    dryrunPreliminary: 'ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-first-run-final-backup-missing-evidence.json',
    positiveChain: 'ops/exact-money-positive-chain/evidence/frozen-head-762dc17-summary.json',
    realisticR3: 'ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json',
    minuteWindow: 'docs/ops/migration-window-minute-by-minute.md',
    productionRunbook: 'docs/ops/exact-money-production-migration-runbook.md',
    rehearsalR2Review: 'docs/reviews/em10-migration-rehearsal-r2-2026-12.md',
    dryrunR3Review: 'docs/reviews/migration-runbook-dryrun-r3-2026-12.md',
  },
  measurementBoundaries: [
    'dryrun durationMs is wall-clock around powershell -File, including PowerShell startup and harness pipe capture overhead',
    'dryrun step 14 is one aggregate timing for the 12 internal exact-money steps; it has no isolated per-command durations',
    '12-power-loss-prepare duration is a harness timeout/pipe adaptation artifact and must not calibrate window minutes',
    'dryrun fixture is small synthetic schema-25 data; realistic rehearsal has 400 items, 3000 sale documents, 5760 movements, 16293 journal lines, but schema-24 provenance and must not be treated as production 100k proof',
    'all production extrapolations are sensitivity models, not SLAs',
  ],
  dryrunHarness: {
    finalStatus: final.status,
    finalGeneratedAt: final.generatedAt,
    finalWallClockMs: final.wallClockMs,
    steps: dryrunSteps,
    chainReplication: {
      finalChainMs: dryFinalChainMs,
      preliminaryChainMs: dryPrelimChainMs,
      preliminaryMinusFinalMs: dryPrelimChainMs - dryFinalChainMs,
      preliminaryMinusFinalPctOfPreliminary: (dryPrelimChainMs - dryFinalChainMs) / dryPrelimChainMs,
    },
  },
  positiveChain: {
    startedAt: positive.startedAt,
    finishedAt: positive.finishedAt,
    wallClockMs: positiveWallMs,
    stepMs: positiveStepMs,
    steps: positiveSteps,
  },
  realisticChain: {
    generatedAt: realistic.generatedAt,
    dataset: {
      schemaVersion: realistic.dataset.schemaVersion,
      databaseBytes: realistic.dataset.databaseBytes,
      buildMs: realistic.dataset.buildMs,
    },
    counts: realistic.counts,
    totals: realistic.totals,
    steps: realisticSteps,
    runtimeStartup: realistic.runtimeStartup,
    postMigrationOperationalSale: realistic.postMigrationOperationalSale,
    finalProtectedBackup: realistic.finalProtectedBackup,
    protectedRestoreRto: realistic.protectedRestoreRto,
    rollbackProbe: realistic.rollbackProbe,
  },
  laneComparisons,
  chainTotalsComparedTo58MinuteAllocation: {
    allocationMs: 58 * 60000,
    positiveFixtureWallMs: positiveWallMs,
    dryrunFinalMs: dryFinalChainMs,
    dryrunPreliminaryMs: dryPrelimChainMs,
    realistic3kStepMs: realistic.totals.stepMs,
    realistic3kWallMs: realistic.totals.wallClockMs,
    allocationMinusDryrunFinalMs: 58 * 60000 - dryFinalChainMs,
    allocationMinusRealistic3kWallMs: 58 * 60000 - realistic.totals.wallClockMs,
    dryrunFinalPctOfAllocation: dryFinalChainMs / (58 * 60000),
    realistic3kWallPctOfAllocation: realistic.totals.wallClockMs / (58 * 60000),
  },
  extrapolation100kSales: {
    scaleFactor,
    supersededR2PlanningEnvelope: {
      baselineMinutes: 38.965,
      contingencyMinutes: 58.448,
      whySuperseded: 'computed from r2 partial/failed chain: four completed evidence slices plus failed EM-10 evidence; omitted successful EM-10 evidence overhead and EM-10 retirement',
    },
    strictLinearR3Sensitivity: {
      method: 'same deliberately conservative method as r2: scale all non-quiet variable work linearly by sales count; includes constant process/drill overhead as if it scaled, so upper-bound sensitivity rather than forecast',
      quietFloorMs: floorMs,
      evidenceNonQuietMs,
      migrationControlRetireMs: migrationMs,
      measuredVariableMs: variableMs,
      scaledEvidenceNonQuietMinutes: evidenceNonQuietMs * scaleFactor / 60000,
      scaledMigrationControlRetireMinutes: migrationMs * scaleFactor / 60000,
      scaledVariableMinutes: strictScaledVariableMs / 60000,
      baselineMinutes: strictBaselineMs / 60000,
      contingencyMinutes: strictContingencyMs / 60000,
      chainStartAtMinute: chainStartMinute,
      baselineCompletionMinuteIfStartT10: chainStartMinute + strictBaselineMs / 60000,
      contingencyCompletionMinuteIfStartT10: chainStartMinute + strictContingencyMs / 60000,
      latestStartMinuteForT68Baseline: hardGateMinute - strictBaselineMs / 60000,
      latestStartMinuteForT68Contingency: hardGateMinute - strictContingencyMs / 60000,
    },
    twoPointConstantPlusScaleSensitivity: {
      method: 'low-confidence sensitivity only: treat tiny-fixture positive-chain variable work as constant and scale only delta observed at 3k; not production proof because only two points, tiny fixture, schema provenance differs, and constant/scale decomposition is inferred',
      positiveFixtureVariableMs: positiveVariableMs,
      realisticMinusPositiveVariableMs: scaleSensitiveDeltaMs,
      scaledVariableMinutes: twoPointVariableMs / 60000,
      baselineMinutes: twoPointBaselineMs / 60000,
      contingencyMinutes: twoPointContingencyMs / 60000,
      latestStartMinuteForT68Baseline: hardGateMinute - twoPointBaselineMs / 60000,
      latestStartMinuteForT68Contingency: hardGateMinute - twoPointContingencyMs / 60000,
    },
  },
  hiddenSlackMeasuredScale: {
    chainStartMinute,
    plannedActiveChainEndMinute: 46,
    hardGateMinute,
    dryrunFinalCompletionMinute: chainStartMinute + dryFinalChainMs / 60000,
    dryrunFinalHardGateHeadroomMinutes: hardGateMinute - (chainStartMinute + dryFinalChainMs / 60000),
    realistic3kCompletionMinute: chainStartMinute + realistic.totals.wallClockMs / 60000,
    realistic3kHardGateHeadroomMinutes: hardGateMinute - (chainStartMinute + realistic.totals.wallClockMs / 60000),
    quietObservationFloorMinutes: floorMs / 60000,
    realisticVariableMinutes: variableMs / 60000,
    note: 'measured-scale slack is contingency reserve, not permission to compress schedule or skip retry buffer',
  },
  timeCriticalCheckpoints: [
    {
      checkpoint: 'C1 T+10 quiet freeze/preflight',
      why: 'chain start delay consumes the same T+10–T+68 envelope; strict-linear r3 baseline latest start is only T+11.950 and contingency cannot fit T+68',
    },
    {
      checkpoint: 'C2 after each migration step',
      why: 'correctness-critical more than duration-critical; measured mutation/control steps are milliseconds-to-seconds, but one failure invalidates forward progress',
    },
    {
      checkpoint: 'EM-9/EM-10 evidence lanes',
      why: 'slowest evidence slices because drill bundles add about 18–24s beyond the 120s quiet floor at measured scale; failure occurs late and retry consumes hard-gate reserve',
    },
    {
      checkpoint: 'C4 T+68 chain completion',
      why: 'absolute hard gate: strict-linear r3 baseline finishes T+66.050 only if started T+10; strict-linear contingency finishes T+94.075, outside window',
    },
    {
      checkpoint: 'final protected backup before smoke',
      why: 'first r3 run proved ordering dependency: chain passed but smoke failed when final schema-905 backup did not exist',
    },
    {
      checkpoint: 'C5 before reopen and owner decision T+82–T+86',
      why: 'backup/smoke/custody failure or owner decision latency directly prevents reopen even if migration chain completed early',
    },
  ],
};

fs.writeFileSync(`${outDir}/measurements.json`, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
console.log(`${outDir}/measurements.json`);
