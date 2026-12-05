import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const MAXMEM = 64 * 1024 * 1024;
const PASSWORD_DEFAULT_MIN_LENGTH = 12;
const PASSWORD_ABSOLUTE_MIN_LENGTH = 10;
const PIN_DEFAULT_LENGTH = 6;
const PIN_MIN_POLICY_LENGTH = 4;
const PIN_MAX_POLICY_LENGTH = 8;
const DEFAULT_MAX_FAILURES = 5;
const DEFAULT_INITIAL_LOCK_MINUTES = 5;
const MAX_LOCK_MINUTES = 60;
const MINUTE_MS = 60_000;
const LOCKOUT_ERROR_MESSAGE = 'login temporarily locked';
export const LOGIN_SOURCE_THROTTLE_NAMESPACE = 'login-source';
const DEFAULT_SOURCE_MAX_ATTEMPTS = 20;
const MAX_SOURCE_ATTEMPTS = 30;
const DEFAULT_SOURCE_WINDOW_SECONDS = 60;
const MIN_SOURCE_WINDOW_SECONDS = 10;
const MAX_SOURCE_WINDOW_SECONDS = 300;

function assertPasswordString(password: string): void {
  if (typeof password !== 'string') throw new TypeError('password must be a string');
}

export function assertPasswordPolicy(password: string, minLengthPolicy = PASSWORD_DEFAULT_MIN_LENGTH): void {
  if (!Number.isInteger(minLengthPolicy) || minLengthPolicy < PASSWORD_ABSOLUTE_MIN_LENGTH) {
    throw new TypeError(`password minimum length policy must be an integer of at least ${PASSWORD_ABSOLUTE_MIN_LENGTH}`);
  }
  assertPasswordString(password);
  if ([...password].length < minLengthPolicy) {
    throw new Error(`password must be at least ${minLengthPolicy} characters`);
  }
}

const PASSWORD_MAX_POLICY_MIN_LENGTH = 128;

/**
 * Reads the owner-configured `password.minLength` policy from auth_config,
 * falling back to the built-in default when the row is missing or malformed.
 * The accepted range matches the config PATCH validator (10..128); anything
 * outside it cannot have been written through the configuration API and is
 * treated as corrupt, so the safe default applies instead.
 */
export function readPasswordMinLengthPolicy(db: DatabaseSync): number {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = \'password.minLength\'')
    .get() as { value_json: string } | undefined;
  if (row) {
    try {
      const value: unknown = JSON.parse(row.value_json);
      if (typeof value === 'number' && Number.isInteger(value) && value >= PASSWORD_ABSOLUTE_MIN_LENGTH && value <= PASSWORD_MAX_POLICY_MIN_LENGTH) {
        return value;
      }
    } catch {
      // Malformed stored JSON falls through to the default below.
    }
  }
  return PASSWORD_DEFAULT_MIN_LENGTH;
}

/**
 * Reads the owner-configured `pin.length` policy from auth_config, falling
 * back to the built-in default when the row is missing or malformed. The
 * accepted range matches the config PATCH validator (4..8); anything outside
 * it cannot have been written through the configuration API and is treated
 * as corrupt, so the safe default applies instead. Every pin-hashing entry
 * point (reset-secret, change-secret) must read the policy through this
 * helper so configured length enforcement stays consistent across surfaces.
 */
export function readPinLengthPolicy(db: DatabaseSync): number {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = \'pin.length\'')
    .get() as { value_json: string } | undefined;
  if (row) {
    try {
      const value: unknown = JSON.parse(row.value_json);
      if (typeof value === 'number' && Number.isInteger(value) && value >= PIN_MIN_POLICY_LENGTH && value <= PIN_MAX_POLICY_LENGTH) {
        return value;
      }
    } catch {
      // Malformed stored JSON falls through to the default below.
    }
  }
  return PIN_DEFAULT_LENGTH;
}

export function assertPinPolicy(pin: string, lengthPolicy = PIN_DEFAULT_LENGTH): void {
  if (!Number.isInteger(lengthPolicy) || lengthPolicy < PIN_MIN_POLICY_LENGTH || lengthPolicy > PIN_MAX_POLICY_LENGTH) {
    throw new TypeError(`PIN length policy must be an integer between ${PIN_MIN_POLICY_LENGTH} and ${PIN_MAX_POLICY_LENGTH}`);
  }
  if (typeof pin !== 'string') throw new TypeError('PIN must be a string');
  if (!new RegExp(`^[0-9]{${lengthPolicy}}$`).test(pin)) {
    throw new Error(`PIN must be exactly ${lengthPolicy} digits`);
  }
}

