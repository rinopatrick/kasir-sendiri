import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from './audit.ts';
import { seedIdentityRoles } from './authorization.ts';
import { hashPassword } from './credentials.ts';
import { issueSessionForProvisionedUser } from './session-service.ts';
import type { AuditNetworkContext, IssuedSession } from './types.ts';

export interface BootstrapOwnerInput {
  username: string;
  displayName: string;
  password: string;
  deviceName: string;
  locationId: number;
}

export interface BootstrapOwnerResult {
  userId: string;
  deviceId: string;
  deviceSecret: string;
  session: IssuedSession;
}

export interface BootstrapOwnerOptions {
  isRemote?: boolean;
  networkContext?: AuditNetworkContext;
  /**
   * Explicit local-deployment escape hatch for documented remote setup. HTTP
   * wiring sets this only from owner-controlled process configuration; request
   * input can never enable it.
   */
  allowRemoteBootstrap?: boolean;
}

export class BootstrapClosedError extends Error {
  constructor() {
    super('bootstrap closed');
    this.name = 'BootstrapClosedError';
  }
}

export class BootstrapLoopbackError extends Error {
  constructor() {
    super('bootstrap requires loopback local access');
    this.name = 'BootstrapLoopbackError';
  }
}

const INPUT_KEYS = ['username', 'displayName', 'password', 'deviceName', 'locationId'] as const;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function nonEmptyString(value: unknown, name: string, maximum: number): string {
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  const normalized = value.trim();
  if (normalized.length === 0) throw new TypeError(`${name} must be non-empty`);
  if (normalized.length > maximum) throw new TypeError(`${name} exceeds maximum length`);
  return normalized;
}

function validateInput(db: DatabaseSync, input: BootstrapOwnerInput): BootstrapOwnerInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new TypeError('bootstrap owner input must be an object');
  }
  const keys = Object.keys(input).sort();
  const expected = [...INPUT_KEYS].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    throw new TypeError('bootstrap owner input contains missing or unknown fields');
  }
  if (!Number.isInteger(input.locationId) || input.locationId <= 0) {
    throw new TypeError('locationId must be a positive integer');
  }
  const location = db.prepare('SELECT id FROM locations WHERE id = ?').get(input.locationId);
  if (!location) throw new TypeError('locationId does not reference an existing location');
  if (typeof input.password !== 'string') throw new TypeError('password must be a string');
  return {
    username: nonEmptyString(input.username, 'username', 100),
    displayName: nonEmptyString(input.displayName, 'displayName', 200),
    password: input.password,
    deviceName: nonEmptyString(input.deviceName, 'deviceName', 200),
    locationId: input.locationId,
  };
}

function userCount(db: DatabaseSync): number {
  return Number((db.prepare('SELECT COUNT(*) AS count FROM auth_users').get() as { count: number }).count);
}

function withImmediateTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * One-shot first-owner provisioning. The password verifier is computed before
 * the write transaction, while the user-count guard is rechecked inside BEGIN
 * IMMEDIATE so concurrent first-boot attempts cannot both create owners.
 */
export function bootstrapOwner(db: DatabaseSync, input: BootstrapOwnerInput, options: BootstrapOwnerOptions = {}): BootstrapOwnerResult {
  const nonLoopback = options.isRemote === true || options.networkContext?.isLoopback === false;
  if (nonLoopback && options.allowRemoteBootstrap !== true) throw new BootstrapLoopbackError();
  const normalized = validateInput(db, input);
  if (userCount(db) !== 0) throw new BootstrapClosedError();
  // Validate through the credential policy before entering the write transaction; no plaintext is stored.
  const passwordVerifier = hashPassword(normalized.password);
  const isRemote = options.isRemote === true;

  return withImmediateTransaction(db, () => {
    if (userCount(db) !== 0) throw new BootstrapClosedError();
    seedIdentityRoles(db);
    const ownerRole = db.prepare(`SELECT id FROM auth_roles WHERE key = 'owner' AND active = 1`).get() as { id: string } | undefined;
    if (!ownerRole) throw new Error('owner role seed unavailable');

    const nowIso = new Date().toISOString();
    const userId = `usr_${randomUUID()}`;
    const deviceId = `dev_${randomUUID()}`;
    const deviceSecret = randomBytes(32).toString('base64url');
    db.prepare(`
      INSERT INTO auth_users(
        id, username, display_name, status, password_verifier, pin_enabled,
        must_change_password, location_scope_mode, auth_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1, ?, ?)
    `).run(userId, normalized.username, normalized.displayName, passwordVerifier, nowIso, nowIso);
    db.prepare(`
      INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by, enrolled_at)
      VALUES (?, ?, 'backoffice', ?, 'active', ?, ?, ?)
    `).run(deviceId, normalized.deviceName, normalized.locationId, sha256Hex(deviceSecret), userId, nowIso);
    db.prepare(`
      INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at)
      VALUES (?, ?, ?, ?)
    `).run(userId, ownerRole.id, userId, nowIso);

    const session = issueSessionForProvisionedUser(db, {
      userId,
      deviceId,
      authVersion: 1,
      isRemote,
      credentialKind: 'password',
    });
    writeAuditEvent(db, {
      actor: {
        userId,
        username: normalized.username,
        displayName: normalized.displayName,
        sessionId: session.sessionId,
        deviceId,
        deviceType: 'backoffice',
        locationId: normalized.locationId,
        roles: ['owner'],
        isRemote,
        authVersion: 1,
        credentialKind: 'password',
      },
      action: 'auth.bootstrap.owner_created',
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      after: {
        username: normalized.username,
        displayName: normalized.displayName,
        deviceId,
        deviceName: normalized.deviceName,
        deviceType: 'backoffice',
        locationId: normalized.locationId,
        roles: ['owner'],
        sessionId: session.sessionId,
      },
      networkContext: options.networkContext,
    });
    return { userId, deviceId, deviceSecret, session };
  });
}
