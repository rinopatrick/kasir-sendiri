import test from 'node:test';
import assert from 'node:assert/strict';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { setManualHoldWithApproval } from './helpers/manual-hold-approval.ts';
import { createCustomer, saveContactPerson, updateCreditPolicy } from '../src/customer-credit/service.ts';
import { getCustomerAdminSummary } from '../src/customer-credit/read-models.ts';

function fixture() {
  const db = openIdentityTestDb();
  const admin = seedIdentityActor(db, { userId: 'admin-1', roleKey: 'admin', locationId: 1 });
  const cashier = seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 });
  return { db, admin, cashier };
}

test('admin summary redacts sensitive fields by capability and defaults exposure to unavailable', () => {
  const { db, admin, cashier } = fixture();
  const customer = createCustomer(db, admin, {
    displayName: 'UD Sumber Rezeki',
    typeKey: 'organization',
    notes: 'catatan internal customer',
    source: 'admin',
  });
  saveContactPerson(db, admin, customer.id, {
    name: 'Bu Ratna', roleTitle: 'Pembelian', phone: '0812', isPrimary: true,
    notes: 'catatan internal kontak',
  });
  updateCreditPolicy(db, admin, customer.id, { creditNotes: 'catatan internal kredit' });
  setManualHoldWithApproval(db, admin, customer.id, { active: true, reason: 'alasan hold internal', validUntil: '2026-02-01' });

  const cashierSummary = getCustomerAdminSummary(db, cashier, customer.id);
  assert.equal(cashierSummary.notes, null);
  assert.equal(cashierSummary.contacts[0]?.notes, null);
  assert.equal(cashierSummary.creditPolicy.creditNotes, null);
  assert.equal(cashierSummary.creditPolicy.holdReason, null);
  assert.equal(cashierSummary.creditPolicy.holdActive, true);
  assert.equal(cashierSummary.redaction.customerNotes, true);
  assert.equal(cashierSummary.redaction.contactNotes, true);
  assert.equal(cashierSummary.redaction.creditNotes, true);
  assert.equal(cashierSummary.redaction.holdReason, true);
  assert.equal(cashierSummary.redaction.manualHoldEventReasons, true);
  assert.equal(cashierSummary.manualHoldEvents.length, 1);
  assert.equal(cashierSummary.manualHoldEvents[0]?.reasonAfter, null);
  assert.equal(typeof cashierSummary.manualHoldEvents[0]?.occurredAt, 'string');
  assert.deepEqual(cashierSummary.exposure, {
    status: 'unavailable',
    outstandingAmountMinor: null,
    openDocumentCount: null,
    maxOverdueDays: null,
    asOfBusinessDate: null,
    source: 'unavailable',
    reason: 'receivables exposure provider unavailable',
  });

  const adminSummary = getCustomerAdminSummary(db, admin, customer.id);
  assert.equal(adminSummary.notes, 'catatan internal customer');
  assert.equal(adminSummary.contacts[0]?.notes, 'catatan internal kontak');
  assert.equal(adminSummary.creditPolicy.creditNotes, 'catatan internal kredit');
  assert.equal(adminSummary.creditPolicy.holdReason, 'alasan hold internal');
  assert.equal(adminSummary.redaction.customerNotes, false);
  assert.equal(adminSummary.redaction.contactNotes, false);
  assert.equal(adminSummary.redaction.creditNotes, false);
  assert.equal(adminSummary.redaction.holdReason, false);
  assert.equal(adminSummary.redaction.manualHoldEventReasons, false);
  assert.equal(adminSummary.manualHoldEvents[0]?.reasonAfter, 'alasan hold internal');
  assert.equal(adminSummary.effectivePolicy.customerId, customer.id);
  assert.ok(Array.isArray(adminSummary.duplicateWarnings));
  db.close();
});

