import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { setManualHoldWithApproval } from './helpers/manual-hold-approval.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { postPurchase, type PostingPolicy } from '../src/posting.ts';
import { openDrawerSession } from '../src/payments.ts';
import { createCustomer, resolveCustomerCreditDueDateForPosting, updateCreditPolicy, updateCustomer } from '../src/customer-credit/service.ts';
import { postExactSaleDocument, type ExactSaleDocumentInput } from '../src/receivables/sale-credit.ts';
import { closeDrawerSession, postSaleDocument } from '../src/payments.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { PERMISSION_KEYS } from '../src/identity/permission-registry.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function fixture() {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-1', 'item satu', 100000)");
  const purchaser = testActor(['inventory.purchase.create'], { id: 'owner-purchase' });
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 20, unitCost: 60000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev', idempotencyKey: `purchase-${Math.random()}`,
  });
  const actor = testActor(['sale.create', 'sale.credit_create'], { id: 'cashier-credit' });
  const actorContext = postingActorContext(db, actor);
  const session = openDrawerSession(db, {
    locationId: 1, cashierId: actor.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: `open-${Math.random()}`,
  });
  const ownerContext = postingActorContext(db, testActor([], { id: 'owner-credit-admin' }));
  const customer = createCustomer(db, ownerContext, { displayName: 'Credit Customer', source: 'admin' });
  updateCreditPolicy(db, ownerContext, customer.id, { creditEnabled: true, reason: 'aktivasi kredit teruji' });
  return { db, actor, actorContext, session, customer, ownerContext };
}

function exactSale(db: DatabaseSync, input: {
  key: string;
  sessionId: number;
  actor: ReturnType<typeof testActor>;
  actorContext: ExactSaleDocumentInput['actorContext'];
  customerId?: string;
  payments?: ExactSaleDocumentInput['payments'];
  dueDate?: string;
}): ExactSaleDocumentInput {
  return {
    locationId: 1,
    cashSessionId: input.sessionId,
    actor: input.actor,
    actorContext: input.actorContext,
    deviceId: 'dev',
    idempotencyKey: input.key,
    lines: [{ itemId: 1, qty: '1', unitPriceMinor: '10000000' }],
    payments: input.payments ?? [{ channelCode: 'cash', amountMinor: '10000000' }],
    ...(input.customerId === undefined ? {} : {
      credit: {
        customerId: input.customerId,
        ...(input.dueDate === undefined ? {} : { dueDate: input.dueDate }),
      },
    }),
  };
}

function count(db: DatabaseSync, sql: string, ...params: unknown[]): number {
  return Number((db.prepare(sql).get(...params as never[]) as { count: number }).count);
}

test('exact sale price floor uses exact decimal authority at the discount equality boundary', () => {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-1', 'item satu', 100000000)");
  const purchaser = testActor(['inventory.purchase.create'], { id: 'owner-floor-purchase' });
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 2, unitCost: 66666667, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev', idempotencyKey: 'purchase-exact-floor-boundary',
  });
  const actor = testActor(['sale.create', 'sale.price_override'], { id: 'cashier-exact-floor' });
  const actorContext = postingActorContext(db, actor);
  const session = openDrawerSession(db, {
    locationId: 1, cashierId: actor.id, openingFloat: 0, deviceId: 'dev', idempotencyKey: 'open-exact-floor-boundary',
  });

  const result = postExactSaleDocument(db, {
    locationId: 1,
    cashSessionId: session.sessionId,
    actor,
    actorContext,
    deviceId: 'dev',
    idempotencyKey: 'sale-exact-floor-boundary',
    lines: [{ itemId: 1, qty: '1', unitPriceMinor: '10000000000', discountPercent: '33.333333' }],
    payments: [{ channelCode: 'cash', amountMinor: '6666666700' }],
  }, policy);

  assert.equal(result.totalMinor, '6666666700');
  assert.equal(result.totalTenderedMinor, '6666666700');
  assert.equal(result.changeMinor, '0');
  db.close();
});

