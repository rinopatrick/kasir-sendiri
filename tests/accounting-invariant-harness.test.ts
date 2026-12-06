import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { inventoryValuationReconciliation, trialBalance } from '../src/accounting/read-models.ts';
import { openDrawerSession, postSaleDocument, type SaleDocumentInput } from '../src/payments.ts';
import { postAdjust, postPurchase, type Actor, type PostingPolicy } from '../src/posting.ts';
import { postInstantTransfer } from '../src/transfers.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner-invariant' });
const seller: Actor = testActor(['sale.create'], { id: 'cashier-invariant' });
const transferrer: Actor = testActor(['inventory.transfer.create'], { id: 'owner-invariant' });
const adjuster: Actor = testActor(['inventory.adjust.create'], { id: 'owner-invariant' });
const policy: PostingPolicy = { allowNegativeStock: false };

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'gudang', 'GDG')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'INV-1', 'invariant satu', 20000), (2, 'INV-2', 'invariant dua', 12000)");
  return db;
}

function purchase(db: DatabaseSync, itemId: number, locationId: number, qty: number, unitCost: number, key: string): void {
  postPurchase(db, {
    itemId,
    locationId,
    qty,
    unitCost,
    actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev-invariant',
    idempotencyKey: key,
  });
}

function stockQty(db: DatabaseSync, itemId: number, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = ? AND location_id = ?').get(itemId, locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

function ensureStock(db: DatabaseSync, itemId: number, locationId: number, qty: number, key: string, unitCost: number): void {
  if (stockQty(db, itemId, locationId) >= qty) return;
  purchase(db, itemId, locationId, qty + 2, unitCost, `${key}:stock-topup`);
}

function lcg(state: number): { value: number; state: number } {
  const nextState = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return { value: nextState / 0x100000000, state: nextState };
}

function deterministicOperations(seed: number): Array<Record<string, number | string>> {
  const base: Array<Record<string, number | string>> = [
    { type: 'sale', itemId: 1, locationId: 1, qty: 1 },
    { type: 'transfer', itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 1 },
    { type: 'adjust-negative', itemId: 1, locationId: 2, qty: -1 },
    { type: 'purchase', itemId: 1, locationId: 1, qty: 2, unitCost: 10037 },
    { type: 'sale', itemId: 2, locationId: 2, qty: 1 },
    { type: 'transfer', itemId: 2, fromLocationId: 2, toLocationId: 1, qty: 1 },
    { type: 'adjust-positive', itemId: 2, locationId: 1, qty: 1, unitCost: 6101 },
    { type: 'purchase', itemId: 2, locationId: 2, qty: 2, unitCost: 6037 },
    { type: 'sale', itemId: 1, locationId: 2, qty: 1 },
    { type: 'adjust-negative', itemId: 2, locationId: 1, qty: -1 },
  ];
  let state = seed >>> 0;
  for (let index = base.length - 1; index > 0; index -= 1) {
    const next = lcg(state);
    state = next.state;
    const swapIndex = Math.floor(next.value * (index + 1));
    [base[index], base[swapIndex]] = [base[swapIndex], base[index]];
  }
  return base;
}

function runScenario(seed: number): DatabaseSync {
  const db = openDb();
  purchase(db, 1, 1, 7, 10001 + seed, `seed-${seed}-initial-1-1`);
  purchase(db, 1, 2, 7, 10051 + seed, `seed-${seed}-initial-1-2`);
  purchase(db, 2, 1, 7, 6001 + seed, `seed-${seed}-initial-2-1`);
  purchase(db, 2, 2, 7, 6051 + seed, `seed-${seed}-initial-2-2`);
  const drawerSessions = new Map<number, number>();
  const operations = deterministicOperations(seed);
  operations.forEach((operation, index) => {
    const key = `seed-${seed}-op-${index}`;
    const itemId = Number(operation.itemId);
    if (operation.type === 'purchase') {
      purchase(db, itemId, Number(operation.locationId), Number(operation.qty), Number(operation.unitCost) + seed, key);
      return;
    }
    if (operation.type === 'transfer') {
      const fromLocationId = Number(operation.fromLocationId);
      const toLocationId = Number(operation.toLocationId);
      const qty = Number(operation.qty);
      ensureStock(db, itemId, fromLocationId, qty, key, 10091 + seed);
      postInstantTransfer(db, {
        itemId,
        qty,
        fromLoc: fromLocationId,
        toLoc: toLocationId,
        actor: transferrer,
        actorContext: postingActorContext(db, transferrer),
        deviceId: 'dev-invariant',
        idempotencyKey: key,
      }, policy);
      return;
    }
    if (operation.type === 'adjust-positive' || operation.type === 'adjust-negative') {
      const locationId = Number(operation.locationId);
      const qty = Number(operation.qty);
      if (qty < 0) ensureStock(db, itemId, locationId, -qty, key, 10093 + seed);
      postAdjust(db, {
        itemId,
        locationId,
        qty,
        ...(qty > 0 ? { unitCost: Number(operation.unitCost) + seed } : {}),
        actor: adjuster,
        actorContext: postingActorContext(db, adjuster),
        deviceId: 'dev-invariant',
        idempotencyKey: key,
        note: 'deterministic invariant adjustment',
      }, policy);
      return;
    }
    if (operation.type === 'sale') {
      const locationId = Number(operation.locationId);
      const qty = Number(operation.qty);
      ensureStock(db, itemId, locationId, qty, key, 10097 + seed);
      if (!drawerSessions.has(locationId)) {
        const session = openDrawerSession(db, {
          locationId,
          cashierId: seller.id,
          openingFloat: 0,
          deviceId: 'dev-invariant',
          idempotencyKey: `seed-${seed}-drawer-${locationId}`,
        });
        drawerSessions.set(locationId, session.sessionId);
      }
      const unitPrice = itemId === 1 ? 20000 : 12000;
      postSaleDocument(db, {
        locationId,
        cashSessionId: drawerSessions.get(locationId)!,
        actor: seller,
        deviceId: 'dev-invariant',
        idempotencyKey: key,
        lines: [{ itemId, qty, unitPrice }],
        payments: [{ channelCode: 'cash', amount: qty * unitPrice }],
        actorContext: postingActorContext(db, seller),
      } as SaleDocumentInput, policy);
      return;
    }
    throw new Error(`unknown invariant operation ${String(operation.type)}`);
  });
  return db;
}

function assertJournalSqlInvariants(db: DatabaseSync): void {
  const unbalanced = db.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT e.id
      FROM accounting_journal_entries e
      JOIN accounting_journal_lines l ON l.journal_id = e.id
      GROUP BY e.id
      HAVING COALESCE(SUM(l.debit_minor), 0) <> COALESCE(SUM(l.credit_minor), 0)
    )
  `).get() as { count: number };
  assert.equal(unbalanced.count, 0, 'every generated journal must balance exactly');
  const malformedLines = db.prepare(`
    SELECT COUNT(*) AS count FROM accounting_journal_lines
    WHERE (debit_minor > 0 AND credit_minor > 0) OR (debit_minor = 0 AND credit_minor = 0)
  `).get() as { count: number };
  assert.equal(malformedLines.count, 0, 'every journal line must carry exactly one nonzero side');
}

for (const seed of [11, 23, 37]) {
  test(`deterministic bounded posting combination ${seed} keeps journals balanced and inventory reconciliation exact`, () => {
    const db = runScenario(seed);
    assertJournalSqlInvariants(db);
    const ownerContext = seedIdentityActor(db, { userId: `report-owner-${seed}`, roleKey: 'owner', locationId: null });
    const trial = trialBalance(db, ownerContext, {});
    assert.equal((trial.totals as { debitMinor: string; creditMinor: string }).debitMinor, (trial.totals as { debitMinor: string; creditMinor: string }).creditMinor);
    const reconciliation = inventoryValuationReconciliation(db, ownerContext, {});
    const rows = reconciliation.rows as Array<{ status: string; differenceMinor: string | null }>;
    assert.equal(rows.length > 0, true);
    assert.deepEqual([...new Set(rows.map((row) => row.status))], ['matched']);
    assert.deepEqual([...new Set(rows.map((row) => row.differenceMinor))], ['0']);
  });
}
