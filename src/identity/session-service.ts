import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { prepareCachedStatement } from '../lib/sqlite-statement-cache.ts';
import { getEffectiveAccess } from './authorization.ts';
import { writeAuditEvent } from './audit.ts';
import {
  assertLoginAllowed,
  clearLoginFailures,
  registerLoginFailure,
  verifyPassword,
  verifyPin,
} from './credentials.ts';
import type { ActorContext, AuditNetworkContext, CredentialKind, DeviceType, IssuedSession } from './types.ts';

const INVALID_CREDENTIALS_MESSAGE = 'invalid credentials';
const INVALID_SESSION_MESSAGE = 'invalid session';
const LOCAL_ABSOLUTE_FALLBACK_MINUTES = 720;
const LOCAL_IDLE_FALLBACK_MINUTES = 30;
const REMOTE_ABSOLUTE_FALLBACK_MINUTES = 480;
const REMOTE_IDLE_FALLBACK_MINUTES = 15;
const MAX_ABSOLUTE_MINUTES = 1440;
const MAX_IDLE_MINUTES = 240;

const DUMMY_SCRYPT_COST = 32768;
const DUMMY_SCRYPT_BLOCK_SIZE = 8;
const DUMMY_SCRYPT_PARALLELIZATION = 1;

function createRandomDummyVerifier(): string {
  // Deliberately random verifier material, not a hash of any plaintext credential. Construction does no scrypt work.
  const salt = randomBytes(16).toString('base64url');
  const key = randomBytes(32).toString('base64url');
  return `scrypt$v1$${DUMMY_SCRYPT_COST}$${DUMMY_SCRYPT_BLOCK_SIZE}$${DUMMY_SCRYPT_PARALLELIZATION}$${salt}$${key}`;
}

const DUMMY_PASSWORD_VERIFIER = createRandomDummyVerifier();
const DUMMY_PIN_VERIFIER = createRandomDummyVerifier();
const CANONICAL_VERIFIER_PATTERN = /^scrypt\$v1\$32768\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/;

export function getLoginDummyVerifierMaterialForTesting(): { passwordVerifier: string; pinVerifier: string } {
  return { passwordVerifier: DUMMY_PASSWORD_VERIFIER, pinVerifier: DUMMY_PIN_VERIFIER };
}

function canonicalVerifierOrNull(verifier: unknown): string | null {
  return typeof verifier === 'string' && CANONICAL_VERIFIER_PATTERN.test(verifier) ? verifier : null;
}

export interface PasswordLoginInput {
  username: string;
  password: string;
  deviceSecret: string;
  isRemote?: boolean;
}

export interface PinLoginInput {
  username: string;
  pin: string;
  deviceSecret: string;
  isRemote?: boolean;
}

export interface LoginAuditOptions {
  networkContext?: AuditNetworkContext;
}

interface DeviceAuthRow {
  id: string;
  type: DeviceType;
  location_id: number | null;
  status: 'active' | 'revoked';
  secret_hash: string;
}

interface UserAuthRow {
  id: string;
  username: string;
  display_name: string;
  status: 'active' | 'disabled' | 'suspended';
  password_verifier: string;
  pin_verifier: string | null;
  pin_enabled: number;
  location_scope_mode: 'all' | 'selected';
  auth_version: number;
}

interface SessionJoinRow {
  session_id: string;
  session_auth_version: number;
  session_is_remote: number;
  session_credential_kind: CredentialKind;
  expires_at: string;
  idle_expires_at: string;
  revoked_at: string | null;
  user_id: string;
  username: string;
  display_name: string;
  user_status: 'active' | 'disabled' | 'suspended';
  user_auth_version: number;
  device_id: string;
  device_type: DeviceType;
  device_location_id: number | null;
  device_status: 'active' | 'revoked';
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function invalidCredentials(): never {
  throw new Error(INVALID_CREDENTIALS_MESSAGE);
}

function invalidSession(): never {
  throw new Error(INVALID_SESSION_MESSAGE);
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

function normalizeUsername(username: unknown): string | null {
  if (typeof username !== 'string') return null;
  const normalized = username.trim().normalize('NFKC').toLowerCase();
  return normalized.length === 0 ? null : normalized;
}

function readJsonConfig(db: DatabaseSync, key: string): unknown {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = ?').get(key) as { value_json: string } | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.value_json) as unknown;
  } catch {
    return undefined;
  }
}

function readBoundedPositiveIntegerConfig(db: DatabaseSync, key: string, fallback: number, maximum: number): number {
  const value = readJsonConfig(db, key);
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > maximum) return fallback;
  return value;
}

