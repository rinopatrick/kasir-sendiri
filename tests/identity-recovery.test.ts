import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { getEffectiveAccess, seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword, hashPin, verifyPassword } from '../src/identity/credentials.ts';
import { PERMISSION_KEYS } from '../src/identity/permission-registry.ts';
import { loginWithPassword } from '../src/identity/session-service.ts';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecoveryDatabase, promptTerminal, recoverOwnerAccess, RECOVERY_CONFIRMATION_PHRASE, type RecoveryOperatorContext } from '../scripts/recover-owner.ts';

const STRONG_RECOVERY_PASSWORD = 'north lantern river owner recovery';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  seedIdentityRoles(db);
  return db;
}

function operatorContext(): RecoveryOperatorContext {
  return {
    operatorName: 'Patrick Owner',
    deviceName: 'POS-BACKOFFICE-01',
    observedHostname: 'TEST-HOST-01',
    evidenceSummary: 'owner hadir fisik di toko dan otorisasi dicatat di buku operasional',
  };
}

function recoveryInput(password = STRONG_RECOVERY_PASSWORD) {
  return {
    username: 'owner-recovery',
    displayName: 'Owner Recovery',
    password,
    reason: 'owner lupa password dan tidak memiliki session aktif',
  };
}

function auditRows(db: DatabaseSync): Array<Record<string, unknown>> {
  return db.prepare('SELECT * FROM audit_events ORDER BY id').all() as Array<Record<string, unknown>>;
}

