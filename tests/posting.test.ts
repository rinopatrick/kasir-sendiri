import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import {
  postAdjust,
  postPurchase,
  postReversal,
  postSale,
  postTransfer,
  type Actor,
  type PostingPolicy,
} from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const seller: Actor = testActor(['sale.create'], { id: 'kasir-pagi' });
const priceSeller: Actor = testActor(['sale.create', 'sale.price_override', 'inventory.cost.read'], { id: 'kasir-sore' });
const negativeSeller: Actor = testActor(['sale.create', 'inventory.negative_stock.override'], { id: 'kasir-negative' });
const transferrer: Actor = testActor(['inventory.transfer.create'], { id: 'owner' });
const adjuster: Actor = testActor(['inventory.adjust.create'], { id: 'owner' });
const reverser: Actor = testActor(['inventory.reversal.create'], { id: 'owner' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
  return db;
}

function stock(db: DatabaseSync, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = ?').get(locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

test('purchase posts positive movement with immutable unit cost', () => {
  const db = openDb();
  const result = postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.equal(result.movementIds.length, 1);
  assert.equal(stock(db, 1), 10);
  const row = db.prepare('SELECT type, qty, unit_cost FROM movements WHERE id = ?').get(result.movementIds[0]) as { type: string; qty: number; unit_cost: number };
  assert.deepEqual({ ...row }, { type: 'purchase', qty: 10, unit_cost: 8000 });
});

test('sale posts negative movement and validates price against average cost', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const result = postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, discountPercent: 10, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-1' }, policy);
  assert.equal(stock(db, 1), 8);
  const row = db.prepare('SELECT qty, unit_price, discount_percent FROM movements WHERE id = ?').get(result.movementIds[0]) as { qty: number; unit_price: number; discount_percent: number };
  assert.deepEqual({ ...row }, { qty: -2, unit_price: 12000, discount_percent: 10 });
});

test('sale rejects unknown cost and below-cost effective price', () => {
  const db = openDb();
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-no-cost' }, policy), /cost unknown/i);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-cheap' }, policy), /below cost/i);
});

test('sale rejects any unvalued stock without epsilon tolerance', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-cost-epsilon' });
  db.prepare("INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, actor_id, qty_scaled) VALUES ('purchase', 1, 0.000001, NULL, 1, 'legacy-unvalued-epsilon', 'dev', 'legacy-unvalued-epsilon-key', NULL, 'owner', 1)").run();
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-unvalued-epsilon' }, policy), /cost unknown: unvalued stock exists/);
  db.close();
});

test('sale rejects below-cost effective price without epsilon tolerance', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-floor-epsilon' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7999.9999999995, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-floor-epsilon' }, policy), /effective price below cost/);
  db.close();
});

test('cashier needs price_override permission to change item price', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-no-perm' }, policy), /sale\.price_override/);
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-perm' }, policy));
});

test('negative stock is blocked by default and explicit policy can allow it', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-short' }, policy), /insufficient stock/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-cashier-override' }, { ...policy, allowNegativeStock: true }), /inventory\.negative_stock\.override/);
  const loose = postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: negativeSeller, deviceId: 'dev', idempotencyKey: 'sale-allowed' }, { ...policy, allowNegativeStock: true });
  assert.ok(loose.movementIds[0] > 0);
});

test('transfer posts atomic out/in pair sharing one ref', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 5, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const result = postTransfer(db, { itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 3, actor: transferrer, actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-1', refId: 'trf-1' }, policy);
  assert.equal(result.movementIds.length, 2);
  assert.equal(stock(db, 1), 2);
  assert.equal(stock(db, 2), 3);
  const rows = db.prepare("SELECT type, qty, ref_id FROM movements WHERE ref_id = 'trf-1' ORDER BY qty").all() as Array<{ type: string; qty: number; ref_id: string }>;
  assert.deepEqual(rows.map((row) => ({ ...row })), [
    { type: 'transfer', qty: -3, ref_id: 'trf-1' },
    { type: 'transfer', qty: 3, ref_id: 'trf-1' },
  ]);
});

test('adjust posts signed stock correction and validates negative availability', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  postAdjust(db, { itemId: 1, locationId: 1, qty: -1, actor: adjuster,
    actorContext: postingActorContext(db, adjuster), deviceId: 'dev', idempotencyKey: 'adj-1', note: 'koreksi stok opname' }, policy);
  assert.equal(stock(db, 1), 1);
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: -2, actor: adjuster,
    actorContext: postingActorContext(db, adjuster), deviceId: 'dev', idempotencyKey: 'adj-2', note: 'koreksi stok opname' }, policy), /insufficient stock/i);
});

