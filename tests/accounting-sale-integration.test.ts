import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { createBank, openDrawerSession, postSaleDocument, type SaleDocumentInput } from '../src/payments.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const bankManager: Actor = testActor(['payment.bank.manage'], { id: 'owner' });
const cashier: Actor = testActor(['sale.create', 'sale.price_override'], { id: 'kasir' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-1', 'item satu', 100000), (2, 'ITEM-2', 'item dua', 12000)");
  return db;
}

function stock(db: DatabaseSync, itemId: number, qty: number, unitCost: number, key: string): void {
  postPurchase(db, {
    itemId, locationId: 1, qty, unitCost, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev', idempotencyKey: key,
  });
}

function fixture(db: DatabaseSync) {
  const bank = createBank(db, { name: 'Sinarmas', kind: 'bank', actor: bankManager });
  const session = openDrawerSession(db, { locationId: 1, cashierId: cashier.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: `open-${Math.random()}` });
  return { bank, session };
}

function saleInput(db: DatabaseSync, sessionId: number, key: string): Omit<SaleDocumentInput, 'actorContext'> & { actorContext?: SaleDocumentInput['actorContext'] } {
  return {
    locationId: 1, cashSessionId: sessionId, actor: cashier, deviceId: 'dev', idempotencyKey: key,
    lines: [{ itemId: 1, qty: 1, unitPrice: 100000, discountPercent: 10 }],
    payments: [{ channelCode: 'cash', amount: 100000 }],
    actorContext: postingActorContext(db, cashier),
  };
}

function journalLines(db: DatabaseSync, sourceId: string) {
  return db.prepare(`
    SELECT a.code, l.debit_minor AS debit, l.credit_minor AS credit, l.item_id AS itemId, l.payment_channel_code AS channelCode
    FROM accounting_journal_lines l
    JOIN accounting_journal_entries j ON j.id = l.journal_id
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE j.source_id = ?
    ORDER BY l.line_no
  `).all(sourceId) as Array<{ code: string; debit: number | bigint; credit: number | bigint; itemId: number | null; channelCode: string | null }>;
}

function compactLines(db: DatabaseSync, sourceId: string) {
  return journalLines(db, sourceId).map((row) => [row.code, Number(row.debit), Number(row.credit)]);
}

test('cash sale with explicit discount posts exact revenue discount cash and COGS journal atomically', () => {
  const db = openDb();
  stock(db, 1, 2, 60000, 'buy-sale-discount');
  const { session } = fixture(db);
  const result = postSaleDocument(db, saleInput(db, session.sessionId, 'sale-discount') as SaleDocumentInput, policy);
  assert.deepEqual(compactLines(db, `sale:${result.refId}`), [
    ['5000', 6000000, 0],
    ['1200', 0, 6000000],
    ['1000', 9000000, 0],
    ['4100', 1000000, 0],
    ['4000', 0, 10000000],
  ]);
});

test('split tender maps cash and QRIS custody exactly while cash change never becomes revenue', () => {
  const db = openDb();
  stock(db, 1, 1, 60000, 'buy-split-a');
  stock(db, 2, 2, 3500, 'buy-split-b');
  const { bank, session } = fixture(db);
  const input = {
    ...saleInput(db, session.sessionId, 'sale-split'),
    lines: [
      { itemId: 1, qty: 1, unitPrice: 100000 },
      { itemId: 2, qty: 2, unitPrice: 12000 },
    ],
    payments: [
      { channelCode: 'cash', amount: 15000 },
      { channelCode: 'qris', amount: 110000, bankId: bank.id },
    ],
  } as SaleDocumentInput;
  const result = postSaleDocument(db, input, policy);
  assert.equal(result.total, 124000);
  assert.equal(result.change, 1000);
  assert.deepEqual(compactLines(db, `sale:${result.refId}`).filter(([code]) => ['1000', '1020', '4000'].includes(String(code))), [
    ['1020', 11000000, 0],
    ['1000', 1400000, 0],
    ['4000', 0, 12400000],
  ]);
  const clearing = journalLines(db, `sale:${result.refId}`).find((row) => row.code === '1020');
  assert.equal(clearing?.channelCode, 'qris');
});

test('journal posting failure rolls back sale document movements allocations and posting request atomically', () => {
  const db = openDb();
  stock(db, 1, 2, 60000, 'buy-sale-rollback');
  const { session } = fixture(db);
  db.prepare("UPDATE accounting_accounts SET active = 0 WHERE code = '4000'").run();
  const beforeMovements = (db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count;
  assert.throws(() => postSaleDocument(db, saleInput(db, session.sessionId, 'sale-journal-rollback') as SaleDocumentInput, policy), /inactive|not found|account/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, beforeMovements);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM payment_allocations').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'sale-journal-rollback'").get() as { count: number }).count, 0);
});

test('idempotent replay returns original sale result without duplicating journal entries', () => {
  const db = openDb();
  stock(db, 1, 2, 60000, 'buy-sale-replay');
  const { session } = fixture(db);
  const input = saleInput(db, session.sessionId, 'sale-replay') as SaleDocumentInput;
  const first = postSaleDocument(db, input, policy);
  const replay = postSaleDocument(db, input, policy);
  assert.deepEqual(replay, first);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'").get() as { count: number }).count, 1);
});

test('price override alone is not accounting discount while explicit discount posts contra revenue', () => {
  const db = openDb();
  stock(db, 1, 3, 60000, 'buy-override-discount');
  const { session } = fixture(db);
  const overrideActor = testActor(['sale.create', 'sale.price_override'], { id: 'kasir-senior' });
  const overrideInput = {
    ...saleInput(db, session.sessionId, 'sale-price-override'),
    actor: overrideActor,
    actorContext: postingActorContext(db, overrideActor),
    lines: [{ itemId: 1, qty: 1, unitPrice: 95000 }],
    payments: [{ channelCode: 'cash', amount: 95000 }],
  } as SaleDocumentInput;
  const overrideResult = postSaleDocument(db, overrideInput, policy);
  assert.equal(journalLines(db, `sale:${overrideResult.refId}`).some((row) => row.code === '4100'), false);

  const explicitInput = saleInput(db, session.sessionId, 'sale-explicit-discount') as SaleDocumentInput;
  const explicitResult = postSaleDocument(db, explicitInput, policy);
  assert.equal(journalLines(db, `sale:${explicitResult.refId}`).some((row) => row.code === '4100' && Number(row.debit) === 1000000), true);
});

test('non-cash overpay with cash change credits cash drawer exactly without a plug', () => {
  const db = openDb();
  stock(db, 1, 1, 60000, 'buy-overpay');
  const { bank, session } = fixture(db);
  const input = {
    ...saleInput(db, session.sessionId, 'sale-overpay-qris'),
    lines: [{ itemId: 1, qty: 1, unitPrice: 90000 }],
    payments: [{ channelCode: 'qris', amount: 100000, bankId: bank.id }],
  } as SaleDocumentInput;
  const result = postSaleDocument(db, input, policy);
  assert.deepEqual(compactLines(db, `sale:${result.refId}`).filter(([code]) => ['1000', '1020', '4000'].includes(String(code))), [
    ['1020', 10000000, 0],
    ['1000', 0, 1000000],
    ['4000', 0, 9000000],
  ]);
});

test('stored float conversion mismatch hard-fails instead of posting a tolerant or plugged journal', () => {
  const db = openDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (3, 'DECIMAL', 'decimal item', 2)");
  postPurchase(db, {
    itemId: 3, locationId: 1, qty: 10, unitCost: 1, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev', idempotencyKey: 'buy-decimal',
  });
  const { session } = fixture(db);
  const input = {
    ...saleInput(db, session.sessionId, 'sale-float-mismatch'),
    lines: [{ itemId: 3, qty: 3, unitPrice: 1.005 }],
    payments: [{ channelCode: 'cash', amount: 3.015 }],
  } as SaleDocumentInput;
  assert.throws(() => postSaleDocument(db, input, policy), /stored money.*exact|float.*exact|mismatch|precision unsupported/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
});

test('postSaleDocument without full actor context hard-fails before any sale side effect', () => {
  const db = openDb();
  stock(db, 1, 1, 60000, 'buy-no-actor-context');
  const { session } = fixture(db);
  const input = saleInput(db, session.sessionId, 'sale-no-actor-context');
  delete input.actorContext;
  assert.throws(() => postSaleDocument(db, input as SaleDocumentInput, policy), /actor context/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number }).count, 0);
});
