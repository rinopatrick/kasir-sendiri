import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const MAXMEM = 64 * 1024 * 1024;
const PASSWORD_MIN_LENGTH = 12;
const PIN_DEFAULT_LENGTH = 6;
const PIN_MIN_POLICY_LENGTH = 4;
const PIN_MAX_POLICY_LENGTH = 8;
const DEFAULT_MAX_FAILURES = 5;
const DEFAULT_INITIAL_LOCK_MINUTES = 5;
const MAX_LOCK_MINUTES = 60;
const LOCKOUT_ERROR_MESSAGE = 'login temporarily locked';

function assertPasswordString(password: string): void {
  if (typeof password !== 'string') throw new TypeError('password must be a string');
}

export function assertPasswordPolicy(password: string): void {
  assertPasswordString(password);
  if ([...password].length < PASSWORD_MIN_LENGTH) {
    throw new Error(`password must be at least ${PASSWORD_MIN_LENGTH} characters`);
  }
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

export function hashPassword(password: string): string {
  assertPasswordPolicy(password);
  return hashSecret(password);
}

export function verifyPassword(password: string, verifier: string): boolean {
  return verifySecret(password, verifier);
}

export function hashPin(pin: string): string {
  assertPinPolicy(pin);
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
  let lockedUntil: string | null = null;
  if (failedCount >= config.maxFailures) {
    const progressionStep = failedCount - config.maxFailures;
    const lockMinutes = Math.min(MAX_LOCK_MINUTES, config.initialLockMinutes * (2 ** progressionStep));
    lockedUntil = new Date(nowMs + lockMinutes * 60_000).toISOString();
  }

  upsertThrottleRow(db, usernameKey, deviceKey, failedCount, lockedUntil, nowIso);
  return { lockedUntil };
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
