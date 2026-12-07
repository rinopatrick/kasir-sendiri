import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { closeDrawerSession, expectedDrawerCashMinor, openDrawerSession } from '../src/payments.ts';
import { postReceivablePayment, reverseReceivablePayment, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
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
    openingFloat: 10_000,
    deviceId: actor.deviceId,
    idempotencyKey: `open-${Math.random()}`,
  });
  seedInvoice(db, { id: 'inv-1', saleRef: 'sale-inv-1', amountMinor: 1_000_000n });
  return { db, actor, drawer };
}

function closeActorFor(actor: { userId: string; deviceId: string; sessionId: string }) {
  return testActor(['drawer.close'], { id: actor.userId, deviceId: actor.deviceId, sessionId: actor.sessionId });
}

test('non-cash overpayment reversal returns inverse cash effect to the reversal drawer exactly and idempotent close keeps it stable', () => {
  const { db, actor, drawer } = fixture();
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  const payment = postReceivablePayment(db, paymentInput({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'pay-noncash-overpay-drawer-recon',
    tenders: [{ channelCode: 'qris', grossMinor: 700_000n, changeMinor: 200_000n, bankId: 1, settlementReference: 'qris-overpay' }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 500_000n }],
    overpaymentOutcome: 'cash_change',
  }), actor);
  assert.equal(payment.cashChangeMinor, '200000');

  const closeOriginalInput = {
    sessionId: drawer.sessionId,
    countedCash: 8_000,
    actor: closeActorFor(actor),
    deviceId: actor.deviceId,
    idempotencyKey: 'close-original-noncash-overpay',
  };
  const closedOriginal = closeDrawerSession(db, closeOriginalInput);
  assert.equal(closedOriginal.expectedCash, 8_000);
  assert.equal(closedOriginal.difference, 0);

  const reversalDrawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.userId,
    openingFloat: 0,
    deviceId: actor.deviceId,
    idempotencyKey: 'open-reversal-noncash-overpay',
  });
  const reversal = reverseReceivablePayment(db, payment.paymentId, {
    reason: 'salah alokasi faktur',
    mirrorOriginalTenders: true,
    collectionContext: 'counter',
    locationId: 1,
    deviceId: actor.deviceId,
    cashSessionId: reversalDrawer.sessionId,
    idempotencyKey: 'reverse-noncash-overpay-drawer-recon',
  }, actor);
  assert.equal(reversal.totalAllocatedMinor, '500000');

  assert.equal(expectedDrawerCashMinor(db, reversalDrawer.sessionId), 200_000n);
  const closeReversalInput = {
    sessionId: reversalDrawer.sessionId,
    countedCash: 2_000,
    actor: closeActorFor(actor),
    deviceId: actor.deviceId,
    idempotencyKey: 'close-reversal-noncash-overpay',
  };
  const closedReversal = closeDrawerSession(db, closeReversalInput);
  assert.equal(closedReversal.expectedCash, 2_000);
  assert.equal(closedReversal.difference, 0);
  const replayedClose = closeDrawerSession(db, closeReversalInput);
  assert.equal(replayedClose.expectedCash, closedReversal.expectedCash);
  assert.equal(replayedClose.difference, closedReversal.difference);
});
