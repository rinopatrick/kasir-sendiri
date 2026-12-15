import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from '../src/db/schema.ts';
import { validatedFraudPolicyFromCanonicalJson } from '../src/fraud/policy.ts';
import { execFileSync } from 'node:child_process';
import {
  buildExactMoneyPreMigrationFixture,
  buildExactMoneyDirtyFloatNoiseFixture,
  createExactMoneyFixtureDatabaseFile,
} from './helpers/exact-money-pre-migration-fixture.ts';
import { buildExactMoneySemanticSnapshot, writeExactMoneySemanticSnapshot } from '../scripts/exact-money-semantic-snapshot-lib.ts';
import { checksumExactMoneyRows } from '../src/lib/exact-money-semantic-snapshot.ts';

function count(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {c:number}).c);
}

test('EM-0 populated fixture is complete current schema with legacy and partial exact provenance representations', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  assert.equal((db.prepare('PRAGMA user_version').get() as {user_version:number}).user_version, SCHEMA_VERSION);
  assert.equal(count(db,'locations') >= 2, true);
  assert.equal(count(db,'items'), 3);
  assert.equal(count(db,'movements') >= 7, true);
  assert.equal(count(db,'cash_sessions'), 2);
  assert.equal(count(db,'sale_documents') >= 2, true);
  assert.equal(count(db,'payment_allocations') >= 3, true);
  assert.equal(count(db,'receivable_documents') >= 2, true);
  assert.equal(count(db,'receivable_reminder_outbox_items') >= 4, true);
  assert.equal(count(db,'customer_credit_policies') >= 1, true);
  assert.equal(count(db,'customer_credit_evaluations') >= 1, true);
  assert.equal(count(db,'auth_policy_rules') >= 2, true);
  assert.equal(count(db,'approvals') >= 2, true);
  const fractional = db.prepare('SELECT qty FROM movements WHERE idempotency_key=?').get('em0-fractional-sale') as {qty:number};
  assert.equal(fractional.qty, -1.25);
  const repeating = db.prepare('SELECT discount_percent FROM movements WHERE idempotency_key=?').get('em0-repeating-discount') as {discount_percent:number};
  assert.equal(repeating.discount_percent, 33.333333);
  const nulls = db.prepare('SELECT unit_cost,unit_price FROM movements WHERE idempotency_key=?').get('em0-null-money') as {unit_cost:null;unit_price:null};
  assert.equal(nulls.unit_cost, null);
  assert.equal(nulls.unit_price, null);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM movements WHERE type='reversal'").get() as {c:number}).c) >= 1, true);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM cash_sessions WHERE closed_at IS NOT NULL").get() as {c:number}).c), 1);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM approvals WHERE status='consumed' AND consumed_at IS NOT NULL").get() as {c:number}).c), 1);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM approvals WHERE status='pending' AND consumed_at IS NULL").get() as {c:number}).c), 1);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM movements WHERE qty_scaled IS NOT NULL').get() as {c:number}).c), 2);
  assert.equal(count(db,'fraud_sale_line_evidence'), 1);
  assert.equal(count(db,'fraud_sale_payment_evidence'), 1);
  assert.equal(count(db,'sales_return_lines'), 1);
  assert.equal(count(db,'refund_allocations'), 1);
  assert.equal(count(db,'stock_opname_count_observations'), 1);
  assert.equal(count(db,'inventory_adjustments'), 1);
  assert.equal(count(db,'fraud_policy_versions'), 1);
  const policyRow = db.prepare('SELECT status,rules_json,rules_hash,activation_audit_id FROM fraud_policy_versions WHERE version = 1').get() as {status:string;rules_json:string;rules_hash:string;activation_audit_id:number|null};
  assert.equal(policyRow.status, 'preview');
  assert.equal(validatedFraudPolicyFromCanonicalJson(JSON.parse(policyRow.rules_json)).rulesHash, policyRow.rules_hash);
  assert.equal(policyRow.activation_audit_id, null);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM movements WHERE note LIKE 'sales_return:%' AND qty_scaled IS NULL AND unit_cost_minor IS NULL").get() as {c:number}).c), 1);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM movements WHERE note LIKE 'sales_return_reversal:%' AND qty_scaled IS NULL AND unit_cost_minor IS NULL").get() as {c:number}).c), 1);
  db.close();
});

test('EM-0 dirty float-noise fixture is separate and deliberately non-representable', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyDirtyFloatNoiseFixture(db);
  const row = db.prepare('SELECT qty,unit_price FROM movements WHERE idempotency_key=?').get('em0-dirty-float') as {qty:number;unit_price:number};
  assert.equal(row.qty, -0.30000000000000004);
  assert.equal(row.unit_price, 10000.000000000002);
  db.close();
});

