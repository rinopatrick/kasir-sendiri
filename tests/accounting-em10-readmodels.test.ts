import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { inventoryValuationReconciliation } from '../src/accounting/read-models.ts';
import { decideDrawerVariance, listDrawerVarianceExceptions, readDrawerVarianceSnapshot } from '../src/accounting/drawer-reconciliation.ts';
import type { ActorContext } from '../src/identity/types.ts';

function retiredDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'em10-accounting-install', 'accounting-em10', 8200);
  const activation = activateEm9(db, 'em10-accounting-install', 'accounting-em10', 8203, chain.em8ReportHash);
  retireEm10(db, 'em10-accounting-install', 'accounting-em10', 8204, activation.checksum);
  return db;
}

function ownerActor(): ActorContext {
  return {
    userId: 'em0-owner',
    username: 'em0-owner',
    displayName: 'EM0 Fixture Owner',
    sessionId: 'em0-rehearsal-session',
    deviceId: 'em0-device',
    deviceType: 'backoffice',
    locationId: null,
    roles: [],
    isRemote: false,
    authVersion: 1,
    credentialKind: 'password',
  };
}

test('EM10 inventory valuation reads scaled quantity and minor cost as exact integers', () => {
  const db = retiredDb();
  db.prepare("INSERT INTO items(id, sku, name, price_minor) VALUES (4, 'EM10-EXACT', 'exact valuation item', 1000)").run();
  db.prepare(`
    INSERT INTO movements(type, item_id, qty_scaled, to_loc, ref_id, device_id, idempotency_key, unit_cost_minor, actor_id)
    VALUES ('purchase', 4, 1500000, 1, 'em10-valuation-fixture', 'em0-device', 'em10-valuation-fractional', 10025, 'em0-owner')
  `).run();

  const report = inventoryValuationReconciliation(db, ownerActor(), { itemId: 4, locationId: 1 });
  const row = report.rows.find((entry) => entry.itemId === 4 && entry.locationId === 1);
  assert.equal(row?.quantity, '1.5');
  assert.equal(row?.companyAverageCostMinor, '10025');
  assert.equal(row?.movementValuationMinor, '15038');
  assert.equal(row?.movingAverageValuationMinor, '15038');
  db.close();
});

test('EM10 inventory valuation preserves integer evidence outside JavaScript safe-number range', () => {
  const db = retiredDb();
  db.prepare("INSERT INTO items(id, sku, name, price_minor) VALUES (4, 'EM10-BIGINT', 'large exact valuation item', 1000)").run();
  db.prepare(`
    INSERT INTO movements(type, item_id, qty_scaled, to_loc, ref_id, device_id, idempotency_key, unit_cost_minor, actor_id)
    VALUES ('purchase', 4, 9007199254740993, 1, 'em10-large-valuation-fixture', 'em0-device', 'em10-valuation-large', 1, 'em0-owner')
  `).run();

  const report = inventoryValuationReconciliation(db, ownerActor(), { itemId: 4, locationId: 1 });
  const row = report.rows.find((entry) => entry.itemId === 4 && entry.locationId === 1);
  assert.equal(row?.quantity, '9007199254.740993');
  assert.equal(row?.companyAverageCostMinor, '1');
  assert.equal(row?.movementValuationMinor, '9007199255');
  assert.equal(row?.movingAverageValuationMinor, '9007199255');
  db.close();
});

test('EM10 drawer variance exception list reads exact minor integer columns', () => {
  const db = retiredDb();
  const exceptions = listDrawerVarianceExceptions(db, ownerActor(), { locationId: 1 });
  assert.equal(exceptions.length, 1);
  assert.equal(exceptions[0].cashSessionId, 901);
  assert.equal(exceptions[0].expectedMinor, '31000000');
  assert.equal(exceptions[0].countedMinor, '30900000');
  assert.equal(exceptions[0].varianceMinor, '-100000');
  db.close();
});

test('EM10 drawer variance snapshot and decision use exact difference_minor evidence', () => {
  const db = retiredDb();
  assert.deepEqual(readDrawerVarianceSnapshot(db, 901), { locationId: 1, varianceMinor: -100000n });

  const result = decideDrawerVariance(db, ownerActor(), {
    cashSessionId: 901,
    decision: 'accept_short',
    reason: 'selisih kas EM10 diverifikasi pemilik',
    idempotencyKey: 'em10-drawer-decision-901',
  });
  assert.ok(result.decisionId);
  assert.ok(result.journalId);
  const decision = db.prepare('SELECT variance_minor AS varianceMinor, status FROM accounting_drawer_variance_decisions WHERE id = ?').get(result.decisionId) as Record<string, unknown>;
  assert.equal(Number(decision.varianceMinor), -100000);
  assert.equal(decision.status, 'active');
  db.close();
});
