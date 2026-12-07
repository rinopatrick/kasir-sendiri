import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { MIGRATION_0016 } from '../src/db/stock-opname-migration.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function tableExists(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
}

function objectExists(db: DatabaseSync, type: 'index' | 'trigger' | 'view', name: string): boolean {
  return db.prepare('SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?').get(type, name) !== undefined;
}

function columnTypes(db: DatabaseSync, table: string): Map<string, string> {
  return new Map((db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string; type: string }>).map((row) => [row.name, row.type]));
}

function seedItem(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM');
    INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'SKU-1', 'Item One', 1000, 'pcs');
  `);
}

function insertSession(db: DatabaseSync, id: string, status: string, documentNo = `OPN-TEST-${id}`): void {
  db.prepare(`
    INSERT INTO stock_opname_sessions(
      id, document_no, location_id, status, count_mode, version, initial_movement_highwater_id,
      created_by_user_id, created_by_device_id, created_at, updated_at
    ) VALUES (?, ?, 1, ?, 'blind', 1, 0, 'user-1', 'device-1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
  `).run(id, documentNo, status);
}

test('schema v16 creates exact stock-opname foundation without new REAL or future placeholders', () => {
  const db = openDb();
  assert.equal(SCHEMA_VERSION, 16);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 16);

  for (const table of [
    'stock_opname_sessions',
    'stock_opname_lines',
    'stock_opname_count_observations',
    'stock_opname_interim_movements',
    'inventory_adjustments',
    'inventory_adjustment_reversals',
    'inventory_document_sequences',
  ]) assert.equal(tableExists(db, table), true, `${table} missing`);

  const movementColumns = columnTypes(db, 'movements');
  assert.equal(movementColumns.get('qty_scaled'), 'INTEGER');
  assert.equal(movementColumns.get('unit_cost_minor'), 'INTEGER');
  assert.equal(objectExists(db, 'view', 'movement_stock_exact'), true);

  assert.equal(/\bREAL\b/i.test(MIGRATION_0016), false, 'opname migration must not create REAL numeric facts');
  for (const forbidden of ['batch', 'expiry', 'attachment', 'photo', 'image', 'import_batch', 'blob_hash']) {
    assert.equal(MIGRATION_0016.toLowerCase().includes(forbidden), false, `placeholder ${forbidden} must not exist`);
  }

  for (const index of [
    'stock_opname_one_active_per_location',
    'stock_opname_sessions_status_idx',
    'stock_opname_lines_item_idx',
    'stock_opname_count_obs_line_idx',
    'inventory_adjustments_item_loc_idx',
    'inventory_adjustment_reversals_one_per_adjustment_idx',
  ]) assert.equal(objectExists(db, 'index', index), true, `${index} missing`);

  for (const trigger of [
    'stock_opname_sessions_immutable_fields_no_update',
    'stock_opname_sessions_no_delete',
    'stock_opname_lines_immutable_fields_no_update',
    'stock_opname_lines_no_delete',
    'stock_opname_count_observations_no_update',
    'stock_opname_count_observations_no_delete',
    'stock_opname_interim_movements_no_update',
    'stock_opname_interim_movements_no_delete',
    'inventory_adjustments_no_update',
    'inventory_adjustments_no_delete',
    'inventory_adjustment_reversals_no_update',
    'inventory_adjustment_reversals_no_delete',
  ]) assert.equal(objectExists(db, 'trigger', trigger), true, `${trigger} missing`);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  db.close();
});

test('one active opname session per location is enforced while terminal rows coexist', () => {
  const db = openDb();
  seedItem(db);
  insertSession(db, 'ops-active', 'draft');
  assert.throws(() => insertSession(db, 'ops-second', 'counting'), /UNIQUE|constraint/i);
  insertSession(db, 'ops-posted', 'posted');
  insertSession(db, 'ops-cancelled', 'cancelled');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM stock_opname_sessions').get() as { count: number }).count, 3);
  db.close();
});

test('opname evidence immutability triggers reject destructive edits', () => {
  const db = openDb();
  seedItem(db);
  insertSession(db, 'ops-1', 'draft');
  db.prepare(`
    INSERT INTO stock_opname_lines(id, session_id, item_id, line_no, state, version, unit_snapshot, created_at, updated_at)
    VALUES ('opl-1', 'ops-1', 1, 1, 'pending', 1, 'pcs', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
  `).run();
  db.prepare(`
    INSERT INTO stock_opname_count_observations(
      id, line_id, attempt_no, counted_qty_scaled, book_qty_scaled, movement_highwater_id,
      valuation_state, actor_user_id, actor_device_id, actor_session_id, counted_at,
      idempotency_key, payload_hash, created_at
    ) VALUES (
      'opc-1', 'opl-1', 1, 1000000, 0, 0, 'unavailable', 'user-1', 'device-1', 'session-1',
      '2026-01-01T00:00:00.000Z', 'count-key-1', 'a', '2026-01-01T00:00:00.000Z'
    )
  `).run();

  assert.throws(() => db.prepare("UPDATE stock_opname_sessions SET location_id = 2 WHERE id = 'ops-1'").run(), /immutable/i);
  assert.throws(() => db.prepare("DELETE FROM stock_opname_sessions WHERE id = 'ops-1'").run(), /immutable/i);
  assert.throws(() => db.prepare("UPDATE stock_opname_lines SET item_id = 2 WHERE id = 'opl-1'").run(), /immutable/i);
  assert.throws(() => db.prepare("UPDATE stock_opname_count_observations SET counted_qty_scaled = 2 WHERE id = 'opc-1'").run(), /immutable/i);
  assert.throws(() => db.prepare("DELETE FROM stock_opname_count_observations WHERE id = 'opc-1'").run(), /immutable/i);
  db.close();
});

test('upgrade from v15 preserves rows and leaves legacy movement exact columns empty fail-closed', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, 15);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM');
    INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'SKU-1', 'Item One', 1000, 'pcs');
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, device_id, idempotency_key, actor_id)
    VALUES ('purchase', 1, 2, NULL, 1, 'device-1', 'legacy-movement-1', 'user-1');
  `);
  applyMigrations(db);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 16);
  const row = db.prepare('SELECT qty, qty_scaled, unit_cost, unit_cost_minor FROM movements WHERE idempotency_key = ?').get('legacy-movement-1') as Record<string, unknown>;
  assert.equal(row.qty, 2);
  assert.equal(row.qty_scaled, null);
  assert.equal(row.unit_cost_minor, null);
  db.close();
});
