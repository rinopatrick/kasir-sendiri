import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { closeDrawerSession, createBank, expectedDrawerCashMinor, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, type PostingPolicy } from '../src/posting.ts';
import { createSalesReturn } from '../src/sales-returns/service.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'AUDIT-RACE', 'audit race item', 12000)");
  const actor = testActor(['inventory.purchase.create', 'payment.bank.manage', 'sale.create', 'drawer.close'], {
    id: 'audit-race-owner',
    deviceId: 'dev-audit-race',
    sessionId: 'ses-audit-race',
  });
  const actorContext = postingActorContext(db, actor, 1);
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 10,
    unitCost: 8000,
    actor,
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: actor.deviceId!,
    idempotencyKey: 'audit-race-purchase',
  });
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.id,
    openingFloat: 100000,
    deviceId: actor.deviceId!,
    idempotencyKey: 'audit-race-open-drawer',
  });
  const bank = createBank(db, { name: 'Audit Bank', kind: 'bank', actor });
  return { db, actor, actorContext, drawer, bank };
}

test('audit repro: retrying the same logical sale with a fresh idempotency key double-posts stock payment and journal facts', () => {
  const { db, actor, actorContext, drawer } = fixture();
  const input = {
    locationId: 1,
    cashSessionId: drawer.sessionId,
    actor,
    actorContext,
    deviceId: actor.deviceId!,
    idempotencyKey: 'audit-logical-sale-key-a',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  };

  const first = postSaleDocument(db, input, policy);
  const sameKeyReplay = postSaleDocument(db, input, policy);
  assert.deepEqual(sameKeyReplay, first, 'the documented key-scoped contract replays an exact retry exactly once');

  const rotatedKey = postSaleDocument(db, { ...input, idempotencyKey: 'audit-logical-sale-key-b' }, policy);
  assert.notEqual(rotatedKey.refId, first.refId);
  const facts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM sale_documents WHERE idempotency_key IN ('audit-logical-sale-key-a', 'audit-logical-sale-key-b')) AS saleDocuments,
      (SELECT COUNT(*) FROM movements WHERE type = 'sale' AND ref_id IN (?, ?)) AS saleMovements,
      (SELECT COUNT(*) FROM payment_allocations WHERE sale_ref IN (?, ?)) AS paymentAllocations,
      (SELECT COUNT(*) FROM accounting_journal_entries WHERE source_type = 'sale' AND source_id IN (?, ?)) AS saleJournals
  `).get(first.refId, rotatedKey.refId, first.refId, rotatedKey.refId, `sale:${first.refId}`, `sale:${rotatedKey.refId}`) as Record<string, number>;

  assert.equal(facts.saleDocuments, 2, 'REPRO: both logical checkout attempts commit separate sale documents');
  assert.equal(facts.saleMovements, 2, 'REPRO: both logical checkout attempts commit separate stock movements');
  assert.equal(facts.paymentAllocations, 2, 'REPRO: both logical checkout attempts commit separate payment allocations');
  assert.equal(facts.saleJournals, 2, 'REPRO: both logical checkout attempts commit separate accounting journals');
  db.close();
});

function injectBeforeFirstBeginImmediate(db: DatabaseSync, inject: () => void): DatabaseSync {
  let armed = true;
  return new Proxy(db, {
    get(target, property) {
      if (property === 'exec') {
        return (sql: string) => {
          if (armed && sql.trim() === 'BEGIN IMMEDIATE') {
            armed = false;
            inject();
          }
          return target.exec(sql);
        };
      }
      const value = Reflect.get(target, property) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as DatabaseSync;
}

test('audit repro: a cash refund validated before its posting transaction can commit into a drawer closed in the check-transact window', () => {
  const { db, actor, actorContext, drawer, bank } = fixture();
  const sale = postSaleDocument(db, {
    locationId: 1,
    cashSessionId: drawer.sessionId,
    actor,
    actorContext,
    deviceId: actor.deviceId!,
    idempotencyKey: 'audit-refund-window-sale',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [
      { channelCode: 'cash', amount: 12000 },
      { channelCode: 'qris', amount: 12000, bankId: bank.id },
    ],
  }, policy);
  const saleMovementId = sale.movementIds[0];
  const cashAllocationId = Number((db.prepare("SELECT id FROM payment_allocations WHERE sale_ref = ? AND channel_code = 'cash'").get(sale.refId) as { id: number }).id);
  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), 11200000n);

  let injectedClose = false;
  const racedDb = injectBeforeFirstBeginImmediate(db, () => {
    injectedClose = true;
    closeDrawerSession(db, {
      sessionId: drawer.sessionId,
      countedCash: 112000,
      actor,
      deviceId: actor.deviceId!,
      idempotencyKey: 'audit-refund-window-close',
    });
  });

  const returned = createSalesReturn(racedDb, {
    idempotencyKey: 'audit-refund-window-return',
    receiptMode: 'anchored',
    referenceSaleRef: sale.refId,
    locationId: 1,
    cashSessionId: drawer.sessionId,
    reasonCategory: 'customer_changed_mind',
    reasonNote: 'race repro',
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  }, policy, actorContext);

  assert.equal(injectedClose, true, 'the fault injection must occur after refund prechecks and before BEGIN IMMEDIATE');
  assert.equal(returned.idempotentReplay, false);
  const session = db.prepare('SELECT closed_at AS closedAt FROM cash_sessions WHERE id = ?').get(drawer.sessionId) as { closedAt: string | null };
  const refundAllocation = db.prepare('SELECT cash_session_id AS cashSessionId FROM refund_allocations WHERE return_id = ?').get(returned.returnId) as { cashSessionId: number };
  assert.notEqual(session.closedAt, null);
  assert.equal(refundAllocation.cashSessionId, drawer.sessionId, 'REPRO: refund commits into an already-closed drawer because open/cash checks are not repeated inside the posting transaction');
  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), 10000000n, 'the closed drawer cash expectation is mutated after the close snapshot');
  db.close();
});
