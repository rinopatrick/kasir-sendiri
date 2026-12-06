import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import type { Actor } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { postPurchase } from '../src/posting.ts';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { postInstantTransfer } from '../src/transfers.ts';

const OWNER_USERNAME = 'owner';
const OWNER_PASSWORD = 'owner correct password';
const SCOPED_ADMIN_USERNAME = 'scoped-admin';
const SCOPED_ADMIN_PASSWORD = 'scoped admin correct password';
const LOCATION_TWO_SECRET = 'location-two-backoffice-secret';
const UNBOUND_SECRET = 'unbound-backoffice-secret';

type CookieJar = Map<string, string>;

interface RawResponse {
  status: number;
  json: any;
  headers: IncomingHttpHeaders;
}

interface Fixture {
  db: DatabaseSync;
  server: Server;
  port: number;
  ownerCookies: CookieJar;
  bootstrapJson: any;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function storeCookies(jar: CookieJar, headers: IncomingHttpHeaders): void {
  for (const row of headers['set-cookie'] ?? []) {
    const pair = row.split(';', 1)[0];
    const equals = pair.indexOf('=');
    if (equals > 0) jar.set(pair.slice(0, equals), pair.slice(equals + 1));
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
  options: { cookies?: CookieJar; csrfToken?: string } = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(payload)),
    };
    if (options.cookies && options.cookies.size > 0) {
      headers.cookie = [...options.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (options.csrfToken) headers['x-csrf-token'] = options.csrfToken;
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers });
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function get(fixture: Fixture, path: string, cookies: CookieJar): Promise<RawResponse> {
  return callRaw(fixture.port, 'GET', path, undefined, { cookies });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function startFixture(t: test.TestContext): Promise<Fixture> {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  seedIdentityRoles(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await close(server);
    db.close();
  });
  const port = (server.address() as AddressInfo).port;
  const bootstrap = await callRaw(port, 'POST', '/api/auth/bootstrap-owner', {
    username: OWNER_USERNAME,
    displayName: 'Store Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Bound owner backoffice',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  return { db, server, port, ownerCookies: cookieJarFrom(bootstrap.headers), bootstrapJson: bootstrap.json };
}

function insertBackofficeDevice(db: DatabaseSync, input: { id: string; secret: string; locationId: number | null; enrolledBy: string }): void {
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, 'backoffice', ?, 'active', ?, ?)
  `).run(input.id, `Device ${input.id}`, input.locationId, sha256Hex(input.secret), input.enrolledBy);
}

async function loginWithDevice(
  fixture: Fixture,
  secret: string,
  username = OWNER_USERNAME,
  password = OWNER_PASSWORD,
): Promise<CookieJar> {
  const cookies: CookieJar = new Map([[DEVICE_COOKIE, secret]]);
  const login = await callRaw(fixture.port, 'POST', '/api/auth/login', { username, password }, { cookies });
  assert.equal(login.status, 200);
  storeCookies(cookies, login.headers);
  return cookies;
}

let cachedScopedAdminVerifier: string | undefined;
function scopedAdminVerifier(): string {
  cachedScopedAdminVerifier ??= hashPassword(SCOPED_ADMIN_PASSWORD);
  return cachedScopedAdminVerifier;
}

function insertSingleLocationAdmin(db: DatabaseSync): void {
  const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'admin'").get() as { id: string };
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, location_scope_mode, auth_version)
    VALUES ('usr_single_location_admin', ?, 'Single Location Admin', 'active', ?, 0, 'selected', 1)
  `).run(SCOPED_ADMIN_USERNAME, scopedAdminVerifier());
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run('usr_single_location_admin', role.id, 'usr_single_location_admin');
  db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)')
    .run('usr_single_location_admin', 1);
}

