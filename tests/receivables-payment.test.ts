import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { closeDrawerSession, openDrawerSession } from '../src/payments.ts';
import { testActor } from './helpers/posting-actor.ts';
import { readJournalEntry } from '../src/accounting/journal-service.ts';
import { getReceivablePaymentDetail } from '../src/receivables/read-models.ts';
import { postReceivablePayment, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';

function paymentInput(overrides: Partial<PostReceivablePaymentInput>): PostReceivablePaymentInput {
  return {
    customerId: 'customer-1',
    collectionContext: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    cashSessionId: 1,
    idempotencyKey: `pay-${Math.random()}`,
    tenders: [{ channelCode: 'cash', grossMinor: 1n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 1n }],
    ...overrides,
  };
}

function insertInvoiceJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', ?)
  `).run(id, `JRN-TEST-${id}`, id, id);
}

function seedInvoice(db: DatabaseSync, input: {
  id: string;
  saleRef: string;
  customerId?: string;
  amountMinor: bigint;
  originLocationId?: number;
}): void {
  const customerId = input.customerId ?? 'customer-1';
  const originLocationId = input.originLocationId ?? 1;
  insertInvoiceJournal(db, `journal-${input.id}`);
  db.prepare(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES (?, ?, ?, 1, 0, 0, 0, 'user-counter', 'dev-counter')
  `).run(input.saleRef, `sale-key-${input.saleRef}`, originLocationId);
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, ?, 'sale', ?, '2026-01-01', '2026-01-11', ?, ?, ?, 'customer', ?, 'user-counter', 'dev-counter', ?)
  `).run(
    input.id,
    `AR-${input.id}`,
    customerId,
    input.saleRef,
    input.amountMinor,
    input.amountMinor,
    originLocationId,
    `journal-${input.id}`,
    `invoice-key-${input.id}`,
  );
}

function fixture() {
  const db = openIdentityTestDb();
  const actorContext = seedIdentityActor(db, {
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
  `);
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actorContext.userId,
    openingFloat: 0,
    deviceId: 'dev-counter',
    idempotencyKey: `open-${Math.random()}`,
  });
  seedInvoice(db, { id: 'inv-1', saleRef: 'sale-inv-1', amountMinor: 1_000_000n });
  return { db, actorContext, drawer };
}

test('partial payment then second payment pays the invoice off exactly to zero', () => {
  const { db, actorContext, drawer } = fixture();

  const first = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-partial-1',
    tenders: [{ channelCode: 'cash', grossMinor: 400_000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 400_000n }],
  }), actorContext);

  assert.equal(first.replay, false);
  assert.equal(first.outstandingByReceivableId['inv-1'], '600000');
  assert.equal(first.totalTenderedMinor, '400000');
  assert.equal(first.cashChangeMinor, '0');
  assert.equal(first.totalAllocatedMinor, '400000');

  const firstJournal = readJournalEntry(db, actorContext, first.journalId);
  assert.equal(firstJournal.totalDebitMinor, 400_000n);
  assert.equal(firstJournal.totalCreditMinor, 400_000n);
  const cashLine = firstJournal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.cash');
  assert.ok(cashLine);
  assert.equal(cashLine.debitMinor, 400_000n);
  assert.deepEqual(cashLine.dimensions, { locationId: 1, cashSessionId: drawer.sessionId });
  const arLine = firstJournal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.receivable');
  assert.ok(arLine);
  assert.equal(arLine.creditMinor, 400_000n);
  assert.deepEqual(arLine.dimensions, { counterpartyType: 'customer', counterpartyId: 'customer-1', originLocationId: 1 });

  const detail = getReceivablePaymentDetail(db, first.paymentId);
  assert.equal(detail.collectionContext, 'counter');
  assert.equal(detail.cashSessionId, drawer.sessionId);
  assert.equal(detail.totalTenderedMinor, '400000');
  assert.equal(detail.totalAllocatedMinor, '400000');
  assert.equal(detail.tenders[0]?.channelCode, 'cash');
  assert.equal(detail.allocations[0]?.receivableId, 'inv-1');
  const audit = db.prepare("SELECT object_id, outcome FROM audit_events WHERE action = 'receivable.payment_posted' AND object_type = 'receivable_payment'").get() as Record<string, unknown>;
  assert.equal(audit.object_id, first.paymentId);
  assert.equal(audit.outcome, 'success');

  const second = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-partial-2',
    tenders: [{ channelCode: 'cash', grossMinor: 600_000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 600_000n }],
  }), actorContext);

  assert.equal(second.outstandingByReceivableId['inv-1'], '0');
  const outstanding = db.prepare('SELECT outstanding_minor, derived_status FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-1') as Record<string, unknown>;
  assert.equal(Number(outstanding.outstanding_minor), 0);
  assert.equal(outstanding.derived_status, 'paid');
});


