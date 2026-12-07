import test from 'node:test';
import assert from 'node:assert/strict';
import { getEffectiveAccess, requireCapability } from '../src/identity/authorization.ts';
import {
  LOCATION_REQUIRED_PERMISSION_KEYS,
  PERMISSION_DEFINITIONS,
  PIN_SESSION_ALLOWED_KEYS,
  validatePermissionRegistry,
} from '../src/identity/permission-registry.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

const OPERATIONAL_KEYS = [
  'inventory.opname.read',
  'inventory.opname.create',
  'inventory.opname.count',
  'inventory.opname.review',
  'inventory.opname.cancel',
  'inventory.opname.post',
  'inventory.adjustment.read',
] as const;

const WRITE_KEYS = [
  'inventory.opname.create',
  'inventory.opname.count',
  'inventory.opname.review',
  'inventory.opname.cancel',
  'inventory.opname.post',
] as const;

const DECIDE_KEYS = [
  'approval.decide.inventory.opname.post',
  'approval.decide.inventory.adjustment.create',
  'approval.decide.inventory.adjustment.reverse',
] as const;

test('opname and adjustment permission keys are active conservative and location scoped', () => {
  validatePermissionRegistry();
  const definitions = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));
  for (const key of OPERATIONAL_KEYS) {
    assert.equal(definitions.get(key)?.status, 'active', `${key} must be active`);
    assert.equal(LOCATION_REQUIRED_PERMISSION_KEYS.includes(key), true, `${key} must require location`);
    assert.equal(PIN_SESSION_ALLOWED_KEYS.includes(key), false, `${key} must not be PIN allowed`);
  }
  for (const key of WRITE_KEYS) assert.equal(definitions.get(key)?.remoteRestricted, true, `${key} must be remote restricted`);
  assert.equal(definitions.get('inventory.opname.read')?.remoteRestricted, false);
  assert.equal(definitions.get('inventory.adjustment.read')?.remoteRestricted, false);
  for (const key of DECIDE_KEYS) {
    assert.equal(definitions.get(key)?.status, 'active', `${key} must be active`);
    assert.equal(definitions.get(key)?.remoteRestricted, true, `${key} must be remote restricted`);
    assert.equal(PIN_SESSION_ALLOWED_KEYS.includes(key), false, `${key} must not be PIN allowed`);
  }
});

test('role seeds keep cashier closed and admin without posting/reversal/cost/decision powers', () => {
  const db = openIdentityTestDb();
  const cashier = seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 });
  const admin = seedIdentityActor(db, { userId: 'admin-1', roleKey: 'admin', locationId: 1 });
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });

  for (const key of OPERATIONAL_KEYS) {
    assert.equal(getEffectiveAccess(db, cashier.userId, key).allowed, false, `cashier unexpectedly has ${key}`);
    assert.equal(getEffectiveAccess(db, owner.userId, key).allowed, true, `owner lacks ${key}`);
  }
  for (const key of ['inventory.opname.read', 'inventory.opname.create', 'inventory.opname.count', 'inventory.opname.review', 'inventory.opname.cancel', 'inventory.adjustment.read']) {
    assert.equal(getEffectiveAccess(db, admin.userId, key).allowed, true, `admin lacks conservative operational ${key}`);
  }
  for (const key of ['inventory.opname.post', 'inventory.reversal.create', 'inventory.cost.read', ...DECIDE_KEYS]) {
    assert.equal(getEffectiveAccess(db, admin.userId, key).allowed, false, `admin unexpectedly has ${key}`);
  }
  db.close();
});

test('PIN and cross-location sessions cannot use opname capabilities', () => {
  const db = openIdentityTestDb();
  const pinOwner = seedIdentityActor(db, { userId: 'owner-pin', roleKey: 'owner', locationId: 1, credentialKind: 'pin' });
  assert.equal(requireCapability(db, pinOwner, 'inventory.opname.count', { locationId: 1 }).allowed, false);

  const scoped = seedIdentityActor(db, {
    userId: 'scoped-user',
    roleKey: 'owner',
    locationId: 1,
    locationScopeMode: 'selected',
    locationScopes: [1],
  });
  assert.equal(requireCapability(db, scoped, 'inventory.opname.count', { locationId: 1 }).allowed, true);
  assert.equal(requireCapability(db, scoped, 'inventory.opname.count', { locationId: 2 }).allowed, false);
  db.close();
});
