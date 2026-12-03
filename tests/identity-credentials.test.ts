import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import {
  assertLoginAllowed,
  assertPasswordPolicy,
  assertPinPolicy,
  clearLoginFailures,
  hashPassword,
  hashPin,
  registerLoginFailure,
  verifyPassword,
  verifyPin,
} from '../src/identity/credentials.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function setConfig(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run(key, JSON.stringify(value));
}

function expireLock(db: DatabaseSync, usernameKey = 'kasir', deviceId = 'dev-1'): void {
  db.prepare('UPDATE auth_login_throttle SET locked_until = ? WHERE username_key = ? AND device_id = ?')
    .run('2000-01-01T00:00:00.000Z', usernameKey, deviceId);
}

function assertLockDuration(lockedUntil: string | null, expectedMinutes: number, toleranceMs = 1500): void {
  assert.ok(lockedUntil, 'expected lockout timestamp');
  const remainingMs = Date.parse(lockedUntil) - Date.now();
  assert.ok(
    remainingMs > expectedMinutes * 60_000 - toleranceMs,
    `lock remaining ${remainingMs}ms should be close to ${expectedMinutes} minutes`,
  );
  assert.ok(
    remainingMs <= expectedMinutes * 60_000,
    `lock remaining ${remainingMs}ms must not exceed ${expectedMinutes} minutes`,
  );
}

test('password verifier is exact versioned salted scrypt format and never stores plaintext', () => {
  const password = 'correct horse battery staple';
  const verifier = hashPassword(password);

  assert.match(verifier, /^scrypt\$v1\$32768\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
  assert.equal(verifier.includes(password), false);
  assert.equal(verifier.includes('correct horse'), false);
  assert.equal(verifyPassword(password, verifier), true);
  assert.equal(verifyPassword('wrong password!!!', verifier), false);
  assert.notEqual(hashPassword(password), verifier, 'random salt must produce a different verifier each time');
});

test('password policy requires twelve characters without forced character classes', () => {
  assert.throws(() => assertPasswordPolicy('only-eleven'), /12|twelve|minimum/i);
  assert.throws(() => assertPasswordPolicy(''), /12|twelve|minimum/i);
  assert.doesNotThrow(() => assertPasswordPolicy('aaaaaaaaaaaa'));
  assert.doesNotThrow(() => assertPasswordPolicy('correct horse battery staple'));
  assert.doesNotThrow(() => assertPasswordPolicy('123456789012'));
});

test('password verification rejects malformed unknown downgraded and wrong-length verifiers as false', () => {
  const password = 'correct horse battery staple';
  const verifier = hashPassword(password);
  const parts = verifier.split('$');
  const malformed = [
    '',
    'not-a-verifier',
    verifier.replace('scrypt$v1', 'scrypt$v0'),
    verifier.replace('scrypt$v1', 'bcrypt$v1'),
    verifier.replace('$32768$', '$16384$'),
    verifier.replace('$32768$', '$65536$'),
    verifier.replace('$8$1$', '$4$1$'),
    verifier.replace('$8$1$', '$8$2$'),
    `${verifier}$extra`,
    parts.slice(0, -1).join('$'),
    verifier.replace(parts[5], `${parts[5]}!`),
    verifier.replace(parts[6], `${parts[6]}!`),
    verifier.replace(parts[5], parts[5].slice(0, -1)),
    verifier.replace(parts[6], parts[6].slice(0, -1)),
    verifier.replace(parts[6], `${parts[6]}A`),
  ];

  for (const candidate of malformed) {
    assert.equal(verifyPassword(password, candidate), false, `malformed verifier should fail closed: ${candidate}`);
  }

  const wrongKey = `${parts.slice(0, -1).join('$')}$${'A'.repeat(43)}`;
  assert.doesNotThrow(() => verifyPassword(password, wrongKey));
  assert.equal(verifyPassword(password, wrongKey), false, 'same-length wrong key must return false through the timing-safe comparison path');
});

test('pin verifier uses the same versioned format rejects wrong pin and never stores plaintext', () => {
  const pin = '123456';
  const verifier = hashPin(pin);

  assert.match(verifier, /^scrypt\$v1\$32768\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
  assert.equal(verifier.includes(pin), false);
  assert.equal(verifyPin(pin, verifier), true);
  assert.equal(verifyPin('000000', verifier), false);
  assert.equal(verifyPin('12345', verifier), false);
  assert.equal(verifyPin(pin, 'malformed'), false);
});

test('pin policy defaults to exactly six digits and supports integer lengths four through eight', () => {
  assert.doesNotThrow(() => assertPinPolicy('123456'));
  assert.throws(() => assertPinPolicy('12345'), /exactly 6|6 digit/i);
  assert.throws(() => assertPinPolicy('1234567'), /exactly 6|6 digit/i);
  assert.throws(() => assertPinPolicy('12345a'), /digits/i);
  assert.throws(() => assertPinPolicy('１２３４５６'), /digits/i, 'Unicode digits are not ASCII PIN digits');

  for (const length of [4, 5, 6, 7, 8]) {
    assert.doesNotThrow(() => assertPinPolicy('1'.repeat(length), length));
    assert.throws(() => assertPinPolicy('1'.repeat(length - 1), length), /digit/i);
    assert.throws(() => assertPinPolicy('1'.repeat(length + 1), length), /digit/i);
  }
});

test('pin policy rejects non-integer or out-of-range length policies before validation', () => {
  for (const lengthPolicy of [3, 9, 4.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => assertPinPolicy('1234', lengthPolicy), /length policy|4.*8|integer/i);
  }
});

test('login throttle normalizes username case whitespace and Unicode compatibility into one row', () => {
  const db = openDb();
  const variants = ['caf\u00e9', ' CAF\u00c9 ', 'CAFE\u0301'];
  for (let index = 0; index < 5; index += 1) {
    registerLoginFailure(db, variants[index % variants.length], 'dev-1');
  }

  const rows = db.prepare('SELECT username_key, device_id, failed_count FROM auth_login_throttle').all() as Array<{ username_key: string; device_id: string; failed_count: number }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].username_key, 'caf\u00e9');
  assert.equal(rows[0].device_id, 'dev-1');
  assert.equal(rows[0].failed_count, 5);
  for (const username of variants) assert.throws(() => assertLoginAllowed(db, username, 'dev-1'), /locked/i);
});

