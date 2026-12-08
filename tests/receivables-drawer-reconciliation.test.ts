import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { reconcileCashSessionJournal, reconcileReceivablesJournal } from '../src/accounting/drawer-reconciliation.ts';
import { closeDrawerSession, expectedDrawerCashMinor, openDrawerSession } from '../src/payments.ts';
import { postReceivablePayment, reverseReceivablePayment, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';

function insertInvoiceJournal(db: DatabaseSync, id: string, input: { amountMinor: bigint; customerId: string; originLocationId: number }): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', ?)
  `).run(id, `JRN-TEST-${id}`, id, id);
  const ar = db.prepare("SELECT id, code, name, normal_balance FROM accounting_accounts WHERE code = '1100'").get() as { id: number; code: string; name: string; normal_balance: string };
  const revenue = db.prepare("SELECT id, code, name, normal_balance FROM accounting_accounts WHERE code = '4000'").get() as { id: number; code: string; name: string; normal_balance: string };
  db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor, counterparty_type, counterparty_id, location_id, origin_location_id
    ) VALUES (?, 1, ?, 'sale.asset.receivable', ?, ?, ?, ?, 0, 'customer', ?, ?, ?)
  `).run(id, ar.id, ar.code, ar.name, ar.normal_balance, input.amountMinor, input.customerId, input.originLocationId, input.originLocationId);
  db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor, location_id
    ) VALUES (?, 2, ?, 'sale.revenue', ?, ?, ?, 0, ?, ?)
  `).run(id, revenue.id, revenue.code, revenue.name, revenue.normal_balance, input.amountMinor, input.originLocationId);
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
  insertInvoiceJournal(db, `journal-${input.id}`, { amountMinor: input.amountMinor, customerId, originLocationId });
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

  const reconciliation = reconcileCashSessionJournal(db, reversalDrawer.sessionId);
  assert.equal(reconciliation.status, 'matched');
  assert.equal(reconciliation.openingFloatMinor, '0');
  assert.equal(reconciliation.expectedCashMinor, '200000');
  assert.equal(reconciliation.operationalMovementMinor, '200000');
  assert.equal(reconciliation.journalCashNetMinor, '200000');
  assert.equal(reconciliation.discrepancyMinor, '0');
  assert.deepEqual(reconciliation.discrepancies, []);
});

test('sale cash expectation prefers immutable exact minor evidence over noisy legacy REAL compatibility values', () => {
  const { db, drawer } = fixture();
  db.prepare(`
    INSERT INTO sale_documents(
      ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount,
      actor_id, device_id, total_tendered_minor, total_financed_minor, change_minor
    ) VALUES ('sale-exact-evidence', 'sale-exact-evidence-key', 1, ?, 123.40, 123.40, 0.0100000000000001,
      'user-counter', 'dev-counter', 12340, 0, 1)
  `).run(drawer.sessionId);
  const allocationId = Number(db.prepare(`
    INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, idempotency_key)
    VALUES ('sale-exact-evidence', 'cash', NULL, 123.4000000000001, 'sale-exact-evidence-payment')
  `).run().lastInsertRowid);
  db.prepare(`
    INSERT INTO fraud_sale_payment_evidence(
      allocation_id, sale_ref, channel_code, bank_id, amount_minor,
      posted_requires_bank, posted_affects_cash_drawer, evidence_schema_version
    ) VALUES (?, 'sale-exact-evidence', 'cash', NULL, 12340, 0, 1, 1)
  `).run(allocationId);

  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), 1_012_339n);
  const reconciliation = reconcileCashSessionJournal(db, drawer.sessionId);
  assert.equal(reconciliation.status, 'discrepancy');
  assert.equal(reconciliation.discrepancyMinor, '12339');
  assert.ok(reconciliation.discrepancies.some((entry) =>
    entry.code === 'sale_cash_journal_mismatch'
    && entry.operationalMinor === '12339'
    && entry.journalMinor === '0'
    && entry.message.includes('sale')
  ));
});


test('receivable AR reconciliation matches operational facts to journal balance per customer and origin exactly', () => {
  const { db } = fixture();
  const backofficeActor = seedIdentityActor(db, { userId: 'user-ar-recon-backoffice', roleKey: 'owner', deviceType: 'backoffice', locationId: 1, deviceId: 'dev-ar-recon-backoffice', sessionId: 'ses-ar-recon-backoffice' });
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  seedInvoice(db, { id: 'inv-2', saleRef: 'sale-inv-2', amountMinor: 300_000n, originLocationId: 2 });
  postReceivablePayment(db, paymentInput({
    collectionContext: 'backoffice',
    cashSessionId: undefined,
    deviceId: 'dev-ar-recon-backoffice',
    idempotencyKey: 'pay-ar-recon-multi-origin',
    tenders: [{ channelCode: 'qris', grossMinor: 300_000n, changeMinor: 0n, bankId: 1, settlementReference: 'qris-ar-recon' }],
    allocations: [
      { receivableId: 'inv-1', amountMinor: 200_000n },
      { receivableId: 'inv-2', amountMinor: 100_000n },
    ],
  }), backofficeActor);

  const reconciliation = reconcileReceivablesJournal(db);
  assert.equal(reconciliation.status, 'matched');
  const origin1 = reconciliation.rows.find((candidate) => candidate.customerId === 'customer-1' && candidate.originLocationId === 1);
  const origin2 = reconciliation.rows.find((candidate) => candidate.customerId === 'customer-1' && candidate.originLocationId === 2);
  assert.ok(origin1);
  assert.ok(origin2);
  assert.equal(origin1.status, 'matched');
  assert.equal(origin1.operationalOutstandingMinor, '800000');
  assert.equal(origin1.journalBalanceMinor, '800000');
  assert.equal(origin2.status, 'matched');
  assert.equal(origin2.operationalOutstandingMinor, '200000');
  assert.equal(origin2.journalBalanceMinor, '200000');
  assert.deepEqual(reconciliation.discrepancies, []);
});

test('close drawer computes counted minus expected in exact minor units before legacy persistence', () => {
  const { db, actor, drawer } = fixture();
  closeDrawerSession(db, {
    sessionId: drawer.sessionId,
    countedCash: 10_000,
    actor: closeActorFor(actor),
    deviceId: actor.deviceId,
    idempotencyKey: 'close-main-before-exact-difference',
  });
  const microDrawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.userId,
    openingFloat: 0.1,
    deviceId: actor.deviceId,
    idempotencyKey: 'open-exact-difference',
  });
  const closed = closeDrawerSession(db, {
    sessionId: microDrawer.sessionId,
    countedCash: 0.3,
    actor: closeActorFor(actor),
    deviceId: actor.deviceId,
    idempotencyKey: 'close-exact-difference',
  });
  assert.equal(closed.expectedCash, 0.1);
  assert.equal(closed.difference, 0.2);
});

test('contradictory sale exact evidence and exact legacy REAL values fail closed instead of silently choosing one', () => {
  const { db, drawer } = fixture();
  db.prepare(`
    INSERT INTO sale_documents(
      ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount,
      actor_id, device_id, total_tendered_minor, total_financed_minor, change_minor
    ) VALUES ('sale-conflicting-evidence', 'sale-conflicting-evidence-key', 1, ?, 123.40, 123.40, 0.01,
      'user-counter', 'dev-counter', 12340, 0, 2)
  `).run(drawer.sessionId);
  const allocationId = Number(db.prepare(`
    INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, idempotency_key)
    VALUES ('sale-conflicting-evidence', 'cash', NULL, 123.40, 'sale-conflicting-evidence-payment')
  `).run().lastInsertRowid);
  db.prepare(`
    INSERT INTO fraud_sale_payment_evidence(
      allocation_id, sale_ref, channel_code, bank_id, amount_minor,
      posted_requires_bank, posted_affects_cash_drawer, evidence_schema_version
    ) VALUES (?, 'sale-conflicting-evidence', 'cash', NULL, 12341, 0, 1, 1)
  `).run(allocationId);

  assert.throws(() => expectedDrawerCashMinor(db, drawer.sessionId), /conflicts with exact evidence|exact evidence conflicts/);
});

test('backoffice payment and reversal never enter counter drawer expected cash or cash session reconciliation', () => {
  const { db, actor, drawer } = fixture();
  const backofficeActor = seedIdentityActor(db, { userId: 'user-backoffice-recon', roleKey: 'owner', deviceType: 'backoffice', locationId: 1, deviceId: 'dev-backoffice-recon', sessionId: 'ses-backoffice-recon' });
  db.exec("INSERT INTO banks(id, name, kind) VALUES (1, 'Bank Test', 'bank')");
  const payment = postReceivablePayment(db, paymentInput({
    collectionContext: 'backoffice',
    cashSessionId: undefined,
    deviceId: 'dev-backoffice-recon',
    idempotencyKey: 'pay-backoffice-drawer-recon',
    tenders: [{ channelCode: 'qris', grossMinor: 500_000n, changeMinor: 0n, bankId: 1, settlementReference: 'qris-backoffice' }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 500_000n }],
  }), backofficeActor);
  reverseReceivablePayment(db, payment.paymentId, {
    reason: 'backoffice salah input',
    mirrorOriginalTenders: true,
    collectionContext: 'backoffice',
    locationId: 1,
    deviceId: 'dev-backoffice-recon',
    idempotencyKey: 'reverse-backoffice-drawer-recon',
  }, backofficeActor);

  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), 1_000_000n);
  const reconciliation = reconcileCashSessionJournal(db, drawer.sessionId);
  assert.equal(reconciliation.status, 'matched');
  assert.equal(reconciliation.operationalMovementMinor, '0');
  assert.equal(reconciliation.operationalJournalCashNetMinor, '0');
});

test('receivable reconciliation reports journal-only AR debit per customer and origin with actionable discrepancy', () => {
  const { db } = fixture();
  const ar = db.prepare("SELECT id, code, name, normal_balance FROM accounting_accounts WHERE code = '1100'").get() as { id: number; code: string; name: string; normal_balance: string };
  const equity = db.prepare("SELECT id, code, name, normal_balance FROM accounting_accounts WHERE code = '3900'").get() as { id: number; code: string; name: string; normal_balance: string };
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('journal-extra-ar', 'JRN-TEST-extra-ar', 'test', 'extra-ar', 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', 'extra-ar-key')
  `).run();
  db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor, counterparty_type, counterparty_id, location_id, origin_location_id
    ) VALUES ('journal-extra-ar', 1, ?, 'opening_balance.asset.receivable', ?, ?, ?, 250000, 0, 'customer', 'customer-1', 1, 1)
  `).run(ar.id, ar.code, ar.name, ar.normal_balance);
  db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor, location_id
    ) VALUES ('journal-extra-ar', 2, ?, 'opening_balance.equity', ?, ?, ?, 0, 250000, 1)
  `).run(equity.id, equity.code, equity.name, equity.normal_balance);

  const reconciliation = reconcileReceivablesJournal(db);
  assert.equal(reconciliation.status, 'discrepancy');
  const discrepancy = reconciliation.discrepancies.find((row) => row.customerId === 'customer-1' && row.originLocationId === 1);
  assert.ok(discrepancy);
  assert.equal(discrepancy.code, 'receivable_journal_balance_mismatch');
  assert.equal(discrepancy.operationalOutstandingMinor, '1000000');
  assert.equal(discrepancy.journalBalanceMinor, '1250000');
  assert.equal(discrepancy.discrepancyMinor, '-250000');
  assert.match(discrepancy.message, /customer and origin/);
  assert.throws(() => reconcileCashSessionJournal(db, 999_999), /drawer session not found/);
});

