import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { IN_TRANSIT_LOCATION_ID, createTransferDraft, listTransfers, receiveTransfer, sendTransfer } from '../src/transfers.ts';

const admin: Actor = { id: 'owner', role: 'admin', permissions: [] };
const policy: PostingPolicy = { allowNegativeStock: false };
function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang'), (3, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  return db;
}
function stock(db: DatabaseSync, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = ?').get(locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}
function action(key: string) { return { actor: admin, deviceId: 'dev', idempotencyKey: key }; }
function purchased() {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 5, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  return db;
}

test('draft transfer does not move stock', () => {
  const db = purchased();
  const id = createTransferDraft(db, { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: admin, note: 'restock cabang' });
  assert.equal(stock(db, 1), 5); assert.equal(stock(db, 2), 0); assert.equal(stock(db, IN_TRANSIT_LOCATION_ID), 0);
  assert.equal(listTransfers(db)[0].status, 'draft'); assert.ok(id > 0);
});

test('send moves source stock into global in-transit, receive moves it to destination', () => {
  const db = purchased();
  const id = createTransferDraft(db, { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: admin });
  sendTransfer(db, id, action(`send-${id}`), policy);
  assert.equal(stock(db, 1), 3); assert.equal(stock(db, IN_TRANSIT_LOCATION_ID), 2); assert.equal(stock(db, 2), 0);
  assert.equal(listTransfers(db)[0].status, 'dikirim');
  receiveTransfer(db, id, action(`receive-${id}`), policy);
  assert.equal(stock(db, IN_TRANSIT_LOCATION_ID), 0); assert.equal(stock(db, 2), 2);
  assert.equal(listTransfers(db)[0].status, 'diterima');
});

test('invalid transitions and insufficient stock are rejected', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const id = createTransferDraft(db, { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: admin });
  assert.throws(() => receiveTransfer(db, id, action('rx'), policy), /must be dikirim/);
  assert.throws(() => sendTransfer(db, id, action('sx'), policy), /insufficient stock/);
});
