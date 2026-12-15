import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createDeviceEnrollment } from '../src/identity/device-service.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { postPurchase, type Actor } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const OWNER_PASSWORD = 'owner test password';

async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { db, server, port };
}

function callPayload(
  port: number,
  method: string,
  path: string,
  payload: string,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...extraHeaders },
    }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject); req.end(payload);
  });
}

function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return callPayload(port, method, path, body === undefined ? '' : JSON.stringify(body), extraHeaders);
}

function callRaw(
  port: number,
  method: string,
  path: string,
  payload: string,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return callPayload(port, method, path, payload, extraHeaders);
}

async function close(server: import('node:http').Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function authenticate(port: number, db: DatabaseSync): Promise<Record<string, string>> {
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner',
    displayName: 'Owner',
    password: OWNER_PASSWORD,
    deviceName: 'API test device',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201);

  // Legacy operational tests intentionally exercise cross-location read models.
  // Use the approved shape for that visibility: a null-location backoffice device.
  const bootstrapActor: ActorContext = {
    userId: bootstrap.json.user.id,
    username: bootstrap.json.user.username,
    displayName: bootstrap.json.user.displayName,
    sessionId: bootstrap.json.session.id,
    deviceId: bootstrap.json.device.id,
    deviceType: bootstrap.json.device.type,
    locationId: bootstrap.json.device.locationId,
    roles: ['owner'],
    isRemote: bootstrap.json.session.isRemote,
    authVersion: 1,
    credentialKind: 'password',
  };
  const enrollment = createDeviceEnrollment(db, bootstrapActor, {
    deviceName: 'API cross-location backoffice',
    deviceType: 'backoffice',
    locationId: null,
  });
  const enrolled = await call(port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(enrolled.status, 201);
  const enrolledCookie = enrolled.headers['set-cookie'];
  assert.ok(Array.isArray(enrolledCookie));
  const login = await call(port, 'POST', '/api/auth/login', {
    username: 'owner',
    password: OWNER_PASSWORD,
  }, { cookie: enrolledCookie.map((cookie) => cookie.split(';')[0]).join('; ') });
  assert.equal(login.status, 200);
  const loginCookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(loginCookies));
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 5, unitCost: 8000,
    actor: { id: bootstrapActor.userId, permissions: ['inventory.purchase.create'] },
    actorContext: bootstrapActor,
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: bootstrapActor.deviceId, idempotencyKey: 'buy',
  });
  return {
    cookie: loginCookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': login.json.csrfToken,
  };
}

const TEST_USER_PASSWORD = 'operational test password';
const passwordVerifiers = new Map<string, string>();
function cachedPasswordVerifier(password: string): string {
  const cached = passwordVerifiers.get(password);
  if (cached !== undefined) return cached;
  const verifier = hashPassword(password);
  passwordVerifiers.set(password, verifier);
  return verifier;
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `missing role ${key}`);
  return row.id;
}

