import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { readFraudDigest } from '../src/fraud/digest.ts';
import { runManualFraudScan, startFraudScanScheduler } from '../src/fraud/scheduler.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  seedIdentityRoles(db);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (1, 1, 'kasir', 100000, 'dev-1', 'open-1');
  `);
  return db;
}
const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });
const ownerActor: ActorContext = {
  userId: 'owner-user', username: 'owner', displayName: 'Owner', sessionId: 'owner-session', deviceId: 'dev-owner',
  deviceType: 'counter', locationId: 1, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password',
};

function closeVariance(db: DatabaseSync): void {
  db.prepare(`UPDATE cash_sessions SET closed_at = '2026-01-01T10:00:00.000Z', expected_cash = 100000, counted_cash = 50000,
    difference = -50000, closed_by = 'kasir', close_idempotency_key = 'close-1' WHERE id = 1`).run();
}

test('manual scan validates bounded historical range audits request and dedupes rerun', () => {
  const db = openDb();
  closeVariance(db);
  assert.throws(() => runManualFraudScan(db, ownerActor, { policy, from: '2026-01-01', to: '2026-02-15' }), /31 days|range/i);
  const first = runManualFraudScan(db, ownerActor, { policy });
  const second = runManualFraudScan(db, ownerActor, { policy });
  assert.equal(first.insertedFindings, 1);
  assert.equal(second.insertedFindings, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'fraud.scan.requested'").get() as { count: number }).count, 2);
});

test('scheduler startup scan is catch-up safe stoppable and does not duplicate findings', () => {
  const db = openDb();
  closeVariance(db);
  const scheduler = startFraudScanScheduler({ db, policy, intervalMs: 60000 });
  scheduler.stop();
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_scan_runs WHERE trigger_type = 'startup'").get() as { count: number }).count, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_findings').get() as { count: number }).count, 1);
});

test('digest reports exact prior UTC day counts coverage and never claims no fraud when incomplete', () => {
  const db = openDb();
  const empty = readFraudDigest(db, { date: '2026-01-02' });
  assert.equal(empty.completeness, 'incomplete');
  assert.equal(/no fraud/i.test(empty.summary), false);

  closeVariance(db);
  runManualFraudScan(db, ownerActor, { policy, now: '2026-01-02T00:00:30.000Z' });
  const digest = readFraudDigest(db, { date: '2026-01-01' });
  assert.equal(digest.completeness, 'complete');
  assert.equal(digest.totals.critical, 1);
  assert.equal(digest.byRule['af01.cash_variance'], 1);
  assert.equal(digest.nonCashClaims.state, 'unverified_external_claim');
  const row = digest.findings[0];
  assert.equal(row.firstObservedAt, '2026-01-01T10:00:00.000Z');
  assert.equal(row.detectedAt, '2026-01-02T00:00:30.000Z');
});
