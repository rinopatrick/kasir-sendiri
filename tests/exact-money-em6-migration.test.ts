import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { buildExactMoneyPreMigrationFixture, buildExactMoneyDirtyFloatNoiseFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import {
  EXACT_MONEY_EM6_SCHEMA_VERSION,
  runExactMoneyEm6Migration,
} from '../src/db/exact-money-em6-migration.ts';


const HASHES = {
  semanticSnapshotHash: 'a'.repeat(64),
  maintenanceWindowAttestationHash: 'b'.repeat(64),
  stoppedProcessListHash: 'c'.repeat(64),
  twoProcessWriterRehearsalHash: 'd'.repeat(64),
  continuityProcedureHash: 'e'.repeat(64),
  ownerDowntimeAcceptanceHash: 'f'.repeat(64),
  serialIntegrationLockHash: '0'.repeat(64),
} as const;

function seedEm6PreconditionEvidence(db: DatabaseSync): typeof HASHES & { verifiedBackupId: string; restoreDrillVerificationId: number } {
  db.prepare("INSERT INTO installation_identity(id,installation_id) VALUES (1,'em6-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES ('em6-backup','em6-install','2026-01-05T00:00:00.000Z','em0-owner','pre_update','verified','test','19','pre.sqlite','${'1'.repeat(64)}',1,'{}','manifest.json','${'2'.repeat(64)}','verified')`).run();
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (41,'em6-backup','2026-01-05T00:00:00.000Z','em0-owner','restore_file_drill',1,1,1,19,'{}','pass')`).run();
  return { verifiedBackupId: 'em6-backup', restoreDrillVerificationId: 41, ...HASHES };
}

function em6Options(db: DatabaseSync) {
  return { actor: 'em6-test', process: 'node-test', preconditions: seedEm6PreconditionEvidence(db) };
}

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function columnExists(db: DatabaseSync, table: string, column: string): boolean {
  return db.prepare(`SELECT 1 AS found FROM pragma_table_info('${table}') WHERE name=?`).get(column) !== undefined;
}

function integerValue(db: DatabaseSync, sql: string, ...params: readonly (string|number|bigint|null)[]): bigint | null {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const row = statement.get(...params) as Record<string, unknown> | undefined;
  if (!row) throw new Error('missing probe row');
  const value = Object.values(row)[0];
  if (value === null) return null;
  if (typeof value !== 'bigint') throw new Error(`probe did not read bigint: ${typeof value}`);
  return value;
}

test('EM-6 lane-local migration converts mutable rows and stages immutable evidence without touching cash session rows', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const cashTriggerBefore = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name='cash_sessions' ORDER BY name").all();
  const report = runExactMoneyEm6Migration(db, em6Options(db));

  assert.equal(EXACT_MONEY_EM6_SCHEMA_VERSION, 901);
  assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  assert.equal(report.status, 'pass');
  assert.equal(report.schemaVersionBefore, SCHEMA_VERSION);
  assert.equal(report.schemaVersionAfter, EXACT_MONEY_EM6_SCHEMA_VERSION);
  assert.equal(report.rejectedRows, 0);
  assert.equal(report.foreignKeyCheckPassed, true);

  assert.equal(integerValue(db, 'SELECT price_minor FROM items WHERE id=1'), 1500000n);
  assert.equal(integerValue(db, 'SELECT price_minor FROM items WHERE id=2'), 2750000n);
  assert.equal(integerValue(db, 'SELECT amount_minor FROM receivable_reminder_outbox_items WHERE id=?', 'em0-outbox-pending'), 12500000n);

  for (const column of ['opening_float_minor','expected_cash_minor','counted_cash_minor','difference_minor']) {
    assert.equal(columnExists(db, 'cash_sessions', column), true, column);
    assert.equal(integerValue(db, `SELECT ${column} FROM cash_sessions WHERE id=901`), null, 'EM-6 must not direct-update cash_sessions');
  }
  assert.deepEqual(
    db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name='cash_sessions' ORDER BY name").all(),
    cashTriggerBefore,
    'EM-6 must not suspend or rewrite cash-session immutability triggers',
  );

  const stagingCounts = Object.fromEntries([
    ['movements', 'exact_money_em6_movement_staging'],
    ['sale_documents', 'exact_money_em6_sale_document_staging'],
    ['payment_allocations', 'exact_money_em6_payment_allocation_staging'],
    ['cash_sessions', 'exact_money_em6_cash_session_staging'],
  ].map(([source, staging]) => [source, {
    source: Number((db.prepare(`SELECT COUNT(*) c FROM ${source}`).get() as {c:number}).c),
    staged: Number((db.prepare(`SELECT COUNT(*) c FROM ${staging}`).get() as {c:number}).c),
  }]));
  for (const counts of Object.values(stagingCounts)) assert.equal(counts.staged, counts.source);

  const movement = dbRow(db, "SELECT * FROM exact_money_em6_movement_staging WHERE movement_id=3");
  assert.equal(movement.qty_scaled, -1000000n);
  assert.equal(movement.unit_price_minor, 1500000n);
  assert.equal(movement.discount_percent_scaled, 33333333n);
  assert.equal(movement.qty_source, '-1');
  assert.equal(movement.unit_price_source, '15000');
  assert.equal(movement.discount_percent_source, '33.333333');
  assert.equal(movement.conversion_status, 'converted');
  assert.match(String(movement.source_row_hash), /^[a-f0-9]{64}$/);

  const cash = dbRow(db, 'SELECT * FROM exact_money_em6_cash_session_staging WHERE cash_session_id=901');
  assert.equal(cash.opening_float_minor, 25000000n);
  assert.equal(cash.expected_cash_minor, 50000000n);
  assert.equal(cash.counted_cash_minor, 49900000n);
  assert.equal(cash.difference_minor, -100000n);
  assert.equal(cash.opening_float_source, '250000');
  assert.equal(cash.expected_cash_source, '500000');
  assert.equal(cash.counted_cash_source, '499000');
  assert.equal(cash.difference_source, '-1000');
  assert.equal(cash.conversion_status, 'exact_convertible');

  const sale = dbRow(db, "SELECT * FROM exact_money_em6_sale_document_staging WHERE sale_ref='em0-sale-credit'");
  assert.equal(sale.total_minor, 7500000n);
  assert.equal(sale.total_paid_minor, 2500000n);
  assert.equal(sale.change_amount_minor, 0n);
  assert.equal(sale.total_source, '75000');
  assert.equal(sale.total_paid_source, '25000');
  assert.equal(sale.change_amount_source, '0');
  const payment = dbRow(db, 'SELECT * FROM exact_money_em6_payment_allocation_staging WHERE payment_allocation_id=2');
  assert.equal(payment.amount_minor, 4000000n);
  assert.equal(payment.amount_source, '40000');

  assert.equal(tableExists(db, 'exact_money_migration_reports'), true);
  assert.equal(tableExists(db, 'exact_money_migration_column_reports'), true);
  assert.equal(tableExists(db, 'exact_money_migration_rejected_rows'), true);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM exact_money_migration_reports WHERE slice_id='em6'").get() as {c:number}).c), 1);
  assert.ok(Number((db.prepare("SELECT COUNT(*) c FROM exact_money_migration_column_reports WHERE slice_id='em6'").get() as {c:number}).c) >= 12);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  db.close();
});

test('EM-6 dirty REAL evidence fails closed before DDL and rolls back atomically', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyDirtyFloatNoiseFixture(db);
  let failure: unknown;
  try { runExactMoneyEm6Migration(db, em6Options(db)); } catch (error) { failure = error; }
  assert.ok(failure instanceof Error);
  assert.match(failure.message, /failed closed|unconvertible|rejected/i);
  const report = (failure as { report?: { status: string; rows: Array<{ outcome: string; rowId: string; rejectionReason: string | null }> } }).report;
  assert.ok(report);
  assert.equal(report.status, 'failed_closed');
  assert.ok(report.rows.some((row) => row.outcome === 'rejected' && row.rowId === '101'));
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(columnExists(db, 'items', 'price_minor'), false);
  assert.equal(tableExists(db, 'exact_money_em6_movement_staging'), false);
  db.close();
});

test('EM-6 preserves existing exact movement evidence but fails closed on legacy/exact mismatch', () => {
  const clean = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(clean);
  runExactMoneyEm6Migration(clean, em6Options(clean));
  const exact = dbRow(clean, 'SELECT qty_scaled,unit_cost_minor,conversion_status FROM exact_money_em6_movement_staging WHERE movement_id=8');
  assert.equal(exact.qty_scaled, 1000000n);
  assert.equal(exact.unit_cost_minor, 900000n);
  assert.equal(exact.conversion_status, 'already_exact_preserved');
  clean.close();

  const conflict = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(conflict);
  conflict.prepare(`INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled)
    VALUES (102,'sale',1,-1.25,1,NULL,NULL,'2026-01-05T00:00:00.000Z','em0-device','em6-exact-conflict',NULL,NULL,NULL,NULL,'exact conflict','em0-owner',-1250001)`).run();
  assert.throws(() => runExactMoneyEm6Migration(conflict, em6Options(conflict)), /failed closed|conflict|mismatch/i);
  assert.equal(userVersion(conflict), SCHEMA_VERSION);
  conflict.close();
});

function dbRow(db: DatabaseSync, sql: string): Record<string, unknown> {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const row = statement.get() as Record<string, unknown> | undefined;
  if (!row) throw new Error('missing row');
  return row;
}


test('EM-6 validates and preserves existing v14 exact sale split facts without reconversion', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,customer_id,total_tendered_minor,total_financed_minor,change_minor)
    VALUES ('em6-exact-sale','em6-exact-sale-key',1,902,10000,10000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z',NULL,1000000,0,0)`).run();
  runExactMoneyEm6Migration(db, em6Options(db));
  const sale = dbRow(db, "SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM exact_money_em6_sale_document_staging WHERE sale_ref='em6-exact-sale'");
  assert.equal(sale.total_minor, 1000000n);
  assert.equal(sale.total_tendered_minor, 1000000n);
  assert.equal(sale.total_financed_minor, 0n);
  assert.equal(sale.change_minor, 0n);
  db.close();
});