test('exact sale stock availability uses scaled integer quantity authority at the decimal equality boundary', () => {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-1', 'item satu', 1000)");
  const purchaser = testActor(['inventory.purchase.create'], { id: 'owner-qty-purchase' });
  for (const [key, qty] of [['purchase-qty-01', 0.1], ['purchase-qty-07', 0.7]] as const) {
    postPurchase(db, {
      itemId: 1, locationId: 1, qty, unitCost: 500, actor: purchaser,
      actorContext: postingActorContext(db, purchaser),
      settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
      deviceId: 'dev', idempotencyKey: key,
    });
  }
  const actor = testActor(['sale.create'], { id: 'cashier-exact-qty' });
  const actorContext = postingActorContext(db, actor);
  const session = openDrawerSession(db, {
    locationId: 1, cashierId: actor.id, openingFloat: 0, deviceId: 'dev', idempotencyKey: 'open-exact-qty-boundary',
  });

  const result = postExactSaleDocument(db, {
    locationId: 1,
    cashSessionId: session.sessionId,
    actor,
    actorContext,
    deviceId: 'dev',
    idempotencyKey: 'sale-exact-qty-boundary',
    lines: [{ itemId: 1, qty: '0.8', unitPriceMinor: '100000' }],
    payments: [{ channelCode: 'cash', amountMinor: '80000' }],
  }, policy);

  assert.equal(result.totalMinor, '80000');
  const movement = db.prepare("SELECT qty_scaled FROM movements WHERE type = 'sale' AND ref_id = ?").get(result.refId) as { qty_scaled: number | bigint };
  assert.equal(BigInt(movement.qty_scaled), -800000n);
  db.close();
});

test('exact mixed tender totals keep payment evidence aligned when financing precedes cash', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const result = postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-financing-first-exact-alignment', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [
      { channelCode: 'customer_credit', amountMinor: '5000000' },
      { channelCode: 'cash', amountMinor: '6000000' },
    ],
  }), policy);

  assert.equal(result.totalTenderedMinor, '6000000');
  assert.equal(result.totalFinancedMinor, '5000000');
  assert.equal(result.changeMinor, '1000000');
  db.close();
});

