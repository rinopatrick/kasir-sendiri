import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import {
  EXACT_MONEY_EM10_SCHEMA_VERSION,
  executeExactMoneyEm10Retirement,
  isExactMoneyEm10RetirementComplete,
  runExactMoneyEm10RetirementMigration,
} from '../src/db/exact-money-em10-retirement.ts';

const HASHES = {
  semanticSnapshotHash: 'a'.repeat(64),
  maintenanceWindowAttestationHash: 'b'.repeat(64),
  stoppedProcessListHash: 'c'.repeat(64),
  twoProcessWriterRehearsalHash: 'd'.repeat(64),
  continuityProcedureHash: 'e'.repeat(64),
  ownerDowntimeAcceptanceHash: 'f'.repeat(64),
  serialIntegrationLockHash: '0'.repeat(64),
} as const;

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function seedBackupEvidence(db: DatabaseSync, prefix: string, id: number) {
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,'em10-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES ('${prefix}-backup','em10-install','2026-01-08T00:00:00.000Z','em10-owner','pre_update','verified','test','19','pre.sqlite','${'1'.repeat(64)}',1,'{}','manifest.json','${'2'.repeat(64)}','verified')`).run();
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (${id},'${prefix}-backup','2026-01-08T00:00:00.000Z','em10-owner','restore_file_drill',1,1,1,19,'{}','pass')`).run();
  return { verifiedBackupId: `${prefix}-backup`, restoreDrillVerificationId: id, ...HASHES };
}

function migrateActive(db: DatabaseSync): string {
  buildExactMoneyPreMigrationFixture(db);
  runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test', preconditions: seedBackupEvidence(db, 'em10-em6', 601) });
  const em6 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string };
  const em7Evidence = seedEm7CanonicalExecutionEvidence(db, [], 'em10-install');
  try {
    runExactMoneyEm7Migration(db, { actor: 'em7-test', process: 'node-test', preconditions: { ...em7Evidence.evidence, em6ReportHash: em6.report_hash } });
  } finally {
    em7Evidence.cleanup();
  }
  const em7 = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string };
  runExactMoneyEm9CutoverMigration(db, { actor: 'em9-test', process: 'node-test', em7ReportHash: em7.report_hash });
  const activation = activateExactMoneyAuthority(db, {
    actor: 'em9-test',
    process: 'node-test',
    preconditions: { ...seedBackupEvidence(db, 'em10-em9', 603), em7ReportHash: em7.report_hash },
  });
  return activation.checksum;
}

function retirementEvidence(db: DatabaseSync, em9ActivationReportHash: string) {
  return {
    ...seedBackupEvidence(db, 'em10-retire', 604),
    ownerReadRetirementApprovalHash: '1'.repeat(64),
    noSupportedConsumerEvidenceHash: '2'.repeat(64),
    auditExportArchiveHash: '3'.repeat(64),
    migrationReportArchiveHash: '4'.repeat(64),
    strictStaticGuardEvidenceHash: '5'.repeat(64),
    em9ActivationReportHash,
  };
}

function columns(db: DatabaseSync, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name);
}

function objectExists(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE name=?").get(name) !== undefined;
}

test('EM-10 migration is explicit v904 dormant capability and retirement requires owner/P5 evidence', () => {
  const ordinary = new DatabaseSync(':memory:');
  applyMigrations(ordinary);
  assert.equal(objectExists(ordinary, 'exact_money_em10_retirement_state'), false);
  assert.notEqual(userVersion(ordinary), EXACT_MONEY_EM10_SCHEMA_VERSION);
  ordinary.close();
  const db = new DatabaseSync(':memory:');
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  assert.equal(EXACT_MONEY_EM10_SCHEMA_VERSION, 904);
  assert.equal(userVersion(db), 904);
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  assert.throws(() => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test' }), /precondition evidence/i);
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  db.close();
});

test('EM-10 retirement removes legacy numeric storage/projections/staging and preserves exact evidence atomically', () => {
  const db = new DatabaseSync(':memory:');
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const before = {
    movement: db.prepare('SELECT qty_scaled, unit_cost_minor, unit_price_minor, discount_percent_scaled FROM movements ORDER BY id LIMIT 1').get() as Record<string, unknown>,
    sale: db.prepare('SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM sale_documents ORDER BY ref_id LIMIT 1').get() as Record<string, unknown>,
    payment: db.prepare('SELECT amount_minor FROM payment_allocations ORDER BY id LIMIT 1').get() as Record<string, unknown>,
  };
  const report = executeExactMoneyEm10Retirement(db, {
    actor: 'em10-test',
    process: 'node-test',
    preconditions: retirementEvidence(db, em9ActivationReportHash),
  });
  assert.equal(report.status, 'pass');
  assert.equal(isExactMoneyEm10RetirementComplete(db), true);
  assert.equal(userVersion(db), 904);
  assert.ok(!columns(db, 'items').includes('price'));
  for (const legacy of ['qty','unit_cost','unit_price','discount_percent']) assert.ok(!columns(db, 'movements').includes(legacy));
  for (const legacy of ['total','total_paid','change_amount']) assert.ok(!columns(db, 'sale_documents').includes(legacy));
  assert.ok(!columns(db, 'payment_allocations').includes('amount'));
  for (const legacy of ['opening_float','expected_cash','counted_cash','difference']) assert.ok(!columns(db, 'cash_sessions').includes(legacy));
  assert.ok(!columns(db, 'receivable_reminder_outbox_items').includes('amount'));
  assert.ok(!objectExists(db, 'movement_stock'), 'legacy REAL movement projection must be retired');
  assert.ok(objectExists(db, 'movement_stock_exact'), 'exact stock projection must remain');
  assert.ok(!columns(db, 'receivable_reminder_open_items').includes('original_amount'));
  assert.ok(!columns(db, 'receivable_reminder_open_items').includes('outstanding_amount'));
  for (const staging of ['exact_money_em6_movement_staging','exact_money_em6_sale_document_staging','exact_money_em6_payment_allocation_staging','exact_money_em6_cash_session_staging']) assert.ok(!objectExists(db, staging));
  assert.deepEqual(db.prepare('SELECT qty_scaled, unit_cost_minor, unit_price_minor, discount_percent_scaled FROM movements ORDER BY id LIMIT 1').get(), before.movement);
  assert.deepEqual(db.prepare('SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM sale_documents ORDER BY ref_id LIMIT 1').get(), before.sale);
  assert.deepEqual(db.prepare('SELECT amount_minor FROM payment_allocations ORDER BY id LIMIT 1').get(), before.payment);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  const durable = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em10'").get() as { report_hash: string };
  assert.equal(durable.report_hash, report.checksum);
  assert.throws(() => db.prepare("UPDATE movements SET note='forbidden' WHERE id=(SELECT id FROM movements LIMIT 1)").run(), /immutable/i);
  db.close();
});

test('EM-10 refuses destructive cleanup on wrong activation hash before mutating schema', () => {
  const db = new DatabaseSync(':memory:');
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = { ...retirementEvidence(db, em9ActivationReportHash), em9ActivationReportHash: '9'.repeat(64) };
  assert.throws(() => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test', preconditions: evidence }), /EM-9 activation report/i);
  assert.ok(columns(db, 'movements').includes('qty'));
  assert.ok(objectExists(db, 'movement_stock'));
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  db.close();
});

test('EM-10 fails closed when any moneyish REAL affinity remains outside controlled retirement scope', () => {
  const db = new DatabaseSync(':memory:');
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  db.exec('CREATE TABLE em10_uncleansed_probe(amount REAL)');
  assert.throws(() => executeExactMoneyEm10Retirement(db, {
    actor: 'em10-test',
    process: 'node-test',
    preconditions: retirementEvidence(db, em9ActivationReportHash),
  }), /REAL affinity/i);
  assert.ok(columns(db, 'movements').includes('qty'));
  assert.ok(objectExists(db, 'movement_stock'));
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  db.close();
});