test('listCustomers applies deterministic server-side tier status hold credit and verification filters', async () => {
  const { listCustomers, saveCustomerTier } = await import('../src/customer-credit/service.ts');
  const { db, admin } = fixture();
  saveCustomerTier(db, admin, { code: 'kontraktor', name: 'Kontraktor' });
  const alpha = createCustomer(db, admin, { displayName: 'Alpha Filter Customer', tierCode: 'umum', phone: '081111', source: 'admin' });
  const beta = createCustomer(db, admin, { displayName: 'Beta Filter Customer', tierCode: 'kontraktor', phone: '082222', source: 'admin' });
  const gamma = createCustomer(db, admin, { displayName: 'Gamma Filter Customer', tierCode: 'umum', phone: '083333', source: 'admin' });
  const { updateCustomer } = await import('../src/customer-credit/service.ts');
  updateCreditPolicy(db, admin, alpha.id, { creditEnabled: true, reason: 'uji filter kredit' });
  updateCreditPolicy(db, admin, gamma.id, { creditEnabled: true, reason: 'uji filter kredit' });
  updateCustomer(db, admin, alpha.id, { verificationStatus: 'verified' });
  updateCustomer(db, admin, beta.id, { status: 'inactive' });
  updateCustomer(db, admin, gamma.id, { status: 'archived' });
  setManualHoldWithApproval(db, admin, beta.id, { active: true, reason: 'uji filter hold' });

  const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id);
  assert.deepEqual(ids(listCustomers(db, admin, { tier: 'kontraktor' })), [beta.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { status: 'inactive' })), [beta.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { hold: 'active' })), [beta.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { hold: 'inactive' })), [alpha.id, gamma.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { credit: 'enabled' })), [alpha.id, gamma.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { credit: 'disabled' })), [beta.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { verification: 'verified' })), [alpha.id]);
  assert.deepEqual(ids(listCustomers(db, admin, { verification: 'unverified' })), [beta.id, gamma.id]);
  assert.deepEqual(ids(listCustomers(db, admin, {
    q: 'alpha', tier: 'umum', status: 'active', hold: 'inactive', credit: 'enabled', verification: 'verified',
  })), [alpha.id]);
  for (const query of [
    { status: 'deleted' }, { hold: 'yes' }, { credit: 'yes' }, { verification: 'unknown' },
  ]) {
    assert.throws(() => listCustomers(db, admin, query), /filter/i);
  }
  db.close();
});

test('customer type writes enforce immutable keys seed protection audit and active selection semantics', async () => {
  const { saveCustomerType, updateCustomerType } = await import('../src/customer-credit/service.ts');
  const { db, admin, cashier } = fixture();
  const type = saveCustomerType(db, admin, {
    key: 'koperasi', name: 'Koperasi', description: 'Koperasi karyawan', sortOrder: 3,
  });
  assert.equal(type.key, 'koperasi');
  assert.equal(type.system, false);
  assert.equal(type.active, true);
  const customer = createCustomer(db, admin, { displayName: 'Koperasi Maju', typeKey: 'koperasi', source: 'admin' });
  assert.equal(customer.typeKey, 'koperasi');

  assert.throws(() => saveCustomerType(db, admin, { key: 'individual', name: 'Duplikat' }), /already exists|duplicate/i);
  assert.throws(() => saveCustomerType(db, cashier, { key: 'lain', name: 'Lain' }), /denied/i);
  assert.throws(() => updateCustomerType(db, admin, type.id as string, { name: 'Tanpa Reason' }), /reason/i);
  assert.throws(() => updateCustomerType(db, admin, type.id as string, { key: 'berubah', reason: 'coba ubah key' }), /immutable|key/i);

  const updated = updateCustomerType(db, admin, type.id as string, {
    name: 'Koperasi Karyawan', description: 'Bentuk counterparty koperasi', active: false, sortOrder: 4,
    reason: 'tidak dipakai untuk customer baru',
  });
  assert.equal(updated.name, 'Koperasi Karyawan');
  assert.equal(updated.active, false);
  assert.equal(updated.sortOrder, 4);
  assert.throws(() => createCustomer(db, admin, { displayName: 'Koperasi Baru', typeKey: 'koperasi', source: 'admin' }), /type invalid/i);
  assert.equal((db.prepare('SELECT customer_type_id FROM customers WHERE id = ?').get(customer.id) as { customer_type_id: string }).customer_type_id, type.id);

  const audit = db.prepare("SELECT reason, before_json, after_json, object_type FROM audit_events WHERE action = 'customer.type.write' AND object_id = ? ORDER BY id DESC LIMIT 1").get(type.id) as Record<string, string>;
  assert.equal(audit.reason, 'tidak dipakai untuk customer baru');
  assert.equal(audit.object_type, 'customer_type');
  assert.ok(audit.before_json.includes('Koperasi'));
  assert.ok(audit.after_json.includes('Koperasi Karyawan'));

  const individual = db.prepare("SELECT id FROM customer_types WHERE key = 'individual'").get() as { id: string };
  assert.throws(() => updateCustomerType(db, admin, individual.id, { active: false, reason: 'coba nonaktifkan seed' }), /system seed|cannot deactivate/i);
  const renamedSeed = updateCustomerType(db, admin, individual.id, { name: 'Individu Kustom', reason: 'bahasa operasional toko' });
  assert.equal(renamedSeed.key, 'individual');
  assert.equal(renamedSeed.active, true);
  db.close();
});

