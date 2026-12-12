import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function objectExists(db: DatabaseSync, type: 'index', name: string): boolean {
  return db.prepare('SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?').get(type, name) !== undefined;
}

function planDetails(db: DatabaseSync, sql: string, params: readonly number[] = []): string[] {
  return (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as Array<{ detail: string }>).map((row) => row.detail);
}

test('schema v22 creates catalog hygiene indexes', () => {
  const db = openDb();
  assert.equal(SCHEMA_VERSION, 23);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 23);
  assert.equal(objectExists(db, 'index', 'items_name_idx'), true);
  assert.equal(objectExists(db, 'index', 'movements_item_id_idx'), true);
  db.close();
});

test('catalog item ordering query plan uses the item name index without a temporary sort', () => {
  const db = openDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU-2', 'zulu item', 100), (2, 'SKU-1', 'alpha item', 100)");
  const plan = planDetails(db, 'SELECT id, sku, name, price, unit FROM items ORDER BY name');
  assert.ok(plan.some((detail) => detail.includes('SCAN items USING INDEX items_name_idx')), plan.join(' | '));
  assert.equal(plan.some((detail) => detail.includes('USE TEMP B-TREE FOR ORDER BY')), false, plan.join(' | '));
  db.close();
});

test('kartu stok movement query plan uses item/id ordering hardening without a temporary sort', () => {
  const db = openDb();
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM'), (2, 'Gudang', 'GDG');
    INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU-1', 'alpha item', 100);
    INSERT INTO movements(id, type, item_id, qty, from_loc, to_loc, device_id, idempotency_key, actor_id)
    VALUES (1, 'purchase', 1, 5, NULL, 1, 'dev', 'buy-1', 'owner'), (2, 'sale', 1, -2, 1, NULL, 'dev', 'sale-1', 'kasir');
  `);
  const plan = planDetails(db, `
    SELECT m.id, m.type, m.qty, lf.name AS from_location_name, lt.name AS to_location_name,
      m.ref_id, m.created_at, m.actor_id, m.unit_cost, m.unit_price, m.discount_percent, m.reversal_of, m.note,
      m.qty_scaled, m.unit_cost_minor AS movement_unit_cost_minor,
      f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor,
      f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units
    FROM movements m
    LEFT JOIN locations lf ON lf.id = m.from_loc
    LEFT JOIN locations lt ON lt.id = m.to_loc
    LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id
    WHERE m.item_id = ? AND ((m.qty < 0 AND m.from_loc = ?) OR (m.qty > 0 AND m.to_loc = ?))
    ORDER BY m.id DESC
  `, [1, 1, 1]);
  assert.ok(plan.some((detail) => detail.includes('SEARCH m USING INDEX movements_item_id_idx (item_id=?)')), plan.join(' | '));
  assert.equal(plan.some((detail) => detail.includes('USE TEMP B-TREE FOR ORDER BY')), false, plan.join(' | '));
  db.close();
});

test('upgrade from v19 preserves catalog and movement rows while adding v22 indexes', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, 19);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM');
    INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU-1', 'alpha item', 100);
    INSERT INTO movements(id, type, item_id, qty, to_loc, device_id, idempotency_key, actor_id)
    VALUES (1, 'purchase', 1, 5, 1, 'dev', 'buy-upgrade', 'owner');
  `);
  applyMigrations(db);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 23);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM items').get() as { count: number }).count, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 1);
  assert.equal(objectExists(db, 'index', 'items_name_idx'), true);
  assert.equal(objectExists(db, 'index', 'movements_item_id_idx'), true);
  db.close();
});