function seedScopedOperationalData(db: DatabaseSync): { localTransferRef: string; foreignTransferRef: string } {
  const directAdmin: Actor = testActor(['inventory.purchase.create', 'inventory.transfer.create'], { id: 'usr_direct_read_scope_fixture', deviceId: 'direct-read-scope-fixture' });
  for (const [locationId, qty] of [[1, 5], [2, 7], [3, 11]] as const) {
    postPurchase(db, {
      itemId: 1,
      locationId,
      qty,
      unitCost: 1000,
      actor: directAdmin,
    actorContext: postingActorContext(db, directAdmin),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
      deviceId: 'direct-read-scope-fixture',
      idempotencyKey: `read-scope-item1-purchase-${locationId}`,
    });
  }
  for (const locationId of [1, 2, 3]) {
    postPurchase(db, {
      itemId: 2,
      locationId,
      qty: 10,
      unitCost: 1000,
      actor: directAdmin,
    actorContext: postingActorContext(db, directAdmin),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
      deviceId: 'direct-read-scope-fixture',
      idempotencyKey: `read-scope-item2-purchase-${locationId}`,
    });
  }
  const localTransfer = postInstantTransfer(db, {
    itemId: 2,
    fromLoc: 1,
    toLoc: 2,
    qty: 1,
    actor: directAdmin,
    actorContext: postingActorContext(db, directAdmin),
    deviceId: 'direct-read-scope-fixture',
    idempotencyKey: 'read-scope-transfer-local',
  }, { allowNegativeStock: false });
  const foreignTransfer = postInstantTransfer(db, {
    itemId: 2,
    fromLoc: 2,
    toLoc: 3,
    qty: 2,
    actor: directAdmin,
    actorContext: postingActorContext(db, directAdmin),
    deviceId: 'direct-read-scope-fixture',
    idempotencyKey: 'read-scope-transfer-foreign',
  }, { allowNegativeStock: false });
  return { localTransferRef: localTransfer.refId, foreignTransferRef: foreignTransfer.refId };
}

function itemOneStockRow(rows: Array<{ itemId?: number; id?: number; quantities: Record<string, number>; total: number }>): { quantities: Record<string, number>; total: number } {
  const row = rows.find((entry) => entry.id === 1 || entry.itemId === 1);
  assert.ok(row, 'item 1 stock row missing');
  return row;
}

test('location-bound actors get only device-location movements for missing or malformed selectors', async (t) => {
  const fixture = await startFixture(t);
  seedScopedOperationalData(fixture.db);

  const noSelector = await get(fixture, '/api/items/1/movements', fixture.ownerCookies);
  assert.equal(noSelector.status, 200);
  assert.equal(noSelector.json.length, 1, 'unscoped movement drilldown must be narrowed to the bound device location');
  assert.equal(noSelector.json[0].toLocationName, 'utama');

  const malformed = await get(fixture, '/api/items/1/movements?locationId=not-a-number', fixture.ownerCookies);
  assert.equal(malformed.status, 200);
  assert.equal(malformed.json.length, 1, 'malformed selectors must not become an unscoped cross-location read');
  assert.equal(malformed.json[0].toLocationName, 'utama');

  const foreign = await get(fixture, '/api/items/1/movements?locationId=2', fixture.ownerCookies);
  assert.equal(foreign.status, 403);
  const correct = await get(fixture, '/api/items/1/movements?locationId=1', fixture.ownerCookies);
  assert.equal(correct.status, 200);
  assert.equal(correct.json.length, 1);
  assert.equal(correct.json[0].toLocationName, 'utama');
});

test('unscoped kartu stok uses the bound device location rather than silently defaulting to location one', async (t) => {
  const fixture = await startFixture(t);
  seedScopedOperationalData(fixture.db);
  insertBackofficeDevice(fixture.db, {
    id: 'dev_location_two_read_scope',
    secret: LOCATION_TWO_SECRET,
    locationId: 2,
    enrolledBy: fixture.bootstrapJson.user.id,
  });
  const locationTwoCookies = await loginWithDevice(fixture, LOCATION_TWO_SECRET);

  const card = await get(fixture, '/api/items/1/movements?view=kartu-stok', locationTwoCookies);
  assert.equal(card.status, 200);
  assert.equal(card.json.rows.length, 1, 'kartu stok data scope must match the location permission check');
  assert.equal(card.json.rows[0].toLocationName, 'cabang');
  assert.equal(card.json.totalMasuk, 7);
  assert.equal(card.json.saldoAkhir, 7);
});

