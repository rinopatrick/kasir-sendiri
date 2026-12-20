import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request, type Server } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { bootstrapOwner } from '../src/identity/bootstrap.ts';
import { writeAuditEvent } from '../src/identity/audit.ts';
import { hashPassword, hashPin, verifyPassword, verifyPin } from '../src/identity/credentials.ts';
import { createDeviceEnrollment } from '../src/identity/device-service.ts';
import { PERMISSION_KEYS, PUBLIC_ROUTES, ROUTE_PERMISSIONS } from '../src/identity/permission-registry.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { postPurchase, type Actor } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { createServer, createRouteDefinitions } from '../src/server/http.ts';
import {
  createRouter,
  DEVICE_COOKIE,
  SESSION_COOKIE,
  type RouteDefinition,
} from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const OWNER_USERNAME = 'owner';
const OWNER_PASSWORD = 'owner correct password';
const CASHIER_PASSWORD = 'cashier correct password';
const NEW_OWNER_PASSWORD = 'owner replacement password';
const PIN = '123456';
const COUNTER_SECRET = 'counter-device-secret-for-http-tests';

type CookieJar = Map<string, string>;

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
  cookies: CookieJar;
  csrfToken: string;
  bootstrapJson: any;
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
  options: { cookies?: CookieJar; headers?: Record<string, string>; localAddress?: string } = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(payload)),
      'user-agent': 'identity-http-auth-test',
      ...(options.headers ?? {}),
    };
    if (options.cookies && options.cookies.size > 0) {
      headers.cookie = [...options.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    const req = request({ host: '127.0.0.1', port, path, method, headers, localAddress: options.localAddress }, (res) => {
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

function authedCall(
  fixture: Fixture,
  method: string,
  path: string,
  body?: unknown,
  options: { csrf?: boolean; csrfToken?: string } = {},
): Promise<RawResponse> {
  const useCsrf = options.csrf !== false;
  return callRaw(fixture.port, method, path, body, {
    cookies: fixture.cookies,
    headers: useCsrf ? { 'x-csrf-token': options.csrfToken ?? fixture.csrfToken } : {},
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function startFixture(options: { bootstrap?: boolean } = {}): Promise<Fixture> {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  seedIdentityRoles(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const fixture: Fixture = { db, server, port, cookies: new Map(), csrfToken: '', bootstrapJson: null };
  if (options.bootstrap === true) {
    const response = await callRaw(port, 'POST', '/api/auth/bootstrap-owner', {
      username: OWNER_USERNAME,
      displayName: 'Store Owner',
      password: OWNER_PASSWORD,
      deviceName: 'Owner backoffice',
      locationId: 1,
    });
    assert.equal(response.status, 201);
    fixture.cookies = cookieJarFrom(response.headers);
    fixture.csrfToken = response.json.csrfToken;
    fixture.bootstrapJson = response.json;
  }
  return fixture;
}

function deviceOnlyCookies(fixture: Fixture): CookieJar {
  const deviceSecret = fixture.cookies.get(DEVICE_COOKIE);
  assert.ok(deviceSecret, 'fixture must have a device cookie');
  return new Map([[DEVICE_COOKIE, deviceSecret]]);
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `role ${key} missing`);
  return row.id;
}

let cachedCashierVerifier: string | undefined;
let cachedPinVerifier: string | undefined;
function cashierVerifier(): string {
  cachedCashierVerifier ??= hashPassword(CASHIER_PASSWORD);
  return cachedCashierVerifier;
}
function pinVerifier(): string {
  cachedPinVerifier ??= hashPin(PIN);
  return cachedPinVerifier;
}

function insertTestIdentityUser(
  db: DatabaseSync,
  input: {
    id: string;
    username: string;
    roleKey?: 'owner' | 'admin' | 'cashier' | null;
    permissions?: readonly string[];
    locationScopeMode?: 'all' | 'selected';
    locationScopes?: readonly number[];
  },
): { id: string; username: string } {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, NULL, 0, ?, 1)
  `).run(input.id, input.username, `User ${input.username}`, cashierVerifier(), input.locationScopeMode ?? 'all');
  for (const locationId of input.locationScopes ?? []) {
    db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(input.id, locationId);
  }
  if (input.roleKey !== null && input.roleKey !== undefined) {
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
      .run(input.id, roleId(db, input.roleKey), input.id);
  }
  for (const permission of input.permissions ?? []) {
    db.prepare(`
      INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
      VALUES (?, ?, 'allow', 'http test fixture explicit capability', ?)
    `).run(input.id, permission, input.id);
  }
  return { id: input.id, username: input.username };
}

function insertCashier(db: DatabaseSync): { id: string; username: string } {
  return insertTestIdentityUser(db, { id: 'usr_cashier_http', username: 'cashier', roleKey: 'cashier' });
}

async function loginWithPasswordOnFixture(
  fixture: Fixture,
  username: string,
  password: string,
): Promise<RawResponse> {
  return callRaw(fixture.port, 'POST', '/api/auth/login', { username, password }, { cookies: deviceOnlyCookies(fixture) });
}

async function loginFixtureUser(
  fixture: Fixture,
  username: string,
  deviceCookies: CookieJar = deviceOnlyCookies(fixture),
): Promise<{ cookies: CookieJar; csrfToken: string }> {
  const login = await callRaw(fixture.port, 'POST', '/api/auth/login', { username, password: CASHIER_PASSWORD }, { cookies: deviceCookies });
  assert.equal(login.status, 200, login.text);
  const cookies = new Map(deviceCookies);
  storeCookies(cookies, login.headers);
  return { cookies, csrfToken: login.json.csrfToken };
}

async function loginCashier(fixture: Fixture): Promise<{ cookies: CookieJar; csrfToken: string; userId: string }> {
  const cashier = insertCashier(fixture.db);
  const login = await loginFixtureUser(fixture, cashier.username);
  return { ...login, userId: cashier.id };
}

function callAs(
  fixture: Fixture,
  auth: { cookies: CookieJar; csrfToken: string },
  method: string,
  path: string,
  body?: unknown,
): Promise<RawResponse> {
  return callRaw(fixture.port, method, path, body, {
    cookies: auth.cookies,
    headers: { 'x-csrf-token': auth.csrfToken },
  });
}

function bootstrapActor(fixture: Fixture): ActorContext {
  return {
    userId: fixture.bootstrapJson.user.id,
    username: fixture.bootstrapJson.user.username,
    displayName: fixture.bootstrapJson.user.displayName,
    sessionId: fixture.bootstrapJson.session.id,
    deviceId: fixture.bootstrapJson.device.id,
    deviceType: fixture.bootstrapJson.device.type,
    locationId: fixture.bootstrapJson.device.locationId,
    roles: fixture.bootstrapJson.roles,
    isRemote: fixture.bootstrapJson.session.isRemote,
    authVersion: 1,
    credentialKind: 'password',
  };
}

async function enrollDeviceCookies(fixture: Fixture, locationId: number | null): Promise<CookieJar> {
  const enrollment = createDeviceEnrollment(fixture.db, bootstrapActor(fixture), {
    deviceName: `HTTP test unbound device ${crypto.randomUUID()}`,
    deviceType: 'backoffice',
    locationId,
  });
  const enrolled = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(enrolled.status, 201, enrolled.text);
  return cookieJarFrom(enrolled.headers);
}

function insertCounterDevice(db: DatabaseSync, enrolledBy: string): void {
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES ('dev_counter_http', 'Counter HTTP', 'counter', 1, 'active', ?, ?)
  `).run(sha256Hex(COUNTER_SECRET), enrolledBy);
}

function auditRows(db: DatabaseSync): Array<Record<string, unknown>> {
  return db.prepare('SELECT * FROM audit_events ORDER BY id').all() as Array<Record<string, unknown>>;
}

function auditText(db: DatabaseSync): string {
  return JSON.stringify(auditRows(db));
}

function assertSecretCookie(headers: IncomingHttpHeaders, name: string): string {
  const rows = headers['set-cookie'] ?? [];
  const cookie = rows.find((row) => row.startsWith(`${name}=`));
  assert.ok(cookie, `${name} cookie missing`);
  assert.match(cookie, /(?:^|;\s*)HttpOnly(?:;|$)/);
  assert.match(cookie, /(?:^|;\s*)SameSite=Strict(?:;|$)/);
  assert.match(cookie, /(?:^|;\s*)Path=\/(?:;|$)/);
  return cookie;
}

test('route table is explicit complete and unauthenticated handlers are denied before execution', async (t) => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const definitions = createRouteDefinitions(db);
  assert.ok(definitions.length > 0);

  const seen = new Set<string>();
  for (const route of definitions) {
    const key = `${route.method} ${route.path}`;
    assert.equal(seen.has(key), false, `duplicate route ${key}`);
    seen.add(key);
    if (route.auth === 'public') {
      assert.equal(route.permission, undefined, `public route must not carry a permission: ${key}`);
      assert.equal(route.csrf, false, `public route cannot require session CSRF: ${key}`);
    } else {
      assert.equal(route.auth, 'required');
      assert.ok(route.permission, `required route missing permission: ${key}`);
      assert.ok(PERMISSION_KEYS.includes(route.permission), `unknown route permission: ${route.permission}`);
    }
    assert.equal(typeof route.handler, 'function');
  }

  const actualPublic = definitions
    .filter((route) => route.auth === 'public')
    .map((route) => `${route.method} ${route.path}`)
    .sort();
  const expectedPublic = PUBLIC_ROUTES.map((route) => `${route.method} ${route.path}`).sort();
  assert.deepEqual(actualPublic, expectedPublic);
  for (const expected of ROUTE_PERMISSIONS) {
    const actual = definitions.find((route) => route.method === expected.method && route.path === expected.path);
    assert.ok(actual, `missing operational route ${expected.method} ${expected.path}`);
    assert.equal(actual.auth, 'required');
    assert.equal(actual.permission, expected.permission);
  }

  const invalidRoute = {
    method: 'GET',
    path: '/invalid-without-permission',
    auth: 'required',
    csrf: false,
    handler: () => ({}),
  } as unknown as RouteDefinition;
  assert.throws(() => createRouter(db, [invalidRoute]), /permission/i);

  let executed = false;
  const probeServer = createRouter(db, [{
    method: 'GET',
    path: '/probe-protected',
    permission: 'bootstrap.read',
    auth: 'required',
    csrf: false,
    handler: () => { executed = true; return { ok: true }; },
  }]);
  t.after(async () => { await close(probeServer); });
  await new Promise<void>((resolve) => probeServer.listen(0, '127.0.0.1', resolve));
  const port = (probeServer.address() as AddressInfo).port;
  const denied = await callRaw(port, 'GET', '/probe-protected');
  assert.equal(denied.status, 401);
  assert.match(denied.json.error, /login|authentication/i);
  assert.equal(executed, false, 'handler executed before authentication');
  assert.equal((await callRaw(port, 'GET', '/not-registered')).status, 404);
  assert.equal(executed, false);
  db.close();
});

test('unauthenticated operational endpoints are denied before handler execution', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const response = await callRaw(fixture.port, 'GET', '/api/bootstrap');
  assert.equal(response.status, 401);
  assert.match(response.json.error, /login|authentication/i);
  assert.equal(response.json.locations, undefined);
});

function rawBodyRequest(
  port: number,
  method: string,
  path: string,
  rawBody: string,
  headers: Record<string, string>,
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-length': String(Buffer.byteLength(rawBody)), 'user-agent': 'identity-http-auth-test', ...headers },
    }, (res) => {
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
    req.end(rawBody);
  });
}

test('json api mutations reject non-json content types so cross-origin forms cannot reach handlers', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  // Classic loopback CSRF shape: a cross-origin HTML form cannot send
  // application/json without a preflight, but it can post text/plain or
  // application/x-www-form-urlencoded with a JSON-looking payload. Every JSON
  // mutation surface must reject those before the body is ever parsed.
  const loginBody = JSON.stringify({ username: OWNER_USERNAME, password: OWNER_PASSWORD });
  const textPlainLogin = await rawBodyRequest(fixture.port, 'POST', '/api/auth/login', loginBody, { 'content-type': 'text/plain' });
  assert.equal(textPlainLogin.status, 415);
  assert.equal(textPlainLogin.json.code, 'unsupported_media_type');

  const formLogin = await rawBodyRequest(fixture.port, 'POST', '/api/auth/login', loginBody, { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal(formLogin.status, 415);
  assert.equal(formLogin.json.code, 'unsupported_media_type');

  const bootstrapBody = JSON.stringify({ username: 'csrf-owner', displayName: 'CSRF', password: 'csrf bootstrap password', deviceName: 'csrf device', locationId: 1 });
  const textPlainBootstrap = await rawBodyRequest(fixture.port, 'POST', '/api/auth/bootstrap-owner', bootstrapBody, { 'content-type': 'text/plain' });
  assert.equal(textPlainBootstrap.status, 415);
  assert.equal(textPlainBootstrap.json.code, 'unsupported_media_type');

  const noContentType = await rawBodyRequest(fixture.port, 'POST', '/api/auth/login', loginBody, {});
  assert.equal(noContentType.status, 415);
  assert.equal(noContentType.json.code, 'unsupported_media_type');

  // Enforcement is global on mutations, not only the pre-auth endpoints: an
  // authenticated operational mutation posted as text/plain must fail the same
  // gate before authentication, CSRF, or the handler run.
  const drawerBody = JSON.stringify({ locationId: 1, openingFloat: 1000, idempotencyKey: 'ct-gate-drawer' });
  const textPlainDrawer = await rawBodyRequest(fixture.port, 'POST', '/api/drawer/open', drawerBody, {
    'content-type': 'text/plain',
    'x-csrf-token': fixture.csrfToken,
    cookie: [...fixture.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; '),
  });
  assert.equal(textPlainDrawer.status, 415);

  // The legitimate JSON clients keep working: exact media type, case-insensitive
  // with optional parameters, and the control path reaches credential verification.
  const charsetLogin = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: OWNER_USERNAME, password: 'wrong password' }, {
    cookies: deviceOnlyCookies(fixture),
    headers: { 'content-type': 'Application/JSON; charset=utf-8' },
  });
  assert.equal(charsetLogin.status, 401);
  assert.equal(charsetLogin.json.code, 'invalid_credentials');

  const controlLogin = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: OWNER_USERNAME, password: 'wrong password' }, { cookies: deviceOnlyCookies(fixture) });
  assert.equal(controlLogin.status, 401);
  assert.equal(controlLogin.json.code, 'invalid_credentials');

  // Read-only endpoints carry no JSON mutation body and are untouched by the gate.
  const status = await rawBodyRequest(fixture.port, 'GET', '/api/auth/status', '', {});
  assert.equal(status.status, 200);
});

