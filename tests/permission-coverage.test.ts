import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { ROUTE_PERMISSIONS, validatePermissionRegistry } from '../src/identity/permission-registry.ts';
import { createRouteDefinitions } from '../src/server/http.ts';

test('permission registry covers every operational route exactly once', () => {
  validatePermissionRegistry();
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const routes = createRouteDefinitions(db);
  const operational = routes.filter((route) => !route.path.startsWith('/api/auth/'));

  assert.ok(operational.length > 0);
  assert.ok(operational.every((route) => route.auth === 'required' && typeof route.permission === 'string'));

  const actual = operational.map((route) => `${route.method} ${route.path} ${route.permission}`).sort();
  const expected = ROUTE_PERMISSIONS.map((route) => `${route.method} ${route.path} ${route.permission}`).sort();
  assert.deepEqual(actual, expected);
  assert.equal(new Set(actual).size, actual.length, 'operational route permission mapping must be unique');
  db.close();
});

test('legacy client shell constants are absent from runtime authority', () => {
  const source = readFileSync('src/server/http.ts', 'utf8');
  assert.equal(source.includes("deviceId = 'client-shell'"), false);
  assert.equal(source.includes('kasir-ui'), false);
  assert.equal(source.includes('owner-ui'), false);
  assert.equal(source.includes('negative stock override requires admin'), false);
  assert.equal(source.includes('inventory_adjust'), false);
});

test('client shell does not submit actor authority fields', () => {
  const source = readFileSync('src/client/screens/KasirScreen.tsx', 'utf8');
  assert.equal(source.includes('cashierId:'), false, 'client must rely on the server-derived session user rather than submitting cashierId');
  assert.equal(source.includes('role:'), false, 'client must not submit role claims');
});
