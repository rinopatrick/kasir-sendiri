import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, postSale, type Actor, type PostingPolicy } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { getItemMovements, getStockSummary, getStockCard } from '../src/read-models.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const cashier: Actor = testActor(['sale.create'], { id: 'kasir-pagi' });
const policy: PostingPolicy = { allowNegativeStock: false };
function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang'), (3, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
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

test('stock card separates masuk keluar and reconciles running balance', () => {
  const now = new Date(); const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const card = getStockCard(openDb(), 1, 1, `${month}-01`, `${month}-31`);
  assert.equal(card.saldoAwal, 0); assert.equal(card.totalMasuk, 10); assert.equal(card.totalKeluar, 3); assert.equal(card.saldoAkhir, 7);
  assert.equal(card.rows[0].masuk, 10); assert.equal(card.rows[0].keluar, 0); assert.equal(card.rows[0].saldo, 10);
  assert.equal(card.rows[1].masuk, 0); assert.equal(card.rows[1].keluar, 3); assert.equal(card.rows[1].saldo, 7);
  assert.equal(card.saldoAwal + card.totalMasuk - card.totalKeluar, card.saldoAkhir);
});

test('stock card saldo awal includes movements before selected period', () => {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang'), (3, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  db.prepare(`
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, qty_scaled, unit_cost_minor)
    VALUES
      ('purchase', 1, 5, NULL, 1, 'old-buy', '2025-01-05T00:00:00.000Z', 'dev', 'old-buy-key', 'owner', 8000, 5000000, 800000),
      ('sale', 1, -2, 1, NULL, 'old-sale', '2025-01-06T00:00:00.000Z', 'dev', 'old-sale-key', 'kasir-pagi', 8000, -2000000, 800000)
  `).run();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  postSale(db, { itemId: 1, locationId: 1, qty: 3, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-1' }, policy);
  const now = new Date(); const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const card = getStockCard(db, 1, 1, `${month}-01`, `${month}-31`);
  assert.equal(card.saldoAwal, 3);
  assert.equal(card.totalMasuk, 10);
  assert.equal(card.totalKeluar, 3);
  assert.equal(card.saldoAkhir, 10);
  assert.equal(card.rows[0].saldo, 13);
  assert.equal(card.rows[1].saldo, 10);
});