function readBooleanConfig(db: DatabaseSync, key: string, fallback: boolean): boolean {
  const value = readJsonConfig(db, key);
  return typeof value === 'boolean' ? value : fallback;
}

function sessionPolicyMinutes(db: DatabaseSync, isRemote: boolean): { absoluteMinutes: number; idleMinutes: number } {
  if (isRemote) {
    return {
      absoluteMinutes: readBoundedPositiveIntegerConfig(db, 'session.remoteAdmin.absoluteMinutes', REMOTE_ABSOLUTE_FALLBACK_MINUTES, MAX_ABSOLUTE_MINUTES),
      idleMinutes: readBoundedPositiveIntegerConfig(db, 'session.remoteAdmin.idleMinutes', REMOTE_IDLE_FALLBACK_MINUTES, MAX_IDLE_MINUTES),
    };
  }
  return {
    absoluteMinutes: readBoundedPositiveIntegerConfig(db, 'session.counter.absoluteMinutes', LOCAL_ABSOLUTE_FALLBACK_MINUTES, MAX_ABSOLUTE_MINUTES),
    idleMinutes: readBoundedPositiveIntegerConfig(db, 'session.counter.idleMinutes', LOCAL_IDLE_FALLBACK_MINUTES, MAX_IDLE_MINUTES),
  };
}

function resolveActiveDevice(db: DatabaseSync, deviceSecret: unknown): DeviceAuthRow | null {
  if (typeof deviceSecret !== 'string' || deviceSecret.length === 0) return null;
  const secretHash = sha256Hex(deviceSecret);
  const rows = db.prepare(`
    SELECT id, type, location_id, status, secret_hash
    FROM auth_devices
    WHERE secret_hash = ?
  `).all(secretHash) as unknown as DeviceAuthRow[];
  const activeRows = rows.filter((row) => row.status === 'active');
  if (activeRows.length === 1) return activeRows[0];
  if (activeRows.length === 0 && rows.length === 1) return rows[0];
  return null;
}

function findUserByUsername(db: DatabaseSync, usernameKey: string): UserAuthRow | undefined {
  return db.prepare(`
    SELECT id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, location_scope_mode, auth_version
    FROM auth_users
    WHERE username = ? COLLATE NOCASE
  `).get(usernameKey) as UserAuthRow | undefined;
}

function writeLoginFailureAudit(
  db: DatabaseSync,
  input: {
    credentialKind: CredentialKind;
    reason: string;
    deviceId?: string | null;
    networkContext?: AuditNetworkContext;
  },
): void {
  writeAuditEvent(db, {
    actor: null,
    action: 'auth.login.failure',
    objectType: 'auth_login',
    outcome: 'denied',
    reason: input.reason,
    after: {
      credentialKind: input.credentialKind,
      deviceId: input.deviceId ?? null,
    },
    networkContext: input.networkContext,
  });
}

function failLoginWithoutThrottle(
  db: DatabaseSync,
  credentialKind: CredentialKind,
  networkContext?: AuditNetworkContext,
  deviceId?: string | null,
): never {
  writeLoginFailureAudit(db, { credentialKind, reason: INVALID_CREDENTIALS_MESSAGE, deviceId, networkContext });
  invalidCredentials();
}

