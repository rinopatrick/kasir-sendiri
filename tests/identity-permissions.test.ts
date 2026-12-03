import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import {
  IDENTITY_ROUTE_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  PUBLIC_ROUTES,
  ROUTE_PERMISSIONS,
  validatePermissionRegistry,
} from '../src/identity/permission-registry.ts';
import {
  AUTH_CONFIG_DEFAULTS,
  canAccessLocation,
  evaluateActionPolicy,
  getEffectiveAccess,
  requireCapability,
  seedAuthConfigDefaults,
  seedIdentityRoles,
} from '../src/identity/authorization.ts';
import type { ActorContext, PermissionEffect } from '../src/identity/types.ts';

const EXPECTED_PERMISSION_KEYS = [
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read', 'inventory.cost.read',
  'inventory.transfer.read', 'inventory.transfer.create',
  'inventory.purchase.create', 'inventory.adjust.create', 'inventory.reversal.create', 'inventory.negative_stock.override',
  'payment.bank.read', 'payment.bank.manage',
  'drawer.read', 'drawer.open', 'drawer.close', 'drawer.close_other',
  'sale.create', 'sale.price_override',
  'approval.request', 'approval.read', 'approval.decide.sale.price_override',
  'auth.user.read', 'auth.user.manage', 'auth.role.read', 'auth.role.manage', 'auth.permission.manage',
  'auth.session.read_self', 'auth.session.logout_self', 'auth.secret.change_self',
  'auth.device.read', 'auth.device.manage', 'auth.session.revoke_other', 'auth.config.manage', 'auth.policy.read', 'auth.policy.manage',
  'audit.read', 'audit.export', 'remote.admin', 'backup.create', 'backup.restore',
];

const SELF_KEYS = ['auth.session.read_self', 'auth.session.logout_self', 'auth.secret.change_self'];
const ADMIN_KEYS = [
  ...SELF_KEYS,
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read', 'inventory.transfer.read', 'inventory.transfer.create', 'inventory.purchase.create',
  'payment.bank.read',
  'drawer.read', 'drawer.open', 'drawer.close',
  'sale.create',
  'approval.request', 'approval.read',
  'auth.user.read', 'auth.user.manage',
  'auth.device.read', 'auth.device.manage',
];
const CASHIER_KEYS = [
  ...SELF_KEYS,
  'bootstrap.read',
  'inventory.stock.read', 'inventory.movement.read',
  'payment.bank.read',
  'drawer.read', 'drawer.open', 'drawer.close',
  'sale.create',
  'approval.request',
];

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')");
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
  options: { status?: 'active' | 'disabled' | 'suspended'; scopeMode?: 'all' | 'selected'; authVersion?: number } = {},
): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES (?, ?, ?, ?, 'test-verifier', ?, ?)
  `).run(id, id, `User ${id}`, options.status ?? 'active', options.scopeMode ?? 'all', options.authVersion ?? 1);
}

function assignRole(db: DatabaseSync, userId: string, key: string): void {
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(userId, roleId(db, key), userId);
}

function insertUserOverride(db: DatabaseSync, userId: string, key: string, effect: PermissionEffect): void {
  db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(userId, key, effect, 'test override', userId);
}

function insertDevice(
  db: DatabaseSync,
  id: string,
  userId: string,
  options: { type?: 'counter' | 'backoffice' | 'owner_remote'; locationId?: number | null; status?: 'active' | 'revoked' } = {},
): void {
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, ?, 'device-secret-hash', ?)
  `).run(id, `Device ${id}`, options.type ?? 'counter', options.locationId === undefined ? 1 : options.locationId, options.status ?? 'active', userId);
}