test('owner vector mixed cash and credit posts sale invoice policy evidence and balanced AR journal atomically', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const input = exactSale(db, {
    key: 'sale-credit-owner-vector', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [
      { channelCode: 'cash', amountMinor: '6000000' },
      { channelCode: 'customer_credit', amountMinor: '5000000' },
    ],
  });
  const result = postExactSaleDocument(db, input, policy);

  assert.equal(result.totalTenderedMinor, '6000000');
  assert.equal(result.totalFinancedMinor, '5000000');
  assert.equal(result.changeMinor, '1000000');
  assert.equal(result.change, 10000);
  assert.equal(result.totalPaid, 60000);
  assert.ok(result.receivableDocumentId);
  assert.ok(result.journalId);
  assert.match(result.policySnapshotHash ?? '', /^[0-9a-f]{64}$/);

  const sale = db.prepare('SELECT customer_id, total_tendered_minor, total_financed_minor, change_minor FROM sale_documents WHERE ref_id = ?').get(result.refId) as Record<string, unknown>;
  assert.equal(sale.customer_id, customer.id);
  assert.equal(Number(sale.total_tendered_minor), 6000000);
  assert.equal(Number(sale.total_financed_minor), 5000000);
  assert.equal(Number(sale.change_minor), 1000000);

  const allocations = db.prepare('SELECT channel_code, amount FROM payment_allocations WHERE sale_ref = ? ORDER BY id').all(result.refId) as Array<Record<string, unknown>>;
  assert.deepEqual(allocations.map((row) => [row.channel_code, Number(row.amount)]), [
    ['cash', 60000],
    ['customer_credit', 50000],
  ]);

  const invoice = db.prepare('SELECT * FROM receivable_documents WHERE sale_ref = ?').get(result.refId) as Record<string, unknown>;
  assert.equal(invoice.id, result.receivableDocumentId);
  assert.equal(invoice.customer_id, customer.id);
  assert.equal(invoice.source_type, 'sale');
  assert.equal(Number(invoice.original_amount_minor), 5000000);
  assert.equal(Number(invoice.initial_outstanding_minor), 5000000);
  assert.equal(invoice.origin_location_id, 1);
  assert.equal(invoice.due_date_source, 'global');
  assert.equal(invoice.journal_id, result.journalId);
  assert.equal(invoice.actor_user_id, actorContext.userId);
  assert.equal(invoice.actor_session_id, actorContext.sessionId);
  assert.equal(invoice.actor_device_id, actorContext.deviceId);
  assert.equal(invoice.actor_location_id, 1);
  assert.equal(invoice.idempotency_key, 'sale-credit-owner-vector:receivable');
  assert.match(String(invoice.policy_snapshot_json), /"decision":"allowed"/);

  const journal = db.prepare("SELECT debit_minor AS debit, credit_minor AS credit, account_code_snapshot AS code, counterparty_type AS cptype, counterparty_id AS cpid, location_id AS loc, origin_location_id AS origin FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no").all(result.journalId) as Array<Record<string, unknown>>;
  const ar = journal.find((row) => row.code === '1100');
  assert.ok(ar);
  assert.equal(Number(ar.debit), 5000000);
  assert.equal(Number(ar.credit), 0);
  assert.equal(ar.cptype, 'customer');
  assert.equal(ar.cpid, customer.id);
  assert.equal(Number(ar.loc), 1);
  assert.equal(Number(ar.origin), 1);
  const cash = journal.find((row) => row.code === '1000');
  assert.ok(cash);
  assert.equal(Number(cash.debit), 5000000);
  const totals = db.prepare('SELECT SUM(debit_minor) AS debit, SUM(credit_minor) AS credit FROM accounting_journal_lines WHERE journal_id = ?').get(result.journalId) as Record<string, unknown>;
  assert.equal(Number(totals.debit), Number(totals.credit));

  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM customer_credit_evaluations WHERE customer_id = ?', customer.id), 1);
  assert.equal(count(db, "SELECT COUNT(*) AS count FROM audit_events WHERE action = 'sale.credit_posted' AND object_id = ?", result.refId), 1);

  const replay = postExactSaleDocument(db, input, policy);
  assert.deepEqual(replay, result);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 1);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 1);
  assert.equal(count(db, "SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'sale'"), 1);
  assert.throws(() => postExactSaleDocument(db, {
    ...input,
    payments: [
      { channelCode: 'cash', amountMinor: '6000000' },
      { channelCode: 'customer_credit', amountMinor: '5000001' },
    ],
  }, policy), /idempotency key conflict/);
  db.close();
});


test('credit sale permission keys are active registry keys', () => {
  assert.ok(PERMISSION_KEYS.includes('sale.credit_create'));
  assert.ok(PERMISSION_KEYS.includes('sale.credit_due_date.override'));
  assert.ok(PERMISSION_KEYS.includes('approval.decide.sale.credit_create'));
});

test('full credit sale with no monetary tender posts AR revenue and COGS without cash custody', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const result = postExactSaleDocument(db, exactSale(db, {
    key: 'sale-full-credit', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy);
  assert.equal(result.totalTenderedMinor, '0');
  assert.equal(result.totalFinancedMinor, '10000000');
  assert.equal(result.changeMinor, '0');
  assert.equal(result.totalPaid, 0);
  const invoice = db.prepare('SELECT original_amount_minor, initial_outstanding_minor FROM receivable_documents WHERE id = ?').get(result.receivableDocumentId!) as Record<string, unknown>;
  assert.equal(Number(invoice.original_amount_minor), 10000000);
  assert.equal(Number(invoice.initial_outstanding_minor), 10000000);
  const lines = db.prepare('SELECT account_code_snapshot AS code, debit_minor AS debit, credit_minor AS credit FROM accounting_journal_lines WHERE journal_id = ?').all(result.journalId) as Array<Record<string, unknown>>;
  assert.equal(lines.some((row) => row.code === '1000' && Number(row.debit) > 0), false);
  assert.equal(Number(lines.find((row) => row.code === '1100')?.debit), 10000000);
  assert.equal(Number(lines.find((row) => row.code === '4000')?.credit), 10000000);
  db.close();
});

test('underpayment without financing and financed amount above sale due are rejected atomically', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-underpaid', sessionId: session.sessionId, actor, actorContext,
    payments: [{ channelCode: 'cash', amountMinor: '4000000' }],
  }), policy), /payment total is less than sale total/);
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-overfinanced', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000001' }],
  }), policy), /financed amount exceeds sale due/);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM movements'), 1); // fixture purchase only
  db.close();
});

