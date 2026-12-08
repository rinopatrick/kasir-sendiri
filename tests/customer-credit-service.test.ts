import test from 'node:test';
import assert from 'node:assert/strict';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import type { DatabaseSync } from 'node:sqlite';
import {
  createCustomer,
  evaluateCustomerCredit,
  getCustomerDetail,
  getEffectiveCreditPolicy,
  saveContactPerson,
  setManualHold,
  updateCreditPolicy,
  updateCustomer,
} from '../src/customer-credit/service.ts';

function fixture(role: 'owner' | 'admin' | 'cashier' = 'owner') {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: `${role}-1`, roleKey: role, locationId: 1 });
  return { db, actor };
}

function holdPayload(customerId: string, policyVersion: number, input: { active: boolean; reason: string; validUntil?: string | null }) {
  return {
    actionType: 'customer.credit_hold.write',
    version: 'customer-credit-hold-v1',
    customerId,
    policyVersion,
    locationId: 1,
    active: input.active,
    reason: input.reason,
    validUntil: input.active ? input.validUntil ?? null : null,
  };
}

function approveHold(db: DatabaseSync, requester: ActorContext, payload: Record<string, unknown>): { approvalId: string; code: string } {
  const approver = seedIdentityActor(db, { userId: `owner-approver-${Math.random()}`, roleKey: 'owner', locationId: 1 });
  const requested = requestApproval(db, requester, {
    actionType: 'customer.credit_hold.write',
    payload,
    reason: String(payload.reason),
  });
  const decided = decideApproval(db, approver, requested.id, 'approve', 'perubahan hold disetujui');
  assert.ok(decided.code);
  return { approvalId: requested.id, code: decided.code };
}

test('cashier inline create is minimal explicit unverified umum and credit disabled', () => {
  const { db, actor } = fixture('cashier');
  const created = createCustomer(db, actor, {
    inline: true,
    displayName: 'Bu Rina',
    phone: '+62 812-345',
    notes: 'langganan',
  });
  assert.equal(created.source, 'cashier_inline');
  assert.equal(created.verificationStatus, 'unverified');
  assert.equal(created.tierCode, 'umum');
  assert.equal(created.typeKey, 'individual');
  assert.equal(created.creditPolicy.creditEnabled, false);
  assert.throws(() => createCustomer(db, actor, {
    inline: true,
    displayName: 'Bad',
    creditEnabled: true,
  } as never), /inline|credit/i);
  db.close();
});

test('admin master create update persists type tier contacts and writes old new audit', () => {
  const { db, actor } = fixture('admin');
  const created = createCustomer(db, actor, {
    displayName: 'PT Maju', legalName: 'PT Maju Jaya', typeKey: 'organization', tierCode: 'umum',
    phone: '021555', email: 'ap@example.test', source: 'admin',
  });
  assert.equal(created.typeKey, 'organization');
  const contact = saveContactPerson(db, actor, created.id, { name: 'Rina', roleTitle: 'AP', phone: '0812', isPrimary: true });
  assert.equal(contact.isPrimary, true);
  const updated = updateCustomer(db, actor, created.id, { displayName: 'PT Maju Bersama', verificationStatus: 'verified' });
  assert.equal(updated.displayName, 'PT Maju Bersama');
  assert.equal(updated.verificationStatus, 'verified');
  const audits = db.prepare("SELECT action, before_json, after_json FROM audit_events WHERE object_type = 'customer' AND object_id = ? ORDER BY id").all(created.id) as Array<Record<string, unknown>>;
  assert.ok(audits.some((row) => row.action === 'customer.create'));
  assert.ok(audits.some((row) => row.action === 'customer.update' && String(row.before_json).includes('PT Maju') && String(row.after_json).includes('PT Maju Bersama')));
  const detail = getCustomerDetail(db, actor, created.id);
  assert.equal(detail.contacts.length, 1);
  assert.equal(detail.contacts[0]?.name, 'Rina');
  db.close();
});

test('policy update enforces tri-state shape increments version and writes audit evidence', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'CV Audit', source: 'admin' });
  const updated = updateCreditPolicy(db, actor, customer.id, {
    creditEnabled: true,
    reason: 'aktivasi kredit teruji',
    defaultDueDays: 14,
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'value', value: '500000' }, action: 'block' },
      max_open_document_count: { limit: { mode: 'unlimited', value: null }, action: 'inherit' },
      max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'warn' },
    },
  });
  assert.equal(updated.version, 2);
  assert.equal(updated.dimensions.max_outstanding_amount.limit.mode, 'value');
  assert.throws(() => updateCreditPolicy(db, actor, customer.id, {
    dimensions: { max_outstanding_amount: { limit: { mode: 'value', value: null }, action: 'inherit' } },
  } as never), /value/i);
  const audit = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'customer.credit_policy.update' AND object_id = ?").get(customer.id) as Record<string, string>;
  assert.ok(audit.before_json.includes('"creditEnabled":false'));
  assert.ok(audit.after_json.includes('"creditEnabled":true'));
  db.close();
});