test('system default tier cannot be deactivated while custom tier deactivation preserves existing customers', async () => {
  const { saveCustomerTier } = await import('../src/customer-credit/service.ts');
  const { db, admin } = fixture();
  assert.throws(() => saveCustomerTier(db, admin, { code: 'umum', name: 'Umum', active: false }), /system|default/i);
  const tier = saveCustomerTier(db, admin, { code: 'toko-aktif', name: 'Toko Aktif' });
  const customer = createCustomer(db, admin, { displayName: 'Tier Preserve', tierCode: 'toko-aktif', source: 'admin' });
  const inactive = saveCustomerTier(db, admin, { code: 'toko-aktif', name: 'Toko Aktif Lama', active: false });
  assert.equal(Number(inactive.active), 0);
  assert.equal((db.prepare('SELECT customer_tier_id FROM customers WHERE id = ?').get(customer.id) as { customer_tier_id: string }).customer_tier_id, tier.id);
  db.close();
});

test('inline create honors customer.write route alternative without widening privileged fields', () => {
  const { db, admin } = fixture();
  const created = createCustomer(db, admin, { inline: true, displayName: 'Inline By Admin Write' });
  assert.equal(created.source, 'cashier_inline');
  assert.equal(created.creditPolicy.creditEnabled, false);
  assert.throws(() => createCustomer(db, admin, { inline: true, displayName: 'Bad Admin Inline', tierCode: 'umum' } as never), /privileged|inline/i);
  const stranger = seedIdentityActor(db, { userId: 'stranger-1', roleKey: null, locationId: 1 });
  assert.throws(() => createCustomer(db, stranger, { inline: true, displayName: 'Denied Inline' }), /denied/i);
  db.close();
});

test('admin summary redaction matrix follows independent write capabilities while hold facts stay visible', async () => {
  const { getCustomerAdminSummary } = await import('../src/customer-credit/read-models.ts');
  const { db, admin } = fixture();
  const customer = createCustomer(db, admin, { displayName: 'Redaction Matrix', notes: 'catatan internal customer', source: 'admin' });
  saveContactPerson(db, admin, customer.id, { name: 'Kontak Internal', phone: '08123', notes: 'catatan internal kontak', isPrimary: true });
  updateCreditPolicy(db, admin, customer.id, { creditEnabled: true, creditNotes: 'catatan kredit internal', reason: 'uji redaksi' });
  setManualHoldWithApproval(db, admin, customer.id, { active: true, reason: 'alasan hold sensitif' });

  const readOnly = seedIdentityActor(db, { userId: 'reader-1', roleKey: null, locationId: 1 });
  const grant = (userId: string, key: string) => db.prepare("INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by, created_at) VALUES (?, ?, 'allow', 'test', ?, ?)").run(userId, key, admin.userId, new Date().toISOString());
  grant(readOnly.userId, 'customer.read');
  let summary = getCustomerAdminSummary(db, readOnly, customer.id);
  assert.equal(summary.notes, null);
  assert.equal(summary.contacts[0].notes, null);
  assert.equal(summary.creditPolicy.creditNotes, null);
  assert.equal(summary.creditPolicy.holdReason, null);
  assert.equal(summary.manualHoldEvents[0].reasonAfter, null);
  assert.equal(summary.creditPolicy.holdActive, true);
  assert.equal(typeof summary.manualHoldEvents[0].occurredAt, 'string');
  assert.equal(summary.redaction.customerNotes, true);
  assert.equal(summary.redaction.creditNotes, true);
  assert.equal(summary.redaction.holdReason, true);

  grant(readOnly.userId, 'customer.write');
  summary = getCustomerAdminSummary(db, readOnly, customer.id);
  assert.equal(summary.notes, 'catatan internal customer');
  assert.equal(summary.contacts[0].notes, 'catatan internal kontak');
  assert.equal(summary.creditPolicy.creditNotes, null);
  assert.equal(summary.creditPolicy.holdReason, null);

  grant(readOnly.userId, 'customer.credit_policy.write');
  summary = getCustomerAdminSummary(db, readOnly, customer.id);
  assert.equal(summary.creditPolicy.creditNotes, 'catatan kredit internal');
  assert.equal(summary.creditPolicy.holdReason, null);

  grant(readOnly.userId, 'customer.credit_hold.write');
  summary = getCustomerAdminSummary(db, readOnly, customer.id);
  assert.equal(summary.creditPolicy.holdReason, 'alasan hold sensitif');
  assert.equal(summary.manualHoldEvents[0].reasonAfter, 'alasan hold sensitif');
  db.close();
});