test('browser fetch metadata cross-site posts are rejected while same-origin and non-browser clients pass', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  // Modern browsers attach sec-fetch-site to every request. A cross-site value
  // on a mutation is never legitimate for this same-origin POS, so the router
  // rejects it as defense in depth even when the content type is correct.
  // Non-browser local clients (scripts, tests, integrations) send no fetch
  // metadata and are unaffected.
  const crossSite = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: OWNER_USERNAME, password: 'wrong password' }, {
    cookies: deviceOnlyCookies(fixture),
    headers: { 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.json.code, 'cross_site_request');

  const crossSiteBootstrap = await callRaw(fixture.port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'x', displayName: 'x', password: 'cross site password', deviceName: 'x', locationId: 1,
  }, { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(crossSiteBootstrap.status, 403);
  assert.equal(crossSiteBootstrap.json.code, 'cross_site_request');

  for (const value of ['same-origin', 'same-site', 'none']) {
    const allowed = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: OWNER_USERNAME, password: 'wrong password' }, {
      cookies: deviceOnlyCookies(fixture),
      headers: { 'sec-fetch-site': value },
    });
    assert.equal(allowed.status, 401, `sec-fetch-site ${value} must pass the metadata gate`);
    assert.equal(allowed.json.code, 'invalid_credentials');
  }
});

test('first owner bootstrap works once then closes forever with hashed secrets and audited network context', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const initial = await callRaw(fixture.port, 'GET', '/api/auth/status');
  assert.deepEqual(initial.json, { hasUsers: false, requiresSetup: true, pinLoginAvailable: false });

  const first = await callRaw(fixture.port, 'POST', '/api/auth/bootstrap-owner', {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Owner backoffice',
    locationId: 1,
  });
  assert.equal(first.status, 201);
  assert.match(first.json.csrfToken, /^[0-9a-f]{64}$/);
  assert.equal(first.json.user.username, OWNER_USERNAME);
  assert.equal(first.json.user.displayName, 'Store Owner');
  assert.equal(first.json.sessionToken, undefined);
  assert.equal(first.json.deviceSecret, undefined);
  assert.equal(first.json.password, undefined);

  const sessionCookie = assertSecretCookie(first.headers, SESSION_COOKIE);
  const deviceCookie = assertSecretCookie(first.headers, DEVICE_COOKIE);
  const jar = cookieJarFrom(first.headers);
  const sessionToken = jar.get(SESSION_COOKIE);
  const deviceSecret = jar.get(DEVICE_COOKIE);
  assert.ok(sessionToken);
  assert.ok(deviceSecret);
  assert.equal(sessionCookie.includes(sessionToken), true);
  assert.equal(deviceCookie.includes(deviceSecret), true);

  assert.deepEqual((await callRaw(fixture.port, 'GET', '/api/auth/status')).json, { hasUsers: true, requiresSetup: false, pinLoginAvailable: false });
  const second = await callRaw(fixture.port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'second-owner',
    displayName: 'Second Owner',
    password: 'another strong password',
    deviceName: 'Other device',
    locationId: 1,
  });
  assert.equal(second.status, 403);
  assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_users').get() as { count: number }).count, 1);

  const user = fixture.db.prepare('SELECT * FROM auth_users WHERE username = ?').get(OWNER_USERNAME) as Record<string, unknown>;
  assert.equal(user.must_change_password, 0);
  assert.equal(user.status, 'active');
  assert.notEqual(user.password_verifier, OWNER_PASSWORD);
  assert.equal(String(user.password_verifier).includes(OWNER_PASSWORD), false);
  const device = fixture.db.prepare('SELECT * FROM auth_devices WHERE enrolled_by = ?').get(String(user.id)) as Record<string, unknown>;
  assert.equal(device.type, 'backoffice');
  assert.equal(device.location_id, 1);
  assert.notEqual(device.secret_hash, deviceSecret);
  assert.equal(String(device.secret_hash).includes(deviceSecret), false);
  const session = fixture.db.prepare('SELECT * FROM auth_sessions WHERE user_id = ?').get(String(user.id)) as Record<string, unknown>;
  assert.equal(session.credential_kind, 'password');
  assert.notEqual(session.token_hash, sessionToken);
  assert.equal(String(session.token_hash).includes(sessionToken), false);
  assert.notEqual(session.csrf_hash, first.json.csrfToken);
  assert.equal(String(session.csrf_hash).includes(first.json.csrfToken), false);

  const bootstrapAudits = auditRows(fixture.db).filter((row) => row.action === 'auth.bootstrap.owner_created');
  assert.equal(bootstrapAudits.length, 1);
  assert.equal(bootstrapAudits[0].actor_user_id, user.id);
  assert.equal(bootstrapAudits[0].actor_session_id, session.id);
  assert.equal(bootstrapAudits[0].actor_device_id, device.id);
  assert.equal(typeof bootstrapAudits[0].network_context_json, 'string');
  const network = JSON.parse(String(bootstrapAudits[0].network_context_json)) as Record<string, unknown>;
  assert.equal(network.isLoopback, true);
  assert.equal(network.userAgent, 'identity-http-auth-test');
  assert.match(String(network.remoteAddress), /127\.0\.0\.1|::1|::ffff:127/);

  const secretsScan = `${auditText(fixture.db)}\n${JSON.stringify(user)}\n${JSON.stringify(device)}\n${JSON.stringify(session)}`;
  assert.equal(secretsScan.includes(OWNER_PASSWORD), false);
  assert.equal(secretsScan.includes(sessionToken), false);
  assert.equal(secretsScan.includes(deviceSecret), false);
});

test('login uses server-derived device and remote context sets httponly cookies and mutations require csrf', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  const login = await callRaw(fixture.port, 'POST', '/api/auth/login', {
    username: OWNER_USERNAME,
    password: OWNER_PASSWORD,
    deviceId: 'client-asserted-device',
    deviceSecret: 'client-asserted-secret',
    isRemote: true,
    role: 'admin',
    permissions: ['remote.admin'],
  }, { cookies: deviceOnlyCookies(fixture) });
  assert.equal(login.status, 200);
  assert.equal(login.json.session.isRemote, false, 'client isRemote assertion must not become authority');
  assert.equal(login.json.user.username, OWNER_USERNAME);
  assert.match(login.json.csrfToken, /^[0-9a-f]{64}$/);
  assert.equal(login.json.sessionToken, undefined);
  assertSecretCookie(login.headers, SESSION_COOKIE);
  assertSecretCookie(login.headers, DEVICE_COOKIE);

  fixture.cookies = deviceOnlyCookies(fixture);
  storeCookies(fixture.cookies, login.headers);
  fixture.csrfToken = login.json.csrfToken;

  const noCsrf = await authedCall(fixture, 'POST', '/api/banks', { name: 'BCA', kind: 'bank' }, { csrf: false });
  assert.equal(noCsrf.status, 403);
  const wrongCsrfValue = `${fixture.csrfToken[0] === '0' ? '1' : '0'}${fixture.csrfToken.slice(1)}`;
  const wrongCsrf = await authedCall(fixture, 'POST', '/api/banks', { name: 'BCA', kind: 'bank' }, { csrfToken: wrongCsrfValue });
  assert.equal(wrongCsrf.status, 403);
  const withCsrf = await authedCall(fixture, 'POST', '/api/banks', { name: 'BCA', kind: 'bank' });
  assert.equal(withCsrf.status, 201);

  const loginAudits = auditRows(fixture.db).filter((row) => row.action === 'auth.login.success');
  assert.equal(loginAudits.length, 1);
  assert.equal(typeof loginAudits[0].network_context_json, 'string');
  assert.equal(String(loginAudits[0].network_context_json).includes('identity-http-auth-test'), true);
  const scan = auditText(fixture.db);
  assert.equal(scan.includes(OWNER_PASSWORD), false);
  assert.equal(scan.includes('client-asserted-secret'), false);
});

