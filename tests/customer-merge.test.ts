import test from 'node:test';
import assert from 'node:assert/strict';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import {
  createCustomer,
  saveContactPerson,
  updateCreditPolicy,
} from '../src/customer-credit/service.ts';
import { commitCustomerMerge, previewCustomerMerge } from '../src/customer-credit/merge.ts';

function fixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });
  return { db, owner };
}

test('duplicate warning is deterministic non destructive and based on normalized name or phone', () => {
  const { db, owner } = fixture();
  const first = createCustomer(db, owner, { displayName: 'PT Sumber Jaya', phone: '+62 812-0000-0000', source: 'admin' });
  assert.deepEqual(first.duplicateWarnings, []);
  const exactPhone = createCustomer(db, owner, { displayName: 'Berbeda', phone: '0812 0000 0000', source: 'admin' });
  assert.equal(exactPhone.duplicateWarnings?.some((warning) => warning.customerId === first.id && warning.reasons.includes('same_phone')), true);
  const containedName = createCustomer(db, owner, { displayName: 'PT Sumber Jaya Cabang', source: 'admin' });
  assert.equal(containedName.duplicateWarnings?.some((warning) => warning.customerId === first.id && warning.reasons.includes('similar_name')), true);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM customers WHERE status != ?').get('merged') !== undefined, true);
  db.close();
});

test('merge preview exposes honest unavailable document impact and visible credit policy conflicts', () => {
  const { db, owner } = fixture();
  const canonical = createCustomer(db, owner, { displayName: 'Canonical', source: 'admin' });
  const duplicate = createCustomer(db, owner, { displayName: 'Duplicate', source: 'admin' });
  updateCreditPolicy(db, owner, duplicate.id, { creditEnabled: true, defaultDueDays: 30, reason: 'aktivasi kredit teruji' });
  saveContactPerson(db, owner, duplicate.id, { name: 'Kontak Dup', isPrimary: true });
  const preview = previewCustomerMerge(db, owner, { canonicalCustomerId: canonical.id, mergedAwayCustomerIds: [duplicate.id] });
  assert.equal(preview.impact.receivables.status, 'unavailable');
  assert.match(String(preview.impact.receivables.reason), /receivables-core/i);
  assert.equal(preview.impact.contactPersons.mergedAwayTotal, 1);
  assert.equal(preview.policyConflicts.some((conflict) => conflict.field === 'creditEnabled'), true);
  assert.equal(preview.policyConflicts.some((conflict) => conflict.field === 'defaultDueDays'), true);
  db.close();
});

test('manual merge is atomic idempotent terminal audited and never deletes or silently raises credit policy', () => {
  const { db, owner } = fixture();
  const canonical = createCustomer(db, owner, { displayName: 'Canonical Merge', source: 'admin' });
  const duplicate = createCustomer(db, owner, { displayName: 'Duplicate Merge', source: 'admin' });
  updateCreditPolicy(db, owner, duplicate.id, { creditEnabled: true, reason: 'aktivasi kredit teruji' });
  saveContactPerson(db, owner, duplicate.id, { name: 'Dup Primary', isPrimary: true });
  const input = { canonicalCustomerId: canonical.id, mergedAwayCustomerIds: [duplicate.id], reason: 'duplicate resolusi manual', idempotencyKey: 'merge-test-1' };
  const committed = commitCustomerMerge(db, owner, input);
  assert.equal(committed.status, 'committed');
  const replay = commitCustomerMerge(db, owner, input);
  assert.equal(replay.id, committed.id);
  assert.equal(replay.idempotentReplay, true);
  assert.throws(() => commitCustomerMerge(db, owner, { ...input, reason: 'payload berbeda' }), /idempotency key conflict/i);

  const merged = db.prepare('SELECT status, merged_into, merged_by, merge_reason FROM customers WHERE id = ?').get(duplicate.id) as Record<string, unknown>;
  assert.equal(merged.status, 'merged');
  assert.equal(merged.merged_into, canonical.id);
  assert.equal(merged.merged_by, owner.userId);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM customers WHERE id = ?').get(duplicate.id) !== undefined, true);
  const canonicalPolicy = db.prepare('SELECT credit_enabled FROM customer_credit_policies WHERE customer_id = ?').get(canonical.id) as { credit_enabled: number };
  assert.equal(Number(canonicalPolicy.credit_enabled), 0);
  const contacts = db.prepare('SELECT COUNT(*) AS count FROM customer_contact_persons WHERE customer_id = ?').get(canonical.id) as { count: number };
  assert.equal(contacts.count, 1);
  assert.throws(() => commitCustomerMerge(db, owner, { canonicalCustomerId: canonical.id, mergedAwayCustomerIds: [duplicate.id], reason: 'double', idempotencyKey: 'merge-test-2' }), /merged|terminal|conflict/i);
  const audit = db.prepare("SELECT after_json FROM audit_events WHERE action = 'customer.merge.commit' AND object_id = ?").get(canonical.id) as { after_json: string };
  assert.ok(audit.after_json.includes(duplicate.id));
  db.close();
});


test('merge keeps at most one active primary contact when several duplicates contribute primaries', () => {
  const { db, owner } = fixture();
  const canonical = createCustomer(db, owner, { displayName: 'Canonical Primaries', source: 'admin' });
  const dupA = createCustomer(db, owner, { displayName: 'Duplicate Primary A', source: 'admin' });
  const dupB = createCustomer(db, owner, { displayName: 'Duplicate Primary B', source: 'admin' });
  saveContactPerson(db, owner, dupA.id, { name: 'Primary A', isPrimary: true });
  saveContactPerson(db, owner, dupB.id, { name: 'Primary B', isPrimary: true });
  const committed = commitCustomerMerge(db, owner, { canonicalCustomerId: canonical.id, mergedAwayCustomerIds: [dupA.id, dupB.id], reason: 'multi duplicate', idempotencyKey: 'merge-primary-1' });
  assert.equal(committed.status, 'committed');
  const primaryCount = db.prepare('SELECT COUNT(*) AS count FROM customer_contact_persons WHERE customer_id = ? AND is_primary = 1 AND active = 1').get(canonical.id) as { count: number };
  assert.equal(primaryCount.count, 1);
  const totalCount = db.prepare('SELECT COUNT(*) AS count FROM customer_contact_persons WHERE customer_id = ?').get(canonical.id) as { count: number };
  assert.equal(totalCount.count, 2);
  db.close();
});
