import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword, hashPin, verifyPin } from '../src/identity/credentials.ts';
import { createRouteDefinitions, createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE, SESSION_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const OWNER_USERNAME = 'owner';
const OWNER_PASSWORD = 'owner correct password';
const USER_PASSWORD = 'user correct password';
const TEMP_PASSWORD = 'temporary correct password';
const NEW_PASSWORD = 'replacement correct password';
const PIN = '654321';

type CookieJar = Map<string, string>;
type TestContext = test.TestContext;

interface RawResponse {
  status: number;
  json: any;
  text: string;
  headers: IncomingHttpHeaders;
}

interface Fixture {
  db: DatabaseSync;
  server: Server;
  port: number;
  ownerCookies: CookieJar;
  ownerCsrfToken: string;
  ownerId: string;
  ownerDeviceId: string;
}

interface LoginResult {
  cookies: CookieJar;
  csrfToken: string;
  json: any;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function storeCookies(jar: CookieJar, headers: IncomingHttpHeaders): void {
  const rows = headers['set-cookie'];
  if (!rows) return;
  for (const row of rows) {
    const pair = row.split(';', 1)[0];
    const equals = pair.indexOf('=');
    if (equals <= 0) continue;
    const name = pair.slice(0, equals);
    const value = pair.slice(equals + 1);
    if (/max-age=0(?:;|$)/i.test(row)) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieJarFrom(headers: IncomingHttpHeaders): CookieJar {
  const jar: CookieJar = new Map();
  storeCookies(jar, headers);
  return jar;
}

function callRaw(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  options: { cookies?: CookieJar; headers?: Record<string, string> } = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(payload)),
      'user-agent': 'identity-admin-api-test',
      ...(options.headers ?? {}),
    };
    if (options.cookies && options.cookies.size > 0) {
      headers.cookie = [...options.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, text, headers: res.headers });
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function callAs(
  port: number,
  login: { cookies: CookieJar; csrfToken: string },
  method: string,
  path: string,
  body?: unknown,
  options: { csrf?: boolean } = {},
): Promise<RawResponse> {
  return callRaw(port, method, path, body, {
    cookies: login.cookies,
    headers: options.csrf === false ? {} : { 'x-csrf-token': login.csrfToken },
  });
}

function ownerCall(fixture: Fixture, method: string, path: string, body?: unknown, options: { csrf?: boolean } = {}): Promise<RawResponse> {
  return callAs(fixture.port, { cookies: fixture.ownerCookies, csrfToken: fixture.ownerCsrfToken }, method, path, body, options);
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function startFixture(t: TestContext): Promise<Fixture> {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  seedIdentityRoles(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const bootstrap = await callRaw(port, 'POST', '/api/auth/bootstrap-owner', {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Owner backoffice',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  const fixture: Fixture = {
    db,
    server,
    port,
    ownerCookies: cookieJarFrom(bootstrap.headers),
    ownerCsrfToken: bootstrap.json.csrfToken,
    ownerId: bootstrap.json.user.id,
    ownerDeviceId: bootstrap.json.device.id,
  };
  t.after(async () => {
    await closeServer(server);
    db.close();
  });
  return fixture;
}

let cachedUserVerifier: string | undefined;
let cachedPinVerifier: string | undefined;
function userVerifier(): string {
  cachedUserVerifier ??= hashPassword(USER_PASSWORD);
  return cachedUserVerifier;
}
function pinVerifier(): string {
  cachedPinVerifier ??= hashPin(PIN);
  return cachedPinVerifier;
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `missing role ${key}`);
  return row.id;
}

function insertUser(
  db: DatabaseSync,
  input: { username: string; displayName?: string; roleKey: string; mustChangePassword?: number },
): { id: string; username: string } {
  const id = `usr_${input.username}_admin_test`;
  db.prepare(`
    INSERT INTO auth_users(
      id, username, display_name, status, password_verifier, pin_enabled, must_change_password,
      location_scope_mode, auth_version
    ) VALUES (?, ?, ?, 'active', ?, 0, ?, 'all', 1)
  `).run(id, input.username, input.displayName ?? input.username, userVerifier(), input.mustChangePassword ?? 0);
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(id, roleId(db, input.roleKey), id);
  return { id, username: input.username };
}

function addUserOverride(db: DatabaseSync, userId: string, permission: string, effect: 'allow' | 'deny', createdBy = userId): void {
  db.prepare(`
    INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
    VALUES (?, ?, ?, 'test setup', ?)
  `).run(userId, permission, effect, createdBy);
}

function insertRoleWithPermissions(db: DatabaseSync, key: string, permissions: readonly string[]): string {
  const id = `role_${key}_admin_test`;
  db.prepare(`
    INSERT INTO auth_roles(id, key, name, description, system, active)
    VALUES (?, ?, ?, '', 0, 1)
  `).run(id, key, key);
  for (const permission of permissions) {
    db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, \'allow\')')
      .run(id, permission);
  }
  return id;
}

function deviceOnlyCookies(cookies: CookieJar): CookieJar {
  const deviceSecret = cookies.get(DEVICE_COOKIE);
  assert.ok(deviceSecret, 'device cookie missing');
  return new Map([[DEVICE_COOKIE, deviceSecret]]);
}

async function loginWithDevice(
  fixture: Fixture,
  deviceCookies: CookieJar,
  username: string,
  password: string,
): Promise<LoginResult> {
  const response = await callRaw(fixture.port, 'POST', '/api/auth/login', { username, password }, { cookies: deviceCookies });
  assert.equal(response.status, 200, response.text);
  const cookies = new Map(deviceCookies);
  storeCookies(cookies, response.headers);
  return { cookies, csrfToken: response.json.csrfToken, json: response.json };
}

async function loginUser(fixture: Fixture, username: string, password = USER_PASSWORD): Promise<LoginResult> {
  return loginWithDevice(fixture, deviceOnlyCookies(fixture.ownerCookies), username, password);
}

function latestAudit(db: DatabaseSync, action: string, outcome?: string): Record<string, unknown> | undefined {
  const rows = db.prepare(`
    SELECT * FROM audit_events
    WHERE action = ? ${outcome === undefined ? '' : 'AND outcome = ?'}
    ORDER BY id DESC
    LIMIT 1
  `).all(...(outcome === undefined ? [action] : [action, outcome])) as Array<Record<string, unknown>>;
  return rows[0];
}

function auditRows(db: DatabaseSync, action?: string): Array<Record<string, unknown>> {
  if (action === undefined) return db.prepare('SELECT * FROM audit_events ORDER BY id').all() as Array<Record<string, unknown>>;
  return db.prepare('SELECT * FROM audit_events WHERE action = ? ORDER BY id').all(action) as Array<Record<string, unknown>>;
}

function parseJsonColumn(row: Record<string, unknown>, column: 'before_json' | 'after_json'): any {
  assert.ok(typeof row[column] === 'string', `${column} missing`);
  return JSON.parse(String(row[column]));
}

test('admin route table is registered and cashier is forbidden from every administration route', async (t) => {
  const fixture = await startFixture(t);
  const definitions = createRouteDefinitions(fixture.db);
  const expectedRoutes: Array<[string, string, string]> = [
    ['GET', '/api/auth/users', 'auth.user.read'],
    ['POST', '/api/auth/users', 'auth.user.manage'],
    ['PATCH', '/api/auth/users/:id', 'auth.user.manage'],
    ['POST', '/api/auth/users/:id/disable', 'auth.user.manage'],
    ['POST', '/api/auth/users/:id/enable', 'auth.user.manage'],
    ['POST', '/api/auth/users/:id/unlock', 'auth.user.manage'],
    ['POST', '/api/auth/users/:id/reset-secret', 'auth.user.manage'],
    ['GET', '/api/auth/roles', 'auth.role.read'],
    ['POST', '/api/auth/roles', 'auth.role.manage'],
    ['PATCH', '/api/auth/roles/:id', 'auth.permission.manage'],
    ['GET', '/api/auth/effective-access', 'auth.user.read'],
    ['GET', '/api/auth/devices', 'auth.device.read'],
    ['POST', '/api/auth/devices/enrollments', 'auth.device.manage'],
    ['POST', '/api/auth/devices/:id/revoke', 'auth.device.manage'],
    ['GET', '/api/auth/config', 'auth.config.manage'],
    ['PATCH', '/api/auth/config', 'auth.config.manage'],
    ['GET', '/api/auth/policies', 'auth.policy.read'],
    ['POST', '/api/auth/policies', 'auth.policy.manage'],
    ['PATCH', '/api/auth/policies/:id', 'auth.policy.manage'],
  ];
  for (const [method, path, permission] of expectedRoutes) {
    const route = definitions.find((candidate) => candidate.method === method && candidate.path === path);
    assert.ok(route, `missing route ${method} ${path}`);
    assert.equal(route.permission, permission);
    assert.equal(route.auth, 'required');
  }

  insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const cashier = await loginUser(fixture, 'cashier');
  const deniedRoutes: Array<[string, string, unknown?]> = [
    ['GET', '/api/auth/users'],
    ['POST', '/api/auth/users', { username: 'x', displayName: 'X', password: 'x'.repeat(12) }],
    ['PATCH', '/api/auth/users/usr_x', { displayName: 'X' }],
    ['POST', '/api/auth/users/usr_x/disable', { reason: 'test' }],
    ['POST', '/api/auth/users/usr_x/enable', { reason: 'test' }],
    ['POST', '/api/auth/users/usr_x/unlock', { reason: 'test' }],
    ['POST', '/api/auth/users/usr_x/reset-secret', { reason: 'test' }],
    ['GET', '/api/auth/roles'],
    ['POST', '/api/auth/roles', { key: 'x', name: 'X', reason: 'test' }],
    ['PATCH', '/api/auth/roles/role_x', { active: false, reason: 'test' }],
    ['GET', '/api/auth/effective-access?userId=usr_x'],
    ['GET', '/api/auth/devices'],
    ['POST', '/api/auth/devices/enrollments', { deviceName: 'X', deviceType: 'backoffice', locationId: null }],
    ['POST', '/api/auth/devices/dev_x/revoke', { reason: 'test' }],
    ['GET', '/api/auth/config'],
    ['PATCH', '/api/auth/config', { values: { 'pin.enabled': false }, reason: 'test' }],
    ['GET', '/api/auth/policies'],
    ['POST', '/api/auth/policies', { actionType: 'sale.price_override', subjectType: 'global', reason: 'test' }],
    ['PATCH', '/api/auth/policies/pol_x', { active: false, reason: 'test' }],
  ];
  for (const [method, path, body] of deniedRoutes) {
    const response = await callAs(fixture.port, cashier, method, path, body);
    assert.equal(response.status, 403, `${method} ${path}: ${response.text}`);
  }
  const denials = auditRows(fixture.db, 'authorization.denied')
    .filter((row) => row.actor_user_id === 'usr_cashier_admin_test');
  assert.equal(denials.length, 17, 'same-permission administration flooding must be compacted while distinct probes remain detailed');
  const suppressedTotal = denials.reduce((sum, row) => {
    const after = JSON.parse(String(row.after_json)) as Record<string, unknown>;
    return sum + Number(after.suppressedAuthenticatedDenials ?? 0);
  }, 0);
  assert.equal(suppressedTotal, 2, 'the two excess auth.user.manage probes must be accounted exactly once');
  assert.equal(denials.length + suppressedTotal, deniedRoutes.length, 'written rows plus compacted counts must reconcile with every administration denial');
});

test('admin seed can manage ordinary users and devices but remains restricted from role config policy and audit powers', async (t) => {
  const fixture = await startFixture(t);
  insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  const admin = await loginUser(fixture, 'admin');

  assert.equal((await callAs(fixture.port, admin, 'GET', '/api/auth/users')).status, 200);
  assert.equal((await callAs(fixture.port, admin, 'GET', '/api/auth/devices')).status, 200);
  for (const [method, path, body] of [
    ['GET', '/api/auth/roles', undefined],
    ['GET', '/api/auth/config', undefined],
    ['GET', '/api/auth/policies', undefined],
    ['PATCH', '/api/auth/config', { values: { 'pin.enabled': false }, reason: 'test' }],
    ['POST', '/api/auth/policies', { actionType: 'sale.price_override', subjectType: 'global', reason: 'test' }],
  ] as Array<[string, string, unknown?]>) {
    const response = await callAs(fixture.port, admin, method, path, body);
    assert.equal(response.status, 403, `${method} ${path}`);
  }
});

test('owner creates a user who must change the temporary password before any operational access', async (t) => {
  const fixture = await startFixture(t);
  const create = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'newcashier',
    displayName: 'New Cashier',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
    locationScopeMode: 'selected',
    locationIds: [1],
  });
  assert.equal(create.status, 201, create.text);
  assert.equal(create.json.username, 'newcashier');
  assert.equal(create.json.mustChangePassword, true);
  assert.equal('password' in create.json, false);
  assert.equal('passwordVerifier' in create.json, false);

  const login = await loginUser(fixture, 'newcashier', TEMP_PASSWORD);
  const bootstrapRead = await callAs(fixture.port, login, 'GET', '/api/bootstrap');
  assert.equal(bootstrapRead.status, 403);
  assert.equal(bootstrapRead.json.code, 'password_change_required');
  const adminRead = await callAs(fixture.port, login, 'GET', '/api/auth/users');
  assert.equal(adminRead.status, 403);

  const change = await callAs(fixture.port, login, 'POST', '/api/auth/change-secret', {
    currentPassword: TEMP_PASSWORD,
    password: NEW_PASSWORD,
  });
  assert.equal(change.status, 200, change.text);
  storeCookies(login.cookies, change.headers);
  login.csrfToken = change.json.csrfToken;
  assert.equal((await callAs(fixture.port, login, 'GET', '/api/bootstrap')).status, 200);
  const user = fixture.db.prepare('SELECT must_change_password FROM auth_users WHERE username = ?')
    .get('newcashier') as { must_change_password: number };
  assert.equal(user.must_change_password, 0);
});

test('forced credential-change denials use the same bounded authorization audit writer', async (t) => {
  const fixture = await startFixture(t);
  insertUser(fixture.db, { username: 'forcedcap', roleKey: 'cashier', mustChangePassword: 1 });
  const login = await loginUser(fixture, 'forcedcap');

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await callAs(fixture.port, login, 'GET', '/api/bootstrap');
      assert.equal(response.status, 403);
      assert.equal(response.json.code, 'password_change_required');
    }
    Date.now = () => base + 60_000;
    assert.equal((await callAs(fixture.port, login, 'GET', '/api/bootstrap')).status, 403);
  } finally {
    Date.now = realNow;
  }

  const rows = auditRows(fixture.db, 'authorization.denied')
    .filter((row) => row.actor_user_id === 'usr_forcedcap_admin_test' && row.object_id === '/api/bootstrap');
  assert.equal(rows.length, 5, 'password-change middleware denials must use the same per-permission cap');
  assert.ok(rows.every((row) => row.reason === 'password change required before other access'));
  const afters = rows.map((row) => parseJsonColumn(row, 'after_json') as Record<string, unknown>);
  assert.ok(afters.every((after) => after.method === 'GET' && after.permission === 'bootstrap.read'));
  assert.deepEqual(afters.map((after) => after.suppressedAuthenticatedDenials), [0, 0, 0, 0, 2]);
});

