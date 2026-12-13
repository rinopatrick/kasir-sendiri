import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { cleanupRoot, tempRoot } from './helpers/backup-protected-fixture.ts';
import { evaluatePostMigrationSmoke } from '../scripts/ops/lib/post-smoke.ts';

function sha256(value: Uint8Array | string): string { return createHash('sha256').update(value).digest('hex'); }

function smokeFixture(options: { legacyPrice?: boolean; backup?: boolean } = {}) {
  const dir = tempRoot();
  const dbPath = join(dir, 'kasir.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA user_version=905');
  db.exec(`
    CREATE TABLE exact_money_em10_retirement_state(authority_key TEXT,status TEXT,retired_at TEXT,precondition_evidence_hash TEXT,retirement_report_hash TEXT,actor TEXT,process TEXT);
    CREATE TABLE exact_money_em10_retirement_reports(report_hash TEXT,em9_activation_report_hash TEXT,precondition_evidence_hash TEXT,retired_object_hash TEXT);
    CREATE TABLE exact_money_migration_reports(slice_id TEXT,rejected_row_count INTEGER,report_hash TEXT,schema_version_before INTEGER,schema_version_after INTEGER,row_count INTEGER,precondition_evidence_hash TEXT,payment_channel_policy_hash TEXT,actor TEXT,process TEXT);
    CREATE TABLE items(id INTEGER, ${options.legacyPrice ? 'price REAL,' : ''} price_minor INTEGER NOT NULL);
    CREATE TABLE movements(id INTEGER,qty_scaled INTEGER,unit_cost_minor INTEGER,unit_price_minor INTEGER,discount_percent_scaled INTEGER);
    CREATE TABLE sale_documents(id TEXT,total_minor INTEGER,total_tendered_minor INTEGER,total_financed_minor INTEGER,change_minor INTEGER);
    CREATE TABLE payment_allocations(id INTEGER,amount_minor INTEGER NOT NULL);
    CREATE TABLE cash_sessions(id INTEGER,opening_float_minor INTEGER NOT NULL,expected_cash_minor INTEGER,counted_cash_minor INTEGER,difference_minor INTEGER);
    CREATE TABLE receivable_reminder_outbox_items(id INTEGER,amount_minor INTEGER NOT NULL);
    CREATE VIEW movement_stock_exact AS SELECT 1 AS item_id;
  `);
  const hash = 'a'.repeat(64);
  db.prepare('INSERT INTO exact_money_em10_retirement_state VALUES (?,?,?,?,?,?,?)').run('legacy_numeric_compatibility','retired','2026-01-01T00:00:00.000Z',hash,hash,'owner','cli');
  db.prepare('INSERT INTO exact_money_em10_retirement_reports VALUES (?,?,?,?)').run(hash,hash,hash,hash);
  for (const slice of ['em6','em7','em8','em10']) db.prepare('INSERT INTO exact_money_migration_reports VALUES (?,?,?,?,?,?,?,?,?,?)').run(slice,0,hash,1,2,0,hash,hash,'owner','cli');
  if (options.backup) {
    const backupId = '123e4567-e89b-42d3-a456-426614174000';
    const backupRoot = join(dir, 'backup');
    mkdirSync(backupRoot, { recursive: true });
    const payload = Buffer.from('encrypted fixture');
    const manifest = Buffer.from('signed manifest fixture');
    const payloadPath = join(backupRoot, `${backupId}.ksbrpkg`);
    const manifestPath = join(backupRoot, `${backupId}.manifest.v2.json`);
    writeFileSync(payloadPath, payload);
    writeFileSync(manifestPath, manifest);
    writeFileSync(join(backupRoot, `${backupId}.sig`), 'signature fixture');
    db.exec('CREATE TABLE backup_inventory(id TEXT,schema_version INTEGER,manifest_path TEXT,manifest_sha256 TEXT,backup_sequence INTEGER); CREATE TABLE backup_payload_protection(backup_id TEXT,payload_path TEXT,payload_sha256 TEXT,payload_bytes INTEGER)');
    db.prepare('INSERT INTO backup_inventory VALUES (?,?,?,?,?)').run(backupId,905,manifestPath,sha256(manifest),1);
    db.prepare('INSERT INTO backup_payload_protection VALUES (?,?,?,?)').run(backupId,payloadPath,sha256(payload),payload.length);
  }
  db.close();
  return { dir, dbPath };
}

test('post-migration smoke passes final exact-only schema integrity retirement reports and final backup evidence', () => {
  const fixture = smokeFixture({ backup: true });
  try {
    const report = evaluatePostMigrationSmoke({ dbPath: fixture.dbPath });
    assert.equal(report.overallStatus, 'PASS', report.items.map((entry) => `${entry.id}:${entry.status}:${entry.detail}`).join(String.fromCharCode(10)));
    for (const id of ['sqlite-integrity','final-schema','retirement-marker','exact-only-shape','migration-reports','final-backup']) {
      assert.equal(report.items.find((entry) => entry.id === id)?.status, 'PASS', id);
    }
  } finally { cleanupRoot(fixture.dir); }
});

test('post-migration smoke fails exact-only shape when mutable legacy money columns survive', () => {
  const fixture = smokeFixture({ legacyPrice: true, backup: true });
  try {
    const report = evaluatePostMigrationSmoke({ dbPath: fixture.dbPath });
    assert.equal(report.overallStatus, 'FAIL');
    const shape = report.items.find((entry) => entry.id === 'exact-only-shape');
    assert.equal(shape?.status, 'FAIL');
    assert.match(shape?.detail ?? '', /items\.price|legacy/i);
  } finally { cleanupRoot(fixture.dir); }
});
