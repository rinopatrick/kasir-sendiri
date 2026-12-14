import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { warmOperationalReadPaths } from '../src/server/http.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';

function count(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}

test('startup warmup touches kartu stok read path without mutating operational data', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  db.prepare(`
    INSERT INTO movements(type, item_id, qty, to_loc, ref_id, device_id, idempotency_key, actor_id, unit_cost)
    VALUES ('purchase', 1, 2, 1, 'warmup-fixture', 'warmup-device', 'warmup-movement', 'warmup-actor', 100)
  `).run();
  const before = {
    movements: count(db, 'movements'),
    auditEvents: count(db, 'audit_events'),
    authSessions: count(db, 'auth_sessions'),
  };

  warmOperationalReadPaths(db);

  assert.equal(count(db, 'movements'), before.movements);
  assert.equal(count(db, 'audit_events'), before.auditEvents);
  assert.equal(count(db, 'auth_sessions'), before.authSessions);
});


test('startup warmup accepts a valid operator actor without mutating operational data', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  seedIdentityRoles(db);
  const actor = seedIdentityActor(db, { userId: 'warmup-owner', roleKey: 'owner', deviceType: 'counter', locationId: 1 });
  const before = {
    movements: count(db, 'movements'),
    auditEvents: count(db, 'audit_events'),
    authSessions: count(db, 'auth_sessions'),
  };

  warmOperationalReadPaths(db, actor);

  assert.equal(count(db, 'movements'), before.movements);
  assert.equal(count(db, 'audit_events'), before.auditEvents);
  assert.equal(count(db, 'auth_sessions'), before.authSessions);
});

test('startup warmup is safe on an empty first-run database', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.doesNotThrow(() => warmOperationalReadPaths(db));
});
