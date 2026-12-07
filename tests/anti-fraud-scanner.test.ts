import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU1', 'item satu', 12000);
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (1, 1, 'kasir', 100000, 'dev-1', 'open-1');
  `);
  return db;
}
const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });

function closeSession(db: DatabaseSync, difference = -50000): void {
  db.prepare('UPDATE cash_sessions SET closed_at = ?, expected_cash = ?, counted_cash = ?, difference = ?, close_note = ?, closed_by = ?, close_idempotency_key = ? WHERE id = 1')
    .run('2026-01-01T10:00:00.000Z', 100000, 100000 + difference, difference, null, 'kasir', 'close-1');
}

test('scanner detects AF-01 critical cash variance, persists exact finding and source evidence', () => {
  const db = openDb();
  closeSession(db, -50000);
  const result = runFraudScan(db, { triggerType: 'manual', policy });
  assert.equal(result.coverage, 'complete');
  assert.equal(result.insertedFindings, 1);
  const finding = db.prepare('SELECT * FROM fraud_findings WHERE rule_id = ?').get('af01.cash_variance') as Record<string, unknown>;
  assert.equal(String(finding.severity), 'critical');
  assert.equal(Number(finding.observed_money_minor), 5000000);
  assert.equal(Number(finding.threshold_money_minor), 5000000);
  assert.equal(String(finding.observed_value), '-5000000');
  const source = db.prepare('SELECT * FROM fraud_finding_sources').get() as Record<string, unknown>;
  assert.equal(String(source.source_type), 'cash_session');
  assert.equal(String(source.source_id), '1');
});

test('scanner rerun is a successful duplicate not a second alert and checkpoint advances monotonically', () => {
  const db = openDb();
  closeSession(db, -50000);
  const first = runFraudScan(db, { triggerType: 'manual', policy });
  const second = runFraudScan(db, { triggerType: 'manual', policy });
  assert.equal(first.insertedFindings, 1);
  assert.equal(second.insertedFindings, 0);
  assert.equal(second.duplicateFindings, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings').get() as { count: number }).count, 1);
  assert.ok(second.checkpoint.movementHighwaterId >= first.checkpoint.movementHighwaterId);
  assert.ok(second.checkpoint.cashSessionHighwaterId >= first.checkpoint.cashSessionHighwaterId);
});

test('finding persistence failure leaves no partial findings and does not advance checkpoint', () => {
  const db = openDb();
  closeSession(db, -50000);
  db.exec(`CREATE TRIGGER fail_fraud_finding_insert BEFORE INSERT ON fraud_findings BEGIN SELECT RAISE(ABORT, 'injected store failure'); END`);
  assert.throws(() => runFraudScan(db, { triggerType: 'manual', policy }), /injected store failure|scan failed/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_checkpoints').get() as { count: number }).count, 0);
  const failedRun = db.prepare('SELECT status, coverage FROM fraud_scan_runs ORDER BY id DESC LIMIT 1').get() as Record<string, unknown>;
  assert.equal(String(failedRun.status), 'failed');
  assert.equal(String(failedRun.coverage), 'unavailable');
});

test('missing required sale evidence makes coverage partial rather than false clean', () => {
  const db = openDb();
  db.exec(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
      VALUES ('SALE-X', 'sale-key-x', 1, 1, 12000, 12000, 0, 'kasir', 'dev-1');
    INSERT INTO movements(id, type, item_id, qty, from_loc, ref_id, device_id, idempotency_key, actor_id, unit_price, discount_percent)
      VALUES (1, 'sale', 1, -1, 1, 'SALE-X', 'dev-1', 'movement-x', 'kasir', 12000, 0);
  `);
  const result = runFraudScan(db, { triggerType: 'manual', policy });
  assert.equal(result.coverage, 'partial');
  assert.match(result.coverageReason ?? '', /missing.*evidence/i);
});