test('anti escalation blocks user permission grants the actor lacks and owner grant audit carries old new actor reason and approver context', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  const admin = await loginUser(fixture, 'admin');

  const grant = await callAs(fixture.port, admin, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'auth.permission.manage': 'allow' },
    reason: 'test escalation',
  });
  assert.equal(grant.status, 403);
  const denied = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(denied, 'anti-escalation denial audit missing');
  assert.equal(denied.actor_user_id, fixture.db.prepare('SELECT id FROM auth_users WHERE username = \'admin\'').get()?.id);
  assert.match(String(denied.reason), /auth\.permission\.manage/);
  const storedOverride = fixture.db.prepare(`
    SELECT effect FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'auth.permission.manage'
  `).get(cashier.id);
  assert.equal(storedOverride, undefined);

  const ownerGrant = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.price_override': 'allow' },
    reason: 'temporary supervisor',
  });
  assert.equal(ownerGrant.status, 200, ownerGrant.text);
  assert.equal(ownerGrant.json.permissions['sale.price_override'], 'allow');
  const success = latestAudit(fixture.db, 'auth.permission.change', 'success');
  assert.ok(success, 'permission success audit missing');
  assert.equal(success.actor_user_id, fixture.ownerId);
  assert.equal(success.object_id, cashier.id);
  assert.equal(success.reason, 'temporary supervisor');
  const before = parseJsonColumn(success, 'before_json');
  const after = parseJsonColumn(success, 'after_json');
  assert.ok('sale.price_override' in before.permissions);
  assert.equal(before.permissions['sale.price_override'], 'unset');
  assert.equal(after.permissions['sale.price_override'], 'allow');
  assert.equal(after.approverContext.userId, fixture.ownerId);
  assert.equal(after.approverContext.deviceId, fixture.ownerDeviceId);
  assert.equal(typeof after.approverContext.sessionId, 'string');
});

