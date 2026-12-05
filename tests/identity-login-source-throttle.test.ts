import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { consumeLoginSourceAttempt, LOGIN_SOURCE_THROTTLE_NAMESPACE } from '../src/identity/credentials.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function withDb(t: test.TestContext, work: (db: DatabaseSync) => void): void {
  const db = openDb();
  t.after(() => { db.close(); });
  work(db);
}

function setConfig(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run(key, JSON.stringify(value));
}

function throttleRow(db: DatabaseSync, key: string): { failed_count: number; locked_until: string | null; updated_at: string } {
  const row = db.prepare(`
    SELECT failed_count, locked_until, updated_at
    FROM auth_login_throttle
    WHERE username_key = ? AND device_id = ?
  `).get(LOGIN_SOURCE_THROTTLE_NAMESPACE, key) as { failed_count: number; locked_until: string | null; updated_at: string } | undefined;
  assert.ok(row, `missing source throttle row for ${key}`);
  return row;
}

test('login attempt source ceiling uses a fixed window and locked probes do not extend it', (t) => {
  withDb(t, (db) => {
    setConfig(db, 'login.sourceMaxAttempts', 2);
    setConfig(db, 'login.sourceWindowSeconds', 30);
    const key = 'device:dev-fixed-window';

    assert.deepEqual(consumeLoginSourceAttempt(db, key), { allowed: true });
    assert.deepEqual(consumeLoginSourceAttempt(db, key), { allowed: true });
    const third = consumeLoginSourceAttempt(db, key);
    assert.equal(third.allowed, false);
    if (!third.allowed) {
      assert.equal(third.becameLocked, true);
      const row = throttleRow(db, key);
      assert.equal(row.locked_until, third.lockedUntil);
      assert.equal(Date.parse(row.locked_until as string) - Date.parse(row.updated_at), 30_000);
    }

    const lockedSnapshot = throttleRow(db, key);
    const fourth = consumeLoginSourceAttempt(db, key);
    assert.equal(fourth.allowed, false);
    if (!fourth.allowed) assert.equal(fourth.becameLocked, false);
    assert.deepEqual(throttleRow(db, key), lockedSnapshot, 'probes during an active fixed window must not write or extend it');

    const expiredWindowStart = new Date(Date.now() - 31_000).toISOString();
    db.prepare('UPDATE auth_login_throttle SET updated_at = ?, locked_until = ? WHERE username_key = ? AND device_id = ?')
      .run(expiredWindowStart, expiredWindowStart, LOGIN_SOURCE_THROTTLE_NAMESPACE, key);
    assert.deepEqual(consumeLoginSourceAttempt(db, key), { allowed: true });
    assert.equal(throttleRow(db, key).failed_count, 1, 'a new fixed window resets the attempt count');
  });
});

test('login attempt ceilings are independent per device or source key', (t) => {
  withDb(t, (db) => {
    setConfig(db, 'login.sourceMaxAttempts', 1);
    assert.equal(consumeLoginSourceAttempt(db, 'device:dev-a').allowed, true);
    assert.equal(consumeLoginSourceAttempt(db, 'device:dev-b').allowed, true);
    assert.equal(consumeLoginSourceAttempt(db, 'device:dev-a').allowed, false);
    assert.equal(consumeLoginSourceAttempt(db, 'device:dev-b').allowed, false);
  });
});

test('login attempt source configuration is clamped inside safe bounds', (t) => {
  const db = openDb();
  t.after(() => { db.close(); });
  setConfig(db, 'login.sourceMaxAttempts', 100);
  setConfig(db, 'login.sourceWindowSeconds', 999);
  const key = 'remote:safe-bounds';

  for (let attempt = 0; attempt < 30; attempt += 1) {
    assert.equal(consumeLoginSourceAttempt(db, key).allowed, true, `attempt ${attempt + 1} within the hard cap should be allowed`);
  }
  const denied = consumeLoginSourceAttempt(db, key);
  assert.equal(denied.allowed, false, 'the thirty-first attempt exceeds the hard maximum of thirty');
  const row = throttleRow(db, key);
  assert.equal(Date.parse(row.locked_until as string) - Date.parse(row.updated_at), 300_000, 'window durations are capped at five minutes');

  const fallbackDb = openDb();
  t.after(() => { fallbackDb.close(); });
  setConfig(fallbackDb, 'login.sourceMaxAttempts', 0);
  setConfig(fallbackDb, 'login.sourceWindowSeconds', 1);
  const fallbackKey = 'remote:safe-defaults';
  for (let attempt = 0; attempt < 20; attempt += 1) {
    assert.equal(consumeLoginSourceAttempt(fallbackDb, fallbackKey).allowed, true, 'unsafe max-attempts config must fall back to twenty');
  }
  assert.equal(consumeLoginSourceAttempt(fallbackDb, fallbackKey).allowed, false);
  const fallbackRow = throttleRow(fallbackDb, fallbackKey);
  assert.equal(Date.parse(fallbackRow.locked_until as string) - Date.parse(fallbackRow.updated_at), 60_000, 'too-short windows fall back to the safe sixty-second default');
});
