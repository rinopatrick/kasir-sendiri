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
const transferrer: Actor = testActor(['inventory.transfer.create'], { id: 'owner' });
const adjuster: Actor = testActor(['inventory.adjust.create'], { id: 'owner' });
const reverser: Actor = testActor(['inventory.reversal.create'], { id: 'owner' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'WS01-A', 'ws01 repro item', 20000)");
  return db;
}

function purchase(db: DatabaseSync, qty: number, unitCost: number, key: string): void {
  postPurchase(db, { itemId: 1, locationId: 1, qty, unitCost, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: key });
}

function movementRow(db: DatabaseSync, id: number): { unit_cost: number | null; unit_cost_minor: number | null } {
  return db.prepare('SELECT unit_cost, unit_cost_minor FROM movements WHERE id = ?').get(id) as { unit_cost: number | null; unit_cost_minor: number | null };
}

// Deterministic reproduction dari desain WS-01 section 1.3:
// weighted moving average rational = 10217.533714285714… minor-per-unit.
// Floating SQL aggregate pada HEAD lama menghasilkan 10217.533714285713 yang
// tidak representable pada money scale 2, sehingga unit_cost_minor lahir NULL
// dan sale berikutnya fail-closed evidence-unavailable (self-poisoning).
function seedRepeatingAverage(db: DatabaseSync): void {
  purchase(db, 12, 11552.59, 'buy-repro-1');
  purchase(db, 8, 18094.80, 'buy-repro-2');
  purchase(db, 15, 4948.28, 'buy-repro-3');
}

test('sale exact-input pada repeating moving average menulis exact minor cost canonical, bukan floating artifact', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  const first = postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-repro-1',
    exactInput: { qty: '1', unitPriceMinor: '2000000', discountPercent: '0' } }, policy);
  const row = movementRow(db, first.movementIds[0]);
  // Exact authority: roundHalfUp(10217.533714…) = 1021753 minor = 10217.53
  assert.equal(row.unit_cost_minor, 1021753);
  // Compatibility REAL wajib proyeksi exact canonical, bukan floating aggregate artifact
  assert.equal(row.unit_cost, 10217.53);
  db.close();
});

test('sale beruntun pada repeating moving average tidak self-poison — sale kedua tetap berhasil', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  const first = postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-chain-1',
    exactInput: { qty: '1', unitPriceMinor: '2000000', discountPercent: '0' } }, policy);
  const second = postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-chain-2',
    exactInput: { qty: '1', unitPriceMinor: '2000000', discountPercent: '0' } }, policy);
  const row1 = movementRow(db, first.movementIds[0]);
  const row2 = movementRow(db, second.movementIds[0]);
  assert.equal(row1.unit_cost_minor, 1021753);
  assert.equal(row2.unit_cost_minor, 1021753);
  db.close();
});

test('sale legacy-only (tanpa exactInput) juga diturunkan dari exact authority — unified policy D1', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  const result = postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-legacy-1' }, policy);
  const row = movementRow(db, result.movementIds[0]);
  assert.equal(row.unit_cost_minor, 1021753);
  assert.equal(row.unit_cost, 10217.53);
  db.close();
});

test('transfer selalu menulis pair cost identik dari exact authority di semua mode', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  const result = postTransfer(db, { itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 3, actor: transferrer, actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-repro', refId: 'trf-repro' }, policy);
  const outRow = movementRow(db, result.movementIds[0]);
  const inRow = movementRow(db, result.movementIds[1]);
  assert.equal(outRow.unit_cost_minor, 1021753);
  assert.equal(inRow.unit_cost_minor, 1021753);
  assert.equal(outRow.unit_cost, inRow.unit_cost);
  assert.equal(outRow.unit_cost, 10217.53);
  db.close();
});

test('negative adjust memakai exact derived cost di semua mode', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  const result = postAdjust(db, { itemId: 1, locationId: 1, qty: -2, note: 'barang rusak', actor: adjuster, actorContext: postingActorContext(db, adjuster), deviceId: 'dev', idempotencyKey: 'adjust-repro' }, policy);
  const row = movementRow(db, result.movementIds[0]);
  assert.equal(row.unit_cost_minor, 1021753);
  assert.equal(row.unit_cost, 10217.53);
  db.close();
});

test('reversal atas sale costed memakai exact canonical cost movement sumber', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-rev-src', refId: 'JL-REV-1',
    exactInput: { qty: '1', unitPriceMinor: '2000000', discountPercent: '0' } }, policy);
  const reversal = postReversal(db, { refId: 'JL-REV-1', idempotencyKeyPrefix: 'rev-1', actor: reverser, actorContext: postingActorContext(db, reverser), deviceId: 'dev' }, policy);
  const row = movementRow(db, reversal.movementIds[0]);
  assert.equal(row.unit_cost_minor, 1021753);
  assert.equal(row.unit_cost, 10217.53);
  db.close();
});

test('write-path guarantee: costed sale selalu lahir dengan exact minor (invariant outcome)', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  // Simulasi boundary terlewat: insert manual bergaya bug lama (floating artifact cost).
  // Setelah invariant, penulisan seperti ini melalui posting API tidak mungkin;
  // test ini membuktikan sale dengan cost turunan exact tidak pernah menghasilkan
  // kombinasi unit_cost non-null + unit_cost_minor null.
  const result = postSale(db, { itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-invariant' }, policy);
  const row = movementRow(db, result.movementIds[0]);
  assert.ok(row.unit_cost !== null);
  assert.ok(row.unit_cost_minor !== null, 'costed sale wajib punya exact minor — tidak boleh silent null');
  db.close();
});

test('caller legacy input cost dengan scale lebih dari 2 ditolak sebagai validation error', () => {
  const db = openDb();
  assert.throws(() => purchase(db, 1, 11552.591, 'buy-scale3'), /dua digit minor|scale/i);
  db.close();
});

test('caller legacy input cost scale 2 tetap diterima normal', () => {
  const db = openDb();
  purchase(db, 1, 11552.59, 'buy-scale2-ok');
  db.close();
});

test('reversal atas sumber costed-tapi-exact-hilang fail closed (spec 4.5)', () => {
  const db = openDb();
  seedRepeatingAverage(db);
  // Baris warisan keracunan gaya pra-fix: sale costed (unit_cost REAL ada) tapi
  // exact minor tidak pernah tertulis. INSERT langsung meniru data legacy —
  // immutability trigger memang melarang UPDATE, tapi baris seperti ini adalah
  // kondisi lahir data lama, bukan edit.
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
    unit_cost, unit_price, discount_percent, reversal_of, note, actor_id, qty_scaled, unit_cost_minor)
    VALUES ('sale', 1, -1, 1, NULL, 'JL-LEGACY-DIRTY', 'dev', 'legacy-dirty-sale', 9973.619999999999, 20000, 0, NULL, NULL, 'owner', -1000000, NULL)`).run();
  assert.throws(
    () => postReversal(db, { refId: 'JL-LEGACY-DIRTY', idempotencyKeyPrefix: 'rev-dirty', actor: reverser, actorContext: postingActorContext(db, reverser), deviceId: 'dev' }, policy),
    /exact inventory cost evidence unavailable/,
  );
  db.close();
});