function insertTestUser(
  db: DatabaseSync,
  input: { id: string; username: string; roleKey?: string; permissions?: string[] },
): void {
  const id = input.id;
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1)
  `).run(id, input.username, input.username, cachedPasswordVerifier(TEST_USER_PASSWORD));
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(id, roleId(db, input.roleKey ?? 'cashier'), id);
  for (const permission of input.permissions ?? []) {
    db.prepare(`
      INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
      VALUES (?, ?, 'allow', 'test fixture explicit capability', ?)
    `).run(id, permission, id);
  }
}

function insertTestRole(db: DatabaseSync, key: string, permissions: readonly string[]): void {
  const id = `role_${key}`;
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)')
    .run(id, key, key, 'test fixture role');
  for (const permission of permissions) {
    db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)')
      .run(id, permission, 'allow');
  }
}

async function loginTestUser(port: number, ownerAuth: Record<string, string>, username: string): Promise<Record<string, string>> {
  const deviceCookie = ownerAuth.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  assert.ok(deviceCookie, 'test device cookie missing');
  const login = await call(port, 'POST', '/api/auth/login', { username, password: TEST_USER_PASSWORD }, { cookie: deviceCookie });
  assert.equal(login.status, 200);
  const loginCookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(loginCookies));
  return {
    cookie: loginCookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': login.json.csrfToken,
  };
}

function authorizationDenials(db: DatabaseSync, objectId: string): Array<Record<string, unknown>> {
  return db.prepare(`
    SELECT * FROM audit_events
    WHERE action = 'authorization.denied' AND object_id = ?
    ORDER BY id
  `).all(objectId) as Array<Record<string, unknown>>;
}

function actorAuthorizationDenials(db: DatabaseSync, actorUserId: string): Array<Record<string, unknown>> {
  return db.prepare(`
    SELECT * FROM audit_events
    WHERE action = 'authorization.denied' AND actor_user_id = ?
    ORDER BY id
  `).all(actorUserId) as Array<Record<string, unknown>>;
}

function denialAfter(row: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(String(row.after_json)) as Record<string, unknown>;
}

function suppressedDenialCount(row: Record<string, unknown>): number {
  return Number(denialAfter(row).suppressedAuthenticatedDenials ?? 0);
}

async function loginPermissionlessUser(
  port: number,
  db: DatabaseSync,
  ownerAuth: Record<string, string>,
  input: { id: string; username: string },
): Promise<Record<string, string>> {
  insertTestRole(db, 'permissionless', []);
  insertTestUser(db, { ...input, roleKey: 'permissionless' });
  return loginTestUser(port, ownerAuth, input.username);
}

test('sale endpoint posts atomic split payment sale through open drawer session', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const invalidBank = await call(port, 'POST', '/api/banks', { name: 'Crypto Exchange', kind: 'crypto' }, auth);
  assert.equal(invalidBank.status, 400);
  const bank = await call(port, 'POST', '/api/banks', { name: 'BCA', kind: 'bank' }, auth);
  assert.equal(bank.status, 201);
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, cashierId: 'kasir-pagi', openingFloat: 100000, idempotencyKey: 'open-api-1' }, auth);
  assert.equal(opened.status, 201);
  const bootAfterOpen = (await call(port, 'GET', '/api/bootstrap', undefined, auth)).json;
  assert.equal(bootAfterOpen.openDrawerSessions.some((row: { sessionId: number }) => row.sessionId === opened.json.sessionId), true);
  const sale = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: opened.json.sessionId, idempotencyKey: 'sale-api-1',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 15000 }, { channelCode: 'qris', amount: 10000, bankId: bank.json.id }],
  }, auth);
  assert.equal(sale.status, 201); assert.equal(sale.json.total, 24000); assert.equal(sale.json.totalPaid, 25000); assert.equal(sale.json.change, 1000);
  const underpaid = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: opened.json.sessionId, idempotencyKey: 'sale-api-2',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 1000 }],
  }, auth);
  assert.equal(underpaid.status, 400); assert.match(underpaid.json.error, /payment total/i);
  const missingCount = await call(port, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, cashierId: 'kasir-pagi', idempotencyKey: 'close-api-missing-count' }, auth);
  assert.equal(missingCount.status, 400);
  const closed = await call(port, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, countedCash: 113500, cashierId: 'kasir-pagi', idempotencyKey: 'close-api-1' }, auth);
  assert.equal(closed.status, 201); assert.equal(closed.json.expectedCash, 114000); assert.equal(closed.json.difference, -500);
});

test('sale endpoint replay with the same idempotency key returns the original sale without a second document', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'sale-replay-open' }, auth);
  assert.equal(opened.status, 201);
  const saleBody = {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'sale-replay-key',
    lines: [{ itemId: 1, qtyExact: '1', unitPriceMinor: '1200000' }],
    payments: [{ channelCode: 'cash', amountMinor: '1200000' }],
  };

  const first = await call(port, 'POST', '/api/sales', saleBody, auth);
  assert.equal(first.status, 201, JSON.stringify(first.json));
  const replay = await call(port, 'POST', '/api/sales', saleBody, auth);
  assert.equal(replay.status, 201, JSON.stringify(replay.json));
  assert.equal(replay.json.refId, first.json.refId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 1);
});

test('transfer endpoint posts instant transfer without in-transit or lifecycle actions', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const created = await call(port, 'POST', '/api/transfers', { itemId: 1, fromLoc: 1, toLoc: 2, qty: 1, idempotencyKey: 'transfer-api-1', note: 'restock cabang' }, auth);
  assert.equal(created.status, 201); assert.match(created.json.refId, /^\d+\/TR\/UTM\/\d{4}$/); assert.equal('status' in created.json, false);
  const stock = (await call(port, 'GET', '/api/stock/summary', undefined, auth)).json;
  const row = stock.find((entry: { sku: string }) => entry.sku === 'SP-59');
  assert.equal(row.quantities['1'], 4); assert.equal(row.quantities['2'], 1); assert.equal(row.quantities['0'] ?? 0, 0);
  const transfers = (await call(port, 'GET', '/api/transfers', undefined, auth)).json;
  assert.equal(transfers[0].qty, 1); assert.equal(transfers[0].note, 'restock cabang'); assert.equal('status' in transfers[0], false);
  assert.equal((await call(port, 'POST', '/api/transfers/1/send', { idempotencyKey: 'obsolete' }, auth)).status, 404);
});

test('bootstrap and movement drilldown endpoints return operational data', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const boot = (await call(port, 'GET', '/api/bootstrap', undefined, auth)).json;
  assert.equal(boot.locations.some((row: { name: string }) => row.name === 'in-transit'), false);
  assert.equal(boot.items.some((row: { sku: string }) => row.sku === 'SP-59'), true);
  assert.equal(boot.banks.some((row: { name: string }) => row.name === 'Sinarmas'), true);
  assert.deepEqual(boot.paymentChannels.map((row: { code: string }) => row.code), ['cash', 'qris', 'transfer_debit']);
  assert.deepEqual(boot.openDrawerSessions, []);
  const rows = (await call(port, 'GET', '/api/items/1/movements?locationId=1', undefined, auth)).json;
  assert.equal(rows[0].type, 'purchase');
  const card = (await call(port, 'GET', '/api/items/1/movements?locationId=1&view=kartu-stok', undefined, auth)).json;
  assert.equal(card.saldoAwal + card.totalMasuk - card.totalKeluar, card.saldoAkhir);
  assert.equal(typeof card.rows[0].masuk, 'number');
  assert.equal(typeof card.rows[0].saldo, 'number');
  assert.equal((await call(port, 'GET', '/api/nope', undefined, auth)).status, 404);
});

test('bootstrap filters embedded operational collections by exact visibility', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestRole(db, 'bootstrap_probe', ['bootstrap.read']);
  insertTestUser(db, { id: 'usr_bootstrap_probe', username: 'bootstrap-probe', roleKey: 'bootstrap_probe' });
  const probeAuth = await loginTestUser(port, ownerAuth, 'bootstrap-probe');

  const ownerBoot = (await call(port, 'GET', '/api/bootstrap', undefined, ownerAuth)).json;
  for (const key of ['items', 'locations', 'paymentChannels', 'stock', 'transfers', 'banks', 'openDrawerSessions']) {
    assert.equal(key in ownerBoot, true, `owner bootstrap missing ${key}`);
  }

  const response = await call(port, 'GET', '/api/bootstrap', undefined, probeAuth);
  assert.equal(response.status, 200);
  assert.equal(Array.isArray(response.json.locations), true, 'location master data remains bootstrap.read visibility');
  assert.equal(Array.isArray(response.json.items), true, 'item master data remains bootstrap.read visibility');
  assert.equal(Array.isArray(response.json.paymentChannels), true, 'payment channel master data remains bootstrap.read visibility');
  for (const key of ['stock', 'transfers', 'banks', 'openDrawerSessions']) {
    assert.equal(key in response.json, false, `${key} must be omitted without its exact visibility key`);
  }
});

test('movement cost fields require inventory.cost.read in movement and stock-card responses', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_costless_cashier', username: 'costless-cashier' });
  const cashierAuth = await loginTestUser(port, ownerAuth, 'costless-cashier');

  const ownerRows = (await call(port, 'GET', '/api/items/1/movements?locationId=1', undefined, ownerAuth)).json;
  assert.equal(ownerRows[0].unitCost, 8000);
  const ownerCard = (await call(port, 'GET', '/api/items/1/movements?locationId=1&view=kartu-stok', undefined, ownerAuth)).json;
  assert.equal(ownerCard.rows[0].unitCost, 8000);

  const cashierRowsResponse = await call(port, 'GET', '/api/items/1/movements?locationId=1', undefined, cashierAuth);
  assert.equal(cashierRowsResponse.status, 200);
  assert.equal('unitCost' in cashierRowsResponse.json[0], false, 'cashier without inventory.cost.read must not receive unitCost');
  const cashierCardResponse = await call(port, 'GET', '/api/items/1/movements?locationId=1&view=kartu-stok', undefined, cashierAuth);
  assert.equal(cashierCardResponse.status, 200);
  assert.equal('unitCost' in cashierCardResponse.json.rows[0], false, 'stock-card rows must apply the same cost visibility filter');
});

function deepScanPayload(payload: unknown): { keys: string[]; values: unknown[] } {
  const keys: string[] = [];
  const values: unknown[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const entry of node) walk(entry);
      return;
    }
    if (typeof node === 'object' && node !== null) {
      for (const [key, value] of Object.entries(node)) {
        keys.push(key);
        walk(value);
      }
      return;
    }
    values.push(node);
  };
  walk(payload);
  return { keys, values };
}

test('bootstrap payload deep scan leaks no cost data or administrative metadata', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_bootscan_cashier', username: 'bootscan-cashier' });
  const cashierAuth = await loginTestUser(port, ownerAuth, 'bootscan-cashier');

  // The scan is only meaningful if cost data actually exists in the database:
  // the fixture purchase posts unit cost 8000 into the movement ledger.
  const costRows = db.prepare('SELECT unit_cost FROM movements WHERE unit_cost IS NOT NULL').all() as Array<{ unit_cost: number }>;
  assert.equal(costRows.length > 0, true, 'fixture must persist real cost rows for the scan to be non-vacuous');
  const seededCosts = new Set(costRows.map((row) => Number(row.unit_cost)));
  assert.equal(seededCosts.has(8000), true);

  // Populate the optional collections so scanning them is non-vacuous: a
  // transfer row and an open drawer session must actually be embedded in the
  // owner payload while the scan asserts what fields they cannot carry. The
  // drawer is opened by the cashier on the shared enrolled device, which is
  // exactly the device filter listOpenDrawerSessions applies.
  const transfer = await call(port, 'POST', '/api/transfers', { itemId: 1, fromLoc: 1, toLoc: 2, qty: 1, idempotencyKey: 'bootscan-transfer', note: 'bootscan' }, ownerAuth);
  assert.equal(transfer.status, 201);
  const drawer = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'bootscan-drawer' }, cashierAuth);
  assert.equal(drawer.status, 201);

  const ownerResponse = await call(port, 'GET', '/api/bootstrap', undefined, ownerAuth);
  assert.equal(ownerResponse.status, 200);
  assert.equal(ownerResponse.json.transfers.length > 0, true, 'owner bootstrap must embed transfer rows for the scan to be non-vacuous');
  assert.equal(ownerResponse.json.openDrawerSessions.length > 0, true, 'owner bootstrap must embed open drawer rows for the scan to be non-vacuous');

  // Cost data must be absent for every role, including the owner with full
  // visibility: bootstrap read models structurally omit unit cost, so even a
  // legitimate inventory.cost.read holder never receives HPP here.
  for (const [costLabel, auth] of [['cashier', cashierAuth], ['owner', ownerAuth]] as const) {
    const response = await call(port, 'GET', '/api/bootstrap', undefined, auth);
    assert.equal(response.status, 200);
    const scan = deepScanPayload(response.json);
    const costKeys = scan.keys.filter((key) => /cost|hpp/i.test(key));
    assert.deepEqual(costKeys, [], `${costLabel} bootstrap must not carry any cost/HPP key`);
    for (const cost of seededCosts) {
      assert.equal(
        scan.values.some((value) => value === cost),
        false,
        `seeded cost value ${String(cost)} must not appear anywhere in the ${costLabel} bootstrap payload`,
      );
    }
  }

  // Administrative metadata must be absent regardless of role: bootstrap is an
  // operational payload, never an administration channel. Scanning the owner
  // response too proves the absence is structural rather than permission luck.
  // Keys are matched lowercase without separators so snake_case, camelCase,
  // and bare forms of the same secret material are all covered.
  const sensitiveExactKeys = new Set([
    'password', 'passwordverifier', 'verifier', 'pinverifier', 'pin',
    'secret', 'secrethash', 'token', 'tokenhash', 'csrf', 'csrftoken', 'csrfhash',
    'codehash', 'codesalt', 'temporarypassword',
  ]);
  const adminCollectionKeys = new Set([
    'users', 'audit', 'auditevents', 'devices', 'roles', 'permissions',
    'sessions', 'approvals', 'authconfig', 'policyrules', 'permissionoverrides',
  ]);
  const normalizeKey = (key: string): string => key.toLowerCase().replace(/[_\-\s]/g, '');
  for (const [label, auth] of [['cashier', cashierAuth], ['owner', ownerAuth]] as const) {
    const response = await call(port, 'GET', '/api/bootstrap', undefined, auth);
    assert.equal(response.status, 200);
    const deepScan = deepScanPayload(response.json);
    const leakedSensitive = deepScan.keys.filter((key) => sensitiveExactKeys.has(normalizeKey(key)));
    assert.deepEqual(leakedSensitive, [], `${label} bootstrap must not carry credential or token material keys`);
    const leakedAdmin = deepScan.keys.filter((key) => adminCollectionKeys.has(normalizeKey(key)));
    assert.deepEqual(leakedAdmin, [], `${label} bootstrap must not embed administrative collections or config`);
  }
});

test('closing another user drawer requires drawer.close_other and denial is audited without mutation', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_drawer_cashier_one', username: 'drawer-cashier-one' });
  insertTestUser(db, { id: 'usr_drawer_cashier_two', username: 'drawer-cashier-two' });
  const cashierOne = await loginTestUser(port, ownerAuth, 'drawer-cashier-one');
  const cashierTwo = await loginTestUser(port, ownerAuth, 'drawer-cashier-two');

  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'close-other-open' }, cashierOne);
  assert.equal(opened.status, 201);
  const denied = await call(port, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, countedCash: 100000, idempotencyKey: 'close-other-denied' }, cashierTwo);
  assert.equal(denied.status, 403);
  assert.equal((db.prepare('SELECT closed_at FROM cash_sessions WHERE id = ?').get(opened.json.sessionId) as { closed_at: string | null }).closed_at, null);
  const denials = authorizationDenials(db, '/api/drawer/close');
  assert.equal(denials.length, 1);
  const after = JSON.parse(String(denials[0].after_json)) as Record<string, unknown>;
  assert.equal(after.permission, 'drawer.close_other');

  const closed = await call(port, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, countedCash: 100000, idempotencyKey: 'close-other-owner' }, ownerAuth);
  assert.equal(closed.status, 201);
  const ownerUser = db.prepare("SELECT id FROM auth_users WHERE username = 'owner'").get() as { id: string };
  assert.equal(closed.json.closedBy, ownerUser.id, 'server must report the authenticated owner as the closer');
  const persisted = db.prepare('SELECT closed_by FROM cash_sessions WHERE id = ?').get(opened.json.sessionId) as { closed_by: string };
  assert.equal(persisted.closed_by, ownerUser.id, 'server must persist the authenticated owner as the closer');
  assert.notEqual(closed.json.closedBy, opened.json.cashierId);
});

test('POST /api/sales rejects unknown top-level keys before posting', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'strict-sale-open' }, auth);
  assert.equal(opened.status, 201);

  const saleBody = {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'strict-sale-control',
    lines: [{ itemId: 1, qtyExact: '1', unitPriceMinor: '1200000' }],
    payments: [{ channelCode: 'cash', amountMinor: '1200000' }],
  };
  const control = await call(port, 'POST', '/api/sales', saleBody, auth);
  assert.equal(control.status, 201);

  const malicious = await call(port, 'POST', '/api/sales', {
    ...saleBody,
    idempotencyKey: 'strict-sale-unknown-keys',
    unexpectedField: true,
    actorId: 'evil',
    roles: ['owner'],
  }, auth);
  assert.equal(malicious.status, 400);
  assert.equal(malicious.json.code, 'validation');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 1);
});

test('POST /api/sales rejects duplicate JSON keys at the parser boundary', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'duplicate-json-open' }, auth);
  assert.equal(opened.status, 201);

  const rawBody = `{
    "locationId": 1,
    "locationId": 2,
    "cashSessionId": ${opened.json.sessionId},
    "idempotencyKey": "duplicate-json-sale",
    "lines": [{ "itemId": 1, "qtyExact": "1", "unitPriceMinor": "1200000" }],
    "payments": [{ "channelCode": "cash", "amountMinor": "1200000" }]
  }`;
  const response = await callRaw(port, 'POST', '/api/sales', rawBody, auth);
  assert.equal(response.status, 400);
  assert.equal(response.json.code, 'invalid_request');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
});

test('POST /api/sales rejects unknown nested sale input keys before posting', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const auth = await authenticate(port, db);
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'strict-nested-sale-open' }, auth);
  assert.equal(opened.status, 201);

  const saleBody = {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'strict-nested-sale-control',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  };
  const control = await call(port, 'POST', '/api/sales', saleBody, auth);
  assert.equal(control.status, 201);

  const attempts: Array<[string, Record<string, unknown>]> = [
    ['line', { ...saleBody, idempotencyKey: 'strict-nested-sale-line', lines: [{ ...saleBody.lines[0], unexpectedField: true }] }],
    ['payment', { ...saleBody, idempotencyKey: 'strict-nested-sale-payment', payments: [{ ...saleBody.payments[0], unexpectedField: true }] }],
    ['credit', { ...saleBody, idempotencyKey: 'strict-nested-sale-credit', credit: { customerId: 'customer', unexpectedField: true } }],
  ];
  for (const [label, body] of attempts) {
    const response = await call(port, 'POST', '/api/sales', body, auth);
    assert.equal(response.status, 400, label);
    assert.equal(response.json.code, 'validation', label);
  }
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 1);
});

test('sale price override uses exact capability and writes authorization denial audit', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_plain_sale_cashier', username: 'plain-sale-cashier' });
  insertTestUser(db, { id: 'usr_override_sale_cashier', username: 'override-sale-cashier', permissions: ['sale.price_override'] });
  insertTestUser(db, { id: 'usr_cost_aware_sale_cashier', username: 'cost-aware-sale-cashier', permissions: ['sale.price_override', 'inventory.cost.read'] });
  const plainAuth = await loginTestUser(port, ownerAuth, 'plain-sale-cashier');
  const overrideAuth = await loginTestUser(port, ownerAuth, 'override-sale-cashier');
  const costAwareAuth = await loginTestUser(port, ownerAuth, 'cost-aware-sale-cashier');

  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'price-open' }, plainAuth);
  assert.equal(opened.status, 201);
  const saleBody = {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'price-sale-denied',
    lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 11000 }],
  };
  const denied = await call(port, 'POST', '/api/sales', saleBody, plainAuth);
  assert.equal(denied.status, 403);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
  // sale.price_override alone is the override capability: cost visibility is a
  // separate read permission and must not gate exercising the override.
  const costBlindOverride = await call(port, 'POST', '/api/sales', { ...saleBody, idempotencyKey: 'price-sale-cost-blind' }, overrideAuth);
  assert.equal(costBlindOverride.status, 201);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 1);

  const denials = authorizationDenials(db, '/api/sales');
  assert.equal(denials.length, 1);
  const firstAfter = JSON.parse(String(denials[0].after_json)) as Record<string, unknown>;
  assert.equal(firstAfter.permission, 'sale.price_override');

  const allowed = await call(port, 'POST', '/api/sales', { ...saleBody, idempotencyKey: 'price-sale-allowed' }, costAwareAuth);
  assert.equal(allowed.status, 201);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 2);
});

test('cashier cannot create banks or transfers without exact mutation capability', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_operational_cashier', username: 'operational-cashier' });
  const cashierAuth = await loginTestUser(port, ownerAuth, 'operational-cashier');

  const bank = await call(port, 'POST', '/api/banks', { name: 'Forbidden Bank', kind: 'bank', idempotencyKey: 'bank-forbidden' }, cashierAuth);
  assert.equal(bank.status, 403);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM banks WHERE name = ?').get('Forbidden Bank') as { count: number }).count, 0);

  const transfer = await call(port, 'POST', '/api/transfers', { itemId: 1, fromLoc: 1, toLoc: 2, qty: 1, idempotencyKey: 'transfer-forbidden' }, cashierAuth);
  assert.equal(transfer.status, 403);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE idempotency_key = 'transfer-forbidden:out'").get() as { count: number }).count, 0);
  assert.ok(authorizationDenials(db, '/api/banks').length > 0);
  assert.ok(authorizationDenials(db, '/api/transfers').length > 0);
});

test('authenticated domain denial audits are capped per actor permission window with compact suppression counting', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_denial_flood_cashier', username: 'denial-flood-cashier' });
  const cashierAuth = await loginTestUser(port, ownerAuth, 'denial-flood-cashier');
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'denial-flood-open' }, cashierAuth);
  assert.equal(opened.status, 201);

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    for (let index = 0; index < 6; index += 1) {
      const denied = await call(port, 'POST', '/api/sales', {
        locationId: 1,
        cashSessionId: opened.json.sessionId,
        idempotencyKey: `denial-flood-${index}`,
        lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
        payments: [{ channelCode: 'cash', amount: 11000 }],
      }, cashierAuth);
      assert.equal(denied.status, 403);
    }
    Date.now = () => base + 61_000;
    const followUp = await call(port, 'POST', '/api/sales', {
      locationId: 1,
      cashSessionId: opened.json.sessionId,
      idempotencyKey: 'denial-flood-follow-up',
      lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
      payments: [{ channelCode: 'cash', amount: 11000 }],
    }, cashierAuth);
    assert.equal(followUp.status, 403);
  } finally {
    Date.now = realNow;
  }

  const denials = authorizationDenials(db, '/api/sales');
  assert.equal(denials.length, 5, 'seven attempts must produce four same-permission rows in the first window plus one follow-up row');
  const afters = denials.map((row) => JSON.parse(String(row.after_json)) as Record<string, unknown>);
  assert.ok(afters.every((after) => after.permission === 'sale.price_override'), 'the flood must reach the domain price-override capability check');
  assert.deepEqual(afters.map((after) => after.suppressedAuthenticatedDenials), [0, 0, 0, 0, 2]);
});

test('authenticated middleware denial audits are capped per actor permission window', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  const probeAuth = await loginPermissionlessUser(port, db, ownerAuth, { id: 'usr_middleware_denial_probe', username: 'middleware-denial-probe' });

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    for (let index = 0; index < 6; index += 1) {
      assert.equal((await call(port, 'GET', '/api/transfers', undefined, probeAuth)).status, 403);
    }
    Date.now = () => base + 61_000;
    assert.equal((await call(port, 'GET', '/api/transfers', undefined, probeAuth)).status, 403);
  } finally {
    Date.now = realNow;
  }

  const rows = actorAuthorizationDenials(db, 'usr_middleware_denial_probe')
    .filter((row) => row.object_id === '/api/transfers');
  assert.equal(rows.length, 5, 'router middleware must compact a same-permission flood to four rows in one window');
  const afters = rows.map(denialAfter);
  assert.ok(afters.every((after) => after.permission === 'inventory.transfer.read'));
  assert.deepEqual(afters.map((after) => after.suppressedAuthenticatedDenials), [0, 0, 0, 0, 2]);
});

test('csrf denial audits share the authenticated denial cap for the same actor and permission', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  const probeAuth = await loginPermissionlessUser(port, db, ownerAuth, { id: 'usr_csrf_denial_probe', username: 'csrf-denial-probe' });
  const csrflessAuth = { cookie: probeAuth.cookie };

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    // The same actor alternates invalid-CSRF denials and valid-CSRF capability
    // denials against one route. Both layers charge the route permission key,
    // so the shared cap must compact them jointly instead of keeping a
    // separate uncapped CSRF stream.
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, csrflessAuth)).status, 403);
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, probeAuth)).status, 403);
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, csrflessAuth)).status, 403);
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, probeAuth)).status, 403);
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, csrflessAuth)).status, 403);
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, probeAuth)).status, 403);
    Date.now = () => base + 61_000;
    assert.equal((await call(port, 'POST', '/api/banks', { name: 'CSRF Probe', kind: 'bank' }, csrflessAuth)).status, 403);
  } finally {
    Date.now = realNow;
  }

  const rows = actorAuthorizationDenials(db, 'usr_csrf_denial_probe')
    .filter((row) => row.object_id === '/api/banks');
  assert.equal(rows.length, 5, 'invalid-CSRF denials must share the same four-per-window cap as capability denials');
  const afters = rows.map(denialAfter);
  assert.ok(afters.every((after) => after.permission === 'payment.bank.manage'), 'csrf denials must charge the route permission surface');
  assert.deepEqual(afters.map((after) => after.suppressedAuthenticatedDenials), [0, 0, 0, 0, 2]);
  assert.match(String(rows[0].reason), /csrf/i, 'the first interleaved denial is the invalid-CSRF one and must keep its reason');
  const csrfActionRows = db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'auth.csrf.denied'").get() as { count: number };
  assert.equal(csrfActionRows.count, 0, 'csrf denial rows must not bypass the shared bounded writer');
});

test('late distinct permission keys are not re-armed by the actor window edge', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  const probeAuth = await loginPermissionlessUser(port, db, ownerAuth, { id: 'usr_late_key_denial_probe', username: 'late-key-denial-probe' });

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    assert.equal((await call(port, 'GET', '/api/bootstrap', undefined, probeAuth)).status, 403);

    Date.now = () => base + 30_000;
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await call(port, 'GET', '/api/transfers', undefined, probeAuth)).status, 403);
    }

    Date.now = () => base + 61_000;
    assert.equal((await call(port, 'GET', '/api/transfers', undefined, probeAuth)).status, 403);

    Date.now = () => base + 91_000;
    assert.equal((await call(port, 'GET', '/api/transfers', undefined, probeAuth)).status, 403);
  } finally {
    Date.now = realNow;
  }

  const rows = actorAuthorizationDenials(db, 'usr_late_key_denial_probe')
    .filter((row) => row.object_id === '/api/transfers');
  assert.equal(rows.length, 5, 'the actor-window reset must not re-arm a permission key whose own sixty-second window is still active');
  const afters = rows.map(denialAfter);
  assert.deepEqual(afters.map((after) => after.suppressedAuthenticatedDenials), [0, 0, 0, 0, 2]);
});

test('distinct permission probes retain detail while same-key spam is compactly accounted', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  const probeAuth = await loginPermissionlessUser(port, db, ownerAuth, { id: 'usr_distinct_denial_probe', username: 'distinct-denial-probe' });

  const realNow = Date.now;
  const base = realNow();
  try {
    Date.now = () => base;
    for (let index = 0; index < 6; index += 1) {
      assert.equal((await call(port, 'GET', '/api/transfers', undefined, probeAuth)).status, 403);
    }
    assert.equal((await call(port, 'GET', '/api/auth/users', undefined, probeAuth)).status, 403);
    assert.equal((await call(port, 'POST', '/api/banks', {}, probeAuth)).status, 403);
  } finally {
    Date.now = realNow;
  }

  const rows = actorAuthorizationDenials(db, 'usr_distinct_denial_probe');
  assert.equal(rows.length, 6, 'two distinct probes must retain rows even after four same-key transfer rows');
  const afters = rows.map(denialAfter);
  const countByPermission = new Map<string, number>();
  for (const after of afters) {
    const permission = String(after.permission);
    countByPermission.set(permission, (countByPermission.get(permission) ?? 0) + 1);
  }
  assert.equal(countByPermission.get('inventory.transfer.read'), 4);
  assert.equal(countByPermission.get('auth.user.read'), 1);
  assert.equal(countByPermission.get('payment.bank.manage'), 1);
  const suppressedTotal = rows.reduce((sum, row) => sum + suppressedDenialCount(row), 0);
  assert.equal(suppressedTotal, 2, 'the two same-key excess probes must be accounted exactly once');
  assert.equal(rows.length + suppressedTotal, 8, 'written rows plus compacted counts must reconcile with every denial attempt');
});

test('permission-key rotation cannot exceed the global per-actor denial audit backstop', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  const probeAuth = await loginPermissionlessUser(port, db, ownerAuth, { id: 'usr_rotating_denial_probe', username: 'rotating-denial-probe' });
  const probes: Array<{ method: string; path: string; permission: string }> = [
    { method: 'GET', path: '/api/bootstrap', permission: 'bootstrap.read' },
    { method: 'GET', path: '/api/stock/summary', permission: 'inventory.stock.read' },
    { method: 'GET', path: '/api/items/1/movements', permission: 'inventory.movement.read' },
    { method: 'GET', path: '/api/transfers', permission: 'inventory.transfer.read' },
    { method: 'GET', path: '/api/banks', permission: 'payment.bank.read' },
    { method: 'GET', path: '/api/auth/users', permission: 'auth.user.read' },
    { method: 'POST', path: '/api/auth/users', permission: 'auth.user.manage' },
    { method: 'GET', path: '/api/auth/roles', permission: 'auth.role.read' },
    { method: 'POST', path: '/api/auth/roles', permission: 'auth.role.manage' },
    { method: 'PATCH', path: '/api/auth/roles/role_permissionless', permission: 'auth.permission.manage' },
    { method: 'GET', path: '/api/auth/devices', permission: 'auth.device.read' },
    { method: 'POST', path: '/api/auth/devices/enrollments', permission: 'auth.device.manage' },
    { method: 'GET', path: '/api/auth/config', permission: 'auth.config.manage' },
    { method: 'GET', path: '/api/auth/policies', permission: 'auth.policy.read' },
    { method: 'POST', path: '/api/auth/policies', permission: 'auth.policy.manage' },
    { method: 'POST', path: '/api/transfers', permission: 'inventory.transfer.create' },
    { method: 'POST', path: '/api/banks', permission: 'payment.bank.manage' },
    { method: 'POST', path: '/api/drawer/open', permission: 'drawer.open' },
  ];
  assert.equal(new Set(probes.map((probe) => probe.permission)).size, probes.length, 'rotation fixture must use distinct permission keys');
  db.prepare(`
    INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
    VALUES (?, 'sale.create', 'allow', 'rotation cross-path fixture', ?)
  `).run('usr_rotating_denial_probe', 'usr_rotating_denial_probe');
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'rotation-cross-path-open' }, ownerAuth);
  assert.equal(opened.status, 201);

  const realNow = Date.now;
  const base = realNow();
  const probe = async (input: { method: string; path: string }): Promise<void> => {
    const body = input.method === 'GET' ? undefined : {};
    assert.equal((await call(port, input.method, input.path, body, probeAuth)).status, 403);
  };
  try {
    Date.now = () => base;
    for (let round = 0; round < 4; round += 1) {
      for (const input of probes.slice(0, 16)) await probe(input);
    }
    assert.equal(actorAuthorizationDenials(db, 'usr_rotating_denial_probe').length, 64, 'four rows per key may fill exactly the global backstop');

    await probe(probes[16]);
    const domainDenied = await call(port, 'POST', '/api/sales', {
      locationId: 1,
      cashSessionId: opened.json.sessionId,
      idempotencyKey: 'rotation-cross-path-domain-denial',
      lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
      payments: [{ channelCode: 'cash', amount: 11000 }],
    }, probeAuth);
    assert.equal(domainDenied.status, 403);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count, 0);
    assert.equal(actorAuthorizationDenials(db, 'usr_rotating_denial_probe').length, 64, 'middleware rotation and domain denials must share the global backstop');

    Date.now = () => base + 59_999;
    await probe(probes[17]);
    assert.equal(actorAuthorizationDenials(db, 'usr_rotating_denial_probe').length, 64, 'a fresh key at the final instant of the same window must not re-arm the global ceiling');

    Date.now = () => base + 60_000;
    await probe(probes[16]);
  } finally {
    Date.now = realNow;
  }

  const rows = actorAuthorizationDenials(db, 'usr_rotating_denial_probe');
  assert.equal(rows.length, 65, 'only the first next-window probe may add a row after the capped window');
  const bankManageRows = rows.filter((row) => denialAfter(row).permission === 'payment.bank.manage');
  assert.equal(bankManageRows.length, 1, 'the seventeenth key must retain detail in the next window');
  assert.equal(suppressedDenialCount(bankManageRows[0]), 3, 'one rotated middleware probe, one domain probe, and one same-window fresh-key probe must be carried exactly once');
  assert.equal(rows.filter((row) => denialAfter(row).permission === 'sale.price_override').length, 0, 'the domain probe must be compacted rather than written outside the shared cap');
  const suppressedTotal = rows.reduce((sum, row) => sum + suppressedDenialCount(row), 0);
  assert.equal(rows.length + suppressedTotal, 68, 'written rows plus compacted counts must reconcile with every rotated denial attempt');
});

test('bank creation writes atomic audit with server-derived actor and network context', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);

  const bank = await call(port, 'POST', '/api/banks', { name: 'Audit Bank', kind: 'bank' }, ownerAuth);
  assert.equal(bank.status, 201);
  const owner = db.prepare("SELECT id FROM auth_users WHERE username = 'owner'").get() as { id: string };
  const device = db.prepare("SELECT id FROM auth_devices WHERE name = 'API cross-location backoffice'").get() as { id: string };
  const session = db.prepare('SELECT id FROM auth_sessions WHERE user_id = ? AND device_id = ?').get(owner.id, device.id) as { id: string };
  const audits = db.prepare("SELECT * FROM audit_events WHERE action = 'payment.bank.create' AND object_id = ?")
    .all(String(bank.json.id)) as Array<Record<string, unknown>>;
  assert.equal(audits.length, 1);
  const audit = audits[0];
  assert.equal(audit.actor_user_id, owner.id);
  assert.equal(audit.actor_session_id, session.id);
  assert.equal(audit.actor_device_id, device.id);
  assert.equal(audit.is_remote, 0);
  assert.equal(audit.outcome, 'success');
  assert.equal(audit.object_type, 'payment_bank');
  const after = JSON.parse(String(audit.after_json)) as Record<string, unknown>;
  assert.deepEqual({ name: after.name, kind: after.kind, active: after.active }, { name: 'Audit Bank', kind: 'bank', active: true });
  const network = JSON.parse(String(audit.network_context_json)) as Record<string, unknown>;
  assert.equal(network.isLoopback, true);
  assert.equal(network.transport, 'http');
  assert.equal(typeof network.remoteAddress, 'string');
});

test('negative-stock override is reachable only after audited business config enables it', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_negative_stock_cashier', username: 'negative-stock-cashier', permissions: ['inventory.negative_stock.override'] });
  const cashierAuth = await loginTestUser(port, ownerAuth, 'negative-stock-cashier');

  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'negative-config-open' }, cashierAuth);
  assert.equal(opened.status, 201);
  const saleBody = {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    lines: [{ itemId: 1, qty: 6, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 72000 }],
  };
  const blocked = await call(port, 'POST', '/api/sales', { ...saleBody, idempotencyKey: 'negative-config-blocked' }, cashierAuth);
  assert.equal(blocked.status, 400);
  assert.match(blocked.json.error, /insufficient stock/i);

  const config = await call(port, 'PATCH', '/api/auth/config', {
    values: { 'inventory.allowNegativeStock': true },
    reason: 'owner enables audited negative stock override for controlled stock recovery',
  }, ownerAuth);
  assert.equal(config.status, 200);
  assert.equal(config.json['inventory.allowNegativeStock'], true);

  const allowed = await call(port, 'POST', '/api/sales', { ...saleBody, idempotencyKey: 'negative-config-allowed' }, cashierAuth);
  assert.equal(allowed.status, 201);
  const overrideAudits = db.prepare("SELECT * FROM audit_events WHERE action = 'inventory.negative_stock.override'").all() as Array<Record<string, unknown>>;
  assert.equal(overrideAudits.length, 1);
  assert.equal(overrideAudits[0].actor_user_id, 'usr_negative_stock_cashier');
  const overrideNetwork = JSON.parse(String(overrideAudits[0].network_context_json)) as Record<string, unknown>;
  assert.equal(overrideNetwork.isLoopback, true);
  assert.equal(overrideNetwork.transport, 'http');
  assert.equal(typeof overrideNetwork.remoteAddress, 'string');

  // Restore a positive costed stock position so the disabled-policy probe reaches
  // the stock guard rather than the domain's unknown-cost validation.
  postPurchase(db, { itemId: 1, locationId: 1, qty: 2, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'test', idempotencyKey: 'negative-config-restock' });
  const disabled = await call(port, 'PATCH', '/api/auth/config', {
    values: { 'inventory.allowNegativeStock': false },
    reason: 'restore default hard stock block',
  }, ownerAuth);
  assert.equal(disabled.status, 200);
  const configAudits = db.prepare("SELECT after_json FROM audit_events WHERE action = 'auth.config.change' ORDER BY id")
    .all() as Array<{ after_json: string }>;
  const negativeStockConfigAudits = configAudits
    .map((row) => JSON.parse(row.after_json) as { values?: Record<string, unknown> })
    .filter((after) => after.values !== undefined && 'inventory.allowNegativeStock' in after.values);
  assert.equal(negativeStockConfigAudits.length, 2, 'both business-config transitions must be audit-trailed');
  const blockedAgain = await call(port, 'POST', '/api/sales', { ...saleBody, idempotencyKey: 'negative-config-blocked-again' }, cashierAuth);
  assert.equal(blockedAgain.status, 400);
  assert.match(blockedAgain.json.error, /insufficient stock/i);
});
