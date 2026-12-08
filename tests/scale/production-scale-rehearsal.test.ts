import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runScaleRehearsal } from '../../scripts/scale/rehearse-production-scale.ts';
import { PRODUCTION_SCALE_PROFILE } from '../../scripts/scale/seed-production-scale.ts';

const enabled = process.env.KASIR_SCALE_REHEARSAL === '1';

test('production-scale rehearsal: 10k items, 500 customers, 100k sales with benchmark backup and memory smoke', { skip: enabled ? false : 'set KASIR_SCALE_REHEARSAL=1 to run the full production-scale rehearsal', timeout: 1_200_000 }, async (t) => {
  const artifactRoot = process.env.KASIR_SCALE_ARTIFACT_ROOT ?? mkdtempSync(join(tmpdir(), 'kasir-production-scale-'));
  const keepArtifacts = process.env.KASIR_SCALE_ARTIFACT_ROOT !== undefined;
  t.after(() => { if (!keepArtifacts) rmSync(artifactRoot, { recursive: true, force: true }); });
  const report = await runScaleRehearsal({
    profile: PRODUCTION_SCALE_PROFILE,
    artifactRoot,
    benchmarkIterations: 5,
    memoryRounds: 12,
    backupDrill: true,
  });

  console.log('SCALE_REHEARSAL_MEASUREMENT ' + JSON.stringify({
    seedMs: report.seed.seedMs,
    counts: report.seed.counts,
    datasetHash: report.seed.datasetHash,
    databaseBytes: report.databaseBytes,
    benchmarks: report.benchmarks.map((benchmark) => ({ name: benchmark.name, ms: benchmark.ms, rowsOrBytes: benchmark.rowsOrBytes, withinThreshold: benchmark.withinThreshold })),
    backup: report.backup,
    memory: { rssDeltaMaxBytes: report.memory.rssDeltaMaxBytes, rssDeltaLastBytes: report.memory.rssDeltaLastBytes, samples: report.memory.samples },
  }));
  assert.equal(report.seed.counts.items, 10_000);
  assert.equal(report.seed.counts.customers, 500);
  assert.equal(report.seed.counts.saleDocuments, 100_000);
  assert.ok(report.seed.counts.receivableDocuments > 5_000, 'piutang dataset substantial');
  assert.ok(report.seed.counts.movements > 100_000, 'stock movement ledger substantial');

  for (const benchmark of report.benchmarks) {
    assert.ok(
      benchmark.withinThreshold,
      `${benchmark.name} p50 ${benchmark.ms.p50}ms exceeds threshold ${benchmark.thresholdMs}ms`,
    );
  }
  assert.ok(report.backup.withinThreshold, `backup ${report.backup.durationMs}ms exceeds threshold ${report.backup.thresholdMs}ms`);
  assert.ok(report.backup.bytes > 0);
  if (report.backup.drillResult !== null) assert.equal(report.backup.drillResult, 'pass');
  assert.ok(
    report.memory.withinThreshold,
    `rss delta max ${report.memory.rssDeltaMaxBytes} exceeds threshold ${report.memory.thresholdBytes}`,
  );
  console.log(JSON.stringify({
    seedMs: report.seed.seedMs,
    databaseBytes: report.databaseBytes,
    benchmarks: report.benchmarks.map((benchmark) => ({ name: benchmark.name, ms: benchmark.ms, rowsOrBytes: benchmark.rowsOrBytes })),
    backup: report.backup,
    memory: { rssDeltaMaxBytes: report.memory.rssDeltaMaxBytes, rssDeltaLastBytes: report.memory.rssDeltaLastBytes },
  }, null, 2));
});
