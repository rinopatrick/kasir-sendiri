import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { readJournalEntry } from '../src/accounting/journal-service.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { createBank, openDrawerSession, postSaleDocument, type SaleDocumentInput } from '../src/payments.ts';
import { postPurchase, postReversal, postTransfer, type Actor, type PostingPolicy } from '../src/posting.ts';
import { postReceivablePayment, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
import { readInAppDigest, upsertReminderConfig } from '../src/receivable-reminders/service.ts';
import { OpnameDomainError } from '../src/opname/primitives.ts';
import { insertExactInventoryMovement } from '../src/opname/stock.ts';
import {
  activateOpnameSession,
  approveOpnameReview,
  createOpnameSession,
  submitOpnameCount,
  submitOpnameReview,
} from '../src/opname/session-service.ts';
import { postOpnameSession } from '../src/opname/posting-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';
import { seedReceivableReminderItems } from './helpers/receivable-reminder-fixtures.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function opnameError(fn: () => unknown): OpnameDomainError {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof OpnameDomainError, `expected OpnameDomainError, got ${String(error)}`);
    return error;
  }
  throw new Error('expected function to throw');
}

function reminderConfig(timezone: string) {
  return {
    timezone,
    sendTime: '07:00',
    h7Enabled: true,
    h1Enabled: true,
    dueTodayEnabled: true,
    overdueEnabled: true,
    privacyMode: 'detail' as const,
  };
}

test('Asia/Jakarta business date flips at 17:00 UTC while abbreviated WIB is rejected', () => {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: 'owner-timezone', roleKey: 'owner', locationId: 1 });
  upsertReminderConfig(db, actor, reminderConfig('Asia/Jakarta'));
  assert.throws(() => upsertReminderConfig(db, actor, reminderConfig('WIB')), /valid IANA timezone/);
  seedReceivableReminderItems(db, [
    {
      invoiceId: 'INV-WIB-BOUNDARY',
      customerId: 'cust-wib',
      customerName: 'PT Batas WIB',
      locationId: 1,
      documentDate: '2026-12-01',
      dueDate: '2026-12-07',
      originalAmountMinor: 125000n,
    },
  ]);

  const beforeWibMidnight = readInAppDigest(db, actor, { locationId: 1, now: new Date('2026-12-06T16:59:59.999Z') });
  assert.equal(beforeWibMidnight.businessDate, '2026-12-06');
  assert.equal(beforeWibMidnight.buckets.h1.count, 1);
  assert.equal(beforeWibMidnight.buckets.due_today.count, 0);

  const atWibMidnight = readInAppDigest(db, actor, { locationId: 1, now: new Date('2026-12-06T17:00:00.000Z') });
  assert.equal(atWibMidnight.businessDate, '2026-12-07');
  assert.equal(atWibMidnight.buckets.h1.count, 0);
  assert.equal(atWibMidnight.buckets.due_today.count, 1);
  assert.equal(atWibMidnight.items[0]?.invoiceId, 'INV-WIB-BOUNDARY');
  db.close();
});

function saleFixture() {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'ROUND-1', 'rounding item', 1, 'pcs')");
  const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'edge-owner' });
  const cashier: Actor = testActor(['sale.create', 'sale.price_override'], { id: 'edge-cashier' });
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 5,
    unitCost: 0,
    actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev-edge',
    idempotencyKey: 'edge-rounding-purchase',
  });
  const bankManager: Actor = testActor(['payment.bank.manage'], { id: 'edge-owner' });
  const bank = createBank(db, { name: 'Bank Edge', kind: 'bank', actor: bankManager });
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: cashier.id,
    openingFloat: 0,
    deviceId: 'dev-edge',
    idempotencyKey: 'edge-rounding-drawer',
  });
  return { db, bank, cashier, drawer };
}