test('login failure responses are uniform and five failures lock even the correct password', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  const wrongPasswordBody = { username: OWNER_USERNAME, password: 'not the owner password' };
  const unknownUserBody = { username: 'definitely-not-a-user', password: 'not the owner password' };
  const knownFailure = await callRaw(fixture.port, 'POST', '/api/auth/login', wrongPasswordBody, { cookies: deviceOnlyCookies(fixture) });
  const unknownFailure = await callRaw(fixture.port, 'POST', '/api/auth/login', unknownUserBody, { cookies: deviceOnlyCookies(fixture) });
  assert.equal(knownFailure.status, 401);
  assert.equal(unknownFailure.status, 401);
  assert.deepEqual(unknownFailure.json, knownFailure.json);
  assert.equal(knownFailure.json.error.includes(OWNER_USERNAME), false);
  assert.equal(knownFailure.json.error.includes('definitely-not-a-user'), false);

  for (let failures = 1; failures < 5; failures += 1) {
    const response = await callRaw(fixture.port, 'POST', '/api/auth/login', wrongPasswordBody, { cookies: deviceOnlyCookies(fixture) });
    assert.equal(response.status, 401);
  }
  const lockedCorrect = await loginWithPasswordOnFixture(fixture, OWNER_USERNAME, OWNER_PASSWORD);
  assert.equal(lockedCorrect.status, 423);
  assert.match(lockedCorrect.json.error, /locked/i);

  const failureAudits = auditRows(fixture.db).filter((row) => row.action === 'auth.login.failure');
  assert.ok(failureAudits.length >= 6);
  assert.equal(auditText(fixture.db).includes('not the owner password'), false);
});

test('device enrollment sets only an httponly device cookie and never exposes the device secret', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const enrollment = createDeviceEnrollment(fixture.db, bootstrapActor(fixture), {
    deviceName: 'Counter enrolled',
    deviceType: 'counter',
    locationId: 1,
  });

  const enrolled = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(enrolled.status, 201);
  assert.match(enrolled.json.deviceId, /^dev_[0-9a-f-]{36}$/);
  assert.equal(enrolled.json.deviceType, 'counter');
  assert.equal(enrolled.json.locationId, 1);
  assert.equal(enrolled.json.deviceSecret, undefined);
  assertSecretCookie(enrolled.headers, DEVICE_COOKIE);
  const deviceJar = cookieJarFrom(enrolled.headers);
  const deviceSecret = deviceJar.get(DEVICE_COOKIE);
  assert.ok(deviceSecret);

  const stored = fixture.db.prepare('SELECT secret_hash FROM auth_devices WHERE id = ?').get(enrolled.json.deviceId) as { secret_hash: string };
  assert.equal(stored.secret_hash, sha256Hex(deviceSecret));
  assert.equal(stored.secret_hash.includes(deviceSecret), false);

  const reused = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(reused.status, 403);
  assert.equal(reused.json.error, 'invalid enrollment code');
  const scan = auditText(fixture.db);
  assert.equal(scan.includes(enrollment.code), false);
  assert.equal(scan.includes(deviceSecret), false);
});

