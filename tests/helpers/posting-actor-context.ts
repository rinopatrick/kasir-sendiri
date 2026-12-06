import type { DatabaseSync } from 'node:sqlite';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import type { Actor } from '../../src/posting.ts';

/**
 * Test-only bridge from legacy capability-only posting actors to real identity
 * actor contexts. It is intentionally explicit at every call site: production
 * accounting-integrated postings must carry a live user/device/session, never
 * a fabricated system actor. The helper is idempotent because several legacy
 * test actors share one user id while exercising different permission arrays.
 */
export function postingActorContext(db: DatabaseSync, actor: Actor, locationId: number | null = 1): ActorContext {
  seedIdentityRoles(db);
  const userId = actor.id;
  let deviceId = actor.deviceId ?? `${userId}-device`;
  let sessionId = actor.sessionId ?? `${userId}-session`;
  const existingDevice = db.prepare('SELECT enrolled_by FROM auth_devices WHERE id = ?').get(deviceId) as { enrolled_by: string } | undefined;
  if (existingDevice !== undefined && existingDevice.enrolled_by !== userId) deviceId = `${deviceId}-${userId}`;
  const existingSession = db.prepare('SELECT user_id FROM auth_sessions WHERE id = ?').get(sessionId) as { user_id: string } | undefined;
  if (existingSession !== undefined && existingSession.user_id !== userId) sessionId = `${sessionId}-${userId}`;
  db.prepare(`
    INSERT OR IGNORE INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', 'test-verifier', 'all', 1)
  `).run(userId, `test-${userId}`, `User ${userId}`);
  const ownerRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner'").get() as { id: string };
  db.prepare('INSERT OR IGNORE INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, ownerRole.id, userId);
  db.prepare(`
    INSERT OR IGNORE INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, 'backoffice', ?, 'active', ?, ?)
  `).run(deviceId, `Device ${deviceId}`, locationId, `secret-${deviceId}`, userId);
  db.prepare(`
    INSERT OR IGNORE INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at)
    VALUES (?, ?, ?, ?, ?, 1, 0, 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
  `).run(sessionId, userId, deviceId, `token-${sessionId}`, `csrf-${sessionId}`);
  return {
    userId,
    username: userId,
    displayName: `User ${userId}`,
    sessionId,
    deviceId,
    deviceType: 'backoffice',
    locationId,
    roles: [],
    isRemote: false,
    authVersion: 1,
    credentialKind: 'password',
  };
}