test('anti escalation applies to role creation role template edits and user role assignment including removal of owner control', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const adminUser = insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  addUserOverride(fixture.db, adminUser.id, 'auth.role.manage', 'allow', fixture.ownerId);
  addUserOverride(fixture.db, adminUser.id, 'auth.permission.manage', 'allow', fixture.ownerId);
  const admin = await loginUser(fixture, 'admin');
  const harmlessRoleId = insertRoleWithPermissions(fixture.db, 'harmless', ['sale.create']);
  insertRoleWithPermissions(fixture.db, 'auditor', ['audit.read']);

  const createRole = await callAs(fixture.port, admin, 'POST', '/api/auth/roles', {
    key: 'escalated',
    name: 'Escalated',
    permissions: { 'sale.price_override': 'allow' },
    reason: 'test escalation',
  });
  assert.equal(createRole.status, 403);
  assert.equal(fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_roles WHERE key = \'escalated\'').get()?.count, 0);

  const editRole = await callAs(fixture.port, admin, 'PATCH', `/api/auth/roles/${harmlessRoleId}`, {
    permissions: { 'sale.price_override': 'allow' },
    reason: 'test escalation',
  });
  assert.equal(editRole.status, 403);

  const assign = await callAs(fixture.port, admin, 'PATCH', `/api/auth/users/${cashier.id}`, {
    roles: ['cashier', 'auditor'],
    reason: 'test escalation',
  });
  assert.equal(assign.status, 403);
  assert.equal(fixture.db.prepare(`
    SELECT COUNT(*) AS count FROM auth_user_roles ur JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'auditor'
  `).get(cashier.id)?.count, 0);

  const removeOwner = await callAs(fixture.port, admin, 'PATCH', `/api/auth/users/${fixture.ownerId}`, {
    roles: [],
    reason: 'try to remove owner control',
  });
  assert.equal(removeOwner.status, 403);
  const ownerRoles = fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_user_roles WHERE user_id = ?')
    .get(fixture.ownerId) as { count: number };
  assert.equal(ownerRoles.count, 1);

  const denialRows = auditRows(fixture.db).filter((row) => row.outcome === 'denied' && row.actor_user_id === adminUser.id);
  assert.ok(denialRows.length >= 4, 'every role/user anti-escalation denial must be audited');
  assert.ok(denialRows.some((row) => String(row.reason).includes('sale.price_override')));
  assert.ok(denialRows.some((row) => String(row.reason).includes('audit.read')));
});

test('removing a user deny override is an implicit grant requiring actor possession and is audited', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  const admin = await loginUser(fixture, 'admin');
  const adminUserId = fixture.db.prepare('SELECT id FROM auth_users WHERE username = \'admin\'').get()?.id as string;
  const supervisorRoleId = insertRoleWithPermissions(fixture.db, 'supervisor', ['sale.price_override']);
  fixture.db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(cashier.id, supervisorRoleId, fixture.ownerId);
  addUserOverride(fixture.db, cashier.id, 'sale.price_override', 'deny', fixture.ownerId);

  const removeDeny = await callAs(fixture.port, admin, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.price_override': null },
    reason: 'launder deny removal into grant',
  });
  assert.equal(removeDeny.status, 403, `admin lacking sale.price_override must not remove its deny: ${removeDeny.text}`);
  const denied = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(denied, 'deny-removal anti-escalation denial audit missing');
  assert.equal(denied.actor_user_id, adminUserId);
  assert.match(String(denied.reason), /sale\.price_override/);
  const stored = fixture.db.prepare(`
    SELECT effect FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'sale.price_override'
  `).get(cashier.id) as { effect: string } | undefined;
  assert.equal(stored?.effect, 'deny', 'deny override must survive the rejected removal');

  const ownerRemoval = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.price_override': null },
    reason: 'constraint no longer needed',
  });
  assert.equal(ownerRemoval.status, 200, ownerRemoval.text);
  assert.equal('sale.price_override' in ownerRemoval.json.permissions, false);
  const access = await ownerCall(fixture, 'GET', `/api/auth/effective-access?userId=${encodeURIComponent(cashier.id)}`);
  const priceOverride = access.json.access.find((row: any) => row.key === 'sale.price_override');
  assert.equal(priceOverride.allowed, true, 'role grant must flow once the owner removes the deny override');
  assert.equal(priceOverride.source, 'role');
});

test('stripping a deny entry from a role template is an implicit grant requiring actor possession', async (t) => {
  const fixture = await startFixture(t);
  const adminUser = insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  addUserOverride(fixture.db, adminUser.id, 'auth.role.manage', 'allow', fixture.ownerId);
  addUserOverride(fixture.db, adminUser.id, 'auth.permission.manage', 'allow', fixture.ownerId);
  const admin = await loginUser(fixture, 'admin');
  fixture.db.prepare(`
    INSERT INTO auth_roles(id, key, name, description, system, active)
    VALUES ('role_guardrail_admin_test', 'guardrail', 'Guardrail', '', 0, 1)
  `).run();
  fixture.db.prepare(`
    INSERT INTO auth_role_permissions(role_id, permission_key, effect)
    VALUES ('role_guardrail_admin_test', 'sale.price_override', 'deny')
  `).run();

  const stripDeny = await callAs(fixture.port, admin, 'PATCH', '/api/auth/roles/role_guardrail_admin_test', {
    permissions: { 'sale.price_override': null },
    reason: 'strip template deny the actor does not possess',
  });
  assert.equal(stripDeny.status, 403, `template deny stripping must require possession: ${stripDeny.text}`);
  const denied = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(denied, 'template deny-removal denial audit missing');
  assert.equal(denied.actor_user_id, adminUser.id);
  assert.match(String(denied.reason), /sale\.price_override/);
  const stored = fixture.db.prepare(`
    SELECT effect FROM auth_role_permissions WHERE role_id = 'role_guardrail_admin_test' AND permission_key = 'sale.price_override'
  `).get() as { effect: string } | undefined;
  assert.equal(stored?.effect, 'deny', 'template deny entry must survive the rejected removal');

  const ownerStrip = await ownerCall(fixture, 'PATCH', '/api/auth/roles/role_guardrail_admin_test', {
    permissions: { 'sale.price_override': null },
    reason: 'guardrail no longer needed',
  });
  assert.equal(ownerStrip.status, 200, ownerStrip.text);
  assert.equal('sale.price_override' in ownerStrip.json.permissions, false);
});

