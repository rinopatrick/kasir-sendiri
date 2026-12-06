import test from 'node:test';
import assert from 'node:assert/strict';
import {
  daysOverdue,
  evaluateProjectedCredit,
  resolveCreditPolicy,
  type CustomerPolicyLevel,
  type GlobalCreditPolicy,
  type TierPolicyLevel,
} from '../src/customer-credit/policy.ts';

function globalPolicy(overrides: Partial<GlobalCreditPolicy> = {}): GlobalCreditPolicy {
  return {
    defaultDueDays: 10,
    defaultCreditEnabled: false,
    dimensions: {
      max_outstanding_amount: { value: null, action: 'block' },
      max_open_document_count: { value: null, action: 'block' },
      max_overdue_days: { value: null, action: 'block' },
    },
    version: 1,
    ...overrides,
  };
}

function tierPolicy(overrides: Partial<TierPolicyLevel> = {}): TierPolicyLevel {
  return {
    tierId: 'tier-institution',
    defaultDueDays: null,
    defaultCreditEnabled: 'inherit',
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_open_document_count: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
    },
    version: 1,
    ...overrides,
  };
}

function customerPolicy(overrides: Partial<CustomerPolicyLevel> = {}): CustomerPolicyLevel {
  return {
    customerId: 'customer-a',
    status: 'active',
    creditEnabled: true,
    defaultDueDays: null,
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_open_document_count: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
    },
    manualHold: { active: false, mode: 'block', reason: null, validUntil: null },
    version: 1,
    ...overrides,
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    proposedFinancedAmountMinor: '10000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'a'.repeat(64),
    openDocuments: [],
    ...overrides,
  } as Parameters<typeof evaluateProjectedCredit>[1];
}

test('resolution is per field global then tier then customer with independent limit and action lineage', () => {
  const resolved = resolveCreditPolicy({
    global: globalPolicy({
      dimensions: {
        max_outstanding_amount: { value: '5000000000', action: 'warn' },
        max_open_document_count: { value: 7, action: 'warn' },
        max_overdue_days: { value: 14, action: 'warn' },
      },
    }),
    tier: tierPolicy({
      dimensions: {
        max_outstanding_amount: { limit: { mode: 'inherit', value: null }, action: 'block' },
        max_open_document_count: { limit: { mode: 'value', value: 3 }, action: 'inherit' },
        max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      },
    }),
    customer: customerPolicy({
      dimensions: {
        max_outstanding_amount: { limit: { mode: 'unlimited', value: null }, action: 'inherit' },
        max_open_document_count: { limit: { mode: 'inherit', value: null }, action: 'allow' },
        max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      },
    }),
  });

  const amount = resolved.dimensions.max_outstanding_amount;
  assert.equal(amount.limit.kind, 'unlimited');
  assert.equal(amount.limit.source, 'customer');
  assert.equal(amount.limit.sourceId, 'customer-a');
  assert.equal(amount.action.value, 'block');
  assert.equal(amount.action.source, 'tier');
  assert.equal(amount.action.sourceId, 'tier-institution');

  const count = resolved.dimensions.max_open_document_count;
  assert.deepEqual({ kind: count.limit.kind, value: count.limit.value, source: count.limit.source }, { kind: 'value', value: 3, source: 'tier' });
  assert.deepEqual({ value: count.action.value, source: count.action.source }, { value: 'allow', source: 'customer' });
});

test('due days resolve customer over tier over global and missing tier skips directly to customer or global', () => {
  const withAll = resolveCreditPolicy({
    global: globalPolicy({ defaultDueDays: 10 }),
    tier: tierPolicy({ defaultDueDays: 21 }),
    customer: customerPolicy({ defaultDueDays: 30 }),
  });
  assert.deepEqual({ value: withAll.defaultDueDays.value, source: withAll.defaultDueDays.source }, { value: 30, source: 'customer' });

  const tierOnly = resolveCreditPolicy({
    global: globalPolicy({ defaultDueDays: 10 }),
    tier: tierPolicy({ defaultDueDays: 21 }),
    customer: customerPolicy(),
  });
  assert.deepEqual({ value: tierOnly.defaultDueDays.value, source: tierOnly.defaultDueDays.source }, { value: 21, source: 'tier' });

  const noTier = resolveCreditPolicy({
    global: globalPolicy({ defaultDueDays: 10 }),
    tier: null,
    customer: customerPolicy(),
  });
  assert.deepEqual({ value: noTier.defaultDueDays.value, source: noTier.defaultDueDays.source }, { value: 10, source: 'global' });
});

test('zero is literal and strict greater-than boundary keeps exact equality allowed', () => {
  const policy = resolveCreditPolicy({
    global: globalPolicy({
      dimensions: {
        max_outstanding_amount: { value: '10000', action: 'block' },
        max_open_document_count: { value: 1, action: 'block' },
        max_overdue_days: { value: 0, action: 'block' },
      },
    }),
    tier: null,
    customer: customerPolicy(),
  });

  const equal = evaluateProjectedCredit(policy, input());
  assert.equal(equal.decision, 'allowed');
  assert.equal(equal.projectedOutstandingAmountMinor, '10000');
  assert.equal(equal.projectedOpenDocumentCount, 1);

  const overAmount = evaluateProjectedCredit(policy, input({ proposedFinancedAmountMinor: '10001' }));
  assert.equal(overAmount.decision, 'override_required');
  assert.equal(overAmount.approvalCanOverride, true);
  assert.ok(overAmount.blockingReasons.some((reason) => reason.dimension === 'max_outstanding_amount'));
});