test('counter cash payment net of cash change enters expected drawer cash', () => {
  const { db, actorContext, drawer } = fixture();
  const result = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-overpay-cash-change',
    tenders: [{ channelCode: 'cash', grossMinor: 700_000n, changeMinor: 200_000n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 500_000n }],
    overpaymentOutcome: 'cash_change',
  }), actorContext);

  assert.equal(result.cashChangeMinor, '200000');
  assert.equal(result.totalAllocatedMinor, '500000');
  const closeActor = testActor(['drawer.close'], { id: actorContext.userId, deviceId: actorContext.deviceId, sessionId: actorContext.sessionId });
  const closed = closeDrawerSession(db, {
    sessionId: drawer.sessionId,
    countedCash: 5000,
    actor: closeActor,
    deviceId: actorContext.deviceId,
    idempotencyKey: 'close-after-receivable-payment',
  });
  assert.equal(closed.expectedCash, 5000);
  assert.equal(closed.difference, 0);
});

test('multi-invoice non-cash payment across origin locations uses each invoice origin in AR journal lines', () => {
  const { db, actorContext } = fixture();
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  seedInvoice(db, { id: 'inv-2', saleRef: 'sale-inv-2', amountMinor: 300_000n, originLocationId: 2 });

  const result = postReceivablePayment(db, paymentInput({
    cashSessionId: null,
    idempotencyKey: 'pay-multi-origin-qris',
    tenders: [{ channelCode: 'qris', grossMinor: 600_000n, changeMinor: 0n, bankId: 1, settlementReference: 'qris-ref-1' }],
    allocations: [
      { receivableId: 'inv-1', amountMinor: 400_000n },
      { receivableId: 'inv-2', amountMinor: 200_000n },
    ],
  }), actorContext);

  assert.deepEqual(result.outstandingByReceivableId, { 'inv-1': '600000', 'inv-2': '100000' });
  const journal = readJournalEntry(db, actorContext, result.journalId);
  assert.equal(journal.totalDebitMinor, 600_000n);
  assert.equal(journal.totalCreditMinor, 600_000n);
  const clearing = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.clearing');
  assert.ok(clearing);
  assert.equal(clearing.debitMinor, 600_000n);
  assert.deepEqual(clearing.dimensions, { locationId: 1, paymentChannelCode: 'qris', bankId: 1 });
  const arLines = journal.lines.filter((line) => line.accountSlot === 'receivable_payment.asset.receivable');
  assert.equal(arLines.length, 2);
  assert.deepEqual(arLines.map((line) => [line.creditMinor, line.dimensions.originLocationId]), [[400_000n, 1], [200_000n, 2]]);
  for (const line of arLines) {
    assert.equal(line.dimensions.counterpartyType, 'customer');
    assert.equal(line.dimensions.counterpartyId, 'customer-1');
  }

  const detail = getReceivablePaymentDetail(db, result.paymentId);
  assert.equal(detail.cashSessionId, null);
  assert.equal(detail.tenders[0]?.settlementStatus, 'unverified');
  assert.deepEqual(detail.allocations.map((line) => [line.receivableId, line.originLocationId, line.journalLineNo]), [
    ['inv-1', 1, 2],
    ['inv-2', 2, 3],
  ]);
});

test('idempotency replay returns the same payment and same key with different payload conflicts', () => {
  const { db, actorContext, drawer } = fixture();
  const input = paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-idempotent',
    tenders: [{ channelCode: 'cash', grossMinor: 250_000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 250_000n }],
  });
  const first = postReceivablePayment(db, input, actorContext);
  const replay = postReceivablePayment(db, input, actorContext);

  assert.equal(replay.replay, true);
  assert.equal(replay.paymentId, first.paymentId);
  assert.equal(replay.paymentNo, first.paymentNo);
  assert.equal(replay.journalId, first.journalId);
  assert.deepEqual(replay.outstandingByReceivableId, first.outstandingByReceivableId);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), 1);

  assert.throws(() => postReceivablePayment(db, paymentInput({
    ...input,
    tenders: [{ channelCode: 'cash', grossMinor: 300_000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 300_000n }],
  }), actorContext), /idempotency key conflict/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), 1);
});

