import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  cutoffBoundaryForWindow,
  referenceNowCeiling,
  verifyMovingAverageInvariant,
} from '../ops/archive-cutoff-rehearsal-2026-12/archive-cutoff-rehearsal.ts';

test('cutoff boundary uses exact calendar days for the 14-day window', () => {
  const referenceNow = '2026-03-31T00:00:00.000Z';
  assert.equal(cutoffBoundaryForWindow(referenceNow, '14d'), '2026-03-17T00:00:00.000Z');
});

test('cutoff boundary uses calendar months with end-of-month clamping', () => {
  const referenceNow = '2026-03-31T00:00:00.000Z';
  assert.equal(cutoffBoundaryForWindow(referenceNow, '1m'), '2026-02-28T00:00:00.000Z');
  assert.equal(cutoffBoundaryForWindow(referenceNow, '3m'), '2025-12-31T00:00:00.000Z');
});

test('referenceNowCeiling returns the next UTC midnight after the latest business timestamp', () => {
  assert.equal(referenceNowCeiling('2026-03-30T19:58:00.000Z'), '2026-03-31T00:00:00.000Z');
  assert.equal(referenceNowCeiling('2026-03-31T00:00:00.000Z'), '2026-04-01T00:00:00.000Z');
});

function openMovementDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE movements(
      id INTEGER PRIMARY KEY,
      item_id INTEGER NOT NULL,
      qty_scaled INTEGER NOT NULL,
      unit_cost_minor INTEGER,
      from_loc INTEGER,
      to_loc INTEGER,
      created_at TEXT NOT NULL
    )
  `);
  const insert = db.prepare('INSERT INTO movements(id, item_id, qty_scaled, unit_cost_minor, from_loc, to_loc, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insert.run(1, 1, 10_000_000, 8_000, null, 1, '2026-03-01T08:00:00.000Z');
  insert.run(2, 1, -4_000_000, 8_000, 1, null, '2026-03-10T08:00:00.000Z');
  insert.run(3, 1, 6_000_000, 10_000, null, 1, '2026-03-20T08:00:00.000Z');
  insert.run(4, 1, -3_000_000, 10_000, 1, null, '2026-03-25T08:00:00.000Z');
  insert.run(5, 2, 5_000_000, 5_000, null, 2, '2026-03-02T08:00:00.000Z');
  return db;
}

function prepareCopiedAndBaseline(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE copied_movements AS
      SELECT * FROM movements WHERE created_at >= '2026-03-17T00:00:00.000Z' AND created_at < '2026-03-31T00:00:00.000Z';
    CREATE TABLE opening_inventory_quantity_baseline(
      item_id INTEGER NOT NULL,
      location_id INTEGER NOT NULL,
      qty_scaled TEXT NOT NULL
    );
    CREATE TABLE opening_item_cost_baseline(
      item_id INTEGER PRIMARY KEY,
      costed_qty_units TEXT NOT NULL,
      cost_sum_minor_qty_units TEXT NOT NULL
    );
    INSERT INTO opening_inventory_quantity_baseline(item_id, location_id, qty_scaled)
      SELECT item_id, CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END, CAST(SUM(qty_scaled) AS TEXT)
      FROM movements
      WHERE created_at < '2026-03-17T00:00:00.000Z'
      GROUP BY item_id, CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END;
    INSERT INTO opening_item_cost_baseline(item_id, costed_qty_units, cost_sum_minor_qty_units)
      SELECT item_id, CAST(SUM(qty_scaled) AS TEXT), CAST(SUM(qty_scaled * unit_cost_minor) AS TEXT)
      FROM movements
      WHERE created_at < '2026-03-17T00:00:00.000Z' AND unit_cost_minor IS NOT NULL
      GROUP BY item_id;
  `);
}

test('opening baseline plus hot movements reproduces full-history exact moving-average evidence', () => {
  const db = openMovementDb();
  prepareCopiedAndBaseline(db);
  const result = verifyMovingAverageInvariant(db, {
    cutoffBoundary: '2026-03-17T00:00:00.000Z',
    referenceNow: '2026-03-31T00:00:00.000Z',
    itemIds: [1, 2],
  });
  assert.equal(result.checkedItems, 2);
  assert.equal(result.mismatches.length, 0);
  const item1 = result.items.find((row) => row.itemId === 1);
  assert.ok(item1);
  assert.equal(item1.costBaseline.costedQtyUnits, '6000000');
  assert.equal(item1.costBaseline.costSumMinorQtyUnits, '48000000000');
  assert.equal(item1.costFull.costedQtyUnits, '9000000');
  assert.equal(item1.costFull.costSumMinorQtyUnits, '78000000000');
  db.close();
});

test('moving-average invariant reports quantity and cost mismatches instead of hiding them', () => {
  const db = openMovementDb();
  prepareCopiedAndBaseline(db);
  db.prepare('DELETE FROM copied_movements WHERE id = 3').run();
  const result = verifyMovingAverageInvariant(db, {
    cutoffBoundary: '2026-03-17T00:00:00.000Z',
    referenceNow: '2026-03-31T00:00:00.000Z',
    itemIds: [1],
  });
  assert.equal(result.mismatches.length > 0, true);
  db.close();
});