test('self-service deny removal cannot launder constraints the actor does not effective-allow', async (t) => {
  const fixture = await startFixture(t);
  const adminUser = insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  addUserOverride(fixture.db, adminUser.id, 'inventory.transfer.create', 'deny', fixture.ownerId);
  const admin = await loginUser(fixture, 'admin');

  const selfLaundering = await callAs(fixture.port, admin, 'PATCH', `/api/auth/users/${adminUser.id}`, {
    permissions: { 'inventory.transfer.create': null },
    reason: 'remove my own constraint',
  });
  assert.equal(selfLaundering.status, 403, `self-service constraint laundering must be denied: ${selfLaundering.text}`);
  const denied = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(denied, 'self-service laundering denial audit missing');
  assert.equal(denied.actor_user_id, adminUser.id);
  assert.equal(denied.object_id, adminUser.id);
  assert.match(String(denied.reason), /inventory\.transfer\.create/);
  const stored = fixture.db.prepare(`
    SELECT effect FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'inventory.transfer.create'
  `).get(adminUser.id) as { effect: string } | undefined;
  assert.equal(stored?.effect, 'deny', 'self-constraint must survive the rejected removal');

  const ownerRemoval = await ownerCall(fixture, 'PATCH', `/api/auth/users/${adminUser.id}`, {
    permissions: { 'inventory.transfer.create': null },
    reason: 'owner lifts the constraint',
  });
  assert.equal(ownerRemoval.status, 200, ownerRemoval.text);
});

test('self-deny permission overrides are rejected at write time while denies on other users stay enforceable', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });

  const ownerSelfDeny = await ownerCall(fixture, 'PATCH', `/api/auth/users/${fixture.ownerId}`, {
    permissions: { 'auth.user.manage': 'deny' },
    reason: 'irreversible self-lockout attempt',
  });
  assert.equal(ownerSelfDeny.status, 409, `self-deny must be rejected at write time: ${ownerSelfDeny.text}`);
  const denied = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(denied, 'self-deny rejection must be audited');
  assert.equal(denied.actor_user_id, fixture.ownerId);
  assert.equal(denied.object_id, fixture.ownerId);
  assert.match(String(denied.reason), /deny override on their own user/i);
  const stored = fixture.db.prepare(`
    SELECT effect FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'auth.user.manage'
  `).get(fixture.ownerId);
  assert.equal(stored, undefined, 'rejected self-deny must not persist any override');

  const mixedPatch = await ownerCall(fixture, 'PATCH', `/api/auth/users/${fixture.ownerId}`, {
    permissions: { 'auth.device.read': 'deny', 'inventory.cost.read': 'allow' },
    reason: 'smuggle a self-deny inside a mixed patch',
  });
  assert.equal(mixedPatch.status, 409, 'a self-deny anywhere in the patch rejects the whole patch');
  const smuggled = fixture.db.prepare(`
    SELECT COUNT(*) AS count FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key IN ('auth.device.read', 'inventory.cost.read')
  `).get(fixture.ownerId) as { count: number };
  assert.equal(smuggled.count, 0, 'rejected mixed patch must apply nothing at all');

  const adminUser = insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  const admin = await loginUser(fixture, 'admin');
  const adminSelfDeny = await callAs(fixture.port, admin, 'PATCH', `/api/auth/users/${adminUser.id}`, {
    permissions: { 'inventory.transfer.create': 'deny' },
    reason: 'non-owner self-deny is equally prohibited',
  });
  assert.equal(adminSelfDeny.status, 409, `self-deny prohibition is universal, not owner-only: ${adminSelfDeny.text}`);

  const otherDeny = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.create': 'deny' },
    reason: 'legitimate constraint placed on another user',
  });
  assert.equal(otherDeny.status, 200, `denies placed on other users remain enforceable: ${otherDeny.text}`);
  assert.equal(otherDeny.json.permissions['sale.create'], 'deny');
  const constrained = fixture.db.prepare(`
    SELECT effect FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = 'sale.create'
  `).get(cashier.id) as { effect: string } | undefined;
  assert.equal(constrained?.effect, 'deny');

  const ownerAccess = await ownerCall(fixture, 'GET', `/api/auth/effective-access?userId=${encodeURIComponent(fixture.ownerId)}`);
  const userManage = ownerAccess.json.access.find((row: any) => row.key === 'auth.user.manage');
  assert.equal(userManage.allowed, true, 'owner power must be untouched by the rejected self-deny');
});

test('owner role permission template is immutable through the admin API even for full power owners', async (t) => {
  const fixture = await startFixture(t);
  const ownerRoleId = roleId(fixture.db, 'owner');
  const templateRows = () => fixture.db.prepare(`
    SELECT permission_key, effect FROM auth_role_permissions WHERE role_id = ? ORDER BY permission_key ASC
  `).all(ownerRoleId) as Array<{ permission_key: string; effect: string }>;
  const beforeTemplate = templateRows();

  const strip = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${ownerRoleId}`, {
    permissions: { 'sale.price_override': null },
    reason: 'neuter owner template while keeping audit power',
  });
  assert.equal(strip.status, 409, `owner template stripping must be rejected even for the owner: ${strip.text}`);
  const denied = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(denied, 'owner template immutability denial audit missing');
  assert.match(String(denied.reason), /owner role permission template is immutable/i);
  assert.deepEqual(templateRows(), beforeTemplate, 'owner template must be untouched by the rejected edit');

  const amend = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${ownerRoleId}`, {
    permissions: { 'sale.price_override': 'deny' },
    reason: 'rekey owner template entries',
  });
  assert.equal(amend.status, 409, 'any owner template permission edit must be rejected');
  assert.deepEqual(templateRows(), beforeTemplate);

  const rename = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${ownerRoleId}`, {
    description: 'System owner anchor role',
    reason: 'document role purpose',
  });
  assert.equal(rename.status, 200, 'non-power metadata stays editable');
  assert.equal(rename.json.description, 'System owner anchor role');

  const custom = await ownerCall(fixture, 'POST', '/api/auth/roles', {
    key: 'shiftlead',
    name: 'Shift Lead',
    permissions: { 'sale.price_override': 'allow' },
    reason: 'delegate override during shifts',
  });
  assert.equal(custom.status, 201, custom.text);
  const tighten = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${custom.json.id}`, {
    permissions: { 'sale.price_override': null },
    reason: 'shift experiment complete',
  });
  assert.equal(tighten.status, 200, 'custom role templates remain editable');
  assert.equal('sale.price_override' in tighten.json.permissions, false);
});

