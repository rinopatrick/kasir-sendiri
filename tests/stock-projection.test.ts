import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, postReversal, postSale, postTransfer, type Actor, type PostingPolicy } from '../src/posting.ts';
import { getStockSummary, STOCK_BALANCE_READ_SQL } from '../src/read-models.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const policy: PostingPolicy = { allowNegativeStock: false };
const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const seller: Actor = testActor(['sale.create'], { id: 'cashier' });
const transferrer: Actor = testActor(['inventory.transfer.create'], { id: 'owner' });
const reverser: Actor = testActor(['inventory.reversal.create'], { id: 'owner' });

interface ProjectedStockRow { item_id: number; location_id: number; qty: number }

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  return db;
}

function recomputeFromMovements(db: DatabaseSync): ProjectedStockRow[] {
  const rows = db.prepare('SELECT item_id, qty, from_loc, to_loc FROM movements ORDER BY id').all() as Array<{
    item_id: number; qty: number; from_loc: number | null; to_loc: number | null;
  }>;
  const totals = new Map<string, ProjectedStockRow>();
  for (const row of rows) {
    const locationId = row.qty < 0 ? row.from_loc : row.to_loc;
    assert.notEqual(locationId, null, 'every signed movement must expose its stock location');
    const key = `${row.item_id}:${locationId}`;
    const current = totals.get(key) ?? { item_id: row.item_id, location_id: locationId as number, qty: 0 };
    current.qty += row.qty;
    totals.set(key, current);
  }
  return [...totals.values()].sort((left, right) => left.item_id - right.item_id || left.location_id - right.location_id);
}

function projectionRows(db: DatabaseSync): ProjectedStockRow[] {
  return (db.prepare('SELECT item_id, location_id, qty FROM stock_balance_projection ORDER BY item_id, location_id').all() as unknown as ProjectedStockRow[])
    .map((row) => ({ item_id: row.item_id, location_id: row.location_id, qty: row.qty }));
}

function assertProjectionMatchesMovements(db: DatabaseSync): void {
  assert.deepEqual(projectionRows(db), recomputeFromMovements(db));
}

function postPurchase10(db: DatabaseSync, key = 'buy-projection'): void {
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev', idempotencyKey: key, refId: `${key}-ref`,
  });
}

test('migration v20 rebuilds projection from existing v19 movement data exactly', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, 19);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  const insert = db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, actor_id)
    VALUES (?, 1, ?, ?, ?, ?, 'dev-legacy', ?, 'owner')`);
  insert.run('purchase', 10.5, null, 1, 'legacy-buy', 'legacy-buy-key');
  insert.run('sale', -2.25, 1, null, 'legacy-sale', 'legacy-sale-key');
  insert.run('transfer', -1.5, 1, 2, 'legacy-transfer', 'legacy-transfer-out-key');
  insert.run('transfer', 1.5, 1, 2, 'legacy-transfer', 'legacy-transfer-in-key');
  insert.run('adjust', 0.75, null, 2, 'legacy-adjust', 'legacy-adjust-key');

  applyMigrations(db);

  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 20);
  assertProjectionMatchesMovements(db);
  db.close();
});

test('posting, transfer, idempotent replay, reversal, and rollback keep projection invariant', () => {
  const db = openDb();
  postPurchase10(db);
  assertProjectionMatchesMovements(db);
  const afterPurchase = projectionRows(db);

  postPurchase10(db);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 1);
  assert.deepEqual(projectionRows(db), afterPurchase, 'idempotent replay must not apply the projection delta twice');

  postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-projection', refId: 'sale-projection-ref' }, policy);
  assertProjectionMatchesMovements(db);

  postTransfer(db, {
    itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 3, actor: transferrer,
    actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-projection',
  }, policy);
  assertProjectionMatchesMovements(db);

  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 99, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-rollback-projection' }, policy), /insufficient stock/i);
  assertProjectionMatchesMovements(db);

  postReversal(db, {
    refId: 'sale-projection-ref', actor: reverser,
    actorContext: postingActorContext(db, reverser), deviceId: 'dev', idempotencyKeyPrefix: 'reversal-projection',
  }, policy);
  assertProjectionMatchesMovements(db);
  db.close();
});

test('stock summary reads authoritative projection rather than recomputing movement view', () => {
  const db = openDb();
  postPurchase10(db);
  db.prepare('UPDATE stock_balance_projection SET qty = 42 WHERE item_id = 1 AND location_id = 1').run();
  const rows = getStockSummary(db);
  assert.equal(rows[0]?.quantities['1'], 42);
  db.close();
});

test('EXPLAIN regression: stock balance read scans projection without movement scans or temporary grouping', () => {
  const db = openDb();
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${STOCK_BALANCE_READ_SQL}`).all() as Array<{ detail: string }>;
  const details = plan.map((row) => row.detail).join('\n');
  assert.match(details, /SCAN stock_balance_projection/i);
  assert.doesNotMatch(details, /SCAN movements|movement_stock|TEMP B-TREE/i);
  db.close();
});
