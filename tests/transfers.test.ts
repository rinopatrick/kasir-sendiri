import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { listTransfers, postInstantTransfer } from '../src/transfers.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const transferrer: Actor = testActor(['inventory.transfer.create'], { id: 'owner' });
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
function purchased(qty = 5) {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  return db;
}

test('instant transfer moves stock atomically from source to destination', () => {
  const db = purchased();
  const result = postInstantTransfer(db, { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: transferrer,
    actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-1', note: 'restock cabang' }, policy);
  assert.equal(stock(db, 1), 3); assert.equal(stock(db, 2), 2); assert.equal(stock(db, 0), 0);
  assert.match(result.refId, /^\d+\/TR\/UTA\/\d{4}$/);
  const rows = db.prepare("SELECT type, qty, ref_id FROM movements WHERE type = 'transfer' ORDER BY qty").all() as Array<{ qty: number; ref_id: string }>;
  assert.deepEqual(rows.map((row) => row.qty), [-2, 2]);
  assert.equal(new Set(rows.map((row) => row.ref_id)).size, 1);
});

test('instant transfer history is derived from immutable movement rows without statuses', () => {
  const db = purchased();
  const result = postInstantTransfer(db, { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: transferrer,
    actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-1', note: 'restock cabang' }, policy);
  const transfers = listTransfers(db);
  assert.equal(transfers.length, 1);
  assert.equal(transfers[0].refId, result.refId);
  assert.equal(transfers[0].qty, 2);
  assert.equal(transfers[0].fromLoc, 1);
  assert.equal(transfers[0].toLoc, 2);
  assert.equal('status' in transfers[0], false);
});

test('insufficient instant transfer is rejected without partial movement', () => {
  const db = purchased(1);
  assert.throws(() => postInstantTransfer(db, { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: transferrer,
    actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-short' }, policy), /insufficient stock/);
  assert.equal(stock(db, 1), 1); assert.equal(stock(db, 2), 0); assert.equal(listTransfers(db).length, 0);
});

test('idempotent retry keeps original transfer ref and does not duplicate movements', () => {
  const db = purchased();
  const input = { itemId: 1, qty: 2, fromLoc: 1, toLoc: 2, actor: transferrer, actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-1' };
  const first = postInstantTransfer(db, input, policy);
  const second = postInstantTransfer(db, input, policy);
  assert.equal(second.refId, first.refId);
  assert.deepEqual(second.movementIds, first.movementIds);
  assert.equal(stock(db, 1), 3); assert.equal(stock(db, 2), 2); assert.equal(listTransfers(db).length, 1);
});