test('device enrollment wrong codes are throttled per network namespace without a code oracle', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  fixture.db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run('login.maxFailures', '2');
  const enrollment = createDeviceEnrollment(fixture.db, bootstrapActor(fixture), {
    deviceName: 'Counter throttled',
    deviceType: 'counter',
    locationId: 1,
  });
  const wrongCode = `${enrollment.code[0] === '0' ? '1' : '0'}${enrollment.code.slice(1)}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const wrong = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: wrongCode });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.json.error, 'invalid enrollment code');
  }
  const lockedValid = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(lockedValid.status, 423);
  assert.match(lockedValid.json.error, /locked/i);
  assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_devices WHERE name = ?').get('Counter throttled') as { count: number }).count, 0);
  const failures = auditRows(fixture.db).filter((row) => row.action === 'auth.device.enroll_failed');
  assert.equal(failures.length, 2);
  assert.equal(auditText(fixture.db).includes(wrongCode), false);
  const throttleRows = JSON.stringify(fixture.db.prepare('SELECT * FROM auth_login_throttle').all());
  assert.equal(throttleRows.includes(wrongCode), false);
});

test('auth me returns session-derived identity permissions context and csrf without secrets', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  const me = await authedCall(fixture, 'GET', '/api/auth/me', undefined, { csrf: false });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.username, OWNER_USERNAME);
  assert.equal(me.json.user.displayName, 'Store Owner');
  assert.deepEqual(me.json.roles, ['owner']);
  assert.equal(me.json.device.id, fixture.bootstrapJson.device.id);
  assert.equal(me.json.device.type, 'backoffice');
  assert.equal(me.json.device.locationId, 1);
  assert.deepEqual(me.json.locationScope, { mode: 'all', locationIds: [] });
  assert.equal(me.json.session.id, fixture.bootstrapJson.session.id);
  assert.equal(me.json.session.credentialKind, 'password');
  assert.equal(me.json.csrfToken, fixture.csrfToken);
  assert.ok(Array.isArray(me.json.permissions));
  assert.ok(me.json.permissions.includes('sale.create'));
  assert.ok(me.json.permissions.includes('audit.read'));
  const serialized = me.text;
  assert.equal(serialized.includes(OWNER_PASSWORD), false);
  assert.equal(serialized.includes(fixture.cookies.get(SESSION_COOKIE) ?? 'missing-session'), false);
  assert.equal(serialized.includes(fixture.cookies.get(DEVICE_COOKIE) ?? 'missing-device'), false);
});

test('logout requires csrf revokes the session audits logout and later use is denied as revoked', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const oldCookies = new Map(fixture.cookies);

  const noCsrf = await authedCall(fixture, 'POST', '/api/auth/logout', {}, { csrf: false });
  assert.equal(noCsrf.status, 403);
  const logout = await authedCall(fixture, 'POST', '/api/auth/logout', {});
  assert.equal(logout.status, 200);
  assert.match(assertSecretCookie(logout.headers, SESSION_COOKIE), /Max-Age=0/);

  const after = await callRaw(fixture.port, 'GET', '/api/auth/me', undefined, { cookies: oldCookies });
  assert.equal(after.status, 401);
  const logoutAudits = auditRows(fixture.db).filter((row) => row.action === 'auth.logout');
  assert.equal(logoutAudits.length, 1);
  const revokedAudits = auditRows(fixture.db).filter((row) => row.action === 'auth.session.revoked');
  assert.equal(revokedAudits.length, 1);
});

test('expired sessions are denied and audited without extending the session', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const before = fixture.db.prepare('SELECT last_seen_at, idle_expires_at FROM auth_sessions WHERE id = ?')
    .get(fixture.bootstrapJson.session.id) as { last_seen_at: string; idle_expires_at: string };
  fixture.db.prepare('UPDATE auth_sessions SET expires_at = ? WHERE id = ?')
    .run('2000-01-01T00:00:00.000Z', fixture.bootstrapJson.session.id);

  const response = await authedCall(fixture, 'GET', '/api/auth/me', undefined, { csrf: false });
  assert.equal(response.status, 401);
  const expiredAudits = auditRows(fixture.db).filter((row) => row.action === 'auth.session.expired');
  assert.equal(expiredAudits.length, 1);
  const after = fixture.db.prepare('SELECT last_seen_at, idle_expires_at FROM auth_sessions WHERE id = ?')
    .get(fixture.bootstrapJson.session.id) as { last_seen_at: string; idle_expires_at: string };
  assert.equal(after.last_seen_at, before.last_seen_at);
  assert.equal(after.idle_expires_at, before.idle_expires_at);
});

test('cashier without capability receives forbidden and denial is audited server-side', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const cashier = await loginCashier(fixture);
  const cashierFixture = { ...fixture, cookies: cashier.cookies, csrfToken: cashier.csrfToken };

  const transfers = await authedCall(cashierFixture, 'GET', '/api/transfers', undefined, { csrf: false });
  assert.equal(transfers.status, 403);
  const createBank = await authedCall(cashierFixture, 'POST', '/api/banks', { name: 'Forbidden Bank' });
  assert.equal(createBank.status, 403);
  assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM banks WHERE name = ?').get('Forbidden Bank') as { count: number }).count, 0);
  const denials = auditRows(fixture.db).filter((row) => row.action === 'authorization.denied');
  assert.ok(denials.length >= 2);
  assert.ok(denials.some((row) => row.object_id === '/api/transfers'));
  assert.ok(denials.some((row) => row.object_id === '/api/banks'));
});

test('pin login is counter scoped and me reflects the PIN session capability ceiling', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  fixture.db.prepare('UPDATE auth_users SET pin_verifier = ?, pin_enabled = 1 WHERE username = ?')
    .run(pinVerifier(), OWNER_USERNAME);
  insertCounterDevice(fixture.db, fixture.bootstrapJson.user.id);
  const counterCookies: CookieJar = new Map([[DEVICE_COOKIE, COUNTER_SECRET]]);

  const login = await callRaw(fixture.port, 'POST', '/api/auth/login-pin', { username: OWNER_USERNAME, pin: PIN }, { cookies: counterCookies });
  assert.equal(login.status, 200);
  assert.equal(login.json.session.credentialKind, 'pin');
  assert.equal(login.json.device.type, 'counter');
  assert.equal(login.json.session.isRemote, false);
  storeCookies(counterCookies, login.headers);

  const pinFixture = { ...fixture, cookies: counterCookies, csrfToken: login.json.csrfToken };
  const me = await authedCall(pinFixture, 'GET', '/api/auth/me', undefined, { csrf: false });
  assert.equal(me.status, 200);
  assert.ok(me.json.permissions.includes('sale.create'));
  assert.equal(me.json.permissions.includes('auth.user.manage'), false);
  assert.equal(me.json.permissions.includes('payment.bank.manage'), false);
  assert.equal(me.text.includes(PIN), false);
});

test('auth status derives pin login availability from server config and the resolved device cookie', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  // The pre-auth login screen cannot inspect the HttpOnly device cookie, so the
  // server resolves it: PIN entry is offered only when the global pin.enabled
  // config allows it and the device presenting this exact browser is an active
  // counter device. No user row, secret, or device inventory material leaks.
  const anonymous = await callRaw(fixture.port, 'GET', '/api/auth/status');
  assert.equal(anonymous.status, 200);
  assert.deepEqual(anonymous.json, { hasUsers: true, requiresSetup: false, pinLoginAvailable: false });

  const backofficeDevice = await callRaw(fixture.port, 'GET', '/api/auth/status', undefined, { cookies: deviceOnlyCookies(fixture) });
  assert.equal(backofficeDevice.json.pinLoginAvailable, false, 'backoffice devices never offer PIN entry');

  insertCounterDevice(fixture.db, fixture.bootstrapJson.user.id);
  const counterCookies: CookieJar = new Map([[DEVICE_COOKIE, COUNTER_SECRET]]);
  const counter = await callRaw(fixture.port, 'GET', '/api/auth/status', undefined, { cookies: counterCookies });
  assert.equal(counter.json.pinLoginAvailable, true, 'active counter device with pin.enabled config must offer PIN entry');
  assert.equal(counter.text.includes('pin_enabled'), false);
  assert.equal(counter.text.includes('verifier'), false);

  fixture.db.prepare("UPDATE auth_config SET value_json = 'false' WHERE key = 'pin.enabled'").run();
  const disabled = await callRaw(fixture.port, 'GET', '/api/auth/status', undefined, { cookies: counterCookies });
  assert.equal(disabled.json.pinLoginAvailable, false, 'admin-disabled PIN config must hide PIN entry even on counter devices');
  fixture.db.prepare("UPDATE auth_config SET value_json = 'true' WHERE key = 'pin.enabled'").run();

  fixture.db.prepare("UPDATE auth_devices SET status = 'revoked' WHERE id = 'dev_counter_http'").run();
  const revoked = await callRaw(fixture.port, 'GET', '/api/auth/status', undefined, { cookies: counterCookies });
  assert.equal(revoked.json.pinLoginAvailable, false, 'revoked devices never offer PIN entry');

  const unknownDevice = await callRaw(fixture.port, 'GET', '/api/auth/status', undefined, { cookies: new Map([[DEVICE_COOKIE, 'invented-device-secret']]) });
  assert.equal(unknownDevice.json.pinLoginAvailable, false);
});

test('change-secret requires reauth rotates current session revokes other sessions and audits atomically', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const originalCookies = new Map(fixture.cookies);
  const originalCsrf = fixture.csrfToken;

  const secondLogin = await loginWithPasswordOnFixture(fixture, OWNER_USERNAME, OWNER_PASSWORD);
  assert.equal(secondLogin.status, 200);
  const secondCookies = deviceOnlyCookies(fixture);
  storeCookies(secondCookies, secondLogin.headers);

  const wrongReauth = await authedCall(fixture, 'POST', '/api/auth/change-secret', {
    currentPassword: 'definitely wrong password',
    password: NEW_OWNER_PASSWORD,
  });
  assert.equal(wrongReauth.status, 403);
  assert.equal((fixture.db.prepare('SELECT auth_version FROM auth_users WHERE username = ?').get(OWNER_USERNAME) as { auth_version: number }).auth_version, 1);
  assert.equal(auditRows(fixture.db).filter((row) => row.action === 'auth.reauth.failure').length, 1);

  const changed = await authedCall(fixture, 'POST', '/api/auth/change-secret', {
    currentPassword: OWNER_PASSWORD,
    password: NEW_OWNER_PASSWORD,
    pin: PIN,
  });
  assert.equal(changed.status, 200);
  assert.match(changed.json.csrfToken, /^[0-9a-f]{64}$/);
  assert.notEqual(changed.json.csrfToken, originalCsrf);
  assert.equal(changed.json.sessionToken, undefined);
  assert.equal(changed.json.password, undefined);
  assertSecretCookie(changed.headers, SESSION_COOKIE);
  const rotatedCookies = new Map(originalCookies);
  storeCookies(rotatedCookies, changed.headers);

  const user = fixture.db.prepare('SELECT password_verifier, pin_verifier, pin_enabled, auth_version, must_change_password FROM auth_users WHERE username = ?')
    .get(OWNER_USERNAME) as Record<string, unknown>;
  assert.equal(verifyPassword(NEW_OWNER_PASSWORD, String(user.password_verifier)), true);
  assert.equal(verifyPin(PIN, String(user.pin_verifier)), true);
  assert.equal(user.pin_enabled, 1);
  assert.equal(user.must_change_password, 0);
  assert.equal(Number(user.auth_version), 2);

  const sessions = fixture.db.prepare('SELECT id, revoked_at FROM auth_sessions WHERE user_id = ? ORDER BY created_at, id')
    .all(fixture.bootstrapJson.user.id) as Array<{ id: string; revoked_at: string | null }>;
  assert.ok(sessions.length >= 3, 'bootstrap, second login, and rotated sessions must exist');
  assert.equal(sessions.filter((row) => row.revoked_at === null).length, 1, 'exactly the rotated current session remains active');
  assert.equal((await callRaw(fixture.port, 'GET', '/api/auth/me', undefined, { cookies: originalCookies })).status, 401);
  assert.equal((await callRaw(fixture.port, 'GET', '/api/auth/me', undefined, { cookies: secondCookies })).status, 401);
  const rotatedFixture = { ...fixture, cookies: rotatedCookies, csrfToken: changed.json.csrfToken };
  assert.equal((await authedCall(rotatedFixture, 'GET', '/api/auth/me', undefined, { csrf: false })).status, 200);

  assert.equal(auditRows(fixture.db).filter((row) => row.action === 'auth.reauth.success').length, 1);
  assert.equal(auditRows(fixture.db).filter((row) => row.action === 'auth.secret.change').length, 1);
  const scan = auditText(fixture.db);
  assert.equal(scan.includes(OWNER_PASSWORD), false);
  assert.equal(scan.includes(NEW_OWNER_PASSWORD), false);
  assert.equal(scan.includes(PIN), false);
});

test('client asserted cashier role device and permissions are ignored for sales', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const directAdmin: Actor = testActor(['inventory.purchase.create'], { id: 'usr_direct_fixture_owner', deviceId: 'direct-fixture' });
  postPurchase(fixture.db, {
    itemId: 1,
    locationId: 1,
    qty: 5,
    unitCost: 8000,
    actor: directAdmin,
    actorContext: postingActorContext(fixture.db, directAdmin),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'direct-fixture',
    idempotencyKey: 'http-auth-purchase-1',
  });
  const cashier = await loginCashier(fixture);
  const cashierFixture = { ...fixture, cookies: cashier.cookies, csrfToken: cashier.csrfToken };

  const opened = await authedCall(cashierFixture, 'POST', '/api/drawer/open', {
    locationId: 1,
    cashierId: 'client-asserted-cashier',
    openingFloat: 100000,
    idempotencyKey: 'http-auth-open-1',
  });
  assert.equal(opened.status, 201);
  assert.equal(opened.json.cashierId, cashier.userId);
  assert.equal(opened.json.deviceId, fixture.bootstrapJson.device.id);

  const maliciousSale = await authedCall(cashierFixture, 'POST', '/api/sales', {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    cashierId: 'client-asserted-cashier',
    role: 'admin',
    deviceId: 'client-asserted-device',
    permissions: ['price_override', 'sale.price_override'],
    idempotencyKey: 'http-auth-sale-malicious-1',
    lines: [{ itemId: 1, qty: 1, unitPrice: 10000 }],
    payments: [{ channelCode: 'cash', amount: 10000 }],
  });
  assert.notEqual(maliciousSale.status, 201);
  assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);

  const validSale = await authedCall(cashierFixture, 'POST', '/api/sales', {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'http-auth-sale-valid-1',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 24000 }],
  });
  assert.equal(validSale.status, 201);
  const sale = fixture.db.prepare('SELECT actor_id, device_id FROM sale_documents WHERE ref_id = ?')
    .get(validSale.json.refId) as { actor_id: string; device_id: string };
  assert.equal(sale.actor_id, cashier.userId);
  assert.equal(sale.device_id, fixture.bootstrapJson.device.id);
  assert.notEqual(sale.actor_id, 'client-asserted-cashier');
  assert.notEqual(sale.device_id, 'client-asserted-device');
});

test('location-bound actors cannot use client-supplied locations outside the device binding', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const directAdmin: Actor = testActor(['inventory.purchase.create'], { id: 'usr_direct_location_fixture', deviceId: 'direct-location-fixture' });
  postPurchase(fixture.db, {
    itemId: 1,
    locationId: 1,
    qty: 5,
    unitCost: 8000,
    actor: directAdmin,
    actorContext: postingActorContext(fixture.db, directAdmin),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'direct-location-fixture',
    idempotencyKey: 'location-fixture-purchase-1',
  });
  postPurchase(fixture.db, {
    itemId: 1,
    locationId: 2,
    qty: 5,
    unitCost: 8000,
    actor: directAdmin,
    actorContext: postingActorContext(fixture.db, directAdmin),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: 'direct-location-fixture',
    idempotencyKey: 'location-fixture-purchase-2',
  });

  const correctOpen = await authedCall(fixture, 'POST', '/api/drawer/open', {
    locationId: 1,
    openingFloat: 100000,
    idempotencyKey: 'location-fixture-open-correct',
  });
  assert.equal(correctOpen.status, 201);
  const crossOpen = await authedCall(fixture, 'POST', '/api/drawer/open', {
    locationId: 2,
    openingFloat: 100000,
    idempotencyKey: 'location-fixture-open-cross',
  });
  assert.equal(crossOpen.status, 403);
  assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM cash_sessions WHERE location_id = 2').get() as { count: number }).count, 0);

  const foreignSessionId = Number(fixture.db.prepare(`
    INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (2, ?, 100000, ?, 'location-fixture-foreign-cash-session')
  `).run(fixture.bootstrapJson.user.id, fixture.bootstrapJson.device.id).lastInsertRowid);
  const crossClose = await authedCall(fixture, 'POST', '/api/drawer/close', {
    sessionId: foreignSessionId,
    countedCash: 100000,
    idempotencyKey: 'location-fixture-close-cross',
  });
  assert.equal(crossClose.status, 403);
  assert.equal(
    (fixture.db.prepare('SELECT closed_at FROM cash_sessions WHERE id = ?').get(foreignSessionId) as { closed_at: string | null }).closed_at,
    null,
    'cross-location drawer close must be denied before the handler can mutate the session',
  );
  const crossSale = await authedCall(fixture, 'POST', '/api/sales', {
    locationId: 2,
    cashSessionId: foreignSessionId,
    idempotencyKey: 'location-fixture-cross-sale',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  });
  assert.equal(crossSale.status, 403);
  assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  const saleDenials = auditRows(fixture.db).filter((row) => row.action === 'authorization.denied' && row.object_id === '/api/sales');
  assert.equal(saleDenials.length, 1);
  assert.equal(saleDenials[0].location_id, 1, 'audit actor location must remain the server-bound device location');
  const denialAfter = JSON.parse(String(saleDenials[0].after_json)) as Record<string, unknown>;
  assert.deepEqual(denialAfter.requestedLocationIds, [2], 'denial metadata must record the requested target location');

  const foreignTransfer = await authedCall(fixture, 'POST', '/api/transfers', {
    itemId: 1,
    fromLoc: 2,
    toLoc: 1,
    qty: 1,
    idempotencyKey: 'location-fixture-transfer-foreign',
  });
  assert.equal(foreignTransfer.status, 403);
  assert.equal((fixture.db.prepare("SELECT COUNT(*) AS count FROM movements WHERE idempotency_key = 'location-fixture-transfer-foreign:out'").get() as { count: number }).count, 0);

  const localSourceTransfer = await authedCall(fixture, 'POST', '/api/transfers', {
    itemId: 1,
    fromLoc: 1,
    toLoc: 2,
    qty: 1,
    idempotencyKey: 'location-fixture-transfer-local-source',
  });
  assert.equal(localSourceTransfer.status, 201);
  assert.equal(localSourceTransfer.json.fromLoc, 1);
  assert.equal(localSourceTransfer.json.toLoc, 2);
});

test('an unbound in-scope device can use an explicit location as a selector without making it authority', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const enrollment = createDeviceEnrollment(fixture.db, bootstrapActor(fixture), {
    deviceName: 'Unbound backoffice',
    deviceType: 'backoffice',
    locationId: null,
  });
  const enrolled = await callRaw(fixture.port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(enrolled.status, 201);
  const unboundCookies = cookieJarFrom(enrolled.headers);
  const login = await callRaw(fixture.port, 'POST', '/api/auth/login', {
    username: OWNER_USERNAME,
    password: OWNER_PASSWORD,
  }, { cookies: unboundCookies });
  assert.equal(login.status, 200);
  storeCookies(unboundCookies, login.headers);
  const unboundFixture = { ...fixture, cookies: unboundCookies, csrfToken: login.json.csrfToken };

  const opened = await authedCall(unboundFixture, 'POST', '/api/drawer/open', {
    locationId: 2,
    openingFloat: 50000,
    idempotencyKey: 'location-fixture-unbound-open-2',
  });
  assert.equal(opened.status, 201);
  assert.equal(opened.json.locationId, 2);
  assert.equal(opened.json.deviceId, enrolled.json.deviceId);
});

test('bootstrap exposes server-derived operable location ids so client defaults never invent forbidden locations', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });

  // The operational bootstrap already scopes embedded collections server-side;
  // the client additionally needs the accessible location set itself because
  // device binding and user location scope are server facts the browser cannot
  // re-derive. Master location rows remain full reference data for lane and
  // column labels; accessibleLocationIds is the authoritative defaulting input.
  const loginAs = async (username: string, password: string, deviceCookies: CookieJar): Promise<{ cookies: CookieJar; csrfToken: string }> => {
    const login = await callRaw(fixture.port, 'POST', '/api/auth/login', { username, password }, { cookies: deviceCookies });
    assert.equal(login.status, 200, login.text);
    const cookies = new Map(deviceCookies);
    storeCookies(cookies, login.headers);
    return { cookies, csrfToken: login.json.csrfToken };
  };

  const unboundOwner = await loginAs(OWNER_USERNAME, OWNER_PASSWORD, await enrollDeviceCookies(fixture, null));
  const ownerBoot = await callAs(fixture, unboundOwner, 'GET', '/api/bootstrap');
  assert.equal(ownerBoot.status, 200);
  assert.deepEqual(ownerBoot.json.accessibleLocationIds, [1, 2, 3]);

  const boundOwner = await loginAs(OWNER_USERNAME, OWNER_PASSWORD, await enrollDeviceCookies(fixture, 1));
  const boundBoot = await callAs(fixture, boundOwner, 'GET', '/api/bootstrap');
  assert.deepEqual(boundBoot.json.accessibleLocationIds, [1], 'device binding narrows operable locations even for all-scope users');

  insertTestIdentityUser(fixture.db, {
    id: 'usr_scoped_cashier_boot',
    username: 'scoped-boot-cashier',
    roleKey: 'cashier',
    locationScopeMode: 'selected',
    locationScopes: [2],
  });
  const scopedCashier = await loginAs('scoped-boot-cashier', CASHIER_PASSWORD, await enrollDeviceCookies(fixture, null));
  const cashierBoot = await callAs(fixture, scopedCashier, 'GET', '/api/bootstrap');
  assert.deepEqual(cashierBoot.json.accessibleLocationIds, [2], 'selected user scope narrows operable locations');
  assert.equal(cashierBoot.json.locations.length, 3, 'master location reference rows stay complete for lane labels');
});

test('unauthenticated rejection auditing is bounded per source while low-volume authenticated denials remain fully audited', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });
  const countAction = (action: string): number => Number(
    (fixture.db.prepare('SELECT COUNT(*) AS count FROM audit_events WHERE action = ?').get(action) as { count: number }).count,
  );

  const realNow = Date.now;
  let limiterNowMs = realNow();
  Date.now = () => limiterNowMs;
  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      assert.equal((await callRaw(fixture.port, 'GET', '/api/bootstrap')).status, 401);
    }
    assert.equal(countAction('auth.authentication.required'), 1, 'missing-credential probes must collapse to one audit event per source window');

    limiterNowMs += 61_000;
    assert.equal((await callRaw(fixture.port, 'GET', '/api/bootstrap')).status, 401);
    assert.equal(countAction('auth.authentication.required'), 2, 'the first probe of the next fixed window is the summary carrier');
    const missingRows = fixture.db.prepare(`
      SELECT after_json FROM audit_events WHERE action = 'auth.authentication.required' ORDER BY id
    `).all() as Array<{ after_json: string }>;
    const missingSummary = JSON.parse(missingRows[1].after_json) as Record<string, unknown>;
    assert.equal(missingSummary.suppressedUnauthenticatedRejections, 19, 'suppressed probe count must be carried into the next bounded audit event');

    const invalidCookies: CookieJar = new Map([[SESSION_COOKIE, 'invalid-session'], [DEVICE_COOKIE, 'invalid-device']]);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      assert.equal((await callRaw(fixture.port, 'GET', '/api/bootstrap', undefined, { cookies: invalidCookies })).status, 401);
    }
    assert.equal(countAction('auth.session.rejected'), 1, 'invalid-session probes must collapse to one audit event per source window');
  } finally {
    Date.now = realNow;
  }

  const bootstrap = await callRaw(fixture.port, 'POST', '/api/auth/bootstrap-owner', {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Owner backoffice',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  fixture.cookies = cookieJarFrom(bootstrap.headers);
  fixture.csrfToken = bootstrap.json.csrfToken;
  fixture.bootstrapJson = bootstrap.json;
  const cashier = await loginCashier(fixture);
  const cashierFixture = { ...fixture, cookies: cashier.cookies, csrfToken: cashier.csrfToken };
  const beforeDenials = countAction('authorization.denied');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.equal((await authedCall(cashierFixture, 'GET', '/api/transfers', undefined, { csrf: false })).status, 403);
  }
  assert.equal(countAction('authorization.denied') - beforeDenials, 3, 'low-volume authenticated authorization denials must remain below the detail cap');
});

test('unauthenticated rejection auditing has a global rolling cap across rotating source addresses', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });
  const countAction = (action: string): number => Number(
    (fixture.db.prepare('SELECT COUNT(*) AS count FROM audit_events WHERE action = ?').get(action) as { count: number }).count,
  );
  const probe = async (index: number): Promise<RawResponse> => callRaw(
    fixture.port,
    'GET',
    '/api/bootstrap',
    undefined,
    { localAddress: `127.0.0.${index + 2}` },
  );

  const realNow = Date.now;
  let limiterNowMs = realNow();
  Date.now = () => limiterNowMs;
  try {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      assert.equal((await probe(attempt)).status, 401, 'every probe must still be rejected while audit is capped');
    }
    assert.equal(countAction('auth.authentication.required'), 32, 'rotating source addresses must not evade the process-wide audit cap');

    limiterNowMs += 30_000;
    for (let attempt = 40; attempt < 50; attempt += 1) {
      assert.equal((await probe(attempt)).status, 401);
    }
    assert.equal(countAction('auth.authentication.required'), 32, 'the rolling global window must not be re-armed by fresh source keys');

    limiterNowMs += 31_000;
    assert.equal((await probe(50)).status, 401);
    assert.equal(countAction('auth.authentication.required'), 33, 'exactly one new audit carrier is allowed after the rolling window expires');
    const rows = fixture.db.prepare(`
      SELECT after_json FROM audit_events WHERE action = 'auth.authentication.required' ORDER BY id
    `).all() as Array<{ after_json: string }>;
    const summary = JSON.parse(rows[rows.length - 1].after_json) as Record<string, unknown>;
    assert.equal(summary.suppressedUnauthenticatedRejections, 18, 'suppressed rotating-source probes must be compactly summarized');
  } finally {
    Date.now = realNow;
  }

  const bootstrap = await callRaw(fixture.port, 'POST', '/api/auth/bootstrap-owner', {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Owner backoffice',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  fixture.cookies = cookieJarFrom(bootstrap.headers);
  fixture.csrfToken = bootstrap.json.csrfToken;
  fixture.bootstrapJson = bootstrap.json;
  const cashier = await loginCashier(fixture);
  const cashierFixture = { ...fixture, cookies: cashier.cookies, csrfToken: cashier.csrfToken };
  const beforeDenials = countAction('authorization.denied');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.equal((await authedCall(cashierFixture, 'GET', '/api/transfers', undefined, { csrf: false })).status, 403);
  }
  assert.equal(countAction('authorization.denied') - beforeDenials, 3, 'the unauthenticated audit cap must not alter low-volume authenticated denial detail');
});

test('malformed percent encoding in a route segment is a clean client error', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const response = await callRaw(fixture.port, 'GET', '/api/items/%E0%A4a/movements');
  assert.equal(response.status, 400);
  assert.notEqual(response.status, 500);
});

test('password spraying across usernames from one source hits the login source ceiling', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const upsertConfig = fixture.db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)');
  upsertConfig.run('login.sourceMaxAttempts', '2');
  upsertConfig.run('login.sourceWindowSeconds', '60');

  const first = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-user-1', password: 'wrong password' }, { cookies: deviceOnlyCookies(fixture) });
  const second = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-user-2', password: 'wrong password' }, { cookies: deviceOnlyCookies(fixture) });
  const third = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-user-3', password: 'wrong password' }, { cookies: deviceOnlyCookies(fixture) });
  assert.equal(first.status, 401);
  assert.equal(second.status, 401);
  assert.equal(third.status, 423);
  assert.match(third.json.error, /locked|rate/i);

  const sourceRows = fixture.db.prepare("SELECT * FROM auth_login_throttle WHERE username_key = 'login-source'").all() as Array<Record<string, unknown>>;
  assert.equal(sourceRows.length, 1);
  fixture.db.prepare("UPDATE auth_login_throttle SET updated_at = ?, locked_until = NULL WHERE username_key = 'login-source'")
    .run(new Date(Date.now() - 120_000).toISOString());
  const legitimate = await loginWithPasswordOnFixture(fixture, OWNER_USERNAME, OWNER_PASSWORD);
  assert.equal(legitimate.status, 200, 'ordinary users can log in again after the fixed source window expires');
});

test('rapid successful logins never consume the anti-spray source ceiling and failures still engage it', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const upsertConfig = fixture.db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)');
  upsertConfig.run('login.sourceMaxAttempts', '2');
  upsertConfig.run('login.sourceWindowSeconds', '60');
  const sourceRowCount = (): number => Number(
    (fixture.db.prepare("SELECT COUNT(*) AS count FROM auth_login_throttle WHERE username_key = 'login-source'").get() as { count: number }).count,
  );

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const login = await loginWithPasswordOnFixture(fixture, OWNER_USERNAME, OWNER_PASSWORD);
    assert.equal(login.status, 200, `legitimate rapid login ${attempt + 1} must not self-lock the shared source`);
  }
  assert.equal(sourceRowCount(), 0, 'successful authentication must not write anti-spray attempt state');

  const wrongPasswordBody = { username: OWNER_USERNAME, password: 'not the owner password' };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const failure = await callRaw(fixture.port, 'POST', '/api/auth/login', wrongPasswordBody, { cookies: deviceOnlyCookies(fixture) });
    assert.equal(failure.status, 401);
  }
  assert.equal(sourceRowCount(), 1, 'failed authentication must be counted in the source window');
  const locked = await callRaw(fixture.port, 'POST', '/api/auth/login', wrongPasswordBody, { cookies: deviceOnlyCookies(fixture) });
  assert.equal(locked.status, 423, 'the failure-driven anti-spray ceiling must still engage');
  assert.match(locked.json.error, /locked|rate/i);
});

test('login source ceiling is per enrolled device with remote source as the unenrolled fallback', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  fixture.db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run('login.sourceMaxAttempts', '1');
  const secondDeviceSecret = 'second-enrolled-device-secret';
  fixture.db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES ('dev_second_login_source', 'Second backoffice', 'backoffice', 1, 'active', ?, ?)
  `).run(sha256Hex(secondDeviceSecret), fixture.bootstrapJson.user.id);
  const firstDevice = deviceOnlyCookies(fixture);
  const secondDevice: CookieJar = new Map([[DEVICE_COOKIE, secondDeviceSecret]]);

  const firstDeviceFailure = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-device-1', password: 'wrong password' }, { cookies: firstDevice });
  const secondDeviceFailure = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-device-2', password: 'wrong password' }, { cookies: secondDevice });
  assert.equal(firstDeviceFailure.status, 401);
  assert.equal(secondDeviceFailure.status, 401, 'a valid enrolled device must have its own attempt ceiling instead of sharing loopback source quota');
  const secondDeviceCeiling = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-device-3', password: 'wrong password' }, { cookies: secondDevice });
  assert.equal(secondDeviceCeiling.status, 423);

  const unenrolledDevice: CookieJar = new Map([[DEVICE_COOKIE, 'not-an-enrolled-device-secret']]);
  const rotatedInvalidDevice: CookieJar = new Map([[DEVICE_COOKIE, 'another-invented-device-secret']]);
  const firstUnenrolled = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-unenrolled-1', password: 'wrong password' }, { cookies: unenrolledDevice });
  const secondUnenrolled = await callRaw(fixture.port, 'POST', '/api/auth/login', { username: 'spray-unenrolled-2', password: 'wrong password' }, { cookies: rotatedInvalidDevice });
  assert.equal(firstUnenrolled.status, 401);
  assert.equal(secondUnenrolled.status, 423, 'unenrolled or invalid device credentials must fall back to the server-observed source ceiling');

  const rows = fixture.db.prepare("SELECT device_id FROM auth_login_throttle WHERE username_key = 'login-source' ORDER BY device_id").all() as Array<{ device_id: string }>;
  assert.equal(rows.length, 3, 'first device, second device, and unenrolled remote-source fallback must have independent throttle rows');
  assert.equal(rows.some((row) => row.device_id.includes('dev_second_login_source')), true);
  assert.equal(rows.some((row) => row.device_id.startsWith('remote:')), true);
  assert.equal(rows.some((row) => row.device_id.includes(secondDeviceSecret)), false, 'throttle state must not store the device secret');
});