test('mixed cash and non-cash tender uses exact half-up rupiah rounding and assigns combined change only to cash', () => {
  const { db, bank, cashier, drawer } = saleFixture();
  const input: SaleDocumentInput = {
    locationId: 1,
    cashSessionId: drawer.sessionId,
    actor: cashier,
    actorContext: postingActorContext(db, cashier),
    deviceId: 'dev-edge',
    idempotencyKey: 'edge-mixed-tender-rounding',
    lines: [{ itemId: 1, qty: 1, unitPrice: 1, discountPercent: 12.5 }],
    payments: [
      { channelCode: 'cash', amount: 0.3 },
      { channelCode: 'qris', amount: 0.6, bankId: bank.id },
    ],
    exactInput: {
      lines: [{ itemId: 1, qty: '1', unitPriceMinor: '100', discountPercent: '12.5' }],
      payments: [
        { channelCode: 'cash', amountMinor: '30' },
        { channelCode: 'qris', amountMinor: '60', bankId: bank.id },
      ],
    },
  };
  const result = postSaleDocument(db, input, policy);
  assert.equal(result.totalMinor, '87');
  assert.equal(result.totalTenderedMinor, '90');
  assert.equal(result.changeMinor, '3');
  assert.equal(result.total, 0.87);
  assert.equal(result.totalPaid, 0.9);
  assert.equal(result.change, 0.03);

  const journal = readJournalEntry(db, input.actorContext, result.journalId);
  assert.equal(journal.totalDebitMinor, 100n);
  assert.equal(journal.totalCreditMinor, 100n);
  const cashLine = journal.lines.find((line) => line.accountSlot === 'sale.asset.cash');
  const clearingLine = journal.lines.find((line) => line.accountSlot === 'sale.asset.clearing');
  const discountLine = journal.lines.find((line) => line.accountSlot === 'sale.discount');
  const revenueLine = journal.lines.find((line) => line.accountSlot === 'sale.revenue');
  assert.equal(cashLine?.debitMinor, 27n);
  assert.equal(clearingLine?.debitMinor, 60n);
  assert.equal(discountLine?.debitMinor, 13n);
  assert.equal(revenueLine?.creditMinor, 100n);
  assert.deepEqual(cashLine?.dimensions, { locationId: 1, cashSessionId: drawer.sessionId });
  assert.equal(clearingLine?.dimensions.paymentChannelCode, 'qris');
  db.close();
});

function opnameFixture() {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'OPN-1', 'counted item', 1000, 'pcs'), (2, 'OPN-2', 'uncounted item', 2000, 'pcs')");
  const owner = seedIdentityActor(db, { userId: 'opname-owner', roleKey: 'owner', locationId: 1 });
  const reviewer = seedIdentityActor(db, { userId: 'opname-reviewer', roleKey: 'owner', locationId: 1 });
  for (const itemId of [1, 2]) {
    insertExactInventoryMovement(db, {
      type: 'purchase',
      itemId,
      qtyExact: '10',
      fromLocationId: null,
      toLocationId: 1,
      unitCostMinor: '100',
      refId: `opname-seed-${itemId}`,
      idempotencyKey: `opname-seed-${itemId}`,
      actor: owner,
    });
  }
  const created = createOpnameSession(db, owner, { locationId: 1, countMode: 'blind', itemIds: [1, 2], idempotencyKey: `opname-create-${Math.random()}` });
  const active = activateOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: created.version });
  return { db, owner, reviewer, session: active };
}

