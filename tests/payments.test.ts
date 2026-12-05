import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { createBank, openDrawerSession, postSaleDocument } from '../src/payments.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const bankManager: Actor = testActor(['payment.bank.manage'], { id: 'owner' });
const cashier: Actor = testActor(['sale.create'], { id: 'kasir-pagi' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000), (2, 'BUKU-38', 'buku tulis 38 lembar', 6000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser, deviceId: 'dev', idempotencyKey: 'buy-1' });
  postPurchase(db, { itemId: 2, locationId: 1, qty: 10, unitCost: 3500, actor: purchaser, deviceId: 'dev', idempotencyKey: 'buy-2' });
  return db;
}
function fixture(db: DatabaseSync) {
  const bank = createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  const session = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' });
  return { bank, session };
}
function saleInput(sessionId: number, bankId: number, key = 'sale-doc-1') {
  return {
    locationId: 1, cashSessionId: sessionId, actor: cashier, deviceId: 'dev', idempotencyKey: key,
    lines: [
      { itemId: 1, qty: 1, unitPrice: 12000 },
      { itemId: 2, qty: 2, unitPrice: 6000 },
    ],
    payments: [
      { channelCode: 'cash', amount: 15000 },
      { channelCode: 'qris', amount: 10000, bankId },
    ],
  };
}

test('atomic multi-line sale records split payments and combined change', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const result = postSaleDocument(db, saleInput(session.sessionId, bank.id), policy);
  assert.equal(result.total, 24000); assert.equal(result.totalPaid, 25000); assert.equal(result.change, 1000);
  assert.match(result.refId, /^\d+\/JL\/UTM\/\d{4}$/); assert.equal(result.movementIds.length, 2);
  const doc = db.prepare('SELECT * FROM sale_documents WHERE ref_id = ?').get(result.refId) as Record<string, unknown>;
  assert.equal(doc.cash_session_id, session.sessionId); assert.equal(doc.actor_id, cashier.id);
  const refs = db.prepare('SELECT COUNT(DISTINCT ref_id) AS count FROM movements WHERE type = \'sale\'').get() as { count: number };
  assert.equal(refs.count, 1);
  const allocations = db.prepare('SELECT channel_code, bank_id, amount FROM payment_allocations ORDER BY id').all() as Array<Record<string, unknown>>;
  assert.deepEqual(allocations.map((row) => ({ ...row })), [
    { channel_code: 'cash', bank_id: null, amount: 15000 },
    { channel_code: 'qris', bank_id: bank.id, amount: 10000 },
  ]);
  assert.throws(() => db.prepare('UPDATE payment_allocations SET amount = amount + 1 WHERE sale_ref = ?').run(result.refId), /payment allocations immutable/);
  assert.throws(() => db.prepare('DELETE FROM sale_documents WHERE ref_id = ?').run(result.refId), /sale documents immutable/);
});
test('sale can be split across cash qris and transfer debit in one atomic document', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(session.sessionId, bank.id, 'sale-doc-three-channels');
  input.payments = [
    { channelCode: 'cash', amount: 10000 },
    { channelCode: 'qris', amount: 9000, bankId: bank.id },
    { channelCode: 'transfer_debit', amount: 6000, bankId: bank.id },
  ];
  const result = postSaleDocument(db, input, policy);
  assert.equal(result.total, 24000); assert.equal(result.totalPaid, 25000); assert.equal(result.change, 1000);
  const channels = db.prepare('SELECT channel_code FROM payment_allocations WHERE sale_ref = ? ORDER BY id').all(result.refId) as Array<{ channel_code: string }>;
  assert.deepEqual(channels.map((row) => row.channel_code), ['cash', 'qris', 'transfer_debit']);
});

test('underpayment is rejected atomically without sale movements or allocations', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(session.sessionId, bank.id); input.payments[1].amount = 5000;
  assert.throws(() => postSaleDocument(db, input, policy), /payment total is less than sale total/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 2);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM payment_allocations').get() as { count: number }).count, 0);
});

test('rollback-poisoned sale documents consume probe budget for floor-passing override lines', () => {
  const db = openDb(); const { session } = fixture(db);
  const prober = testActor(['sale.create', 'sale.price_override'], { id: 'usr_rollback_prober' });
  // A poisoned trailing line rolls the document back after the probe line's
  // floor check passed, so without budget accounting the accept bit would be
  // free: no sale ever posts, yet the distinguishable error pair still
  // discloses the floor. Every floor bit observed without a committed sale
  // must consume the same per actor+item budget as a direct floor rejection.
  const poisonedProbe = (key: string) => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, deviceId: 'dev', idempotencyKey: key,
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2_000_000 }],
  }, policy);
  for (let round = 0; round < 4; round += 1) {
    assert.throws(() => poisonedProbe(`rollback-probe-${round}`), /insufficient stock/i);
  }
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: prober, deviceId: 'dev', idempotencyKey: 'rollback-probe-after-cap',
    lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 11000 }],
  }, policy), /price override validation limited/i, 'rollback-freed probe bits must consume the shared budget');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0, 'poisoned probes must never post a sale');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
});

test('sale document retry is idempotent and keeps original ref', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const first = postSaleDocument(db, saleInput(session.sessionId, bank.id), policy);
  const retry = postSaleDocument(db, saleInput(session.sessionId, bank.id), policy);
  assert.equal(retry.refId, first.refId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 2);
});
test('cash allocation rejects a meaningless settlement bank', () => {
  const db = openDb(); const { bank, session } = fixture(db);
  const input = saleInput(session.sessionId, bank.id, 'sale-cash-with-bank');
  input.payments = [{ channelCode: 'cash', amount: 24000, bankId: bank.id }];
  assert.throws(() => postSaleDocument(db, input, policy), /settlement bank not allowed/);
});


test('non-cash allocation requires active settlement bank', () => {
  const db = openDb(); const { session } = fixture(db);
  const input = saleInput(session.sessionId, 999);
  assert.throws(() => postSaleDocument(db, input, policy), /settlement bank not found or inactive/);
});

test('duplicate bank names are rejected with operational error', () => {
  const db = openDb(); createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  assert.throws(() => createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager }), /bank name already exists/);
  assert.throws(() => createBank(db, { name: 'sinarmas', kind: 'bank', actor: bankManager }), /bank name already exists/);
});