test('login throttle validates non-empty normalized username and device id', () => {
  const db = openDb();
  for (const username of ['', '   ']) {
    assert.throws(() => registerLoginFailure(db, username, 'dev-1'), /username|non-empty|invalid/i);
    assert.throws(() => assertLoginAllowed(db, username, 'dev-1'), /username|non-empty|invalid/i);
    assert.throws(() => clearLoginFailures(db, username, 'dev-1'), /username|non-empty|invalid/i);
  }
  for (const deviceId of ['', '   ']) {
    assert.throws(() => registerLoginFailure(db, 'kasir', deviceId), /device|non-empty|invalid/i);
    assert.throws(() => assertLoginAllowed(db, 'kasir', deviceId), /device|non-empty|invalid/i);
    assert.throws(() => clearLoginFailures(db, 'kasir', deviceId), /device|non-empty|invalid/i);
  }
  assert.throws(() => registerLoginFailure(db, null as unknown as string, 'dev-1'), /username|invalid/i);
  assert.throws(() => registerLoginFailure(db, 'kasir', null as unknown as string), /device|invalid/i);
});

test('default fifth failure locks and failures during an active lock do not extend it', () => {
  const db = openDb();
  for (let index = 0; index < 4; index += 1) {
    assert.equal(registerLoginFailure(db, 'kasir', 'dev-1').lockedUntil, null);
    assert.doesNotThrow(() => assertLoginAllowed(db, 'kasir', 'dev-1'));
  }

  const fifth = registerLoginFailure(db, 'kasir', 'dev-1');
  assert.notEqual(fifth.lockedUntil, null);
  assertLockDuration(fifth.lockedUntil, 5);
  assert.throws(() => assertLoginAllowed(db, 'kasir', 'dev-1'), /locked/i);

  const active = registerLoginFailure(db, 'kasir', 'dev-1');
  assert.equal(active.lockedUntil, fifth.lockedUntil, 'active lock timestamp must not be extended or amplified');
  const row = db.prepare('SELECT failed_count, locked_until FROM auth_login_throttle WHERE username_key = ? AND device_id = ?')
    .get('kasir', 'dev-1') as { failed_count: number; locked_until: string };
  assert.equal(row.failed_count, 5, 'failure while locked must not amplify later progression');
  assert.equal(row.locked_until, fifth.lockedUntil);
});