test('opname approval accepts a counted line while an uncounted line is explicitly excluded from posting scope', () => {
  const { db, owner, reviewer, session } = opnameFixture();
  const [countedLine, excludedLine] = session.lines;
  submitOpnameCount(db, owner, {
    sessionId: session.sessionId,
    lineId: countedLine.id,
    countedQty: '9.5',
    idempotencyKey: 'opname-partial-count-1',
    expectedSessionVersion: session.version,
  });
  const reviewed = submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [
      { lineId: countedLine.id, action: 'accept' },
      { lineId: excludedLine.id, action: 'exclude', note: 'rak tidak dapat diakses' },
    ],
  });
  assert.equal(reviewed.status, 'in_review');
  assert.equal(reviewed.lines.find((line) => line.id === countedLine.id)?.state, 'accepted');
  assert.equal(reviewed.lines.find((line) => line.id === excludedLine.id)?.state, 'excluded');

  const approved = approveOpnameReview(db, reviewer, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version });
  assert.equal(approved.status, 'approved');
  const postAttempt = opnameError(() => postOpnameSession(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: approved.version,
    idempotencyKey: 'opname-partial-post',
    reason: 'posting partial count',
  }));
  assert.equal(postAttempt.code, 'approval_required');
  const approvalPayload = postAttempt.details?.approvalPayload as Record<string, unknown>;
  assert.equal(approvalPayload.lineCount, 1);
  assert.equal(approvalPayload.nonZeroAdjustmentCount, 1);

  const approval = requestApproval(db, owner, {
    actionType: 'inventory.opname.post',
    payload: approvalPayload,
    reason: 'posting partial count',
  });
  const decision = decideApproval(db, reviewer, approval.id, 'approve', 'setuju posting partial count');
  const posted = postOpnameSession(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: approved.version,
    idempotencyKey: 'opname-partial-post',
    reason: 'posting partial count',
    approval: { approvalId: approval.id, code: decision.code ?? '' },
  });
  assert.equal(posted.status, 'posted');
  assert.equal(posted.adjustments.length, 1);
  assert.equal(posted.adjustments[0].lineId, countedLine.id);
  assert.equal(posted.adjustments[0].itemId, 1);
  assert.equal(posted.adjustments[0].varianceQty, '-0.5');
  assert.equal(posted.adjustments[0].amountMinor, '50');
  assert.equal(posted.adjustments[0].journalState, 'posted');
  const adjustmentRows = db.prepare('SELECT opname_line_id AS lineId, item_id AS itemId FROM inventory_adjustments').all() as Array<{ lineId: string; itemId: number }>;
  assert.deepEqual(adjustmentRows.map((row) => ({ lineId: row.lineId, itemId: row.itemId })), [{ lineId: countedLine.id, itemId: 1 }]);
  const excludedStock = db.prepare('SELECT qty FROM movement_stock WHERE item_id = 2 AND location_id = 1').get() as { qty: number };
  assert.equal(excludedStock.qty, 10);
  db.close();
});

test('opname review of an uncounted included line is atomic and leaves partial decisions uncommitted', () => {
  const { db, owner, reviewer, session } = opnameFixture();
  const [countedLine, uncountedLine] = session.lines;
  submitOpnameCount(db, owner, {
    sessionId: session.sessionId,
    lineId: countedLine.id,
    countedQty: '10',
    idempotencyKey: 'opname-partial-count-atomic',
    expectedSessionVersion: session.version,
  });
  const beforeVersion = session.version;
  const error = opnameError(() => submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: beforeVersion,
    decisions: [
      { lineId: countedLine.id, action: 'accept' },
      { lineId: uncountedLine.id, action: 'accept' },
    ],
  }));
  assert.equal(error.code, 'opname_uncounted_lines');
  const stored = db.prepare('SELECT status, version FROM stock_opname_sessions WHERE id = ?').get(session.sessionId) as { status: string; version: number };
  assert.equal(stored.status, 'counting');
  assert.equal(stored.version, beforeVersion);
  const states = db.prepare('SELECT id, state FROM stock_opname_lines WHERE session_id = ? ORDER BY line_no').all(session.sessionId) as Array<{ id: string; state: string }>;
  assert.deepEqual(states.map((line) => line.state), ['counted', 'pending']);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.opname.review_submitted'").get() as { count: number }).count, 0);
  db.close();
});

function insertInvoiceJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', ?)
  `).run(id, `JRN-EDGE-${id}`, id, id);
}

function seedInvoice(db: DatabaseSync, input: { id: string; saleRef: string; amountMinor: bigint }): void {
  insertInvoiceJournal(db, `journal-${input.id}`);
  db.prepare(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES (?, ?, 1, 1, 0, 0, 0, 'user-counter', 'dev-counter')
  `).run(input.saleRef, `sale-key-${input.saleRef}`);
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'customer-1', 'sale', ?, '2026-01-01', '2026-01-11', ?, ?, 1, 'customer', ?, 'user-counter', 'dev-counter', ?)
  `).run(input.id, `AR-${input.id}`, input.saleRef, input.amountMinor, input.amountMinor, `journal-${input.id}`, `invoice-key-${input.id}`);
}

function receivableFixture() {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, {
    userId: 'user-counter',
    roleKey: 'owner',
    deviceType: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    sessionId: 'ses-counter',
  });
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'user-counter');
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('customer-1', 'customer', 'Customer One', 1, 'user-counter');
    INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank');
  `);
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.userId,
    openingFloat: 0,
    deviceId: 'dev-counter',
    idempotencyKey: `edge-open-${Math.random()}`,
  });
  seedInvoice(db, { id: 'inv-1', saleRef: 'sale-inv-1', amountMinor: 1_000_000n });
  return { db, actor, drawer };
}

function paymentInput(overrides: Partial<PostReceivablePaymentInput>): PostReceivablePaymentInput {
  return {
    customerId: 'customer-1',
    collectionContext: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    cashSessionId: 1,
    idempotencyKey: `edge-pay-${Math.random()}`,
    tenders: [{ channelCode: 'cash', grossMinor: 1n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 1n }],
    ...overrides,
  };
}

test('mixed cash and qris piutang payment nets cash change while underpaying the invoice exactly', () => {
  const { db, actor, drawer } = receivableFixture();
  const result = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'edge-pay-mixed-under',
    tenders: [
      { channelCode: 'cash', grossMinor: 300_000n, changeMinor: 50_000n },
      { channelCode: 'qris', grossMinor: 300_000n, changeMinor: 0n, bankId: 1 },
    ],
    allocations: [{ receivableId: 'inv-1', amountMinor: 550_000n }],
    overpaymentOutcome: 'cash_change',
  }), actor);

  assert.equal(result.totalTenderedMinor, '600000');
  assert.equal(result.cashChangeMinor, '50000');
  assert.equal(result.totalAllocatedMinor, '550000');
  assert.equal(result.outstandingByReceivableId['inv-1'], '450000');
  const outstanding = db.prepare('SELECT outstanding_minor, derived_status FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-1') as { outstanding_minor: number | bigint; derived_status: string };
  assert.equal(Number(outstanding.outstanding_minor), 450000);
  assert.equal(outstanding.derived_status, 'partial');

  const journal = readJournalEntry(db, actor, result.journalId);
  assert.equal(journal.totalDebitMinor, 550_000n);
  assert.equal(journal.totalCreditMinor, 550_000n);
  const cashLine = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.cash');
  const clearingLine = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.clearing');
  const arLine = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.receivable');
  assert.equal(cashLine?.debitMinor, 250_000n);
  assert.equal(clearingLine?.debitMinor, 300_000n);
  assert.equal(arLine?.creditMinor, 550_000n);
  assert.deepEqual(cashLine?.dimensions, { locationId: 1, cashSessionId: drawer.sessionId });
  db.close();
});

test('duplicate piutang allocation lines aggregate before the outstanding ceiling and fail atomically', () => {
  const { db, actor, drawer } = receivableFixture();
  const before = {
    payments: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count),
    tenders: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_tenders').get() as { count: number }).count),
    allocations: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_allocations').get() as { count: number }).count),
  };
  assert.throws(() => postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'edge-pay-duplicate-overallocation',
    tenders: [{ channelCode: 'cash', grossMinor: 1_200_000n, changeMinor: 0n }],
    allocations: [
      { receivableId: 'inv-1', amountMinor: 600_000n },
      { receivableId: 'inv-1', amountMinor: 600_000n },
    ],
  }), actor), /over-allocation|exceeds outstanding/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), before.payments);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_tenders').get() as { count: number }).count), before.tenders);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_allocations').get() as { count: number }).count), before.allocations);
  const outstanding = db.prepare('SELECT outstanding_minor FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-1') as { outstanding_minor: number | bigint };
  assert.equal(Number(outstanding.outstanding_minor), 1_000_000);
  db.close();
});

