import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { closeDrawerSession, createBank, openDrawerSession, postSaleDocument } from '../src/payments.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const bankManager: Actor = testActor(['payment.bank.manage'], { id: 'owner' });
const cashier: Actor = testActor(['sale.create', 'drawer.close'], { id: 'kasir-pagi' });
const policy: PostingPolicy = { allowNegativeStock: false };
function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan', 12000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  return db;
}

test('drawer close requires physical count and records expected counted difference', () => {
  const db = openDb();
  const bank = createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  const opened = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' });
  postSaleDocument(db, {
    locationId: 1, cashSessionId: opened.sessionId, actor: cashier, actorContext: postingActorContext(db, cashier), deviceId: 'dev', idempotencyKey: 'sale-1',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 15000 }, { channelCode: 'qris', amount: 10000, bankId: bank.id }],
  }, policy);
  const closed = closeDrawerSession(db, { sessionId: opened.sessionId, countedCash: 113500, actor: cashier, deviceId: 'dev', idempotencyKey: 'close-1' });
  assert.equal(closed.expectedCash, 114000); assert.equal(closed.countedCash, 113500); assert.equal(closed.difference, -500);
  assert.equal(closed.cashierId, cashier.id); assert.equal(closed.closedBy, cashier.id); assert.ok(closed.closedAt);
});

test('duplicate open drawer session is rejected while idempotent retry returns original', () => {
  const db = openDb();
  const input = { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' };
  const first = openDrawerSession(db, input);
  const retry = openDrawerSession(db, input);
  assert.equal(retry.sessionId, first.sessionId);
  assert.throws(() => openDrawerSession(db, { ...input, idempotencyKey: 'open-2' }), /open drawer session already exists/);
});

test('cash expectation follows configurable drawer-affecting channel rather than hardcoded channel code', () => {
  const db = openDb();
  db.exec("INSERT INTO payment_channels(code, name, requires_bank, active, sort_order, affects_cash_drawer) VALUES ('cash_foreign', 'Tunai Valas', 0, 1, 4, 1)");
  db.exec("INSERT INTO accounting_channel_custody_versions(id, channel_code, custody, bank_id, active, reason, created_by) VALUES ('custody-cash-foreign-test', 'cash_foreign', 'cash_drawer', NULL, 1, 'test custom cash channel', 'system')");
  const opened = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 1000, deviceId: 'dev', idempotencyKey: 'open-custom-cash' });
  postSaleDocument(db, {
    locationId: 1, cashSessionId: opened.sessionId, actor: cashier, actorContext: postingActorContext(db, cashier), deviceId: 'dev', idempotencyKey: 'sale-custom-cash',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash_foreign', amount: 12000 }],
  }, policy);
  const closed = closeDrawerSession(db, { sessionId: opened.sessionId, countedCash: 13000, actor: cashier, deviceId: 'dev', idempotencyKey: 'close-custom-cash' });
  assert.equal(closed.expectedCash, 13000);
});

test('sale is rejected after drawer close and close retry stays idempotent', () => {
  const db = openDb();
  const bank = createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  const opened = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-close-retry' });
  const sale = {
    locationId: 1, cashSessionId: opened.sessionId, actor: cashier, actorContext: postingActorContext(db, cashier), deviceId: 'dev', idempotencyKey: 'sale-before-close',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  };
  postSaleDocument(db, sale, policy);
  const closeInput = { sessionId: opened.sessionId, countedCash: 112000, actor: cashier, actorContext: postingActorContext(db, cashier), deviceId: 'dev', idempotencyKey: 'close-retry' };
  const closed = closeDrawerSession(db, closeInput);
  const retry = closeDrawerSession(db, closeInput);
  assert.equal(retry.sessionId, closed.sessionId); assert.equal(retry.difference, closed.difference);
  assert.throws(() => postSaleDocument(db, { ...sale, idempotencyKey: 'sale-after-close' }, policy), /open drawer session required/);
});