test('single-location users on unbound devices cannot expand movements stock transfers or bootstrap beyond their scope', async (t) => {
  const fixture = await startFixture(t);
  const refs = seedScopedOperationalData(fixture.db);
  insertSingleLocationAdmin(fixture.db);
  insertBackofficeDevice(fixture.db, {
    id: 'dev_unbound_read_scope',
    secret: UNBOUND_SECRET,
    locationId: null,
    enrolledBy: fixture.bootstrapJson.user.id,
  });
  const insertOpenDrawer = fixture.db.prepare(`
    INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (?, 'usr_single_location_admin', 100000, 'dev_unbound_read_scope', ?)
  `);
  insertOpenDrawer.run(1, 'read-scope-open-drawer-local');
  insertOpenDrawer.run(2, 'read-scope-open-drawer-foreign');
  const cookies = await loginWithDevice(fixture, UNBOUND_SECRET, SCOPED_ADMIN_USERNAME, SCOPED_ADMIN_PASSWORD);

  const stock = await get(fixture, '/api/stock/summary', cookies);
  assert.equal(stock.status, 200);
  const stockRow = itemOneStockRow(stock.json);
  assert.deepEqual(stockRow.quantities, { '1': 5 }, 'unscoped stock must be narrowed to the accessible location set');
  assert.equal(stockRow.total, 5);

  const correctStock = await get(fixture, '/api/stock/summary?locationId=1', cookies);
  assert.equal(correctStock.status, 200);
  assert.deepEqual(itemOneStockRow(correctStock.json).quantities, { '1': 5 });
  assert.equal((await get(fixture, '/api/stock/summary?locationId=2', cookies)).status, 403);

  const movements = await get(fixture, '/api/items/1/movements', cookies);
  assert.equal(movements.status, 200);
  assert.equal(movements.json.length, 1);
  assert.equal(movements.json[0].toLocationName, 'utama');
  assert.equal((await get(fixture, '/api/items/1/movements?locationId=2', cookies)).status, 403);
  const malformedMovements = await get(fixture, '/api/items/1/movements?locationId=2-or-1', cookies);
  assert.equal(malformedMovements.status, 200);
  assert.equal(malformedMovements.json.length, 1, 'selector tricks must fall back to the authorized scope rather than all locations');
  assert.equal(malformedMovements.json[0].toLocationName, 'utama');

  const transfers = await get(fixture, '/api/transfers', cookies);
  assert.equal(transfers.status, 200);
  const transferRefs = transfers.json.map((row: { refId: string }) => row.refId);
  assert.ok(transferRefs.includes(refs.localTransferRef), 'transfers touching the authorized location remain visible');
  assert.equal(transferRefs.includes(refs.foreignTransferRef), false, 'wholly foreign transfers must not be visible');
  const correctTransfers = await get(fixture, '/api/transfers?locationId=1', cookies);
  assert.equal(correctTransfers.status, 200);
  assert.deepEqual(correctTransfers.json.map((row: { refId: string }) => row.refId), transferRefs);
  assert.equal((await get(fixture, '/api/transfers?locationId=2', cookies)).status, 403);

  const bootstrap = await get(fixture, '/api/bootstrap', cookies);
  assert.equal(bootstrap.status, 200);
  assert.deepEqual(itemOneStockRow(bootstrap.json.stock).quantities, { '1': 5 }, 'bootstrap stock must use the same checked scope');
  const bootstrapTransferRefs = bootstrap.json.transfers.map((row: { refId: string }) => row.refId);
  assert.ok(bootstrapTransferRefs.includes(refs.localTransferRef));
  assert.equal(bootstrapTransferRefs.includes(refs.foreignTransferRef), false);
  assert.deepEqual(
    bootstrap.json.openDrawerSessions.map((row: { locationId: number }) => row.locationId),
    [1],
    'bootstrap drawer sessions must be filtered to the same checked location scope even when one unbound device has foreign sessions',
  );
});

