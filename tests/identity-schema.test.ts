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
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

function seedIdentityGraph(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('user-owner', 'owner', 'Owner Toko', 'active', 'owner-verifier');
    INSERT INTO auth_roles(id, key, name) VALUES ('role-owner', 'owner', 'Owner');
    INSERT INTO auth_user_roles(user_id, role_id, assigned_by)
    VALUES ('user-owner', 'role-owner', 'user-owner');
    INSERT INTO auth_role_permissions(role_id, permission_key, effect)
    VALUES ('role-owner', 'auth.manage', 'allow');
    INSERT INTO auth_user_location_scopes(user_id, location_id)
    VALUES ('user-owner', 1);
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES ('device-counter', 'Kasir Depan', 'counter', 1, 'active', 'device-secret-hash', 'user-owner');
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, expires_at, idle_expires_at)
    VALUES ('session-owner', 'user-owner', 'device-counter', 'token-hash', 'csrf-hash', 1, '2099-01-01T00:00:00.000Z', '2099-01-01T01:00:00.000Z');
  `);
}

test('schema v7 creates auth and audit tables with immutable audit triggers', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 20);
  for (const table of ['auth_users', 'auth_roles', 'auth_sessions', 'auth_devices', 'approvals', 'audit_events']) {
    assert.ok(db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?').get(table), table);
  }
  db.prepare("INSERT INTO audit_events(action, outcome, occurred_at) VALUES ('test.write', 'success', 'now')").run();
  assert.throws(() => db.prepare("UPDATE audit_events SET action = 'x'").run(), /audit immutable/);
  assert.throws(() => db.prepare('DELETE FROM audit_events').run(), /audit immutable/);
});

test('schema v7 creates the complete identity access table set with planned columns', () => {
  const db = openDb();
  const expectedColumns: Record<string, string[]> = {
    auth_users: ['id', 'username', 'display_name', 'status', 'password_verifier', 'pin_verifier', 'pin_enabled', 'must_change_password', 'location_scope_mode', 'auth_version', 'created_at', 'updated_at', 'disabled_at', 'disabled_reason'],
    auth_roles: ['id', 'key', 'name', 'description', 'system', 'active'],
    auth_role_permissions: ['role_id', 'permission_key', 'effect'],
    auth_user_permission_overrides: ['user_id', 'permission_key', 'effect', 'reason', 'created_by', 'created_at'],
    auth_user_location_scopes: ['user_id', 'location_id'],
    auth_devices: ['id', 'name', 'type', 'location_id', 'status', 'secret_hash', 'enrolled_by', 'enrolled_at', 'revoked_at', 'revocation_reason'],
    auth_device_enrollments: ['id', 'code_hash', 'code_salt', 'device_name', 'device_type', 'location_id', 'created_by', 'created_at', 'expires_at', 'used_at', 'created_device_id'],
    auth_sessions: ['id', 'user_id', 'device_id', 'token_hash', 'csrf_hash', 'auth_version', 'is_remote', 'credential_kind', 'created_at', 'last_seen_at', 'expires_at', 'idle_expires_at', 'revoked_at', 'revocation_reason'],
    auth_user_roles: ['user_id', 'role_id', 'assigned_by', 'assigned_at'],
    auth_config: ['key', 'value_json', 'updated_by', 'updated_at'],
    auth_login_throttle: ['username_key', 'device_id', 'failed_count', 'locked_until', 'updated_at'],
    auth_policy_rules: ['id', 'action_type', 'subject_type', 'subject_id', 'location_id', 'metric', 'operator', 'limit_value', 'requires_approval', 'deny', 'priority', 'active', 'created_by', 'created_at', 'updated_at'],
    approvals: ['id', 'action_type', 'status', 'payload_version', 'payload_hash', 'payload_snapshot_json', 'payload_summary_json', 'requester_user_id', 'requester_session_id', 'requester_device_id', 'requester_location_id', 'request_reason', 'requested_at', 'expires_at', 'approver_user_id', 'approver_session_id', 'approver_device_id', 'decision_reason', 'decided_at', 'code_hash', 'code_salt', 'code_expires_at', 'wrong_attempts', 'consumed_at', 'consumed_by', 'consumed_session_id', 'consume_idempotency_key', 'revoked_at', 'revoked_by', 'revoke_reason'],
    audit_events: ['id', 'occurred_at', 'actor_user_id', 'actor_session_id', 'actor_device_id', 'location_id', 'is_remote', 'action', 'object_type', 'object_id', 'outcome', 'reason', 'before_json', 'after_json', 'payload_hash', 'approval_id', 'correlation_id', 'network_context_json'],
  };

  for (const [table, columns] of Object.entries(expectedColumns)) {
    assert.ok(db.prepare('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?').get(table), `${table} missing`);
    assert.deepEqual(columnNames(db, table), columns, `${table} columns`);
  }
});

test('identity schema accepts a valid user role device session policy and approval graph', () => {
  const db = openDb();
  seedIdentityGraph(db);
  db.exec(`
    INSERT INTO auth_device_enrollments(id, code_hash, code_salt, device_name, device_type, location_id, created_by, expires_at)
    VALUES ('enrollment-1', 'code-hash', 'code-salt', 'Kasir Belakang', 'backoffice', 1, 'user-owner', '2099-01-01T00:00:00.000Z');
    INSERT INTO auth_config(key, value_json, updated_by)
    VALUES ('session.idleMinutes', '15', 'user-owner');
    INSERT INTO auth_login_throttle(username_key, device_id)
    VALUES ('owner', 'device-counter');
    INSERT INTO auth_policy_rules(id, action_type, subject_type, subject_id, location_id, limit_value, requires_approval, created_by)
    VALUES ('policy-discount', 'sale.discount', 'role', 'role-owner', 1, '10000', 1, 'user-owner');
    INSERT INTO approvals(id, action_type, status, payload_version, payload_hash, payload_snapshot_json, payload_summary_json, requester_user_id, requester_session_id, requester_device_id, requester_location_id, request_reason, expires_at)
    VALUES ('approval-1', 'sale.discount', 'pending', 1, 'payload-hash', '{}', '{}', 'user-owner', 'session-owner', 'device-counter', 1, 'diskon besar', '2099-01-01T00:00:00.000Z');
  `);

  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM auth_users) AS users,
      (SELECT COUNT(*) FROM auth_roles) AS roles,
      (SELECT COUNT(*) FROM auth_sessions) AS sessions,
      (SELECT COUNT(*) FROM approvals) AS approvals
  `).get() as Record<string, number>;
  assert.deepEqual({ ...counts }, { users: 1, roles: 1, sessions: 1, approvals: 1 });
});

