import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postAdjust, postPurchase, postReversal, postSale, type Actor, type PostingPolicy } from '../src/posting.ts';
import { postInstantTransfer } from '../src/transfers.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const seller: Actor = testActor(['sale.create'], { id: 'kasir' });
const transferrer: Actor = testActor(['inventory.transfer.create'], { id: 'owner' });
const adjuster: Actor = testActor(['inventory.adjust.create'], { id: 'owner' });
const reverser: Actor = testActor(['inventory.reversal.create'], { id: 'owner' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'gudang', 'GDG')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-1', 'item satu', 20000)");
  return db;
}

function purchaseInput(db: DatabaseSync, locationId: number, qty: number, unitCost: number, key: string) {
  return {
    itemId: 1,
    locationId,
    qty,
    unitCost,
    actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev',
    idempotencyKey: key,
  };
}

function journalLines(db: DatabaseSync, sourceId: string) {
  return db.prepare(`
    SELECT a.code, l.debit_minor AS debit, l.credit_minor AS credit
    FROM accounting_journal_lines l
    JOIN accounting_journal_entries j ON j.id = l.journal_id
    JOIN accounting_accounts a ON a.id = l.account_id
    WHERE j.source_id = ?
    ORDER BY l.line_no
  `).all(sourceId) as Array<{ code: string; debit: number | bigint; credit: number | bigint }>;
}

test('purchase posts inventory and cash journal atomically with exact minor units', () => {
  const db = openDb();
  postPurchase(db, purchaseInput(db, 1, 2.5, 8000, 'purchase-cash'));
  assert.deepEqual(journalLines(db, 'purchase:purchase-cash').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 2000000, 0],
    ['1000', 0, 2000000],
  ]);
});

test('moving average cost is company-wide per ADR while quantity remains location-scoped', () => {
  const db = openDb();
  postPurchase(db, purchaseInput(db, 1, 1, 8000, 'buy-l1'));
  postPurchase(db, purchaseInput(db, 2, 1, 16000, 'buy-l2'));
  const result = postInstantTransfer(db, {
    itemId: 1, qty: 1, fromLoc: 2, toLoc: 1,
    actor: transferrer, actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-company-cost',
  }, policy);
  const rows = db.prepare('SELECT qty, unit_cost FROM movements WHERE type = ? ORDER BY id').all('transfer') as Array<{ qty: number; unit_cost: number }>;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].unit_cost, 12000);
  assert.equal(rows[1].unit_cost, 12000);
  assert.equal(result.movementIds.length, 2);
  assert.equal((db.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = 1').get() as { qty: number }).qty, 2);
  assert.equal((db.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = 2').get() as { qty: number }).qty, 0);
});

test('transfer and adjustment write valuation-preserving and adjustment journals', () => {
  const db = openDb();
  postPurchase(db, purchaseInput(db, 1, 2, 8000, 'buy-transfer-adjust'));
  postInstantTransfer(db, {
    itemId: 1, qty: 1, fromLoc: 1, toLoc: 2,
    actor: transferrer, actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-journal',
  }, policy);
  assert.deepEqual(journalLines(db, 'transfer:transfer-journal').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 800000, 0],
    ['1200', 0, 800000],
  ]);
  postAdjust(db, {
    itemId: 1, locationId: 1, qty: -1, actor: adjuster, actorContext: postingActorContext(db, adjuster),
    deviceId: 'dev', idempotencyKey: 'adjust-loss', note: 'barang rusak',
  }, policy);
  assert.deepEqual(journalLines(db, 'adjustment:adjust-loss').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['5100', 800000, 0],
    ['1200', 0, 800000],
  ]);
});

