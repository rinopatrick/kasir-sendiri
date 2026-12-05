import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { IDENTITY_ROUTE_PERMISSIONS, PUBLIC_ROUTES, ROUTE_PERMISSIONS, validatePermissionRegistry } from '../src/identity/permission-registry.ts';
import { createRouteDefinitions } from '../src/server/http.ts';

test('permission and public registries explicitly classify every route exactly once', () => {
  validatePermissionRegistry();
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const routes = createRouteDefinitions(db);
  assert.ok(routes.length > 0);
  const operationalRoutes = routes.filter((route) => !route.path.startsWith('/api/auth/'));
  const authRoutes = routes.filter((route) => route.path.startsWith('/api/auth/'));
  const actualOperational = operationalRoutes.map((route) => `${route.method} ${route.path} ${route.auth} ${route.permission ?? 'public'}`).sort();
  const expectedOperational = ROUTE_PERMISSIONS.map((route) => `${route.method} ${route.path} required ${route.permission}`).sort();
  assert.deepEqual(actualOperational, expectedOperational);

  const actualAuth = authRoutes.map((route) => `${route.method} ${route.path} ${route.auth} ${route.permission ?? 'public'}`).sort();
  const expectedRequiredAuth = IDENTITY_ROUTE_PERMISSIONS
    .filter((route) => route.path.startsWith('/api/auth/'))
    .map((route) => `${route.method} ${route.path} required ${route.permission}`);
  const expectedPublicAuth = PUBLIC_ROUTES.map((route) => `${route.method} ${route.path} public public`);
  const expectedAuth = [...expectedRequiredAuth, ...expectedPublicAuth].sort();
  assert.deepEqual(actualAuth, expectedAuth, 'auth routes must be individually classified by the explicit public/required registries');

  const allActual = [...actualOperational, ...actualAuth];
  assert.equal(new Set(allActual).size, allActual.length, 'route permission/public classification must be unique');
  assert.ok(routes.every((route) => route.auth === 'public' ? route.permission === undefined : typeof route.permission === 'string'));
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
