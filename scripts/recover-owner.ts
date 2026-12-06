import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { writeAuditEvent } from '../src/identity/audit.ts';
import { hashPassword, readPasswordMinLengthPolicy } from '../src/identity/credentials.ts';
import { revokeUserSessions } from '../src/identity/session-service.ts';

export interface RecoveryInput {
  username: string;
  displayName: string;
  password: string;
  reason: string;
}

export interface RecoveryOperatorContext {
  operatorName: string;
  deviceName: string;
  evidenceSummary: string;
}

export interface RecoveryResult {
  userId: string;
}

interface ExistingUserRow {
  id: string;
  username: string;
  display_name: string;
  status: 'active' | 'disabled' | 'suspended';
  pin_enabled: number;
  must_change_password: number;
  location_scope_mode: 'all' | 'selected';
  auth_version: number;
  disabled_reason: string | null;
}

const INPUT_KEYS = ['username', 'displayName', 'password', 'reason'] as const;
const OPERATOR_CONTEXT_KEYS = ['operatorName', 'deviceName', 'evidenceSummary'] as const;
const SESSION_REVOCATION_REASON = 'owner-recovery';
// This is not a strength meter and not a static credential. It blocks only the
// obvious reusable passwords an operator might type into a break-glass flow;
// the effective credential remains the operator-chosen secret entered at the
// local terminal. Keep the list deliberately small rather than importing a
// dependency or pretending local break-glass can prove password quality.
const STATIC_PASSWORD_DENYLIST = new Set([
  'admin',
  'password',
  'password123',
  'password123456',
  'owner',
  'owner123',
  'owner123456789',
  'recovery',
  'recover-owner',
  'kasirsendiri',
  'kasir-sendiri',
  'changeme',
]);

function assertNotStaticRecoveryPassword(password: string): void {
  if (STATIC_PASSWORD_DENYLIST.has(password.trim().normalize('NFKC').toLowerCase())) {
    throw new Error('password must not be a common or static recovery password');
  }
}

function assertPasswordAbsentFromFreeText(password: string, values: readonly string[]): void {
  const normalizedPassword = password.normalize('NFKC').toLowerCase();
  if (normalizedPassword.length === 0) return;
  if (values.some((value) => value.normalize('NFKC').toLowerCase().includes(normalizedPassword))) {
    throw new Error('password must not appear in recovery free text');
  }
}

function assertOnlyKeys(value: object, keys: readonly string[], name: string): void {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new TypeError(`${name} contains missing or unknown fields`);
  }
}

function nonEmptyString(value: unknown, name: string, maximum: number): string {
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  const normalized = value.trim();
  if (normalized.length === 0) throw new TypeError(`${name} must be non-empty`);
  if (normalized.length > maximum) throw new TypeError(`${name} exceeds maximum length`);
  return normalized;
}

function validateInput(input: RecoveryInput): RecoveryInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new TypeError('recovery input must be an object');
  }
  assertOnlyKeys(input, INPUT_KEYS, 'recovery input');
  if (typeof input.password !== 'string') throw new TypeError('password must be a string');
  return {
    username: nonEmptyString(input.username, 'username', 100),
    displayName: nonEmptyString(input.displayName, 'displayName', 200),
    password: input.password,
    reason: nonEmptyString(input.reason, 'reason', 500),
  };
}

function validateOperatorContext(context: RecoveryOperatorContext): RecoveryOperatorContext {
  if (typeof context !== 'object' || context === null || Array.isArray(context)) {
    throw new TypeError('recovery operator context must be an object');
  }
  assertOnlyKeys(context, OPERATOR_CONTEXT_KEYS, 'recovery operator context');
  return {
    operatorName: nonEmptyString(context.operatorName, 'operatorName', 200),
    deviceName: nonEmptyString(context.deviceName, 'deviceName', 200),
    evidenceSummary: nonEmptyString(context.evidenceSummary, 'evidenceSummary', 500),
  };
}

function withImmediateTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function roleKeysForUser(db: DatabaseSync, userId: string): string[] {
  const rows = db.prepare(`
    SELECT r.key
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ?
    ORDER BY r.key
  `).all(userId) as Array<{ key: string }>;
  return rows.map((row) => row.key);
}

function existingUserSnapshot(db: DatabaseSync, user: ExistingUserRow): Record<string, unknown> {
  return {
    username: user.username,
    displayName: user.display_name,
    status: user.status,
    roles: roleKeysForUser(db, user.id),
    locationScopeMode: user.location_scope_mode,
    authVersion: user.auth_version,
    mustChangePassword: user.must_change_password === 1,
    pinEnabled: user.pin_enabled === 1,
    disabledReason: user.disabled_reason,
  };
}