test('sale reversal posts inventory-only correction and does not fabricate cash or revenue reversal', () => {
  const db = openDb();
  postPurchase(db, purchaseInput(db, 1, 2, 8000, 'buy-reversal'));
  const sale = postSale(db, {
    itemId: 1, locationId: 1, qty: 1, unitPrice: 20000, actor: seller, deviceId: 'dev', idempotencyKey: 'sale-reversal', refId: 'sale-reversal-ref',
  }, policy);
  assert.equal(sale.movementIds.length, 1);
  postReversal(db, {
    refId: 'sale-reversal-ref', actor: reverser, actorContext: postingActorContext(db, reverser),
    deviceId: 'dev', idempotencyKeyPrefix: 'reverse-sale', note: 'salah scan',
  }, policy);
  const lines = journalLines(db, 'reversal:reverse-sale');
  assert.deepEqual(lines.map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 800000, 0],
    ['5000', 0, 800000],
  ]);
  assert.equal(lines.some((row) => row.code === '1000' || row.code === '4000'), false);
});

test('purchase and adjustment reversals use inventory-only corrections without cash or payable fabrication', () => {
  const db = openDb();
  postPurchase(db, { ...purchaseInput(db, 1, 2, 8000, 'buy-reverse-purchase'), refId: 'purchase-ref-reverse' });
  postReversal(db, {
    refId: 'purchase-ref-reverse', actor: reverser, actorContext: postingActorContext(db, reverser),
    deviceId: 'dev', idempotencyKeyPrefix: 'reverse-purchase', note: 'salah pembelian',
  }, policy);
  assert.deepEqual(journalLines(db, 'reversal:reverse-purchase').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['5100', 1600000, 0],
    ['1200', 0, 1600000],
  ]);

  postPurchase(db, purchaseInput(db, 1, 2, 8000, 'buy-reverse-adjust'));
  postAdjust(db, {
    itemId: 1, locationId: 1, qty: -1, actor: adjuster, actorContext: postingActorContext(db, adjuster),
    deviceId: 'dev', idempotencyKey: 'adjust-to-reverse', refId: 'adjust-ref-reverse', note: 'barang rusak',
  }, policy);
  postReversal(db, {
    refId: 'adjust-ref-reverse', actor: reverser, actorContext: postingActorContext(db, reverser),
    deviceId: 'dev', idempotencyKeyPrefix: 'reverse-adjust', note: 'salah adjustment',
  }, policy);
  assert.deepEqual(journalLines(db, 'reversal:reverse-adjust').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 800000, 0],
    ['5100', 0, 800000],
  ]);
});

test('transfer reversal posts exact inverse valuation movement back to the origin location', () => {
  const db = openDb();
  postPurchase(db, { ...purchaseInput(db, 1, 2, 8000, 'buy-reverse-transfer') });
  postInstantTransfer(db, {
    itemId: 1, qty: 1, fromLoc: 1, toLoc: 2,
    actor: transferrer, actorContext: postingActorContext(db, transferrer), deviceId: 'dev', idempotencyKey: 'transfer-to-reverse',
  }, policy);
  const refId = (db.prepare("SELECT ref_id FROM movements WHERE type = 'transfer' LIMIT 1").get() as { ref_id: string }).ref_id;
  postReversal(db, {
    refId, actor: reverser, actorContext: postingActorContext(db, reverser),
    deviceId: 'dev', idempotencyKeyPrefix: 'reverse-transfer', note: 'salah transfer',
  }, policy);
  assert.deepEqual(journalLines(db, 'reversal:reverse-transfer').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 800000, 0],
    ['1200', 0, 800000],
  ]);
});

test('credit and mixed purchase allocations require real supplier dimensions and post exact payable splits', () => {
  const db = openDb();
  db.prepare("INSERT INTO accounting_counterparties(id, type, display_name, active, created_by) VALUES ('sup-1', 'supplier', 'Supplier Satu', 1, 'test')").run();
  postPurchase(db, {
    ...purchaseInput(db, 1, 1, 10000, 'purchase-credit'),
    settlement: { kind: 'on_account' as const, counterpartyType: 'supplier', counterpartyId: 'sup-1', dueDate: '2026-12-31' },
  });
  assert.deepEqual(journalLines(db, 'purchase:purchase-credit').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 1000000, 0],
    ['2000', 0, 1000000],
  ]);

  postPurchase(db, {
    ...purchaseInput(db, 1, 1, 12000, 'purchase-mixed'),
    settlement: {
      kind: 'mixed' as const,
      supplier: { counterpartyType: 'supplier', counterpartyId: 'sup-1' },
      allocations: [
        { kind: 'cash' as const, amountMinor: 500000n },
        { kind: 'supplier_deposit' as const, amountMinor: 300000n },
        { kind: 'credit' as const, amountMinor: 400000n, dueDate: '2026-12-31' },
      ],
    },
  });
  assert.deepEqual(journalLines(db, 'purchase:purchase-mixed').map((row) => [row.code, Number(row.debit), Number(row.credit)]), [
    ['1200', 1200000, 0],
    ['1000', 0, 500000],
    ['1300', 0, 300000],
    ['2000', 0, 400000],
  ]);
});

