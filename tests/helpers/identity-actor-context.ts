import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import type { ActorContext, DeviceType } from '../../src/identity/types.ts';

export function openIdentityTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM'), (2, 'cabang', 'CBG')");
  seedIdentityRoles(db);
  return db;
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  if (!row) throw new Error(`role ${key} missing`);
  return row.id;
}

export function seedIdentityActor(
  db: DatabaseSync,
  options: {
    userId: string;
    username?: string;
    roleKey?: 'owner' | 'admin' | 'cashier' | null;
    deviceType?: DeviceType;
    locationId?: number | null;
    credentialKind?: 'password' | 'pin';
    sessionId?: string;
    deviceId?: string;
    locationScopeMode?: 'all' | 'selected';
    locationScopes?: number[];
    isRemote?: boolean;
  },
): ActorContext {
  const deviceId = options.deviceId ?? `${options.userId}-device`;
  const sessionId = options.sessionId ?? `${options.userId}-session`;
  const locationId = options.locationId === undefined ? null : options.locationId;
  const credentialKind = options.credentialKind ?? 'password';
  const username = options.username ?? options.userId;
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', 'test-verifier', ?, 1)
  `).run(options.userId, username, `User ${username}`, options.locationScopeMode ?? 'all');
  for (const scopeLocationId of options.locationScopes ?? []) {
    db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(options.userId, scopeLocationId);
  }
  if (options.roleKey) {
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
      .run(options.userId, roleId(db, options.roleKey), options.userId);
  }
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, 'active', ?, ?)
  `).run(deviceId, `Device ${deviceId}`, options.deviceType ?? 'backoffice', locationId, `secret-${deviceId}`, options.userId);
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
  `).run(sessionId, options.userId, deviceId, `token-${sessionId}`, `csrf-${sessionId}`, options.isRemote ? 1 : 0, credentialKind);
  return {
    userId: options.userId,
    username,
    displayName: `User ${username}`,
    sessionId,
    deviceId,
    deviceType: options.deviceType ?? 'backoffice',
    locationId,
    roles: [],
    isRemote: options.isRemote ?? false,
    authVersion: 1,
    credentialKind,
  };
}