test('EM-0 semantic snapshot is deterministic, includes financial tables, and writes report outside database', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const first = buildExactMoneySemanticSnapshot(db);
  const second = buildExactMoneySemanticSnapshot(db);
  assert.deepEqual(first, second);
  assert.equal(first.schemaVersion, SCHEMA_VERSION);
  assert.equal(first.formatVersion, 2);
  for (const table of ['items','movements','sale_documents','payment_allocations','cash_sessions','receivable_documents','receivable_reminder_outbox_items','customer_credit_evaluations','auth_policy_rules','approvals']) {
    assert.ok(first.tables[table], table);
    assert.match(first.tables[table].checksum, /^[a-f0-9]{64}$/);
  }
  const dir = mkdtempSync(join(tmpdir(),'em0-snap-'));
  try {
    const reportPath = join(dir,'semantic-report.json');
    writeExactMoneySemanticSnapshot(db, reportPath);
    assert.equal(existsSync(reportPath), true);
    assert.deepEqual(JSON.parse(readFileSync(reportPath,'utf8')), first);
  } finally { rmSync(dir,{recursive:true,force:true}); db.close(); }
});

test('EM-0 semantic snapshot streams rows, survives long business text, and detects any row mutation', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare('UPDATE items SET name=? WHERE id=1').run(`canonical long business note ${'x'.repeat(4096)}`);
  const before = buildExactMoneySemanticSnapshot(db);
  assert.match(before.tables.items.checksum, /^[a-f0-9]{64}$/);
  db.prepare('UPDATE items SET name=? WHERE id=2').run('tampered item name');
  const after = buildExactMoneySemanticSnapshot(db);
  assert.notEqual(after.tables.items.checksum, before.tables.items.checksum);
  assert.notEqual(after.checksum, before.checksum);
  db.prepare("INSERT INTO items(id,sku,name,price,barcode,unit,category_id) VALUES (4,'EM0-D','tamper insertion item',1000,NULL,'pcs',NULL)").run();
  const inserted = buildExactMoneySemanticSnapshot(db);
  assert.equal(inserted.tables.items.rowCount, before.tables.items.rowCount + 1);
  assert.notEqual(inserted.tables.items.checksum, after.tables.items.checksum);
  db.prepare('DELETE FROM items WHERE id=4').run();
  const deleted = buildExactMoneySemanticSnapshot(db);
  assert.equal(deleted.tables.items.rowCount, after.tables.items.rowCount);
  assert.equal(deleted.tables.items.checksum, after.tables.items.checksum);
  db.close();
});

test('exact-money streaming row checksum survives long strings and detects type/order substitution', () => {
  const domain = 'kasir-sendiri/test/streaming-row-checksum/v1';
  const rows = [
    { id: 1n, note: `legitimate long business note ${'x'.repeat(3_000)}` },
    { id: 2n, note: 'second row' },
  ];
  const digest = checksumExactMoneyRows(domain, rows);
  assert.equal(digest.rowCount, 2);
  assert.ok(digest.maxRowBytes > 2_048);
  assert.match(digest.checksum, /^[a-f0-9]{64}$/);
  assert.notEqual(checksumExactMoneyRows(domain, [{ ...rows[0], id: '1' }, rows[1]]).checksum, digest.checksum);
  assert.notEqual(checksumExactMoneyRows(domain, [rows[1], rows[0]]).checksum, digest.checksum);
  assert.notEqual(checksumExactMoneyRows(`${domain}/other`, rows).checksum, digest.checksum);
});

test('EM-0 rehearsal scripts create backup evidence then verify restore-file drill without activating production restore', () => {
  const dir = mkdtempSync(join(tmpdir(),'em0-rehearsal-'));
  try {
    const dbPath = join(dir,'fixture.sqlite');
    createExactMoneyFixtureDatabaseFile(dbPath);
    const backupReport = join(dir,'backup-report.json');
    execFileSync(process.execPath,['scripts/em0-rehearse-backup-create.ts','--db',dbPath,'--backup-root',join(dir,'backups'),'--report',backupReport],{stdio:'pipe'});
    const backup = JSON.parse(readFileSync(backupReport,'utf8')) as {backup:{id:string};operationalStatus:{productionRestoreActive:boolean}};
    assert.ok(backup.backup.id);
    assert.equal(backup.operationalStatus.productionRestoreActive,false);
    const drillReport = join(dir,'drill-report.json');
    execFileSync(process.execPath,['scripts/em0-verify-restore-file.ts','--db',dbPath,'--backup-id',backup.backup.id,'--scratch-root',join(dir,'scratch'),'--report',drillReport],{stdio:'pipe'});
    const drill = JSON.parse(readFileSync(drillReport,'utf8')) as {verification:{result:string;kind:string};operationalStatus:{productionRestoreActive:boolean}};
    assert.equal(drill.verification.result,'pass');
    assert.equal(drill.verification.kind,'restore_file_drill');
    assert.equal(drill.operationalStatus.productionRestoreActive,false);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
