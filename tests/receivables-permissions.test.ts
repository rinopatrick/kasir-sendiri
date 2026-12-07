import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCATION_REQUIRED_PERMISSION_KEYS, PERMISSION_DEFINITIONS, PIN_SESSION_ALLOWED_KEYS, ROUTE_PERMISSIONS, validatePermissionRegistry } from '../src/identity/permission-registry.ts';

test('credit sale permission keys are active location-scoped capabilities', () => {
  assert.doesNotThrow(() => validatePermissionRegistry());
  const byKey = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));
  for (const key of ['sale.credit_create', 'sale.credit_due_date.override']) {
    assert.equal(byKey.get(key)?.status, 'active', `${key} must be active`);
    assert.ok(LOCATION_REQUIRED_PERMISSION_KEYS.includes(key), `${key} must remain location scoped`);
    assert.equal(PIN_SESSION_ALLOWED_KEYS.includes(key), false, `${key} must not leak into PIN sessions`);
  }
});

test('sale route keeps cash-sale baseline permission without weakening credit approval boundary', () => {
  const route = ROUTE_PERMISSIONS.find((candidate) => candidate.method === 'POST' && candidate.path === '/api/sales');
  assert.ok(route);
  assert.equal(route.permission, 'sale.create');
  assert.equal('alternativePermissions' in route, false, 'credit permission must be additive server-side, never an alternative to sale.create');
});
