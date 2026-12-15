import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { EXACT_STOCK_AT_LOCATION_SQL, exactStockUnitsAt } from '../src/stock-exact.ts';
import { postPurchase, postSale } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'),(2,'cabang','CBG')");
  db.exec("INSERT INTO items(id,sku,name,price) VALUES (1,'PERF-1','perf item',12000)");
  return db;
}

function insertMovement(db: DatabaseSync, input: {
  type: 'sale' | 'purchase' | 'transfer';
  qtyScaled: bigint | null;
  fromLoc: number | null;
  toLoc: number | null;
  key: string;
}): void {
  db.prepare(`
    INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,actor_id,qty_scaled)
    VALUES (?,1,?,?,?,?,'perf-device',?,'perf-actor',?)
  `).run(
    input.type,
    input.qtyScaled === null ? 1 : Number(input.qtyScaled) / 1_000_000,
    input.fromLoc,
    input.toLoc,
    input.key,
    input.key,
    input.qtyScaled,
  );
}

function viewStock(db: DatabaseSync, itemId: number, locationId: number): bigint {
  const statement = db.prepare('SELECT qty_scaled FROM movement_stock_exact WHERE item_id = ? AND location_id = ?');
  statement.setReadBigInts(true);
  const row = statement.get(itemId, locationId) as { qty_scaled: bigint | number | null } | undefined;
  return row?.qty_scaled == null ? 0n : BigInt(row.qty_scaled);
}

test('exact stock reader matches the ledger view while using indexed signed branches', () => {
  const db = openDb();
  try {
    insertMovement(db, { type: 'purchase', qtyScaled: 10_000_000n, fromLoc: null, toLoc: 1, key: 'perf-purchase' });
    insertMovement(db, { type: 'sale', qtyScaled: -3_000_000n, fromLoc: 1, toLoc: null, key: 'perf-sale' });
    insertMovement(db, { type: 'transfer', qtyScaled: -2_000_000n, fromLoc: 1, toLoc: 2, key: 'perf-transfer-out' });
    insertMovement(db, { type: 'transfer', qtyScaled: 2_000_000n, fromLoc: 1, toLoc: 2, key: 'perf-transfer-in' });

    assert.equal(exactStockUnitsAt(db, 1, 1), 5_000_000n);
    assert.equal(exactStockUnitsAt(db, 1, 2), 2_000_000n);
    assert.equal(exactStockUnitsAt(db, 1, 1), viewStock(db, 1, 1));
    assert.equal(exactStockUnitsAt(db, 1, 2), viewStock(db, 1, 2));

    const plan = db.prepare(`EXPLAIN QUERY PLAN ${EXACT_STOCK_AT_LOCATION_SQL}`).all(1, 1, 1, 1) as Array<{ detail: string }>;
    const details = plan.map((row) => row.detail).join('\n');
    assert.doesNotMatch(details, /SCAN movements|movement_stock_exact/i);
    assert.equal((details.match(/SEARCH movements USING INDEX/g) ?? []).length, 2, details);
  } finally {
    db.close();
  }
});

test('exact stock reader fails closed when dual-write legacy movement evidence lacks qty_scaled', () => {
  const db = openDb();
  try {
    insertMovement(db, { type: 'purchase', qtyScaled: null, fromLoc: null, toLoc: 1, key: 'perf-legacy-missing-exact' });
    assert.throws(() => exactStockUnitsAt(db, 1, 1), /exact inventory quantity evidence unavailable/);
  } finally {
    db.close();
  }
});

test('checkout exact availability does not depend on the full-scan movement_stock_exact view', () => {
  const db = openDb();
  try {
    const owner = testActor(['inventory.purchase.create', 'sale.create'], { id: 'perf-owner', deviceId: 'perf-device', sessionId: 'perf-session' });
    const ownerContext = postingActorContext(db, owner, 1);
    postPurchase(db, {
      itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: owner, actorContext: ownerContext,
      settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'perf-device', idempotencyKey: 'perf-integration-purchase',
      exactInput: { qty: '2', unitCostMinor: '800000' },
    });
    db.exec('DROP VIEW movement_stock_exact');
    const sale = postSale(db, {
      itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: owner,
      deviceId: 'perf-device', idempotencyKey: 'perf-integration-sale',
      exactInput: { qty: '1', unitPriceMinor: '1200000' },
    }, { allowNegativeStock: false });
    assert.equal(sale.movementIds.length, 1);
  } finally {
    db.close();
  }
});