function hashSecret(secret: string): string {
  const salt = randomBytes(SALT_LENGTH).toString('base64url');
  const key = scryptSync(secret, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: MAXMEM }).toString('base64url');
  return `scrypt$v1$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${key}`;
}

function decodeCanonicalBase64Url(value: string, expectedBytes: number): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length !== expectedBytes) return null;
  if (decoded.toString('base64url') !== value) return null;
  return decoded;
}

function verifySecret(secret: string, verifier: string): boolean {
  if (typeof secret !== 'string' || typeof verifier !== 'string') return false;
  const parts = verifier.split('$');
  if (parts.length !== 7) return false;
  const [algorithm, version, cost, blockSize, parallelization, saltText, keyText] = parts;
  if (algorithm !== 'scrypt' || version !== 'v1') return false;
  if (cost !== String(SCRYPT_N) || blockSize !== String(SCRYPT_R) || parallelization !== String(SCRYPT_P)) return false;

  const salt = decodeCanonicalBase64Url(saltText, SALT_LENGTH);
  const expectedKey = decodeCanonicalBase64Url(keyText, KEY_LENGTH);
  if (salt === null || expectedKey === null) return false;

  const candidate = scryptSync(secret, saltText, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: MAXMEM });
  return timingSafeEqual(candidate, expectedKey);
}

export function hashPassword(password: string, minLengthPolicy?: number): string {
  assertPasswordPolicy(password, minLengthPolicy);
  return hashSecret(password);
}

export function verifyPassword(password: string, verifier: string): boolean {
  return verifySecret(password, verifier);
}

export function hashPin(pin: string, lengthPolicy?: number): string {
  assertPinPolicy(pin, lengthPolicy);
  return hashSecret(pin);
}

export function verifyPin(pin: string, verifier: string): boolean {
  return verifySecret(pin, verifier);
}

function normalizeUsername(username: string): string {
  if (typeof username !== 'string') throw new TypeError('username must be a string');
  const normalized = username.trim().normalize('NFKC').toLowerCase();
  if (normalized.length === 0) throw new TypeError('username must be non-empty after normalization');
  return normalized;
}

function normalizeDeviceId(deviceId: string): string {
  if (typeof deviceId !== 'string') throw new TypeError('device id must be a string');
  const normalized = deviceId.trim();
  if (normalized.length === 0) throw new TypeError('device id must be non-empty');
  return normalized;
}

interface AuthConfigRow {
  value_json: string;
}

function readPositiveIntegerConfig(db: DatabaseSync, key: string, fallback: number, maximum?: number): number {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = ?').get(key) as AuthConfigRow | undefined;
  if (!row) return fallback;
  let value: unknown;
  try {
    value = JSON.parse(row.value_json);
  } catch {
    return fallback;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) return fallback;
  if (maximum !== undefined) return Math.min(value, maximum);
  return value;
}

function readThrottleConfig(db: DatabaseSync): { maxFailures: number; initialLockMinutes: number } {
  return {
    maxFailures: readPositiveIntegerConfig(db, 'login.maxFailures', DEFAULT_MAX_FAILURES),
    initialLockMinutes: readPositiveIntegerConfig(db, 'login.initialLockMinutes', DEFAULT_INITIAL_LOCK_MINUTES, MAX_LOCK_MINUTES),
  };
}

interface LoginThrottleRow {
  username_key: string;
  device_id: string;
  failed_count: number;
  locked_until: string | null;
  updated_at: string;
}

function getThrottleRow(db: DatabaseSync, usernameKey: string, deviceId: string): LoginThrottleRow | undefined {
  return db.prepare(`
    SELECT username_key, device_id, failed_count, locked_until, updated_at
    FROM auth_login_throttle
    WHERE username_key = ? AND device_id = ?
  `).get(usernameKey, deviceId) as LoginThrottleRow | undefined;
}

function isLockActive(lockedUntil: string | null, nowMs: number): boolean {
  if (lockedUntil === null) return false;
  const lockedUntilMs = Date.parse(lockedUntil);
  if (!Number.isFinite(lockedUntilMs)) return true;
  return lockedUntilMs > nowMs;
}

