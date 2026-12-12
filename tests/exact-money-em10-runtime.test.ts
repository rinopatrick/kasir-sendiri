import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
import { postPurchase, postTransfer } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';

const HASHES = {
  semanticSnapshotHash: 'a'.repeat(64),
  maintenanceWindowAttestationHash: 'b'.repeat(64),
  stoppedProcessListHash: 'c'.repeat(64),
  twoProcessWriterRehearsalHash: 'd'.repeat(64),
  continuityProcedureHash: 'e'.repeat(64),
  ownerDowntimeAcceptanceHash: 'f'.repeat(64),
  serialIntegrationLockHash: '0'.repeat(64),
} as const;

function seedBackupEvidence(db: DatabaseSync, prefix: string, id: number) {
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,'em10-runtime-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES ('${prefix}-backup','em10-runtime-install','2026-01-08T00:00:00.000Z','em10-owner','pre_update','verified','test','19','pre.sqlite','${'1'.repeat(64)}',1,'{}','manifest.json','${'2'.repeat(64)}','verified')`).run();
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (${id},'${prefix}-backup','2026-01-08T00:00:00.000Z','em10-owner','restore_file_drill',1,1,1,19,'{}','pass')`).run();
  return { verifiedBackupId: `${prefix}-backup`, restoreDrillVerificationId: id, ...HASHES };
}

function retiredDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test', preconditions: seedBackupEvidence(db, 'runtime-em6', 701) });
  const em6 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string };
  const em7Evidence = seedEm7CanonicalExecutionEvidence(db, [], 'em10-runtime-install');
  try {
    runExactMoneyEm7Migration(db, { actor: 'em7-test', process: 'node-test', preconditions: { ...em7Evidence.evidence, em6ReportHash: em6.report_hash } });
  } finally {
    em7Evidence.cleanup();
  }
  const em7 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string };
  runExactMoneyEm9CutoverMigration(db, { actor: 'em9-test', process: 'node-test', em7ReportHash: em7.report_hash });
  const activation = activateExactMoneyAuthority(db, { actor: 'em9-test', process: 'node-test', preconditions: { ...seedBackupEvidence(db, 'runtime-em9', 703), em7ReportHash: em7.report_hash } });
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash: activation.checksum });
  executeExactMoneyEm10Retirement(db, {
    actor: 'em10-test',
    process: 'node-test',
    preconditions: {
      ...seedBackupEvidence(db, 'runtime-em10', 704),
      ownerReadRetirementApprovalHash: '1'.repeat(64),
      noSupportedConsumerEvidenceHash: '2'.repeat(64),
      auditExportArchiveHash: '3'.repeat(64),
      migrationReportArchiveHash: '4'.repeat(64),
      strictStaticGuardEvidenceHash: '5'.repeat(64),
      em9ActivationReportHash: activation.checksum,
    },
  });
  return db;
}

function bigintRow(db: DatabaseSync, sql: string, ...params: Array<string | number>): Record<string, unknown> {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const row = statement.get(...params) as Record<string, unknown> | undefined;
  assert.ok(row, sql);
  return { ...row };
}

test('retired exact-only schema accepts exact purchase and transfer writes without legacy movement columns', () => {
  const db = retiredDb();
  const actor = testActor(['inventory.purchase.create', 'inventory.transfer.create'], { id: 'em10-runtime-owner' });
  const purchase = postPurchase(db, {
    itemId: 2, locationId: 2, qty: 1.5, unitCost: 100.25, actor,
    actorContext: postingActorContext(db, actor),
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'em10-device', idempotencyKey: 'em10-runtime-purchase-1',
    exactInput: { qty: '1.5', unitCostMinor: '10025' },
  });
  const purchaseRow = bigintRow(db, 'SELECT qty_scaled,unit_cost_minor FROM movements WHERE id=?', purchase.movementIds[0]);
  assert.deepEqual(purchaseRow, { qty_scaled: 1500000n, unit_cost_minor: 10025n });
  const transfer = postTransfer(db, {
    itemId: 2, fromLocationId: 2, toLocationId: 1, qty: 0.25, actor,
    actorContext: postingActorContext(db, actor), deviceId: 'em10-device', idempotencyKey: 'em10-runtime-transfer-1', refId: 'em10-runtime-transfer-1',
    exactInput: { qty: '0.25' },
  }, { allowNegativeStock: false });
  assert.equal(transfer.movementIds.length, 2);
  const projected = db.prepare('SELECT location_id, qty FROM stock_balance_projection WHERE item_id=2 ORDER BY location_id').all().map((row) => ({ ...(row as Record<string, unknown>) }));
  const exact = db.prepare('SELECT location_id, qty_scaled / 1000000.0 AS qty FROM movement_stock_exact WHERE item_id=2 ORDER BY location_id').all().map((row) => ({ ...(row as Record<string, unknown>) }));
  assert.deepEqual(projected, exact);
  assert.deepEqual(projected, [
    { location_id: 1, qty: 0.25 },
    { location_id: 2, qty: 1.25 },
  ]);
  db.close();
});