test('reactivating an inactive role requires possessing every key in its template', async (t) => {
  const fixture = await startFixture(t);
  const adminUser = insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  addUserOverride(fixture.db, adminUser.id, 'auth.role.manage', 'allow', fixture.ownerId);
  addUserOverride(fixture.db, adminUser.id, 'auth.permission.manage', 'allow', fixture.ownerId);
  const admin = await loginUser(fixture, 'admin');
  const dormantId = insertRoleWithPermissions(fixture.db, 'dormant', ['sale.create', 'sale.price_override']);
  fixture.db.prepare('UPDATE auth_roles SET active = 0 WHERE id = ?').run(dormantId);

  const reactivate = await callAs(fixture.port, admin, 'PATCH', `/api/auth/roles/${dormantId}`, {
    active: true,
    reason: 'reactivate dormant template carrying keys the actor lacks',
  });
  assert.equal(reactivate.status, 403, `dormant-template laundry must be denied: ${reactivate.text}`);
  const denied = latestAudit(fixture.db, 'auth.role.update', 'denied');
  assert.ok(denied, 'reactivation denial audit missing');
  assert.equal(denied.actor_user_id, adminUser.id);
  assert.match(String(denied.reason), /sale\.price_override/);
  const dormantRow = fixture.db.prepare('SELECT active FROM auth_roles WHERE id = ?').get(dormantId) as { active: number };
  assert.equal(dormantRow.active, 0, 'rejected reactivation must not activate the role');

  const weakId = insertRoleWithPermissions(fixture.db, 'weakdormant', ['sale.create']);
  fixture.db.prepare('UPDATE auth_roles SET active = 0 WHERE id = ?').run(weakId);
  const reactivateWeak = await callAs(fixture.port, admin, 'PATCH', `/api/auth/roles/${weakId}`, {
    active: true,
    reason: 'reactivate template inside actor possession',
  });
  assert.equal(reactivateWeak.status, 200, `templates fully inside actor possession stay reactivatable: ${reactivateWeak.text}`);

  const ownerReactivate = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${dormantId}`, {
    active: true,
    reason: 'owner reactivates powerful template',
  });
  assert.equal(ownerReactivate.status, 200, ownerReactivate.text);
  assert.equal(ownerReactivate.json.active, true);
});

test('configured password minLength policy is enforced in create-user and change-secret', async (t) => {
  const fixture = await startFixture(t);
  const patch = await ownerCall(fixture, 'PATCH', '/api/auth/config', {
    values: { 'password.minLength': 20 },
    reason: 'raise password floor for shared counter room',
  });
  assert.equal(patch.status, 200, patch.text);

  const shortCreate = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'shortpass',
    displayName: 'Short Pass',
    password: 'a'.repeat(15),
    roles: ['cashier'],
    locationScopeMode: 'all',
  });
  assert.equal(shortCreate.status, 400, `password below configured floor must be rejected: ${shortCreate.text}`);
  assert.equal(fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_users WHERE username = \'shortpass\'').get()?.count, 0);

  const okCreate = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'longpass',
    displayName: 'Long Pass',
    password: 'b'.repeat(20),
    roles: ['cashier'],
    locationScopeMode: 'all',
  });
  assert.equal(okCreate.status, 201, okCreate.text);

  const login = await loginUser(fixture, 'longpass', 'b'.repeat(20));
  const weakChange = await callAs(fixture.port, login, 'POST', '/api/auth/change-secret', {
    currentPassword: 'b'.repeat(20),
    password: 'c'.repeat(15),
  });
  assert.equal(weakChange.status, 400, `change-secret below configured floor must be a validation error: ${weakChange.text}`);
  const stillVerifies = await loginUser(fixture, 'longpass', 'b'.repeat(20));
  assert.ok(stillVerifies.cookies.size > 0, 'rejected weak change must not rotate the credential');

  const strongChange = await callAs(fixture.port, login, 'POST', '/api/auth/change-secret', {
    currentPassword: 'b'.repeat(20),
    password: 'd'.repeat(20),
  });
  assert.equal(strongChange.status, 200, strongChange.text);
});

test('configured pin length policy is enforced in change-secret consistently with reset-secret', async (t) => {
  const fixture = await startFixture(t);
  insertUser(fixture.db, { username: 'pinuser', roleKey: 'cashier' });
  const login = await loginUser(fixture, 'pinuser');

  const patch = await ownerCall(fixture, 'PATCH', '/api/auth/config', {
    values: { 'pin.length': 4 },
    reason: 'counter uses four digit quick pins',
  });
  assert.equal(patch.status, 200, patch.text);

  const staleDefaultLength = await callAs(fixture.port, login, 'POST', '/api/auth/change-secret', {
    currentPassword: USER_PASSWORD,
    pin: '123456',
  });
  assert.equal(staleDefaultLength.status, 400, `six digits must be rejected once pin.length is configured to 4: ${staleDefaultLength.text}`);
  const untouchRow = fixture.db.prepare('SELECT pin_verifier, pin_enabled FROM auth_users WHERE username = ?')
    .get('pinuser') as { pin_verifier: string | null; pin_enabled: number };
  assert.equal(untouchRow.pin_verifier, null, 'rejected pin change must not rotate the credential');

  const change = await callAs(fixture.port, login, 'POST', '/api/auth/change-secret', {
    currentPassword: USER_PASSWORD,
    pin: '1234',
  });
  assert.equal(change.status, 200, `a pin matching the configured length must be accepted: ${change.text}`);
  storeCookies(login.cookies, change.headers);
  login.csrfToken = change.json.csrfToken;
  const changedRow = fixture.db.prepare('SELECT pin_verifier, pin_enabled FROM auth_users WHERE username = ?')
    .get('pinuser') as { pin_verifier: string | null; pin_enabled: number };
  assert.equal(changedRow.pin_enabled, 1);
  assert.ok(changedRow.pin_verifier !== null && verifyPin('1234', changedRow.pin_verifier));

  const resetTooLong = await ownerCall(fixture, 'POST', '/api/auth/users/usr_pinuser_admin_test/reset-secret', {
    reason: 'reset-secret must enforce the same configured length',
    resetPassword: false,
    pin: '123456',
  });
  assert.equal(resetTooLong.status, 400, `reset-secret consistency anchor: ${resetTooLong.text}`);
  const reset = await ownerCall(fixture, 'POST', '/api/auth/users/usr_pinuser_admin_test/reset-secret', {
    reason: 'rotate counter pin under configured policy',
    resetPassword: false,
    pin: '9876',
  });
  assert.equal(reset.status, 200, reset.text);
  const resetRow = fixture.db.prepare('SELECT pin_verifier FROM auth_users WHERE username = ?')
    .get('pinuser') as { pin_verifier: string | null };
  assert.ok(resetRow.pin_verifier !== null && verifyPin('9876', resetRow.pin_verifier));

  const restore = await ownerCall(fixture, 'PATCH', '/api/auth/config', {
    values: { 'pin.length': 8 },
    reason: 'lengthen counter pins',
  });
  assert.equal(restore.status, 200, restore.text);
  const loginAgain = await loginUser(fixture, 'pinuser');
  const shortNow = await callAs(fixture.port, loginAgain, 'POST', '/api/auth/change-secret', {
    currentPassword: USER_PASSWORD,
    pin: '1234',
  });
  assert.equal(shortNow.status, 400, `four digits must be rejected once pin.length is configured to 8: ${shortNow.text}`);
});

test('create-user requires an explicit location scope decision instead of defaulting to all locations', async (t) => {
  const fixture = await startFixture(t);
  const omitted = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'noscope',
    displayName: 'No Scope',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
  });
  assert.equal(omitted.status, 400, `omitting locationScopeMode must fail closed: ${omitted.text}`);
  assert.equal(fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_users WHERE username = \'noscope\'').get()?.count, 0);

  const explicitAll = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'scopedall',
    displayName: 'Scoped All',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
    locationScopeMode: 'all',
  });
  assert.equal(explicitAll.status, 201, explicitAll.text);
  assert.equal(explicitAll.json.locationScopeMode, 'all');

  const explicitSelected = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'scopedselected',
    displayName: 'Scoped Selected',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
    locationScopeMode: 'selected',
    locationIds: [1],
  });
  assert.equal(explicitSelected.status, 201, explicitSelected.text);
  assert.equal(explicitSelected.json.locationScopeMode, 'selected');
  assert.deepEqual(explicitSelected.json.locationIds, [1]);
});

test('owner role final audit reader and last active owner protections reject lockout configurations', async (t) => {
  const fixture = await startFixture(t);
  insertUser(fixture.db, { username: 'admin', roleKey: 'admin' });
  const admin = await loginUser(fixture, 'admin');
  const adminUserId = fixture.db.prepare('SELECT id FROM auth_users WHERE username = \'admin\'').get()?.id as string;

  // Self-deny is rejected at write time for every key, so this attempt never
  // reaches the final-audit-reader control invariant: the write-time prohibition
  // is the earlier and more fundamental rejection.
  const denyAudit = await ownerCall(fixture, 'PATCH', `/api/auth/users/${fixture.ownerId}`, {
    permissions: { 'audit.read': 'deny' },
    reason: 'test final audit reader',
  });
  assert.equal(denyAudit.status, 409);
  const deniedPermission = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(deniedPermission);
  assert.match(String(deniedPermission.reason), /deny override on their own user/i);

  const disableSelf = await ownerCall(fixture, 'POST', `/api/auth/users/${fixture.ownerId}/disable`, {
    reason: 'test last owner',
  });
  assert.equal(disableSelf.status, 409);

  const adminDisablesOwner = await callAs(fixture.port, admin, 'POST', `/api/auth/users/${fixture.ownerId}/disable`, {
    reason: 'malicious disable',
  });
  assert.equal(adminDisablesOwner.status, 403);
  const deniedDisable = latestAudit(fixture.db, 'auth.user.disable', 'denied');
  assert.ok(deniedDisable);
  assert.equal(deniedDisable.actor_user_id, adminUserId);

  const removeOwnerRoleAudit = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${roleId(fixture.db, 'owner')}`, {
    permissions: { 'audit.read': null },
    reason: 'test final audit reader through role template',
  });
  assert.equal(removeOwnerRoleAudit.status, 409);
  const deniedRolePermission = latestAudit(fixture.db, 'auth.permission.change', 'denied');
  assert.ok(deniedRolePermission);
  assert.match(String(deniedRolePermission.reason), /owner role permission template is immutable/i);

  const deactivateOwnerRole = await ownerCall(fixture, 'PATCH', `/api/auth/roles/${roleId(fixture.db, 'owner')}`, {
    active: false,
    reason: 'test protected role',
  });
  assert.equal(deactivateOwnerRole.status, 409);
  const ownerUser = fixture.db.prepare('SELECT status FROM auth_users WHERE id = ?').get(fixture.ownerId) as { status: string };
  assert.equal(ownerUser.status, 'active');
  const ownerRole = fixture.db.prepare('SELECT active FROM auth_roles WHERE key = \'owner\'').get() as { active: number };
  assert.equal(ownerRole.active, 1);

  const auditorUser = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'soleauditor',
    displayName: 'Sole Auditor',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
    locationScopeMode: 'all',
  });
  assert.equal(auditorUser.status, 201, auditorUser.text);
  const auditorRole = await ownerCall(fixture, 'POST', '/api/auth/roles', {
    key: 'auditor',
    name: 'Auditor',
    permissions: { 'audit.read': 'allow' },
    reason: 'delegate audit review',
  });
  assert.equal(auditorRole.status, 201, auditorRole.text);
  const assignAuditor = await ownerCall(fixture, 'PATCH', `/api/auth/users/${auditorUser.json.id}`, {
    roles: ['auditor'],
    reason: 'make delegated audit reader',
  });
  assert.equal(assignAuditor.status, 200, assignAuditor.text);
  // Even with a second audit reader in place — so the control invariant would
  // not fire — the owner can no longer delegate audit reading by denying
  // themselves through the API: self-deny is prohibited at write time. The old
  // expectation of 200 here blessed emergent behavior, not spec.
  const ownerDelegatesAudit = await ownerCall(fixture, 'PATCH', `/api/auth/users/${fixture.ownerId}`, {
    permissions: { 'audit.read': 'deny' },
    reason: 'owner delegates audit reading while retaining owner role',
  });
  assert.equal(ownerDelegatesAudit.status, 409, ownerDelegatesAudit.text);
  // The owner-carries-an-audit.read-deny state remains legitimate when the deny
  // was placed by a different full-power actor (e.g. another owner in a
  // multi-owner install), so the final-audit-reader protection below is tested
  // against that state seeded directly, exactly as other tests seed overrides.
  addUserOverride(fixture.db, fixture.ownerId, 'audit.read', 'deny', fixture.ownerId);
  const ownerRelogin = await loginUser(fixture, OWNER_USERNAME, OWNER_PASSWORD);
  const deactivateSoleAuditRole = await callAs(fixture.port, ownerRelogin, 'PATCH', `/api/auth/roles/${auditorRole.json.id}`, {
    active: false,
    reason: 'attempt to deactivate final audit reader role',
  });
  assert.equal(deactivateSoleAuditRole.status, 409);
});

