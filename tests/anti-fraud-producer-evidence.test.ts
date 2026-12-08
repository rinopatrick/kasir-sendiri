import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postAdjust, postPurchase, postReversal, type PostingPolicy } from '../src/posting.ts';
import { closeDrawerSession, openDrawerSession, postSaleDocument, type SaleDocumentInput } from '../src/payments.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const purchaser = testActor(['inventory.purchase.create'], { id: 'owner' });
const cashier = testActor(['sale.create', 'sale.price_override'], { id: 'kasir' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-1', 'item satu', 10000)");
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 10, unitCost: 6000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'dev', idempotencyKey: 'purchase-1',
  });
  return db;
}

function postSale(db: DatabaseSync, key = 'sale-1') {
  const session = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: `open-${key}` });
  const input: SaleDocumentInput = {
    locationId: 1, cashSessionId: session.sessionId, actor: cashier, deviceId: 'dev', idempotencyKey: key,
    lines: [{ itemId: 1, qty: 2, unitPrice: 9000, discountPercent: 10 }],
    payments: [{ channelCode: 'cash', amount: 17000 }],
    exactInput: {
      lines: [{ itemId: 1, qty: '2', unitPriceMinor: '900000', discountPercent: '10' }],
      payments: [{ channelCode: 'cash', amountMinor: '1700000' }],
    },
    actorContext: postingActorContext(db, cashier),
  };
  return postSaleDocument(db, input, policy);
}

test('exact sale posting atomically captures immutable exact line and payment evidence plus domain audit', () => {
  const db = openDb();
  const result = postSale(db);
  const line = db.prepare('SELECT * FROM fraud_sale_line_evidence').get() as Record<string, unknown>;
  assert.equal(String(line.sale_ref), result.refId);
  assert.equal(Number(line.qty_units), 2000000);
  assert.equal(Number(line.list_unit_price_minor), 1000000);
  assert.equal(Number(line.unit_price_minor), 900000);
  assert.equal(Number(line.discount_percent_units), 10000000);
  assert.equal(Number(line.unit_cost_minor), 600000);
  const payment = db.prepare('SELECT * FROM fraud_sale_payment_evidence').get() as Record<string, unknown>;
  assert.equal(String(payment.sale_ref), result.refId);
  assert.equal(Number(payment.amount_minor), 1700000);
  assert.equal(Number(payment.posted_requires_bank), 0);
  assert.equal(Number(payment.posted_affects_cash_drawer), 1);
  const audit = db.prepare("SELECT action, object_id FROM audit_events WHERE action = 'sale.document.posted'").get() as Record<string, unknown>;
  assert.equal(String(audit.object_id), result.refId);
});

test('legacy-only sale posting does not manufacture exact fraud evidence', () => {
  const db = openDb();
  const session = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-legacy-provenance' });
  postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: cashier, deviceId: 'dev', idempotencyKey: 'legacy-provenance-sale',
    lines: [{ itemId: 1, qty: 2, unitPrice: 9000, discountPercent: 10 }],
    payments: [{ channelCode: 'cash', amount: 17000 }],
    actorContext: postingActorContext(db, cashier),
  }, policy);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_sale_line_evidence').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_sale_payment_evidence').get() as { count: number }).count, 0);
});

test('idempotent replay re-reads outcome without duplicate evidence or duplicate sale posting audit', () => {
  const db = openDb();
  const first = postSale(db);
  const replay = postSale(db);
  assert.equal(replay.refId, first.refId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_sale_line_evidence').get() as { count: number }).count, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_sale_payment_evidence').get() as { count: number }).count, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'sale.document.posted'").get() as { count: number }).count, 1);
});

test('sale posting failure leaves no orphan evidence rows', () => {
  const db = openDb();
  const session = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-fail' });
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor: cashier, deviceId: 'dev', idempotencyKey: 'sale-fail',
    lines: [{ itemId: 1, qty: 99, unitPrice: 10000 }],
    payments: [{ channelCode: 'cash', amount: 990000 }],
    actorContext: postingActorContext(db, cashier),
  }, policy), /stock/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_sale_line_evidence').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM fraud_sale_payment_evidence').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'sale.document.posted'").get() as { count: number }).count, 0);
});


test('drawer close writes exact immutable domain audit snapshot atomically and replay does not duplicate it', () => {
  const db = openDb();
  const closer = testActor(['drawer.close'], { id: 'kasir' });
  const session = openDrawerSession(db, { locationId: 1, cashierId: 'kasir', openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-close-audit' });
  const result = closeDrawerSession(db, { sessionId: session.sessionId, countedCash: 99500, actor: closer, deviceId: 'dev', idempotencyKey: 'close-audit' });
  const audit = db.prepare("SELECT * FROM audit_events WHERE action = 'drawer.session.closed'").get() as Record<string, unknown> | undefined;
  assert.ok(audit);
  assert.equal(String(audit.object_id), String(session.sessionId));
  const replay = closeDrawerSession(db, { sessionId: session.sessionId, countedCash: 99500, actor: closer, deviceId: 'dev', idempotencyKey: 'close-audit' });
  assert.equal(replay.sessionId, result.sessionId);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'drawer.session.closed'").get() as { count: number }).count, 1);
});

test('inventory adjust and reversal write required domain audit atomically without duplicate on replay', () => {
  const db = openDb();
  const inventoryActor = testActor(['inventory.adjust.create', 'inventory.reversal.create'], { id: 'owner-inv' });
  const context = postingActorContext(db, inventoryActor);
  postAdjust(db, {
    itemId: 1, locationId: 1, qty: 1, unitCost: 6000, actor: inventoryActor, actorContext: context,
    deviceId: 'dev', idempotencyKey: 'adjust-audit', note: 'koreksi test', refId: 'ADJ-AUDIT',
  }, { allowNegativeStock: false });
  postReversal(db, {
    refId: 'ADJ-AUDIT', actor: inventoryActor, actorContext: context, deviceId: 'dev', idempotencyKeyPrefix: 'reverse-audit', note: 'balik koreksi',
  }, { allowNegativeStock: false });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.adjust.posted'").get() as { count: number }).count, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.reversal.posted'").get() as { count: number }).count, 1);
  postAdjust(db, {
    itemId: 1, locationId: 1, qty: 1, unitCost: 6000, actor: inventoryActor, actorContext: context,
    deviceId: 'dev', idempotencyKey: 'adjust-audit', note: 'koreksi test', refId: 'ADJ-AUDIT',
  }, { allowNegativeStock: false });
  postReversal(db, {
    refId: 'ADJ-AUDIT', actor: inventoryActor, actorContext: context, deviceId: 'dev', idempotencyKeyPrefix: 'reverse-audit', note: 'balik koreksi',
  }, { allowNegativeStock: false });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.adjust.posted'").get() as { count: number }).count, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.reversal.posted'").get() as { count: number }).count, 1);
});
