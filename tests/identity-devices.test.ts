import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import {
  consumeDeviceEnrollment,
  createDeviceEnrollment,
  revokeDevice,
} from '../src/identity/device-service.ts';
import type { ActorContext, DeviceType } from '../src/identity/types.ts';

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

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `role ${key} missing`);
  return row.id;
}

function insertUser(
  db: DatabaseSync,
  id: string,
  username: string,
  roleKey: 'owner' | 'admin' | 'cashier',
  options: { scopeMode?: 'all' | 'selected' } = {},
): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', 'test-verifier', ?, 1)
  `).run(id, username, `User ${username}`, options.scopeMode ?? 'all');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(id, roleId(db, roleKey), id);
}

function insertActorDeviceAndSession(
  db: DatabaseSync,
  userId: string,
  deviceId: string,
  sessionId: string,
  deviceType: DeviceType,
  locationId: number | null,
  isRemote: boolean,
): void {
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, 'active', 'actor-device-secret-hash', ?)
  `).run(deviceId, `Actor device ${deviceId}`, deviceType, locationId, userId);
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, expires_at, idle_expires_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
  `).run(sessionId, userId, deviceId, `actor-token-${sessionId}`, `actor-csrf-${sessionId}`, isRemote ? 1 : 0);
}

function seedActor(
  db: DatabaseSync,
  options: {
    userId?: string;
    username?: string;
    roleKey?: 'owner' | 'admin' | 'cashier';
    deviceId?: string;
    sessionId?: string;
    deviceType?: DeviceType;
    locationId?: number | null;
    isRemote?: boolean;
    scopeMode?: 'all' | 'selected';
  } = {},
): ActorContext {
  const userId = options.userId ?? 'owner-user';
  const username = options.username ?? 'owner';
  const deviceId = options.deviceId ?? `${userId}-device`;
  const sessionId = options.sessionId ?? `${userId}-session`;
  const deviceType = options.deviceType ?? 'backoffice';
  const locationId = options.locationId === undefined ? null : options.locationId;
  insertUser(db, userId, username, options.roleKey ?? 'owner', { scopeMode: options.scopeMode ?? 'all' });
  insertActorDeviceAndSession(db, userId, deviceId, sessionId, deviceType, locationId, options.isRemote ?? false);
  return {
    userId,
    username,
    displayName: `User ${username}`,
    sessionId,
    deviceId,
    deviceType,
    locationId,
    roles: [],
    isRemote: options.isRemote ?? false,
    authVersion: 1,
    credentialKind: 'password',
  };
}

function insertSessionOnDevice(db: DatabaseSync, sessionId: string, userId: string, deviceId: string): void {
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, expires_at, idle_expires_at)
    VALUES (?, ?, ?, ?, ?, 1, 0, '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
  `).run(sessionId, userId, deviceId, `token-${sessionId}`, `csrf-${sessionId}`);
}

function insertEnrollmentFixture(
  db: DatabaseSync,
  input: {
    id: string;
    code: string;
    salt: string;
    createdBy: string;
    createdAt: string;
    expiresAt?: string;
    usedAt?: string | null;
  },
): void {
  db.prepare(`
    INSERT INTO auth_device_enrollments(id, code_hash, code_salt, device_name, device_type, location_id, created_by, created_at, expires_at, used_at)
    VALUES (?, ?, ?, ?, 'counter', 1, ?, ?, ?, ?)
  `).run(
    input.id,
    sha256Hex(`${input.salt}:${input.code}`),
    input.salt,
    `Fixture ${input.id}`,
    input.createdBy,
    input.createdAt,
    input.expiresAt ?? '2099-01-01T00:00:00.000Z',
    input.usedAt ?? null,
  );
}

function enrollmentRow(db: DatabaseSync, enrollmentId: string): {
  id: string;
  code_hash: string;
  code_salt: string;
  device_name: string;
  device_type: DeviceType;
  location_id: number | null;
  created_by: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  created_device_id: string | null;
} {
  const row = db.prepare(`
    SELECT id, code_hash, code_salt, device_name, device_type, location_id, created_by, created_at, expires_at, used_at, created_device_id
    FROM auth_device_enrollments
    WHERE id = ?
  `).get(enrollmentId) as {
    id: string;
    code_hash: string;
    code_salt: string;
    device_name: string;
    device_type: DeviceType;
    location_id: number | null;
    created_by: string;
    created_at: string;
    expires_at: string;
    used_at: string | null;
    created_device_id: string | null;
  } | undefined;
  assert.ok(row, 'enrollment row missing');
  return row;
}

