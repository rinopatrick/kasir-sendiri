import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, postSale, type Actor, type PostingPolicy } from '../src/posting.ts';
import { getItemMovements, getStockSummary } from '../src/read-models.ts';

const admin: Actor = { id: 'owner', role: 'admin', permissions: [] };
const cashier: Actor = { id: 'kasir-pagi', role: 'cashier', permissions: [] };
const policy: PostingPolicy = { allowNegativeStock: false };
function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang'), (3, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  postSale(db, { itemId: 1, locationId: 1, qty: 3, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-1' }, policy);
  return db;
}

test('stock summary groups quantities by item and location', () => {
  const rows = getStockSummary(openDb());
  assert.equal(rows[0].sku, 'SP-59');
  assert.equal(rows[0].quantities['1'], 7);
  assert.equal(rows[0].quantities['0'] ?? 0, 0);
  assert.equal(rows[0].total, 7);
});

test('movement drill-down returns signed human-readable rows newest first', () => {
  const rows = getItemMovements(openDb(), 1, 1);
  assert.equal(rows[0].type, 'sale');
  assert.equal(rows[0].qty, -3);
  assert.equal(rows[0].fromLocationName, 'utama');
  assert.equal(rows[0].actorId, 'kasir-pagi');
  assert.equal(rows[1].type, 'purchase');
  assert.equal(rows[1].qty, 10);
});
