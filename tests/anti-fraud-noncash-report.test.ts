import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { readNonCashClaimReport } from '../src/fraud/noncash-report.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG');
    INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU1', 'item', 12000);
    INSERT INTO banks(id, name, kind, active) VALUES (1, 'Bank Lama', 'bank', 1);
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (1, 1, 'kasir', 0, 'dev-1', 'open-1'), (2, 2, 'kasir', 0, 'dev-2', 'open-2');
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
      VALUES ('SALE-1', 'sale-1', 1, 1, 12000, 12000, 0, 'kasir', 'dev-1'), ('SALE-2', 'sale-2', 2, 2, 5000, 5000, 0, 'kasir', 'dev-2');
    INSERT INTO payment_allocations(id, sale_ref, channel_code, bank_id, amount, idempotency_key)
      VALUES (1, 'SALE-1', 'qris', 1, 12000, 'pay-1'), (2, 'SALE-2', 'qris', 1, 5000, 'pay-2'), (3, 'SALE-1', 'cash', NULL, 1000, 'pay-3');
    INSERT INTO fraud_sale_payment_evidence(allocation_id, sale_ref, channel_code, bank_id, amount_minor, posted_requires_bank, posted_affects_cash_drawer, evidence_schema_version)
      VALUES (1, 'SALE-1', 'qris', 1, 1200000, 1, 0, 1), (2, 'SALE-2', 'qris', 1, 500000, 1, 0, 1), (3, 'SALE-1', 'cash', NULL, 100000, 0, 1, 1);
  `);
  return db;
}

test('non-cash claim report is read-only claim evidence with exact totals and immutable posted bank metadata', () => {
  const db = openDb();
  const actor = postingActorContext(db, testActor([], { id: 'owner', deviceId: 'dev-owner', sessionId: 'ses-owner' }), 1);
  const report = readNonCashClaimReport(db, { actorContext: actor, from: '2020-01-01', to: '2099-01-01' });
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows[0]?.claimState, 'unverified_external_claim');
  assert.equal(report.rows[0]?.amountMinor, '1200000');
  assert.equal(report.rows[0]?.bankLabel, 'Bank Lama');
  assert.equal(report.totals.amountMinor, '1700000');
  assert.equal(report.totals.rowCount, 2);
  assert.equal((report.rows[0] as unknown as Record<string, unknown>).reconciliationStatus, undefined);
});

test('location scope is filtered before totals and bank labels are hidden without payment.bank.read', () => {
  const db = openDb();
  const actor = postingActorContext(db, testActor([], { id: 'owner2', deviceId: 'dev-owner2', sessionId: 'ses-owner2' }), 1);
  db.prepare("DELETE FROM auth_user_roles WHERE user_id = ?").run('owner2');
  db.prepare(`INSERT INTO auth_roles(id, key, name) VALUES ('role-fraud-viewer', 'fraud-viewer', 'Fraud Viewer')`).run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-fraud-viewer', 'fraud.read', 'allow')").run();
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run('owner2', 'role-fraud-viewer', 'owner2');
  const report = readNonCashClaimReport(db, { actorContext: actor, from: '2020-01-01', to: '2099-01-01', locationId: 1 });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0]?.bankLabel, null);
  assert.equal(report.totals.amountMinor, '1200000');
});