test('change-secret reauthentication failures are throttled like login brute force', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  fixture.db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run('login.maxFailures', '2');

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const wrong = await authedCall(fixture, 'POST', '/api/auth/change-secret', {
      currentPassword: 'definitely wrong password',
      password: NEW_OWNER_PASSWORD,
    });
    assert.equal(wrong.status, 403);
  }
  const lockedCorrect = await authedCall(fixture, 'POST', '/api/auth/change-secret', {
    currentPassword: OWNER_PASSWORD,
    password: NEW_OWNER_PASSWORD,
  });
  assert.equal(lockedCorrect.status, 423);
  assert.match(lockedCorrect.json.error, /locked/i);
  assert.equal((fixture.db.prepare('SELECT auth_version FROM auth_users WHERE username = ?').get(OWNER_USERNAME) as { auth_version: number }).auth_version, 1);
  assert.ok(auditRows(fixture.db).filter((row) => row.action === 'auth.reauth.failure').length >= 2);
});

// ---------------------------------------------------------------------------
// Task 11 approval queue/detail/cancel API
// ---------------------------------------------------------------------------

function saleApprovalApiRequest(locationId = 1, reason = 'harga khusus'): Record<string, unknown> {
  return {
    actionType: 'sale.price_override',
    reason,
    payload: {
      locationId,
      cashSessionId: 1,
      lines: [{ itemId: 1, qty: 2, unitPrice: 11000 }],
      payments: [{ channelCode: 'cash', amount: 22000 }],
    },
  };
}