test('manual hold is fail-closed without a one-time approval object', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Hold Approval Required', source: 'admin' });
  assert.throws(() => setManualHold(db, actor, customer.id, { active: true, reason: 'review dokumen' }), /approval required/i);
  const policy = db.prepare('SELECT hold_active, hold_reason, version FROM customer_credit_policies WHERE customer_id = ?').get(customer.id) as Record<string, unknown>;
  assert.equal(policy.hold_active, 0);
  assert.equal(policy.hold_reason, null);
  assert.equal(policy.version, 1);
  const events = db.prepare('SELECT COUNT(*) AS count FROM customer_manual_hold_events WHERE customer_id = ?').get(customer.id) as { count: number };
  assert.equal(events.count, 0);
  db.close();
});

test('manual hold enforces location-scoped hard-deny policy even with a valid approval', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Location Denied Hold', source: 'admin' });
  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, location_id, metric, operator, deny, active, created_by)
    VALUES ('pol-hold-location-deny', 'customer.credit_hold.write', 'global', 1, 'amount_minor', 'gt', 1, 1, 'owner-user')
  `).run();
  const input = { active: true, reason: 'review dokumen', validUntil: '2026-02-01' };
  const approval = approveHold(db, actor, holdPayload(customer.id, 1, input));
  assert.throws(() => setManualHold(db, actor, customer.id, { ...input, approval }), /policy denied/i);
  assert.equal((db.prepare('SELECT hold_active, version FROM customer_credit_policies WHERE customer_id = ?').get(customer.id) as { hold_active: number; version: number }).hold_active, 0);
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(approval.approvalId) as { status: string }).status, 'approved');
  db.close();
});

test('manual hold consumes payload-bound one-time approval for set and clear and records append only events', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Hold Customer', source: 'admin' });
  assert.throws(() => setManualHold(db, actor, customer.id, { active: true, reason: '   ' }), /reason/i);

  const setInput = { active: true, reason: 'review dokumen', validUntil: '2026-02-01' };
  const setPayload = holdPayload(customer.id, 1, setInput);
  const setApproval = approveHold(db, actor, setPayload);
  assert.throws(() => setManualHold(db, actor, customer.id, { ...setInput, reason: 'alasan yang berbeda', approval: setApproval }), /approval/i);
  assert.equal((db.prepare('SELECT hold_active FROM customer_credit_policies WHERE customer_id = ?').get(customer.id) as { hold_active: number }).hold_active, 0);

  const held = setManualHold(db, actor, customer.id, { ...setInput, approval: setApproval });
  assert.equal(held.holdActive, true);
  assert.equal(held.holdMode, 'block');
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(setApproval.approvalId) as { status: string }).status, 'consumed');
  assert.throws(() => setManualHold(db, actor, customer.id, { ...setInput, approval: setApproval }), /approval/i);

  const clearInput = { active: false, reason: 'selesai review', validUntil: null };
  const clearPayload = holdPayload(customer.id, 2, clearInput);
  const clearApproval = approveHold(db, actor, clearPayload);
  const cleared = setManualHold(db, actor, customer.id, { ...clearInput, approval: clearApproval });
  assert.equal(cleared.holdActive, false);
  const events = db.prepare('SELECT event_type, active_before, active_after, reason_after FROM customer_manual_hold_events WHERE customer_id = ? ORDER BY occurred_at, rowid').all(customer.id) as Array<Record<string, unknown>>;
  assert.equal(events.length, 2);
  assert.deepEqual(events.map((row) => [row.event_type, row.active_before, row.active_after]), [['set', 0, 1], ['cleared', 1, 0]]);
  db.close();
});

test('manual hold rejects merged terminal customer without mutating hold or appending events', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Merged Hold Customer', source: 'admin' });
  db.prepare("UPDATE customers SET status = 'merged', merged_into = ?, merged_at = ?, merged_by = ?, merge_reason = ? WHERE id = ?").run(customer.id, new Date().toISOString(), actor.userId, 'uji terminal merge', customer.id);
  assert.throws(() => setManualHold(db, actor, customer.id, { active: true, reason: 'mencoba mengubah customer merged' }), /merged|terminal/i);
  const policy = db.prepare('SELECT hold_active, hold_reason, version FROM customer_credit_policies WHERE customer_id = ?').get(customer.id) as Record<string, unknown>;
  assert.equal(policy.hold_active, 0);
  assert.equal(policy.hold_reason, null);
  assert.equal(policy.version, 1);
  const events = db.prepare('SELECT COUNT(*) AS count FROM customer_manual_hold_events WHERE customer_id = ?').get(customer.id) as { count: number };
  assert.equal(events.count, 0);
  db.close();
});

test('evaluation loads resolved policy persists immutable evidence and supports explicit exposure adapter', () => {
  const { db, actor } = fixture('cashier');
  const customer = createCustomer(db, actor, { inline: true, displayName: 'Eval Customer' });
  updateCreditPolicy(db, seedIdentityActor(db, { userId: 'admin-2', roleKey: 'admin', locationId: 1 }), customer.id, { creditEnabled: true, reason: 'aktivasi kredit teruji' });
  const result = evaluateCustomerCredit(db, actor, customer.id, {
    proposedFinancedAmountMinor: '10000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'e'.repeat(64),
  }, () => [{ documentId: 'doc-1', dueDate: '2026-01-10', outstandingAmountMinor: '5000' }]);
  assert.equal(result.decision, 'allowed');
  assert.equal(result.projectedOutstandingAmountMinor, '15000');
  assert.equal(result.currentMaxOverdueDays, 10);
  const row = db.prepare('SELECT decision, input_hash, policy_hash, output_json FROM customer_credit_evaluations WHERE customer_id = ?').get(customer.id) as Record<string, string>;
  assert.equal(row.decision, 'allowed');
  assert.match(result.evaluationId, /^[0-9a-f-]{36}$/);
  assert.equal((db.prepare('SELECT id FROM customer_credit_evaluations WHERE id = ?').get(result.evaluationId) as { id: string }).id, result.evaluationId);
  assert.match(row.input_hash, /^[0-9a-f]{64}$/);
  assert.match(row.policy_hash, /^[0-9a-f]{64}$/);
  assert.ok(row.output_json.includes('projectedOpenDocumentCount'));
  db.close();
});

test('denied cashier admin-only mutations fail closed without partial writes', () => {
  const { db, actor } = fixture('cashier');
  const customer = createCustomer(db, actor, { inline: true, displayName: 'Denied Target' });
  const before = db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number };
  assert.throws(() => updateCreditPolicy(db, actor, customer.id, { creditEnabled: true, reason: 'aktivasi kredit teruji' }), /permission|denied/i);
  assert.throws(() => setManualHold(db, actor, customer.id, { active: true, reason: 'x' }), /permission|denied/i);
  const after = db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number };
  assert.equal(after.count, before.count);
  assert.equal(getCustomerDetail(db, actor, customer.id).creditPolicy.creditEnabled, false);
  db.close();
});

test('global credit policy requires a separate global blast-radius permission', async () => {
  const { updateGlobalCreditPolicy } = await import('../src/customer-credit/service.ts');
  const { db, actor } = fixture('admin');
  const patch = {
    defaultDueDays: 10,
    dimensions: {
      max_outstanding_amount: { value: null, action: 'block' },
      max_open_document_count: { value: null, action: 'block' },
      max_overdue_days: { value: null, action: 'block' },
    },
  };
  assert.throws(() => updateGlobalCreditPolicy(db, actor, patch), /permission|denied/i);
  const owner = seedIdentityActor(db, { userId: 'owner-global-policy', roleKey: 'owner', locationId: 1 });
  const updated = updateGlobalCreditPolicy(db, owner, patch);
  assert.equal(updated.defaultDueDays, 10);
  db.close();
});

test('global and tier credit policy configuration persist tri-state enforcement matrix with audit', async () => {
  const { updateGlobalCreditPolicy, updateTierCreditPolicy, saveCustomerTier } = await import('../src/customer-credit/service.ts');
  const { db, actor } = fixture('owner');
  const global = updateGlobalCreditPolicy(db, actor, {
    defaultDueDays: 10,
    dimensions: {
      max_outstanding_amount: { value: '1000000', action: 'warn' },
      max_open_document_count: { value: 3, action: 'block' },
      max_overdue_days: { value: 7, action: 'warn' },
    },
  });
  assert.equal(global.dimensions.max_outstanding_amount.value, '1000000');
  const tier = saveCustomerTier(db, actor, { code: 'institusi', name: 'Institusi', description: 'customer organisasi' });
  assert.equal(tier.code, 'institusi');
  const tierPolicy = updateTierCreditPolicy(db, actor, tier.id as string, {
    defaultDueDays: 30,
    defaultCreditEnabled: 'enabled',
    reason: 'uji perubahan default tier',
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'value', value: '5000000' }, action: 'block' },
      max_open_document_count: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
      max_overdue_days: { limit: { mode: 'unlimited', value: null }, action: 'allow' },
    },
  });
  assert.equal(tierPolicy.defaultDueDays, 30);
  assert.equal(tierPolicy.defaultCreditEnabled, 'enabled');
  const audits = db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action IN ('customer.credit_global_policy.update','customer.tier.write','customer.credit_tier_policy.update')").get() as { count: number };
  assert.equal(audits.count, 3);
  db.close();
});


test('credit enablement change requires reason and audit stores the exact reason', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Reason Required', source: 'admin' });
  assert.throws(() => updateCreditPolicy(db, actor, customer.id, { creditEnabled: true }), /reason/i);
  updateCreditPolicy(db, actor, customer.id, { creditEnabled: true, reason: 'dokumen usaha lengkap' });
  const audit = db.prepare("SELECT reason FROM audit_events WHERE action = 'customer.credit_policy.update' AND object_id = ? ORDER BY id DESC LIMIT 1").get(customer.id) as { reason: string };
  assert.equal(audit.reason, 'dokumen usaha lengkap');
  db.close();
});

test('tier list read model includes current tri-state credit policy for policy editors', async () => {
  const { listCustomerTiers, updateTierCreditPolicy } = await import('../src/customer-credit/service.ts');
  const { db, actor } = fixture('admin');
  const before = listCustomerTiers(db, actor);
  const tier = before.find((row) => row.code === 'umum') as any;
  assert.equal(tier.creditPolicy.defaultCreditEnabled, 'inherit');
  assert.equal(tier.creditPolicy.dimensions.max_outstanding_amount.limit.mode, 'inherit');
  updateTierCreditPolicy(db, actor, tier.id as string, {
    defaultDueDays: 30,
    dimensions: {
      max_outstanding_amount: { limit: { mode: 'unlimited', value: null }, action: 'allow' },
      max_open_document_count: { limit: { mode: 'value', value: 2 }, action: 'warn' },
      max_overdue_days: { limit: { mode: 'inherit', value: null }, action: 'inherit' },
    },
  });
  const after = listCustomerTiers(db, actor).find((row) => row.code === 'umum') as any;
  assert.equal(after.creditPolicy.defaultDueDays, 30);
  assert.equal(after.creditPolicy.dimensions.max_open_document_count.limit.value, 2);
  db.close();
});

test('effective credit policy read model exposes resolved due days limits actions and lineage', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Effective Policy', source: 'admin' });
  const resolved = getEffectiveCreditPolicy(db, actor, customer.id);
  assert.equal(resolved.defaultDueDays.value, 10);
  assert.equal(resolved.defaultDueDays.source, 'global');
  assert.equal(resolved.dimensions.max_outstanding_amount.limit.kind, 'unlimited');
  assert.equal(resolved.dimensions.max_outstanding_amount.action.value, 'block');
  assert.equal(resolved.lineage.dimensions.max_outstanding_amount.limit.source, 'global');
  db.close();
});

test('evaluation exposure adapter runs inside transaction and supplies current documents deterministically', () => {
  const { db, actor } = fixture('cashier');
  const customer = createCustomer(db, actor, { inline: true, displayName: 'Adapter Customer' });
  updateCreditPolicy(db, seedIdentityActor(db, { userId: 'admin-adapter', roleKey: 'admin', locationId: 1 }), customer.id, { creditEnabled: true, reason: 'uji adapter' });
  let calls = 0;
  const result = evaluateCustomerCredit(db, actor, customer.id, {
    proposedFinancedAmountMinor: '1000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'a'.repeat(64),
  }, () => {
    calls += 1;
    return [{ documentId: 'adapter-doc', dueDate: '2026-01-10', outstandingAmountMinor: '4000' }];
  });
  assert.equal(calls, 1);
  assert.equal(result.projectedOutstandingAmountMinor, '5000');
  assert.equal(result.currentMaxOverdueDays, 10);
  db.close();
});


test('global credit money limit round trips exact integer text beyond safe integer range', async () => {
  const { updateGlobalCreditPolicy, getGlobalCreditPolicy } = await import('../src/customer-credit/service.ts');
  const { db, actor } = fixture('owner');
  const huge = '900719925474099312345';
  updateGlobalCreditPolicy(db, actor, {
    dimensions: {
      max_outstanding_amount: { value: huge, action: 'warn' },
      max_open_document_count: { value: null, action: 'block' },
      max_overdue_days: { value: null, action: 'block' },
    },
  });
  assert.equal(getGlobalCreditPolicy(db, actor).dimensions.max_outstanding_amount.value, huge);
  db.close();
});