test('overdue uses whole business calendar days from existing documents only', () => {
  assert.equal(daysOverdue('2026-01-10', '2026-01-10'), 0);
  assert.equal(daysOverdue('2026-01-10', '2026-01-11'), 1);
  assert.equal(daysOverdue('2026-01-10', '2026-01-09'), 0);

  const policy = resolveCreditPolicy({
    global: globalPolicy({
      dimensions: {
        max_outstanding_amount: { value: null, action: 'block' },
        max_open_document_count: { value: null, action: 'block' },
        max_overdue_days: { value: 2, action: 'warn' },
      },
    }),
    tier: null,
    customer: customerPolicy(),
  });
  const result = evaluateProjectedCredit(policy, input({
    openDocuments: [
      { documentId: 'old-1', dueDate: '2026-01-17', outstandingAmountMinor: '1' },
      { documentId: 'old-2', dueDate: '2026-01-18', outstandingAmountMinor: '1' },
    ],
  }));
  assert.equal(result.currentMaxOverdueDays, 3);
  assert.equal(result.decision, 'warned');
  assert.ok(result.warningReasons.some((reason) => reason.dimension === 'max_overdue_days'));
});

test('credit disabled and manual hold have priority and distinct override semantics', () => {
  const creditDisabled = evaluateProjectedCredit(resolveCreditPolicy({
    global: globalPolicy(), tier: null, customer: customerPolicy({ creditEnabled: false }),
  }), input());
  assert.equal(creditDisabled.decision, 'override_required');
  assert.equal(creditDisabled.approvalCanOverride, true);
  assert.ok(creditDisabled.blockingReasons.some((reason) => reason.code === 'credit_disabled'));

  const held = evaluateProjectedCredit(resolveCreditPolicy({
    global: globalPolicy(),
    tier: null,
    customer: customerPolicy({
      manualHold: { active: true, mode: 'block', reason: 'review owner', validUntil: '2026-01-20' },
    }),
  }), input());
  assert.equal(held.decision, 'blocked');
  assert.equal(held.approvalCanOverride, false);
  assert.ok(held.blockingReasons.some((reason) => reason.code === 'manual_hold_block'));

  const expiredHold = evaluateProjectedCredit(resolveCreditPolicy({
    global: globalPolicy(),
    tier: null,
    customer: customerPolicy({
      manualHold: { active: true, mode: 'block', reason: 'review owner', validUntil: '2026-01-19' },
    }),
  }), input());
  assert.equal(expiredHold.decision, 'allowed');
  assert.equal(expiredHold.manualHold.effective, false);
});

test('inactive merged or archived customers fail closed without approval override', () => {
  for (const status of ['inactive', 'archived', 'merged'] as const) {
    const result = evaluateProjectedCredit(resolveCreditPolicy({
      global: globalPolicy(), tier: null, customer: customerPolicy({ status }),
    }), input());
    assert.equal(result.decision, 'blocked');
    assert.equal(result.approvalCanOverride, false);
    assert.ok(result.blockingReasons.some((reason) => reason.code === 'customer_not_active'));
  }
});

test('invalid enums invalid money malformed dates and inverted due date fail closed', () => {
  assert.throws(() => resolveCreditPolicy({
    global: globalPolicy(), tier: null,
    customer: customerPolicy({
      dimensions: {
        max_outstanding_amount: { limit: { mode: 'magic' as never, value: null }, action: 'inherit' },
        max_open_document_count: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
        max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      },
    }),
  }), /invalid|unsupported/i);

  const policy = resolveCreditPolicy({ global: globalPolicy(), tier: null, customer: customerPolicy() });
  assert.throws(() => evaluateProjectedCredit(policy, input({ proposedFinancedAmountMinor: '10.5' })), /minor/i);
  assert.throws(() => evaluateProjectedCredit(policy, input({ transactionDate: '20/01/2026' })), /date/i);
  assert.throws(() => evaluateProjectedCredit(policy, input({ dueDate: '2026-01-19' })), /due date/i);
});

test('policy and input hashes are deterministic evidence hashes', () => {
  const first = resolveCreditPolicy({ global: globalPolicy(), tier: null, customer: customerPolicy() });
  const second = resolveCreditPolicy({ global: globalPolicy(), tier: null, customer: customerPolicy() });
  assert.equal(first.policyHash, second.policyHash);
  assert.match(first.policyHash, /^[0-9a-f]{64}$/);
  const evaluationA = evaluateProjectedCredit(first, input());
  const evaluationB = evaluateProjectedCredit(first, input());
  assert.equal(evaluationA.inputHash, evaluationB.inputHash);
  assert.match(evaluationA.inputHash, /^[0-9a-f]{64}$/);
});


test('credit money arithmetic remains exact beyond JavaScript safe integer range', () => {
  const huge = '9007199254740993';
  const policy = resolveCreditPolicy({
    global: globalPolicy({
      dimensions: {
        max_outstanding_amount: { value: '18014398509481986', action: 'block' },
        max_open_document_count: { value: null, action: 'block' },
        max_overdue_days: { value: null, action: 'block' },
      },
    }),
    tier: null,
    customer: customerPolicy(),
  });
  const result = evaluateProjectedCredit(policy, input({
    proposedFinancedAmountMinor: huge,
    openDocuments: [{ documentId: 'huge-doc', dueDate: '2026-01-20', outstandingAmountMinor: huge }],
  }));
  assert.equal(result.projectedOutstandingAmountMinor, '18014398509481986');
  assert.equal(result.decision, 'allowed');
  const over = evaluateProjectedCredit(policy, input({
    proposedFinancedAmountMinor: '9007199254740994',
    openDocuments: [{ documentId: 'huge-doc', dueDate: '2026-01-20', outstandingAmountMinor: huge }],
  }));
  assert.equal(over.projectedOutstandingAmountMinor, '18014398509481987');
  assert.equal(over.decision, 'override_required');
});