async function createSaleApproval(
  fixture: Fixture,
  cashierAuth: { cookies: CookieJar; csrfToken: string },
  locationId = 1,
  reason = 'harga khusus',
): Promise<RawResponse> {
  const response = await callAs(fixture, cashierAuth, 'POST', '/api/approvals', saleApprovalApiRequest(locationId, reason));
  assert.equal(response.status, 201, response.text);
  return response;
}

function containsExactKeyOrValue(value: unknown, key: string, expected: unknown): boolean {
  if (Array.isArray(value)) return value.some((entry) => containsExactKeyOrValue(entry, key, expected));
  if (typeof value !== 'object' || value === null) return value === expected;
  return Object.entries(value as Record<string, unknown>).some(([entryKey, entry]) => entryKey === key || containsExactKeyOrValue(entry, key, expected));
}

test('approval queue API shows decision context but never plaintext code after creation or decision response', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const cashierAuth = await loginCashier(fixture);
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };

  const created = await createSaleApproval(fixture, cashierAuth);
  const approvalId = created.json.approval.id;
  assert.equal(created.json.approval.payloadSummary.reason, 'harga khusus');
  assert.equal('code' in created.json.approval, false);

  const queue = await callAs(fixture, ownerAuth, 'GET', '/api/approvals?status=pending');
  assert.equal(queue.status, 200, queue.text);
  assert.equal(Array.isArray(queue.json), true);
  const queued = queue.json.find((approval: any) => approval.id === approvalId);
  assert.ok(queued, 'created approval missing from pending owner queue');
  assert.equal(queued.payloadSummary.reason, 'harga khusus');
  assert.equal('code' in queued, false);
  assert.equal(queued.payloadSnapshot.locationId, 1);
  assert.equal(typeof queued.expiresAt, 'string');
  assert.equal(typeof queued.requesterDeviceId, 'string');

  const decision = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve',
    reason: 'ok',
    password: OWNER_PASSWORD,
  });
  assert.equal(decision.status, 200, decision.text);
  assert.match(decision.json.code, /^\d{6}$/);
  const plaintextCode = decision.json.code;

  const detail = await callAs(fixture, ownerAuth, 'GET', `/api/approvals/${approvalId}`);
  assert.equal(detail.status, 200, detail.text);
  assert.equal(detail.json.approval.status, 'approved');
  assert.equal(detail.json.approval.decisionReason, 'ok');
  assert.equal(typeof detail.json.approval.codeExpiresAt, 'string');
  assert.equal(containsExactKeyOrValue(detail.json, 'code', plaintextCode), false, 'detail must never echo the plaintext code or key');
  const approvedQueue = await callAs(fixture, ownerAuth, 'GET', '/api/approvals?status=approved');
  assert.equal(approvedQueue.status, 200);
  assert.equal(containsExactKeyOrValue(approvedQueue.json, 'code', plaintextCode), false, 'queue must never echo the plaintext code or key');
});