function insertSession(
  db: DatabaseSync,
  input: {
    id: string;
    userId: string;
    deviceId: string;
    authVersion?: number;
    isRemote?: boolean;
    expiresAt?: string;
    idleExpiresAt?: string;
    revokedAt?: string | null;
  },
): void {
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, expires_at, idle_expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.userId,
    input.deviceId,
    `token-hash-${input.id}`,
    `csrf-hash-${input.id}`,
    input.authVersion ?? 1,
    input.isRemote ? 1 : 0,
    input.expiresAt ?? '2099-01-01T00:00:00.000Z',
    input.idleExpiresAt ?? '2099-01-01T01:00:00.000Z',
    input.revokedAt ?? null,
  );
}

function seedActor(
  db: DatabaseSync,
  options: {
    userId?: string;
    sessionId?: string;
    deviceId?: string;
    deviceType?: 'counter' | 'backoffice' | 'owner_remote';
    locationId?: number | null;
    isRemote?: boolean;
    scopeMode?: 'all' | 'selected';
    authVersion?: number;
  } = {},
): ActorContext {
  const userId = options.userId ?? 'user-1';
  const sessionId = options.sessionId ?? 'session-1';
  const deviceId = options.deviceId ?? 'device-1';
  const deviceType = options.deviceType ?? 'counter';
  const locationId = options.locationId === undefined ? 1 : options.locationId;
  const authVersion = options.authVersion ?? 1;
  insertUser(db, userId, { scopeMode: options.scopeMode ?? 'all', authVersion });
  insertDevice(db, deviceId, userId, { type: deviceType, locationId });
  insertSession(db, { id: sessionId, userId, deviceId, authVersion, isRemote: options.isRemote ?? false });
  return {
    userId,
    username: userId,
    displayName: `User ${userId}`,
    sessionId,
    deviceId,
    deviceType,
    locationId,
    roles: [],
    isRemote: options.isRemote ?? false,
    authVersion,
  };
}