test('disable and enable revoke target sessions without resurrecting them and audit old to new status', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const cashierLogin = await loginUser(fixture, 'cashier');
  const sessionId = cashierLogin.json.session.id;
  const beforeVersion = Number((fixture.db.prepare('SELECT auth_version FROM auth_users WHERE id = ?').get(cashier.id) as { auth_version: number }).auth_version);

  const disable = await ownerCall(fixture, 'POST', `/api/auth/users/${cashier.id}/disable`, { reason: 'closing shift incident' });
  assert.equal(disable.status, 200, disable.text);
  assert.equal(disable.json.status, 'disabled');
  const disabledUser = fixture.db.prepare('SELECT status, auth_version, disabled_reason FROM auth_users WHERE id = ?')
    .get(cashier.id) as { status: string; auth_version: number; disabled_reason: string };
  assert.equal(disabledUser.status, 'disabled');
  assert.equal(disabledUser.auth_version, beforeVersion + 1);
  assert.equal(disabledUser.disabled_reason, 'closing shift incident');
  const session = fixture.db.prepare('SELECT revoked_at, revocation_reason FROM auth_sessions WHERE id = ?')
    .get(sessionId) as { revoked_at: string | null; revocation_reason: string | null };
  assert.ok(session.revoked_at !== null);
  assert.equal(session.revocation_reason, 'user-disabled');
  assert.equal((await callAs(fixture.port, cashierLogin, 'GET', '/api/auth/me')).status, 401);
  const disableAudit = latestAudit(fixture.db, 'auth.user.disable', 'success');
  assert.ok(disableAudit);
  assert.equal(parseJsonColumn(disableAudit, 'before_json').status, 'active');
  assert.equal(parseJsonColumn(disableAudit, 'after_json').status, 'disabled');

  const enable = await ownerCall(fixture, 'POST', `/api/auth/users/${cashier.id}/enable`, { reason: 'investigation complete' });
  assert.equal(enable.status, 200, enable.text);
  assert.equal((await callAs(fixture.port, cashierLogin, 'GET', '/api/auth/me')).status, 401);
  const replacementLogin = await loginUser(fixture, 'cashier');
  assert.equal((await callAs(fixture.port, replacementLogin, 'GET', '/api/auth/me')).status, 200);
});