test('recovery creates owner access without deleting audit history', () => {
  const db = openDb();
  db.prepare("INSERT INTO audit_events(action, outcome, occurred_at) VALUES ('seed.event', 'success', ?)")
    .run(new Date().toISOString());
  const beforeAuditCount = auditRows(db).length;

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.ok(result.userId.startsWith('usr_'));
  assert.equal(auditRows(db).length, beforeAuditCount + 1);
  const user = db.prepare('SELECT * FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.username, 'owner-recovery');
  assert.equal(user.status, 'active');
  assert.equal(user.must_change_password, 0);
  assert.equal(verifyPassword(STRONG_RECOVERY_PASSWORD, String(user.password_verifier)), true);
  const ownerRole = db.prepare(`
    SELECT r.key
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner' AND r.system = 1 AND r.active = 1
  `).get(result.userId) as { key: string } | undefined;
  assert.equal(ownerRole?.key, 'owner');

  const event = db.prepare("SELECT * FROM audit_events WHERE action = 'auth.recovery.executed' ORDER BY id DESC").get() as Record<string, unknown>;
  assert.match(String(event.reason), /lupa password/);
  assert.equal(event.object_id, result.userId);
  const rawAudit = JSON.stringify(event);
  assert.equal(rawAudit.includes(STRONG_RECOVERY_PASSWORD), false);
  assert.equal(rawAudit.includes(String(user.password_verifier)), false);
});

test('recovery re-enables an existing owner resets credentials and revokes every live session atomically', () => {
  const db = openDb();
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, must_change_password, auth_version, disabled_at, disabled_reason)
    VALUES ('usr_existing', 'owner-recovery', 'Owner Lama', 'disabled', 'old-verifier', 1, 3, '2026-01-01T00:00:00.000Z', 'lost access')
  `).run();
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, status, secret_hash)
    VALUES ('dev_recovery', 'Backoffice', 'backoffice', 'active', 'device-hash')
  `).run();
  const insertSession = db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, expires_at, idle_expires_at)
    VALUES (?, 'usr_existing', 'dev_recovery', ?, ?, 3, '2099-01-01T00:00:00.000Z', '2099-01-01T01:00:00.000Z')
  `);
  insertSession.run('ses_one', 'token-one', 'csrf-one');
  insertSession.run('ses_two', 'token-two', 'csrf-two');
  const beforeAuditCount = auditRows(db).length;

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.equal(result.userId, 'usr_existing');
  assert.equal(auditRows(db).length, beforeAuditCount + 1);
  const user = db.prepare('SELECT * FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.status, 'active');
  assert.equal(user.disabled_at, null);
  assert.equal(user.disabled_reason, null);
  assert.equal(user.auth_version, 4);
  assert.equal(user.must_change_password, 0);
  assert.notEqual(user.password_verifier, 'old-verifier');
  assert.equal(verifyPassword(STRONG_RECOVERY_PASSWORD, String(user.password_verifier)), true);

  const sessions = db.prepare('SELECT id, revoked_at, revocation_reason FROM auth_sessions WHERE user_id = ? ORDER BY id').all(result.userId) as Array<Record<string, unknown>>;
  assert.equal(sessions.length, 2);
  for (const session of sessions) {
    assert.equal(typeof session.revoked_at, 'string');
    assert.equal(session.revocation_reason, 'owner-recovery');
  }
  const ownerAssignments = db.prepare(`
    SELECT COUNT(*) AS count
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner'
  `).get(result.userId) as { count: number };
  assert.equal(ownerAssignments.count, 1);

  const event = db.prepare("SELECT * FROM audit_events WHERE action = 'auth.recovery.executed' ORDER BY id DESC").get() as Record<string, unknown>;
  const before = JSON.parse(String(event.before_json)) as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as Record<string, unknown>;
  assert.equal(before.status, 'disabled');
  assert.equal(before.disabledAt, '2026-01-01T00:00:00.000Z');
  assert.equal(before.authVersion, 3);
  assert.equal(after.status, 'active');
  assert.equal(after.disabledAt, null);
  assert.equal(after.authVersion, 4);
  assert.equal(after.sessionsRevoked, 2);
  assert.equal(after.created, false);
});

test('recovery clears a surviving PIN credential while re-enabling owner access', () => {
  const db = openDb();
  const pinVerifier = hashPin('889900');
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, auth_version)
    VALUES ('usr_pin_recovery', 'owner-recovery', 'Owner Lama', 'disabled', 'old-verifier', ?, 1, 2)
  `).run(pinVerifier);

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.equal(result.userId, 'usr_pin_recovery');
  const user = db.prepare('SELECT pin_verifier, pin_enabled FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.pin_verifier, null);
  assert.equal(user.pin_enabled, 0);
  const event = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const before = JSON.parse(String(event.before_json)) as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as Record<string, unknown>;
  assert.equal(before.pinEnabled, true);
  assert.equal(after.pinEnabled, false);
  assert.equal(after.pinCleared, true);
  assert.equal(after.pinVerifier, undefined);
});

test('recovery re-enable succeeds when owner role is already assigned', () => {
  const db = openDb();
  const oldPassword = 'previous cedar lantern owner';
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, auth_version)
    VALUES ('usr_owner_role', 'owner-recovery', 'Owner Lama', 'disabled', ?, 2)
  `).run(hashPassword(oldPassword));
  const ownerRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner' AND system = 1 AND active = 1").get() as { id: string };
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id) VALUES (?, ?)').run('usr_owner_role', ownerRole.id);

  const result = recoverOwnerAccess(db, { ...recoveryInput(), username: 'OWNER-RECOVERY' }, operatorContext());

  assert.equal(result.userId, 'usr_owner_role');
  const ownerAssignments = db.prepare(`
    SELECT COUNT(*) AS count
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner'
  `).get(result.userId) as { count: number };
  assert.equal(ownerAssignments.count, 1);
  const event = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const before = JSON.parse(String(event.before_json)) as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as Record<string, unknown>;
  assert.equal(before.ownerRoleAssigned, true);
  assert.equal(after.ownerRoleAssigned, true);
  assert.equal(after.roleCount, 1);
});

test('recovery rejects reuse of the current password before mutating or auditing', () => {
  const db = openDb();
  const currentPassword = 'compromised meadow harbor owner';
  const currentVerifier = hashPassword(currentPassword);
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, auth_version)
    VALUES ('usr_reuse', 'owner-recovery', 'Owner Lama', 'disabled', ?, 3)
  `).run(currentVerifier);
  const beforeAuditCount = auditRows(db).length;

  assert.throws(
    () => recoverOwnerAccess(db, recoveryInput(currentPassword), operatorContext()),
    /password.*reuse|reuse.*password|current password/,
  );

  const user = db.prepare('SELECT password_verifier, auth_version, status FROM auth_users WHERE id = ?').get('usr_reuse') as Record<string, unknown>;
  assert.equal(user.password_verifier, currentVerifier);
  assert.equal(user.auth_version, 3);
  assert.equal(user.status, 'disabled');
  assert.equal(auditRows(db).length, beforeAuditCount);
});