test('invalid allocations credit tender inconsistent totals deposit missing drawer and backoffice are rejected atomically', () => {
  const { db, actorContext, drawer } = fixture();
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-2', 'CUST-2', 'Customer Two', 'ctype-individual', 'ctier-umum', 'admin', 'user-counter');
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('customer-2', 'customer', 'Customer Two', 1, 'user-counter');
  `);
  seedInvoice(db, { id: 'inv-other', saleRef: 'sale-inv-other', customerId: 'customer-2', amountMinor: 100_000n });
  const before = {
    payments: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count),
    journals: Number((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'receivable_payment'").get() as { count: number }).count),
    tenders: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_tenders').get() as { count: number }).count),
    allocations: Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_allocations').get() as { count: number }).count),
  };
  const base = {
    customerId: 'customer-1', collectionContext: 'counter' as const, locationId: 1, deviceId: 'dev-counter', cashSessionId: drawer.sessionId,
  };
  const cash = { channelCode: 'cash', grossMinor: 100_000n, changeMinor: 0n };
  const alloc = { receivableId: 'inv-1', amountMinor: 100_000n };
  const reject = (name: string, key: string, overrides: object, pattern: RegExp) => {
    const input = { ...base, idempotencyKey: key, tenders: [cash], allocations: [alloc], ...overrides } as PostReceivablePaymentInput;
    assert.throws(() => postReceivablePayment(db, input, actorContext), pattern, name);
  };

  reject('over allocation', 'reject-over-alloc', { allocations: [{ receivableId: 'inv-1', amountMinor: 1_000_001n }] }, /over-allocation|exceeds outstanding/);
  reject('cross customer', 'reject-cross-customer', { allocations: [{ receivableId: 'inv-other', amountMinor: 100_000n }] }, /cross-customer/);
  reject('zero allocation', 'reject-zero', { allocations: [{ receivableId: 'inv-1', amountMinor: 0n }] }, /must be positive/);
  reject('credit tender', 'reject-credit-tender', { tenders: [{ channelCode: 'customer_credit', grossMinor: 100_000n, changeMinor: 0n }] }, /credit receivable channel/);
  reject('inconsistent net total', 'reject-inconsistent-total', { allocations: [{ receivableId: 'inv-1', amountMinor: 90_000n }] }, /net tender equals allocation total/);
  reject('outcome mismatch', 'reject-outcome-mismatch', { overpaymentOutcome: 'cash_change' }, /overpayment outcome inconsistent/);
  reject('deposit rejected', 'reject-deposit', { overpaymentOutcome: 'deposit', tenders: [{ channelCode: 'cash', grossMinor: 110_000n, changeMinor: 10_000n }] }, /deposit.*(rejected|reserved)/);
  reject('missing drawer', 'reject-no-drawer', { cashSessionId: null }, /open drawer session required/);
  reject('cash change without drawer', 'reject-change-no-drawer', { cashSessionId: null, tenders: [{ channelCode: 'cash', grossMinor: 110_000n, changeMinor: 10_000n }] }, /open drawer session required/);
  reject('backoffice counter device rejected', 'reject-backoffice', { collectionContext: 'backoffice', cashSessionId: null }, /backoffice receivable payment requires a non-counter device/);

  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), before.payments);
  assert.equal(Number((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'receivable_payment'").get() as { count: number }).count), before.journals);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_tenders').get() as { count: number }).count), before.tenders);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_allocations').get() as { count: number }).count), before.allocations);
  const outstanding = db.prepare('SELECT outstanding_minor FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-1') as { outstanding_minor: number };
  assert.equal(Number(outstanding.outstanding_minor), 1_000_000);
});

test('non-cash overpayment cash change is always a cash drawer credit outflow', () => {
  const { db, actorContext, drawer } = fixture();
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  const result = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-qris-cash-change',
    tenders: [{ channelCode: 'qris', grossMinor: 500_000n, changeMinor: 100_000n, bankId: 1 }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 400_000n }],
    overpaymentOutcome: 'cash_change',
  }), actorContext);
  const journal = readJournalEntry(db, actorContext, result.journalId);
  assert.equal(journal.totalDebitMinor, 500_000n);
  assert.equal(journal.totalCreditMinor, 500_000n);
  assert.equal(journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.clearing')?.debitMinor, 500_000n);
  const cashLine = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.cash');
  assert.equal(cashLine?.creditMinor, 100_000n);
  assert.deepEqual(cashLine?.dimensions, { locationId: 1, cashSessionId: drawer.sessionId });
  assert.equal(journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.receivable')?.creditMinor, 400_000n);
});

test('payment permission is enforced and PIN sessions cannot create receivable payments', () => {
  const { db, drawer } = fixture();
  const cashier = seedIdentityActor(db, {
    userId: 'user-cashier-no-payment', roleKey: 'cashier', deviceType: 'counter', locationId: 1, deviceId: 'dev-cashier-no-payment', sessionId: 'ses-cashier-no-payment',
  });
  const input = paymentInput({
    deviceId: cashier.deviceId,
    cashSessionId: null,
    idempotencyKey: 'pay-permission-denied',
    tenders: [{ channelCode: 'transfer_bca', grossMinor: 100_000n, changeMinor: 0n, bankId: undefined }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 100_000n }],
  });
  assert.throws(() => postReceivablePayment(db, input, cashier), /access denied/);

  const pinOwner = seedIdentityActor(db, {
    userId: 'user-pin-payment', roleKey: 'owner', deviceType: 'counter', locationId: 1, deviceId: 'dev-pin-payment', sessionId: 'ses-pin-payment', credentialKind: 'pin',
  });
  assert.throws(() => postReceivablePayment(db, paymentInput({
    ...input,
    deviceId: pinOwner.deviceId,
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-pin-denied',
  }), pinOwner), /access denied/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), 0);
});
