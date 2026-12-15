import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { Server, IncomingHttpHeaders } from 'node:http';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { applyMigrations } from '../src/db/schema.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { createServer } from '../src/server/http.ts';
import { createRouter, DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const OWNER_PASSWORD = 'owner rate-limit test password';
const TEST_USER_PASSWORD = 'mutation rate-limit test password';

interface Fixture {
  db: DatabaseSync;
  server: Server;
  port: number;
  ownerAuth: Record<string, string>;
}

interface ProbeResponse {
  status: number;
  json: any;
  headers: IncomingHttpHeaders;
}

function call(
  port: number,
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<ProbeResponse> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
    }, (response) => {
      let text = '';
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: response.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function authHeaders(response: ProbeResponse): Record<string, string> {
  const cookies = response.headers['set-cookie'];
  assert.ok(Array.isArray(cookies), 'mutation rate-limit fixture requires cookies');
  return {
    cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': response.json.csrfToken,
  };
}

async function startFixture(): Promise<Fixture> {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner',
    displayName: 'Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Rate limit test device',
    locationId: 1,
  }, {});
  assert.equal(bootstrap.status, 201);
  return { db, server, port, ownerAuth: authHeaders(bootstrap) };
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `missing role ${key}`);
  return row.id;
}

function insertRole(db: DatabaseSync, key: string, permissions: readonly string[]): void {
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)')
    .run(`role_${key}`, key, key, 'mutation rate-limit fixture role');
  for (const permission of permissions) {
    db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)')
      .run(`role_${key}`, permission, 'allow');
  }
}

function insertUser(db: DatabaseSync, input: { id: string; username: string; roleKey: string }): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1)
  `).run(input.id, input.username, input.username, hashPassword(TEST_USER_PASSWORD));
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(input.id, roleId(db, input.roleKey), input.id);
}

async function loginUser(fixture: Fixture, username: string): Promise<Record<string, string>> {
  const deviceCookie = fixture.ownerAuth.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  assert.ok(deviceCookie, 'test device cookie missing');
  const login = await call(fixture.port, 'POST', '/api/auth/login', { username, password: TEST_USER_PASSWORD }, { cookie: deviceCookie });
  assert.equal(login.status, 200);
  return authHeaders(login);
}

async function burstSales(fixture: Fixture, auth: Record<string, string>, keyPrefix: string, count = 25): Promise<ProbeResponse[]> {
  const responses: ProbeResponse[] = [];
  for (let index = 0; index < count; index += 1) {
    responses.push(await call(fixture.port, 'POST', '/api/sales', {
      locationId: 1,
      idempotencyKey: `${keyPrefix}-${index}`,
    }, auth));
  }
  return responses;
}

test('financial mutation burst is rejected with the canonical 429 error envelope', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const responses = await burstSales(fixture, fixture.ownerAuth, 'financial-burst');
  const limited = responses.find((response) => response.status === 429);
  assert.ok(limited, 'a 25-request financial mutation burst must eventually be rate limited');
  assert.equal(limited.json.code, 'mutation_rate_limited');
  assert.equal(typeof limited.json.error, 'string');
  assert.ok(responses.some((response) => response.status === 400), 'pre-limit invalid probes still reach validation');
});

test('exact idempotent replay is not counted against an exhausted financial mutation budget', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const openBody = { locationId: 1, openingFloat: 100000, idempotencyKey: 'rate-limit-open-replay' };
  const opened = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
  assert.equal(opened.status, 201);

  const burst = await burstSales(fixture, fixture.ownerAuth, 'financial-replay-budget');
  assert.ok(burst.some((response) => response.status === 429), 'fixture must exhaust the financial mutation budget before replaying');

  let lastReplay: ProbeResponse | undefined;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    lastReplay = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
    assert.notEqual(lastReplay.status, 429, `legitimate retry ${attempt + 1} must not be rate limited`);
    assert.equal(lastReplay.status, 201);
    assert.equal(lastReplay.json.sessionId, opened.json.sessionId);
  }

  const committed = fixture.db.prepare('SELECT COUNT(*) AS count FROM cash_sessions WHERE open_idempotency_key = ?')
    .get(openBody.idempotencyKey) as { count: number };
  assert.equal(committed.count, 1, 'replayed retries must remain one committed mutation');
});

test('roles in different mutation permission classes observe different burst limits', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  insertRole(fixture.db, 'finance_probe', ['sale.create']);
  insertRole(fixture.db, 'inventory_probe', ['inventory.transfer.create']);
  insertUser(fixture.db, { id: 'usr_finance_probe', username: 'finance-probe', roleKey: 'finance_probe' });
  insertUser(fixture.db, { id: 'usr_inventory_probe', username: 'inventory-probe', roleKey: 'inventory_probe' });
  const financeAuth = await loginUser(fixture, 'finance-probe');
  const inventoryAuth = await loginUser(fixture, 'inventory-probe');

  const financeResponses = await burstSales(fixture, financeAuth, 'finance-role-burst');
  const inventoryResponses: ProbeResponse[] = [];
  for (let index = 0; index < 25; index += 1) {
    inventoryResponses.push(await call(fixture.port, 'POST', '/api/transfers', {
      fromLoc: 1,
      idempotencyKey: `inventory-role-burst-${index}`,
    }, inventoryAuth));
  }

  assert.ok(financeResponses.some((response) => response.status === 429), 'financial-class mutations must hit their smaller burst ceiling');
  assert.ok(inventoryResponses.every((response) => response.status !== 429), 'operational inventory mutations must not share the financial burst ceiling');
  assert.ok(inventoryResponses.every((response) => response.status === 400), 'inventory probes remain authorized and reach validation');
});

test('committed replay exemption survives refill windows while the budget stays under pressure', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const realDateNow = Date.now;
  let nowMs = realDateNow();
  Date.now = () => nowMs;
  try {
    const openBody = { locationId: 1, openingFloat: 100000, idempotencyKey: 'rate-limit-open-aged-replay' };
    const opened = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
    assert.equal(opened.status, 201);

    const exhaustBudget = async (keyPrefix: string): Promise<void> => {
      const responses = await burstSales(fixture, fixture.ownerAuth, keyPrefix);
      assert.ok(responses.some((response) => response.status === 429), `${keyPrefix} must keep the financial budget exhausted`);
    };
    await exhaustBudget('aged-replay-initial-pressure');
    nowMs += 5 * 60_000;
    await exhaustBudget('aged-replay-later-pressure');

    const replay = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
    assert.equal(replay.status, 201, 'an exact committed replay must remain exempt even when unrelated traffic keeps the bucket empty');
    assert.equal(replay.json.sessionId, opened.json.sessionId);
  } finally {
    Date.now = realDateNow;
  }
});

test('router construction rejects unclassified authenticated mutation permissions', () => {
  const db = new DatabaseSync(':memory:');
  try {
    assert.throws(() => createRouter(db, [{
      method: 'POST',
      path: '/rate-limit-probe',
      auth: 'required',
      csrf: true,
      permission: 'audit.read',
      handler: () => ({ status: 200, body: {} }),
    }]), /unclassified mutation permission/);
  } finally {
    db.close();
  }
});