test('null-location backoffice users with all-location scope retain checked cross-location reads', async (t) => {
  const fixture = await startFixture(t);
  const refs = seedScopedOperationalData(fixture.db);
  insertBackofficeDevice(fixture.db, {
    id: 'dev_unbound_owner_read_scope',
    secret: UNBOUND_SECRET,
    locationId: null,
    enrolledBy: fixture.bootstrapJson.user.id,
  });
  const cookies = await loginWithDevice(fixture, UNBOUND_SECRET);

  const stock = await get(fixture, '/api/stock/summary', cookies);
  assert.equal(stock.status, 200);
  const stockRow = itemOneStockRow(stock.json);
  assert.deepEqual(stockRow.quantities, { '1': 5, '2': 7, '3': 11 });
  assert.equal(stockRow.total, 23);

  const scopedStock = await get(fixture, '/api/stock/summary?locationId=2', cookies);
  assert.equal(scopedStock.status, 200);
  assert.deepEqual(itemOneStockRow(scopedStock.json).quantities, { '2': 7 });
  assert.equal(itemOneStockRow(scopedStock.json).total, 7);

  const movements = await get(fixture, '/api/items/1/movements', cookies);
  assert.equal(movements.status, 200);
  assert.equal(movements.json.length, 3, 'all-scope unbound backoffice can read the checked aggregate movement scope');
  const scopedMovements = await get(fixture, '/api/items/1/movements?locationId=2', cookies);
  assert.equal(scopedMovements.status, 200);
  assert.equal(scopedMovements.json.length, 1);
  assert.equal(scopedMovements.json[0].toLocationName, 'cabang');

  const transfers = await get(fixture, '/api/transfers', cookies);
  assert.equal(transfers.status, 200);
  const transferRefs = transfers.json.map((row: { refId: string }) => row.refId);
  assert.ok(transferRefs.includes(refs.localTransferRef));
  assert.ok(transferRefs.includes(refs.foreignTransferRef));

  const bootstrap = await get(fixture, '/api/bootstrap', cookies);
  assert.equal(bootstrap.status, 200);
  assert.deepEqual(itemOneStockRow(bootstrap.json.stock).quantities, { '1': 5, '2': 7, '3': 11 });
  const bootstrapTransferRefs = bootstrap.json.transfers.map((row: { refId: string }) => row.refId);
  assert.ok(bootstrapTransferRefs.includes(refs.localTransferRef));
  assert.ok(bootstrapTransferRefs.includes(refs.foreignTransferRef));

  const ambiguousCard = await get(fixture, '/api/items/1/movements?view=kartu-stok', cookies);
  assert.equal(ambiguousCard.status, 403, 'kartu stok requires one explicit location when the actor scope spans locations');
  const scopedCard = await get(fixture, '/api/items/1/movements?locationId=2&view=kartu-stok', cookies);
  assert.equal(scopedCard.status, 200);
  assert.equal(scopedCard.json.totalMasuk, 7);
});

