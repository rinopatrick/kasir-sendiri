import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runScaleRehearsal, REHEARSAL_THRESHOLDS } from '../../scripts/scale/rehearse-production-scale.ts';
import { PRODUCTION_SCALE_PROFILE, type ScaleSeedProfile } from '../../scripts/scale/seed-production-scale.ts';

const smallProfile: ScaleSeedProfile = {
  ...PRODUCTION_SCALE_PROFILE,
  items: 120,
  customers: 20,
  sales: 300,
  days: 10,
  creditSaleModulo: 5,
  opnameSessions: 1,
  opnameLinesPerSession: 4,
  transferPairs: 10,
};

test('rehearsal harness measures read endpoints, backup substrate, and memory behavior', { timeout: 120_000 }, async (t) => {
  const artifactRoot = mkdtempSync(join(tmpdir(), 'kasir-scale-rehearsal-test-'));
  t.after(() => rmSync(artifactRoot, { recursive: true, force: true }));
  const report = await runScaleRehearsal({
    profile: smallProfile,
    artifactRoot,
    benchmarkIterations: 2,
    memoryRounds: 4,
    backupDrill: true,
  });

  assert.equal(report.seed.counts.saleDocuments, 300);
  const benchmarkNames = report.benchmarks.map((benchmark) => benchmark.name);
  for (const required of ['kasir-bootstrap-catalog', 'piutang-open-items', 'kartu-stok', 'report-trial-balance', 'report-income-statement']) {
    assert.ok(benchmarkNames.includes(required), `missing benchmark ${required}`);
  }
  for (const benchmark of report.benchmarks) {
    assert.equal(benchmark.iterations, 2);
    assert.ok(benchmark.ms.p50 >= 0 && benchmark.ms.max >= benchmark.ms.p50, `${benchmark.name} statistics`);
    assert.ok(benchmark.rowsOrBytes >= 0);
    assert.equal(typeof benchmark.withinThreshold, 'boolean');
    assert.ok(benchmark.thresholdMs > 0, `${benchmark.name} threshold documented`);
  }
  assert.ok(report.backup.durationMs > 0, 'backup duration measured');
  assert.ok(report.backup.bytes > 0, 'backup bytes measured');
  assert.equal(typeof report.backup.sha256, 'string');
  assert.equal(report.backup.formatVersion, 2, 'scale backup benchmark must measure protected v2 packages');
  assert.ok(report.backup.verifyDurationMs !== null && report.backup.verifyDurationMs > 0, 'protected authenticity verification duration measured');
  assert.equal(report.backup.verificationResult, 'pass');
  assert.ok(report.backup.drillDurationMs !== null && report.backup.drillDurationMs > 0, 'protected restore drill duration measured');
  assert.equal(report.backup.drillResult, 'pass');
  assert.ok(report.memory.samples.length >= 4, 'memory samples collected');
  assert.ok(Number.isFinite(report.memory.rssDeltaMaxBytes));
  assert.equal(typeof report.memory.withinThreshold, 'boolean');
  assert.equal(report.thresholds, REHEARSAL_THRESHOLDS);
});