test('recovery rejects weak or static-looking passwords before mutating or auditing', () => {
  for (const password of ['admin', 'password123456', 'owner123456789', RECOVERY_CONFIRMATION_PHRASE]) {
    const db = openDb();
    const beforeAuditCount = auditRows(db).length;
    assert.throws(() => recoverOwnerAccess(db, recoveryInput(password), operatorContext()), /password/);
    assert.equal(auditRows(db).length, beforeAuditCount);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
  }
});

test('recovery refuses to copy the new password into forensic free text', () => {
  const cases: Array<{ input?: ReturnType<typeof recoveryInput>; context?: RecoveryOperatorContext }> = [
    { input: { ...recoveryInput(), reason: `password baru adalah ${STRONG_RECOVERY_PASSWORD}` } },
    { context: { ...operatorContext(), evidenceSummary: `disalin dari ${STRONG_RECOVERY_PASSWORD}` } },
  ];
  for (const testCase of cases) {
    const db = openDb();
    assert.throws(
      () => recoverOwnerAccess(db, testCase.input ?? recoveryInput(), testCase.context ?? operatorContext()),
      /password.*free text|free text.*password/,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
    assert.equal(auditRows(db).length, 0);
  }
});

test('recovery refuses exact Unicode password copies when lowercase substring matching is context-sensitive', () => {
  const sigmaPassword = 'abcdefghijklΣ';
  const cases: Array<{ input?: ReturnType<typeof recoveryInput>; context?: RecoveryOperatorContext }> = [
    { input: { ...recoveryInput(sigmaPassword), reason: `x${sigmaPassword}x` } },
    { input: { ...recoveryInput(sigmaPassword), displayName: `x${sigmaPassword}x` } },
    { input: recoveryInput(sigmaPassword), context: { ...operatorContext(), evidenceSummary: `x${sigmaPassword}x` } },
  ];
  for (const testCase of cases) {
    const db = openDb();
    assert.throws(
      () => recoverOwnerAccess(db, testCase.input ?? recoveryInput(sigmaPassword), testCase.context ?? operatorContext()),
      /password.*free text|free text.*password/,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
    assert.equal(auditRows(db).length, 0);
  }
});

test('recovery refuses password bodies exposed after recovery free text is trimmed', () => {
  const paddedPassword = ' north lantern river ';
  const cases: Array<{ input?: ReturnType<typeof recoveryInput>; context?: RecoveryOperatorContext }> = [
    { input: { ...recoveryInput(paddedPassword), reason: paddedPassword } },
    { input: { ...recoveryInput(paddedPassword), displayName: paddedPassword } },
    { input: recoveryInput(paddedPassword), context: { ...operatorContext(), evidenceSummary: paddedPassword } },
  ];
  for (const testCase of cases) {
    const db = openDb();
    assert.throws(
      () => recoverOwnerAccess(db, testCase.input ?? recoveryInput(paddedPassword), testCase.context ?? operatorContext()),
      /password.*free text|free text.*password/,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
    assert.equal(auditRows(db).length, 0);
  }
});

test('recovery refuses a new password already present in pre-existing audited free text', () => {
  const cases = [
    { column: 'display_name', value: STRONG_RECOVERY_PASSWORD },
    { column: 'disabled_reason', value: `lockout note ${STRONG_RECOVERY_PASSWORD}` },
  ];
  for (const testCase of cases) {
    const db = openDb();
    db.prepare(`
      INSERT INTO auth_users(id, username, display_name, status, password_verifier, disabled_reason)
      VALUES ('usr_old_free_text', 'owner-recovery', 'Owner Lama', 'disabled', 'old-verifier', NULL)
    `).run();
    db.prepare(`UPDATE auth_users SET ${testCase.column} = ? WHERE id = 'usr_old_free_text'`).run(testCase.value);

    assert.throws(
      () => recoverOwnerAccess(db, recoveryInput(), operatorContext()),
      /password.*free text|free text.*password/,
    );
    const user = db.prepare('SELECT status, password_verifier FROM auth_users WHERE id = ?').get('usr_old_free_text') as Record<string, unknown>;
    assert.equal(user.status, 'disabled');
    assert.equal(user.password_verifier, 'old-verifier');
    assert.equal(auditRows(db).length, 0);
  }
});

test('audit write failure rolls back the entire recovery mutation', () => {
  const db = openDb();
  db.exec("CREATE TRIGGER reject_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END");

  assert.throws(() => recoverOwnerAccess(db, recoveryInput(), operatorContext()), /audit forced failure/);

  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_user_roles').get()?.count, 0);
  assert.equal(auditRows(db).length, 0);
});

test('recovery withholds legacy free text instead of copying it into audit', () => {
  const db = openDb();
  const legacyFreeText = 'PIN lama 123456 dan passphrase lama meadow';
  const legacyDisplayName = 'display berisi passphrase lama meadow';
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, disabled_reason)
    VALUES ('usr_sensitive_reason', 'owner-recovery', ?, 'disabled', 'old-verifier', ?)
  `).run(legacyDisplayName, legacyFreeText);

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.equal(result.userId, 'usr_sensitive_reason');
  const event = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const before = JSON.parse(String(event.before_json)) as Record<string, unknown>;
  assert.equal(before.displayName, '[withheld legacy free text]');
  assert.equal(before.disabledReason, '[withheld legacy free text]');
  assert.equal(String(event.before_json).includes(legacyDisplayName), false);
  assert.equal(String(event.before_json).includes(legacyFreeText), false);
  assert.equal(String(event.after_json).includes(legacyFreeText), false);
});

test('forensic audit records claimed physical operator context without forging an authenticated actor', () => {
  const db = openDb();

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  const event = db.prepare("SELECT * FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  assert.equal(event.actor_user_id, null);
  assert.equal(event.actor_session_id, null);
  assert.equal(event.actor_device_id, null);
  assert.equal(event.is_remote, null);
  assert.equal(event.object_type, 'auth_user');
  assert.equal(event.object_id, result.userId);
  assert.equal(event.outcome, 'success');
  const after = JSON.parse(String(event.after_json)) as { physicalOperator?: Record<string, unknown>; password?: unknown; passwordVerifier?: unknown };
  assert.deepEqual(after.physicalOperator, operatorContext());
  assert.equal(after.password, undefined);
  assert.equal(after.passwordVerifier, undefined);
});


test('forensic audit records observed hostname separately from the operator device label', () => {
  const db = openDb();
  const context = {
    operatorName: 'Patrick Owner',
    deviceName: 'ASSET-LABEL-01',
    observedHostname: 'OS-HOST-01',
    evidenceSummary: 'owner hadir fisik di toko',
  } as RecoveryOperatorContext;

  const result = recoverOwnerAccess(db, recoveryInput(), context);

  const event = db.prepare("SELECT after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as { physicalOperator?: Record<string, unknown> };
  assert.equal(result.userId.startsWith('usr_'), true);
  assert.equal(after.physicalOperator?.deviceName, 'ASSET-LABEL-01');
  assert.equal(after.physicalOperator?.observedHostname, 'OS-HOST-01');
});

test('recovery fails closed instead of silently truncating forensic audit evidence', () => {
  const db = openDb();
  const input = {
    ...recoveryInput(),
    username: '€'.repeat(100),
    displayName: '€'.repeat(200),
  };
  const context = {
    operatorName: '€'.repeat(200),
    deviceName: '€'.repeat(200),
    observedHostname: '€'.repeat(200),
    evidenceSummary: `${'€'.repeat(450)}${'\u0001'.repeat(50)}`,
  };

  assert.throws(
    () => recoverOwnerAccess(db, input, context),
    /forensic audit|audit payload|evidence too large/,
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
  assert.equal(auditRows(db).length, 0);
});

test('recovery refuses to copy the new password into audited identifiers', () => {
  const cases = [
    { ...recoveryInput(), username: STRONG_RECOVERY_PASSWORD },
    { ...recoveryInput(), displayName: `copied ${STRONG_RECOVERY_PASSWORD}` },
  ];
  for (const input of cases) {
    const db = openDb();
    assert.throws(
      () => recoverOwnerAccess(db, input, operatorContext()),
      /password.*free text|free text.*password/,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
    assert.equal(auditRows(db).length, 0);
  }
});

function insertActiveLoginDevice(db: DatabaseSync, deviceId = 'dev_login', deviceSecret = 'login-device-secret'): string {
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, status, secret_hash)
    VALUES (?, 'Login Test Device', 'backoffice', 'active', ?)
  `).run(deviceId, createHash('sha256').update(deviceSecret, 'utf8').digest('hex'));
  return deviceSecret;
}

test('recovery stores compatibility-normalized usernames in a login-usable canonical form', () => {
  const db = openDb();
  const deviceSecret = insertActiveLoginDevice(db);

  const result = recoverOwnerAccess(db, {
    ...recoveryInput(),
    username: 'ＯＷＮＥＲ-ｒｅｃｏｖｅｒｙ',
  }, operatorContext());

  const user = db.prepare('SELECT username FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.username, 'owner-recovery');
  const session = loginWithPassword(db, {
    username: 'ｏｗｎｅｒ-RECOVERY',
    password: STRONG_RECOVERY_PASSWORD,
    deviceSecret,
  });
  assert.equal(session.userId, result.userId);
});

test('recovery re-enables legacy Unicode-equivalent usernames instead of creating a duplicate identity', () => {
  const db = openDb();
  const deviceSecret = insertActiveLoginDevice(db);
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('usr_unicode_legacy', 'ＯＷＮＥＲ', 'Owner Lama', 'disabled', 'old-verifier')
  `).run();

  const result = recoverOwnerAccess(db, { ...recoveryInput(), username: 'owner' }, operatorContext());

  assert.equal(result.userId, 'usr_unicode_legacy');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 1);
  const user = db.prepare('SELECT username, status FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.username, 'owner');
  assert.equal(user.status, 'active');
  const session = loginWithPassword(db, {
    username: 'OWNER',
    password: STRONG_RECOVERY_PASSWORD,
    deviceSecret,
  });
  assert.equal(session.userId, result.userId);
});

test('recovery treats composed and decomposed Unicode usernames as one identity', () => {
  const db = openDb();
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('usr_composed', 'Café-owner', 'Owner Lama', 'disabled', 'old-verifier')
  `).run();

  const result = recoverOwnerAccess(db, { ...recoveryInput(), username: 'cafe\u0301-owner' }, operatorContext());

  assert.equal(result.userId, 'usr_composed');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 1);
  const user = db.prepare('SELECT username FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.username, 'café-owner');
});

test('recovery refuses ambiguous canonical username collisions without mutating either account', () => {
  const db = openDb();
  const insert = db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES (?, ?, 'Owner Lama', 'disabled', 'old-verifier')
  `);
  insert.run('usr_unicode_wide', 'ＯＷＮＥＲ');
  insert.run('usr_unicode_ascii', 'owner');

  assert.throws(
    () => recoverOwnerAccess(db, { ...recoveryInput(), username: 'owner' }, operatorContext()),
    /canonical username collision|ambiguous username/i,
  );
  const users = db.prepare('SELECT id, status, password_verifier FROM auth_users ORDER BY id').all() as Array<Record<string, unknown>>;
  assert.equal(users.length, 2);
  for (const user of users) {
    assert.equal(user.status, 'disabled');
    assert.equal(user.password_verifier, 'old-verifier');
  }
  assert.equal(auditRows(db).length, 0);
});

test('recovery re-enables existing usernames at the administrative 128-character boundary', () => {
  const db = openDb();
  const username = 'x'.repeat(128);
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('usr_long_name', ?, 'Owner Lama', 'disabled', 'old-verifier')
  `).run(username);

  const result = recoverOwnerAccess(db, { ...recoveryInput(), username }, operatorContext());

  assert.equal(result.userId, 'usr_long_name');
  const user = db.prepare('SELECT username, status FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.username, username);
  assert.equal(user.status, 'active');
});

test('recovery rejects usernames that exceed administrative length or contain controls', () => {
  for (const username of ['x'.repeat(129), `owner${'\u0001'}recovery`]) {
    const db = openDb();
    assert.throws(
      () => recoverOwnerAccess(db, { ...recoveryInput(), username }, operatorContext()),
      /username/,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_users').get()?.count, 0);
    assert.equal(auditRows(db).length, 0);
  }
});

function insertDisabledUser(db: DatabaseSync, userId: string): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, auth_version)
    VALUES (?, 'owner-recovery', 'Owner Lama', 'disabled', 'old-verifier', 3)
  `).run(userId);
}

function assertRecoveryLeftUserUntouched(db: DatabaseSync, userId: string): void {
  const user = db.prepare('SELECT status, password_verifier, auth_version FROM auth_users WHERE id = ?').get(userId) as Record<string, unknown>;
  assert.equal(user.status, 'disabled');
  assert.equal(user.password_verifier, 'old-verifier');
  assert.equal(user.auth_version, 3);
  const ownerAssignments = db.prepare(`
    SELECT COUNT(*) AS count
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner'
  `).get(userId) as { count: number };
  assert.equal(ownerAssignments.count, 0);
  assert.equal(auditRows(db).length, 0);
}

test('recovery fails closed when a user-specific deny would still block effective owner access', () => {
  const db = openDb();
  insertDisabledUser(db, 'usr_denied_override');
  db.prepare(`
    INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
    VALUES ('usr_denied_override', 'audit.read', 'deny', 'legacy restriction', 'usr_denied_override')
  `).run();

  assert.throws(
    () => recoverOwnerAccess(db, recoveryInput(), operatorContext()),
    /effective owner access|fresh recovery username/i,
  );
  assertRecoveryLeftUserUntouched(db, 'usr_denied_override');
});

test('recovery fails closed when an existing owner selected scope has no usable location', () => {
  const db = openDb();
  insertDisabledUser(db, 'usr_empty_location_scope');
  db.prepare("UPDATE auth_users SET location_scope_mode = 'selected' WHERE id = 'usr_empty_location_scope'").run();

  assert.throws(
    () => recoverOwnerAccess(db, recoveryInput(), operatorContext()),
    /effective owner access|fresh recovery username|location scope/i,
  );

  assertRecoveryLeftUserUntouched(db, 'usr_empty_location_scope');
  const user = db.prepare('SELECT location_scope_mode FROM auth_users WHERE id = ?').get('usr_empty_location_scope') as Record<string, unknown>;
  assert.equal(user.location_scope_mode, 'selected');
});

test('recovery preserves an existing selected scope that still has a usable location', () => {
  const db = openDb();
  db.prepare("INSERT INTO locations(id, name) VALUES (1, 'Toko Pusat')").run();
  insertDisabledUser(db, 'usr_usable_location_scope');
  db.prepare("UPDATE auth_users SET location_scope_mode = 'selected' WHERE id = 'usr_usable_location_scope'").run();
  db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run('usr_usable_location_scope', 1);

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.equal(result.userId, 'usr_usable_location_scope');
  const user = db.prepare('SELECT location_scope_mode, status FROM auth_users WHERE id = ?').get(result.userId) as Record<string, unknown>;
  assert.equal(user.location_scope_mode, 'selected');
  assert.equal(user.status, 'active');
  const scopeRows = db.prepare('SELECT location_id FROM auth_user_location_scopes WHERE user_id = ?').all(result.userId) as Array<Record<string, unknown>>;
  assert.equal(scopeRows.length, 1);
  assert.equal(scopeRows[0].location_id, 1);
});

test('recovery fails closed when another assigned role carries a deny that beats owner allow', () => {
  const db = openDb();
  insertDisabledUser(db, 'usr_denied_role');
  db.prepare("INSERT INTO auth_roles(id, key, name, system, active) VALUES ('role_restrictive', 'restrictive-legacy', 'Restrictive Legacy', 0, 1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role_restrictive', 'audit.read', 'deny')").run();
  db.prepare("INSERT INTO auth_user_roles(user_id, role_id) VALUES ('usr_denied_role', 'role_restrictive')").run();

  assert.throws(
    () => recoverOwnerAccess(db, recoveryInput(), operatorContext()),
    /effective owner access|fresh recovery username/i,
  );
  assertRecoveryLeftUserUntouched(db, 'usr_denied_role');
});

test('forensic audit records recovery-triggered identity seed effects without config values', () => {
  const db = openDb();
  const ownerPermission = PERMISSION_KEYS[PERMISSION_KEYS.length - 1];
  db.prepare("DELETE FROM auth_role_permissions WHERE role_id = 'role-cashier'").run();
  db.prepare("DELETE FROM auth_roles WHERE key = 'cashier'").run();
  db.prepare("DELETE FROM auth_role_permissions WHERE role_id = 'role-owner' AND permission_key = ?").run(ownerPermission);
  db.prepare("DELETE FROM auth_config WHERE key = 'password.minLength'").run();

  recoverOwnerAccess(db, recoveryInput(), operatorContext());

  const event = db.prepare("SELECT after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as { identitySeed?: Record<string, unknown> };
  assert.deepEqual(after.identitySeed?.rolesAdded, ['cashier']);
  assert.deepEqual(after.identitySeed?.ownerRolePermissionsAdded, [ownerPermission]);
  assert.deepEqual(after.identitySeed?.configKeysAdded, ['password.minLength']);
  assert.equal('configValues' in (after.identitySeed ?? {}), false);
});

test('successful recovery verifies effective access across every registry permission', () => {
  const db = openDb();
  insertDisabledUser(db, 'usr_effective_owner');

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.equal(result.userId, 'usr_effective_owner');
  const deniedKeys = PERMISSION_KEYS.filter((key) => !getEffectiveAccess(db, result.userId, key).allowed);
  assert.deepEqual(deniedKeys, []);
  const event = db.prepare("SELECT after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as Record<string, unknown>;
  assert.deepEqual(after.effectiveAccessAfter, {
    allRegistryKeysAllowed: true,
    checkedPermissionCount: PERMISSION_KEYS.length,
    deniedKeys: [],
  });
});

test('recovery remains available at the supported maximum role assignment count', () => {
  const db = openDb();
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier)
    VALUES ('usr_many_roles', 'owner-recovery', 'Owner Lama', 'disabled', 'old-verifier')
  `).run();
  for (let index = 0; index < 50; index += 1) {
    const roleId = `role_extra_${index}`;
    db.prepare("INSERT INTO auth_roles(id, key, name, system, active) VALUES (?, ?, 'Extra', 0, 1)")
      .run(roleId, `extra-role-${String(index).padStart(3, '0')}`);
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id) VALUES (?, ?)').run('usr_many_roles', roleId);
  }

  const result = recoverOwnerAccess(db, recoveryInput(), operatorContext());

  assert.equal(result.userId, 'usr_many_roles');
  const event = db.prepare("SELECT before_json, after_json FROM audit_events WHERE action = 'auth.recovery.executed'").get() as Record<string, unknown>;
  const before = JSON.parse(String(event.before_json)) as Record<string, unknown>;
  const after = JSON.parse(String(event.after_json)) as Record<string, unknown>;
  assert.equal(before.ownerRoleAssigned, false);
  assert.equal(before.roleCount, 50);
  assert.equal(after.ownerRoleAssigned, true);
  assert.equal(after.roleCount, 51);
  assert.equal(String(event.after_json).includes('truncated'), false);
});