test('approval queue API filters to the reader decide scope and validates query shape', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const unboundDevice = await enrollDeviceCookies(fixture, null);
  const cashier = insertCashier(fixture.db);
  const cashierAuth = await loginFixtureUser(fixture, cashier.username, unboundDevice);
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  const local = await createSaleApproval(fixture, cashierAuth, 1, 'lokal');
  const branch = await createSaleApproval(fixture, cashierAuth, 2, 'cabang');

  insertTestIdentityUser(fixture.db, {
    id: 'usr_scoped_approval_http',
    username: 'scoped-approver',
    roleKey: 'cashier',
    permissions: ['approval.read', 'approval.decide.sale.price_override'],
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  const scopedAuth = await loginFixtureUser(fixture, 'scoped-approver');
  const scopedQueue = await callAs(fixture, scopedAuth, 'GET', '/api/approvals?status=pending');
  assert.equal(scopedQueue.status, 200, scopedQueue.text);
  assert.deepEqual(scopedQueue.json.map((approval: any) => approval.id), [local.json.approval.id]);
  assert.equal(scopedQueue.text.includes(branch.json.approval.id), false, 'out-of-scope approval id must not appear in the queue');

  insertTestIdentityUser(fixture.db, { id: 'usr_admin_queue_http', username: 'admin-queue', roleKey: 'admin' });
  const adminAuth = await loginFixtureUser(fixture, 'admin-queue');
  const adminQueue = await callAs(fixture, adminAuth, 'GET', '/api/approvals?status=pending');
  assert.equal(adminQueue.status, 200, adminQueue.text);
  assert.deepEqual(adminQueue.json, [], 'admin approval.read alone must not turn the approver worklist into decide visibility');

  assert.equal((await callAs(fixture, ownerAuth, 'GET', '/api/approvals?status=bogus')).status, 400);
  assert.equal((await callAs(fixture, ownerAuth, 'GET', '/api/approvals?status=pending&status=approved')).status, 400);
  assert.equal((await callAs(fixture, ownerAuth, 'GET', '/api/approvals?unexpected=1')).status, 400);
});

test('approval cancel endpoint cancels own pending request and revokes through decide permission with reason', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const cashierAuth = await loginCashier(fixture);
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  insertTestIdentityUser(fixture.db, { id: 'usr_admin_cancel_http', username: 'admin-cancel', roleKey: 'admin' });
  const adminAuth = await loginFixtureUser(fixture, 'admin-cancel');

  const own = await createSaleApproval(fixture, cashierAuth);
  const ownId = own.json.approval.id;
  assert.equal((await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${ownId}/cancel`, {})).status, 400, 'revoke reason is required');
  const adminRevoke = await callAs(fixture, adminAuth, 'POST', `/api/approvals/${ownId}/cancel`, { reason: 'admin mencoba' });
  assert.equal(adminRevoke.status, 404, adminRevoke.text, 'a request-capable nonrequester without decide scope receives missing-object semantics');
  const cancelled = await callAs(fixture, cashierAuth, 'POST', `/api/approvals/${ownId}/cancel`, {});
  assert.equal(cancelled.status, 200, cancelled.text);
  assert.equal(cancelled.json.approval.status, 'cancelled');

  const pending = await createSaleApproval(fixture, cashierAuth);
  const pendingRevoked = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${pending.json.approval.id}/cancel`, { reason: 'owner membatalkan' });
  assert.equal(pendingRevoked.status, 200, pendingRevoked.text);
  assert.equal(pendingRevoked.json.approval.status, 'revoked');

  const approved = await createSaleApproval(fixture, cashierAuth);
  const approvedId = approved.json.approval.id;
  const decision = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvedId}/decision`, {
    decision: 'approve', reason: 'setuju', password: OWNER_PASSWORD,
  });
  assert.equal(decision.status, 200, decision.text);
  const approvedRevoked = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvedId}/cancel`, { reason: 'kode tidak jadi dipakai' });
  assert.equal(approvedRevoked.status, 200, approvedRevoked.text);
  assert.equal(approvedRevoked.json.approval.status, 'revoked');
  const lifecycle = fixture.db.prepare(`
    SELECT action FROM audit_events WHERE approval_id = ? AND action IN ('approval.revoked', 'approval.revoke_denied') ORDER BY id
  `).all(approvedId) as Array<{ action: string }>;
  assert.deepEqual(lifecycle.map((row) => row.action), ['approval.revoked']);
});

test('approval decision hides out-of-scope targets uniformly before reauthentication', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const unboundDevice = await enrollDeviceCookies(fixture, null);
  const cashier = insertCashier(fixture.db);
  const cashierAuth = await loginFixtureUser(fixture, cashier.username, unboundDevice);
  insertTestIdentityUser(fixture.db, {
    id: 'usr_scoped_decider_http',
    username: 'scoped-decider',
    roleKey: null,
    permissions: ['approval.decide.sale.price_override'],
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  const scopedAuth = await loginFixtureUser(fixture, 'scoped-decider', unboundDevice);

  const local = await createSaleApproval(fixture, cashierAuth, 1, 'lokal');
  const branch = await createSaleApproval(fixture, cashierAuth, 2, 'cabang');
  const decisionBody = { decision: 'approve', reason: 'ok', password: CASHIER_PASSWORD };
  const reauthEventCount = () => (
    fixture.db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action IN ('auth.reauth.success', 'auth.reauth.failure')")
      .get() as { count: number }
  ).count;

  const missing = await callAs(fixture, scopedAuth, 'POST', '/api/approvals/apr_missing/decision', decisionBody);
  assert.equal(missing.status, 404, missing.text);
  const beforeOutOfScope = reauthEventCount();
  const outOfScope = await callAs(fixture, scopedAuth, 'POST', `/api/approvals/${branch.json.approval.id}/decision`, decisionBody);
  assert.equal(outOfScope.status, 404, outOfScope.text);
  assert.deepEqual(outOfScope.json, missing.json, 'out-of-scope and nonexistent decision targets must be externally indistinguishable');
  assert.equal(reauthEventCount(), beforeOutOfScope, 'out-of-scope probes must never reach reauthentication');
  assert.equal(
    (fixture.db.prepare('SELECT status FROM approvals WHERE id = ?').get(branch.json.approval.id) as { status: string }).status,
    'pending',
    'out-of-scope probes must not mutate lifecycle state',
  );

  fixture.db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), branch.json.approval.id);
  const expiredOutOfScope = await callAs(fixture, scopedAuth, 'POST', `/api/approvals/${branch.json.approval.id}/decision`, decisionBody);
  assert.equal(expiredOutOfScope.status, 404, expiredOutOfScope.text);
  assert.deepEqual(expiredOutOfScope.json, missing.json, 'expiry state must not leak for out-of-scope ids');
  assert.equal(
    (fixture.db.prepare('SELECT status FROM approvals WHERE id = ?').get(branch.json.approval.id) as { status: string }).status,
    'pending',
    'out-of-scope lazy expiry must not run during a decision probe',
  );

  fixture.db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), local.json.approval.id);
  const beforeInScopeExpired = reauthEventCount();
  const inScopeExpired = await callAs(fixture, scopedAuth, 'POST', `/api/approvals/${local.json.approval.id}/decision`, decisionBody);
  assert.equal(inScopeExpired.status, 409, inScopeExpired.text);
  assert.equal(reauthEventCount(), beforeInScopeExpired, 'in-scope expired status is evaluated before reauthentication');

  const positiveCreation = await createSaleApproval(fixture, cashierAuth, 1, 'positive in scope');
  const positive = await callAs(fixture, scopedAuth, 'POST', `/api/approvals/${positiveCreation.json.approval.id}/decision`, decisionBody);
  assert.equal(positive.status, 200, positive.text);
});