test('AR journal lines without customer or origin dimensions are explicit reconciliation exceptions', () => {
  const { db } = fixture();
  const ar = db.prepare("SELECT id, code, name, normal_balance FROM accounting_accounts WHERE code = '1100'").get() as { id: number; code: string; name: string; normal_balance: string };
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('journal-undimensioned-ar', 'JRN-TEST-undimensioned-ar', 'test', 'undimensioned-ar', 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', 'undimensioned-ar-key')
  `).run();
  db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor
    ) VALUES ('journal-undimensioned-ar', 1, ?, 'test.ar', ?, ?, ?, 51000, 0)
  `).run(ar.id, ar.code, ar.name, ar.normal_balance);

  const reconciliation = reconcileReceivablesJournal(db);
  assert.equal(reconciliation.status, 'discrepancy');
  assert.deepEqual(reconciliation.unassignedJournalEvidence, { lineCount: 1, netMinor: '51000' });
  assert.ok(reconciliation.discrepancies.some((row) => row.code === 'receivable_journal_missing_dimensions'));
});

test('sale exact evidence preserves posting-time cash custody when channel configuration later changes', () => {
  const { db, drawer } = fixture();
  db.prepare(`
    INSERT INTO sale_documents(
      ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount,
      actor_id, device_id, total_tendered_minor, total_financed_minor, change_minor
    ) VALUES ('sale-custody-evidence', 'sale-custody-evidence-key', 1, ?, 100, 100, 0,
      'user-counter', 'dev-counter', 10000, 0, 0)
  `).run(drawer.sessionId);
  const allocationId = Number(db.prepare(`
    INSERT INTO payment_allocations(sale_ref, channel_code, bank_id, amount, idempotency_key)
    VALUES ('sale-custody-evidence', 'cash', NULL, 100, 'sale-custody-evidence-payment')
  `).run().lastInsertRowid);
  db.prepare(`
    INSERT INTO fraud_sale_payment_evidence(
      allocation_id, sale_ref, channel_code, bank_id, amount_minor,
      posted_requires_bank, posted_affects_cash_drawer, evidence_schema_version
    ) VALUES (?, 'sale-custody-evidence', 'cash', NULL, 10000, 0, 1, 1)
  `).run(allocationId);
  db.prepare("UPDATE payment_channels SET affects_cash_drawer = 0 WHERE code = 'cash'").run();

  assert.equal(expectedDrawerCashMinor(db, drawer.sessionId), 1_010_000n);
});
