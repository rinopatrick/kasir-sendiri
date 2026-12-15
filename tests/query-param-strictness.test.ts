import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE, SESSION_COOKIE } from '../src/server/router.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function sha(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function fixture() {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'SKU-Q', 'Query Item', 100, 'pcs')");
  const owner = seedIdentityActor(db, { userId: 'query-param-owner', roleKey: 'owner', locationId: 1 });
  const token = `tok-${owner.sessionId}`;
  const secret = `sec-${owner.deviceId}`;
  db.prepare('UPDATE auth_sessions SET token_hash = ? WHERE id = ?').run(sha(token), owner.sessionId);
  db.prepare('UPDATE auth_devices SET secret_hash = ? WHERE id = ?').run(sha(secret), owner.deviceId);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    db,
    server,
    port: (server.address() as AddressInfo).port,
    cookie: `${SESSION_COOKIE}=${token}; ${DEVICE_COOKIE}=${secret}`,
  };
}

function call(port: number, path: string, cookie: string): Promise<{ status: number; json: any; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json: any = null;
        try { json = JSON.parse(text); } catch { /* non-json responses are not expected here */ }
        resolve({ status: res.statusCode ?? 0, json, text });
      });
    });
    req.on('error', reject);
    req.setHeader('cookie', cookie);
    req.end();
  });
}

async function close(db: DatabaseSync, server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
}

test('attachment and customer list endpoints reject repeated query parameters instead of collapsing them', async (t) => {
  const { db, server, port, cookie } = await fixture();
  t.after(async () => { await close(db, server); });

  for (const path of [
    '/api/attachments?objectType=sale_document&objectId=sale-a&objectId=sale-b',
    '/api/customers?q=alpha&q=beta',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 400, `${path}: ${response.text}`);
    assert.equal(response.json.code, 'validation', `${path}: ${response.text}`);
  }

  for (const path of [
    '/api/attachments?objectType=sale_document&objectId=sale-a',
    '/api/customers?q=alpha',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 200, `${path}: ${response.text}`);
  }
});

test('receivable opname fraud and refund list endpoints share duplicate query rejection', async (t) => {
  const { db, server, port, cookie } = await fixture();
  t.after(async () => { await close(db, server); });

  for (const path of [
    '/api/piutang/open-items?originLocationId=1&originLocationId=2',
    '/api/opname/sessions?locationId=1&locationId=2',
    '/api/fraud/findings?limit=1&limit=2',
    '/api/sales-returns?locationId=1&locationId=2',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 400, `${path}: ${response.text}`);
    assert.equal(response.json.code, 'validation', `${path}: ${response.text}`);
  }

  for (const path of [
    '/api/piutang/open-items?originLocationId=1',
    '/api/opname/sessions?locationId=1',
    '/api/fraud/findings?limit=1',
    '/api/sales-returns?locationId=1',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 200, `${path}: ${response.text}`);
  }
});

test('monolith operational and accounting list endpoints reject repeated query parameters', async (t) => {
  const { db, server, port, cookie } = await fixture();
  t.after(async () => { await close(db, server); });

  for (const path of [
    '/api/auth/effective-access?userId=query-param-owner&userId=other-user',
    '/api/accounting/journal?limit=1&limit=2',
    '/api/stock/summary?locationId=1&locationId=2',
    '/api/items/1/movements?locationId=1&locationId=2',
    '/api/transfers?locationId=1&locationId=2',
    '/api/bootstrap?locationId=1&locationId=2',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 400, `${path}: ${response.text}`);
    assert.equal(response.json.code, 'validation', `${path}: ${response.text}`);
  }

  for (const path of [
    '/api/auth/effective-access?userId=query-param-owner',
    '/api/accounting/journal?limit=1',
    '/api/stock/summary?locationId=1',
    '/api/items/1/movements?locationId=1',
    '/api/transfers?locationId=1',
    '/api/bootstrap?locationId=1',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 200, `${path}: ${response.text}`);
  }
});

test('duplicate location selectors reject before first-value authorization ordering can leak through', async (t) => {
  const { db, server, port, cookie } = await fixture();
  t.after(async () => { await close(db, server); });

  for (const path of [
    '/api/piutang/open-items?originLocationId=2&originLocationId=1',
    '/api/opname/sessions?locationId=2&locationId=1',
    '/api/stock/summary?locationId=2&locationId=1',
    '/api/sales-returns?locationId=2&locationId=1',
    '/api/attachment-reports/payment-evidence?locationId=2&locationId=1',
  ]) {
    const response = await call(port, path, cookie);
    assert.equal(response.status, 400, `${path}: ${response.text}`);
    assert.equal(response.json.code, 'validation', `${path}: ${response.text}`);
  }

  const report = await call(port, '/api/attachment-reports/payment-evidence?locationId=1', cookie);
  assert.equal(report.status, 200, report.text);
});

test('GET routes reject repeated keys even when the endpoint has no query contract', async (t) => {
  const { db, server, port, cookie } = await fixture();
  t.after(async () => { await close(db, server); });

  const duplicate = await call(port, '/api/banks?ignored=1&ignored=2', cookie);
  assert.equal(duplicate.status, 400, duplicate.text);
  assert.equal(duplicate.json.code, 'validation', duplicate.text);

  const single = await call(port, '/api/banks?ignored=1', cookie);
  assert.equal(single.status, 200, single.text);
});
