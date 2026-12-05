import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createDeviceEnrollment } from '../src/identity/device-service.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { postPurchase, type Actor } from '../src/posting.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const admin: Actor = { id: 'owner', role: 'admin', permissions: [] };
const OWNER_PASSWORD = 'owner test password';

async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 5, unitCost: 8000, actor: admin, deviceId: 'test', idempotencyKey: 'buy' });
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { db, server, port };
}

function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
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
  return {
    cookie: loginCookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': login.json.csrfToken,
  };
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
    locationId: 1, cashSessionId: opened.json.sessionId, cashierId: 'kasir-pagi', idempotencyKey: 'sale-api-1',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 15000 }, { channelCode: 'qris', amount: 10000, bankId: bank.json.id }],
  }, auth);
  assert.equal(sale.status, 201); assert.equal(sale.json.total, 24000); assert.equal(sale.json.totalPaid, 25000); assert.equal(sale.json.change, 1000);
  const underpaid = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: opened.json.sessionId, cashierId: 'kasir-pagi', idempotencyKey: 'sale-api-2',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 1000 }],
  }, auth);
  assert.equal(underpaid.status, 400); assert.match(underpaid.json.error, /payment total/i);
  const missingCount = await call(port, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, cashierId: 'kasir-pagi', idempotencyKey: 'close-api-missing-count' }, auth);
  assert.equal(missingCount.status, 400);
  const closed = await call(port, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, countedCash: 113500, cashierId: 'kasir-pagi', idempotencyKey: 'close-api-1' }, auth);
  assert.equal(closed.status, 201); assert.equal(closed.json.expectedCash, 114000); assert.equal(closed.json.difference, -500);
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