test('identity schema enforces uniqueness foreign keys and check constraints', () => {
  const db = openDb();
  seedIdentityGraph(db);

  assert.throws(() => db.prepare("INSERT INTO auth_users(id, username, display_name, status, password_verifier) VALUES ('user-copy', 'OWNER', 'Copy', 'active', 'verifier')").run(), /UNIQUE|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO auth_users(id, username, display_name, status, password_verifier) VALUES ('user-bad', 'bad', 'Bad', 'locked', 'verifier')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO auth_user_roles(user_id, role_id) VALUES ('missing-user', 'role-owner')").run(), /FOREIGN KEY|constraint/i);
  assert.throws(() => db.prepare('INSERT INTO auth_user_roles(user_id, role_id) VALUES (\'user-owner\', \'role-owner\')').run(), /UNIQUE|constraint/i);
  assert.throws(() => db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (\'user-owner\', 999)').run(), /FOREIGN KEY|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO auth_devices(id, name, type, status, secret_hash) VALUES ('device-bad', 'Bad Device', 'mobile', 'active', 'hash')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, expires_at, idle_expires_at) VALUES ('session-bad-user', 'missing-user', 'device-counter', 'other-token', 'csrf', 1, '2099-01-01T00:00:00.000Z', '2099-01-01T01:00:00.000Z')").run(), /FOREIGN KEY|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, credential_kind, expires_at, idle_expires_at) VALUES ('session-bad-kind', 'user-owner', 'device-counter', 'other-token-kind', 'csrf-kind', 1, 'magic', '2099-01-01T00:00:00.000Z', '2099-01-01T01:00:00.000Z')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO auth_policy_rules(id, action_type, subject_type, created_by) VALUES ('policy-bad', 'sale.discount', 'team', 'user-owner')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO approvals(id, action_type, status, payload_version, payload_hash, payload_snapshot_json, payload_summary_json, requester_user_id, requester_session_id, requester_device_id, request_reason, expires_at) VALUES ('approval-bad', 'sale.discount', 'void', 1, 'hash', '{}', '{}', 'user-owner', 'session-owner', 'device-counter', 'bad state', '2099-01-01T00:00:00.000Z')").run(), /CHECK|constraint/i);
  assert.throws(() => db.prepare("INSERT INTO audit_events(action, outcome, occurred_at) VALUES ('test.bad', 'unknown', 'now')").run(), /CHECK|constraint/i);
});

test('audit indexes and immutable triggers coexist with legacy immutable history triggers', () => {
  const db = openDb();
  const auditIndexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'audit_events'").all() as Array<{ name: string }>;
  for (const index of ['audit_events_action_idx', 'audit_events_actor_idx', 'audit_events_object_idx']) {
    assert.ok(auditIndexes.some((row) => row.name === index), `${index} missing`);
  }

  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all() as Array<{ name: string }>;
  for (const trigger of [
    'audit_events_no_update',
    'audit_events_no_delete',
    'movements_no_update',
    'movements_no_delete',
    'sale_documents_no_update',
    'sale_documents_no_delete',
    'payment_allocations_no_update',
    'payment_allocations_no_delete',
  ]) {
    assert.ok(triggers.some((row) => row.name === trigger), `${trigger} missing`);
  }
});
