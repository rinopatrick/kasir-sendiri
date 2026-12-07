import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';
import { readFraudHealth } from '../src/fraud/health.ts';
import { writeAuditEvent } from '../src/identity/audit.ts';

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


test('scan persistence writes bounded fraud finding audit without human actor and failure writes scan failure audit', () => {
  const db = openDb();
  closeSession(db, -50000);
  runFraudScan(db, { triggerType: 'manual', policy });
  const created = db.prepare("SELECT * FROM audit_events WHERE action = 'fraud.finding.created'").get() as Record<string, unknown> | undefined;
  assert.ok(created);
  assert.equal(created.actor_user_id, null);

  const failingDb = openDb();
  closeSession(failingDb, -50000);
  failingDb.exec(`CREATE TRIGGER fail_fraud_finding_insert BEFORE INSERT ON fraud_findings BEGIN SELECT RAISE(ABORT, 'injected store failure'); END`);
  assert.throws(() => runFraudScan(failingDb, { triggerType: 'manual', policy }), /scan failed/i);
  const failed = failingDb.prepare("SELECT * FROM audit_events WHERE action = 'fraud.scan.failed'").get() as Record<string, unknown> | undefined;
  assert.ok(failed);
  assert.equal(failed.actor_user_id, null);
});

test('fraud health reports never-run failed complete and stale states without false-clean claims', () => {
  const db = openDb();
  const never = readFraudHealth(db, { serviceRunning: true, now: '2026-01-01T00:00:00.000Z' });
  assert.equal(never.state, 'never_run');
  assert.equal(never.healthy, false);

  closeSession(db, -50000);
  const completed = runFraudScan(db, { triggerType: 'manual', policy, now: '2026-01-01T00:01:00.000Z' });
  const fresh = readFraudHealth(db, { serviceRunning: true, now: '2026-01-01T00:02:00.000Z' });
  assert.equal(fresh.state, 'healthy');
  assert.equal(fresh.lastSuccessfulScanRunId, completed.scanRunId);
  const stale = readFraudHealth(db, { serviceRunning: true, now: '2026-01-01T00:05:01.000Z' });
  assert.equal(stale.state, 'stale');
  assert.equal(stale.healthy, false);

  const failingDb = openDb();
  closeSession(failingDb, -50000);
  failingDb.exec(`CREATE TRIGGER fail_fraud_finding_insert BEFORE INSERT ON fraud_findings BEGIN SELECT RAISE(ABORT, 'injected store failure'); END`);
  assert.throws(() => runFraudScan(failingDb, { triggerType: 'manual', policy, now: '2026-01-01T00:01:00.000Z' }), /scan failed/i);
  const failed = readFraudHealth(failingDb, { serviceRunning: true, now: '2026-01-01T00:02:00.000Z' });
  assert.equal(failed.state, 'failed');
  assert.equal(failed.healthy, false);
  assert.match(failed.errorSummary ?? '', /scan failed|injected/i);
});