test('reversal requires exact capability, writes inverse rows, preserves original, and cannot repeat', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 4, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1', refId: 'purchase-1' });
  assert.throws(() => postReversal(db, { refId: 'purchase-1', actor: seller,
    actorContext: postingActorContext(db, seller), deviceId: 'dev', idempotencyKeyPrefix: 'rev' }, policy), /inventory\.reversal\.create/i);
  const result = postReversal(db, { refId: 'purchase-1', actor: reverser,
    actorContext: postingActorContext(db, reverser), deviceId: 'dev', idempotencyKeyPrefix: 'rev' }, policy);
  assert.equal(result.movementIds.length, 1);
  assert.equal(stock(db, 1), 0);
  const rows = db.prepare("SELECT COUNT(*) AS count, SUM(qty) AS net FROM movements WHERE ref_id = 'purchase-1'").get() as { count: number; net: number };
  assert.deepEqual({ ...rows }, { count: 2, net: 0 });
  const reversal = db.prepare('SELECT type, qty, reversal_of FROM movements WHERE id = ?').get(result.movementIds[0]) as { type: string; qty: number; reversal_of: number };
  assert.equal(reversal.type, 'reversal');
  assert.equal(reversal.qty, -4);
  assert.ok(reversal.reversal_of > 0);
  assert.throws(() => postReversal(db, { refId: 'purchase-1', actor: reverser,
    actorContext: postingActorContext(db, reverser), deviceId: 'dev', idempotencyKeyPrefix: 'rev2' }, policy), /already reversed/i);
});

test('runtime numeric validation rejects NaN discount and malformed policy', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, discountPercent: Number.NaN, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-nan' }, policy), /finite/);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-bad-policy' }, { allowNegativeStock: undefined as unknown as boolean }), /boolean/);
});

test('zero-cost purchase remains a valid cost basis', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 0, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-zero' });
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-zero-cost' }, policy));
});

test('positive adjust requires cost and cashier cannot use adjust as hidden cancellation', () => {
  const db = openDb();
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: 1, actor: adjuster,
    actorContext: postingActorContext(db, adjuster), deviceId: 'dev', idempotencyKey: 'adj-no-cost', note: 'opening' }, policy), /unitCost/);
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: seller,
    actorContext: postingActorContext(db, seller), deviceId: 'dev', idempotencyKey: 'adj-cashier', note: 'hidden cancel' }, policy), /inventory\.adjust\.create/);
});

test('idempotent retry returns original movement ids without duplicating stock', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const input = { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-idem' };
  const first = postSale(db, input, policy);
  const second = postSale(db, input, policy);
  assert.deepEqual(second, first);
  assert.equal(stock(db, 1), 0);
});

test('reversal cannot silently drive stock negative and actor is persisted', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1', refId: 'purchase-1' });
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-1' }, policy);
  assert.throws(() => postReversal(db, { refId: 'purchase-1', actor: reverser,
    actorContext: postingActorContext(db, reverser), deviceId: 'dev', idempotencyKeyPrefix: 'rev-negative' }, policy), /insufficient stock/i);
  const row = db.prepare('SELECT actor_id FROM movements ORDER BY id LIMIT 1').get() as { actor_id: string };
  assert.equal(row.actor_id, 'owner');
});


test('deep discount is allowed when effective price stays above moving-average cost', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 1000000, discountPercent: 99, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-deep-discount' }, policy));
});

test('moving-average cost resets after depletion and blends on repurchase', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-old' });
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-old' }, policy);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 16000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-new' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 15000, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-under-new-cost' }, policy), /below cost/);
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 16000, actor: priceSeller, deviceId: 'dev', idempotencyKey: 'sale-at-new-cost' }, policy));
});

test('document refs use structured sequence type branch period format', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-doc' });
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-doc' }, policy);
  const refs = db.prepare("SELECT type, ref_id FROM movements WHERE ref_id LIKE '%/%/%' ORDER BY id").all() as Array<{ type: string; ref_id: string }>;
  assert.match(refs[0].ref_id, /^\d+\/BL\/UTA\/\d{4}$/);
  assert.match(refs[1].ref_id, /^\d+\/JL\/UTA\/\d{4}$/);
});

