import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { postPurchase, type Actor } from '../src/posting.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const admin: Actor = { id: 'owner', role: 'admin', permissions: [] };
async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 5, unitCost: 8000, actor: admin, deviceId: 'test', idempotencyKey: 'buy' });
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { server, port };
}
function call(port: number, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject); req.end(payload);
  });
}
async function close(server: import('node:http').Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

test('sale endpoint posts sale and validation errors are human-readable JSON', async () => {
  const { server, port } = await fixture();
  const response = await call(port, 'POST', '/api/sales', { itemId: 1, locationId: 1, qty: 2, unitPrice: 12000, idempotencyKey: 'sale-api-1' });
  assert.equal(response.status, 201);
  const bad = await call(port, 'POST', '/api/sales', { itemId: 1, locationId: 1, qty: 99, unitPrice: 12000, idempotencyKey: 'sale-api-2' });
  assert.equal(bad.status, 400); assert.match(bad.json.error, /insufficient stock/i);
  await close(server);
});

test('transfer endpoint sequence follows draft send receive stock lifecycle', async () => {
  const { server, port } = await fixture();
  const created = await call(port, 'POST', '/api/transfers', { itemId: 1, fromLoc: 1, toLoc: 2, qty: 1 });
  assert.equal(created.status, 201); assert.equal(created.json.status, 'draft');
  assert.equal((await call(port, 'POST', `/api/transfers/${created.json.id}/send`, { idempotencyKey: 'send-api-1' })).status, 200);
  let stock = (await call(port, 'GET', '/api/stock/summary')).json;
  const row = stock.find((entry: { sku: string }) => entry.sku === 'SP-59');
  assert.equal(row.quantities['0'], 1); assert.equal(row.quantities['2'] ?? 0, 0);
  assert.equal((await call(port, 'POST', `/api/transfers/${created.json.id}/receive`, { idempotencyKey: 'receive-api-1' })).status, 200);
  stock = (await call(port, 'GET', '/api/stock/summary')).json;
  const rowAfter = stock.find((entry: { sku: string }) => entry.sku === 'SP-59');
  assert.equal(rowAfter.quantities['0'], 0); assert.equal(rowAfter.quantities['2'], 1);
  await close(server);
});

test('bootstrap and movement drilldown endpoints return operational data', async () => {
  const { server, port } = await fixture();
  const boot = (await call(port, 'GET', '/api/bootstrap')).json;
  assert.equal(boot.locations.some((row: { name: string }) => row.name === 'in-transit'), true);
  assert.equal(boot.items.some((row: { sku: string }) => row.sku === 'SP-59'), true);
  const rows = (await call(port, 'GET', '/api/items/1/movements?locationId=1')).json;
  assert.equal(rows[0].type, 'purchase');
  const card = (await call(port, 'GET', '/api/items/1/movements?locationId=1&view=kartu-stok')).json;
  assert.equal(card.saldoAwal + card.totalMasuk - card.totalKeluar, card.saldoAkhir);
  assert.equal(typeof card.rows[0].masuk, 'number');
  assert.equal(typeof card.rows[0].saldo, 'number');
  assert.equal((await call(port, 'GET', '/api/nope')).status, 404);
  await close(server);
});
