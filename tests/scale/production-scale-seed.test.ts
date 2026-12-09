import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { ensureScaleLocations, seedProductionScale, computeScaleDatasetHash, PRODUCTION_SCALE_PROFILE, type ScaleSeedProfile } from '../../scripts/scale/seed-production-scale.ts';

function openSeeded(profile: ScaleSeedProfile): { db: DatabaseSync; result: ReturnType<typeof seedProductionScale> } {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureScaleLocations(db);
  const owner = bootstrapOwner(db, {
    username: 'owner', displayName: 'Owner', password: 'scale test password', deviceName: 'Scale test device', locationId: 1,
  });
  const result = seedProductionScale(db, {
    actorUserId: owner.userId,
    actorSessionId: owner.session.sessionId,
    actorDeviceId: owner.deviceId,
    profile,
  });
  return { db, result };
}

const smallProfile: ScaleSeedProfile = {
  ...PRODUCTION_SCALE_PROFILE,
  items: 25,
  customers: 7,
  sales: 40,
  days: 5,
  creditSaleModulo: 5,
  opnameSessions: 1,
  opnameLinesPerSession: 4,
};

function count(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}

test('scale seed is deterministic and produces the requested operational shape', () => {
  const first = openSeeded(smallProfile);
  const second = openSeeded(smallProfile);
  try {
    assert.equal(first.result.profile.items, 25);
    assert.equal(first.result.counts.items, 25);
    assert.equal(first.result.counts.customers, 7);
    assert.equal(first.result.counts.saleDocuments, 40);
    assert.equal(count(first.db, 'sale_documents'), 40);
    assert.equal(count(first.db, 'receivable_documents'), 8);
    assert.ok(count(first.db, 'movements') > 40 + 25, 'purchases, sale lines, transfers, and opname adjustments are movement rows');
    assert.ok(count(first.db, 'stock_opname_sessions') >= 1);
    assert.equal(first.result.datasetHash, second.result.datasetHash);
  } finally {
    first.db.close();
    second.db.close();
  }
});

test('scale seed uses exact minor-unit money and scale-6 quantity semantics', () => {
  const { db } = openSeeded(smallProfile);
  try {
    const badMoney = db.prepare(`
      SELECT COUNT(*) AS count FROM sale_documents
      WHERE total_tendered_minor IS NULL
         OR total_financed_minor IS NULL
         OR change_minor IS NULL
         OR total_tendered_minor < 0
         OR total_financed_minor < 0
         OR change_minor < 0
    `).get() as { count: number };
    assert.equal(badMoney.count, 0);
    const badQuantity = db.prepare(`
      SELECT COUNT(*) AS count FROM movements
      WHERE qty_scaled IS NULL
         OR ABS((qty * 1000000.0) - qty_scaled) > 0.0001
    `).get() as { count: number };
    assert.equal(badQuantity.count, 0);
    const journalImbalance = db.prepare(`
      SELECT COUNT(*) AS count FROM (
        SELECT journal_id, SUM(debit_minor) AS debit, SUM(credit_minor) AS credit
        FROM accounting_journal_lines GROUP BY journal_id HAVING debit <> credit
      )
    `).get() as { count: number };
    assert.equal(journalImbalance.count, 0);
  } finally {
    db.close();
  }
});

test('scale dataset hash is a canonical ordered row digest sensitive to semantic content', () => {
  const { db, result } = openSeeded(smallProfile);
  try {
    const before = computeScaleDatasetHash(db);
    assert.equal(before, result.datasetHash);
    db.prepare("UPDATE customers SET display_name = display_name || ' berubah' WHERE id = 'cust_scale_0001'").run();
    const after = computeScaleDatasetHash(db);
    assert.notEqual(after, before);
  } finally {
    db.close();
  }
});
