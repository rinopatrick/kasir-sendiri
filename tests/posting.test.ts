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

const admin: Actor = { id: 'owner', role: 'admin', permissions: [] };
const cashier: Actor = { id: 'kasir-pagi', role: 'cashier', permissions: [] };
const priceCashier: Actor = { id: 'kasir-sore', role: 'cashier', permissions: ['price_override'] };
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
  const result = postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.equal(result.movementIds.length, 1);
  assert.equal(stock(db, 1), 10);
  const row = db.prepare('SELECT type, qty, unit_cost FROM movements WHERE id = ?').get(result.movementIds[0]) as { type: string; qty: number; unit_cost: number };
  assert.deepEqual({ ...row }, { type: 'purchase', qty: 10, unit_cost: 8000 });
});

test('sale posts negative movement and validates price against average cost', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const result = postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, discountPercent: 10, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-1' }, policy);
  assert.equal(stock(db, 1), 8);
  const row = db.prepare('SELECT qty, unit_price, discount_percent FROM movements WHERE id = ?').get(result.movementIds[0]) as { qty: number; unit_price: number; discount_percent: number };
  assert.deepEqual({ ...row }, { qty: -2, unit_price: 12000, discount_percent: 10 });
});

test('sale rejects unknown cost and below-cost effective price', () => {
  const db = openDb();
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-no-cost' }, policy), /cost unknown/i);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 7900, actor: admin, deviceId: 'dev', idempotencyKey: 'sale-cheap' }, policy), /below cost/i);
});

test('cashier needs price_override permission to change item price', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-no-perm' }, policy), /price_override/);
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 11000, actor: priceCashier, deviceId: 'dev', idempotencyKey: 'sale-perm' }, policy));
});

test('negative stock is blocked by default and explicit policy can allow it', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-short' }, policy), /insufficient stock/i);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-cashier-override' }, { ...policy, allowNegativeStock: true }), /admin/);
  const loose = postSale(db, { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, actor: admin, deviceId: 'dev', idempotencyKey: 'sale-allowed' }, { ...policy, allowNegativeStock: true });
  assert.ok(loose.movementIds[0] > 0);
});

test('transfer posts atomic out/in pair sharing one ref', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 5, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const result = postTransfer(db, { itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 3, actor: admin, deviceId: 'dev', idempotencyKey: 'transfer-1', refId: 'trf-1' }, policy);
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
  postPurchase(db, { itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  postAdjust(db, { itemId: 1, locationId: 1, qty: -1, actor: admin, deviceId: 'dev', idempotencyKey: 'adj-1', note: 'koreksi stok opname' }, policy);
  assert.equal(stock(db, 1), 1);
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: -2, actor: admin, deviceId: 'dev', idempotencyKey: 'adj-2', note: 'koreksi stok opname' }, policy), /insufficient stock/i);
});

test('reversal is admin-only, writes inverse rows, preserves original, and cannot repeat', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 4, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1', refId: 'purchase-1' });
  assert.throws(() => postReversal(db, { refId: 'purchase-1', actor: cashier, deviceId: 'dev', idempotencyKeyPrefix: 'rev' }, policy), /admin/i);
  const result = postReversal(db, { refId: 'purchase-1', actor: admin, deviceId: 'dev', idempotencyKeyPrefix: 'rev' }, policy);
  assert.equal(result.movementIds.length, 1);
  assert.equal(stock(db, 1), 0);
  const rows = db.prepare("SELECT COUNT(*) AS count, SUM(qty) AS net FROM movements WHERE ref_id = 'purchase-1'").get() as { count: number; net: number };
  assert.deepEqual({ ...rows }, { count: 2, net: 0 });
  const reversal = db.prepare('SELECT type, qty, reversal_of FROM movements WHERE id = ?').get(result.movementIds[0]) as { type: string; qty: number; reversal_of: number };
  assert.equal(reversal.type, 'reversal');
  assert.equal(reversal.qty, -4);
  assert.ok(reversal.reversal_of > 0);
  assert.throws(() => postReversal(db, { refId: 'purchase-1', actor: admin, deviceId: 'dev', idempotencyKeyPrefix: 'rev2' }, policy), /already reversed/i);
});

test('runtime numeric validation rejects NaN discount and malformed policy', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, discountPercent: Number.NaN, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-nan' }, policy), /finite/);
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-bad-policy' }, { allowNegativeStock: undefined as unknown as boolean }), /boolean/);
});

test('zero-cost purchase remains a valid cost basis', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 0, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-zero' });
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-zero-cost' }, policy));
});

test('positive adjust requires cost and cashier cannot use adjust as hidden cancellation', () => {
  const db = openDb();
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: 1, actor: admin, deviceId: 'dev', idempotencyKey: 'adj-no-cost', note: 'opening' }, policy), /unitCost/);
  assert.throws(() => postAdjust(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: cashier, deviceId: 'dev', idempotencyKey: 'adj-cashier', note: 'hidden cancel' }, policy), /inventory_adjust/);
});

test('idempotent retry returns original movement ids without duplicating stock', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const input = { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-idem' };
  const first = postSale(db, input, policy);
  const second = postSale(db, input, policy);
  assert.deepEqual(second, first);
  assert.equal(stock(db, 1), 0);
});

test('reversal cannot silently drive stock negative and actor is persisted', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1', refId: 'purchase-1' });
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-1' }, policy);
  assert.throws(() => postReversal(db, { refId: 'purchase-1', actor: admin, deviceId: 'dev', idempotencyKeyPrefix: 'rev-negative' }, policy), /insufficient stock/i);
  const row = db.prepare('SELECT actor_id FROM movements ORDER BY id LIMIT 1').get() as { actor_id: string };
  assert.equal(row.actor_id, 'owner');
});


test('deep discount is allowed when effective price stays above moving-average cost', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 1000000, discountPercent: 99, actor: priceCashier, deviceId: 'dev', idempotencyKey: 'sale-deep-discount' }, policy));
});

test('moving-average cost resets after depletion and blends on repurchase', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-old' });
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-old' }, policy);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 16000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-new' });
  assert.throws(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 15000, actor: priceCashier, deviceId: 'dev', idempotencyKey: 'sale-under-new-cost' }, policy), /below cost/);
  assert.doesNotThrow(() => postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 16000, actor: priceCashier, deviceId: 'dev', idempotencyKey: 'sale-at-new-cost' }, policy));
});

test('document refs use structured sequence type branch period format', () => {
  const db = openDb();
  postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-doc' });
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 12000, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-doc' }, policy);
  const refs = db.prepare("SELECT type, ref_id FROM movements WHERE ref_id LIKE '%/%/%' ORDER BY id").all() as Array<{ type: string; ref_id: string }>;
  assert.match(refs[0].ref_id, /^\d+\/BL\/UTA\/\d{4}$/);
  assert.match(refs[1].ref_id, /^\d+\/JL\/UTA\/\d{4}$/);
});
