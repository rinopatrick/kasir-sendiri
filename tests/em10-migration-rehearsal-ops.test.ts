import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { buildRealisticPremigrationDataset, EM10_REHEARSAL_PROFILE } from '../ops/em10-migration-rehearsal/build-realistic-dataset.ts';
import { runRollbackProbe } from '../ops/em10-migration-rehearsal/run-rollback-probe.ts';
import { buildExactMoneySemanticSnapshot } from '../src/lib/exact-money-semantic-snapshot.ts';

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
  } finally {
    db.close();
  }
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
