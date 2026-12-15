import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword, hashPin, verifyPassword, verifyPin } from '../src/identity/credentials.ts';
import {
  bumpUserAuthVersion,
  loginWithPassword,
  loginWithPin,
  logout,
  resolveSession,
  revokeUserSessions,
  rotateSession,
} from '../src/identity/session-service.ts';
import * as sessionServiceInternals from '../src/identity/session-service.ts';
import type { DeviceType } from '../src/identity/types.ts';

const PASSWORD = 'correct horse battery staple';
const PIN = '123456';
const PASSWORD_VERIFIER = hashPassword(PASSWORD);
const PIN_VERIFIER = hashPin(PIN);
const COUNTER_SECRET = 'c'.repeat(43);
const BACKOFFICE_SECRET = 'b'.repeat(43);
const OTHER_SECRET = 'x'.repeat(43);

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')");
  seedIdentityRoles(db);
  return db;
}

function setConfig(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run(key, JSON.stringify(value));
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `role ${key} missing`);
  return row.id;
}

function insertUser(
  db: DatabaseSync,
  options: {
    id?: string;
    username?: string;
    roleKey?: 'owner' | 'cashier' | null;
    pinEnabled?: boolean;
    status?: 'active' | 'disabled' | 'suspended';
  } = {},
): { id: string; username: string } {
  const id = options.id ?? 'user-owner';
  const username = options.username ?? 'owner';
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, location_scope_mode, auth_version)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'all', 1)
  `).run(
    id,
    username,
    `User ${username}`,
    options.status ?? 'active',
    PASSWORD_VERIFIER,
    options.pinEnabled ? PIN_VERIFIER : null,
    options.pinEnabled ? 1 : 0,
  );
  if (options.roleKey) {
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
      .run(id, roleId(db, options.roleKey), id);
  }
  return { id, username };
}

function insertDevice(
  db: DatabaseSync,
  options: {
    id?: string;
    secret?: string;
    type?: DeviceType;
    locationId?: number | null;
    status?: 'active' | 'revoked';
    enrolledBy?: string | null;
  } = {},
): { id: string; secret: string } {
  const id = options.id ?? 'dev-counter';
  const secret = options.secret ?? COUNTER_SECRET;
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    `Device ${id}`,
    options.type ?? 'counter',
    options.locationId === undefined ? 1 : options.locationId,
    options.status ?? 'active',
    sha256Hex(secret),
    options.enrolledBy ?? null,
  );
  return { id, secret };
}

function seedPasswordFixture(db: DatabaseSync): { userId: string; username: string; deviceId: string; deviceSecret: string } {
  const user = insertUser(db, { roleKey: 'owner' });
  const device = insertDevice(db, { enrolledBy: user.id });
  return { userId: user.id, username: user.username, deviceId: device.id, deviceSecret: device.secret };
}

function seedPinFixture(
  db: DatabaseSync,
  options: {
    roleKey?: 'owner' | 'cashier' | null;
    pinEnabled?: boolean;
    deviceType?: DeviceType;
    deviceSecret?: string;
    locationId?: number | null;
  } = {},
): { userId: string; username: string; deviceId: string; deviceSecret: string } {
  const user = insertUser(db, {
    id: 'user-cashier',
    username: 'cashier',
    roleKey: options.roleKey === undefined ? 'cashier' : options.roleKey,
    pinEnabled: options.pinEnabled ?? true,
  });
  const device = insertDevice(db, {
    id: 'dev-pin',
    secret: options.deviceSecret ?? COUNTER_SECRET,
    type: options.deviceType ?? 'counter',
    locationId: options.locationId === undefined ? 1 : options.locationId,
    enrolledBy: user.id,
  });
  return { userId: user.id, username: user.username, deviceId: device.id, deviceSecret: device.secret };
}

interface SessionRow {
  id: string;
  user_id: string;
  device_id: string;
  token_hash: string;
  csrf_hash: string;
  auth_version: number;
  is_remote: number;
  credential_kind: 'password' | 'pin';
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  idle_expires_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
}

function sessionRow(db: DatabaseSync, sessionId: string): SessionRow {
  const row = db.prepare(`
    SELECT id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, created_at, last_seen_at, expires_at, idle_expires_at, revoked_at, revocation_reason
    FROM auth_sessions
    WHERE id = ?
  `).get(sessionId) as SessionRow | undefined;
  assert.ok(row, `session ${sessionId} missing`);
  return row;
}

function minuteMs(minutes: number): number {
  return minutes * 60_000;
}

test('password login creates opaque hashed session bound to device and resolve returns actor context', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);

  const issued = loginWithPassword(db, {
    username: fixture.username,
    password: PASSWORD,
    deviceSecret: fixture.deviceSecret,
    isRemote: false,
  });
  assert.match(issued.sessionId, /^ses_[0-9a-f-]{36}$/);
  assert.match(issued.sessionToken, /^[A-Za-z0-9_-]{43}$/);
  assert.match(issued.csrfToken, /^[0-9a-f]{64}$/);
  assert.equal(issued.csrfToken, sha256Hex(`${issued.sessionToken}:csrf`));
  assert.equal(issued.userId, fixture.userId);
  assert.equal(issued.deviceId, fixture.deviceId);
  assert.equal(issued.isRemote, false);

  const row = sessionRow(db, issued.sessionId);
  assert.equal(row.token_hash, sha256Hex(issued.sessionToken));
  assert.equal(row.csrf_hash, sha256Hex(issued.csrfToken));
  assert.notEqual(row.token_hash, issued.sessionToken);
  assert.notEqual(row.csrf_hash, issued.csrfToken);
  assert.equal(row.token_hash.includes(issued.sessionToken), false);
  assert.equal(row.csrf_hash.includes(issued.csrfToken), false);
  assert.equal(row.credential_kind, 'password');
  assert.equal(Object.values(issued).includes(fixture.deviceSecret), false);
  assert.equal(row.token_hash.includes(fixture.deviceSecret), false);

  const actor = resolveSession(db, issued.sessionToken, fixture.deviceSecret);
  assert.equal(actor.userId, fixture.userId);
  assert.equal(actor.username, fixture.username);
  assert.equal(actor.displayName, 'User owner');
  assert.equal(actor.sessionId, issued.sessionId);
  assert.equal(actor.deviceId, fixture.deviceId);
  assert.equal(actor.deviceType, 'counter');
  assert.equal(actor.locationId, 1);
  assert.deepEqual(actor.roles, ['owner']);
  assert.equal(actor.isRemote, false);
  assert.equal(actor.authVersion, 1);
  assert.equal(actor.credentialKind, 'password');
});

test('password credential failures use one generic error throttle then lock correct password', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);
  setConfig(db, 'login.maxFailures', 2);

  let firstError: unknown;
  try {
    loginWithPassword(db, { username: fixture.username, password: 'wrong password', deviceSecret: fixture.deviceSecret, isRemote: false });
  } catch (error) {
    firstError = error;
  }
  assert.ok(firstError instanceof Error);
  assert.equal(firstError.message, 'invalid credentials');
  assert.equal(firstError.message.includes(fixture.username), false);

  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: 'wrong password', deviceSecret: fixture.deviceSecret, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false }),
    /login temporarily locked/i,
  );

  const throttle = db.prepare('SELECT failed_count, locked_until FROM auth_login_throttle WHERE username_key = ? AND device_id = ?')
    .get(fixture.username, fixture.deviceId) as { failed_count: number; locked_until: string | null };
  assert.equal(throttle.failed_count, 2);
  assert.ok(throttle.locked_until !== null);
});

test('unknown reused revoked duplicate or inactive device secrets fail closed with generic error', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);

  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: OTHER_SECRET, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM auth_sessions').get() as { count: number }).count, 0);

  insertDevice(db, { id: 'dev-duplicate', secret: fixture.deviceSecret, type: 'counter', locationId: 1 });
  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
  db.prepare("UPDATE auth_devices SET status = 'revoked' WHERE id = ?").run('dev-duplicate');
  const validAgain = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });
  assert.ok(validAgain.sessionId);

  db.prepare("UPDATE auth_devices SET status = 'revoked' WHERE id = ?").run(fixture.deviceId);
  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
});

test('credential shape validation failure is throttled only after device resolution', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);

  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: '', deviceSecret: fixture.deviceSecret, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
  const throttle = db.prepare('SELECT failed_count FROM auth_login_throttle WHERE username_key = ? AND device_id = ?')
    .get(fixture.username, fixture.deviceId) as { failed_count: number } | undefined;
  assert.equal(throttle?.failed_count, 1);

  assert.throws(
    () => loginWithPassword(db, { username: fixture.username, password: '', deviceSecret: OTHER_SECRET, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
  const unchanged = db.prepare('SELECT failed_count FROM auth_login_throttle WHERE username_key = ? AND device_id = ?')
    .get(fixture.username, fixture.deviceId) as { failed_count: number };
  assert.equal(unchanged.failed_count, 1);
});

test('PIN login succeeds only for enabled cashier pin on local counter with sale.create permission', () => {
  const db = openDb();
  const fixture = seedPinFixture(db);

  const issued = loginWithPin(db, { username: fixture.username, pin: PIN, deviceSecret: fixture.deviceSecret, isRemote: false });
  assert.ok(issued.sessionToken);
  assert.equal(issued.isRemote, false);
  assert.equal(sessionRow(db, issued.sessionId).credential_kind, 'pin');
  const actor = resolveSession(db, issued.sessionToken, fixture.deviceSecret);
  assert.equal(actor.credentialKind, 'pin');
  assert.equal(actor.username, 'cashier');
  assert.deepEqual(actor.roles, ['cashier']);
  assert.equal(actor.deviceType, 'counter');
  assert.equal(actor.locationId, 1);
});

test('PIN login rejects global disable user disable wrong pin remote backoffice and non-POS user generically', () => {
  const scenarios = [
    {
      name: 'global disabled',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db);
        setConfig(db, 'pin.enabled', false);
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
    {
      name: 'malformed global pin config',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db);
        db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
          .run('pin.enabled', 'not-json');
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
    {
      name: 'missing global pin config',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db);
        db.prepare('DELETE FROM auth_config WHERE key = ?').run('pin.enabled');
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
    {
      name: 'user pin disabled',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db, { pinEnabled: false });
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
    {
      name: 'wrong pin',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db);
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: '000000', isRemote: false };
      },
    },
    {
      name: 'remote session',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db);
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: true };
      },
    },
    {
      name: 'backoffice device even for owner',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db, { roleKey: 'owner', deviceType: 'backoffice', deviceSecret: BACKOFFICE_SECRET });
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
    {
      name: 'counter device without location binding',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db, { locationId: null });
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
    {
      name: 'user without sale.create',
      setup(db: DatabaseSync): { username: string; deviceSecret: string; pin: string; isRemote: boolean } {
        const fixture = seedPinFixture(db, { roleKey: null });
        return { username: fixture.username, deviceSecret: fixture.deviceSecret, pin: PIN, isRemote: false };
      },
    },
  ];

  for (const scenario of scenarios) {
    const db = openDb();
    const input = scenario.setup(db);
    assert.throws(
      () => loginWithPin(db, input),
      (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
      scenario.name,
    );
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM auth_sessions').get() as { count: number }).count, 0, scenario.name);
  }
});

test('PIN login enforces selected POS location scope at the counter location', () => {
  const deniedDb = openDb();
  const deniedFixture = seedPinFixture(deniedDb);
  deniedDb.prepare("UPDATE auth_users SET location_scope_mode = 'selected' WHERE id = ?").run(deniedFixture.userId);
  deniedDb.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(deniedFixture.userId, 2);
  assert.throws(
    () => loginWithPin(deniedDb, { username: deniedFixture.username, pin: PIN, deviceSecret: deniedFixture.deviceSecret, isRemote: false }),
    (error: unknown) => error instanceof Error && error.message === 'invalid credentials',
  );
  assert.equal((deniedDb.prepare('SELECT COUNT(*) AS count FROM auth_sessions').get() as { count: number }).count, 0);

  const allowedDb = openDb();
  const allowedFixture = seedPinFixture(allowedDb);
  allowedDb.prepare("UPDATE auth_users SET location_scope_mode = 'selected' WHERE id = ?").run(allowedFixture.userId);
  allowedDb.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(allowedFixture.userId, 1);
  const issued = loginWithPin(allowedDb, { username: allowedFixture.username, pin: PIN, deviceSecret: allowedFixture.deviceSecret, isRemote: false });
  assert.ok(issued.sessionToken);
});

test('successful resolve rolls idle expiry and last_seen together without changing absolute expiry', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);
  const issued = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });
  const original = sessionRow(db, issued.sessionId);
  db.prepare('UPDATE auth_sessions SET last_seen_at = ?, idle_expires_at = ? WHERE id = ?')
    .run('2000-01-01T00:00:00.000Z', '9999-12-31T00:00:00.000Z', issued.sessionId);

  const beforeResolveMs = Date.now();
  resolveSession(db, issued.sessionToken, fixture.deviceSecret);
  const afterResolveMs = Date.now();
  const updated = sessionRow(db, issued.sessionId);
  assert.notEqual(updated.last_seen_at, '2000-01-01T00:00:00.000Z');
  assert.equal(Date.parse(updated.idle_expires_at) - Date.parse(updated.last_seen_at), minuteMs(30));
  assert.equal(updated.expires_at, original.expires_at);
  assert.ok(Date.parse(updated.last_seen_at) >= beforeResolveMs);
  assert.ok(Date.parse(updated.last_seen_at) <= afterResolveMs);
});

test('absolute or idle expiry fails generically and does not extend session state', () => {
  for (const field of ['expires_at', 'idle_expires_at'] as const) {
    const db = openDb();
    const fixture = seedPasswordFixture(db);
    const issued = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });
    const before = sessionRow(db, issued.sessionId);
    db.prepare(`UPDATE auth_sessions SET ${field} = ? WHERE id = ?`).run('2000-01-01T00:00:00.000Z', issued.sessionId);

    assert.throws(
      () => resolveSession(db, issued.sessionToken, fixture.deviceSecret),
      (error: unknown) => error instanceof Error && error.message === 'invalid session',
    );
    const after = sessionRow(db, issued.sessionId);
    assert.equal(after.last_seen_at, before.last_seen_at);
    assert.equal(after.idle_expires_at, field === 'idle_expires_at' ? '2000-01-01T00:00:00.000Z' : before.idle_expires_at);
  }
});

test('wrong device binding disabled user and revoked device fail without extending idle', () => {
  const scenarios = [
    {
      name: 'wrong device secret',
      mutate(_db: DatabaseSync): string { return OTHER_SECRET; },
    },
    {
      name: 'disabled user',
      mutate(db: DatabaseSync): string {
        db.prepare("UPDATE auth_users SET status = 'disabled' WHERE id = 'user-owner'").run();
        return COUNTER_SECRET;
      },
    },
    {
      name: 'revoked device',
      mutate(db: DatabaseSync): string {
        db.prepare("UPDATE auth_devices SET status = 'revoked' WHERE id = 'dev-counter'").run();
        return COUNTER_SECRET;
      },
    },
  ];

  for (const scenario of scenarios) {
    const db = openDb();
    const fixture = seedPasswordFixture(db);
    const issued = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });
    const before = sessionRow(db, issued.sessionId);
    const secretToUse = scenario.mutate(db);
    assert.throws(
      () => resolveSession(db, issued.sessionToken, secretToUse),
      (error: unknown) => error instanceof Error && error.message === 'invalid session',
      scenario.name,
    );
    const after = sessionRow(db, issued.sessionId);
    assert.equal(after.last_seen_at, before.last_seen_at, scenario.name);
    assert.equal(after.idle_expires_at, before.idle_expires_at, scenario.name);
  }
});

test('logout revokes active session idempotently', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);
  const issued = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });

  logout(db, issued.sessionId);
  assert.throws(
    () => resolveSession(db, issued.sessionToken, fixture.deviceSecret),
    (error: unknown) => error instanceof Error && error.message === 'invalid session',
  );
  const row = sessionRow(db, issued.sessionId);
  assert.ok(row.revoked_at !== null);
  assert.equal(row.revocation_reason, 'logout');
  assert.doesNotThrow(() => logout(db, issued.sessionId));
});

test('revokeUserSessions revokes all active sessions for user with reason', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);
  const first = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });
  const second = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });

  revokeUserSessions(db, fixture.userId, 'password changed');
  for (const issued of [first, second]) {
    const row = sessionRow(db, issued.sessionId);
    assert.ok(row.revoked_at !== null);
    assert.equal(row.revocation_reason, 'password changed');
    assert.throws(
      () => resolveSession(db, issued.sessionToken, fixture.deviceSecret),
      (error: unknown) => error instanceof Error && error.message === 'invalid session',
    );
  }
});

test('bumpUserAuthVersion increments atomically and invalidates existing session', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);
  const issued = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });

  bumpUserAuthVersion(db, fixture.userId);
  const user = db.prepare('SELECT auth_version FROM auth_users WHERE id = ?').get(fixture.userId) as { auth_version: number };
  assert.equal(user.auth_version, 2);
  assert.throws(
    () => resolveSession(db, issued.sessionToken, fixture.deviceSecret),
    (error: unknown) => error instanceof Error && error.message === 'invalid session',
  );
  assert.throws(() => bumpUserAuthVersion(db, 'missing-user'), /user/i);
});

test('rotateSession revokes old token and issues fresh working token csrf and expiry', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);
  const original = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });

  const rotated = rotateSession(db, original.sessionId);
  assert.notEqual(rotated.sessionId, original.sessionId);
  assert.notEqual(rotated.sessionToken, original.sessionToken);
  assert.notEqual(rotated.csrfToken, original.csrfToken);
  assert.equal(rotated.userId, original.userId);
  assert.equal(rotated.deviceId, original.deviceId);
  assert.equal(rotated.isRemote, original.isRemote);

  const oldRow = sessionRow(db, original.sessionId);
  assert.ok(oldRow.revoked_at !== null);
  assert.equal(oldRow.revocation_reason, 'rotated');
  assert.throws(
    () => resolveSession(db, original.sessionToken, fixture.deviceSecret),
    (error: unknown) => error instanceof Error && error.message === 'invalid session',
  );

  const actor = resolveSession(db, rotated.sessionToken, fixture.deviceSecret);
  assert.equal(actor.sessionId, rotated.sessionId);
  assert.equal(actor.credentialKind, 'password');
  const newRow = sessionRow(db, rotated.sessionId);
  assert.equal(newRow.credential_kind, 'password');
  assert.equal(newRow.token_hash, sha256Hex(rotated.sessionToken));
  assert.equal(newRow.csrf_hash, sha256Hex(rotated.csrfToken));
  assert.equal(Date.parse(newRow.expires_at) - Date.parse(newRow.created_at), minuteMs(720));
  assert.equal(Date.parse(newRow.idle_expires_at) - Date.parse(newRow.last_seen_at), minuteMs(30));
});

test('rotateSession preserves PIN credential kind', () => {
  const db = openDb();
  const fixture = seedPinFixture(db);
  const original = loginWithPin(db, { username: fixture.username, pin: PIN, deviceSecret: fixture.deviceSecret, isRemote: false });

  const rotated = rotateSession(db, original.sessionId);
  assert.equal(sessionRow(db, original.sessionId).credential_kind, 'pin');
  assert.equal(sessionRow(db, rotated.sessionId).credential_kind, 'pin');
  assert.equal(resolveSession(db, rotated.sessionToken, fixture.deviceSecret).credentialKind, 'pin');
});

test('process-local dummy login verifiers are valid random scrypt material without plaintext credentials', () => {
  const material = sessionServiceInternals.getLoginDummyVerifierMaterialForTesting?.();
  assert.ok(material, 'dummy verifier testing material must be exposed');
  assert.notEqual(material.passwordVerifier, material.pinVerifier);
  const verifierPattern = /^scrypt\$v1\$32768\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/;
  const passwordParts = material.passwordVerifier.match(verifierPattern);
  const pinParts = material.pinVerifier.match(verifierPattern);
  assert.ok(passwordParts, 'password dummy must use the canonical scrypt verifier format');
  assert.ok(pinParts, 'PIN dummy must use the canonical scrypt verifier format');
  assert.notEqual(passwordParts[1], pinParts[1], 'dummy salts must be independent random material');
  assert.notEqual(passwordParts[2], pinParts[2], 'dummy keys must be independent random material');
  assert.equal(material.passwordVerifier.includes(PASSWORD), false);
  assert.equal(material.pinVerifier.includes(PIN), false);
  assert.equal(verifyPassword(PASSWORD, material.passwordVerifier), false);
  assert.equal(verifyPin(PIN, material.pinVerifier), false);
});

test('unknown inactive and verifier-missing users retain generic login failures after valid device resolution', () => {
  for (const scenario of [
    { kind: 'password', username: 'missing-user', status: undefined },
    { kind: 'password', username: 'owner', status: 'disabled' },
    { kind: 'pin', username: 'missing-user', status: undefined },
    { kind: 'pin', username: 'cashier', status: 'disabled' },
    { kind: 'pin', username: 'cashier', status: 'active', disableUserPin: true },
  ] as const) {
    const db = openDb();
    const device = insertDevice(db);
    if (scenario.status !== undefined) {
      if (scenario.kind === 'password') insertUser(db, { roleKey: 'owner', status: scenario.status });
      else insertUser(db, { id: 'user-cashier', username: 'cashier', roleKey: 'cashier', status: scenario.status, pinEnabled: scenario.disableUserPin !== true });
    }

    const input = { username: scenario.username, deviceSecret: device.secret, isRemote: false };
    const invoke = scenario.kind === 'password'
      ? () => loginWithPassword(db, { ...input, password: PASSWORD })
      : () => loginWithPin(db, { ...input, pin: PIN });
    assert.throws(invoke, (error: unknown) => error instanceof Error && error.message === 'invalid credentials', `${scenario.kind} ${scenario.status ?? 'missing'}`);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM auth_sessions').get() as { count: number }).count, 0);
  }
});

test('local and remote sessions use distinct bounded expiry policies', () => {
  const db = openDb();
  const fixture = seedPasswordFixture(db);

  const local = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: false });
  const remote = loginWithPassword(db, { username: fixture.username, password: PASSWORD, deviceSecret: fixture.deviceSecret, isRemote: true });
  const localRow = sessionRow(db, local.sessionId);
  const remoteRow = sessionRow(db, remote.sessionId);
  assert.equal(Date.parse(localRow.expires_at) - Date.parse(localRow.created_at), minuteMs(720));
  assert.equal(Date.parse(localRow.idle_expires_at) - Date.parse(localRow.last_seen_at), minuteMs(30));
  assert.equal(Date.parse(remoteRow.expires_at) - Date.parse(remoteRow.created_at), minuteMs(480));
  assert.equal(Date.parse(remoteRow.idle_expires_at) - Date.parse(remoteRow.last_seen_at), minuteMs(15));
});

test('positive session config applies within hard bounds and unsafe values fall back', () => {
  const customDb = openDb();
  const customFixture = seedPasswordFixture(customDb);
  setConfig(customDb, 'session.counter.absoluteMinutes', 1000);
  setConfig(customDb, 'session.counter.idleMinutes', 200);
  setConfig(customDb, 'session.remoteAdmin.absoluteMinutes', 600);
  setConfig(customDb, 'session.remoteAdmin.idleMinutes', 60);
  const customLocal = loginWithPassword(customDb, { username: customFixture.username, password: PASSWORD, deviceSecret: customFixture.deviceSecret, isRemote: false });
  const customRemote = loginWithPassword(customDb, { username: customFixture.username, password: PASSWORD, deviceSecret: customFixture.deviceSecret, isRemote: true });
  assert.equal(Date.parse(sessionRow(customDb, customLocal.sessionId).expires_at) - Date.parse(sessionRow(customDb, customLocal.sessionId).created_at), minuteMs(1000));
  assert.equal(Date.parse(sessionRow(customDb, customLocal.sessionId).idle_expires_at) - Date.parse(sessionRow(customDb, customLocal.sessionId).last_seen_at), minuteMs(200));
  assert.equal(Date.parse(sessionRow(customDb, customRemote.sessionId).expires_at) - Date.parse(sessionRow(customDb, customRemote.sessionId).created_at), minuteMs(600));
  assert.equal(Date.parse(sessionRow(customDb, customRemote.sessionId).idle_expires_at) - Date.parse(sessionRow(customDb, customRemote.sessionId).last_seen_at), minuteMs(60));

  const unsafeDb = openDb();
  const unsafeFixture = seedPasswordFixture(unsafeDb);
  setConfig(unsafeDb, 'session.counter.absoluteMinutes', 1441);
  setConfig(unsafeDb, 'session.counter.idleMinutes', 241);
  setConfig(unsafeDb, 'session.remoteAdmin.absoluteMinutes', 0);
  setConfig(unsafeDb, 'session.remoteAdmin.idleMinutes', -1);
  const unsafeLocal = loginWithPassword(unsafeDb, { username: unsafeFixture.username, password: PASSWORD, deviceSecret: unsafeFixture.deviceSecret, isRemote: false });
  const unsafeRemote = loginWithPassword(unsafeDb, { username: unsafeFixture.username, password: PASSWORD, deviceSecret: unsafeFixture.deviceSecret, isRemote: true });
  assert.equal(Date.parse(sessionRow(unsafeDb, unsafeLocal.sessionId).expires_at) - Date.parse(sessionRow(unsafeDb, unsafeLocal.sessionId).created_at), minuteMs(720));
  assert.equal(Date.parse(sessionRow(unsafeDb, unsafeLocal.sessionId).idle_expires_at) - Date.parse(sessionRow(unsafeDb, unsafeLocal.sessionId).last_seen_at), minuteMs(30));
  assert.equal(Date.parse(sessionRow(unsafeDb, unsafeRemote.sessionId).expires_at) - Date.parse(sessionRow(unsafeDb, unsafeRemote.sessionId).created_at), minuteMs(480));
  assert.equal(Date.parse(sessionRow(unsafeDb, unsafeRemote.sessionId).idle_expires_at) - Date.parse(sessionRow(unsafeDb, unsafeRemote.sessionId).last_seen_at), minuteMs(15));
});