test('expired locks double deterministically through the progression and cap at sixty minutes', () => {
  const db = openDb();
  for (let index = 0; index < 5; index += 1) registerLoginFailure(db, 'kasir', 'dev-1');

  for (const expectedMinutes of [10, 20, 40, 60, 60]) {
    expireLock(db);
    const result = registerLoginFailure(db, 'kasir', 'dev-1');
    assertLockDuration(result.lockedUntil, expectedMinutes);
    assert.throws(() => assertLoginAllowed(db, 'kasir', 'dev-1'), /locked/i);
  }
});

test('clearLoginFailures resets the row permits login and restarts progression', () => {
  const db = openDb();
  for (let index = 0; index < 5; index += 1) registerLoginFailure(db, 'kasir', 'dev-1');
  assert.throws(() => assertLoginAllowed(db, 'kasir', 'dev-1'), /locked/i);

  clearLoginFailures(db, ' KASIR ', 'dev-1');
  assert.doesNotThrow(() => assertLoginAllowed(db, 'kasir', 'dev-1'));
  const count = db.prepare('SELECT COUNT(*) AS count FROM auth_login_throttle').get() as { count: number };
  assert.equal(count.count, 0);

  for (let index = 0; index < 4; index += 1) assert.equal(registerLoginFailure(db, 'kasir', 'dev-1').lockedUntil, null);
  const fifth = registerLoginFailure(db, 'kasir', 'dev-1');
  assertLockDuration(fifth.lockedUntil, 5, 2000);
});

test('valid auth_config values alter failure threshold and initial lock minutes', () => {
  const db = openDb();
  setConfig(db, 'login.maxFailures', 2);
  setConfig(db, 'login.initialLockMinutes', 1);

  assert.equal(registerLoginFailure(db, 'kasir', 'dev-1').lockedUntil, null);
  const second = registerLoginFailure(db, 'kasir', 'dev-1');
  assertLockDuration(second.lockedUntil, 1);

  expireLock(db);
  const third = registerLoginFailure(db, 'kasir', 'dev-1');
  assertLockDuration(third.lockedUntil, 2);
});

test('unsafe auth_config values fall back safely and excessive initial lock clamps to cap', () => {
  for (const fixture of [
    { maxFailures: 0, initialLockMinutes: 0 },
    { maxFailures: -1, initialLockMinutes: -5 },
    { maxFailures: 2.5, initialLockMinutes: 1.5 },
    { maxFailures: '2', initialLockMinutes: '1' },
    { maxFailures: null, initialLockMinutes: null },
  ]) {
    const db = openDb();
    setConfig(db, 'login.maxFailures', fixture.maxFailures);
    setConfig(db, 'login.initialLockMinutes', fixture.initialLockMinutes);
    for (let index = 0; index < 4; index += 1) assert.equal(registerLoginFailure(db, 'kasir', 'dev-1').lockedUntil, null);
    const fifth = registerLoginFailure(db, 'kasir', 'dev-1');
    assertLockDuration(fifth.lockedUntil, 5, 2000);
  }

  const db = openDb();
  setConfig(db, 'login.maxFailures', 1);
  setConfig(db, 'login.initialLockMinutes', 120);
  const locked = registerLoginFailure(db, 'kasir', 'dev-1');
  assertLockDuration(locked.lockedUntil, 60, 2000);
});

test('lockout error is generic and helpers never need to query auth_users', () => {
  const db = openDb();
  assert.doesNotThrow(() => assertLoginAllowed(db, 'definitely-not-a-user', 'dev-1'));
  for (let index = 0; index < 5; index += 1) registerLoginFailure(db, 'definitely-not-a-user', 'dev-1');

  let error: unknown;
  try {
    assertLoginAllowed(db, 'definitely-not-a-user', 'dev-1');
  } catch (caught) {
    error = caught;
  }
  assert.ok(error instanceof Error);
  assert.equal(error.message, 'login temporarily locked');
  assert.equal(error.message.includes('definitely-not-a-user'), false);
});