function registerFailure(
  db: DatabaseSync,
  usernameKey: string,
  deviceId: string,
  credentialKind: CredentialKind,
  networkContext?: AuditNetworkContext,
): never {
  db.exec('BEGIN IMMEDIATE');
  try {
    registerLoginFailure(db, usernameKey, deviceId);
    writeLoginFailureAudit(db, { credentialKind, reason: INVALID_CREDENTIALS_MESSAGE, deviceId, networkContext });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  invalidCredentials();
}

function hasPosLocationScope(db: DatabaseSync, user: UserAuthRow, locationId: number | null): boolean {
  if (locationId === null) return false;
  if (user.location_scope_mode === 'all') return true;
  const scoped = db.prepare(`
    SELECT 1 AS found
    FROM auth_user_location_scopes
    WHERE user_id = ? AND location_id = ?
  `).get(user.id, locationId) as { found: number } | undefined;
  return scoped !== undefined;
}

function insertSessionRecord(
  db: DatabaseSync,
  input: {
    userId: string;
    deviceId: string;
    authVersion: number;
    isRemote: boolean;
    credentialKind: CredentialKind;
  },
): IssuedSession {
  const sessionId = `ses_${randomUUID()}`;
  const sessionToken = randomBytes(32).toString('base64url');
  // Canonical CSRF encoding: lowercase hex SHA-256 of UTF-8 `${sessionToken}:csrf`.
  const csrfToken = sha256Hex(`${sessionToken}:csrf`);
  const tokenHash = sha256Hex(sessionToken);
  const csrfHash = sha256Hex(csrfToken);
  const policy = sessionPolicyMinutes(db, input.isRemote);
  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + policy.absoluteMinutes * 60_000).toISOString();
  const idleExpiresAt = new Date(nowMs + policy.idleMinutes * 60_000).toISOString();

  db.prepare(`
    INSERT INTO auth_sessions(
      id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind,
      created_at, last_seen_at, expires_at, idle_expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    input.userId,
    input.deviceId,
    tokenHash,
    csrfHash,
    input.authVersion,
    input.isRemote ? 1 : 0,
    input.credentialKind,
    createdAt,
    createdAt,
    expiresAt,
    idleExpiresAt,
  );

  return {
    sessionId,
    userId: input.userId,
    deviceId: input.deviceId,
    csrfToken,
    expiresAt,
    idleExpiresAt,
    isRemote: input.isRemote,
    credentialKind: input.credentialKind,
    sessionToken,
  };
}

function loginAuditActor(
  db: DatabaseSync,
  user: UserAuthRow,
  device: DeviceAuthRow,
  issued: IssuedSession,
  credentialKind: CredentialKind,
): ActorContext {
  return {
    userId: user.id,
    username: user.username,
    displayName: user.display_name,
    sessionId: issued.sessionId,
    deviceId: device.id,
    deviceType: device.type,
    locationId: device.location_id,
    roles: activeRoleKeys(db, user.id),
    isRemote: issued.isRemote,
    authVersion: Number(user.auth_version),
    credentialKind,
  };
}

function login(
  db: DatabaseSync,
  input: PasswordLoginInput | PinLoginInput,
  credentialKind: 'password' | 'pin',
  auditOptions: LoginAuditOptions = {},
): IssuedSession {
  if (typeof input !== 'object' || input === null) {
    failLoginWithoutThrottle(db, credentialKind, auditOptions.networkContext);
  }
  const device = resolveActiveDevice(db, input.deviceSecret);
  if (!device) failLoginWithoutThrottle(db, credentialKind, auditOptions.networkContext);

  const usernameKey = normalizeUsername(input.username);
  if (usernameKey === null) failLoginWithoutThrottle(db, credentialKind, auditOptions.networkContext, device.id);
  try {
    assertLoginAllowed(db, usernameKey, device.id);
  } catch (error) {
    if (error instanceof Error && error.message === 'login temporarily locked') {
      writeLoginFailureAudit(db, {
        credentialKind,
        reason: error.message,
        deviceId: device.id,
        networkContext: auditOptions.networkContext,
      });
    }
    throw error;
  }

  if (input.isRemote !== undefined && typeof input.isRemote !== 'boolean') {
    registerFailure(db, usernameKey, device.id, credentialKind, auditOptions.networkContext);
  }
  const isRemote = input.isRemote === true;
  const credential = credentialKind === 'password'
    ? (input as PasswordLoginInput).password
    : (input as PinLoginInput).pin;
  if (typeof credential !== 'string') {
    registerFailure(db, usernameKey, device.id, credentialKind, auditOptions.networkContext);
  }

  const user = findUserByUsername(db, usernameKey);
  const activeUser = user !== undefined && user.status === 'active';
  const deviceUsable = device.status === 'active';

  if (credentialKind === 'password') {
    const realVerifier = activeUser ? canonicalVerifierOrNull(user.password_verifier) : null;
    const verifierForDominantWork = realVerifier ?? DUMMY_PASSWORD_VERIFIER;
    const credentialMatches = verifyPassword(credential, verifierForDominantWork);
    if (!deviceUsable || !activeUser || realVerifier === null || credential.length === 0 || !credentialMatches) {
      registerFailure(db, usernameKey, device.id, credentialKind, auditOptions.networkContext);
    }
  } else {
    const pinGloballyEnabled = readBooleanConfig(db, 'pin.enabled', false);
    const realVerifier = activeUser && Number(user.pin_enabled) === 1 ? canonicalVerifierOrNull(user.pin_verifier) : null;
    const hasPosPermission = activeUser
      && getEffectiveAccess(db, user.id, 'sale.create').allowed
      && hasPosLocationScope(db, user, device.location_id);
    const eligible = deviceUsable
      && activeUser
      && pinGloballyEnabled
      && realVerifier !== null
      && device.type === 'counter'
      && !isRemote
      && hasPosPermission;
    const verifierForDominantWork = eligible ? realVerifier : DUMMY_PIN_VERIFIER;
    const credentialMatches = verifyPin(credential, verifierForDominantWork);
    if (!eligible || credential.length === 0 || !credentialMatches) {
      registerFailure(db, usernameKey, device.id, credentialKind, auditOptions.networkContext);
    }
  }

  if (!user) registerFailure(db, usernameKey, device.id, credentialKind, auditOptions.networkContext);
  return withImmediateTransaction(db, () => {
    clearLoginFailures(db, usernameKey, device.id);
    const issued = insertSessionRecord(db, {
      userId: user.id,
      deviceId: device.id,
      authVersion: Number(user.auth_version),
      isRemote,
      credentialKind,
    });
    writeAuditEvent(db, {
      actor: loginAuditActor(db, user, device, issued, credentialKind),
      action: 'auth.login.success',
      objectType: 'auth_session',
      objectId: issued.sessionId,
      outcome: 'success',
      after: {
        credentialKind,
        deviceType: device.type,
        isRemote,
      },
      networkContext: auditOptions.networkContext,
    });
    return issued;
  });
}

export function loginWithPassword(db: DatabaseSync, input: PasswordLoginInput, auditOptions?: LoginAuditOptions): IssuedSession {
  return login(db, input, 'password', auditOptions);
}

export function loginWithPin(db: DatabaseSync, input: PinLoginInput, auditOptions?: LoginAuditOptions): IssuedSession {
  return login(db, input, 'pin', auditOptions);
}

function parseTime(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function getSessionByTokenAndDeviceSecret(db: DatabaseSync, sessionToken: string, deviceSecret: string): SessionJoinRow | undefined {
  if (typeof sessionToken !== 'string' || sessionToken.length === 0 || typeof deviceSecret !== 'string' || deviceSecret.length === 0) {
    return undefined;
  }
  return prepareCachedStatement(db, `
    SELECT
      s.id AS session_id,
      s.auth_version AS session_auth_version,
      s.is_remote AS session_is_remote,
      s.credential_kind AS session_credential_kind,
      s.expires_at,
      s.idle_expires_at,
      s.revoked_at,
      u.id AS user_id,
      u.username,
      u.display_name,
      u.status AS user_status,
      u.auth_version AS user_auth_version,
      d.id AS device_id,
      d.type AS device_type,
      d.location_id AS device_location_id,
      d.status AS device_status
    FROM auth_sessions s
    JOIN auth_users u ON u.id = s.user_id
    JOIN auth_devices d ON d.id = s.device_id
    WHERE s.token_hash = ? AND d.secret_hash = ?
  `).get(sha256Hex(sessionToken), sha256Hex(deviceSecret)) as SessionJoinRow | undefined;
}

function validateSessionRow(row: SessionJoinRow | undefined, nowMs: number): asserts row is SessionJoinRow {
  if (!row) invalidSession();
  if (row.user_status !== 'active') invalidSession();
  if (row.device_status !== 'active') invalidSession();
  if (row.revoked_at !== null) invalidSession();
  if (!(parseTime(row.expires_at) > nowMs)) invalidSession();
  if (!(parseTime(row.idle_expires_at) > nowMs)) invalidSession();
  if (Number(row.session_auth_version) !== Number(row.user_auth_version)) invalidSession();
}

function activeRoleKeys(db: DatabaseSync, userId: string): string[] {
  const rows = prepareCachedStatement(db, `
    SELECT r.key AS key
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.active = 1
    ORDER BY r.key ASC
  `).all(userId) as Array<{ key: string }>;
  return rows.map((row) => row.key);
}

export function resolveSession(db: DatabaseSync, sessionToken: string, deviceSecret: string): ActorContext {
  return withImmediateTransaction(db, () => {
    const nowMs = Date.now();
    const row = getSessionByTokenAndDeviceSecret(db, sessionToken, deviceSecret);
    validateSessionRow(row, nowMs);

    const policy = sessionPolicyMinutes(db, Number(row.session_is_remote) === 1);
    const nowIso = new Date(nowMs).toISOString();
    const idleExpiresAt = new Date(nowMs + policy.idleMinutes * 60_000).toISOString();
    const result = prepareCachedStatement(db, `
      UPDATE auth_sessions
      SET last_seen_at = ?, idle_expires_at = ?
      WHERE id = ? AND revoked_at IS NULL
    `).run(nowIso, idleExpiresAt, row.session_id);
    if (Number(result.changes) !== 1) invalidSession();

    return {
      userId: row.user_id,
      username: row.username,
      displayName: row.display_name,
      sessionId: row.session_id,
      deviceId: row.device_id,
      deviceType: row.device_type,
      locationId: row.device_location_id,
      roles: activeRoleKeys(db, row.user_id),
      isRemote: Number(row.session_is_remote) === 1,
      authVersion: Number(row.user_auth_version),
      credentialKind: row.session_credential_kind,
    };
  });
}

export function logout(db: DatabaseSync, sessionId: string): void {
  if (typeof sessionId !== 'string' || sessionId.trim().length === 0) throw new TypeError('session id must be non-empty');
  db.prepare(`
    UPDATE auth_sessions
    SET revoked_at = ?, revocation_reason = 'logout'
    WHERE id = ? AND revoked_at IS NULL
  `).run(new Date().toISOString(), sessionId);
}

export function revokeUserSessions(db: DatabaseSync, userId: string, reason: string, options: { exceptSessionId?: string } = {}): void {
  if (typeof userId !== 'string' || userId.trim().length === 0) throw new TypeError('user id must be non-empty');
  if (typeof reason !== 'string' || reason.trim().length === 0) throw new TypeError('session revocation reason must be non-empty');
  const exceptSessionId = options.exceptSessionId;
  if (exceptSessionId !== undefined && (typeof exceptSessionId !== 'string' || exceptSessionId.trim().length === 0)) {
    throw new TypeError('except session id must be non-empty when provided');
  }
  const nowIso = new Date().toISOString();
  if (exceptSessionId === undefined) {
    db.prepare(`
      UPDATE auth_sessions
      SET revoked_at = ?, revocation_reason = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `).run(nowIso, reason.trim(), userId);
    return;
  }
  db.prepare(`
    UPDATE auth_sessions
    SET revoked_at = ?, revocation_reason = ?
    WHERE user_id = ? AND revoked_at IS NULL AND id <> ?
  `).run(nowIso, reason.trim(), userId, exceptSessionId);
}

export function bumpUserAuthVersion(db: DatabaseSync, userId: string): void {
  if (typeof userId !== 'string' || userId.trim().length === 0) throw new TypeError('user id must be non-empty');
  const result = db.prepare(`
    UPDATE auth_users
    SET auth_version = auth_version + 1, updated_at = ?
    WHERE id = ?
  `).run(new Date().toISOString(), userId);
  if (Number(result.changes) !== 1) throw new Error('user not found');
}

function getSessionRowById(db: DatabaseSync, sessionId: string): SessionJoinRow | undefined {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined;
  return prepareCachedStatement(db, `
    SELECT
      s.id AS session_id,
      s.auth_version AS session_auth_version,
      s.is_remote AS session_is_remote,
      s.credential_kind AS session_credential_kind,
      s.expires_at,
      s.idle_expires_at,
      s.revoked_at,
      u.id AS user_id,
      u.username,
      u.display_name,
      u.status AS user_status,
      u.auth_version AS user_auth_version,
      d.id AS device_id,
      d.type AS device_type,
      d.location_id AS device_location_id,
      d.status AS device_status
    FROM auth_sessions s
    JOIN auth_users u ON u.id = s.user_id
    JOIN auth_devices d ON d.id = s.device_id
    WHERE s.id = ?
  `).get(sessionId) as SessionJoinRow | undefined;
}

export function rotateSession(db: DatabaseSync, sessionId: string): IssuedSession {
  return withImmediateTransaction(db, () => {
    const nowMs = Date.now();
    const row = getSessionRowById(db, sessionId);
    validateSessionRow(row, nowMs);

    const revoked = db.prepare(`
      UPDATE auth_sessions
      SET revoked_at = ?, revocation_reason = 'rotated'
      WHERE id = ? AND revoked_at IS NULL
    `).run(new Date(nowMs).toISOString(), row.session_id);
    if (Number(revoked.changes) !== 1) invalidSession();

    return insertSessionRecord(db, {
      userId: row.user_id,
      deviceId: row.device_id,
      authVersion: Number(row.user_auth_version),
      isRemote: Number(row.session_is_remote) === 1,
      credentialKind: row.session_credential_kind,
    });
  });
}

export interface ProvisionedSessionInput {
  userId: string;
  deviceId: string;
  authVersion: number;
  isRemote: boolean;
  credentialKind: CredentialKind;
}

/**
 * Inserts a session for a user/device pair provisioned by the caller. Unlike
 * login(), this helper performs no credential verification and intentionally
 * does not own a transaction so bootstrap can commit user, device, session,
 * and audit writes atomically.
 */
export function issueSessionForProvisionedUser(db: DatabaseSync, input: ProvisionedSessionInput): IssuedSession {
  return insertSessionRecord(db, input);
}

/**
 * Rotates the current session as part of one caller-owned credential-change
 * transaction. The old session is validated before the auth-version bump, then
 * all other sessions (including the old one) are revoked while the replacement
 * remains live. This helper intentionally does not own a transaction.
 */
export function rotateSessionForCredentialChange(
  db: DatabaseSync,
  sessionId: string,
  revocationReason = 'credential_changed',
): IssuedSession {
  const nowMs = Date.now();
  const row = getSessionRowById(db, sessionId);
  validateSessionRow(row, nowMs);
  bumpUserAuthVersion(db, row.user_id);
  const nextAuthVersion = Number(row.user_auth_version) + 1;
  const replacement = insertSessionRecord(db, {
    userId: row.user_id,
    deviceId: row.device_id,
    authVersion: nextAuthVersion,
    isRemote: Number(row.session_is_remote) === 1,
    credentialKind: row.session_credential_kind,
  });
  revokeUserSessions(db, row.user_id, revocationReason, { exceptSessionId: replacement.sessionId });
  return replacement;
}