test('device enrollment creation returns plaintext once and stores only salted hash with exact expiry', () => {
  const db = openDb();
  const actor = seedActor(db);
  const beforeMs = Date.now();

  const created = createDeviceEnrollment(db, actor, { deviceName: '  Counter 1  ', deviceType: 'counter', locationId: 1 });
  const afterMs = Date.now();
  assert.match(created.enrollmentId, /^enr_[0-9a-f-]{36}$/);
  assert.match(created.code, /^[0-9]{10}$/);
  const expiresMs = Date.parse(created.expiresAt);
  assert.ok(expiresMs - afterMs <= 15 * 60_000 + 100);
  assert.ok(expiresMs - beforeMs >= 15 * 60_000 - 2_000);

  const row = enrollmentRow(db, created.enrollmentId);
  assert.equal(row.device_name, 'Counter 1');
  assert.equal(row.device_type, 'counter');
  assert.equal(row.location_id, 1);
  assert.equal(row.created_by, actor.userId);
  assert.equal(row.used_at, null);
  assert.equal(row.created_device_id, null);
  assert.equal(created.expiresAt, row.expires_at);
  assert.equal(Date.parse(row.expires_at) - Date.parse(row.created_at), 15 * 60_000);

  const salt = Buffer.from(row.code_salt, 'base64url');
  assert.equal(salt.length, 16);
  assert.equal(salt.toString('base64url'), row.code_salt);
  assert.notEqual(row.code_hash, created.code);
  assert.equal(row.code_hash, sha256Hex(`${row.code_salt}:${created.code}`));
});

test('device enrollment validates input shape device type location existence and counter binding', () => {
  const db = openDb();
  const actor = seedActor(db);

  const invalidInputs = [
    { deviceName: '', deviceType: 'counter', locationId: 1 },
    { deviceName: '   ', deviceType: 'counter', locationId: 1 },
    { deviceName: 'Counter', deviceType: 'phone', locationId: 1 },
    { deviceName: 'Counter', deviceType: 'counter', locationId: null },
    { deviceName: 'Counter', deviceType: 'counter', locationId: 1.5 },
    { deviceName: 'Counter', deviceType: 'counter', locationId: 999 },
  ];
  for (const input of invalidInputs) {
    assert.throws(() => createDeviceEnrollment(db, actor, input as never), /device|location/i);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_device_enrollments').get()?.count, 0);

  const backoffice = createDeviceEnrollment(db, actor, { deviceName: 'Backoffice', deviceType: 'backoffice', locationId: null });
  const remote = createDeviceEnrollment(db, actor, { deviceName: 'Owner remote', deviceType: 'owner_remote', locationId: null });
  assert.equal(enrollmentRow(db, backoffice.enrollmentId).location_id, null);
  assert.equal(enrollmentRow(db, remote.enrollmentId).location_id, null);
});

test('device enrollment requires auth.device.manage and task2 location scope enforcement', () => {
  const db = openDb();
  const cashier = seedActor(db, {
    userId: 'cashier-user',
    username: 'cashier',
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
  });
  assert.throws(
    () => createDeviceEnrollment(db, cashier, { deviceName: 'Counter 2', deviceType: 'counter', locationId: 1 }),
    /access denied/i,
  );

  const counterOwner = seedActor(db, {
    userId: 'counter-owner',
    username: 'counterowner',
    roleKey: 'owner',
    deviceType: 'counter',
    locationId: 1,
  });
  assert.throws(
    () => createDeviceEnrollment(db, counterOwner, { deviceName: 'Counter 2', deviceType: 'counter', locationId: 2 }),
    /access denied/i,
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_device_enrollments').get()?.count, 0);
});

test('consume enrollment atomically creates active device stores secret hash only and writes audit', () => {
  const db = openDb();
  const actor = seedActor(db);
  const created = createDeviceEnrollment(db, actor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });

  const consumed = consumeDeviceEnrollment(db, created.code);
  assert.match(consumed.deviceId, /^dev_[0-9a-f-]{36}$/);
  assert.match(consumed.deviceSecret, /^[A-Za-z0-9_-]{43}$/);

  const device = db.prepare(`
    SELECT id, name, type, location_id, status, secret_hash, enrolled_by, enrolled_at, revoked_at
    FROM auth_devices
    WHERE id = ?
  `).get(consumed.deviceId) as {
    id: string;
    name: string;
    type: DeviceType;
    location_id: number | null;
    status: string;
    secret_hash: string;
    enrolled_by: string;
    enrolled_at: string;
    revoked_at: string | null;
  };
  assert.equal(device.name, 'Counter 1');
  assert.equal(device.type, 'counter');
  assert.equal(device.location_id, 1);
  assert.equal(device.status, 'active');
  assert.equal(device.enrolled_by, actor.userId);
  assert.equal(device.revoked_at, null);
  assert.equal(device.secret_hash, sha256Hex(consumed.deviceSecret));
  assert.notEqual(device.secret_hash, consumed.deviceSecret);

  const enrollment = enrollmentRow(db, created.enrollmentId);
  assert.ok(enrollment.used_at !== null);
  assert.equal(enrollment.created_device_id, consumed.deviceId);

  const audits = db.prepare(`
    SELECT actor_user_id, actor_device_id, location_id, action, object_type, object_id, outcome, after_json, correlation_id
    FROM audit_events
    WHERE action = 'auth.device.enrolled'
  `).all() as Array<{
    actor_user_id: string | null;
    actor_device_id: string | null;
    location_id: number | null;
    action: string;
    object_type: string | null;
    object_id: string | null;
    outcome: string;
    after_json: string | null;
    correlation_id: string | null;
  }>;
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_user_id, actor.userId);
  assert.equal(audits[0].actor_device_id, consumed.deviceId);
  assert.equal(audits[0].location_id, 1);
  assert.equal(audits[0].object_type, 'auth_device');
  assert.equal(audits[0].object_id, consumed.deviceId);
  assert.equal(audits[0].outcome, 'success');
  assert.equal(audits[0].correlation_id, `sha256:${createHash('sha256').update(`audit-correlation\0${created.enrollmentId}`, 'utf8').digest('hex')}`);
  assert.equal((audits[0].after_json ?? '').includes(created.code), false);
  assert.equal((audits[0].after_json ?? '').includes(consumed.deviceSecret), false);
});

