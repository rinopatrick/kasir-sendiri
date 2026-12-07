import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function columnNames(db: DatabaseSync, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== undefined;
}

function seedOwnerAndCustomer(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('user-owner', 'owner', 'Owner', 'active', 'verifier');
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'user-owner');
  `);
}

test('schema v13 creates customer credit master policy tables and seeds explicit defaults', () => {
  const db = openDb();
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 18);

  for (const table of [
    'customer_types',
    'customer_tiers',
    'customers',
    'customer_contact_persons',
    'customer_credit_global_policy',
    'customer_credit_tier_policies',
    'customer_credit_policies',
    'customer_manual_hold_events',
    'customer_credit_evaluations',
    'customer_merge_plans',
    'customer_merge_members',
  ]) {
    assert.ok(tableExists(db, table), `${table} missing`);
  }

  const types = db.prepare('SELECT key, active, system FROM customer_types ORDER BY sort_order, key').all() as Array<Record<string, unknown>>;
  assert.deepEqual(types.map((row) => ({ ...row })), [
    { key: 'individual', active: 1, system: 1 },
    { key: 'organization', active: 1, system: 1 },
  ]);
  const tier = db.prepare('SELECT code, name, active, is_default, system FROM customer_tiers').get() as Record<string, unknown>;
  assert.deepEqual({ ...tier }, { code: 'umum', name: 'Umum', active: 1, is_default: 1, system: 1 });
  const globalPolicy = db.prepare('SELECT * FROM customer_credit_global_policy WHERE id = 1').get() as Record<string, unknown>;
  assert.equal(Number(globalPolicy.default_due_days), 10);
  assert.equal(Number(globalPolicy.default_credit_enabled), 0);
  assert.equal(globalPolicy.max_outstanding_amount_minor, null);
  assert.equal(globalPolicy.max_open_document_count, null);
  assert.equal(globalPolicy.max_overdue_days, null);
  assert.equal(globalPolicy.max_outstanding_action, 'block');
  assert.equal(globalPolicy.max_open_document_action, 'block');
  assert.equal(globalPolicy.max_overdue_action, 'block');
  db.close();
});

test('schema v13 planned columns preserve first-class customer contact and audit metadata', () => {
  const db = openDb();
  const expected: Record<string, string[]> = {
    customer_types: ['id', 'key', 'name', 'description', 'active', 'sort_order', 'system', 'created_at', 'updated_at'],
    customer_tiers: ['id', 'code', 'name', 'description', 'active', 'sort_order', 'is_default', 'system', 'created_at', 'updated_at'],
    customers: [
      'id', 'code', 'display_name', 'legal_name', 'customer_type_id', 'customer_tier_id', 'status',
      'phone', 'email', 'address', 'city', 'region', 'notes', 'source', 'verification_status', 'external_reference',
      'tax_npwp', 'tax_nik', 'tax_nitku', 'tax_address', 'merged_into', 'merged_at', 'merged_by', 'merge_reason',
      'created_by_user_id', 'created_session_id', 'created_device_id', 'created_location_id', 'created_at',
      'updated_by_user_id', 'updated_session_id', 'updated_device_id', 'updated_location_id', 'updated_at',
    ],
    customer_contact_persons: [
      'id', 'customer_id', 'name', 'role_title', 'phone', 'email', 'is_primary', 'active', 'notes',
      'created_by_user_id', 'created_at', 'updated_by_user_id', 'updated_at',
    ],
    customer_credit_global_policy: [
      'id', 'default_due_days', 'default_credit_enabled',
      'max_outstanding_amount_minor', 'max_outstanding_action',
      'max_open_document_count', 'max_open_document_action',
      'max_overdue_days', 'max_overdue_action',
      'version', 'updated_by_user_id', 'updated_at',
    ],
    customer_credit_tier_policies: [
      'tier_id', 'default_due_days', 'default_credit_enabled',
      'max_outstanding_amount_mode', 'max_outstanding_amount_minor', 'max_outstanding_action',
      'max_open_document_count_mode', 'max_open_document_count', 'max_open_document_action',
      'max_overdue_days_mode', 'max_overdue_days', 'max_overdue_action',
      'version', 'updated_by_user_id', 'updated_at',
    ],
    customer_credit_policies: [
      'customer_id', 'credit_enabled', 'default_due_days',
      'max_outstanding_amount_mode', 'max_outstanding_amount_minor', 'max_outstanding_action',
      'max_open_document_count_mode', 'max_open_document_count', 'max_open_document_action',
      'max_overdue_days_mode', 'max_overdue_days', 'max_overdue_action',
      'credit_notes', 'hold_active', 'hold_mode', 'hold_reason', 'hold_valid_until',
      'hold_set_by_user_id', 'hold_set_at', 'hold_updated_by_user_id', 'hold_updated_at',
      'version', 'updated_by_user_id', 'updated_at',
    ],
    customer_manual_hold_events: [
      'id', 'customer_id', 'event_type', 'mode', 'active_before', 'active_after',
      'reason_before', 'reason_after', 'valid_until_before', 'valid_until_after',
      'actor_user_id', 'actor_session_id', 'actor_device_id', 'actor_location_id', 'occurred_at',
    ],
    customer_credit_evaluations: [
      'id', 'customer_id', 'decision', 'proposed_financed_amount_minor', 'transaction_date', 'due_date',
      'projected_outstanding_amount_minor', 'projected_open_document_count', 'current_max_overdue_days',
      'input_hash', 'policy_hash', 'source_document_hash', 'input_json', 'output_json',
      'actor_user_id', 'actor_session_id', 'actor_device_id', 'actor_location_id', 'created_at',
    ],
    customer_merge_plans: [
      'id', 'idempotency_key', 'payload_hash', 'canonical_customer_id', 'status', 'reason',
      'impact_json', 'policy_conflicts_json', 'created_by_user_id', 'created_session_id', 'created_device_id',
      'created_location_id', 'created_at', 'committed_at',
    ],
    customer_merge_members: ['plan_id', 'customer_id', 'role'],
  };
  for (const [table, columns] of Object.entries(expected)) {
    assert.deepEqual(columnNames(db, table), columns, `${table} columns`);
  }
  db.close();
});

test('schema v13 enforces lifecycle enum tri-state checks uniqueness and one active primary contact', () => {
  const db = openDb();
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  seedOwnerAndCustomer(db);

  assert.throws(() => db.prepare("INSERT INTO customers(id, code, display_name, customer_type_id, source, status, created_by_user_id) VALUES ('bad-status', 'BAD-1', 'Bad', 'ctype-individual', 'admin', 'hidden', 'user-owner')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO customers(id, code, display_name, customer_type_id, source, verification_status, created_by_user_id) VALUES ('bad-verification', 'BAD-2', 'Bad', 'ctype-individual', 'admin', 'trusted-ish', 'user-owner')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO customers(id, code, display_name, customer_type_id, source, created_by_user_id) VALUES ('duplicate-code', 'cust-1', 'Duplicate', 'ctype-individual', 'admin', 'user-owner')").run(), /UNIQUE|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO customer_credit_policies(customer_id, max_outstanding_amount_mode, max_outstanding_amount_minor) VALUES ('customer-1', 'blank', NULL)").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO customer_credit_policies(customer_id, max_outstanding_amount_mode, max_outstanding_amount_minor) VALUES ('customer-1', 'value', NULL)").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO customer_credit_policies(customer_id, max_open_document_count_mode, max_open_document_count) VALUES ('customer-1', 'value', -1)").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO customer_credit_policies(customer_id, max_overdue_action) VALUES ('customer-1', 'invisible')").run(), /CHECK|constraint/i);

  db.prepare("INSERT INTO customer_credit_policies(customer_id) VALUES ('customer-1')").run();
  assert.throws(() => db.prepare("INSERT INTO customer_credit_policies(customer_id) VALUES ('customer-1')").run(), /UNIQUE|constraint/i);

  db.prepare("INSERT INTO customer_contact_persons(id, customer_id, name, is_primary, active, created_by_user_id) VALUES ('contact-1', 'customer-1', 'Satu', 1, 1, 'user-owner')").run();
  assert.throws(() => db.prepare("INSERT INTO customer_contact_persons(id, customer_id, name, is_primary, active, created_by_user_id) VALUES ('contact-2', 'customer-1', 'Dua', 1, 1, 'user-owner')").run(), /UNIQUE|constraint/i);
  db.prepare("INSERT INTO customer_contact_persons(id, customer_id, name, is_primary, active, created_by_user_id) VALUES ('contact-3', 'customer-1', 'Tiga', 0, 1, 'user-owner')").run();
  db.close();
});

test('schema v13 makes manual hold events evaluation evidence and merge records append-only', () => {
  const db = openDb();
  seedOwnerAndCustomer(db);
  db.exec(`
    INSERT INTO customer_manual_hold_events(id, customer_id, event_type, mode, active_before, active_after, reason_after, actor_user_id, occurred_at)
    VALUES ('hold-event-1', 'customer-1', 'set', 'block', 0, 1, 'manual review', 'user-owner', '2026-01-01T00:00:00.000Z');
    INSERT INTO customer_credit_evaluations(id, customer_id, decision, proposed_financed_amount_minor, transaction_date, due_date, projected_outstanding_amount_minor, projected_open_document_count, current_max_overdue_days, input_hash, policy_hash, source_document_hash, input_json, output_json, actor_user_id, created_at)
    VALUES ('evaluation-1', 'customer-1', 'allowed', '10000', '2026-01-01', '2026-01-11', '10000', 1, 0, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', '{}', '{}', 'user-owner', '2026-01-01T00:00:00.000Z');
    INSERT INTO customer_merge_plans(id, idempotency_key, payload_hash, canonical_customer_id, status, reason, impact_json, policy_conflicts_json, created_by_user_id, created_at, committed_at)
    VALUES ('merge-1', 'merge-key-1', 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', 'customer-1', 'committed', 'duplicate resolution', '{}', '[]', 'user-owner', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
    INSERT INTO customer_merge_members(plan_id, customer_id, role) VALUES ('merge-1', 'customer-1', 'canonical');
  `);

  for (const [table, id] of [
    ['customer_manual_hold_events', 'hold-event-1'],
    ['customer_credit_evaluations', 'evaluation-1'],
    ['customer_merge_plans', 'merge-1'],
  ] as const) {
    assert.throws(() => db.prepare(`UPDATE ${table} SET id = ? WHERE id = ?`).run('mutated', id), /immutable|append/i);
    assert.throws(() => db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id), /immutable|append/i);
  }
  assert.throws(() => db.prepare("UPDATE customer_merge_members SET role = 'merged_away' WHERE plan_id = 'merge-1'").run(), /immutable|append/i);
  assert.throws(() => db.prepare("DELETE FROM customer_merge_members WHERE plan_id = 'merge-1'").run(), /immutable|append/i);
  db.close();
});


test('schema v13 money columns use exact digit-only text and reject noncanonical integer forms', () => {
  const db = openDb();
  seedOwnerAndCustomer(db);
  const amountColumns = (db.prepare("SELECT name, type FROM pragma_table_info('customer_credit_policies') WHERE name LIKE '%amount_minor'").all() as Array<{ name: string; type: string }>);
  assert.deepEqual(amountColumns.map((row) => ({ ...row })), [{ name: 'max_outstanding_amount_minor', type: 'TEXT' }]);
  for (const bad of ['10.5', '001', '+10', ' 10']) {
    assert.throws(
      () => db.prepare("INSERT INTO customer_credit_policies(customer_id, max_outstanding_amount_mode, max_outstanding_amount_minor) VALUES ('customer-1', 'value', ?)").run(bad),
      /CHECK|constraint/i,
      `${bad} must not be accepted as canonical exact money text`,
    );
    db.prepare("DELETE FROM customer_credit_policies WHERE customer_id = 'customer-1'").run();
  }
  db.prepare("INSERT INTO customer_credit_policies(customer_id, max_outstanding_amount_mode, max_outstanding_amount_minor) VALUES ('customer-1', 'value', '900719925474099312345')").run();
  assert.equal(db.prepare("SELECT max_outstanding_amount_minor AS amount FROM customer_credit_policies WHERE customer_id = 'customer-1'").get()!.amount, '900719925474099312345');
  db.close();
});
