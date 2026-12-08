import test from 'node:test';
import assert from 'node:assert/strict';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { seedReceivableReminderItems } from './helpers/receivable-reminder-fixtures.ts';
import { postBusinessDocument } from '../src/accounting/journal-service.ts';
import { createCustomer, evaluateCustomerCredit, updateCustomer } from '../src/customer-credit/service.ts';
import {
  backfillCustomerCounterparties,
  ensureCustomerCounterparty,
  openReceivablesForPolicy,
} from '../src/receivables/exposure.ts';

function seedExposureFixture() {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });
  seedReceivableReminderItems(db, [
    { invoiceId: 'INV-OPEN-1', customerId: 'cust-1', customerName: 'Customer One', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-10', originalAmountMinor: 100000n },
    { invoiceId: 'INV-OPEN-2', customerId: 'cust-1', customerName: 'Customer One', locationId: 2, documentDate: '2026-01-02', dueDate: '2026-01-09', originalAmountMinor: 250000n },
    { invoiceId: 'INV-PAID', customerId: 'cust-1', customerName: 'Customer One', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-08', originalAmountMinor: 70000n, status: 'paid' },
    { invoiceId: 'INV-CANCELLED', customerId: 'cust-1', customerName: 'Customer One', locationId: 2, documentDate: '2026-01-01', dueDate: '2026-01-07', originalAmountMinor: 80000n, status: 'cancelled' },
    { invoiceId: 'INV-OTHER', customerId: 'cust-2', customerName: 'Customer Two', locationId: 1, documentDate: '2026-01-01', dueDate: '2026-01-06', originalAmountMinor: 90000n },
  ]);
  return { db, actor };
}

test('openReceivablesForPolicy returns exact open and partial exposure globally across origin locations', () => {
  const { db } = seedExposureFixture();
  const rows = openReceivablesForPolicy(db, 'cust-1');
  assert.deepEqual(rows, [
    { documentId: 'INV-OPEN-2', dueDate: '2026-01-09', outstandingAmountMinor: '250000' },
    { documentId: 'INV-OPEN-1', dueDate: '2026-01-10', outstandingAmountMinor: '100000' },
  ]);
  assert.equal(rows.some((row) => row.documentId === 'INV-PAID'), false);
  assert.equal(rows.some((row) => row.documentId === 'INV-CANCELLED'), false);
  db.close();
});

test('customer counterparty bridge is stable one-to-one idempotent and reactivates ledger without shadow rows', () => {
  const { db } = seedExposureFixture();
  const first = ensureCustomerCounterparty(db, 'cust-1');
  assert.deepEqual(first, { counterpartyId: 'cust-1', customerId: 'cust-1', created: true, reactivated: false });
  const second = ensureCustomerCounterparty(db, 'cust-1');
  assert.deepEqual(second, { counterpartyId: 'cust-1', customerId: 'cust-1', created: false, reactivated: false });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_counterparties WHERE type = 'customer' AND id = 'cust-1'").get() as { count: number }).count, 1);

  db.prepare("UPDATE accounting_counterparties SET active = 0 WHERE id = 'cust-1'").run();
  const reactivated = ensureCustomerCounterparty(db, 'cust-1');
  assert.deepEqual(reactivated, { counterpartyId: 'cust-1', customerId: 'cust-1', created: false, reactivated: true });
  assert.equal((db.prepare("SELECT active FROM accounting_counterparties WHERE id = 'cust-1'").get() as { active: number }).active, 1);
  db.close();
});

test('counterparty backfill preserves inactive and merged customer ledger lineage without duplication', () => {
  const { db, actor } = seedExposureFixture();
  const canonical = createCustomer(db, actor, { displayName: 'Canonical Customer', source: 'admin' });
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, status, merged_into, merged_at, merged_by, merge_reason, created_by_user_id)
    VALUES ('cust-merged', 'cust-merged', 'Merged Customer', 'ctype-individual', 'ctier-umum', 'admin', 'merged', '${canonical.id}', '2026-01-01T00:00:00.000Z', 'owner-1', 'duplicate', 'owner-1');
    UPDATE customers SET status = 'inactive' WHERE id = 'cust-1';
  `);
  const first = backfillCustomerCounterparties(db);
  assert.ok(first.created >= 3);
  const before = db.prepare("SELECT id, type, active FROM accounting_counterparties WHERE type = 'customer' ORDER BY id").all() as Array<Record<string, unknown>>;
  const second = backfillCustomerCounterparties(db);
  assert.equal(second.created, 0);
  const after = db.prepare("SELECT id, type, active FROM accounting_counterparties WHERE type = 'customer' ORDER BY id").all() as Array<Record<string, unknown>>;
  assert.deepEqual(after, before);
  assert.ok(after.some((row) => row.id === 'cust-merged' && Number(row.active) === 1), 'merged customer ledger lineage remains payable');
  assert.ok(after.some((row) => row.id === 'cust-1' && Number(row.active) === 1), 'inactive customer ledger remains payable');
  assert.equal(after.filter((row) => row.id === 'cust-merged').length, 1);
  db.close();
});


test('counterparty backfill rolls back atomically when a later ledger lineage conflict is found', () => {
  const { db } = seedExposureFixture();
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('zz-conflict', 'zz-conflict', 'Conflict Customer', 'ctype-individual', 'ctier-umum', 'admin', 'owner-1');
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('zz-conflict', 'supplier', 'Supplier lineage must win', 1, 'fixture');
  `);
  assert.throws(() => backfillCustomerCounterparties(db), /conflicts|non-customer/i);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_counterparties WHERE type = 'customer'").get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT type FROM accounting_counterparties WHERE id = 'zz-conflict'").get() as { type: string }).type, 'supplier');
  db.close();
});

