import test from 'node:test';
import assert from 'node:assert/strict';
import { get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

test('JSON API responses carry baseline browser defense-in-depth headers', async (t) => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const server = createServer(db);
  const port = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
  const response = await new Promise<{ status: number; headers: Record<string, unknown> }>((resolve, reject) => {
    const req = get({ host: '127.0.0.1', port, path: '/api/auth/status' }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
    });
    req.on('error', reject);
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['referrer-policy'], 'no-referrer');
  assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(response.headers['permissions-policy'], 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()');
  assert.equal(response.headers['content-security-policy'], "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
});
