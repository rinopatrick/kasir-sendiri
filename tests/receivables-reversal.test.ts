import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { readJournalEntry } from '../src/accounting/journal-service.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { closeDrawerSession, openDrawerSession } from '../src/payments.ts';
import { postReceivablePayment, reverseReceivablePayment, receivablePaymentReversalApprovalPayload, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';

function insertInvoiceJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', ?)
  `).run(id, `JRN-TEST-${id}`, id, id);
}

function seedInvoice(db: DatabaseSync, input: { id: string; saleRef: string; customerId?: string; amountMinor: bigint; originLocationId?: number }): void {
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
  `).run(input.id, `AR-${input.id}`, customerId, input.saleRef, input.amountMinor, input.amountMinor, originLocationId, `journal-${input.id}`, `invoice-key-${input.id}`);
}

function paymentInput(overrides: Partial<PostReceivablePaymentInput>): PostReceivablePaymentInput {
  return {
    customerId: 'customer-1',
    collectionContext: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    cashSessionId: 1,
    idempotencyKey: `pay-${Math.random()}`,
    tenders: [{ channelCode: 'cash', grossMinor: 400_000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 400_000n }],
    ...overrides,
  };
}

function fixture() {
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
  `);
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.userId,
    openingFloat: 0,
    deviceId: actor.deviceId,
    idempotencyKey: `open-${Math.random()}`,
  });
  seedInvoice(db, { id: 'inv-1', saleRef: 'sale-inv-1', amountMinor: 1_000_000n });
  return { db, actor, drawer };
}

function closeOriginalDrawer(db: DatabaseSync, actor: { userId: string; deviceId: string }, sessionId: number, countedCash: number): void {
  const closeActor = testActor(['drawer.close'], { id: actor.userId, deviceId: actor.deviceId, sessionId: 'ses-close' });
  const closed = closeDrawerSession(db, {
    sessionId,
    countedCash,
    actor: closeActor,
    deviceId: actor.deviceId,
    idempotencyKey: `close-${Math.random()}`,
  });
  assert.equal(closed.difference, 0);
}


function reverseInput(cashSessionId: number | null, idempotencyKey: string, overrides: Record<string, unknown> = {}) {
  return {
    reason: 'salah alokasi faktur',
    mirrorOriginalTenders: true as const,
    collectionContext: 'counter' as const,
    locationId: 1,
    deviceId: 'dev-counter',
    cashSessionId,
    idempotencyKey,
    ...overrides,
  };
}

function postedPaymentFixture() {
  const base = fixture();
  const payment = postReceivablePayment(base.db, paymentInput({ cashSessionId: base.drawer.sessionId, idempotencyKey: `pay-${Math.random()}` }), base.actor);
  closeOriginalDrawer(base.db, base.actor, base.drawer.sessionId, 4_000);
  const reversalDrawer = openDrawerSession(base.db, {
    locationId: 1,
    cashierId: base.actor.userId,
    openingFloat: 0,
    deviceId: base.actor.deviceId,
    idempotencyKey: `open-reversal-${Math.random()}`,
  });
  return { ...base, reversalDrawer, payment };
}

test('whole cash payment reversal restores outstanding through inverse balanced journal in a new drawer session', () => {
  const { db, actor, drawer } = fixture();
  const payment = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-reverse-happy',
  }), actor);
  assert.equal(payment.outstandingByReceivableId['inv-1'], '600000');
  closeOriginalDrawer(db, actor, drawer.sessionId, 4_000);
  const reversalDrawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.userId,
    openingFloat: 0,
    deviceId: actor.deviceId,
    idempotencyKey: 'open-reversal-drawer',
  });
  assert.notEqual(reversalDrawer.sessionId, drawer.sessionId);

  const originalPaymentRow = db.prepare('SELECT * FROM receivable_payment_documents WHERE id = ?').get(payment.paymentId);
  const originalTenderRow = db.prepare('SELECT * FROM receivable_payment_tenders WHERE payment_document_id = ?').get(payment.paymentId);
  const originalAllocationRow = db.prepare('SELECT * FROM receivable_payment_allocations WHERE payment_document_id = ?').get(payment.paymentId);

  const reversal = reverseReceivablePayment(db, payment.paymentId, {
    reason: 'salah alokasi faktur',
    mirrorOriginalTenders: true,
    collectionContext: 'counter',
    locationId: 1,
    deviceId: actor.deviceId,
    cashSessionId: reversalDrawer.sessionId,
    idempotencyKey: 'reverse-happy-1',
  }, actor);

  assert.equal(reversal.replay, false);
  assert.equal(reversal.reversedPaymentId, payment.paymentId);
  assert.equal(reversal.outstandingByReceivableId['inv-1'], '1000000');
  assert.equal(reversal.totalTenderedMinor, '400000');
  assert.equal(reversal.cashChangeMinor, '0');
  assert.equal(reversal.totalAllocatedMinor, '400000');
  assert.equal(reversal.tenders.length, 1);
  assert.deepEqual(reversal.tenders[0], {
    lineNo: 1,
    channelCode: 'cash',
    custody: 'cash_drawer',
    bankId: null,
    grossMinor: '400000',
    changeMinor: '0',
    settlementBankId: null,
    settlementReference: null,
  });

  const reversalRow = db.prepare('SELECT * FROM receivable_payment_documents WHERE id = ?').get(reversal.reversalPaymentId) as Record<string, unknown>;
  assert.equal(reversalRow.document_kind, 'reversal');
  assert.equal(reversalRow.reversal_of_payment_id, payment.paymentId);
  assert.equal(reversalRow.cash_session_id, reversalDrawer.sessionId);
  assert.equal(reversalRow.reason, 'salah alokasi faktur');
  assert.equal(reversalRow.total_tendered_minor, 400_000);
  assert.equal(reversalRow.cash_change_minor, 0);
  assert.equal(reversalRow.total_allocated_minor, 400_000);

  const reversalTender = db.prepare('SELECT * FROM receivable_payment_tenders WHERE payment_document_id = ?').get(reversal.reversalPaymentId) as Record<string, unknown>;
  assert.equal(reversalTender.channel_code, 'cash');
  assert.equal(reversalTender.custody, 'cash_drawer');
  assert.equal(reversalTender.gross_minor, 400_000);
  assert.equal(reversalTender.change_minor, 0);
  const reversalAllocation = db.prepare('SELECT * FROM receivable_payment_allocations WHERE payment_document_id = ?').get(reversal.reversalPaymentId) as Record<string, unknown>;
  assert.equal(reversalAllocation.allocation_type, 'reversal');
  assert.equal(reversalAllocation.amount_minor, 400_000);
  assert.equal(reversalAllocation.receivable_id, 'inv-1');

  assert.deepEqual(db.prepare('SELECT * FROM receivable_payment_documents WHERE id = ?').get(payment.paymentId), originalPaymentRow);
  assert.deepEqual(db.prepare('SELECT * FROM receivable_payment_tenders WHERE payment_document_id = ?').get(payment.paymentId), originalTenderRow);
  assert.deepEqual(db.prepare('SELECT * FROM receivable_payment_allocations WHERE payment_document_id = ?').get(payment.paymentId), originalAllocationRow);

  const journal = readJournalEntry(db, actor, reversal.journalId);
  assert.equal(journal.sourceType, 'receivable_payment_reversal');
  assert.equal(journal.reversalOf, payment.journalId);
  assert.equal(journal.totalDebitMinor, 400_000n);
  assert.equal(journal.totalCreditMinor, 400_000n);
  const cashLine = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.cash');
  assert.ok(cashLine);
  assert.equal(cashLine.creditMinor, 400_000n);
  assert.deepEqual(cashLine.dimensions, { locationId: 1, cashSessionId: reversalDrawer.sessionId });
  const arLine = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.receivable');
  assert.ok(arLine);
  assert.equal(arLine.debitMinor, 400_000n);
  assert.deepEqual(arLine.dimensions, { counterpartyType: 'customer', counterpartyId: 'customer-1', originLocationId: 1 });

  const outstanding = db.prepare('SELECT outstanding_minor, derived_status FROM receivable_outstanding_derived WHERE receivable_id = ?').get('inv-1') as Record<string, unknown>;
  assert.equal(Number(outstanding.outstanding_minor), 1_000_000);
  assert.equal(outstanding.derived_status, 'open');
  const audit = db.prepare("SELECT object_id, outcome, after_json FROM audit_events WHERE action = 'receivable.payment_reversed' ORDER BY rowid DESC LIMIT 1").get() as Record<string, unknown>;
  assert.equal(audit.object_id, reversal.reversalPaymentId);
  assert.equal(audit.outcome, 'success');
  const auditAfter = JSON.parse(String(audit.after_json));
  assert.equal(auditAfter.reversedPaymentId, payment.paymentId);
  assert.equal(auditAfter.reason, 'salah alokasi faktur');
});

test('reversal rejects invalid targets unauthorized actors bad input and wrong drawer without facts', () => {
  const { db, actor, reversalDrawer, payment } = postedPaymentFixture();
  const validKey = 'reverse-negative-valid';
  const reversalCount = () => Number((db.prepare("SELECT COUNT(*) AS count FROM receivable_payment_documents WHERE document_kind='reversal'").get() as { count: number }).count);

  assert.throws(() => reverseReceivablePayment(db, 'missing-payment', reverseInput(reversalDrawer.sessionId, 'reverse-missing'), actor), /not found/);
  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, reverseInput(reversalDrawer.sessionId, 'reverse-no-reason', { reason: ' ' }), actor), /reason/);
  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, reverseInput(reversalDrawer.sessionId, 'reverse-no-mirror', { mirrorOriginalTenders: false }), actor), /mirrorOriginalTenders/);
  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, reverseInput(null, 'reverse-no-session'), actor), /open drawer session/);

  const cashier = seedIdentityActor(db, {
    userId: 'user-cashier-no-reverse',
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
    deviceId: 'dev-cashier-no-reverse',
    sessionId: 'ses-cashier-no-reverse',
  });
  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, reverseInput(reversalDrawer.sessionId, 'reverse-unauthorized', { deviceId: cashier.deviceId }), cashier), /access denied/);
  assert.equal(reversalCount(), 0);

  const first = reverseReceivablePayment(db, payment.paymentId, reverseInput(reversalDrawer.sessionId, validKey), actor);
  assert.equal(reversalCount(), 1);
  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, reverseInput(reversalDrawer.sessionId, 'reverse-double'), actor), /already reversed/);
  assert.throws(() => reverseReceivablePayment(db, first.reversalPaymentId, reverseInput(reversalDrawer.sessionId, 'reverse-of-reversal'), actor), /original payment/);
  assert.equal(reversalCount(), 1);
});

test('reversal idempotent replay returns stored result and conflicting reuse creates no facts', () => {
  const { db, actor, reversalDrawer, payment } = postedPaymentFixture();
  const input = reverseInput(reversalDrawer.sessionId, 'reverse-idempotent');
  const first = reverseReceivablePayment(db, payment.paymentId, input, actor);
  const documentCount = Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count);
  const journalCount = Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count);
  const auditCount = Number((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='receivable.payment_reversed'").get() as { count: number }).count);

  const replay = reverseReceivablePayment(db, payment.paymentId, input, actor);
  assert.equal(replay.replay, true);
  assert.equal(replay.reversalPaymentId, first.reversalPaymentId);
  assert.equal(replay.journalId, first.journalId);
  assert.deepEqual(replay.outstandingByReceivableId, first.outstandingByReceivableId);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), documentCount);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count), journalCount);
  assert.equal(Number((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='receivable.payment_reversed'").get() as { count: number }).count), auditCount);

  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, { ...input, reason: 'alasan berbeda' }, actor), /idempotency key conflict/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count), documentCount);
});

test('reversal idempotency ignores server-derived posting date on retry', () => {
  const { db, actor, reversalDrawer, payment } = postedPaymentFixture();
  const input = reverseInput(reversalDrawer.sessionId, 'reverse-date-retry');
  const originalToISOString = Date.prototype.toISOString;
  Date.prototype.toISOString = function toISOString() { return '2026-02-03T23:59:59.000Z'; };
  let first;
  try {
    first = reverseReceivablePayment(db, payment.paymentId, input, actor);
  } finally {
    Date.prototype.toISOString = originalToISOString;
  }
  const replay = reverseReceivablePayment(db, payment.paymentId, input, actor);
  assert.equal(replay.replay, true);
  assert.equal(replay.reversalPaymentId, first.reversalPaymentId);
});

test('amount policy requires canonical bound approval for reversal and consumes it once', () => {
  const { db, actor, reversalDrawer, payment } = postedPaymentFixture();
  db.prepare("INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by) VALUES('rule-reverse-amount','piutang.payment.reverse','global',NULL,1,'amount_minor','gt','300000',1,0,0,1,'seed')").run();
  const input = reverseInput(reversalDrawer.sessionId, 'reverse-approved');
  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, input, actor), /approval required/);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM receivable_payment_documents WHERE document_kind='reversal'").get() as { count: number }).count, 0);

  const payload = receivablePaymentReversalApprovalPayload(db, payment.paymentId, input, actor.userId);
  const approval = requestApproval(db, actor, { actionType: 'piutang.payment.reverse', payload, reason: 'reversal verified by owner' });
  const approver = seedIdentityActor(db, { userId: 'user-reversal-approver', roleKey: 'owner', deviceType: 'backoffice', locationId: 1, deviceId: 'dev-reversal-approver', sessionId: 'ses-reversal-approver' });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'verified');

  assert.throws(() => reverseReceivablePayment(db, payment.paymentId, { ...input, reason: 'alasan berbeda', approvalId: approval.id, approvalCode: decision.code! }, actor), /approval payload mismatch/);
  const reversed = reverseReceivablePayment(db, payment.paymentId, { ...input, approvalId: approval.id, approvalCode: decision.code! }, actor);
  const row = db.prepare('SELECT approval_id, payment_policy_snapshot_json FROM receivable_payment_documents WHERE id = ?').get(reversed.reversalPaymentId) as { approval_id: string; payment_policy_snapshot_json: string };
  assert.equal(row.approval_id, approval.id);
  const snapshot = JSON.parse(row.payment_policy_snapshot_json);
  assert.equal(snapshot.reversalPolicy.ruleId, 'rule-reverse-amount');
  assert.equal(snapshot.reversalPolicy.requiresApproval, true);
  assert.equal(snapshot.approvalId, approval.id);
});

test('mixed tender reversal mirrors positive net tenders and inverts every settlement line', () => {
  const { db, actor, drawer } = fixture();
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  const payment = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-mixed-reverse',
    tenders: [
      { channelCode: 'cash', grossMinor: 500_000n, changeMinor: 100_000n },
      { channelCode: 'qris', grossMinor: 600_000n, changeMinor: 0n, bankId: 1, settlementReference: 'qris-original' },
    ],
    allocations: [{ receivableId: 'inv-1', amountMinor: 1_000_000n }],
  }), actor);
  closeOriginalDrawer(db, actor, drawer.sessionId, 4_000);
  const reversalDrawer = openDrawerSession(db, { locationId: 1, cashierId: actor.userId, openingFloat: 0, deviceId: actor.deviceId, idempotencyKey: 'open-reversal-mixed' });
  const reversal = reverseReceivablePayment(db, payment.paymentId, reverseInput(reversalDrawer.sessionId, 'reverse-mixed'), actor);
  assert.deepEqual(reversal.tenders.map((tender) => [tender.channelCode, tender.grossMinor, tender.changeMinor, tender.settlementReference]), [
    ['cash', '400000', '0', null],
    ['qris', '600000', '0', null],
  ]);
  const journal = readJournalEntry(db, actor, reversal.journalId);
  assert.equal(journal.totalDebitMinor, 1_000_000n);
  assert.equal(journal.totalCreditMinor, 1_000_000n);
  const cash = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.cash');
  const clearing = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.clearing');
  const ar = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.receivable');
  assert.equal(cash?.creditMinor, 400_000n);
  assert.equal(clearing?.creditMinor, 600_000n);
  assert.equal(ar?.debitMinor, 1_000_000n);
  assert.deepEqual(cash?.dimensions, { locationId: 1, cashSessionId: reversalDrawer.sessionId });
  assert.deepEqual(clearing?.dimensions, { locationId: 1, paymentChannelCode: 'qris', bankId: 1 });
});

test('backoffice reversal mirrors unverified non-cash payment without touching a drawer', () => {
  const { db } = fixture();
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  const backoffice = seedIdentityActor(db, {
    userId: 'user-backoffice-reversal',
    roleKey: 'owner',
    deviceType: 'backoffice',
    locationId: 1,
    deviceId: 'dev-backoffice-reversal',
    sessionId: 'ses-backoffice-reversal',
  });
  const payment = postReceivablePayment(db, paymentInput({
    collectionContext: 'backoffice',
    deviceId: backoffice.deviceId,
    cashSessionId: null,
    idempotencyKey: 'pay-backoffice-reverse',
    tenders: [{ channelCode: 'qris', grossMinor: 400_000n, changeMinor: 0n, bankId: 1, settlementReference: 'qris-backoffice-original' }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 400_000n }],
  }), backoffice);
  const reversal = reverseReceivablePayment(db, payment.paymentId, reverseInput(null, 'reverse-backoffice', {
    collectionContext: 'backoffice',
    deviceId: backoffice.deviceId,
    cashSessionId: null,
  }), backoffice);
  const row = db.prepare('SELECT cash_session_id, collection_context FROM receivable_payment_documents WHERE id = ?').get(reversal.reversalPaymentId) as Record<string, unknown>;
  assert.equal(row.cash_session_id, null);
  assert.equal(row.collection_context, 'backoffice');
  const journal = readJournalEntry(db, backoffice, reversal.journalId);
  const clearing = journal.lines.find((line) => line.accountSlot === 'receivable_payment.asset.clearing');
  assert.equal(clearing?.creditMinor, 400_000n);
  assert.deepEqual(clearing?.dimensions, { locationId: 1, paymentChannelCode: 'qris', bankId: 1 });
  assert.equal(journal.lines.some((line) => line.accountSlot === 'receivable_payment.asset.cash'), false);
});