test('posting mutations require exact capabilities rather than a legacy admin role', () => {
  const db = openDb();
  const legacyAdmin = { ...testActor([]), role: 'admin' } as never;
  assert.throws(() => postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: legacyAdmin,
    actorContext: postingActorContext(db, legacyAdmin),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'exact-purchase-denied' }), /inventory\.purchase\.create/);

  const purchaser = testActor(['inventory.purchase.create']);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'exact-purchase-allowed' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: legacyAdmin, deviceId: 'dev', idempotencyKey: 'exact-sale-denied' }, policy), /sale\.create/);
  assert.throws(() => postTransfer(db, { itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 1, actor: legacyAdmin, actorContext: postingActorContext(db, legacyAdmin), deviceId: 'dev', idempotencyKey: 'exact-transfer-denied' }, policy), /inventory\.transfer\.create/);
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: legacyAdmin,
    actorContext: postingActorContext(db, legacyAdmin), deviceId: 'dev', idempotencyKey: 'exact-adjust-denied', note: 'cycle count' }, policy), /inventory\.adjust\.create/);
  assert.throws(() => postReversal(db, { refId: 'exact-purchase-allowed', actor: legacyAdmin,
    actorContext: postingActorContext(db, legacyAdmin), deviceId: 'dev', idempotencyKeyPrefix: 'exact-reversal-denied' }, policy), /inventory\.reversal\.create/);
});

test('price and discount overrides require exact sale.price_override capability', () => {
  const db = openDb();
  const purchaser = testActor(['inventory.purchase.create']);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 4, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'override-purchase' });
  const seller = testActor(['sale.create'], { id: 'usr_test_cashier' });
  const overrideSeller = testActor(['sale.create', 'sale.price_override', 'inventory.cost.read'], { id: 'usr_test_override_seller' });

  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: seller, deviceId: 'dev', idempotencyKey: 'price-override-denied' }, policy), /sale\.price_override/);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, discountPercent: 10, actor: seller, deviceId: 'dev', idempotencyKey: 'discount-override-denied' }, policy), /sale\.price_override/);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0);
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: overrideSeller, deviceId: 'dev', idempotencyKey: 'price-override-allowed' }, policy));
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, discountPercent: 10, actor: overrideSeller, deviceId: 'dev', idempotencyKey: 'discount-override-allowed' }, policy));
});

test('price override requires only sale.price_override while the cost floor binds everyone', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 3, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'cost-oracle-purchase' });
  const overrideOnlySeller = testActor(['sale.create', 'sale.price_override'], { id: 'usr_override_without_cost' });

  // Per the spec capability matrix, sale.price_override alone is the override
  // capability: cost visibility is a separate read permission and must not
  // gate exercising an override.
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: overrideOnlySeller, deviceId: 'dev', idempotencyKey: 'override-above-floor' }, policy));
  // The legacy business cost floor still binds override holders exactly as it
  // binds everyone else; it is not a capability to bypass.
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: overrideOnlySeller, deviceId: 'dev', idempotencyKey: 'override-below-floor' }, policy), /below cost/i);
  // An actor without sale.price_override stays denied on either side of the floor.
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: seller, deviceId: 'dev', idempotencyKey: 'no-override-above-floor' }, policy), /sale\.price_override/);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: seller, deviceId: 'dev', idempotencyKey: 'no-override-below-floor' }, policy), /sale\.price_override/);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 1);
});

test('probes that cannot post consume the same failure budget on either side of the floor', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'stock-oracle-purchase' });
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_stock_oracle_prober' });

  // Oversize-qty probes can never post a sale, so without budget accounting
  // they would be free oracle bits: the below-cost error and the
  // insufficient-stock error are distinguishable, and each pair discloses one
  // bit of the hidden floor. Every floor bit observed without a committed sale
  // must consume the same per actor+item failure budget, whichever side of the
  // floor the probe landed on and whichever validation actually rejected it.
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 50, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: 'stock-probe-below-1' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 50, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'stock-probe-above-1' }, policy), /insufficient stock/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 50, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: 'stock-probe-below-2' }, policy), /below cost/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 50, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'stock-probe-above-2' }, policy), /insufficient stock/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'stock-probe-after-cap' }, policy), /price override validation limited/i, 'free probes on either side of the floor must consume the same budget');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0);
});

test('successful override sales never consume probe budget', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 100, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'success-control-purchase' });
  const busySeller = testActor(['sale.create', 'sale.price_override'], { id: 'usr_busy_override_cashier' });
  // A busy cashier legitimately overriding the same item all hour must not be
  // throttled: a committed sale is itself the oracle's cost, so successes
  // carry no budget. Well past the failure cap of four, overrides must still post.
  for (let index = 0; index < 8; index += 1) {
    assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: busySeller, deviceId: 'dev', idempotencyKey: `busy-override-${index}` }, policy));
  }
});