test('journal failure rolls back purchase movement and posting request atomically', () => {
  const db = openDb();
  const input = {
    ...purchaseInput(db, 1, 1, 10000, 'purchase-missing-supplier'),
    settlement: { kind: 'on_account' as const, counterpartyType: 'supplier', counterpartyId: 'missing', dueDate: '2026-12-31' },
  };
  assert.throws(() => postPurchase(db, input), /counterparty dimension/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM posting_requests').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 0);
});

test('purchase replay survives actor session rotation and mixed bigint allocation canonicalization', () => {
  const db = openDb();
  db.prepare("INSERT INTO accounting_counterparties(id, type, display_name, active, created_by) VALUES ('sup-1', 'supplier', 'Supplier Satu', 1, 'test')").run();
  const rotating = testActor(['inventory.purchase.create'], { id: 'rotating-owner', sessionId: 'rotating-session-1', deviceId: 'rotating-device' });
  const input = {
    ...purchaseInput(db, 1, 1, 10000, 'purchase-rotate'),
    actor: rotating,
    actorContext: postingActorContext(db, rotating),
    settlement: {
      kind: 'mixed' as const,
      supplier: { counterpartyType: 'supplier', counterpartyId: 'sup-1' },
      allocations: [
        { kind: 'cash' as const, amountMinor: 250000n },
        { kind: 'credit' as const, amountMinor: 750000n, dueDate: '2026-12-31' },
      ],
    },
  };
  const first = postPurchase(db, input);
  const rotatedActor = testActor(['inventory.purchase.create'], { id: 'rotating-owner', sessionId: 'rotating-session-2', deviceId: 'rotating-device' });
  const replay = postPurchase(db, { ...input, actor: rotatedActor, actorContext: postingActorContext(db, rotatedActor) });
  assert.deepEqual(replay, first);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 1);
});

test('purchase without full actor context or explicit settlement fails before any movement', () => {
  const db = openDb();
  const base = purchaseInput(db, 1, 1, 8000, 'missing-evidence');
  assert.throws(() => postPurchase(db, { ...base, actorContext: undefined as never }), /actor context/i);
  assert.throws(() => postPurchase(db, { ...base, settlement: undefined as never }), /settlement/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 0);
});


test('transfer adjustment and reversal without full actor context fail before inventory side effects', () => {
  const db = openDb();
  postPurchase(db, purchaseInput(db, 1, 2, 8000, 'actor-context-seed'));
  const beforeMovements = (db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count;
  const beforeJournals = (db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count;
  assert.throws(() => postInstantTransfer(db, {
    itemId: 1, qty: 1, fromLoc: 1, toLoc: 2,
    actor: transferrer, actorContext: undefined as never, deviceId: 'dev', idempotencyKey: 'transfer-no-actor-context',
  }, policy), /actor context/i);
  assert.throws(() => postAdjust(db, {
    itemId: 1, locationId: 1, qty: -1,
    actor: adjuster, actorContext: undefined as never, deviceId: 'dev', idempotencyKey: 'adjust-no-actor-context', note: 'missing context probe',
  }, policy), /actor context/i);
  assert.throws(() => postReversal(db, {
    refId: 'actor-context-seed', actor: reverser, actorContext: undefined as never,
    deviceId: 'dev', idempotencyKeyPrefix: 'reverse-no-actor-context', note: 'missing context probe',
  }, policy), /actor context/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, beforeMovements);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, beforeJournals);
});