function insertScopedAdmin(db: DatabaseSync, input: { id: string; username: string; locationIds: number[] }): void {
  const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'admin'").get() as { id: string };
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, 0, 'selected', 1)
  `).run(input.id, input.username, `Scoped admin ${input.username}`, scopedAdminVerifier());
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(input.id, role.id, input.id);
  for (const locationId of input.locationIds) {
    db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)')
      .run(input.id, locationId);
  }
}

test('me permission projection on unbound devices reflects what enforcement actually allows at explicit locations', async (t) => {
  // Server enforcement evaluates location-required capabilities at the
  // explicit per-request location, so an unbound backoffice actor can
  // legitimately operate at every accessible location. The /api/auth/me
  // projection must mirror that reality: evaluating every key at the null
  // device location strips all operational permissions and leaves the client
  // showing no modules even though the server would allow the operations.
  const fixture = await startFixture(t);
  insertBackofficeDevice(fixture.db, {
    id: 'dev_unbound_projection',
    secret: UNBOUND_SECRET,
    locationId: null,
    enrolledBy: fixture.bootstrapJson.user.id,
  });
  const cookies = await loginWithDevice(fixture, UNBOUND_SECRET);

  const me = await get(fixture, '/api/auth/me', cookies);
  assert.equal(me.status, 200);
  assert.equal(me.json.device.locationId, null, 'fixture must be the unbound-device case');
  for (const key of ['sale.create', 'drawer.open', 'drawer.read', 'inventory.stock.read', 'inventory.movement.read', 'inventory.transfer.read', 'inventory.transfer.create']) {
    assert.ok(me.json.permissions.includes(key), `location-required ${key} must project for an all-scope actor on an unbound device`);
  }
  for (const key of ['auth.user.manage', 'audit.read', 'bootstrap.read']) {
    assert.ok(me.json.permissions.includes(key), `location-independent ${key} must project as before`);
  }
});

test('me permission projection unions over exactly the accessible location set for scoped users', async (t) => {
  const fixture = await startFixture(t);
  insertScopedAdmin(fixture.db, { id: 'usr_scoped_projection', username: SCOPED_ADMIN_USERNAME, locationIds: [2] });
  insertBackofficeDevice(fixture.db, {
    id: 'dev_unbound_projection_scoped',
    secret: UNBOUND_SECRET,
    locationId: null,
    enrolledBy: fixture.bootstrapJson.user.id,
  });
  const cookies = await loginWithDevice(fixture, UNBOUND_SECRET, SCOPED_ADMIN_USERNAME, SCOPED_ADMIN_PASSWORD);

  const me = await get(fixture, '/api/auth/me', cookies);
  assert.equal(me.status, 200);
  assert.ok(me.json.permissions.includes('sale.create'), 'an actor operable at location 2 must project sale.create — the server allows the sale there');
  assert.ok(me.json.permissions.includes('inventory.stock.read'));
  assert.equal(me.json.permissions.includes('inventory.cost.read'), false, 'the admin template legitimately lacks cost visibility — projection must not invent it');
});

test('me permission projection stays honestly empty for location-required keys when no location is accessible', async (t) => {
  // Cosmetic honesty cuts both ways: an actor whose scope contains no
  // accessible location cannot perform any location-required operation
  // anywhere, so projecting those keys would promise capabilities the server
  // would deny at every explicit location.
  const fixture = await startFixture(t);
  insertScopedAdmin(fixture.db, { id: 'usr_nowhere_projection', username: SCOPED_ADMIN_USERNAME, locationIds: [] });
  insertBackofficeDevice(fixture.db, {
    id: 'dev_unbound_projection_nowhere',
    secret: UNBOUND_SECRET,
    locationId: null,
    enrolledBy: fixture.bootstrapJson.user.id,
  });
  const cookies = await loginWithDevice(fixture, UNBOUND_SECRET, SCOPED_ADMIN_USERNAME, SCOPED_ADMIN_PASSWORD);

  const me = await get(fixture, '/api/auth/me', cookies);
  assert.equal(me.status, 200);
  for (const key of ['sale.create', 'drawer.open', 'inventory.stock.read', 'inventory.transfer.create']) {
    assert.equal(me.json.permissions.includes(key), false, `${key} must not project when no location is operable`);
  }
  assert.ok(me.json.permissions.includes('auth.user.manage'), 'location-independent capabilities still project');
  assert.ok(me.json.permissions.includes('bootstrap.read'));
});