test('failed price override floor probes are capped per actor and item then uniformly blocked', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 100, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'probe-cap-purchase' });
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (2, 'SP-60', 'second probe item', 12000)");
  postPurchase(db, { itemId: 2, locationId: 1, qty: 100, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'probe-cap-purchase-2' });
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_floor_prober' });
  const secondProber = testActor(['sale.create', 'sale.price_override'], { id: 'usr_floor_prober_two' });

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    // The free probe bits: four below-cost failures inside one hour stay
    // humane so legitimate mistyped overrides keep their corrective feedback.
    for (let index = 0; index < 4; index += 1) {
      assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: `probe-fail-${index}` }, policy), /below cost/i);
    }
    // After the failure budget is spent, override attempts are uniformly
    // blocked before the floor is evaluated: probing below the floor can no
    // more fail at the floor than probing above it can succeed, so no further
    // accept/reject bit exists in either direction.
    assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: prober, deviceId: 'dev', idempotencyKey: 'probe-blocked-below' }, policy), /price override validation limited/i);
    assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'probe-blocked-above' }, policy), /price override validation limited/i);
    assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, discountPercent: 5, actor: prober, deviceId: 'dev', idempotencyKey: 'probe-blocked-discount' }, policy), /price override validation limited/i, 'discount probes share the same item budget');
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0, 'blocked attempts must never post');

    // The block is scoped per actor+item: another item or another actor is unaffected.
    assert.doesNotThrow(() => postSale(db, { itemId: 2, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'probe-other-item' }, policy));
    assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: secondProber, deviceId: 'dev', idempotencyKey: 'probe-other-actor' }, policy));
    // Plain list-price sales are never probe bits and stay open even while blocked.
    assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: prober, deviceId: 'dev', idempotencyKey: 'probe-list-price-sale' }, policy));

    // After the one-hour window the override capability works again.
    Date.now = () => base + 3_600_000;
    assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: prober, deviceId: 'dev', idempotencyKey: 'probe-after-window' }, policy));
  } finally {
    Date.now = realNow;
  }
});

test('negative stock override requires exact capability and is audited atomically', () => {
  const db = openDb();
  const purchaser = testActor(['inventory.purchase.create']);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'negative-purchase' });
  const seller = testActor(['sale.create'], { id: 'usr_negative_cashier' });
  const overrideSeller = testActor(['sale.create', 'inventory.negative_stock.override'], { id: 'usr_negative_override' });

  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: seller, deviceId: 'dev', idempotencyKey: 'negative-denied' }, { allowNegativeStock: true }), /inventory\.negative_stock\.override/);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.negative_stock.override'").get() as { count: number }).count, 0);

  const result = postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: overrideSeller, deviceId: 'dev', idempotencyKey: 'negative-allowed' }, { allowNegativeStock: true });
  assert.ok(result.movementIds[0] > 0);
  const audits = db.prepare("SELECT * FROM audit_events WHERE action = 'inventory.negative_stock.override'").all() as Array<Record<string, unknown>>;
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_user_id, overrideSeller.id);
  assert.equal(audits[0].actor_session_id, overrideSeller.sessionId);
  assert.equal(audits[0].actor_device_id, overrideSeller.deviceId);
  assert.equal(audits[0].outcome, 'success');
  const after = JSON.parse(String(audits[0].after_json)) as Record<string, unknown>;
  assert.equal(after.permission, 'inventory.negative_stock.override');
  assert.equal(after.itemId, 1);
  assert.equal(after.locationId, 1);
  assert.equal(after.requestedQty, 2);
});

test('adjust and reversal accept their exact capabilities without any admin shortcut', () => {
  const db = openDb();
  const purchaser = testActor(['inventory.purchase.create']);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 3, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'capability-purchase', refId: 'capability-purchase' });
  const adjuster = testActor(['inventory.adjust.create'], { id: 'usr_test_adjuster' });
  const reverser = testActor(['inventory.reversal.create'], { id: 'usr_test_reverser' });

  assert.doesNotThrow(() => postReversal(db, { refId: 'capability-purchase', actor: reverser,
    actorContext: postingActorContext(db, reverser), deviceId: 'dev', idempotencyKeyPrefix: 'capability-reversal' }, policy));
  assert.doesNotThrow(() => postAdjust(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: adjuster,
    actorContext: postingActorContext(db, adjuster), deviceId: 'dev', idempotencyKey: 'capability-adjust', note: 'exact capability adjustment' }, policy));
});

test('idempotency payload ignores server-derived capability and session snapshots for the same actor', () => {
  const db = openDb();
  const purchaser = testActor(['inventory.purchase.create']);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'payload-purchase' });
  const firstActor = testActor(['sale.create'], { id: 'usr_same_actor', sessionId: 'ses_before', deviceId: 'dev' });
  const input = { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, deviceId: 'dev', idempotencyKey: 'payload-sale' };
  const first = postSale(db, { ...input, actor: firstActor }, policy);
  const rotatedActor = testActor(['sale.create', 'sale.price_override'], { id: 'usr_same_actor', sessionId: 'ses_after', deviceId: 'dev' });
  assert.deepEqual(postSale(db, { ...input, actor: rotatedActor }, policy), first);
});