test('EM-6 fails closed for partial or contradictory v14 exact sale split facts and conflicting payment corroboration', () => {
  for (const variant of ['partial', 'equation', 'payment-conflict'] as const) {
    const db = new DatabaseSync(':memory:');
    buildExactMoneyPreMigrationFixture(db);
    if (variant === 'partial') {
      db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,customer_id,total_tendered_minor,total_financed_minor,change_minor)
        VALUES ('em6-bad-sale','em6-bad-sale-key',1,902,10000,10000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z',NULL,1000000,NULL,NULL)`).run();
    } else if (variant === 'equation') {
      db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,customer_id,total_tendered_minor,total_financed_minor,change_minor)
        VALUES ('em6-bad-sale','em6-bad-sale-key',1,902,10000,10000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z',NULL,1000000,0,1)`).run();
    } else {
      db.prepare(`INSERT INTO fraud_sale_payment_evidence(allocation_id,sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer,evidence_schema_version,created_at)
        VALUES (2,'em0-sale-1','qris',NULL,4000001,0,0,1,'2026-01-05T00:00:00.000Z')`).run();
    }
    assert.throws(() => runExactMoneyEm6Migration(db, em6Options(db)), /failed closed|conflict|exact split/i);
    assert.equal(userVersion(db), SCHEMA_VERSION);
    assert.equal(tableExists(db, 'exact_money_em6_sale_document_staging'), false);
    db.close();
  }
});

test('EM-6 refuses DDL when explicit D7/D8 precondition evidence is absent or unverified', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  assert.throws(() => runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test' }), /precondition|D7|D8|evidence/i);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(columnExists(db, 'items', 'price_minor'), false);

  const bad = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(bad);
  const preconditions = seedEm6PreconditionEvidence(bad);
  assert.throws(() => runExactMoneyEm6Migration(bad, { actor: 'em6-test', process: 'node-test', preconditions: { ...preconditions, verifiedBackupId: 'missing-backup' } }), /precondition|backup|evidence/i);
  assert.equal(userVersion(bad), SCHEMA_VERSION);
  db.close();
  bad.close();
});

test('EM-6 migration is owner-triggered capability only and never runs during ordinary schema startup', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(columnExists(db, 'items', 'price_minor'), false);
  assert.equal(tableExists(db, 'exact_money_migration_reports'), false);
  db.close();
});
