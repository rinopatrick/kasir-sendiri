import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { AUTH_ROUTE_PERMISSIONS, EXTENDED_ADMIN_ROUTE_PERMISSIONS, PUBLIC_ROUTES, ROUTE_PERMISSIONS, validatePermissionRegistry } from '../src/identity/permission-registry.ts';
import { createRouteDefinitions } from '../src/server/http.ts';

function sourceFiles(path: string): string[] {
  const entries = readdirSync(path, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const child = join(path, entry.name);
    if (entry.isDirectory()) return sourceFiles(child);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [child.replaceAll('\\', '/')] : [];
  });
}

function scanScopeFiles(): string[] {
  return [
    ...sourceFiles('src/server'),
    ...sourceFiles('src/accounting'),
    ...sourceFiles('src/client'),
    ...sourceFiles('src/accounting'),
    'src/posting.ts',
    'src/payments.ts',
    'src/transfers.ts',
    'src/read-models.ts',
  ];
}

test('permission and public registries explicitly classify every route exactly once', () => {
  validatePermissionRegistry();
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const routes = createRouteDefinitions(db);
  assert.ok(routes.length > 0);
  const actual = routes.map((route) => `${route.method} ${route.path} ${route.auth} ${route.permission ?? 'public'}`).sort();
  // Extended administration routes join the implemented expectation exactly as
  // their HTTP handlers land. The audit read/export surfaces are added to this
  // list only when their handlers land.
  const implementedExtendedRouteKeys = new Set([
    'POST /api/approvals',
    'GET /api/approvals',
    'GET /api/approvals/:id',
    'POST /api/approvals/:id/decision',
    'POST /api/approvals/:id/cancel',
    'GET /api/audit',
    'GET /api/audit/export',
  ]);
  const implementedExtendedRoutes = EXTENDED_ADMIN_ROUTE_PERMISSIONS.filter((route) =>
    implementedExtendedRouteKeys.has(`${route.method} ${route.path}`));
  const expectedRequired = [...ROUTE_PERMISSIONS, ...AUTH_ROUTE_PERMISSIONS, ...implementedExtendedRoutes]
    .map((route) => `${route.method} ${route.path} required ${route.permission}`);
  const expectedPublic = PUBLIC_ROUTES.map((route) => `${route.method} ${route.path} public public`);
  const expected = [...expectedRequired, ...expectedPublic].sort();
  assert.deepEqual(actual, expected, 'every implemented route must be individually classified by the explicit public/required registries');
  assert.equal(new Set(actual).size, actual.length, 'route permission/public classification must be unique');
  assert.ok(routes.every((route) => route.auth === 'public' ? route.permission === undefined : typeof route.permission === 'string'));
  db.close();
});

test('legacy authority markers are absent across server client and posting trust-boundary sources', () => {
  const files = scanScopeFiles();
  for (const required of [
    'src/server/http.ts',
    'src/client/screens/KasirScreen.tsx',
    'src/posting.ts',
    'src/payments.ts',
    'src/transfers.ts',
    'src/read-models.ts',
  ]) {
    assert.ok(files.includes(required), `scan scope must include ${required}`);
  }
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const marker of ["deviceId = 'client-shell'", 'kasir-ui', 'owner-ui', 'negative stock override requires admin', 'inventory_adjust']) {
      assert.equal(source.includes(marker), false, `${file} must not contain legacy authority marker ${marker}`);
    }
  }
});

test('client shell does not submit actor authority fields anywhere in the client source', () => {
  const propertyUse = /\b(?:cashierId|role)\s*:/;
  // Read-model interfaces may describe server-returned cashierId data; those
  // type annotations end as a standalone property declaration and are not
  // client-supplied authority. Object-literal payload properties cannot use
  // that exact declaration shape, so they remain forbidden everywhere.
  const primitiveTypeAnnotation = /\b(?:cashierId|role)\??\s*:\s*(?:string|number|boolean)(?:\s*\|\s*(?:string|number|boolean|null|undefined))*\s*;/g;
  for (const file of sourceFiles('src/client')) {
    const source = readFileSync(file, 'utf8');
    const scrubbedTypes = source.replace(primitiveTypeAnnotation, '');
    const violations = scrubbedTypes.split(/\r?\n/).filter((line) => propertyUse.test(line));
    assert.deepEqual(violations, [], `${file} must rely on server-derived session user and must not submit role claims`);
  }
});