test('admin summary passes through exact provider exposure without numeric conversion', async () => {
  const { getCustomerAdminSummary } = await import('../src/customer-credit/read-models.ts');
  const { db, admin } = fixture();
  const customer = createCustomer(db, admin, { displayName: 'Exact Exposure', source: 'admin' });
  const exact = {
    status: 'exact', outstandingAmountMinor: '1250', openDocumentCount: 2, maxOverdueDays: 7,
    asOfBusinessDate: '2026-03-01', source: 'receivables-open-items', reason: null,
  } as const;
  const summary = getCustomerAdminSummary(db, admin, customer.id, {
    readModel: () => exact,
    openDocuments: () => null,
  });
  assert.deepEqual(summary.exposure, exact);
  assert.equal(summary.exposure.outstandingAmountMinor, '1250');
  db.close();
});

test('customer master update can clear tier assignment without moving historical type or credit policy rows', async () => {
  const { saveCustomerTier, updateCustomer } = await import('../src/customer-credit/service.ts');
  const { db, admin } = fixture();
  saveCustomerTier(db, admin, { code: 'clearable', name: 'Clearable' });
  const customer = createCustomer(db, admin, { displayName: 'Tier Clearing', tierCode: 'clearable', source: 'admin' });
  assert.equal(customer.tierCode, 'clearable');
  const updated = updateCustomer(db, admin, customer.id, { tierCode: null });
  assert.equal(updated.tierCode, null);
  assert.equal((db.prepare('SELECT customer_tier_id AS tierId FROM customers WHERE id = ?').get(customer.id) as { tierId: string | null }).tierId, null);
  db.close();
});

test('admin summary includes bounded duplicate warnings for similar active customers', () => {
  const { db, admin } = fixture();
  const existing = createCustomer(db, admin, { displayName: 'UD Sumber Rezeki', phone: '0812000111', source: 'admin' });
  const duplicate = createCustomer(db, admin, { displayName: 'UD Sumber Rezeki Cabang', phone: '+62812000111', source: 'admin' });
  const summary = getCustomerAdminSummary(db, admin, duplicate.id);
  const warning = summary.duplicateWarnings.find((row) => row.customerId === existing.id);
  assert.ok(warning, 'expected duplicate warning for existing customer');
  assert.deepEqual(warning.reasons, ['similar_name', 'same_phone']);
  assert.equal(warning.code, existing.code);
  db.close();
});

test('contact edit can clear optional phone email role and notes explicitly', async () => {
  const { db, admin } = fixture();
  const customer = createCustomer(db, admin, { displayName: 'PT Kontak Clear', source: 'admin' });
  const { saveContactPerson } = await import('../src/customer-credit/service.ts');
  const contact = saveContactPerson(db, admin, customer.id, { name: 'Kontak Lama', roleTitle: 'Owner', phone: '0812', email: 'old@example.test', notes: 'catatan' });
  const updated = saveContactPerson(db, admin, customer.id, { id: contact.id, name: 'Kontak Lama', roleTitle: null, phone: null, email: null, notes: null, isPrimary: true, active: true });
  assert.equal(updated.roleTitle, null);
  assert.equal(updated.phone, null);
  assert.equal(updated.email, null);
  assert.equal(updated.notes, null);
  db.close();
});