function upsertThrottleRow(
  db: DatabaseSync,
  usernameKey: string,
  deviceId: string,
  failedCount: number,
  lockedUntil: string | null,
  updatedAt: string,
): void {
  db.prepare(`
    INSERT INTO auth_login_throttle(username_key, device_id, failed_count, locked_until, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(username_key, device_id) DO UPDATE SET
      failed_count = excluded.failed_count,
      locked_until = excluded.locked_until,
      updated_at = excluded.updated_at
  `).run(usernameKey, deviceId, failedCount, lockedUntil, updatedAt);
}

function updateFailedCountOnly(db: DatabaseSync, usernameKey: string, deviceId: string, failedCount: number): void {
  db.prepare('UPDATE auth_login_throttle SET failed_count = ? WHERE username_key = ? AND device_id = ?')
    .run(failedCount, usernameKey, deviceId);
}

type PriorLockSnapshot =
  | { kind: 'none' }
  | { kind: 'valid'; durationMinutes: number }
  | { kind: 'malformed' };

function readPriorLockSnapshot(row: LoginThrottleRow | undefined): PriorLockSnapshot {
  if (!row || row.locked_until === null) return { kind: 'none' };
  const lockedUntilMs = Date.parse(row.locked_until);
  const lockStartedMs = Date.parse(row.updated_at);
  if (!Number.isFinite(lockedUntilMs) || !Number.isFinite(lockStartedMs)) return { kind: 'malformed' };

  const durationMs = lockedUntilMs - lockStartedMs;
  if (durationMs <= 0 || durationMs % MINUTE_MS !== 0) return { kind: 'malformed' };
  const durationMinutes = durationMs / MINUTE_MS;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > MAX_LOCK_MINUTES) {
    return { kind: 'malformed' };
  }
  return { kind: 'valid', durationMinutes };
}

function nextLockMinutes(row: LoginThrottleRow | undefined, initialLockMinutes: number): number {
  const snapshot = readPriorLockSnapshot(row);
  if (snapshot.kind === 'malformed') return MAX_LOCK_MINUTES;
  if (snapshot.kind === 'valid') return Math.min(MAX_LOCK_MINUTES, snapshot.durationMinutes * 2);
  return initialLockMinutes;
}

export function registerLoginFailure(db: DatabaseSync, username: string, deviceId: string): { lockedUntil: string | null } {
  const usernameKey = normalizeUsername(username);
  const deviceKey = normalizeDeviceId(deviceId);
  const config = readThrottleConfig(db);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const row = getThrottleRow(db, usernameKey, deviceKey);

  if (row && isLockActive(row.locked_until, nowMs)) {
    return { lockedUntil: row.locked_until };
  }

  const failedCount = (row?.failed_count ?? 0) + 1;
  if (failedCount >= config.maxFailures) {
    const lockMinutes = nextLockMinutes(row, config.initialLockMinutes);
    const lockedUntil = new Date(nowMs + (lockMinutes * MINUTE_MS)).toISOString();
    upsertThrottleRow(db, usernameKey, deviceKey, failedCount, lockedUntil, nowIso);
    return { lockedUntil };
  }

  // updated_at is the last lock-state transition time, not a failed-attempt timestamp.
  // Below-threshold failures must preserve any expired locked_until/updated_at snapshot.
  if (row) {
    updateFailedCountOnly(db, usernameKey, deviceKey, failedCount);
  } else {
    upsertThrottleRow(db, usernameKey, deviceKey, failedCount, null, nowIso);
  }
  return { lockedUntil: null };
}

export function clearLoginFailures(db: DatabaseSync, username: string, deviceId: string): void {
  const usernameKey = normalizeUsername(username);
  const deviceKey = normalizeDeviceId(deviceId);
  db.prepare('DELETE FROM auth_login_throttle WHERE username_key = ? AND device_id = ?').run(usernameKey, deviceKey);
}

export function assertLoginAllowed(db: DatabaseSync, username: string, deviceId: string): void {
  const usernameKey = normalizeUsername(username);
  const deviceKey = normalizeDeviceId(deviceId);
  const row = getThrottleRow(db, usernameKey, deviceKey);
  if (row && isLockActive(row.locked_until, Date.now())) {
    throw new Error(LOCKOUT_ERROR_MESSAGE);
  }
}

export type LoginSourceAttemptDecision =
  | { allowed: true }
  | { allowed: false; lockedUntil: string; becameLocked: boolean };

