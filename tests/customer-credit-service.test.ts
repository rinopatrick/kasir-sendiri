import test from 'node:test';
import assert from 'node:assert/strict';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import {
  createCustomer,
  evaluateCustomerCredit,
  getCustomerDetail,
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

test('manual hold requires reason records append only event and clear keeps audit trail', () => {
  const { db, actor } = fixture('admin');
  const customer = createCustomer(db, actor, { displayName: 'Hold Customer', source: 'admin' });
  assert.throws(() => setManualHold(db, actor, customer.id, { active: true, reason: '   ' }), /reason/i);
  const held = setManualHold(db, actor, customer.id, { active: true, reason: 'review dokumen', validUntil: '2026-02-01' });
  assert.equal(held.holdActive, true);
  assert.equal(held.holdMode, 'block');
  const cleared = setManualHold(db, actor, customer.id, { active: false, reason: 'selesai review' });
  assert.equal(cleared.holdActive, false);
  const events = db.prepare('SELECT event_type, active_before, active_after, reason_after FROM customer_manual_hold_events WHERE customer_id = ? ORDER BY occurred_at, id').all(customer.id) as Array<Record<string, unknown>>;
  assert.equal(events.length, 2);
  assert.deepEqual(events.map((row) => [row.event_type, row.active_before, row.active_after]), [['set', 0, 1], ['cleared', 1, 0]]);
  db.close();
});

test('evaluation loads resolved policy persists immutable evidence and supports explicit exposure adapter', () => {
  const { db, actor } = fixture('cashier');
  const customer = createCustomer(db, actor, { inline: true, displayName: 'Eval Customer' });
  updateCreditPolicy(db, seedIdentityActor(db, { userId: 'admin-2', roleKey: 'admin', locationId: 1 }), customer.id, { creditEnabled: true });
  const result = evaluateCustomerCredit(db, actor, customer.id, {
    proposedFinancedAmountMinor: '10000',
    transactionDate: '2026-01-20',
    dueDate: '2026-01-30',
    sourceDocumentHash: 'e'.repeat(64),
    openDocuments: [{ documentId: 'doc-1', dueDate: '2026-01-10', outstandingAmountMinor: '5000' }],
  });
  assert.equal(result.decision, 'allowed');
  assert.equal(result.projectedOutstandingAmountMinor, '15000');
  assert.equal(result.currentMaxOverdueDays, 10);
  const row = db.prepare('SELECT decision, input_hash, policy_hash, output_json FROM customer_credit_evaluations WHERE customer_id = ?').get(customer.id) as Record<string, string>;
  assert.equal(row.decision, 'allowed');
  assert.match(row.input_hash, /^[0-9a-f]{64}$/);
  assert.match(row.policy_hash, /^[0-9a-f]{64}$/);
  assert.ok(row.output_json.includes('projectedOpenDocumentCount'));
  db.close();
});

test('denied cashier admin-only mutations fail closed without partial writes', () => {
  const { db, actor } = fixture('cashier');
  const customer = createCustomer(db, actor, { inline: true, displayName: 'Denied Target' });
  const before = db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number };
  assert.throws(() => updateCreditPolicy(db, actor, customer.id, { creditEnabled: true }), /permission|denied/i);
  assert.throws(() => setManualHold(db, actor, customer.id, { active: true, reason: 'x' }), /permission|denied/i);
  const after = db.prepare('SELECT COUNT(*) AS count FROM audit_events').get() as { count: number };
  assert.equal(after.count, before.count);
  assert.equal(getCustomerDetail(db, actor, customer.id).creditPolicy.creditEnabled, false);
  db.close();
});

test('global and tier credit policy configuration persist tri-state enforcement matrix with audit', async () => {
  const { updateGlobalCreditPolicy, updateTierCreditPolicy, saveCustomerTier } = await import('../src/customer-credit/service.ts');
  const { db, actor } = fixture('admin');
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
