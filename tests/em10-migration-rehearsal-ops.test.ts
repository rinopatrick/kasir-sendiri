import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { buildRealisticPremigrationDataset, EM10_REHEARSAL_PROFILE } from '../ops/em10-migration-rehearsal/build-realistic-dataset.ts';
import { runRollbackProbe } from '../ops/em10-migration-rehearsal/run-rollback-probe.ts';
import { probeRestoreRto } from '../ops/em10-migration-rehearsal/probe-restore-rto.ts';
import { buildRealisticChainSteps } from '../ops/em10-migration-rehearsal/run-full-chain.ts';
import { probeProtectedRestoreRto } from '../ops/em10-migration-rehearsal/probe-protected-restore-rto.ts';
import { buildExactMoneySemanticSnapshot } from '../src/lib/exact-money-semantic-snapshot.ts';
import { checksumExactMoneyRows } from '../src/lib/exact-money-semantic-snapshot.ts';

function smallProfile() {
  return {
    ...EM10_REHEARSAL_PROFILE,
    items: 30,
    customers: 10,
    sales: 60,
    days: 5,
    creditSaleModulo: 5,
    opnameSessions: 1,
    opnameLinesPerSession: 4,
    transferPairs: 5,
  };
}

test('EM-10 rehearsal dataset covers realistic business history at pre-migration schema', () => {
  const root = mkdtempSync(join(tmpdir(), 'em10-rehearsal-dataset-test-'));
  const result = buildRealisticPremigrationDataset({ dbPath: join(root, 'dataset.sqlite'), profile: smallProfile() });
  assert.equal(result.schemaVersion, 24);
  assert.equal(result.integrityCheck, 'ok');
  assert.equal(result.foreignKeyViolations, 0);
  assert.match(result.supplementalDatasetHash, /^[0-9a-f]{64}$/);
  assert.equal(result.seed.counts.items, 30);
  assert.equal(result.seed.counts.saleDocuments, 60);
  assert.ok(result.seed.counts.receivableDocuments > 0);
  assert.ok(result.seed.counts.stockOpnameSessions > 0);
  assert.ok(result.seed.counts.movements > result.seed.counts.saleMovements);
  assert.deepEqual(result.supplementalCounts, {
    salesReturnDocuments: 1,
    salesReturnLines: 1,
    refundAllocations: 1,
    reminderDeliveries: 1,
    reminderOutboxItems: 1,
    fraudScanRuns: 1,
    fraudFindings: 1,
    reconciledClosedCashSessions: 12,
    customerCreditPolicyRows: 10,
  });
  const db = new DatabaseSync(result.dbPath, { readOnly: true });
  try {
    assert.equal((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check, 'ok');
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
    const first = buildExactMoneySemanticSnapshot(db);
    const second = buildExactMoneySemanticSnapshot(db);
    assert.deepEqual(second, first);
    assert.equal(first.tables.items.rowCount, 30);
    assert.equal(first.tables.sale_documents.rowCount, 60);
    assert.match(first.checksum, /^[0-9a-f]{64}$/);
    const creditStatement = db.prepare('SELECT * FROM customer_credit_policies ORDER BY rowid');
    creditStatement.setReadBigInts(true);
    const creditDigest = checksumExactMoneyRows('kasir-sendiri/test/credit-policy-export\0', creditStatement.iterate());
    assert.equal(creditDigest.rowCount, 10);
    assert.match(creditDigest.checksum, /^[0-9a-f]{64}$/);
    assert.ok(creditDigest.canonicalBytes > 0);
  } finally {
    db.close();
  }
});

test('realistic dataset default preserves credit-policy scale instead of the bounded r2 probe variant', () => {
  const root = mkdtempSync(join(tmpdir(), 'em10-rehearsal-credit-scale-test-'));
  const result = buildRealisticPremigrationDataset({ dbPath: join(root, 'dataset.sqlite'), profile: { ...smallProfile(), customers: 20 } });
  assert.equal(result.supplementalCounts.customerCreditPolicyRows, 20);
});

test('rollback drill proves documented restore-only path on the control fixture', () => {
  const root = mkdtempSync(join(tmpdir(), 'em10-rehearsal-rollback-test-'));
  const result = runRollbackProbe(root);
  assert.equal(result.exitCode, 0);
  assert.equal(result.status, 'pass');
  assert.equal(result.preMigrationChecksumRestored, true);
  assert.equal(result.semanticEquality, true);
  assert.equal(result.exactMinorValuesRestored, true);
  assert.equal(result.reverseSqlDowngradeScriptPresent, false);
  assert.match(result.rollbackPolicyText ?? '', /no reverse SQL downgrade/);
});


test('restore RTO probe reaches runtime startup and a committed operational sale on the restored pre-window backup', () => {
  const root = mkdtempSync(join(tmpdir(), 'em10-rehearsal-rto-test-'));
  const dataset = buildRealisticPremigrationDataset({ dbPath: join(root, 'source.sqlite'), profile: smallProfile() });
  const result = probeRestoreRto({ sourceDbPath: dataset.dbPath, workRoot: join(root, 'rto'), owner: dataset.owner });
  assert.equal(result.status, 'pass');
  assert.equal(result.integrityCheck, 'ok');
  assert.equal(result.foreignKeyViolations, 0);
  assert.equal(result.runtimeSchemaVersion, 24);
  assert.match(result.snapshotSha256, /^[0-9a-f]{64}$/);
  assert.ok(result.snapshotBytes > 0);
  assert.ok(result.restoreRtoMs > 0);
  assert.ok(result.runtimeStartupMs > 0);
  assert.ok(result.saleWriteMs > 0);
  assert.match(result.operationalSaleRef, /\/JL\//);
  assert.match(result.operationalSaleTotalMinor, /^[0-9]+$/);
});


test('protected restore RTO probe decrypts the pre-window backup and reaches a committed operational sale', () => {
  const root = mkdtempSync(join(tmpdir(), 'em10-rehearsal-protected-rto-test-'));
  const dataset = buildRealisticPremigrationDataset({ dbPath: join(root, 'source.sqlite'), profile: smallProfile() });
  const result = probeProtectedRestoreRto({ sourceDbPath: dataset.dbPath, workRoot: join(root, 'protected-rto'), owner: dataset.owner });
  assert.equal(result.status, 'pass');
  assert.equal(result.integrityCheck, 'ok');
  assert.equal(result.foreignKeyViolations, 0);
  assert.equal(result.runtimeSchemaVersion, 24);
  assert.equal(result.plaintextSha256Matched, true);
  assert.ok(result.createProtectedBackupMs > 0);
  assert.ok(result.incidentVerifyMs > 0);
  assert.ok(result.decryptAndWriteMs > 0);
  assert.ok(result.restoreRtoMs > 0);
  assert.match(result.operationalSaleRef, /\/JL\//);
});

test('realistic positive-chain plan covers the complete EM-6 through EM-10 production CLI sequence', () => {
  const root = join(tmpdir(), 'em10-plan-fixture');
  const steps = buildRealisticChainSteps({
    root,
    dbPath: join(root, 'production.sqlite'),
    backupRoot: join(root, 'backup'),
    scratchRoot: join(root, 'scratch'),
    mappingFile: join(root, 'ops', 'mappings.json'),
    transitionFile: join(root, 'ops', 'transitions.json'),
    drillAdapterPath: join(root, 'ops', 'drill-adapter.mjs'),
    evidenceSigningKeyFile: join(root, 'ops', 'evidence-key.pem'),
    trustedEvidenceSigningKeyFingerprint: 'f'.repeat(64),
    ownerUserId: 'owner-fixture',
    window: { id: 'window-fixture', startedAt: '2026-12-15T00:00:00.000Z', endsAt: '2026-12-15T08:00:00.000Z' },
  });
  assert.deepEqual(steps.map((step) => step.name), [
    'evidence-em6', 'em6-migrate',
    'evidence-em7', 'em7-migrate',
    'evidence-em8', 'em8-migrate',
    'em9-control-ddl', 'evidence-em9', 'em9-activate',
    'em10-control-ddl', 'evidence-em10', 'em10-retire',
  ]);
  assert.deepEqual(steps.map((step) => step.expectedSchemaAfter), [24, 901, 901, 902, 902, 903, 904, 904, 904, 905, 905, 905]);
  assert.equal(steps.filter((step) => step.kind === 'evidence').length, 5);
  assert.equal(steps.filter((step) => step.kind === 'migration').length, 7);
  assert.ok(steps.every((step) => step.script.includes('exact-money-operator-entrypoint') || step.script.includes('exact-money-production-migration')));
  assert.equal(steps.find((step) => step.name === 'em9-control-ddl')?.artifactRoot, join(root, 'artifacts-em8'));
  assert.equal(steps.find((step) => step.name === 'em10-control-ddl')?.artifactRoot, join(root, 'artifacts-em9'));
  assert.equal(steps.find((step) => step.name === 'em10-retire')?.artifactRoot, join(root, 'artifacts-em10'));
});