function physicalOperatorAudit(operator: RecoveryOperatorContext): Record<string, unknown> {
  return {
    operatorName: operator.operatorName,
    deviceName: operator.deviceName,
    evidenceSummary: operator.evidenceSummary,
  };
}

/**
 * Creates or re-enables owner access through the sole local physical
 * break-glass path. The caller is not an authenticated application user:
 * forensic identity is the operator/device/evidence summary in the audit
 * payload, while actor_user_id remains null rather than falsely attributing
 * the command to the recovered account. The plaintext password is used only
 * to derive the verifier before the write transaction and is never audited or
 * returned.
 */
export function recoverOwnerAccess(db: DatabaseSync, rawInput: RecoveryInput, rawOperatorContext: RecoveryOperatorContext): RecoveryResult {
  const input = validateInput(rawInput);
  const operator = validateOperatorContext(rawOperatorContext);
  assertNotStaticRecoveryPassword(input.password);
  assertPasswordAbsentFromFreeText(input.password, [
    input.reason,
    operator.operatorName,
    operator.deviceName,
    operator.evidenceSummary,
  ]);
  const passwordVerifier = hashPassword(input.password, readPasswordMinLengthPolicy(db));

  return withImmediateTransaction(db, () => {
    seedIdentityRoles(db);
    const ownerRole = db.prepare(`
      SELECT id FROM auth_roles
      WHERE key = 'owner' AND system = 1 AND active = 1
    `).get() as { id: string } | undefined;
    if (!ownerRole) throw new Error('system owner role is unavailable');

    const nowIso = new Date().toISOString();
    const existing = db.prepare(`
      SELECT id, username, display_name, status, pin_enabled, must_change_password,
        location_scope_mode, auth_version, disabled_reason
      FROM auth_users
      WHERE username = ? COLLATE NOCASE
    `).get(input.username) as ExistingUserRow | undefined;

    if (existing) {
      const before = existingUserSnapshot(db, existing);
      const liveSessions = db.prepare('SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL')
        .get(existing.id) as { count: number };
      const nextAuthVersion = existing.auth_version + 1;
      db.prepare(`
        UPDATE auth_users
        SET display_name = ?, status = 'active', password_verifier = ?, must_change_password = 0,
          auth_version = auth_version + 1, updated_at = ?, disabled_at = NULL, disabled_reason = NULL
        WHERE id = ?
      `).run(input.displayName, passwordVerifier, nowIso, existing.id);
      db.prepare(`
        INSERT OR IGNORE INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at)
        VALUES (?, ?, NULL, ?)
      `).run(existing.id, ownerRole.id, nowIso);
      revokeUserSessions(db, existing.id, SESSION_REVOCATION_REASON);

      writeAuditEvent(db, {
        actor: null,
        action: 'auth.recovery.executed',
        objectType: 'auth_user',
        objectId: existing.id,
        outcome: 'success',
        reason: input.reason,
        before,
        after: {
          created: false,
          username: existing.username,
          displayName: input.displayName,
          status: 'active',
          roles: roleKeysForUser(db, existing.id),
          locationScopeMode: existing.location_scope_mode,
          authVersion: nextAuthVersion,
          mustChangePassword: false,
          pinEnabled: existing.pin_enabled === 1,
          passwordReset: true,
          sessionsRevoked: liveSessions.count,
          sessionRevocationReason: SESSION_REVOCATION_REASON,
          physicalOperator: physicalOperatorAudit(operator),
        },
      });
      return { userId: existing.id };
    }

    const userId = `usr_${randomUUID()}`;
    db.prepare(`
      INSERT INTO auth_users(
        id, username, display_name, status, password_verifier, pin_enabled,
        must_change_password, location_scope_mode, auth_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1, ?, ?)
    `).run(userId, input.username, input.displayName, passwordVerifier, nowIso, nowIso);
    db.prepare(`
      INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at)
      VALUES (?, ?, NULL, ?)
    `).run(userId, ownerRole.id, nowIso);

    writeAuditEvent(db, {
      actor: null,
      action: 'auth.recovery.executed',
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      reason: input.reason,
      after: {
        created: true,
        username: input.username,
        displayName: input.displayName,
        status: 'active',
        roles: ['owner'],
        locationScopeMode: 'all',
        authVersion: 1,
        mustChangePassword: false,
        pinEnabled: false,
        passwordReset: true,
        sessionsRevoked: 0,
        sessionRevocationReason: SESSION_REVOCATION_REASON,
        physicalOperator: physicalOperatorAudit(operator),
      },
    });
    return { userId };
  });
}