test('receivable payment journal posting fails closed without customer counterparty and succeeds after bridge', () => {
  const { db, actor } = seedExposureFixture();
  const input = {
    sourceType: 'receivable_payment',
    sourceId: 'pay-test-1',
    sourceEventVersion: 1,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: 'pay-test-1',
    actor,
    payload: { test: true },
    lines: [
      { accountSlot: 'receivable_payment.asset.cash', debitMinor: 1000n, dimensions: { locationId: 1, cashSessionId: 901 } },
      { accountSlot: 'receivable_payment.asset.receivable', creditMinor: 1000n, dimensions: { counterpartyType: 'customer', counterpartyId: 'cust-1', originLocationId: 1 } },
    ],
  };
  assert.throws(() => postBusinessDocument(db, input), /counterparty.*not found|inactive/i);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_id = 'pay-test-1'").get() as { count: number }).count, 0);
  ensureCustomerCounterparty(db, 'cust-1');
  const posted = postBusinessDocument(db, input);
  assert.equal(posted.totalDebitMinor, 1000n);
  assert.equal(posted.totalCreditMinor, 1000n);
  db.close();
});

test('open exposure feeds policy evaluation while inactive customer remains blocked for new credit', () => {
  const { db, actor } = seedExposureFixture();
  db.prepare('INSERT INTO customer_credit_policies(customer_id, credit_enabled) VALUES (?, 1)').run('cust-1');
  db.prepare("UPDATE customers SET status = 'inactive' WHERE id = 'cust-1'").run();
  ensureCustomerCounterparty(db, 'cust-1');
  assert.equal((db.prepare("SELECT active FROM accounting_counterparties WHERE id = 'cust-1'").get() as { active: number }).active, 1, 'payment ledger remains valid');
  const evaluation = evaluateCustomerCredit(db, actor, 'cust-1', {
    proposedFinancedAmountMinor: '10000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'f'.repeat(64),
    openDocuments: [],
  }, () => openReceivablesForPolicy(db, 'cust-1'));
  assert.equal(evaluation.decision, 'blocked');
  assert.ok(evaluation.blockingReasons.some((reason) => reason.code === 'customer_not_active'));
  assert.equal(evaluation.projectedOutstandingAmountMinor, '360000');
  db.close();
});