test('credit channel without explicit contract and conflicting legacy exact evidence are rejected', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-no-contract', sessionId: session.sessionId, actor, actorContext,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy), /credit contract required/);
  const exactInput = {
    lines: [{ itemId: 1, qty: '1', unitPriceMinor: '10000000' }],
    payments: [{ channelCode: 'cash', amountMinor: '10000000' }],
  };
  assert.throws(() => postSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor, actorContext, deviceId: 'dev', idempotencyKey: 'sale-conflict-exact',
    lines: [{ itemId: 1, qty: 1, unitPrice: 99999 }],
    payments: [{ channelCode: 'cash', amount: 100000 }],
    exactInput,
  }, policy), /legacy and exact sale inputs conflict/);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 0);
  db.close();
});

test('inactive disabled and manually held customers are rejected without financial facts', () => {
  const { db, actor, actorContext, session, customer, ownerContext } = fixture();
  const disabled = createCustomer(db, ownerContext, { displayName: 'Disabled Credit', source: 'admin' });
  updateCreditPolicy(db, ownerContext, disabled.id, { creditEnabled: false, reason: 'nonaktifkan kredit teruji' });
  const held = createCustomer(db, ownerContext, { displayName: 'Held Credit', source: 'admin' });
  updateCreditPolicy(db, ownerContext, held.id, { creditEnabled: true, reason: 'aktivasi kredit teruji' });
  setManualHoldWithApproval(db, ownerContext, held.id, { active: true, reason: 'review dokumen' });
  updateCustomer(db, ownerContext, customer.id, { status: 'inactive' });
  for (const [key, customerId, pattern] of [
    ['inactive', customer.id, /customer credit policy blocked/],
    ['disabled', disabled.id, /sale\.credit_create permission required/],
    ['held', held.id, /customer credit policy blocked/],
  ] as const) {
    assert.throws(() => postExactSaleDocument(db, exactSale(db, {
      key: `sale-${key}`, sessionId: session.sessionId, actor, actorContext, customerId,
      payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
    }), policy), pattern);
  }
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM payment_allocations'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM customer_credit_evaluations'), 0);
  db.close();
});