function transferFixture() {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO locations(id, name, code) VALUES (3, 'gudang transit', 'GTR')");
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'TRF-EDGE', 'transfer item', 1000, 'pcs')");
  const purchaser = testActor(['inventory.purchase.create'], { id: 'edge-transfer-owner' });
  const transferrer = testActor(['inventory.transfer.create'], { id: 'edge-transfer-owner' });
  const reverser = testActor(['inventory.reversal.create'], { id: 'edge-transfer-owner' });
  const actorContext = postingActorContext(db, purchaser);
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 5,
    unitCost: 100,
    actor: purchaser,
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev-transfer',
    idempotencyKey: 'edge-transfer-purchase',
  });
  return { db, transferrer, reverser, actorContext };
}

function stockAt(db: DatabaseSync, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = 1 AND location_id = ?').get(locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

test('transfer has no in-transit cancellation state and correction reversal is atomic once destination stock is gone', () => {
  const { db, transferrer, reverser, actorContext } = transferFixture();
  postTransfer(db, {
    itemId: 1,
    fromLocationId: 1,
    toLocationId: 2,
    qty: 3,
    actor: transferrer,
    actorContext,
    deviceId: 'dev-transfer',
    idempotencyKey: 'edge-transfer-1',
    refId: 'trf-edge-1',
  }, policy);
  assert.equal(stockAt(db, 1), 2);
  assert.equal(stockAt(db, 2), 3);

  postTransfer(db, {
    itemId: 1,
    fromLocationId: 2,
    toLocationId: 3,
    qty: 1,
    actor: transferrer,
    actorContext,
    deviceId: 'dev-transfer',
    idempotencyKey: 'edge-transfer-onward',
    refId: 'trf-edge-onward',
  }, policy);
  const beforeReversalRows = Number((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'reversal'").get() as { count: number }).count);
  assert.throws(() => postReversal(db, {
    refId: 'trf-edge-1',
    actor: reverser,
    actorContext,
    deviceId: 'dev-transfer',
    idempotencyKeyPrefix: 'edge-reverse-blocked',
  }, policy), /insufficient stock/);
  assert.equal(Number((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'reversal'").get() as { count: number }).count), beforeReversalRows);
  assert.equal(stockAt(db, 1), 2);
  assert.equal(stockAt(db, 2), 2);
  assert.equal(stockAt(db, 3), 1);

  postTransfer(db, {
    itemId: 1,
    fromLocationId: 1,
    toLocationId: 2,
    qty: 2,
    actor: transferrer,
    actorContext,
    deviceId: 'dev-transfer',
    idempotencyKey: 'edge-transfer-2',
    refId: 'trf-edge-2',
  }, policy);
  const reversal = postReversal(db, {
    refId: 'trf-edge-2',
    actor: reverser,
    actorContext,
    deviceId: 'dev-transfer',
    idempotencyKeyPrefix: 'edge-reverse-transfer',
  }, policy);
  assert.equal(reversal.movementIds.length, 2);
  assert.equal(stockAt(db, 1), 2);
  assert.equal(stockAt(db, 2), 2);
  const inverseRows = db.prepare("SELECT qty, from_loc, to_loc FROM movements WHERE ref_id = 'trf-edge-2' AND type = 'reversal' ORDER BY qty").all() as Array<{ qty: number; from_loc: number | null; to_loc: number | null }>;
  assert.deepEqual(inverseRows.map((row) => ({ ...row })), [
    { qty: -2, from_loc: 2, to_loc: null },
    { qty: 2, from_loc: null, to_loc: 1 },
  ]);
  assert.throws(() => postReversal(db, {
    refId: 'trf-edge-2',
    actor: reverser,
    actorContext,
    deviceId: 'dev-transfer',
    idempotencyKeyPrefix: 'edge-reverse-transfer-repeat',
  }, policy), /already reversed/);
  db.close();
});