test('permission override and role assignment changes bump target auth version and invalidate existing sessions', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const cashierLogin = await loginUser(fixture, 'cashier');
  const beforeVersion = Number((fixture.db.prepare('SELECT auth_version FROM auth_users WHERE id = ?').get(cashier.id) as { auth_version: number }).auth_version);

  const override = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.price_override': 'allow' },
    reason: 'temporary supervisor',
  });
  assert.equal(override.status, 200, override.text);
  assert.equal(Number((fixture.db.prepare('SELECT auth_version FROM auth_users WHERE id = ?').get(cashier.id) as { auth_version: number }).auth_version), beforeVersion + 1);
  assert.equal((await callAs(fixture.port, cashierLogin, 'GET', '/api/auth/me')).status, 401);

  const secondLogin = await loginUser(fixture, 'cashier');
  insertRoleWithPermissions(fixture.db, 'stock-admin', ['inventory.adjust.create']);
  const assign = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    roles: ['cashier', 'stock-admin'],
    reason: 'inventory duty',
  });
  assert.equal(assign.status, 200, assign.text);
  assert.equal((await callAs(fixture.port, secondLogin, 'GET', '/api/auth/me')).status, 401);
  const userAudit = latestAudit(fixture.db, 'auth.user.update', 'success');
  assert.ok(userAudit);
  assert.deepEqual(parseJsonColumn(userAudit, 'before_json').roles, ['cashier']);
  assert.deepEqual(parseJsonColumn(userAudit, 'after_json').roles, ['cashier', 'stock-admin']);
});

test('unlock clears only the target user login throttle and does not revoke a live session', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const cashierLogin = await loginUser(fixture, 'cashier');
  fixture.db.prepare(`
    INSERT INTO auth_login_throttle(username_key, device_id, failed_count, locked_until)
    VALUES ('cashier', ?, 5, ?)
  `).run(fixture.ownerDeviceId, new Date(Date.now() + 5 * 60_000).toISOString());

  const unlock = await ownerCall(fixture, 'POST', `/api/auth/users/${cashier.id}/unlock`, { reason: 'owner verified mistake' });
  assert.equal(unlock.status, 200, unlock.text);
  assert.equal(fixture.db.prepare(`
    SELECT COUNT(*) AS count FROM auth_login_throttle WHERE username_key = 'cashier' AND device_id = ?
  `).get(fixture.ownerDeviceId)?.count, 0);
  assert.equal((await callAs(fixture.port, cashierLogin, 'GET', '/api/auth/me')).status, 200);
  const session = fixture.db.prepare('SELECT revoked_at FROM auth_sessions WHERE id = ?')
    .get(cashierLogin.json.session.id) as { revoked_at: string | null };
  assert.equal(session.revoked_at, null);
  const audit = latestAudit(fixture.db, 'auth.user.unlock', 'success');
  assert.ok(audit);
  assert.equal(audit.object_id, cashier.id);
});

test('reset-secret returns a server generated temporary secret once revokes sessions hides plaintext and manages PIN explicitly', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const cashierLogin = await loginUser(fixture, 'cashier');

  const reset = await ownerCall(fixture, 'POST', `/api/auth/users/${cashier.id}/reset-secret`, { reason: 'credential compromised' });
  assert.equal(reset.status, 200, reset.text);
  assert.equal(typeof reset.json.temporaryPassword, 'string');
  assert.match(reset.json.temporaryPassword, /^[A-Za-z0-9_-]{24}$/);
  assert.equal(reset.json.user.mustChangePassword, true);
  assert.equal((await callAs(fixture.port, cashierLogin, 'GET', '/api/auth/me')).status, 401);
  const resetAudit = latestAudit(fixture.db, 'auth.secret.reset', 'success');
  assert.ok(resetAudit);
  assert.equal(JSON.stringify(auditRows(fixture.db)).includes(reset.json.temporaryPassword), false, 'temporary password leaked into audit');
  assert.equal(reset.text.includes('password_verifier'), false);

  const temporaryLogin = await loginUser(fixture, 'cashier', reset.json.temporaryPassword);
  assert.equal((await callAs(fixture.port, temporaryLogin, 'GET', '/api/bootstrap')).status, 403);
  const pinReset = await ownerCall(fixture, 'POST', `/api/auth/users/${cashier.id}/reset-secret`, {
    reason: 'rotate counter PIN',
    resetPassword: false,
    pin: PIN,
  });
  assert.equal(pinReset.status, 200, pinReset.text);
  assert.equal('temporaryPassword' in pinReset.json, false);
  const pinRow = fixture.db.prepare('SELECT pin_verifier, pin_enabled FROM auth_users WHERE id = ?')
    .get(cashier.id) as { pin_verifier: string | null; pin_enabled: number };
  assert.equal(pinRow.pin_enabled, 1);
  assert.ok(pinRow.pin_verifier !== null && verifyPin(PIN, pinRow.pin_verifier));
  assert.equal(JSON.stringify(auditRows(fixture.db)).includes(PIN), false, 'PIN leaked into audit');

  const pinClear = await ownerCall(fixture, 'POST', `/api/auth/users/${cashier.id}/reset-secret`, {
    reason: 'PIN no longer used',
    resetPassword: false,
    pin: null,
  });
  assert.equal(pinClear.status, 200, pinClear.text);
  const cleared = fixture.db.prepare('SELECT pin_verifier, pin_enabled FROM auth_users WHERE id = ?')
    .get(cashier.id) as { pin_verifier: string | null; pin_enabled: number };
  assert.equal(cleared.pin_enabled, 0);
  assert.equal(cleared.pin_verifier, null);
});

test('device enrollment consumption revocation and location assignment are administered with audit and invalidate device sessions', async (t) => {
  const fixture = await startFixture(t);
  insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const enrollment = await ownerCall(fixture, 'POST', '/api/auth/devices/enrollments', {
    deviceName: 'Counter test device',
    deviceType: 'counter',
    locationId: 1,
  });
  assert.equal(enrollment.status, 201, enrollment.text);
  assert.match(enrollment.json.enrollmentId, /^enr_[0-9a-f-]{36}$/);
  assert.match(enrollment.json.code, /^[0-9]{10}$/);
  const enrollmentRow = fixture.db.prepare('SELECT code_hash, device_name, device_type, location_id FROM auth_device_enrollments WHERE id = ?')
    .get(enrollment.json.enrollmentId) as { code_hash: string; device_name: string; device_type: string; location_id: number };
  assert.notEqual(enrollmentRow.code_hash, enrollment.json.code);
  assert.equal(enrollmentRow.device_name, 'Counter test device');
  assert.equal(enrollmentRow.device_type, 'counter');
  assert.equal(enrollmentRow.location_id, 1);
  const enrollmentAudit = latestAudit(fixture.db, 'auth.device.enrollment_created', 'success');
  assert.ok(enrollmentAudit, 'enrollment creation must be audited without exposing the code');
  assert.equal(enrollmentAudit.actor_user_id, fixture.ownerId);
  assert.equal(parseJsonColumn(enrollmentAudit, 'after_json').locationId, 1);
  assert.equal(typeof enrollmentAudit.network_context_json, 'string');
  assert.equal(JSON.stringify(enrollmentAudit).includes(enrollment.json.code), false);

  const consumed = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: enrollment.json.code });
  assert.equal(consumed.status, 201, consumed.text);
  const counterCookies = cookieJarFrom(consumed.headers);
  const counterLogin = await loginWithDevice(fixture, counterCookies, 'cashier', USER_PASSWORD);
  assert.equal((await callAs(fixture.port, counterLogin, 'GET', '/api/auth/me')).status, 200);

  const devices = await ownerCall(fixture, 'GET', '/api/auth/devices');
  assert.equal(devices.status, 200);
  const device = devices.json.find((row: any) => row.id === consumed.json.deviceId);
  assert.ok(device, 'enrolled device missing from administration list');
  assert.equal(device.locationId, 1);
  assert.equal(device.status, 'active');
  assert.equal('secretHash' in device, false);

  const revoke = await ownerCall(fixture, 'POST', `/api/auth/devices/${consumed.json.deviceId}/revoke`, { reason: 'device retired' });
  assert.equal(revoke.status, 200, revoke.text);
  assert.equal(revoke.json.status, 'revoked');
  assert.equal((await callAs(fixture.port, counterLogin, 'GET', '/api/auth/me')).status, 401);
  const enrolledAudit = latestAudit(fixture.db, 'auth.device.enrolled', 'success');
  assert.ok(enrolledAudit);
  assert.equal(parseJsonColumn(enrolledAudit, 'after_json').locationId, 1);
  const revokeAudit = latestAudit(fixture.db, 'auth.device.revoked', 'success');
  assert.ok(revokeAudit);
  assert.equal(parseJsonColumn(revokeAudit, 'before_json').status, 'active');
  assert.equal(parseJsonColumn(revokeAudit, 'after_json').status, 'revoked');
  assert.equal(revokeAudit.reason, 'device retired');
});