test('overridable credit block consumes exactly one transaction-bound approval and replay stays idempotent', () => {
  const { db, actor, actorContext, session, ownerContext } = fixture();
  const customer = createCustomer(db, ownerContext, { displayName: 'Override Credit', source: 'admin' });
  updateCreditPolicy(db, ownerContext, customer.id, { creditEnabled: false, reason: 'nonaktifkan kredit teruji' });
  const input = exactSale(db, {
    key: 'sale-credit-approved', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  });
  const transactionDate = new Date().toISOString().slice(0, 10);
  const dueResolution = resolveCustomerCreditDueDateForPosting(db, customer.id, transactionDate);
  const cartHash = canonicalPayloadHash({ locationId: 1, cashSessionId: session.sessionId, lines: input.lines, payments: input.payments });
  const sourceDocumentHash = canonicalPayloadHash({ cartHash, customerId: customer.id, financedAmountMinor: '10000000', locationId: 1, cashSessionId: session.sessionId });
  const approvalPayload = {
    actionType: 'sale.credit_create', version: 'sale-credit-v1', customerId: customer.id, transactionDate, dueDate: dueResolution.dueDate,
    dueDateSource: dueResolution.dueDateSource, saleDueMinor: '10000000', totalTenderedMinor: '0',
    financedAmountMinor: '10000000', changeMinor: '0', sourceDocumentHash,
    locationId: 1, deviceId: 'dev', cashierUserId: actorContext.userId,
  };
  assert.throws(() => postExactSaleDocument(db, input, policy), /sale\.credit_create permission required/);
  const approval = requestApproval(db, actorContext, { actionType: 'sale.credit_create', payload: approvalPayload, reason: 'owner approved exception' });
  const approver = seedIdentityActor(db, { userId: 'credit-approver', roleKey: 'owner', locationId: 1 });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'approved after document review');
  input.credit = { ...input.credit!, approvalId: approval.id, approvalCode: decision.code! };
  const result = postExactSaleDocument(db, input, policy);
  assert.equal(result.totalFinancedMinor, '10000000');
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(approval.id) as { status: string }).status, 'consumed');
  assert.equal((db.prepare('SELECT approval_id FROM receivable_documents WHERE id = ?').get(result.receivableDocumentId!) as { approval_id: string }).approval_id, approval.id);
  assert.deepEqual(postExactSaleDocument(db, input, policy), result);
  const wrongCodeReplay = { ...input, credit: { ...input.credit!, approvalCode: decision.code === '000000' ? '000001' : '000000' } };
  assert.deepEqual(postExactSaleDocument(db, wrongCodeReplay, policy), result);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 1);
  const stolen = { ...input, idempotencyKey: 'sale-credit-approved-second-key' };
  assert.throws(() => postExactSaleDocument(db, stolen, policy), /already consumed|cannot be consumed/);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 1);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 1);
  db.close();
});


test('due date override requires existing override permission and reason then writes exact lineage audit', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const overridden = exactSale(db, {
    key: 'sale-credit-due-denied', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }], dueDate: '2099-02-01',
  });
  assert.throws(() => postExactSaleDocument(db, overridden, policy), /sale\.credit_due_date\.override permission required/);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
  const overrideActor = testActor(['sale.create', 'sale.credit_create', 'sale.credit_due_date.override'], { id: 'cashier-credit-override' });
  const overrideContext = postingActorContext(db, overrideActor);
  const input = exactSale(db, {
    key: 'sale-credit-due-override', sessionId: session.sessionId, actor: overrideActor, actorContext: overrideContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }], dueDate: '2099-02-01',
  });
  input.credit = { ...input.credit!, dueDateOverrideReason: 'termin khusus disetujui owner' };
  const result = postExactSaleDocument(db, input, policy);
  const invoice = db.prepare('SELECT due_date, due_date_source FROM receivable_documents WHERE id = ?').get(result.receivableDocumentId!) as Record<string, unknown>;
  assert.equal(invoice.due_date, '2099-02-01');
  assert.equal(invoice.due_date_source, 'transaction_override');
  assert.equal(count(db, "SELECT COUNT(*) AS count FROM audit_events WHERE action = 'sale.credit_due_date_overridden' AND object_id = ?", result.refId), 1);
  db.close();
});

test('policy limits are inclusive warned decisions post evidence and open exposure is transaction bound', () => {
  const { db, actor, actorContext, session, customer, ownerContext } = fixture();
  const dimensions = (value: string, action: 'block' | 'warn') => ({
    max_outstanding_amount: { limit: { mode: 'value' as const, value }, action },
    max_open_document_count: { limit: { mode: 'unlimited' as const, value: null }, action: 'inherit' as const },
    max_overdue_days: { limit: { mode: 'unlimited' as const, value: null }, action: 'inherit' as const },
  });
  updateCreditPolicy(db, ownerContext, customer.id, { creditEnabled: true, reason: 'limit inclusif', dimensions: dimensions('10000000', 'block') });
  const inclusive = postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-limit-inclusive', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy);
  assert.equal(inclusive.policyDecision, 'allowed');

  const warnedCustomer = createCustomer(db, ownerContext, { displayName: 'Warned Credit', source: 'admin' });
  updateCreditPolicy(db, ownerContext, warnedCustomer.id, { creditEnabled: true, reason: 'limit warn', dimensions: dimensions('9999999', 'warn') });
  const warned = postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-limit-warned', sessionId: session.sessionId, actor, actorContext, customerId: warnedCustomer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy);
  assert.equal(warned.policyDecision, 'warned');

  const exposed = createCustomer(db, ownerContext, { displayName: 'Exposure Credit', source: 'admin' });
  updateCreditPolicy(db, ownerContext, exposed.id, { creditEnabled: true, reason: 'limit exposure', dimensions: dimensions('15000000', 'block') });
  postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-exposure-first', sessionId: session.sessionId, actor, actorContext, customerId: exposed.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy);
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-exposure-second', sessionId: session.sessionId, actor, actorContext, customerId: exposed.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy), /sale\.credit_create permission required/);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents WHERE customer_id = ?', exposed.id), 1);

  const blockedCustomer = createCustomer(db, ownerContext, { displayName: 'Blocked Credit', source: 'admin' });
  updateCreditPolicy(db, ownerContext, blockedCustomer.id, { creditEnabled: true, reason: 'limit block', dimensions: dimensions('9999999', 'block') });
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-one-minor-over', sessionId: session.sessionId, actor, actorContext, customerId: blockedCustomer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy), /sale\.credit_create permission required/);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents WHERE customer_id = ?', blockedCustomer.id), 0);
  db.close();
});