function readSourceRateConfig(db: DatabaseSync): { maxAttempts: number; windowSeconds: number } {
  const maxAttempts = readPositiveIntegerConfig(db, 'login.sourceMaxAttempts', DEFAULT_SOURCE_MAX_ATTEMPTS, MAX_SOURCE_ATTEMPTS);
  const configuredWindowSeconds = readPositiveIntegerConfig(db, 'login.sourceWindowSeconds', DEFAULT_SOURCE_WINDOW_SECONDS, MAX_SOURCE_WINDOW_SECONDS);
  return {
    maxAttempts,
    windowSeconds: configuredWindowSeconds < MIN_SOURCE_WINDOW_SECONDS ? DEFAULT_SOURCE_WINDOW_SECONDS : configuredWindowSeconds,
  };
}

function withImmediateTransactionIfNeeded<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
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

/**
 * Checks whether a fixed per-device-or-source failure window is closed before
 * any expensive credential verification. This control is deliberately separate
 * from the per-(username, device) account lockout above: password spraying
 * rotates usernames, but it cannot rotate an enrolled-device or server-observed
 * source key without distinct device/network sources.
 *
 * Security semantics: only authentication failures consume the ceiling. A
 * successful login neither writes nor clears this source bucket, so legitimate
 * busy-counter sign-ons cannot self-lock, and an attacker who interleaves one
 * known-good login cannot reset spray protection. Once failures reach the
 * configured maximum, the first subsequent attempt inside the same fixed
 * window lazily closes that window and is denied before scrypt verification;
 * probes while the window is closed do not extend it.
 *
 * Owner-tunable safe bounds are read from auth_config:
 * - login.sourceMaxAttempts: positive integer, clamped to at most 30, default 20
 * - login.sourceWindowSeconds: 10..300 seconds, default 60
 */
export function checkLoginSourceAttempt(db: DatabaseSync, sourceKey: string): LoginSourceAttemptDecision {
  const normalizedSourceKey = normalizeDeviceId(sourceKey);
  return withImmediateTransactionIfNeeded(db, () => {
    const config = readSourceRateConfig(db);
    const nowMs = Date.now();
    const windowMs = config.windowSeconds * 1000;
    const row = getThrottleRow(db, LOGIN_SOURCE_THROTTLE_NAMESPACE, normalizedSourceKey);
    if (row && isLockActive(row.locked_until, nowMs)) {
      return { allowed: false, lockedUntil: row.locked_until as string, becameLocked: false };
    }

    const previousWindowStartMs = row === undefined ? Number.NaN : Date.parse(row.updated_at);
    const inCurrentWindow = row !== undefined
      && Number.isFinite(previousWindowStartMs)
      && nowMs - previousWindowStartMs < windowMs;
    if (row !== undefined && inCurrentWindow && Number(row.failed_count) >= config.maxAttempts) {
      const lockedUntil = new Date(previousWindowStartMs + windowMs).toISOString();
      upsertThrottleRow(
        db,
        LOGIN_SOURCE_THROTTLE_NAMESPACE,
        normalizedSourceKey,
        Number(row.failed_count),
        lockedUntil,
        new Date(previousWindowStartMs).toISOString(),
      );
      return { allowed: false, lockedUntil, becameLocked: true };
    }
    return { allowed: true };
  });
}

/**
 * Records one failed authentication in the source window. Successful logins
 * must never call this function; that failure-only accounting is the intended
 * anti-spray semantic documented on checkLoginSourceAttempt.
 */
export function recordLoginSourceFailure(db: DatabaseSync, sourceKey: string): void {
  const normalizedSourceKey = normalizeDeviceId(sourceKey);
  withImmediateTransactionIfNeeded(db, () => {
    const config = readSourceRateConfig(db);
    const nowMs = Date.now();
    const windowMs = config.windowSeconds * 1000;
    const row = getThrottleRow(db, LOGIN_SOURCE_THROTTLE_NAMESPACE, normalizedSourceKey);
    if (row && isLockActive(row.locked_until, nowMs)) return;

    const previousWindowStartMs = row === undefined ? Number.NaN : Date.parse(row.updated_at);
    const inCurrentWindow = row !== undefined
      && Number.isFinite(previousWindowStartMs)
      && nowMs - previousWindowStartMs < windowMs;
    const windowStartMs = inCurrentWindow ? previousWindowStartMs : nowMs;
    const failures = inCurrentWindow && row !== undefined ? Number(row.failed_count) + 1 : 1;
    upsertThrottleRow(
      db,
      LOGIN_SOURCE_THROTTLE_NAMESPACE,
      normalizedSourceKey,
      failures,
      null,
      new Date(windowStartMs).toISOString(),
    );
  });
}