function insertPolicyRule(
  db: DatabaseSync,
  input: {
    id: string;
    actionType?: string;
    subjectType: 'global' | 'role' | 'user';
    subjectId?: string | null;
    locationId?: number | null;
    limitValue?: string | null;
    requiresApproval?: boolean;
    deny?: boolean;
    priority?: number;
    active?: boolean;
  },
): void {
  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, subject_id, location_id, limit_value, requires_approval, deny, priority, active, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'test-owner')
  `).run(
    input.id,
    input.actionType ?? 'sale.price_override',
    input.subjectType,
    input.subjectId ?? null,
    input.locationId ?? null,
    input.limitValue ?? null,
    input.requiresApproval ? 1 : 0,
    input.deny ? 1 : 0,
    input.priority ?? 0,
    input.active === false ? 0 : 1,
  );
}

function permissionSet(db: DatabaseSync, key: string): Set<string> {
  const rows = db.prepare(`
    SELECT permission_key FROM auth_role_permissions
    WHERE role_id = ? AND effect = 'allow'
    ORDER BY permission_key
  `).all(roleId(db, key)) as Array<{ permission_key: string }>;
  return new Set(rows.map((row) => row.permission_key));
}

test('permission registry contains the exact keys route registries and metadata required by the plan', () => {
  assert.deepEqual([...PERMISSION_KEYS], EXPECTED_PERMISSION_KEYS);
  assert.deepEqual([...ROUTE_PERMISSIONS], [
    { method: 'GET', path: '/api/bootstrap', permission: 'bootstrap.read' },
    { method: 'GET', path: '/api/stock/summary', permission: 'inventory.stock.read' },
    { method: 'GET', path: '/api/items/:id/movements', permission: 'inventory.movement.read' },
    { method: 'GET', path: '/api/transfers', permission: 'inventory.transfer.read' },
    { method: 'POST', path: '/api/transfers', permission: 'inventory.transfer.create' },
    { method: 'GET', path: '/api/banks', permission: 'payment.bank.read' },
    { method: 'POST', path: '/api/banks', permission: 'payment.bank.manage' },
    { method: 'POST', path: '/api/drawer/open', permission: 'drawer.open' },
    { method: 'POST', path: '/api/drawer/close', permission: 'drawer.close' },
    { method: 'POST', path: '/api/sales', permission: 'sale.create' },
  ]);
  assert.deepEqual([...PUBLIC_ROUTES], [
    { method: 'GET', path: '/api/auth/status' },
    { method: 'POST', path: '/api/auth/bootstrap-owner' },
    { method: 'POST', path: '/api/auth/enroll-device' },
    { method: 'POST', path: '/api/auth/login' },
    { method: 'POST', path: '/api/auth/login-pin' },
  ]);
  assert.equal(IDENTITY_ROUTE_PERMISSIONS.length, 29);
  assert.deepEqual(
    IDENTITY_ROUTE_PERMISSIONS.find((route) => route.method === 'POST' && route.path === '/api/approvals/:id/decision'),
    { method: 'POST', path: '/api/approvals/:id/decision', permission: 'approval.decide.sale.price_override', dynamicByActionType: true },
  );

  const definitions = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));
  assert.equal(definitions.get('backup.create')?.status, 'reserved-future');
  assert.equal(definitions.get('backup.restore')?.status, 'reserved-future');
  for (const key of [
    'auth.user.manage', 'auth.role.manage', 'auth.permission.manage', 'auth.device.manage', 'auth.config.manage',
    'auth.session.revoke_other', 'audit.read', 'audit.export', 'approval.decide.sale.price_override',
    'payment.bank.manage', 'inventory.adjust.create', 'inventory.reversal.create', 'backup.create', 'backup.restore',
  ]) {
    assert.equal(definitions.get(key)?.remoteRestricted, true, `${key} must be remote restricted`);
  }
  for (const key of ['sale.create', 'inventory.stock.read', 'inventory.transfer.create', 'drawer.open']) {
    assert.equal(definitions.get(key)?.remoteRestricted, false, `${key} is operational and not automatically remote restricted`);
  }

  assert.doesNotThrow(() => validatePermissionRegistry());
});

test('registry validation rejects typo duplicate orphan missing route permission and invalid dynamic metadata', () => {
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create'], routes: [{ method: 'POST', path: '/x', permission: 'sale.crete' }] }),
    /unknown permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create', 'sale.create'], routes: [{ method: 'POST', path: '/x', permission: 'sale.create' }] }),
    /duplicate permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create', 'custom.unused'], routes: [{ method: 'POST', path: '/x', permission: 'sale.create' }] }),
    /orphan permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({ keys: ['sale.create'], routes: [{ method: 'POST', path: '/x', permission: '' }] }),
    /route.*permission/i,
  );
  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create'],
      routes: [
        { method: 'POST', path: '/x', permission: 'sale.create' },
        { method: 'POST', path: '/x', permission: 'sale.create' },
      ],
    }),
    /duplicate route/i,
  );
  assert.throws(
    () => validatePermissionRegistry({
      keys: ['sale.create'],
      routes: [{ method: 'POST', path: '/x', permission: 'sale.create', dynamicByActionType: true }],
    }),
    /dynamic approval/i,
  );
});

test('seedIdentityRoles creates exactly the approved owner admin cashier matrix idempotently', () => {
  const db = openDb();
  seedIdentityRoles(db);
  seedIdentityRoles(db);

  const roleRows = db.prepare('SELECT key, system, active FROM auth_roles ORDER BY key').all() as Array<{ key: string; system: number; active: number }>;
  const roles = roleRows.map((row) => ({ key: row.key, system: row.system, active: row.active }));
  assert.deepEqual(roles, [
    { key: 'admin', system: 1, active: 1 },
    { key: 'cashier', system: 1, active: 1 },
    { key: 'owner', system: 1, active: 1 },
  ]);
  assert.deepEqual(permissionSet(db, 'owner'), new Set(PERMISSION_KEYS));
  assert.deepEqual(permissionSet(db, 'admin'), new Set(ADMIN_KEYS));
  assert.deepEqual(permissionSet(db, 'cashier'), new Set(CASHIER_KEYS));
  for (const key of ['owner', 'admin', 'cashier']) {
    for (const selfKey of SELF_KEYS) assert.ok(permissionSet(db, key).has(selfKey), `${key} missing ${selfKey}`);
  }
  const permissionCount = db.prepare('SELECT COUNT(*) AS count FROM auth_role_permissions').get() as { count: number };
  assert.equal(permissionCount.count, PERMISSION_KEYS.length + ADMIN_KEYS.length + CASHIER_KEYS.length);
  const configCount = db.prepare('SELECT COUNT(*) AS count FROM auth_config').get() as { count: number };
  assert.equal(configCount.count, 12, 'identity role seeding also installs missing auth config defaults');

  db.prepare('DELETE FROM auth_role_permissions WHERE role_id = ? AND permission_key = ?').run(roleId(db, 'cashier'), 'sale.create');
  seedIdentityRoles(db);
  assert.equal(permissionSet(db, 'cashier').has('sale.create'), false, 're-seeding must not overwrite admin-edited role matrix');
});

test('seedAuthConfigDefaults seeds exact safe defaults idempotently without overwriting admin edits', () => {
  const db = openDb();
  seedAuthConfigDefaults(db);
  seedAuthConfigDefaults(db);

  const rows = db.prepare('SELECT key, value_json, updated_by FROM auth_config ORDER BY key').all() as Array<{ key: string; value_json: string; updated_by: string | null }>;
  const values = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json)]));
  assert.deepEqual(values, { ...AUTH_CONFIG_DEFAULTS });
  assert.equal(rows.length, 12);
  assert.ok(rows.every((row) => row.updated_by === null));

  db.prepare('UPDATE auth_config SET value_json = ? WHERE key = ?').run('8', 'pin.length');
  seedAuthConfigDefaults(db);
  const pinLength = db.prepare('SELECT value_json FROM auth_config WHERE key = ?').get('pin.length') as { value_json: string };
  assert.equal(JSON.parse(pinLength.value_json), 8);
});

test('getEffectiveAccess default denies when user has no grant', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  assignRole(db, 'cashier-1', 'cashier');

  const access = getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage');
  assert.equal(access.allowed, false);
  assert.equal(access.effect, 'default-deny');
  assert.equal(access.source, 'default');
});

test('user override beats role resolution in both directions', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  insertUser(db, 'cashier-2');
  assignRole(db, 'cashier-1', 'cashier');
  assignRole(db, 'cashier-2', 'cashier');

  insertUserOverride(db, 'cashier-1', 'sale.create', 'deny');
  const denied = getEffectiveAccess(db, 'cashier-1', 'sale.create');
  assert.equal(denied.allowed, false);
  assert.equal(denied.effect, 'deny');
  assert.equal(denied.source, 'user-override');

  insertUserOverride(db, 'cashier-2', 'payment.bank.manage', 'allow');
  const allowed = getEffectiveAccess(db, 'cashier-2', 'payment.bank.manage');
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.effect, 'allow');
  assert.equal(allowed.source, 'user-override');
});

test('deny wins across active roles and inactive roles do not grant or deny', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  db.exec(`
    INSERT INTO auth_roles(id, key, name, system, active) VALUES
      ('role-allow-custom', 'allow-custom', 'Allow Custom', 0, 1),
      ('role-deny-custom', 'deny-custom', 'Deny Custom', 0, 1);
    INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES
      ('cashier-1', 'role-allow-custom', 'cashier-1'),
      ('cashier-1', 'role-deny-custom', 'cashier-1');
    INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES
      ('role-allow-custom', 'payment.bank.manage', 'allow'),
      ('role-deny-custom', 'payment.bank.manage', 'deny');
  `);

  assert.equal(getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage').allowed, false);
  db.prepare('UPDATE auth_roles SET active = 0 WHERE id = ?').run('role-deny-custom');
  assert.equal(getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage').allowed, true);
  db.prepare('UPDATE auth_roles SET active = 0 WHERE id = ?').run('role-allow-custom');
  assert.equal(getEffectiveAccess(db, 'cashier-1', 'payment.bank.manage').effect, 'default-deny');
});

test('user allow override also beats a role deny because user resolution happens first', () => {
  const db = openDb();
  seedIdentityRoles(db);
  insertUser(db, 'cashier-1');
  db.exec(`
    INSERT INTO auth_roles(id, key, name, system, active) VALUES ('role-deny-sale', 'deny-sale', 'Deny Sale', 0, 1);
    INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('cashier-1', 'role-deny-sale', 'cashier-1');
    INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-deny-sale', 'sale.create', 'deny');
  `);
  insertUserOverride(db, 'cashier-1', 'sale.create', 'allow');

  const access = getEffectiveAccess(db, 'cashier-1', 'sale.create');
  assert.equal(access.allowed, true);
  assert.equal(access.source, 'user-override');
});

test('disabled suspended or missing users are denied before override or role resolution', () => {
  const db = openDb();
  seedIdentityRoles(db);
  for (const status of ['disabled', 'suspended'] as const) {
    const userId = `user-${status}`;
    insertUser(db, userId, { status });
    assignRole(db, userId, 'cashier');
    insertUserOverride(db, userId, 'sale.create', 'allow');
    const access = getEffectiveAccess(db, userId, 'sale.create');
    assert.equal(access.allowed, false);
    assert.equal(access.effect, 'deny');
    assert.equal(access.source, 'system');
  }
  assert.equal(getEffectiveAccess(db, 'missing-user', 'sale.create').allowed, false);
});

test('requireCapability allows a valid session and denies invalid session device or auth version states', () => {
  for (const mutate of ['valid', 'revoked-session', 'revoked-device', 'expired-session', 'idle-expired-session', 'auth-version-mismatch', 'remote-mismatch', 'device-type-mismatch', 'device-location-mismatch'] as const) {
    const db = openDb();
    seedIdentityRoles(db);
    const actor = seedActor(db);
    assignRole(db, actor.userId, 'cashier');
    if (mutate === 'revoked-session') db.prepare('UPDATE auth_sessions SET revoked_at = ? WHERE id = ?').run('2098-01-01T00:00:00.000Z', actor.sessionId);
    if (mutate === 'revoked-device') db.prepare('UPDATE auth_devices SET status = ? WHERE id = ?').run('revoked', actor.deviceId);
    if (mutate === 'expired-session') db.prepare('UPDATE auth_sessions SET expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', actor.sessionId);
    if (mutate === 'idle-expired-session') db.prepare('UPDATE auth_sessions SET idle_expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', actor.sessionId);
    if (mutate === 'auth-version-mismatch') db.prepare('UPDATE auth_users SET auth_version = 2 WHERE id = ?').run(actor.userId);
    if (mutate === 'remote-mismatch') db.prepare('UPDATE auth_sessions SET is_remote = 1 WHERE id = ?').run(actor.sessionId);
    if (mutate === 'device-type-mismatch') db.prepare('UPDATE auth_devices SET type = ? WHERE id = ?').run('backoffice', actor.deviceId);
    if (mutate === 'device-location-mismatch') db.prepare('UPDATE auth_devices SET location_id = 2 WHERE id = ?').run(actor.deviceId);

    const access = requireCapability(db, actor, 'sale.create', { locationId: 1 });
    assert.equal(access.allowed, mutate === 'valid', `${mutate} should ${mutate === 'valid' ? 'allow' : 'deny'}`);
    if (mutate !== 'valid') {
      assert.equal(access.effect, 'deny');
      assert.equal(access.source, 'system');
    }
  }
});

test('authorization uses auth_user_roles at runtime and never trusts actor role claims', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  actor.roles = ['owner'];

  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, false);
  assignRole(db, actor.userId, 'cashier');
  actor.roles = [];
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, true);
});

test('location scope all means all valid locations and selected means explicit rows only', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { scopeMode: 'selected' });
  assignRole(db, actor.userId, 'cashier');

  assert.equal(canAccessLocation(db, actor, 1), false, 'empty selected scope is not universal access');
  assert.equal(requireCapability(db, actor, 'sale.create').allowed, false, 'actor device location is checked when no target override is supplied');
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, false);

  db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(actor.userId, 1);
  assert.equal(canAccessLocation(db, actor, 1), true);
  assert.equal(canAccessLocation(db, actor, 2), false);
  assert.equal(requireCapability(db, actor, 'sale.create').allowed, true);
  assert.equal(requireCapability(db, actor, 'sale.create', { locationId: 1 }).allowed, true);

  db.prepare('UPDATE auth_users SET location_scope_mode = ? WHERE id = ?').run('all', actor.userId);
  assert.equal(canAccessLocation(db, actor, 1), true);
  assert.equal(canAccessLocation(db, actor, 2), true);
});

test('remote-restricted capabilities require normal permission and remote.admin on remote sessions', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db, { deviceType: 'owner_remote', locationId: null, isRemote: true });
  insertUserOverride(db, actor.userId, 'payment.bank.manage', 'allow');

  const withoutRemoteAdmin = requireCapability(db, actor, 'payment.bank.manage', { locationId: null });
  assert.equal(withoutRemoteAdmin.allowed, false);
  assert.equal(withoutRemoteAdmin.source, 'system');
  assert.match(withoutRemoteAdmin.reason, /remote\.admin/);

  insertUserOverride(db, actor.userId, 'remote.admin', 'allow');
  const withRemoteAdmin = requireCapability(db, actor, 'payment.bank.manage', { locationId: null });
  assert.equal(withRemoteAdmin.allowed, true);

  insertUserOverride(db, actor.userId, 'sale.create', 'allow');
  assert.equal(
    requireCapability(db, actor, 'sale.create', { locationId: null }).allowed,
    true,
    'operational sale capability must not automatically require remote.admin',
  );

  const localActor = seedActor(db, { userId: 'local-user', sessionId: 'local-session', deviceId: 'local-device', isRemote: false });
  insertUserOverride(db, localActor.userId, 'payment.bank.manage', 'allow');
  assert.equal(requireCapability(db, localActor, 'payment.bank.manage', { locationId: null }).allowed, true);
});

test('evaluateActionPolicy applies user role global precedence exactly', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  assignRole(db, actor.userId, 'cashier');
  insertPolicyRule(db, { id: 'zz-global-deny', subjectType: 'global', deny: true, priority: 999 });
  insertPolicyRule(db, { id: 'role-approval', subjectType: 'role', subjectId: roleId(db, 'cashier'), requiresApproval: true, priority: 100 });
  insertPolicyRule(db, { id: 'user-approval', subjectType: 'user', subjectId: actor.userId, requiresApproval: true, priority: 0 });

  const decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.equal(decision.decision, 'require-approval');
  assert.equal(decision.ruleId, 'user-approval');
});

test('evaluateActionPolicy reads role subjects only from auth_user_roles rather than actor role claims', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  actor.roles = ['cashier'];
  insertPolicyRule(db, { id: 'role-approval', subjectType: 'role', subjectId: roleId(db, 'cashier'), requiresApproval: true });

  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100 }).decision, 'allow');
  assignRole(db, actor.userId, 'cashier');
  actor.roles = [];
  const decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.equal(decision.decision, 'require-approval');
  assert.equal(decision.ruleId, 'role-approval');
});

test('evaluateActionPolicy prefers location specific rules then priority then lexical id', () => {
  const db = openDb();
  seedIdentityRoles(db);
  const actor = seedActor(db);
  insertPolicyRule(db, { id: 'null-location-high-priority', subjectType: 'user', subjectId: actor.userId, deny: true, priority: 100 });
  insertPolicyRule(db, { id: 'specific-location-approval', subjectType: 'user', subjectId: actor.userId, locationId: 1, requiresApproval: true, priority: 0 });
  let decision = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.equal(decision.decision, 'require-approval');
  assert.equal(decision.ruleId, 'specific-location-approval');

  const db2 = openDb();
  const actor2 = seedActor(db2, { userId: 'user-2', sessionId: 'session-2', deviceId: 'device-2' });
  insertPolicyRule(db2, { id: 'aaa-low-priority', subjectType: 'user', subjectId: actor2.userId, requiresApproval: true, priority: 1 });
  insertPolicyRule(db2, { id: 'zzz-high-priority', subjectType: 'user', subjectId: actor2.userId, requiresApproval: true, priority: 10 });
  decision = evaluateActionPolicy(db2, actor2, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.equal(decision.ruleId, 'zzz-high-priority', 'higher priority wins before lexical tie-break');

  const db3 = openDb();
  const actor3 = seedActor(db3, { userId: 'user-3', sessionId: 'session-3', deviceId: 'device-3' });
  insertPolicyRule(db3, { id: 'tie-b', subjectType: 'user', subjectId: actor3.userId, requiresApproval: true, priority: 10 });
  insertPolicyRule(db3, { id: 'tie-a', subjectType: 'user', subjectId: actor3.userId, requiresApproval: true, priority: 10 });
  decision = evaluateActionPolicy(db3, actor3, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.equal(decision.ruleId, 'tie-a', 'lexically smaller id wins a full priority tie');
});

test('evaluateActionPolicy compares integer minor units with strict greater-than semantics', () => {
  const db = openDb();
  const actor = seedActor(db);
  insertPolicyRule(db, { id: 'threshold', subjectType: 'user', subjectId: actor.userId, limitValue: '10000', requiresApproval: true });

  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 9999 }).decision, 'allow');
  assert.equal(evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10000 }).decision, 'allow');
  const exceeded = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10001 });
  assert.equal(exceeded.decision, 'require-approval');
  assert.equal(exceeded.ruleId, 'threshold');
  assert.throws(
    () => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 10000.5 }),
    /integer/i,
  );
  assert.throws(
    () => evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1 }),
    /amountMinor|integer/i,
  );
});

test('evaluateActionPolicy returns deny for deny rules allows when no rule matches and ignores inactive or wrong-scope rules', () => {
  const db = openDb();
  const actor = seedActor(db);
  insertPolicyRule(db, { id: 'deny-rule', subjectType: 'user', subjectId: actor.userId, deny: true });
  const denied = evaluateActionPolicy(db, actor, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.equal(denied.decision, 'deny');
  assert.equal(denied.ruleId, 'deny-rule');

  const db2 = openDb();
  const actor2 = seedActor(db2, { userId: 'user-2', sessionId: 'session-2', deviceId: 'device-2' });
  insertPolicyRule(db2, { id: 'inactive-deny', subjectType: 'user', subjectId: actor2.userId, deny: true, active: false });
  insertPolicyRule(db2, { id: 'wrong-location-deny', subjectType: 'user', subjectId: actor2.userId, locationId: 2, deny: true });
  insertPolicyRule(db2, { id: 'wrong-action-deny', actionType: 'inventory.adjust.create', subjectType: 'user', subjectId: actor2.userId, deny: true });
  const allowed = evaluateActionPolicy(db2, actor2, 'sale.price_override', { locationId: 1, amountMinor: 100 });
  assert.deepEqual(allowed, { decision: 'allow', ruleId: null, reason: allowed.reason });
  assert.equal(allowed.ruleId, null);
});