test('cross customer financing counterparty conflict and journal failure all fail closed with total rollback', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const cross = exactSale(db, {
    key: 'sale-credit-cross-customer', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  });
  (cross.payments[0] as unknown as Record<string, unknown>).customerId = 'different-customer';
  assert.throws(() => postExactSaleDocument(db, cross, policy), /unknown field customerId|cross-customer financing/);

  db.prepare("INSERT INTO accounting_counterparties(id, type, display_name, active, created_by) VALUES (?, 'supplier', 'Conflict', 1, 'test')").run(customer.id);
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-counterparty-conflict', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy), /counterparty id conflicts/);
  db.prepare('DELETE FROM accounting_counterparties WHERE id = ?').run(customer.id);

  db.prepare("UPDATE accounting_accounts SET active = 0 WHERE code = '4000'").run();
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-journal-failure', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy), /inactive|not found|required/i);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM payment_allocations'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM customer_credit_evaluations'), 0);
  assert.equal(count(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'OUT'"), 0);
  db.close();
});

test('cash drawer counts monetary tender net of change but never customer credit financing custody', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-drawer', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [
      { channelCode: 'cash', amountMinor: '6000000' },
      { channelCode: 'customer_credit', amountMinor: '5000000' },
    ],
  }), policy);
  const closeActor = testActor(['drawer.close'], { id: 'cashier-credit' });
  const closed = closeDrawerSession(db, {
    sessionId: session.sessionId, countedCash: 150000, actor: closeActor, deviceId: 'dev', idempotencyKey: 'close-credit-drawer',
  });
  assert.equal(closed.expectedCash, 150000);
  assert.equal(closed.difference, 0);
  db.close();
});


test('exact fractional quantity sale totals are authoritative without legacy float artifacts', () => {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ITEM-FRAC', 'fraction item', 1305)");
  const purchaser = testActor(['inventory.purchase.create'], { id: 'owner-purchase-frac' });
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 2, unitCost: 500, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'dev', idempotencyKey: 'purchase-frac',
  });
  const actor = testActor(['sale.create'], { id: 'cashier-frac' });
  const actorContext = postingActorContext(db, actor);
  const session = openDrawerSession(db, { locationId: 1, cashierId: actor.id, openingFloat: 0, deviceId: 'dev', idempotencyKey: 'open-frac' });
  const result = postExactSaleDocument(db, {
    locationId: 1, cashSessionId: session.sessionId, actor, actorContext, deviceId: 'dev', idempotencyKey: 'sale-frac-exact',
    lines: [{ itemId: 1, qty: '0.011', unitPriceMinor: '130500' }],
    payments: [{ channelCode: 'cash', amountMinor: '1436' }],
  }, policy);
  assert.equal(result.totalTenderedMinor, '1436');
  assert.equal(result.changeMinor, '0');
  assert.equal(result.total, 14.36);
  const sale = db.prepare('SELECT total, total_paid, change_amount, total_tendered_minor, change_minor FROM sale_documents WHERE ref_id = ?').get(result.refId) as Record<string, unknown>;
  assert.equal(Number(sale.total), 14.36);
  assert.equal(Number(sale.total_paid), 14.36);
  assert.equal(Number(sale.change_amount), 0);
  assert.equal(Number(sale.total_tendered_minor), 1436);
  db.close();
});