test('effective access explains role grants user overrides and final resolution for every registered permission', async (t) => {
  const fixture = await startFixture(t);
  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const grant = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.price_override': 'allow' },
    reason: 'temporary supervisor',
  });
  assert.equal(grant.status, 200, grant.text);

  const access = await ownerCall(fixture, 'GET', `/api/auth/effective-access?userId=${encodeURIComponent(cashier.id)}`);
  assert.equal(access.status, 200, access.text);
  assert.equal(access.json.user.id, cashier.id);
  assert.ok(Array.isArray(access.json.roles));
  assert.ok(access.json.roles.includes('cashier'));
  assert.ok(Array.isArray(access.json.access));
  assert.ok(access.json.access.length > 30);
  const saleCreate = access.json.access.find((row: any) => row.key === 'sale.create');
  assert.equal(saleCreate.allowed, true);
  assert.equal(saleCreate.source, 'role');
  const override = access.json.access.find((row: any) => row.key === 'sale.price_override');
  assert.equal(override.allowed, true);
  assert.equal(override.effect, 'allow');
  assert.equal(override.source, 'user-override');
  const auditRead = access.json.access.find((row: any) => row.key === 'audit.read');
  assert.equal(auditRead.allowed, false);
  assert.equal(auditRead.effect, 'default-deny');

  assert.equal((await ownerCall(fixture, 'GET', '/api/auth/effective-access?userId=usr_missing')).status, 404);
});

test('configuration patch validates owner safe bounds writes old to new audit and rejects malformed keys atomically', async (t) => {
  const fixture = await startFixture(t);
  const initial = await ownerCall(fixture, 'GET', '/api/auth/config');
  assert.equal(initial.status, 200);
  assert.equal(initial.json['pin.enabled'], true);
  assert.equal(initial.json['pin.length'], 6);

  const patch = await ownerCall(fixture, 'PATCH', '/api/auth/config', {
    values: { 'pin.enabled': false, 'pin.length': 4 },
    reason: 'counter uses long passwords only',
  });
  assert.equal(patch.status, 200, patch.text);
  assert.equal(patch.json['pin.enabled'], false);
  assert.equal(patch.json['pin.length'], 4);
  const audit = latestAudit(fixture.db, 'auth.config.change', 'success');
  assert.ok(audit);
  assert.equal(parseJsonColumn(audit, 'before_json').values['pin.enabled'], true);
  assert.equal(parseJsonColumn(audit, 'after_json').values['pin.enabled'], false);
  assert.equal(audit.reason, 'counter uses long passwords only');

  const beforeRows = fixture.db.prepare('SELECT key, value_json FROM auth_config ORDER BY key').all();
  const invalid = await ownerCall(fixture, 'PATCH', '/api/auth/config', {
    values: { 'password.minLength': 9, 'unknown.security': true },
    reason: 'weaken password',
  });
  assert.equal(invalid.status, 400);
  const afterRows = fixture.db.prepare('SELECT key, value_json FROM auth_config ORDER BY key').all();
  assert.deepEqual(afterRows, beforeRows);
});

test('policy rules are created updated deactivated atomically audited and never physically deleted', async (t) => {
  const fixture = await startFixture(t);
  const create = await ownerCall(fixture, 'POST', '/api/auth/policies', {
    actionType: 'sale.price_override',
    subjectType: 'global',
    subjectId: null,
    locationId: null,
    metric: 'amount_minor',
    operator: 'gt',
    limitValue: '10000',
    requiresApproval: true,
    deny: false,
    priority: 10,
    reason: 'owner approval threshold',
  });
  assert.equal(create.status, 201, create.text);
  assert.match(create.json.id, /^pol_[0-9a-f-]{36}$/);
  assert.equal(create.json.limitValue, '10000');

  const update = await ownerCall(fixture, 'PATCH', `/api/auth/policies/${create.json.id}`, {
    limitValue: 20000,
    priority: 20,
    reason: 'threshold increased',
  });
  assert.equal(update.status, 200, update.text);
  assert.equal(update.json.limitValue, '20000');
  assert.equal(update.json.priority, 20);
  const updateAudit = latestAudit(fixture.db, 'auth.policy.update', 'success');
  assert.ok(updateAudit);
  assert.equal(parseJsonColumn(updateAudit, 'before_json').limitValue, '10000');
  assert.equal(parseJsonColumn(updateAudit, 'after_json').limitValue, '20000');
  assert.equal(updateAudit.reason, 'threshold increased');

  const invalid = await ownerCall(fixture, 'POST', '/api/auth/policies', {
    actionType: 'sale.price_override',
    subjectType: 'global',
    requiresApproval: true,
    deny: true,
    reason: 'ambiguous rule',
  });
  assert.equal(invalid.status, 400);

  const deactivate = await ownerCall(fixture, 'PATCH', `/api/auth/policies/${create.json.id}`, {
    active: false,
    reason: 'replaced by newer policy',
  });
  assert.equal(deactivate.status, 200, deactivate.text);
  const rows = fixture.db.prepare('SELECT id, active FROM auth_policy_rules').all() as Array<{ id: string; active: number }>;
  assert.equal(rows.filter((row) => row.id === create.json.id).length, 1, 'policy row must not be physically deleted');
  assert.equal(rows.find((row) => row.id === create.json.id)?.active, 0);
  const list = await ownerCall(fixture, 'GET', '/api/auth/policies');
  assert.equal(list.status, 200);
  assert.ok(list.json.some((row: any) => row.id === create.json.id && row.active === false));
});

test('administration input caps unknown fields and sanitized failures are enforced', async (t) => {
  const fixture = await startFixture(t);
  const longIdentifier = 'x'.repeat(129);
  const longReason = 'r'.repeat(501);

  const createLongUsername = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: longIdentifier,
    displayName: 'Long User',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
  });
  assert.equal(createLongUsername.status, 400);
  assert.equal(createLongUsername.text.includes(longIdentifier), false);

  const unknownField = await ownerCall(fixture, 'POST', '/api/auth/users', {
    username: 'unknownfield',
    displayName: 'Unknown Field',
    password: TEMP_PASSWORD,
    roles: ['cashier'],
    isAdmin: true,
  });
  assert.equal(unknownField.status, 400);

  const cashier = insertUser(fixture.db, { username: 'cashier', roleKey: 'cashier' });
  const longReasonResponse = await ownerCall(fixture, 'PATCH', `/api/auth/users/${cashier.id}`, {
    permissions: { 'sale.price_override': 'allow' },
    reason: longReason,
  });
  assert.equal(longReasonResponse.status, 400);

  const enrollment = await ownerCall(fixture, 'POST', '/api/auth/devices/enrollments', {
    deviceName: longIdentifier,
    deviceType: 'counter',
    locationId: 1,
  });
  assert.equal(enrollment.status, 400);

  const effective = await ownerCall(fixture, 'GET', `/api/auth/effective-access?userId=${longIdentifier}`);
  assert.equal(effective.status, 400);
  for (const response of [createLongUsername, unknownField, longReasonResponse, enrollment, effective]) {
    assert.ok(response.text.length < 300, `response leaks too much detail: ${response.text}`);
  }
});