test('recovery database open refuses missing paths without creating a database', () => {
  const directory = mkdtempSync(join(tmpdir(), 'kasir-recovery-db-'));
  try {
    const missingPath = join(directory, 'missing.db');
    assert.throws(() => openRecoveryDatabase(missingPath), /database file does not exist|unable to open/);
    assert.equal(existsSync(missingPath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('recovery database open refuses an empty file instead of initializing the wrong database', () => {
  const directory = mkdtempSync(join(tmpdir(), 'kasir-recovery-db-'));
  try {
    const emptyPath = join(directory, 'empty.db');
    writeFileSync(emptyPath, '');

    assert.throws(() => openRecoveryDatabase(emptyPath), /initialized KasirSendiri database/);

    const verification = new DatabaseSync(emptyPath);
    try {
      const version = verification.prepare('PRAGMA user_version').get() as { user_version: number };
      const tables = verification.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table'").get() as { count: number };
      assert.equal(version.user_version, 0);
      assert.equal(tables.count, 0);
    } finally {
      verification.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('recovery database open accepts an initialized Kasir database and applies migrations', () => {
  const directory = mkdtempSync(join(tmpdir(), 'kasir-recovery-db-'));
  try {
    const databasePath = join(directory, 'kasir.db');
    const setup = new DatabaseSync(databasePath);
    setup.close();

    assert.throws(() => openRecoveryDatabase(databasePath), /initialized KasirSendiri database/);

    const migrated = new DatabaseSync(databasePath);
    applyMigrations(migrated);
    migrated.close();
    const opened = openRecoveryDatabase(databasePath);
    try {
      const version = opened.prepare('PRAGMA user_version').get() as { user_version: number };
      assert.equal(version.user_version, SCHEMA_VERSION);
    } finally {
      opened.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

class FakePromptInput extends EventEmitter {
  isRaw = false;
  rawModes: boolean[] = [];
  resumed = false;
  paused = false;

  setEncoding(_encoding: string): void {}
  setRawMode(mode: boolean): void {
    this.isRaw = mode;
    this.rawModes.push(mode);
  }
  resume(): void {
    this.resumed = true;
  }
  pause(): void {
    this.paused = true;
  }
}

class FakePromptOutput {
  chunks: string[] = [];
  write(chunk: string): boolean {
    this.chunks.push(String(chunk));
    return true;
  }
}

test('hidden terminal prompt never echoes password input and restores raw mode', async () => {
  const input = new FakePromptInput();
  const output = new FakePromptOutput();
  const pending = promptTerminal('Password: ', { hidden: true }, { input, output });

  input.emit('data', STRONG_RECOVERY_PASSWORD);
  input.emit('data', '\r');

  assert.equal(await pending, STRONG_RECOVERY_PASSWORD);
  assert.equal(output.chunks.join(''), 'Password: \n');
  assert.deepEqual(input.rawModes, [true, false]);
  assert.equal(input.paused, true);
});

test('visible terminal prompt echoes non-secret answers and accepts CRLF once', async () => {
  const input = new FakePromptInput();
  const output = new FakePromptOutput();
  const pending = promptTerminal('Operator: ', {}, { input, output });

  input.emit('data', 'Patrick');
  input.emit('data', '\r\n');

  assert.equal(await pending, 'Patrick');
  assert.equal(output.chunks.join(''), 'Operator: Patrick\n');
});