test('approval decision validates input shape and target before committing reauthentication state', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const cashierAuth = await loginCashier(fixture);
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  const created = await createSaleApproval(fixture, cashierAuth);
  const approvalId = created.json.approval.id;
  const reauthEventCount = () => (
    fixture.db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action IN ('auth.reauth.success', 'auth.reauth.failure')")
      .get() as { count: number }
  ).count;
  const throttleRowCount = () => (
    fixture.db.prepare('SELECT COUNT(*) AS count FROM auth_login_throttle').get() as { count: number }
  ).count;
  const validDecision = { decision: 'approve', reason: 'ok', password: OWNER_PASSWORD };

  const initialReauthEvents = reauthEventCount();
  const initialThrottleRows = throttleRowCount();
  const invalidProbes: Array<[string, string, Record<string, unknown>, number]> = [
    ['missing password', `/api/approvals/${approvalId}/decision`, { decision: 'approve', reason: 'ok' }, 400],
    ['invalid decision enum', `/api/approvals/${approvalId}/decision`, { ...validDecision, decision: 'maybe' }, 400],
    ['blank reason', `/api/approvals/${approvalId}/decision`, { ...validDecision, reason: '   ' }, 400],
    ['nonexistent target', '/api/approvals/apr_missing/decision', validDecision, 404],
  ];
  for (const [label, path, body, expectedStatus] of invalidProbes) {
    const response = await callAs(fixture, ownerAuth, 'POST', path, body);
    assert.equal(response.status, expectedStatus, `${label}: ${response.text}`);
    assert.equal(reauthEventCount(), initialReauthEvents, `${label} must not write reauth success/failure audit`);
    assert.equal(throttleRowCount(), initialThrottleRows, `${label} must not write or clear reauth throttle state`);
  }

  const rejected = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'reject', reason: 'tidak layak', password: OWNER_PASSWORD,
  });
  assert.equal(rejected.status, 200, rejected.text);
  const afterValidRejectReauthEvents = reauthEventCount();
  const terminalProbe = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvalId}/decision`, validDecision);
  assert.equal(terminalProbe.status, 409, terminalProbe.text);
  assert.equal(reauthEventCount(), afterValidRejectReauthEvents, 'terminal-status probes must not commit reauth state');

  const expiredCreation = await createSaleApproval(fixture, cashierAuth, 1, 'expired target');
  const expiredId = expiredCreation.json.approval.id;
  fixture.db.prepare('UPDATE approvals SET expires_at = ? WHERE id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), expiredId);
  const beforeExpiredProbe = reauthEventCount();
  const expiredProbe = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${expiredId}/decision`, validDecision);
  assert.equal(expiredProbe.status, 409, expiredProbe.text);
  assert.equal(reauthEventCount(), beforeExpiredProbe, 'expired-target probes must not commit reauth state');

  const fresh = await createSaleApproval(fixture, cashierAuth, 1, 'positive control');
  const beforePositive = reauthEventCount();
  const positive = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${fresh.json.approval.id}/decision`, validDecision);
  assert.equal(positive.status, 200, positive.text);
  assert.equal(reauthEventCount(), beforePositive + 1, 'a valid in-scope pending decision still performs exactly one reauth');
});

test('approval decision reauthentication uses the failure-only source spray ceiling shared with password reauthentication', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const cashierAuth = await loginCashier(fixture);
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  fixture.db.prepare('INSERT OR REPLACE INTO auth_config(key, value_json, updated_by) VALUES (?, ?, NULL)')
    .run('login.sourceMaxAttempts', '1');
  const created = await createSaleApproval(fixture, cashierAuth);
  const approvalId = created.json.approval.id;

  const wrong = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve', reason: 'ok', password: 'definitely wrong password',
  });
  assert.equal(wrong.status, 403);
  const correctAfterSourceFailure = await callAs(fixture, ownerAuth, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve', reason: 'ok', password: OWNER_PASSWORD,
  });
  assert.equal(correctAfterSourceFailure.status, 423, 'the second attempt must close the fixed failure-only source window before password verification');
  assert.equal((fixture.db.prepare('SELECT status FROM approvals WHERE id = ?').get(approvalId) as { status: string }).status, 'pending');

  const changeSecret = await authedCall(fixture, 'POST', '/api/auth/change-secret', {
    currentPassword: OWNER_PASSWORD,
    password: NEW_OWNER_PASSWORD,
  });
  assert.equal(changeSecret.status, 423, 'change-secret reauthentication must not bypass the same source spray ceiling');
  assert.equal(auditText(fixture.db).includes('definitely wrong password'), false);
});


test('approval cancel surface lets a decide-scoped approver revoke without approval.request', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const unboundDevice = await enrollDeviceCookies(fixture, null);
  const cashier = insertCashier(fixture.db);
  const cashierAuth = await loginFixtureUser(fixture, cashier.username, unboundDevice);
  insertTestIdentityUser(fixture.db, {
    id: 'usr_decide_only_revoker',
    username: 'decide-only-revoker',
    roleKey: null,
    permissions: ['approval.decide.sale.price_override'],
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  const decideOnlyAuth = await loginFixtureUser(fixture, 'decide-only-revoker', unboundDevice);
  const created = await createSaleApproval(fixture, cashierAuth, 1, 'revoke scoped');
  const revoked = await callAs(fixture, decideOnlyAuth, 'POST', `/api/approvals/${created.json.approval.id}/cancel`, { reason: 'tidak jadi disetujui' });
  assert.equal(revoked.status, 200, revoked.text);
  assert.equal(revoked.json.approval.status, 'revoked');
});

test('approval request validates payload location existence and requester access scope before creating', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  // loginCashier uses the bootstrap device bound to location 1, so location 2
  // is outside both the device binding and any requester access scope.
  const cashierAuth = await loginCashier(fixture);
  const countApprovals = () => (fixture.db.prepare('SELECT COUNT(*) AS count FROM approvals').get() as { count: number }).count;
  const before = countApprovals();
  for (const locationId of [2, 999]) {
    const response = await callAs(fixture, cashierAuth, 'POST', '/api/approvals', saleApprovalApiRequest(locationId, `lokasi-${locationId}`));
    assert.equal(response.status, 403, `location ${locationId}: ${response.text}`);
    assert.equal(response.json.code, 'forbidden');
  }
  assert.equal(countApprovals(), before, 'out-of-scope/nonexistent locations must not persist approval requests');
  const local = await callAs(fixture, cashierAuth, 'POST', '/api/approvals', saleApprovalApiRequest(1, 'lokal valid'));
  assert.equal(local.status, 201, local.text);
});

// ---------------------------------------------------------------------------
// Task 11 audit read/export API
// ---------------------------------------------------------------------------

test('audit endpoint filters exports redacted rows and denies users without exact capabilities', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  writeAuditEvent(fixture.db, {
    actor: null,
    action: 'approval.requested',
    objectType: 'approval',
    objectId: 'apr_secret_redaction',
    outcome: 'success',
    after: { password: 'must-not-store', approvalCode: 'must-not-store', note: 'approval safe context' },
  });
  writeAuditEvent(fixture.db, { actor: null, action: 'sale.created', objectType: 'sale', objectId: 'sale-control', outcome: 'success' });

  const cashierAuth = await loginCashier(fixture);
  assert.equal((await callAs(fixture, cashierAuth, 'GET', '/api/audit')).status, 403);
  assert.equal((await callAs(fixture, cashierAuth, 'GET', '/api/audit/export')).status, 403);

  insertTestIdentityUser(fixture.db, {
    id: 'usr_audit_read_only',
    username: 'audit-read-only',
    roleKey: null,
    permissions: ['audit.read'],
  });
  const readOnlyAuth = await loginFixtureUser(fixture, 'audit-read-only');
  assert.equal((await callAs(fixture, readOnlyAuth, 'GET', '/api/audit')).status, 200, 'exact audit.read is sufficient for the read endpoint');
  assert.equal((await callAs(fixture, readOnlyAuth, 'GET', '/api/audit/export')).status, 403, 'audit.read must not imply audit.export');

  assert.equal((await callAs(fixture, ownerAuth, 'GET', '/api/audit?action=approval')).status, 200, 'verbatim owner audit read contract');
  const exact = await callAs(fixture, ownerAuth, 'GET', '/api/audit?action=approval.requested');
  assert.equal(exact.status, 200, exact.text);
  assert.equal(Array.isArray(exact.json), true);
  assert.equal(exact.json.some((row: any) => row.action === 'approval.requested'), true, 'action filter is exact');
  assert.equal(exact.json.some((row: any) => row.action === 'sale.created'), false);
  const prefix = await callAs(fixture, ownerAuth, 'GET', '/api/audit?actionPrefix=approval.');
  assert.equal(prefix.status, 200);
  assert.equal(prefix.json.some((row: any) => row.action === 'approval.requested'), true, 'actionPrefix is the hierarchical filter');

  const exported = await callAs(fixture, ownerAuth, 'GET', '/api/audit/export');
  assert.equal(exported.status, 200, exported.text);
  assert.equal(Array.isArray(exported.json), true);
  assert.match(String(exported.headers['content-disposition']), /^attachment; filename="audit-export-.*\.json"$/);
  assert.equal(exported.text.includes('must-not-store'), false, 'export text must never contain secret values');
  const exportedApproval = exported.json.find((row: any) => row.objectId === 'apr_secret_redaction');
  assert.ok(exportedApproval);
  assert.equal(exportedApproval.afterJson.includes('must-not-store'), false);
  assert.equal(exportedApproval.afterJson.includes('[redacted]'), true);
  assert.equal(auditRows(fixture.db).filter((row) => row.action === 'audit.export').length, 1, 'every successful export writes audit.export');
  const auditReadSelf = auditRows(fixture.db).filter((row) => row.action === 'audit.read').at(-1) as Record<string, unknown>;
  const auditExportSelf = auditRows(fixture.db).filter((row) => row.action === 'audit.export').at(-1) as Record<string, unknown>;
  for (const [label, row] of [['audit.read', auditReadSelf], ['audit.export', auditExportSelf]] as const) {
    assert.equal(typeof row.network_context_json, 'string', `${label} self-event must carry honest network context`);
    assert.equal(String(row.network_context_json).includes('identity-http-auth-test'), true, `${label} self-event must include the server-observed user agent`);
    assert.equal(String(row.network_context_json).includes('127.0.0.1'), true, `${label} self-event must include the server-observed remote address`);
  }
});

test('audit endpoints reject unknown repeated or contradictory filters cleanly', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  for (const path of [
    '/api/audit?unexpected=1',
    '/api/audit?action=approval.requested&actionPrefix=approval.',
    '/api/audit?outcome=bogus',
    '/api/audit?limit=0',
    '/api/audit?limit=abc',
    '/api/audit?limit=1&limit=2',
    '/api/audit?occurredFrom=not-a-date',
    '/api/audit/export?unexpected=1',
    '/api/audit/export?action=approval.requested&actionPrefix=approval.',
  ]) {
    const response = await callAs(fixture, ownerAuth, 'GET', path);
    assert.equal(response.status, 400, `${path}: ${response.text}`);
    assert.equal(response.json.code, 'validation');
    assert.equal(response.text.includes('not-a-date'), false, 'validation details must stay sanitized');
  }
});

test('audit export event insertion is atomic with export preparation', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  fixture.db.exec(`
    CREATE TRIGGER reject_audit_export_test
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'audit.export'
    BEGIN
      SELECT RAISE(ABORT, 'forced export audit failure');
    END;
  `);
  const failed = await callAs(fixture, ownerAuth, 'GET', '/api/audit/export');
  assert.equal(failed.status, 500, failed.text);
  assert.equal(failed.text.includes('forced export audit failure'), false, 'internal audit failure details must not leak');
  assert.equal((fixture.db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'audit.export'").get() as { count: number }).count, 0);

  fixture.db.exec('DROP TRIGGER reject_audit_export_test');
  const succeeded = await callAs(fixture, ownerAuth, 'GET', '/api/audit/export');
  assert.equal(succeeded.status, 200, succeeded.text);
  assert.equal((fixture.db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'audit.export'").get() as { count: number }).count, 1);
});

test('audit export caps unbounded export at 10000 rows unless an explicit date range bounds it', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  const ownerAuth = { cookies: fixture.cookies, csrfToken: fixture.csrfToken };
  const insert = fixture.db.prepare('INSERT INTO audit_events(occurred_at, action, outcome) VALUES (?, ?, ?)');
  const base = Date.parse('2030-01-01T00:00:00.000Z');
  fixture.db.exec('BEGIN IMMEDIATE');
  try {
    for (let index = 0; index < 10001; index += 1) {
      insert.run(new Date(base + index).toISOString(), 'bulk.event', 'success');
    }
    fixture.db.exec('COMMIT');
  } catch (error) {
    fixture.db.exec('ROLLBACK');
    throw error;
  }

  const capped = await callAs(fixture, ownerAuth, 'GET', '/api/audit/export');
  assert.equal(capped.status, 200, capped.text);
  assert.equal(capped.json.length, 10000, 'initial export must be bounded at 10000 rows');
  assert.equal(capped.json.filter((row: any) => row.action === 'bulk.event').length, 10000);

  const from = encodeURIComponent('2030-01-01T00:00:00.000Z');
  const to = encodeURIComponent('2030-01-01T00:00:11.000Z');
  const ranged = await callAs(fixture, ownerAuth, 'GET', `/api/audit/export?occurredFrom=${from}&occurredTo=${to}`);
  assert.equal(ranged.status, 200, ranged.text);
  assert.equal(ranged.json.filter((row: any) => row.action === 'bulk.event').length, 10001, 'an explicit date range may intentionally export beyond the initial cap');
});

test('bootstrap owner rejects non-loopback first boot by default', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => { db.close(); });
  applyMigrations(db);
  ensureDevSeed(db);

  assert.throws(() => bootstrapOwner(db, {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Remote bootstrap attempt',
    locationId: 1,
  }, {
    isRemote: true,
    networkContext: {
      remoteAddress: '192.0.2.10',
      isLoopback: false,
      transport: 'http',
    },
  }), /loopback|local/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM auth_users').get() as { count: number }).count, 0);
});

test('bootstrap owner explicit configuration can open the documented remote escape hatch', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => { db.close(); });
  applyMigrations(db);
  ensureDevSeed(db);

  const result = bootstrapOwner(db, {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Explicit remote bootstrap',
    locationId: 1,
  }, {
    isRemote: true,
    allowRemoteBootstrap: true,
    networkContext: {
      remoteAddress: '192.0.2.10',
      isLoopback: false,
      transport: 'https',
    },
  });
  assert.ok(result.userId);
  assert.equal(result.session.isRemote, true);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM auth_users').get() as { count: number }).count, 1);
});

test('validation responses sanitize internal domain details', async (t) => {
  const fixture = await startFixture({ bootstrap: true });
  t.after(async () => { await close(fixture.server); });
  fixture.db.prepare(`
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, actor_id)
    VALUES ('purchase', 1, 1, NULL, 1, 'unvalued-fixture', 'direct-fixture', 'unvalued-fixture-movement', NULL, 'direct-fixture')
  `).run();
  const opened = await authedCall(fixture, 'POST', '/api/drawer/open', {
    locationId: 1,
    openingFloat: 100000,
    idempotencyKey: 'validation-sanitize-open',
  });
  assert.equal(opened.status, 201);

  const sale = await authedCall(fixture, 'POST', '/api/sales', {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'validation-sanitize-sale',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  });
  // WS-01 section 6: missing exact evidence is a server-side integrity
  // condition, never a cashier input error — but the sanitization contract is
  // unchanged: no domain internals, SQL, or storage details leak to the client.
  assert.equal(sale.status, 500);
  assert.equal(sale.json.code, 'evidence_integrity_error');
  assert.equal(sale.text.includes('cost unknown'), false);
  assert.equal(sale.text.includes('unvalued stock'), false);
  assert.equal(/sqlite|constraint|database/i.test(sale.text), false);
  assert.equal(sale.json.error, 'inventory cost evidence is being repaired; contact owner');
});