test('consume enrollment rejects malformed expired and reused codes without creating devices', () => {
  const db = openDb();
  const actor = seedActor(db);

  for (const malformed of ['', '123', '12345678901', 'abcdefghij', '١٢٣٤٥٦٧٨٩٠']) {
    assert.throws(() => consumeDeviceEnrollment(db, malformed), /invalid enrollment code/i);
  }

  const expired = createDeviceEnrollment(db, actor, { deviceName: 'Expired counter', deviceType: 'counter', locationId: 1 });
  db.prepare('UPDATE auth_device_enrollments SET expires_at = ? WHERE id = ?')
    .run('2000-01-01T00:00:00.000Z', expired.enrollmentId);
  assert.throws(() => consumeDeviceEnrollment(db, expired.code), /invalid enrollment code/i);
  assert.equal(enrollmentRow(db, expired.enrollmentId).used_at, null);

  const created = createDeviceEnrollment(db, actor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  consumeDeviceEnrollment(db, created.code);
  assert.throws(() => consumeDeviceEnrollment(db, created.code), /invalid enrollment code/i);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_devices').get()?.count, 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'auth.device.enrolled'").get()?.count, 1);
});

test('audit insert failure aborts device creation and enrollment consumption atomically', () => {
  const db = openDb();
  const actor = seedActor(db);
  const created = createDeviceEnrollment(db, actor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  db.exec(`
    CREATE TRIGGER reject_test_audit_insert BEFORE INSERT ON audit_events BEGIN
      SELECT RAISE(ABORT, 'audit insert rejected by test');
    END;
  `);

  assert.throws(() => consumeDeviceEnrollment(db, created.code), /audit insert rejected/i);
  const enrollment = enrollmentRow(db, created.enrollmentId);
  assert.equal(enrollment.used_at, null);
  assert.equal(enrollment.created_device_id, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auth_devices').get()?.count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'auth.device.enrolled'").get()?.count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'auth.device.enrollment_created'").get()?.count, 1);
});

test('revokeDevice revokes active device sessions writes audit and repeat is documented no-op', () => {
  const db = openDb();
  const actor = seedActor(db);
  const created = createDeviceEnrollment(db, actor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  const consumed = consumeDeviceEnrollment(db, created.code);
  insertSessionOnDevice(db, 'target-session-1', actor.userId, consumed.deviceId);
  insertSessionOnDevice(db, 'target-session-2', actor.userId, consumed.deviceId);

  revokeDevice(db, actor, consumed.deviceId, 'hardware retired');
  const device = db.prepare('SELECT status, revoked_at, revocation_reason FROM auth_devices WHERE id = ?')
    .get(consumed.deviceId) as { status: string; revoked_at: string | null; revocation_reason: string | null };
  assert.equal(device.status, 'revoked');
  assert.ok(device.revoked_at !== null);
  assert.equal(device.revocation_reason, 'hardware retired');

  const sessions = db.prepare('SELECT revoked_at, revocation_reason FROM auth_sessions WHERE device_id = ? ORDER BY id')
    .all(consumed.deviceId) as Array<{ revoked_at: string | null; revocation_reason: string | null }>;
  assert.equal(sessions.length, 2);
  for (const session of sessions) {
    assert.ok(session.revoked_at !== null);
    assert.equal(session.revocation_reason, 'device-revoked');
  }

  const audits = db.prepare("SELECT * FROM audit_events WHERE action = 'auth.device.revoked'").all() as Array<{
    actor_user_id: string | null;
    actor_device_id: string | null;
    object_type: string | null;
    object_id: string | null;
    outcome: string;
    reason: string | null;
    after_json: string | null;
  }>;
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_user_id, actor.userId);
  assert.equal(audits[0].actor_device_id, actor.deviceId);
  assert.equal(audits[0].object_type, 'auth_device');
  assert.equal(audits[0].object_id, consumed.deviceId);
  assert.equal(audits[0].outcome, 'success');
  assert.equal(audits[0].reason, 'hardware retired');
  assert.equal((audits[0].after_json ?? '').includes(consumed.deviceSecret), false);

  assert.doesNotThrow(() => revokeDevice(db, actor, consumed.deviceId, 'duplicate revocation callback'));
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'auth.device.revoked'").get()?.count, 1);
  const repeatedSessions = db.prepare('SELECT revoked_at, revocation_reason FROM auth_sessions WHERE device_id = ? ORDER BY id')
    .all(consumed.deviceId) as Array<{ revoked_at: string | null; revocation_reason: string | null }>;
  assert.deepEqual(repeatedSessions, sessions);
});

test('revokeDevice audit failure aborts device and session revocation atomically', () => {
  const db = openDb();
  const actor = seedActor(db);
  const created = createDeviceEnrollment(db, actor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  const consumed = consumeDeviceEnrollment(db, created.code);
  insertSessionOnDevice(db, 'target-session-1', actor.userId, consumed.deviceId);
  db.exec(`
    CREATE TRIGGER reject_test_revoke_audit BEFORE INSERT ON audit_events BEGIN
      SELECT RAISE(ABORT, 'revoke audit insert rejected by test');
    END;
  `);

  assert.throws(() => revokeDevice(db, actor, consumed.deviceId, 'hardware retired'), /revoke audit insert rejected/i);
  const device = db.prepare('SELECT status, revoked_at FROM auth_devices WHERE id = ?')
    .get(consumed.deviceId) as { status: string; revoked_at: string | null };
  assert.equal(device.status, 'active');
  assert.equal(device.revoked_at, null);
  const session = db.prepare('SELECT revoked_at, revocation_reason FROM auth_sessions WHERE id = ?')
    .get('target-session-1') as { revoked_at: string | null; revocation_reason: string | null };
  assert.equal(session.revoked_at, null);
  assert.equal(session.revocation_reason, null);
});

test('revokeDevice validates reason device existence and authorization', () => {
  const db = openDb();
  const owner = seedActor(db);
  const created = createDeviceEnrollment(db, owner, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  const consumed = consumeDeviceEnrollment(db, created.code);

  assert.throws(() => revokeDevice(db, owner, consumed.deviceId, ''), /reason/i);
  assert.throws(() => revokeDevice(db, owner, consumed.deviceId, '   '), /reason/i);
  assert.throws(() => revokeDevice(db, owner, 'dev_missing', 'retired'), /device/i);

  const cashier = seedActor(db, {
    userId: 'cashier-user',
    username: 'cashier',
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
  });
  assert.throws(() => revokeDevice(db, cashier, consumed.deviceId, 'unauthorized attempt'), /access denied/i);
  const device = db.prepare('SELECT status FROM auth_devices WHERE id = ?').get(consumed.deviceId) as { status: string };
  assert.equal(device.status, 'active');
});

test('consumeDeviceEnrollment requires the conditional exactly-once update to claim one row', () => {
  const db = openDb();
  const actor = seedActor(db);
  const enrollment = createDeviceEnrollment(db, actor, { deviceName: 'Claimed once', deviceType: 'counter', locationId: 1 });
  db.exec('CREATE TRIGGER ignore_enrollment_claim BEFORE UPDATE ON auth_device_enrollments BEGIN SELECT RAISE(IGNORE); END');

  assert.throws(() => consumeDeviceEnrollment(db, enrollment.code), /invalid|expired|enrollment/i);
  assert.equal(enrollmentRow(db, enrollment.enrollmentId).used_at, null);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM auth_devices WHERE name = 'Claimed once'").get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'auth.device.enrolled'").get() as { count: number }).count, 0);
});
test('used or expired colliding plaintext rows do not shadow a later valid enrollment', () => {
  for (const firstState of ['used', 'expired'] as const) {
    const db = openDb();
    seedActor(db);
    const code = '0192837465';
    insertEnrollmentFixture(db, {
      id: `collision-${firstState}`,
      code,
      salt: 'salt-first-collision',
      createdBy: 'owner-user',
      createdAt: '2026-01-01T00:00:00.000Z',
      expiresAt: firstState === 'expired' ? '2000-01-01T00:00:00.000Z' : '2099-01-01T00:00:00.000Z',
      usedAt: firstState === 'used' ? '2026-01-01T00:01:00.000Z' : null,
    });
    insertEnrollmentFixture(db, {
      id: `collision-valid-${firstState}`,
      code,
      salt: 'salt-second-collision',
      createdBy: 'owner-user',
      createdAt: '2026-01-01T00:02:00.000Z',
    });

    const consumed = consumeDeviceEnrollment(db, code);
    assert.ok(consumed.deviceId);
    assert.equal(enrollmentRow(db, `collision-valid-${firstState}`).created_device_id, consumed.deviceId);
    assert.equal(enrollmentRow(db, `collision-${firstState}`).created_device_id, null);
  }
});

test('multiple valid plaintext collisions fail closed without consuming or creating a device', () => {
  const db = openDb();
  seedActor(db);
  const code = '9988776655';
  insertEnrollmentFixture(db, { id: 'valid-collision-a', code, salt: 'salt-valid-a', createdBy: 'owner-user', createdAt: '2026-01-01T00:00:00.000Z' });
  insertEnrollmentFixture(db, { id: 'valid-collision-b', code, salt: 'salt-valid-b', createdBy: 'owner-user', createdAt: '2026-01-01T00:01:00.000Z' });

  assert.throws(() => consumeDeviceEnrollment(db, code), /invalid|expired|enrollment/i);
  assert.equal(enrollmentRow(db, 'valid-collision-a').used_at, null);
  assert.equal(enrollmentRow(db, 'valid-collision-b').used_at, null);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM auth_devices').get() as { count: number }).count, 1, 'only the actor device may exist');
});

function canonicalPayloadHash(beforeText: string | null, afterText: string | null): string {
  return createHash('sha256').update(`${beforeText ?? ''}\n${afterText ?? ''}`, 'utf8').digest('hex');
}

test('device enrollment and revocation audit events use the canonical write pipeline with payload hashes', () => {
  const db = openDb();
  const actor = seedActor(db);
  const created = createDeviceEnrollment(db, actor, { deviceName: 'Counter 1', deviceType: 'counter', locationId: 1 });
  const consumed = consumeDeviceEnrollment(db, created.code);
  insertSessionOnDevice(db, 'target-session-canonical', actor.userId, consumed.deviceId);
  revokeDevice(db, actor, consumed.deviceId, 'hardware retired');

  const auditRows = db.prepare(`
    SELECT action, before_json, after_json, payload_hash
    FROM audit_events
    WHERE action IN ('auth.device.enrollment_created', 'auth.device.enrolled', 'auth.device.revoked')
    ORDER BY id ASC
  `).all() as Array<{ action: string; before_json: string | null; after_json: string | null; payload_hash: string | null }>;
  assert.equal(auditRows.length, 3);
  for (const row of auditRows) {
    assert.ok(
      typeof row.payload_hash === 'string' && /^[0-9a-f]{64}$/.test(row.payload_hash),
      `${row.action} must carry a canonical payload hash`,
    );
    assert.equal(
      row.payload_hash,
      canonicalPayloadHash(row.before_json, row.after_json),
      `${row.action} payload hash must commit to the exact stored json text`,
    );
  }

  const enrolled = auditRows.find((row) => row.action === 'auth.device.enrolled');
  assert.ok(enrolled);
  const enrolledKeys = Object.keys(JSON.parse(String(enrolled.after_json)));
  assert.deepEqual(enrolledKeys, [...enrolledKeys].sort(), 'write-time normalization must store canonically sorted keys');

  const revoked = auditRows.find((row) => row.action === 'auth.device.revoked');
  assert.ok(revoked);
  const revokedAfter = JSON.parse(String(revoked.after_json));
  assert.equal(revokedAfter.sessionRevocationReason, 'device-revoked', 'non-secret revocation facts survive canonical normalization');
  assert.equal(String(revoked.after_json).includes(consumed.deviceSecret), false, 'device secret material must never reach audit');
});