test('credit contract accepts explicit null optional fields as omitted and resolves default due date', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const input = exactSale(db, {
    key: 'sale-credit-null-optionals', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  });
  input.credit = {
    customerId: customer.id,
    dueDate: null,
    dueDateOverrideReason: null,
    approvalId: null,
    approvalCode: null,
  };
  const result = postExactSaleDocument(db, input, policy);
  const invoice = db.prepare('SELECT due_date_source, approval_id FROM receivable_documents WHERE id = ?').get(result.receivableDocumentId!) as Record<string, unknown>;
  assert.equal(invoice.due_date_source, 'global');
  assert.equal(invoice.approval_id, null);
  db.close();
});


test('missing customer invalid due date and past due date are rejected before financial facts', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  assert.throws(() => postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-missing-customer', sessionId: session.sessionId, actor, actorContext, customerId: 'missing-customer',
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy), /customer not found/);
  const overrideActor = testActor(['sale.create', 'sale.credit_create', 'sale.credit_due_date.override'], { id: 'cashier-credit-due-validation' });
  const overrideContext = postingActorContext(db, overrideActor);
  for (const [key, dueDate] of [['bad-due', 'not-a-date'], ['past-due', '2000-01-01']] as const) {
    const input = exactSale(db, {
      key: `sale-credit-${key}`, sessionId: session.sessionId, actor: overrideActor, actorContext: overrideContext, customerId: customer.id,
      payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }], dueDate,
    });
    input.credit = { ...input.credit!, dueDateOverrideReason: 'uji validasi tanggal' };
    assert.throws(() => postExactSaleDocument(db, input, policy), /due date|transaction date/i);
  }
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents'), 0);
  db.close();
});

test('multiple financing rows for the same customer aggregate into exactly one invoice', () => {
  const { db, actor, actorContext, session, customer } = fixture();
  const result = postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-multiple-financing', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [
      { channelCode: 'customer_credit', amountMinor: '6000000' },
      { channelCode: 'customer_credit', amountMinor: '4000000' },
    ],
  }), policy);
  assert.equal(result.totalFinancedMinor, '10000000');
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM receivable_documents WHERE sale_ref = ?', result.refId), 1);
  assert.equal(count(db, "SELECT COUNT(*) AS count FROM payment_allocations WHERE sale_ref = ? AND channel_code = 'customer_credit'", result.refId), 2);
  assert.equal(count(db, 'SELECT COUNT(*) AS count FROM customer_credit_evaluations WHERE customer_id = ?', customer.id), 1);
  db.close();
});

test('customer default due days win over tier and global lineage in sale invoice', () => {
  const { db, actor, actorContext, session, customer, ownerContext } = fixture();
  updateCreditPolicy(db, ownerContext, customer.id, { creditEnabled: true, reason: 'due customer', defaultDueDays: 21 });
  const result = postExactSaleDocument(db, exactSale(db, {
    key: 'sale-credit-customer-due', sessionId: session.sessionId, actor, actorContext, customerId: customer.id,
    payments: [{ channelCode: 'customer_credit', amountMinor: '10000000' }],
  }), policy);
  const invoice = db.prepare('SELECT due_date, due_date_source, document_date FROM receivable_documents WHERE id = ?').get(result.receivableDocumentId!) as Record<string, string>;
  assert.equal(invoice.due_date_source, 'customer');
  const expected = new Date(Date.UTC(Number(invoice.document_date.slice(0, 4)), Number(invoice.document_date.slice(5, 7)) - 1, Number(invoice.document_date.slice(8, 10)) + 21)).toISOString().slice(0, 10);
  assert.equal(invoice.due_date, expected);
  db.close();
});