test('scan completion update failure rolls back findings checkpoint and run completion atomically', () => {
  const db = openDb();
  closeSession(db, -50000);
  db.exec(`CREATE TRIGGER fail_scan_complete BEFORE UPDATE ON fraud_scan_runs WHEN NEW.status = 'complete' BEGIN SELECT RAISE(ABORT, 'injected completion failure'); END`);
  assert.throws(() => runFraudScan(db, { triggerType: 'manual', policy }), /completion failure|scan failed/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_checkpoints').get() as { count: number }).count, 0);
  const run = db.prepare('SELECT status, coverage FROM fraud_scan_runs ORDER BY id DESC LIMIT 1').get() as Record<string, unknown>;
  assert.equal(String(run.status), 'failed');
  assert.equal(String(run.coverage), 'unavailable');
});


test('AF-04 exact successful sensitive changes are critical while denied and ordinary reads are excluded', () => {
  const db = openDb();
  writeAuditEvent(db, {
    actor: { userId: 'admin', deviceId: 'dev-admin', locationId: 1, isRemote: false },
    action: 'auth.permission.change', objectType: 'auth_user', objectId: 'cashier', outcome: 'success', after: { key: 'sale.create' },
  });
  writeAuditEvent(db, {
    actor: { userId: 'admin', deviceId: 'dev-admin', locationId: 1, isRemote: false },
    action: 'auth.user.disable', objectType: 'auth_user', objectId: 'cashier', outcome: 'denied',
  });
  db.prepare(`INSERT INTO audit_events(occurred_at, actor_user_id, actor_device_id, location_id, is_remote, action, object_type, outcome)
    VALUES ('2026-01-01T00:00:00.000Z', 'owner', 'dev-owner', 1, 0, 'audit.read', 'audit_event', 'success')`).run();
  const result = runFraudScan(db, { triggerType: 'manual', policy });
  assert.equal(result.insertedFindings, 1);
  const finding = db.prepare("SELECT * FROM fraud_findings WHERE rule_id = 'af04.sensitive_change'").get() as Record<string, unknown>;
  assert.equal(String(finding.severity), 'critical');
  assert.equal(String(finding.scope_actor_user_id), 'admin');
});

test('AF-04 login failure burst uses exact fifteen minute default policy boundary', () => {
  const db = openDb();
  for (let index = 0; index < 5; index += 1) {
    db.prepare(`INSERT INTO audit_events(occurred_at, actor_user_id, actor_device_id, location_id, is_remote, action, outcome, reason)
      VALUES (?, 'kasir', 'dev-1', 1, 0, 'auth.login.failure', 'denied', 'bad credential')`)
      .run(`2026-01-01T00:${String(index * 3).padStart(2, '0')}:00.000Z`);
  }
  const result = runFraudScan(db, { triggerType: 'manual', policy });
  assert.equal(result.insertedFindings, 1);
  const finding = db.prepare("SELECT * FROM fraud_findings WHERE rule_id = 'af04.login_failure_burst'").get() as Record<string, unknown>;
  assert.equal(String(finding.observed_value), '5');
});


test('AF-03 adjustment count groups by same item and does not combine different items', () => {
  const db = openDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (2, 'SKU2', 'item dua', 1000), (3, 'SKU3', 'item tiga', 1000)");
  for (const [id, itemId] of [[1, 1], [2, 2], [3, 3]]) {
    db.prepare(`INSERT INTO movements(id, type, item_id, qty, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, note)
      VALUES (?, 'adjust', ?, 1, 1, ?, '2026-01-01T10:00:00.000Z', 'dev-1', ?, 'kasir', 1, 'test')`)
      .run(id, itemId, `ADJ-${id}`, `adjust-${id}`);
  }
  const result = runFraudScan(db, { triggerType: 'manual', policy });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af03.adjustment_frequency_or_value'").get() as { count: number }).count, 0);
  assert.equal(result.insertedFindings, 0);
});

test('AF-03 legacy unrepresentable adjustment cost leaves value unavailable instead of failing scan', () => {
  const db = openDb();
  db.prepare(`INSERT INTO movements(id, type, item_id, qty, from_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, note)
    VALUES (1, 'adjust', 1, -3, 1, 'ADJ-COST', '2026-01-01T10:00:00.000Z', 'dev-1', 'adjust-cost', 'kasir', 333.333, 'test')`).run();
  const result = runFraudScan(db, { triggerType: 'manual', policy });
  assert.notEqual(result.coverage, 'unavailable');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_scan_runs WHERE status = 'complete'").get() as { count: number }).count, 1);
});

test('AF-03 reversal of sale movement after joined cash session closes is warning evidence', () => {
  const db = openDb();
  closeSession(db, 0);
  db.exec(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id, created_at)
      VALUES ('SALE-CLOSED', 'sale-closed-key', 1, 1, 12000, 12000, 0, 'kasir', 'dev-1', '2026-01-01T09:00:00.000Z');
    INSERT INTO movements(id, type, item_id, qty, from_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_price, discount_percent)
      VALUES (10, 'sale', 1, -1, 1, 'SALE-CLOSED', '2026-01-01T09:00:00.000Z', 'dev-1', 'sale-closed-move', 'kasir', 12000, 0);
    INSERT INTO movements(id, type, item_id, qty, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, reversal_of, note)
      VALUES (11, 'reversal', 1, 1, 1, 'SALE-CLOSED', '2026-01-01T11:00:00.000Z', 'dev-1', 'reverse-closed-move', 'kasir', 10, 'after close');
  `);
  runFraudScan(db, { triggerType: 'manual', policy });
  const finding = db.prepare("SELECT * FROM fraud_findings WHERE rule_id = 'af03.after_close_reversal'").get() as Record<string, unknown> | undefined;
  assert.ok(finding);
  assert.equal(String(finding.severity), 'warning');
});
