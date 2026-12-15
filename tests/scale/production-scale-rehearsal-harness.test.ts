import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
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
  for (const required of ['kasir-scan-search', 'kasir-bootstrap-catalog', 'piutang-open-items', 'kartu-stok', 'report-trial-balance', 'report-income-statement']) {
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
  const writeNames = report.writeOperations.map((operation) => operation.name);
  for (const required of [
    'drawer-open-exact',
    'sale-exact-cash',
    'sale-exact-mixed-credit',
    'sale-idempotent-replay',
    'sale-idempotency-conflict',
    'receivable-payment-exact-backoffice',
    'transfer-concurrent-batch',
    'opname-approval-backed-posting',
    'drawer-close-exact',
  ]) {
    assert.ok(writeNames.includes(required), `missing write rehearsal ${required}`);
  }
  for (const operation of report.writeOperations) {
    assert.ok(operation.durationMs > 0, `${operation.name} duration measured`);
    assert.ok(operation.operations > 0, `${operation.name} operation count recorded`);
    assert.equal(typeof operation.details.status, 'number');
  }
  assert.equal(report.writeOperations.find((operation) => operation.name === 'sale-idempotent-replay')?.details.sameRefId, true);
  assert.equal(report.writeOperations.find((operation) => operation.name === 'sale-idempotency-conflict')?.details.status, 409);
  assert.equal(report.writeOperations.find((operation) => operation.name === 'sale-idempotency-conflict')?.details.noPartialWrite, true);
  assert.equal(report.writeOperations.find((operation) => operation.name === 'transfer-concurrent-batch')?.details.concurrentSuccesses, 4);
  const opname = report.writeOperations.find((operation) => operation.name === 'opname-approval-backed-posting');
  assert.equal(opname?.details.approvalRequired, true);
  assert.equal(opname?.details.posted, true);
  assert.equal(opname?.details.adjustmentRowsDelta, 1);
  assert.ok(report.memory.samples.length >= 4, 'memory samples collected');
  assert.ok(Number.isFinite(report.memory.rssDeltaMaxBytes));
  assert.equal(typeof report.memory.withinThreshold, 'boolean');
  assert.equal(report.thresholds, REHEARSAL_THRESHOLDS);
});

test('rehearsal can skip write operations for read-only performance gates', { timeout: 120_000 }, async (t) => {
  const artifactRoot = mkdtempSync(join(tmpdir(), 'kasir-scale-readonly-rehearsal-test-'));
  t.after(() => rmSync(artifactRoot, { recursive: true, force: true }));
  const report = await runScaleRehearsal({
    profile: { ...smallProfile, sales: 120 },
    artifactRoot,
    benchmarkIterations: 1,
    memoryRounds: 1,
    backupDrill: false,
    writeRehearsal: false,
  });

  assert.deepEqual(report.writeOperations, []);
  assert.ok(report.benchmarks.some((benchmark) => benchmark.name === 'report-trial-balance'));
  assert.ok(report.backup.durationMs > 0, 'backup substrate still measured');
});

test('rehearsal resolves a relative artifact root before configuring backup artifacts', { timeout: 120_000 }, async (t) => {
  const artifactParent = join(process.cwd(), 'artifacts');
  mkdirSync(artifactParent, { recursive: true });
  const artifactRoot = mkdtempSync(join(artifactParent, 'scale-rehearsal-relative-test-'));
  t.after(() => rmSync(artifactRoot, { recursive: true, force: true }));
  const relativeArtifactRoot = relative(process.cwd(), artifactRoot);
  assert.equal(isAbsolute(relativeArtifactRoot), false, 'test fixture must exercise a relative artifact root');
  const expectedArtifactRoot = artifactRoot;

  const report = await runScaleRehearsal({
    profile: {
      ...smallProfile,
      items: 1,
      customers: 1,
      sales: 1,
      days: 1,
      locations: 1,
      creditSaleModulo: 2,
      opnameSessions: 0,
      opnameLinesPerSession: 1,
      transferPairs: 0,
    },
    artifactRoot: relativeArtifactRoot,
    benchmarkIterations: 1,
    memoryRounds: 1,
    backupDrill: false,
    writeRehearsal: false,
  });

  assert.equal(report.seed.counts.saleDocuments, 1);
  assert.equal(existsSync(join(expectedArtifactRoot, 'catalog', 'backup-catalog.jsonl')), true);
  assert.equal(existsSync(join(expectedArtifactRoot, 'scale-rehearsal-report.json')), true);
});

test('rehearsal rejects an empty artifact root before touching the working directory', { timeout: 120_000 }, async (t) => {
  const originalCwd = process.cwd();
  const emptyRootCwd = mkdtempSync(join(tmpdir(), 'kasir-scale-empty-root-cwd-'));
  t.after(() => {
    process.chdir(originalCwd);
    rmSync(emptyRootCwd, { recursive: true, force: true });
  });
  process.chdir(emptyRootCwd);

  await assert.rejects(
    runScaleRehearsal({
      profile: {
        ...smallProfile,
        items: 1,
        customers: 1,
        sales: 1,
        days: 1,
        locations: 1,
        creditSaleModulo: 2,
        opnameSessions: 0,
        opnameLinesPerSession: 1,
        transferPairs: 0,
      },
      artifactRoot: '',
      benchmarkIterations: 1,
      memoryRounds: 1,
      backupDrill: false,
      writeRehearsal: false,
    }),
    /scale rehearsal artifact path must be a non-empty local path without NUL/,
  );
  assert.deepEqual(readdirSync(emptyRootCwd), []);
});
