import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { closeDrawerSession, createBank, openDrawerSession, postSaleDocument } from '../src/payments.ts';

const admin: Actor = { id: 'owner', role: 'admin', permissions: [] };
const cashier: Actor = { id: 'kasir-pagi', role: 'cashier', permissions: [] };
const policy: PostingPolicy = { allowNegativeStock: false };
function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan', 12000)");
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: admin, deviceId: 'dev', idempotencyKey: 'buy-1' });
  return db;
}

test('drawer close requires physical count and records expected counted difference', () => {
  const db = openDb();
  const bank = createBank(db, { name: 'Sinarmas', kind: 'bank' });
  const opened = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' });
  postSaleDocument(db, {
    locationId: 1, cashSessionId: opened.sessionId, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-1',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 15000 }, { channelCode: 'qris', amount: 10000, bankId: bank.id }],
  }, policy);
  const closed = closeDrawerSession(db, { sessionId: opened.sessionId, countedCash: 113500, actor: cashier, deviceId: 'dev', idempotencyKey: 'close-1' });
  assert.equal(closed.expectedCash, 114000); assert.equal(closed.countedCash, 113500); assert.equal(closed.difference, -500);
  assert.equal(closed.cashierId, cashier.id); assert.ok(closed.closedAt);
});

test('duplicate open drawer session is rejected while idempotent retry returns original', () => {
  const db = openDb();
  const input = { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' };
  const first = openDrawerSession(db, input);
  const retry = openDrawerSession(db, input);
  assert.equal(retry.sessionId, first.sessionId);
  assert.throws(() => openDrawerSession(db, { ...input, idempotencyKey: 'open-2' }), /open drawer session already exists/);
});
