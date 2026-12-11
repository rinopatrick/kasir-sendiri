import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from './audit.ts';
import { getEffectiveAccess } from './authorization.ts';
import { hashPassword, hashPin, readPasswordMinLengthPolicy, readPinLengthPolicy } from './credentials.ts';
import { PERMISSION_KEYS } from './permission-registry.ts';
import { bumpUserAuthVersion, revokeUserSessions } from './session-service.ts';
import type {
  ActorContext,
  AuditNetworkContext,
  DeviceStatus,
  DeviceType,
  EffectiveAccess,
  PermissionEffect,
  UserStatus,
} from './types.ts';

const IDENTIFIER_MAX_LENGTH = 128;
const FREE_TEXT_MAX_LENGTH = 500;
const MAX_ROLES_PER_USER = 50;
const MAX_LOCATION_SCOPES = 100;
const MAX_POLICY_ACTION_LENGTH = 128;
const MAX_POLICY_LIMIT_DIGITS = 30;
const USERNAME_CONTROL_PATTERN = /[\u0000-\u001f\u007f]/u;
const ACTION_TYPE_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const ROLE_KEY_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const PERMISSION_KEY_SET = new Set(PERMISSION_KEYS);

export class AdminServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdminServiceError';
    this.status = status;
    this.code = code;
  }
}

class ControlInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ControlInvariantError';
  }
}

interface AdminOptions {
  networkContext?: AuditNetworkContext;
}

export interface AdminUserView {
  id: string;
  username: string;
  displayName: string;
  status: UserStatus;
  mustChangePassword: boolean;
  pinEnabled: boolean;
  locationScopeMode: 'all' | 'selected';
  locationIds: number[];
  authVersion: number;
  roles: string[];
  roleIds: string[];
  permissions: Record<string, PermissionEffect>;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
  disabledReason: string | null;
}

export interface AdminRoleView {
  id: string;
  key: string;
  name: string;
  description: string;
  system: boolean;
  active: boolean;
  permissions: Record<string, PermissionEffect>;
}

export interface AdminDeviceView {
  id: string;
  name: string;
  type: DeviceType;
  locationId: number | null;
  status: DeviceStatus;
  enrolledBy: string | null;
  enrolledAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface AdminPolicyView {
  id: string;
  actionType: string;
  subjectType: 'global' | 'role' | 'user';
  subjectId: string | null;
  locationId: number | null;
  metric: string;
  operator: string;
  limitValue: string | null;
  requiresApproval: boolean;
  deny: boolean;
  priority: number;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  status: UserStatus;
  pin_enabled: number;
  must_change_password: number;
  location_scope_mode: 'all' | 'selected';
  auth_version: number;
  created_at: string;
  updated_at: string;
  disabled_at: string | null;
  disabled_reason: string | null;
}

interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string;
  system: number;
  active: number;
}

function validation(message = 'invalid request'): never {
  throw new AdminServiceError(400, 'validation', message);
}

function notFound(message = 'resource not found'): never {
  throw new AdminServiceError(404, 'not_found', message);
}

function conflict(message = 'resource conflict'): never {
  throw new AdminServiceError(409, 'conflict', message);
}

function forbidden(message = 'access denied'): never {
  throw new AdminServiceError(403, 'forbidden', message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireObject(value: unknown, name = 'request body'): Record<string, unknown> {
  if (!isRecord(value)) validation(`${name} must be an object`);
  return value;
}

function assertOnlyKeys(input: Record<string, unknown>, allowed: readonly string[]): void {
  const allowedSet = new Set(allowed);
  if (Object.keys(input).some((key) => !allowedSet.has(key))) validation('request contains unknown fields');
}

function hasControlCharacters(value: string): boolean {
  return USERNAME_CONTROL_PATTERN.test(value);
}

function identifier(value: unknown, name: string, maximum = IDENTIFIER_MAX_LENGTH): string {
  if (typeof value !== 'string') validation(`${name} must be a string`);
  const normalized = value.trim().normalize('NFKC');
  if (normalized.length === 0) validation(`${name} must be non-empty`);
  if (normalized.length > maximum) validation(`${name} exceeds maximum length`);
  if (hasControlCharacters(normalized)) validation(`${name} contains invalid control characters`);
  return normalized;
}

function freeText(value: unknown, name: string, required: boolean, maximum = FREE_TEXT_MAX_LENGTH): string | undefined {
  if (value === undefined) {
    if (required) validation(`${name} is required`);
    return undefined;
  }
  if (typeof value !== 'string') validation(`${name} must be a string`);
  const normalized = value.trim();
  if (required && normalized.length === 0) validation(`${name} must be non-empty`);
  if (normalized.length > maximum) validation(`${name} exceeds maximum length`);
  if (hasControlCharacters(normalized)) validation(`${name} contains invalid control characters`);
  return normalized.length === 0 ? undefined : normalized;
}

function booleanValue(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') validation(`${name} must be boolean`);
  return value;
}

function integerValue(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) validation(`${name} must be an integer`);
  return value;
}

function positiveLocationId(value: unknown, name = 'locationId'): number | null {
  if (value === null) return null;
  const locationId = integerValue(value, name);
  if (locationId <= 0) validation(`${name} must be positive`);
  return locationId;
}

function assertLocationsExist(db: DatabaseSync, locationIds: readonly number[]): void {
  const exists = db.prepare('SELECT 1 AS found FROM locations WHERE id = ?');
  for (const locationId of locationIds) {
    if (!exists.get(locationId)) validation('locationId does not reference an existing location');
  }
}

function parsePermissionMap(value: unknown, name = 'permissions'): Record<string, PermissionEffect | null> {
  const input = requireObject(value, name);
  const entries = Object.entries(input);
  if (entries.length > PERMISSION_KEYS.length) validation(`${name} contains too many entries`);
  const parsed: Record<string, PermissionEffect | null> = {};
  for (const [key, effect] of entries) {
    if (key.length > IDENTIFIER_MAX_LENGTH || !PERMISSION_KEY_SET.has(key)) validation('permission key is not registered');
    if (effect !== null && effect !== 'allow' && effect !== 'deny') validation('permission effect must be allow, deny, or null');
    parsed[key] = effect;
  }
  return parsed;
}

function nowIso(): string {
  return new Date().toISOString();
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

function auditActorContext(actor: ActorContext): Record<string, unknown> {
  return {
    userId: actor.userId,
    sessionId: actor.sessionId,
    deviceId: actor.deviceId,
    deviceType: actor.deviceType,
    locationId: actor.locationId,
    isRemote: actor.isRemote,
  };
}

function writeAdminAudit(
  db: DatabaseSync,
  actor: ActorContext,
  input: {
    action: string;
    objectType: string;
    objectId?: string;
    outcome: 'success' | 'denied';
    reason?: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): void {
  writeAuditEvent(db, {
    actor,
    action: input.action,
    objectType: input.objectType,
    objectId: input.objectId,
    outcome: input.outcome,
    reason: input.reason,
    before: input.before,
    after: input.after,
    networkContext: options.networkContext,
  });
}

function writeDenial(
  db: DatabaseSync,
  actor: ActorContext,
  input: {
    action: string;
    objectType: string;
    objectId?: string;
    reason: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): void {
  writeAdminAudit(db, actor, { ...input, outcome: 'denied' }, options);
}

function denyWithAudit(
  db: DatabaseSync,
  actor: ActorContext,
  input: {
    action: string;
    objectType: string;
    objectId?: string;
    reason: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): never {
  writeDenial(db, actor, input, options);
  forbidden();
}

function conflictWithAudit(
  db: DatabaseSync,
  actor: ActorContext,
  input: {
    action: string;
    objectType: string;
    objectId?: string;
    reason: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): never {
  writeDenial(db, actor, input, options);
  conflict();
}

interface GuardAuditTemplate {
  actor: ActorContext;
  action: string;
  objectType: string;
  objectId?: string;
  reason?: string;
  before?: unknown;
  after?: unknown;
  options: AdminOptions;
}

function withGuardedTransaction<T>(db: DatabaseSync, audit: GuardAuditTemplate, work: () => T): T {
  try {
    return withImmediateTransaction(db, work);
  } catch (error) {
    if (error instanceof ControlInvariantError) {
      writeAdminAudit(db, audit.actor, {
        action: audit.action,
        objectType: audit.objectType,
        objectId: audit.objectId,
        outcome: 'denied',
        reason: error.message,
        before: audit.before,
        after: audit.after,
      }, audit.options);
      throw new AdminServiceError(409, 'conflict', 'resource conflict');
    }
    throw error;
  }
}

function userRow(db: DatabaseSync, userId: string): UserRow | undefined {
  return db.prepare(`
    SELECT id, username, display_name, status, pin_enabled, must_change_password,
      location_scope_mode, auth_version, created_at, updated_at, disabled_at, disabled_reason
    FROM auth_users
    WHERE id = ?
  `).get(userId) as UserRow | undefined;
}

function userPermissionMap(db: DatabaseSync, userId: string): Record<string, PermissionEffect> {
  const rows = db.prepare(`
    SELECT permission_key, effect
    FROM auth_user_permission_overrides
    WHERE user_id = ?
    ORDER BY permission_key ASC
  `).all(userId) as Array<{ permission_key: string; effect: PermissionEffect }>;
  return Object.fromEntries(rows.map((row) => [row.permission_key, row.effect]));
}

function userRoleRows(db: DatabaseSync, userId: string): Array<{ id: string; key: string }> {
  return db.prepare(`
    SELECT r.id, r.key
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ?
    ORDER BY r.key ASC
  `).all(userId) as Array<{ id: string; key: string }>;
}

function userLocationIds(db: DatabaseSync, userId: string): number[] {
  const rows = db.prepare(`
    SELECT location_id
    FROM auth_user_location_scopes
    WHERE user_id = ?
    ORDER BY location_id ASC
  `).all(userId) as Array<{ location_id: number }>;
  return rows.map((row) => Number(row.location_id));
}

function userViewFromRow(db: DatabaseSync, row: UserRow): AdminUserView {
  const roles = userRoleRows(db, row.id);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    status: row.status,
    mustChangePassword: Number(row.must_change_password) === 1,
    pinEnabled: Number(row.pin_enabled) === 1,
    locationScopeMode: row.location_scope_mode,
    locationIds: userLocationIds(db, row.id),
    authVersion: Number(row.auth_version),
    roles: roles.map((role) => role.key),
    roleIds: roles.map((role) => role.id),
    permissions: userPermissionMap(db, row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    disabledAt: row.disabled_at,
    disabledReason: row.disabled_reason,
  };
}

function readUserView(db: DatabaseSync, userId: string): AdminUserView | undefined {
  const row = userRow(db, userId);
  return row === undefined ? undefined : userViewFromRow(db, row);
}

export function listUsers(db: DatabaseSync): AdminUserView[] {
  const rows = db.prepare(`
    SELECT id, username, display_name, status, pin_enabled, must_change_password,
      location_scope_mode, auth_version, created_at, updated_at, disabled_at, disabled_reason
    FROM auth_users
    ORDER BY username ASC, id ASC
  `).all() as unknown as UserRow[];
  return rows.map((row) => userViewFromRow(db, row));
}

function roleRow(db: DatabaseSync, roleId: string): RoleRow | undefined {
  return db.prepare(`
    SELECT id, key, name, description, system, active
    FROM auth_roles
    WHERE id = ?
  `).get(roleId) as RoleRow | undefined;
}

function rolePermissionMap(db: DatabaseSync, roleId: string): Record<string, PermissionEffect> {
  const rows = db.prepare(`
    SELECT permission_key, effect
    FROM auth_role_permissions
    WHERE role_id = ?
    ORDER BY permission_key ASC
  `).all(roleId) as Array<{ permission_key: string; effect: PermissionEffect }>;
  return Object.fromEntries(rows.map((row) => [row.permission_key, row.effect]));
}

function roleViewFromRow(db: DatabaseSync, row: RoleRow): AdminRoleView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    system: Number(row.system) === 1,
    active: Number(row.active) === 1,
    permissions: rolePermissionMap(db, row.id),
  };
}

function readRoleView(db: DatabaseSync, roleId: string): AdminRoleView | undefined {
  const row = roleRow(db, roleId);
  return row === undefined ? undefined : roleViewFromRow(db, row);
}

export function listRoles(db: DatabaseSync): AdminRoleView[] {
  const rows = db.prepare(`
    SELECT id, key, name, description, system, active
    FROM auth_roles
    ORDER BY key ASC, id ASC
  `).all() as unknown as RoleRow[];
  return rows.map((row) => roleViewFromRow(db, row));
}

function resolveRoleReference(db: DatabaseSync, reference: string): RoleRow {
  const row = db.prepare(`
    SELECT id, key, name, description, system, active
    FROM auth_roles
    WHERE id = ? OR key = ?
    ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END
    LIMIT 1
  `).get(reference, reference, reference) as RoleRow | undefined;
  if (!row) validation('role reference does not exist');
  return row;
}

function parseRoleReferences(db: DatabaseSync, value: unknown): RoleRow[] {
  if (!Array.isArray(value)) validation('roles must be an array');
  if (value.length > MAX_ROLES_PER_USER) validation('roles exceeds maximum length');
  const seen = new Set<string>();
  const roles: RoleRow[] = [];
  for (const entry of value) {
    const reference = identifier(entry, 'role reference');
    const role = resolveRoleReference(db, reference);
    if (!seen.has(role.id)) {
      seen.add(role.id);
      roles.push(role);
    }
  }
  roles.sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  return roles;
}

function actorPermissionAllows(db: DatabaseSync, actor: ActorContext, key: string): boolean {
  return getEffectiveAccess(db, actor.userId, key).allowed;
}

function isFullPowerUser(db: DatabaseSync, userId: string): boolean {
  return PERMISSION_KEYS.every((key) => getEffectiveAccess(db, userId, key).allowed);
}

function actorIsFullPower(db: DatabaseSync, actor: ActorContext): boolean {
  return isFullPowerUser(db, actor.userId);
}

function assertActorPossessesPermissionKeys(
  db: DatabaseSync,
  actor: ActorContext,
  keys: Iterable<string>,
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
  reasonForKey: (key: string) => string,
): void {
  for (const key of keys) {
    if (!actorPermissionAllows(db, actor, key)) {
      denyWithAudit(db, actor, {
        ...audit,
        reason: reasonForKey(key),
      }, options);
    }
  }
}

function assertActorCanAssignPermissionKeys(
  db: DatabaseSync,
  actor: ActorContext,
  keys: Iterable<string>,
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): void {
  assertActorPossessesPermissionKeys(db, actor, keys, audit, options, (key) => `actor cannot assign permission ${key}`);
}

/**
 * Removing a `deny` entry is never a neutral cleanup: the deny was carving out
 * role-granted (or other override-granted) allows, so deleting it silently
 * re-grants those keys to the target. The same possession standard as a direct
 * grant therefore applies to every key whose deny entry disappears, whether or
 * not a role currently allows it — possession is the fail-safe ceiling because
 * templates can change after the override is removed.
 */
function assertActorCanRemoveDenyEntries(
  db: DatabaseSync,
  actor: ActorContext,
  keys: Iterable<string>,
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): void {
  assertActorPossessesPermissionKeys(
    db,
    actor,
    keys,
    audit,
    options,
    (key) => `actor cannot remove deny entry for permission ${key} without effective-allowing the implicit grant`,
  );
}

function removedDenyKeys(
  before: Record<string, PermissionEffect>,
  after: Record<string, PermissionEffect>,
  changedKeys: readonly string[],
): string[] {
  return changedKeys.filter((key) => before[key] === 'deny' && after[key] === undefined);
}

/**
 * A deny override written onto the actor's own user record is an
 * irreversibility trap, not a constraint: removing a deny requires
 * effective-allowing the key, which the in-place deny itself defeats, and the
 * target-management check then bars every non-full-power actor from the
 * record as well — so in a single-owner install the key (and owner-user
 * management with it) is lost permanently with no recovery path. No
 * legitimate operational flow needs self-deny: constraints on a user are
 * placed by a different administrator, and constraints the actor accepts for
 * themselves are equally placed by someone else. Rejecting the write kills
 * the trap at its origin while fully preserving the anti-laundering
 * invariant — denies placed by OTHERS remain enforceable and removable only
 * under the possession standard. The prohibition is input-oriented: any
 * `deny` effect present in a patch targeting the actor's own record rejects
 * the whole patch atomically, even as a no-op rewrite, so the rule never
 * depends on pre-existing state.
 */
function assertNoSelfDenyOverride(
  db: DatabaseSync,
  actor: ActorContext,
  targetUserId: string,
  permissionPatch: Record<string, PermissionEffect | null>,
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
  },
  options: AdminOptions,
): void {
  if (actor.userId !== targetUserId) return;
  const selfDenyKeys = Object.entries(permissionPatch)
    .filter(([, effect]) => effect === 'deny')
    .map(([key]) => key)
    .sort();
  if (selfDenyKeys.length === 0) return;
  conflictWithAudit(db, actor, {
    ...audit,
    reason: 'actor cannot place a deny override on their own user record',
    before: { targetIsActor: true },
    after: { attemptedSelfDenyKeys: selfDenyKeys },
  }, options);
}

function assertActorCanAffectRoles(
  db: DatabaseSync,
  actor: ActorContext,
  roles: readonly RoleRow[],
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
    before?: unknown;
    after?: unknown;
  },
  options: AdminOptions,
): void {
  for (const role of roles) {
    if (role.key === 'owner' && !actorIsFullPower(db, actor)) {
      denyWithAudit(db, actor, {
        ...audit,
        reason: 'actor cannot assign or remove owner role without full effective power',
      }, options);
    }
    const keys = Object.keys(rolePermissionMap(db, role.id));
    assertActorCanAssignPermissionKeys(db, actor, keys, audit, options);
  }
}

function userHasOwnerRole(db: DatabaseSync, userId: string): boolean {
  const row = db.prepare(`
    SELECT 1 AS found
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner'
    LIMIT 1
  `).get(userId) as { found: number } | undefined;
  return row !== undefined;
}

function assertActorCanManageTargetUser(
  db: DatabaseSync,
  actor: ActorContext,
  targetUserId: string,
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
  },
  options: AdminOptions,
): void {
  const targetIsProtected = userHasOwnerRole(db, targetUserId) || isFullPowerUser(db, targetUserId);
  if (targetIsProtected && !actorIsFullPower(db, actor)) {
    denyWithAudit(db, actor, {
      ...audit,
      reason: 'ordinary administrators cannot control owner or full-power users',
    }, options);
  }
}

function activeOwnerCount(db: DatabaseSync): number {
  const row = db.prepare(`
    SELECT COUNT(DISTINCT u.id) AS count
    FROM auth_users u
    JOIN auth_user_roles ur ON ur.user_id = u.id
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE u.status = 'active' AND r.key = 'owner' AND r.active = 1
  `).get() as { count: number };
  return Number(row.count);
}

function activeAuditReaderCount(db: DatabaseSync): number {
  const rows = db.prepare(`SELECT id FROM auth_users WHERE status = 'active'`).all() as Array<{ id: string }>;
  let count = 0;
  for (const row of rows) {
    if (getEffectiveAccess(db, row.id, 'audit.read').allowed) count += 1;
  }
  return count;
}

function assertControlInvariants(db: DatabaseSync): void {
  if (activeOwnerCount(db) < 1) throw new ControlInvariantError('cannot remove last active owner');
  if (activeAuditReaderCount(db) < 1) throw new ControlInvariantError('cannot remove final audit reader');
}

function actorLocationScope(db: DatabaseSync, actor: ActorContext): Set<number> | null {
  const row = db.prepare('SELECT location_scope_mode FROM auth_users WHERE id = ?')
    .get(actor.userId) as { location_scope_mode: 'all' | 'selected' } | undefined;
  if (!row) return new Set();
  if (row.location_scope_mode === 'all') return null;
  return new Set(userLocationIds(db, actor.userId));
}

function assertActorCanAssignLocations(
  db: DatabaseSync,
  actor: ActorContext,
  locationScopeMode: 'all' | 'selected',
  locationIds: readonly number[],
  audit: {
    action: string;
    objectType: string;
    objectId?: string;
  },
  options: AdminOptions,
): void {
  const actorLocations = actorLocationScope(db, actor);
  if (actorLocations === null) return;
  if (locationScopeMode === 'all') {
    denyWithAudit(db, actor, {
      ...audit,
      reason: 'actor cannot assign broader all-location scope than actor possesses',
    }, options);
  }
  for (const locationId of locationIds) {
    if (!actorLocations.has(locationId)) {
      denyWithAudit(db, actor, {
        ...audit,
        reason: `actor cannot assign location ${locationId} outside actor scope`,
      }, options);
    }
  }
}

function parseLocationScopeInput(db: DatabaseSync, input: Record<string, unknown>, currentMode?: 'all' | 'selected', currentIds: number[] = []): {
  mode: 'all' | 'selected';
  locationIds: number[];
  present: boolean;
} {
  const hasMode = input.locationScopeMode !== undefined;
  const hasIds = input.locationIds !== undefined;
  if (!hasMode && !hasIds) return { mode: currentMode ?? 'all', locationIds: currentIds, present: false };
  let mode: 'all' | 'selected';
  if (hasMode) {
    if (input.locationScopeMode !== 'all' && input.locationScopeMode !== 'selected') validation('locationScopeMode must be all or selected');
    mode = input.locationScopeMode;
  } else {
    mode = currentMode ?? 'all';
  }
  let locationIds = currentIds;
  if (hasIds) {
    if (!Array.isArray(input.locationIds)) validation('locationIds must be an array');
    if (input.locationIds.length > MAX_LOCATION_SCOPES) validation('locationIds exceeds maximum length');
    const seen = new Set<number>();
    locationIds = input.locationIds.map((value) => {
      const locationId = positiveLocationId(value, 'locationIds entry');
      if (locationId === null) validation('locationIds entry must be positive');
      if (seen.has(locationId)) validation('locationIds contains duplicates');
      seen.add(locationId);
      return locationId;
    }).sort((left, right) => left - right);
  }
  if (mode === 'all' && hasIds && locationIds.length > 0) validation('locationIds must be empty when locationScopeMode is all');
  if (mode === 'all') locationIds = [];
  assertLocationsExist(db, locationIds);
  return { mode, locationIds, present: true };
}

function changedPermissionEntries(
  before: Record<string, PermissionEffect>,
  after: Record<string, PermissionEffect>,
): {
  beforeDiff: Record<string, PermissionEffect | 'unset'>;
  afterDiff: Record<string, PermissionEffect | 'unset'>;
  changedKeys: string[];
  entriesToApply: Record<string, PermissionEffect | null>;
} {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const beforeDiff: Record<string, PermissionEffect | 'unset'> = {};
  const afterDiff: Record<string, PermissionEffect | 'unset'> = {};
  const changedKeys: string[] = [];
  const entriesToApply: Record<string, PermissionEffect | null> = {};
  for (const key of keys) {
    const beforeEffect = before[key];
    const afterEffect = after[key];
    if (beforeEffect === afterEffect) continue;
    beforeDiff[key] = beforeEffect ?? 'unset';
    afterDiff[key] = afterEffect ?? 'unset';
    changedKeys.push(key);
    entriesToApply[key] = afterEffect ?? null;
  }
  return { beforeDiff, afterDiff, changedKeys, entriesToApply };
}

function reasonForMutation(input: Record<string, unknown>, required: boolean): string | undefined {
  return freeText(input.reason, 'reason', required);
}

export interface CreateUserInput {
  username: unknown;
  displayName: unknown;
  password: unknown;
  roles?: unknown;
  permissions?: unknown;
  locationScopeMode?: unknown;
  locationIds?: unknown;
  reason?: unknown;
}

export function createUser(db: DatabaseSync, actor: ActorContext, rawInput: unknown, options: AdminOptions = {}): AdminUserView {
  const input = requireObject(rawInput);
  assertOnlyKeys(input, ['username', 'displayName', 'password', 'roles', 'permissions', 'locationScopeMode', 'locationIds', 'reason']);
  const username = identifier(input.username, 'username');
  const displayName = identifier(input.displayName, 'displayName');
  if (typeof input.password !== 'string') validation('password must be a string');
  if (input.password.length > FREE_TEXT_MAX_LENGTH) validation('password exceeds maximum length');
  const roles = input.roles === undefined ? [] : parseRoleReferences(db, input.roles);
  const permissionInput = input.permissions === undefined ? {} : parsePermissionMap(input.permissions);
  // The spec is silent on a default location scope for admin-created users, so
  // creation fails closed: the administrator must make the scope decision
  // explicitly. Defaulting to 'all' would silently grant every location —
  // the broadest possible scope — to a user whose intended restriction the
  // actor never had to think about.
  if (input.locationScopeMode === undefined) validation('locationScopeMode is required');
  const locationScope = parseLocationScopeInput(db, input, 'all', []);
  const reason = reasonForMutation(input, false);

  const audit = { action: 'auth.user.create', objectType: 'auth_user' };
  assertActorCanAffectRoles(db, actor, roles, audit, options);
  assertActorCanAssignPermissionKeys(
    db,
    actor,
    Object.keys(permissionInput).filter((permission) => permissionInput[permission] !== null),
    audit,
    options,
  );
  assertActorCanAssignLocations(db, actor, locationScope.mode, locationScope.locationIds, audit, options);

  const passwordVerifier = hashPassword(input.password, readPasswordMinLengthPolicy(db));
  const userId = `usr_${randomUUID()}`;
  const time = nowIso();
  return withImmediateTransaction(db, () => {
    const duplicate = db.prepare('SELECT 1 AS found FROM auth_users WHERE username = ? COLLATE NOCASE').get(username) as { found: number } | undefined;
    if (duplicate) conflict('resource already exists');
    db.prepare(`
      INSERT INTO auth_users(
        id, username, display_name, status, password_verifier, pin_enabled, must_change_password,
        location_scope_mode, auth_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, 0, 1, ?, 1, ?, ?)
    `).run(userId, username, displayName, passwordVerifier, locationScope.mode, time, time);
    for (const role of roles) {
      db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)')
        .run(userId, role.id, actor.userId, time);
    }
    for (const [permission, effect] of Object.entries(permissionInput)) {
      if (effect === null) continue;
      db.prepare(`
        INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(userId, permission, effect, reason ?? 'initial user creation', actor.userId, time);
    }
    for (const locationId of locationScope.locationIds) {
      db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(userId, locationId);
    }
    if (!getEffectiveAccess(db, userId, 'auth.secret.change_self').allowed) {
      validation('new user must retain self credential-change permission');
    }
    const view = readUserView(db, userId);
    if (!view) throw new Error('created user missing');
    writeAdminAudit(db, actor, {
      action: 'auth.user.create',
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      reason,
      after: { ...view, approverContext: auditActorContext(actor) },
    }, options);
    return view;
  });
}

export interface UpdateUserInput {
  username?: unknown;
  displayName?: unknown;
  roles?: unknown;
  permissions?: unknown;
  locationScopeMode?: unknown;
  locationIds?: unknown;
  reason?: unknown;
}

export function updateUser(db: DatabaseSync, actor: ActorContext, rawUserId: string, rawInput: unknown, options: AdminOptions = {}): AdminUserView {
  const userId = identifier(rawUserId, 'user id');
  const input = requireObject(rawInput);
  assertOnlyKeys(input, ['username', 'displayName', 'roles', 'permissions', 'locationScopeMode', 'locationIds', 'reason']);
  const mutableKeys = ['username', 'displayName', 'roles', 'permissions', 'locationScopeMode', 'locationIds']
    .filter((key) => input[key] !== undefined);
  if (mutableKeys.length === 0) validation('at least one user field is required');

  const beforeView = readUserView(db, userId);
  if (!beforeView) notFound('user not found');
  const auditAction = input.permissions === undefined ? 'auth.user.update' : 'auth.permission.change';
  const audit = { action: auditAction, objectType: 'auth_user', objectId: userId };
  assertActorCanManageTargetUser(db, actor, userId, audit, options);

  const username = input.username === undefined ? beforeView.username : identifier(input.username, 'username');
  const displayName = input.displayName === undefined ? beforeView.displayName : identifier(input.displayName, 'displayName');
  const roles = input.roles === undefined
    ? undefined
    : parseRoleReferences(db, input.roles);
  const permissionsPresent = input.permissions !== undefined;
  if ((permissionsPresent || roles !== undefined) && input.reason === undefined) validation('reason is required');
  const reason = reasonForMutation(input, false);
  const permissionPatch = permissionsPresent ? parsePermissionMap(input.permissions) : {};
  assertNoSelfDenyOverride(db, actor, userId, permissionPatch, audit, options);
  const locationScope = parseLocationScopeInput(db, input, beforeView.locationScopeMode, beforeView.locationIds);

  const beforePermissions = { ...beforeView.permissions };
  const afterPermissions = { ...beforePermissions };
  for (const [key, effect] of Object.entries(permissionPatch)) {
    if (effect === null) delete afterPermissions[key];
    else afterPermissions[key] = effect;
  }
  const permissionDiff = changedPermissionEntries(beforePermissions, afterPermissions);
  const keysBeingSet = permissionDiff.changedKeys.filter((key) => afterPermissions[key] !== undefined);
  assertActorCanAssignPermissionKeys(db, actor, keysBeingSet, audit, options);
  assertActorCanRemoveDenyEntries(db, actor, removedDenyKeys(beforePermissions, afterPermissions, permissionDiff.changedKeys), audit, options);

  const currentRoleIds = new Set(beforeView.roleIds);
  const nextRoleIds = roles === undefined ? new Set(beforeView.roleIds) : new Set(roles.map((role) => role.id));
  const affectedRoles: RoleRow[] = [];
  if (roles !== undefined) {
    for (const roleIdValue of new Set([...currentRoleIds, ...nextRoleIds])) {
      if (currentRoleIds.has(roleIdValue) === nextRoleIds.has(roleIdValue)) continue;
      const row = roleRow(db, roleIdValue);
      if (row) affectedRoles.push(row);
    }
    assertActorCanAffectRoles(db, actor, affectedRoles, audit, options);
  }
  if (locationScope.present) {
    assertActorCanAssignLocations(db, actor, locationScope.mode, locationScope.locationIds, audit, options);
  }

  const nextRoles = roles === undefined
    ? beforeView.roles
    : roles.map((role) => role.key);
  const nextRoleIdsArray = roles === undefined
    ? beforeView.roleIds
    : roles.map((role) => role.id);
  const rolesChanged = roles !== undefined
    && (beforeView.roleIds.length !== nextRoleIdsArray.length || beforeView.roleIds.some((idValue, index) => idValue !== nextRoleIdsArray[index]));
  const locationChanged = locationScope.present
    && (beforeView.locationScopeMode !== locationScope.mode
      || beforeView.locationIds.length !== locationScope.locationIds.length
      || beforeView.locationIds.some((idValue, index) => idValue !== locationScope.locationIds[index]));
  const profileChanged = username !== beforeView.username || displayName !== beforeView.displayName;
  const accessChanged = rolesChanged || permissionDiff.changedKeys.length > 0 || locationChanged;

  const attemptedAfter = {
    username,
    displayName,
    roles: nextRoles,
    permissions: permissionDiff.afterDiff,
    locationScopeMode: locationScope.mode,
    locationIds: locationScope.locationIds,
  };
  const guardAudit = {
    actor,
    action: auditAction,
    objectType: 'auth_user',
    objectId: userId,
    reason,
    before: {
      username: beforeView.username,
      displayName: beforeView.displayName,
      roles: beforeView.roles,
      permissions: permissionDiff.beforeDiff,
      locationScopeMode: beforeView.locationScopeMode,
      locationIds: beforeView.locationIds,
    },
    after: attemptedAfter,
    options,
  };

  return withGuardedTransaction(db, guardAudit, () => {
    const duplicate = username !== beforeView.username
      ? db.prepare('SELECT 1 AS found FROM auth_users WHERE username = ? COLLATE NOCASE AND id <> ?').get(username, userId) as { found: number } | undefined
      : undefined;
    if (duplicate) conflict('resource already exists');
    const time = nowIso();
    if (profileChanged) {
      db.prepare('UPDATE auth_users SET username = ?, display_name = ?, updated_at = ? WHERE id = ?')
        .run(username, displayName, time, userId);
    }
    if (rolesChanged && roles !== undefined) {
      const deleteRole = db.prepare('DELETE FROM auth_user_roles WHERE user_id = ? AND role_id = ?');
      const insertRole = db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)');
      for (const roleIdValue of currentRoleIds) {
        if (!nextRoleIds.has(roleIdValue)) deleteRole.run(userId, roleIdValue);
      }
      for (const role of roles) {
        if (!currentRoleIds.has(role.id)) insertRole.run(userId, role.id, actor.userId, time);
      }
    }
    for (const [permission, effect] of Object.entries(permissionDiff.entriesToApply)) {
      if (effect === null) {
        db.prepare('DELETE FROM auth_user_permission_overrides WHERE user_id = ? AND permission_key = ?').run(userId, permission);
      } else {
        db.prepare(`
          INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, permission_key) DO UPDATE SET
            effect = excluded.effect,
            reason = excluded.reason,
            created_by = excluded.created_by,
            created_at = excluded.created_at
        `).run(userId, permission, effect, reason ?? 'permission override change', actor.userId, time);
      }
    }
    if (locationChanged) {
      db.prepare('UPDATE auth_users SET location_scope_mode = ?, updated_at = ? WHERE id = ?')
        .run(locationScope.mode, time, userId);
      db.prepare('DELETE FROM auth_user_location_scopes WHERE user_id = ?').run(userId);
      for (const locationId of locationScope.locationIds) {
        db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)').run(userId, locationId);
      }
    } else if (profileChanged || rolesChanged || permissionDiff.changedKeys.length > 0) {
      db.prepare('UPDATE auth_users SET updated_at = ? WHERE id = ?').run(time, userId);
    }

    if (accessChanged) bumpUserAuthVersion(db, userId);
    assertControlInvariants(db);

    if (profileChanged || rolesChanged || locationChanged) {
      writeAdminAudit(db, actor, {
        action: 'auth.user.update',
        objectType: 'auth_user',
        objectId: userId,
        outcome: 'success',
        reason,
        before: {
          username: beforeView.username,
          displayName: beforeView.displayName,
          roles: beforeView.roles,
          locationScopeMode: beforeView.locationScopeMode,
          locationIds: beforeView.locationIds,
        },
        after: {
          username,
          displayName,
          roles: nextRoles,
          locationScopeMode: locationScope.mode,
          locationIds: locationScope.locationIds,
          approverContext: auditActorContext(actor),
        },
      }, options);
    }
    if (permissionDiff.changedKeys.length > 0) {
      writeAdminAudit(db, actor, {
        action: 'auth.permission.change',
        objectType: 'auth_user',
        objectId: userId,
        outcome: 'success',
        reason,
        before: { permissions: permissionDiff.beforeDiff },
        after: {
          permissions: permissionDiff.afterDiff,
          approverContext: auditActorContext(actor),
        },
      }, options);
    }
    const updated = readUserView(db, userId);
    if (!updated) throw new Error('updated user missing');
    return updated;
  });
}

export function setUserStatus(
  db: DatabaseSync,
  actor: ActorContext,
  rawUserId: string,
  disabled: boolean,
  rawInput: unknown,
  options: AdminOptions = {},
): AdminUserView {
  const userId = identifier(rawUserId, 'user id');
  const input = rawInput === undefined ? {} : requireObject(rawInput);
  assertOnlyKeys(input, ['reason']);
  const reason = reasonForMutation(input, disabled);
  const action = disabled ? 'auth.user.disable' : 'auth.user.enable';
  const audit = { action, objectType: 'auth_user', objectId: userId };
  const beforeView = readUserView(db, userId);
  if (!beforeView) notFound('user not found');
  assertActorCanManageTargetUser(db, actor, userId, audit, options);
  if (disabled && actor.userId === userId) {
    conflictWithAudit(db, actor, {
      ...audit,
      reason: 'actor cannot disable their own user',
      before: { status: beforeView.status },
      after: { status: 'disabled' },
    }, options);
  }
  const targetStatus: UserStatus = disabled ? 'disabled' : 'active';
  if (beforeView.status === targetStatus) return beforeView;

  const guardAudit = {
    actor,
    action,
    objectType: 'auth_user',
    objectId: userId,
    reason,
    before: { status: beforeView.status },
    after: { status: targetStatus, reason },
    options,
  };
  return withGuardedTransaction(db, guardAudit, () => {
    const time = nowIso();
    if (disabled) {
      db.prepare(`
        UPDATE auth_users
        SET status = 'disabled', disabled_at = ?, disabled_reason = ?, updated_at = ?
        WHERE id = ?
      `).run(time, reason ?? null, time, userId);
    } else {
      db.prepare(`
        UPDATE auth_users
        SET status = 'active', disabled_at = NULL, disabled_reason = NULL, updated_at = ?
        WHERE id = ?
      `).run(time, userId);
    }
    bumpUserAuthVersion(db, userId);
    revokeUserSessions(db, userId, disabled ? 'user-disabled' : 'user-enabled');
    assertControlInvariants(db);
    writeAdminAudit(db, actor, {
      action,
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      reason,
      before: {
        status: beforeView.status,
        disabledAt: beforeView.disabledAt,
        disabledReason: beforeView.disabledReason,
      },
      after: {
        status: targetStatus,
        disabledAt: disabled ? time : null,
        disabledReason: disabled ? reason ?? null : null,
        sessionsRevoked: true,
        approverContext: auditActorContext(actor),
      },
    }, options);
    const updated = readUserView(db, userId);
    if (!updated) throw new Error('updated user missing');
    return updated;
  });
}

export function unlockUser(db: DatabaseSync, actor: ActorContext, rawUserId: string, rawInput: unknown, options: AdminOptions = {}): AdminUserView {
  const userId = identifier(rawUserId, 'user id');
  const input = rawInput === undefined ? {} : requireObject(rawInput);
  assertOnlyKeys(input, ['reason']);
  const reason = reasonForMutation(input, false);
  const beforeView = readUserView(db, userId);
  if (!beforeView) notFound('user not found');
  const audit = { action: 'auth.user.unlock', objectType: 'auth_user', objectId: userId };
  assertActorCanManageTargetUser(db, actor, userId, audit, options);
  const usernameKey = beforeView.username.trim().normalize('NFKC').toLowerCase();
  return withImmediateTransaction(db, () => {
    const beforeCount = Number((db.prepare(`
      SELECT COUNT(*) AS count
      FROM auth_login_throttle
      WHERE username_key = ?
        AND device_id IN (SELECT id FROM auth_devices)
    `).get(usernameKey) as { count: number }).count);
    db.prepare(`
      DELETE FROM auth_login_throttle
      WHERE username_key = ?
        AND device_id IN (SELECT id FROM auth_devices)
    `).run(usernameKey);
    writeAdminAudit(db, actor, {
      action: 'auth.user.unlock',
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      reason,
      before: { throttleRows: beforeCount },
      after: { throttleRows: 0, sessionsRevoked: false, approverContext: auditActorContext(actor) },
    }, options);
    const updated = readUserView(db, userId);
    if (!updated) throw new Error('updated user missing');
    return updated;
  });
}

export interface ResetSecretResult {
  user: AdminUserView;
  temporaryPassword?: string;
}

export function resetUserSecret(db: DatabaseSync, actor: ActorContext, rawUserId: string, rawInput: unknown, options: AdminOptions = {}): ResetSecretResult {
  const userId = identifier(rawUserId, 'user id');
  const input = rawInput === undefined ? {} : requireObject(rawInput);
  assertOnlyKeys(input, ['reason', 'resetPassword', 'pin']);
  const reason = reasonForMutation(input, true);
  if (input.resetPassword !== undefined && typeof input.resetPassword !== 'boolean') validation('resetPassword must be boolean');
  const pinProvided = Object.prototype.hasOwnProperty.call(input, 'pin');
  const resetPassword = input.resetPassword === undefined ? !pinProvided : input.resetPassword;
  if (resetPassword !== true && !pinProvided) validation('password or pin reset is required');
  if (pinProvided && input.pin !== null && typeof input.pin !== 'string') validation('pin must be a string or null');

  const beforeView = readUserView(db, userId);
  if (!beforeView) notFound('user not found');
  const audit = { action: 'auth.secret.reset', objectType: 'auth_user', objectId: userId };
  assertActorCanManageTargetUser(db, actor, userId, audit, options);

  const temporaryPassword = resetPassword === true ? randomBytes(18).toString('base64url') : undefined;
  const passwordVerifier = temporaryPassword === undefined ? null : hashPassword(temporaryPassword);
  const pinVerifier = pinProvided && typeof input.pin === 'string' ? hashPin(input.pin, readPinLengthPolicy(db)) : null;

  return withImmediateTransaction(db, () => {
    const time = nowIso();
    if (passwordVerifier !== null) {
      db.prepare('UPDATE auth_users SET password_verifier = ?, must_change_password = 1, updated_at = ? WHERE id = ?')
        .run(passwordVerifier, time, userId);
    } else {
      db.prepare('UPDATE auth_users SET must_change_password = 1, updated_at = ? WHERE id = ?')
        .run(time, userId);
    }
    if (pinProvided) {
      if (input.pin === null) {
        db.prepare('UPDATE auth_users SET pin_verifier = NULL, pin_enabled = 0, updated_at = ? WHERE id = ?').run(time, userId);
      } else {
        db.prepare('UPDATE auth_users SET pin_verifier = ?, pin_enabled = 1, updated_at = ? WHERE id = ?')
          .run(pinVerifier, time, userId);
      }
    }
    bumpUserAuthVersion(db, userId);
    revokeUserSessions(db, userId, 'secret-reset');
    writeAdminAudit(db, actor, {
      action: 'auth.secret.reset',
      objectType: 'auth_user',
      objectId: userId,
      outcome: 'success',
      reason,
      before: {
        mustChangePassword: beforeView.mustChangePassword,
        pinEnabled: beforeView.pinEnabled,
      },
      after: {
        passwordReset: temporaryPassword !== undefined,
        pinChanged: pinProvided && input.pin !== null,
        pinCleared: pinProvided && input.pin === null,
        mustChangePassword: true,
        sessionsRevoked: true,
        approverContext: auditActorContext(actor),
      },
    }, options);
    const updated = readUserView(db, userId);
    if (!updated) throw new Error('updated user missing');
    return temporaryPassword === undefined ? { user: updated } : { user: updated, temporaryPassword };
  });
}

export interface CreateRoleInput {
  key: unknown;
  name: unknown;
  description?: unknown;
  permissions?: unknown;
  reason?: unknown;
}

export function createRole(db: DatabaseSync, actor: ActorContext, rawInput: unknown, options: AdminOptions = {}): AdminRoleView {
  const input = requireObject(rawInput);
  assertOnlyKeys(input, ['key', 'name', 'description', 'permissions', 'reason']);
  const key = identifier(input.key, 'role key');
  if (!ROLE_KEY_PATTERN.test(key)) validation('role key format is invalid');
  const name = identifier(input.name, 'role name');
  const description = freeText(input.description, 'description', false) ?? '';
  const reason = reasonForMutation(input, input.permissions !== undefined);
  const permissions = input.permissions === undefined ? {} : parsePermissionMap(input.permissions);
  const audit = { action: 'auth.role.create', objectType: 'auth_role' };
  if (Object.keys(permissions).length > 0 && !actorPermissionAllows(db, actor, 'auth.permission.manage')) {
    denyWithAudit(db, actor, {
      ...audit,
      reason: 'auth.permission.manage is required to create a role permission template',
    }, options);
  }
  assertActorCanAssignPermissionKeys(db, actor, Object.keys(permissions).filter((permission) => permissions[permission] !== null), audit, options);

  const roleId = `role_${randomUUID()}`;
  const time = nowIso();
  return withImmediateTransaction(db, () => {
    const duplicate = db.prepare('SELECT 1 AS found FROM auth_roles WHERE key = ?').get(key) as { found: number } | undefined;
    if (duplicate) conflict('resource already exists');
    db.prepare(`
      INSERT INTO auth_roles(id, key, name, description, system, active)
      VALUES (?, ?, ?, ?, 0, 1)
    `).run(roleId, key, name, description);
    for (const [permission, effect] of Object.entries(permissions)) {
      if (effect === null) continue;
      db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)')
        .run(roleId, permission, effect);
    }
    const view = readRoleView(db, roleId);
    if (!view) throw new Error('created role missing');
    writeAdminAudit(db, actor, {
      action: 'auth.role.create',
      objectType: 'auth_role',
      objectId: roleId,
      outcome: 'success',
      reason,
      after: { ...view, approverContext: auditActorContext(actor) },
    }, options);
    if (Object.keys(permissions).length > 0) {
      writeAdminAudit(db, actor, {
        action: 'auth.permission.change',
        objectType: 'auth_role',
        objectId: roleId,
        outcome: 'success',
        reason,
        before: { permissions: Object.fromEntries(Object.keys(permissions).map((permission) => [permission, 'unset'])) },
        after: { permissions, approverContext: auditActorContext(actor) },
      }, options);
    }
    return view;
  });
}

export function updateRole(db: DatabaseSync, actor: ActorContext, rawRoleId: string, rawInput: unknown, options: AdminOptions = {}): AdminRoleView {
  const roleId = identifier(rawRoleId, 'role id');
  const input = requireObject(rawInput);
  assertOnlyKeys(input, ['name', 'description', 'active', 'permissions', 'reason']);
  const mutableKeys = ['name', 'description', 'active', 'permissions'].filter((key) => input[key] !== undefined);
  if (mutableKeys.length === 0) validation('at least one role field is required');
  const beforeView = readRoleView(db, roleId);
  if (!beforeView) notFound('role not found');
  if (input.reason === undefined) validation('reason is required');
  const reason = reasonForMutation(input, true);
  const action = input.permissions === undefined ? 'auth.role.update' : 'auth.permission.change';
  const audit = { action, objectType: 'auth_role', objectId: roleId };

  const name = input.name === undefined ? beforeView.name : identifier(input.name, 'role name');
  const description = input.description === undefined ? beforeView.description : (freeText(input.description, 'description', false) ?? '');
  const active = input.active === undefined ? beforeView.active : booleanValue(input.active, 'active');
  if (beforeView.key === 'owner') {
    if (active === false) {
      conflictWithAudit(db, actor, {
        ...audit,
        reason: 'system owner role cannot be deactivated',
        before: { active: beforeView.active },
        after: { active },
      }, options);
    }
  }

  const permissionPatch = input.permissions === undefined ? {} : parsePermissionMap(input.permissions);
  // The system owner role's permission template is the power anchor that keeps
  // ownership recoverable: if it could be edited at all, an actor with
  // auth.permission.manage could strip it to near-nothing while the role stays
  // active and assigned, neutering every owner at once with no recovery path —
  // exactly the lockout the spec forbids ("owner tidak dapat dikunci keluar
  // oleh admin biasa"). Because the seed already grants every registered key,
  // no legitimate administration flow ever needs to edit it; future permission
  // keys reach the template through migration seeds, not this API. Name and
  // description remain editable because they carry no authority.
  if (beforeView.key === 'owner' && input.permissions !== undefined) {
    conflictWithAudit(db, actor, {
      ...audit,
      reason: 'system owner role permission template is immutable',
      before: { key: beforeView.key, immutableTemplate: true },
      after: { attemptedPermissionKeys: Object.keys(permissionPatch).sort() },
    }, options);
  }
  const beforePermissions = { ...beforeView.permissions };
  const afterPermissions = { ...beforePermissions };
  for (const [permission, effect] of Object.entries(permissionPatch)) {
    if (effect === null) delete afterPermissions[permission];
    else afterPermissions[permission] = effect;
  }
  const permissionDiff = changedPermissionEntries(beforePermissions, afterPermissions);
  const keysBeingSet = permissionDiff.changedKeys.filter((permission) => afterPermissions[permission] !== undefined);
  assertActorCanAssignPermissionKeys(db, actor, keysBeingSet, audit, options);
  assertActorCanRemoveDenyEntries(db, actor, removedDenyKeys(beforePermissions, afterPermissions, permissionDiff.changedKeys), audit, options);
  // Reactivating a dormant role instant-grants its whole template to every
  // assignee with no per-key assignment check, so it is a bulk grant of the
  // post-patch template. The actor must effective-allow every key in it —
  // allow entries because they grant power, deny entries because they are
  // authority-control decisions over keys the actor may not control.
  if (!beforeView.active && active) {
    assertActorPossessesPermissionKeys(
      db,
      actor,
      Object.keys(afterPermissions),
      audit,
      options,
      (key) => `actor cannot reactivate role carrying permission ${key} without effective-allowing it`,
    );
  }

  const affectedUserRows = db.prepare('SELECT user_id FROM auth_user_roles WHERE role_id = ?').all(roleId) as Array<{ user_id: string }>;
  const guardAudit = {
    actor,
    action,
    objectType: 'auth_role',
    objectId: roleId,
    reason,
    before: {
      name: beforeView.name,
      description: beforeView.description,
      active: beforeView.active,
      permissions: permissionDiff.beforeDiff,
    },
    after: {
      name,
      description,
      active,
      permissions: permissionDiff.afterDiff,
    },
    options,
  };
  return withGuardedTransaction(db, guardAudit, () => {
    const time = nowIso();
    db.prepare('UPDATE auth_roles SET name = ?, description = ?, active = ? WHERE id = ?')
      .run(name, description, active ? 1 : 0, roleId);
    for (const [permission, effect] of Object.entries(permissionDiff.entriesToApply)) {
      if (effect === null) {
        db.prepare('DELETE FROM auth_role_permissions WHERE role_id = ? AND permission_key = ?').run(roleId, permission);
      } else {
        db.prepare(`
          INSERT INTO auth_role_permissions(role_id, permission_key, effect)
          VALUES (?, ?, ?)
          ON CONFLICT(role_id, permission_key) DO UPDATE SET effect = excluded.effect
        `).run(roleId, permission, effect);
      }
    }
    if (permissionDiff.changedKeys.length > 0 || active !== beforeView.active) {
      for (const row of affectedUserRows) bumpUserAuthVersion(db, row.user_id);
    }
    assertControlInvariants(db);
    if (name !== beforeView.name || description !== beforeView.description || active !== beforeView.active) {
      writeAdminAudit(db, actor, {
        action: 'auth.role.update',
        objectType: 'auth_role',
        objectId: roleId,
        outcome: 'success',
        reason,
        before: { name: beforeView.name, description: beforeView.description, active: beforeView.active },
        after: { name, description, active, approverContext: auditActorContext(actor) },
      }, options);
    }
    if (permissionDiff.changedKeys.length > 0) {
      writeAdminAudit(db, actor, {
        action: 'auth.permission.change',
        objectType: 'auth_role',
        objectId: roleId,
        outcome: 'success',
        reason,
        before: { permissions: permissionDiff.beforeDiff },
        after: { permissions: permissionDiff.afterDiff, approverContext: auditActorContext(actor) },
      }, options);
    }
    const updated = readRoleView(db, roleId);
    if (!updated) throw new Error('updated role missing');
    return updated;
  });
}

export function effectiveAccessForUser(db: DatabaseSync, rawUserId: string): {
  user: AdminUserView;
  roles: string[];
  access: EffectiveAccess[];
} {
  const userId = identifier(rawUserId, 'user id');
  const user = readUserView(db, userId);
  if (!user) notFound('user not found');
  return {
    user,
    roles: user.roles,
    access: PERMISSION_KEYS.map((key) => getEffectiveAccess(db, userId, key)),
  };
}

export function listDevices(db: DatabaseSync): AdminDeviceView[] {
  const rows = db.prepare(`
    SELECT id, name, type, location_id, status, enrolled_by, enrolled_at, revoked_at, revocation_reason
    FROM auth_devices
    ORDER BY enrolled_at ASC, id ASC
  `).all() as Array<{
    id: string;
    name: string;
    type: DeviceType;
    location_id: number | null;
    status: DeviceStatus;
    enrolled_by: string | null;
    enrolled_at: string;
    revoked_at: string | null;
    revocation_reason: string | null;
  }>;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    locationId: row.location_id,
    status: row.status,
    enrolledBy: row.enrolled_by,
    enrolledAt: row.enrolled_at,
    revokedAt: row.revoked_at,
    revocationReason: row.revocation_reason,
  }));
}

function parseJsonValue(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function readAuthConfig(db: DatabaseSync): Record<string, unknown> {
  const rows = db.prepare('SELECT key, value_json FROM auth_config ORDER BY key ASC').all() as Array<{ key: string; value_json: string }>;
  return Object.fromEntries(rows.map((row) => [row.key, parseJsonValue(row.value_json)]));
}

type ConfigValidator = (value: unknown) => boolean;
const CONFIG_VALIDATORS: Record<string, ConfigValidator> = {
  'pin.enabled': (value) => typeof value === 'boolean',
  'pin.length': (value) => Number.isInteger(value) && Number(value) >= 4 && Number(value) <= 8,
  'password.minLength': (value) => Number.isInteger(value) && Number(value) >= 10 && Number(value) <= 128,
  'session.counter.absoluteMinutes': (value) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1440,
  'session.counter.idleMinutes': (value) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 240,
  'session.remoteAdmin.absoluteMinutes': (value) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1440,
  'session.remoteAdmin.idleMinutes': (value) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 240,
  'login.maxFailures': (value) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 20,
  'login.initialLockMinutes': (value) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 60,
  'approval.codeLength': (value) => value === 6,
  'approval.codeExpiryMinutes': (value) => Number.isInteger(value) && Number(value) >= 5 && Number(value) <= 15,
  'approval.maxWrongAttempts': (value) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 5,
  'login.sourceMaxAttempts': (value) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 30,
  'login.sourceWindowSeconds': (value) => Number.isInteger(value) && Number(value) >= 10 && Number(value) <= 300,
  'inventory.allowNegativeStock': (value) => typeof value === 'boolean',
  'piutang.payment.futureDateToleranceDays': (value) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 7,
};

export function updateAuthConfig(db: DatabaseSync, actor: ActorContext, rawValues: unknown, rawReason: unknown, options: AdminOptions = {}): Record<string, unknown> {
  const values = requireObject(rawValues, 'config values');
  const entries = Object.entries(values);
  if (entries.length === 0) validation('at least one config value is required');
  if (entries.length > Object.keys(CONFIG_VALIDATORS).length) validation('too many config values');
  for (const [key, value] of entries) {
    if (key.length > IDENTIFIER_MAX_LENGTH || !(key in CONFIG_VALIDATORS)) validation('unknown auth config key');
    if (!CONFIG_VALIDATORS[key](value)) validation(`config value outside safe bounds: ${key}`);
  }
  const reason = freeText(rawReason, 'reason', false);
  const beforeValues = readAuthConfig(db);
  const beforeDiff: Record<string, unknown> = {};
  const afterDiff: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    beforeDiff[key] = beforeValues[key];
    afterDiff[key] = value;
  }

  return withImmediateTransaction(db, () => {
    const time = nowIso();
    const upsert = db.prepare(`
      INSERT INTO auth_config(key, value_json, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value_json = excluded.value_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `);
    for (const [key, value] of entries) upsert.run(key, JSON.stringify(value), actor.userId, time);
    writeAdminAudit(db, actor, {
      action: 'auth.config.change',
      objectType: 'auth_config',
      outcome: 'success',
      reason,
      before: { values: beforeDiff },
      after: { values: afterDiff, approverContext: auditActorContext(actor) },
    }, options);
    return readAuthConfig(db);
  });
}

function policyView(row: {
  id: string;
  action_type: string;
  subject_type: 'global' | 'role' | 'user';
  subject_id: string | null;
  location_id: number | null;
  metric: string;
  operator: string;
  limit_value: string | null;
  requires_approval: number;
  deny: number;
  priority: number;
  active: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}): AdminPolicyView {
  return {
    id: row.id,
    actionType: row.action_type,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    locationId: row.location_id,
    metric: row.metric,
    operator: row.operator,
    limitValue: row.limit_value,
    requiresApproval: Number(row.requires_approval) === 1,
    deny: Number(row.deny) === 1,
    priority: Number(row.priority),
    active: Number(row.active) === 1,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type PolicyRow = Parameters<typeof policyView>[0];

function readPolicyRow(db: DatabaseSync, policyId: string): PolicyRow | undefined {
  return db.prepare(`
    SELECT id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value,
      requires_approval, deny, priority, active, created_by, created_at, updated_at
    FROM auth_policy_rules
    WHERE id = ?
  `).get(policyId) as PolicyRow | undefined;
}

export function listPolicyRules(db: DatabaseSync): AdminPolicyView[] {
  const rows = db.prepare(`
    SELECT id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value,
      requires_approval, deny, priority, active, created_by, created_at, updated_at
    FROM auth_policy_rules
    ORDER BY action_type ASC, priority DESC, id ASC
  `).all() as unknown as PolicyRow[];
  return rows.map((row) => policyView(row));
}

function exactPolicyThresholdStoragePresent(db: DatabaseSync): boolean {
  return db.prepare("SELECT 1 FROM pragma_table_info('auth_policy_rules') WHERE name='limit_value_minor'").get() !== undefined;
}

function exactPolicyLimitValue(limitValue: string | null): bigint | null {
  return limitValue === null ? null : BigInt(limitValue);
}

function normalizeLimitValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) validation('limitValue must be an integer minor-unit value');
    return String(value);
  }
  if (typeof value !== 'string') validation('limitValue must be an integer minor-unit string');
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed) || trimmed.replace(/^-/, '').length > MAX_POLICY_LIMIT_DIGITS) {
    validation('limitValue must be an integer minor-unit string');
  }
  return String(BigInt(trimmed));
}

function normalizePolicySubject(db: DatabaseSync, subjectType: 'global' | 'role' | 'user', value: unknown): string | null {
  if (subjectType === 'global') {
    if (value !== undefined && value !== null) validation('global policy subjectId must be null');
    return null;
  }
  const subjectId = identifier(value, 'subjectId');
  if (subjectType === 'role') {
    return resolveRoleReference(db, subjectId).id;
  }
  if (!userRow(db, subjectId)) validation('policy user subject does not exist');
  return subjectId;
}

interface NormalizedPolicyInput {
  actionType: string;
  subjectType: 'global' | 'role' | 'user';
  subjectId: string | null;
  locationId: number | null;
  metric: string;
  operator: string;
  limitValue: string | null;
  requiresApproval: boolean;
  deny: boolean;
  priority: number;
  active: boolean;
}

function validatePolicyDecisionFlags(requiresApproval: boolean, deny: boolean): void {
  if (requiresApproval && deny) validation('policy cannot both deny and require approval');
}

function normalizeCreatePolicy(db: DatabaseSync, input: Record<string, unknown>): NormalizedPolicyInput {
  assertOnlyKeys(input, [
    'actionType', 'subjectType', 'subjectId', 'locationId', 'metric', 'operator', 'limitValue',
    'requiresApproval', 'deny', 'priority', 'active', 'reason',
  ]);
  const actionType = identifier(input.actionType, 'actionType', MAX_POLICY_ACTION_LENGTH);
  if (!ACTION_TYPE_PATTERN.test(actionType)) validation('actionType format is invalid');
  if (input.subjectType !== 'global' && input.subjectType !== 'role' && input.subjectType !== 'user') {
    validation('subjectType must be global, role, or user');
  }
  const subjectType = input.subjectType;
  const subjectId = normalizePolicySubject(db, subjectType, input.subjectId);
  const locationId = input.locationId === undefined ? null : positiveLocationId(input.locationId);
  if (locationId !== null) assertLocationsExist(db, [locationId]);
  const metric = input.metric === undefined ? 'amount_minor' : identifier(input.metric, 'metric');
  if (metric !== 'amount_minor') validation('only amount_minor policy metric is supported');
  const operator = input.operator === undefined ? 'gt' : identifier(input.operator, 'operator');
  if (operator !== 'gt') validation('only gt policy operator is supported');
  const requiresApproval = input.requiresApproval === undefined ? false : booleanValue(input.requiresApproval, 'requiresApproval');
  const deny = input.deny === undefined ? false : booleanValue(input.deny, 'deny');
  validatePolicyDecisionFlags(requiresApproval, deny);
  const priority = input.priority === undefined ? 0 : integerValue(input.priority, 'priority');
  if (Math.abs(priority) > 1_000_000) validation('priority outside safe bounds');
  const active = input.active === undefined ? true : booleanValue(input.active, 'active');
  return {
    actionType,
    subjectType,
    subjectId,
    locationId,
    metric,
    operator,
    limitValue: normalizeLimitValue(input.limitValue),
    requiresApproval,
    deny,
    priority,
    active,
  };
}

export function createPolicyRule(db: DatabaseSync, actor: ActorContext, rawInput: unknown, options: AdminOptions = {}): AdminPolicyView {
  const input = requireObject(rawInput);
  if (input.reason === undefined) validation('reason is required');
  const reason = reasonForMutation(input, true);
  const normalized = normalizeCreatePolicy(db, input);
  const policyId = `pol_${randomUUID()}`;
  const time = nowIso();
  return withImmediateTransaction(db, () => {
    if (exactPolicyThresholdStoragePresent(db)) {
      db.prepare(`
        INSERT INTO auth_policy_rules(
          id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value,
          limit_value_minor, limit_value_exact_contract, requires_approval, deny, priority, active, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'certified_scale2_minor', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        policyId, normalized.actionType, normalized.subjectType, normalized.subjectId, normalized.locationId,
        normalized.metric, normalized.operator, normalized.limitValue, exactPolicyLimitValue(normalized.limitValue),
        normalized.requiresApproval ? 1 : 0, normalized.deny ? 1 : 0, normalized.priority, normalized.active ? 1 : 0,
        actor.userId, time, time,
      );
    } else {
      db.prepare(`
        INSERT INTO auth_policy_rules(
          id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value,
          requires_approval, deny, priority, active, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        policyId,
        normalized.actionType,
        normalized.subjectType,
        normalized.subjectId,
        normalized.locationId,
        normalized.metric,
        normalized.operator,
        normalized.limitValue,
        normalized.requiresApproval ? 1 : 0,
        normalized.deny ? 1 : 0,
        normalized.priority,
        normalized.active ? 1 : 0,
        actor.userId,
        time,
        time,
      );
    }
    const row = readPolicyRow(db, policyId);
    if (!row) throw new Error('created policy missing');
    const view = policyView(row);
    writeAdminAudit(db, actor, {
      action: 'auth.policy.create',
      objectType: 'auth_policy_rule',
      objectId: policyId,
      outcome: 'success',
      reason,
      after: { ...view, approverContext: auditActorContext(actor) },
    }, options);
    return view;
  });
}

export function updatePolicyRule(db: DatabaseSync, actor: ActorContext, rawPolicyId: string, rawInput: unknown, options: AdminOptions = {}): AdminPolicyView {
  const policyId = identifier(rawPolicyId, 'policy id');
  const input = requireObject(rawInput);
  assertOnlyKeys(input, [
    'actionType', 'subjectType', 'subjectId', 'locationId', 'metric', 'operator', 'limitValue',
    'requiresApproval', 'deny', 'priority', 'active', 'reason',
  ]);
  const mutableKeys = Object.keys(input).filter((key) => key !== 'reason' && input[key] !== undefined);
  if (mutableKeys.length === 0) validation('at least one policy field is required');
  if (input.reason === undefined) validation('reason is required');
  const reason = reasonForMutation(input, true);
  const beforeRow = readPolicyRow(db, policyId);
  if (!beforeRow) notFound('policy not found');
  const before = policyView(beforeRow);

  const actionType = input.actionType === undefined ? before.actionType : identifier(input.actionType, 'actionType', MAX_POLICY_ACTION_LENGTH);
  if (!ACTION_TYPE_PATTERN.test(actionType)) validation('actionType format is invalid');
  const subjectType = input.subjectType === undefined ? before.subjectType : input.subjectType;
  if (subjectType !== 'global' && subjectType !== 'role' && subjectType !== 'user') validation('subjectType must be global, role, or user');
  const subjectId = input.subjectType === undefined && input.subjectId === undefined
    ? before.subjectId
    : normalizePolicySubject(db, subjectType, input.subjectId);
  const locationId = input.locationId === undefined ? before.locationId : positiveLocationId(input.locationId);
  if (locationId !== null) assertLocationsExist(db, [locationId]);
  const metric = input.metric === undefined ? before.metric : identifier(input.metric, 'metric');
  if (metric !== 'amount_minor') validation('only amount_minor policy metric is supported');
  const operator = input.operator === undefined ? before.operator : identifier(input.operator, 'operator');
  if (operator !== 'gt') validation('only gt policy operator is supported');
  const limitValue = input.limitValue === undefined ? before.limitValue : normalizeLimitValue(input.limitValue);
  const requiresApproval = input.requiresApproval === undefined ? before.requiresApproval : booleanValue(input.requiresApproval, 'requiresApproval');
  const deny = input.deny === undefined ? before.deny : booleanValue(input.deny, 'deny');
  validatePolicyDecisionFlags(requiresApproval, deny);
  const priority = input.priority === undefined ? before.priority : integerValue(input.priority, 'priority');
  if (Math.abs(priority) > 1_000_000) validation('priority outside safe bounds');
  const active = input.active === undefined ? before.active : booleanValue(input.active, 'active');

  const after: AdminPolicyView = {
    ...before,
    actionType,
    subjectType,
    subjectId,
    locationId,
    metric,
    operator,
    limitValue,
    requiresApproval,
    deny,
    priority,
    active,
  };
  return withImmediateTransaction(db, () => {
    const exactStorage = exactPolicyThresholdStoragePresent(db);
    const exactState = exactStorage
      ? db.prepare('SELECT limit_value_exact_contract FROM auth_policy_rules WHERE id = ?').get(policyId) as { limit_value_exact_contract: string } | undefined
      : undefined;
    if (exactStorage && active && !before.active && exactState?.limit_value_exact_contract !== 'certified_scale2_minor') {
      validation('inactive unmapped legacy amount policy cannot activate without EM-8 owner-certified exact mapping');
    }
    const exactLimit = exactStorage && exactState?.limit_value_exact_contract === 'certified_scale2_minor'
      ? exactPolicyLimitValue(limitValue)
      : null;
    if (exactStorage) {
      db.prepare(`
        UPDATE auth_policy_rules
        SET action_type = ?, subject_type = ?, subject_id = ?, location_id = ?, metric = ?, operator = ?,
          limit_value = ?, limit_value_minor = ?, requires_approval = ?, deny = ?, priority = ?, active = ?, updated_at = ?
        WHERE id = ?
      `).run(
        actionType, subjectType, subjectId, locationId, metric, operator,
        limitValue, exactLimit, requiresApproval ? 1 : 0, deny ? 1 : 0, priority, active ? 1 : 0, nowIso(), policyId,
      );
    } else {
      db.prepare(`
        UPDATE auth_policy_rules
        SET action_type = ?, subject_type = ?, subject_id = ?, location_id = ?, metric = ?, operator = ?,
          limit_value = ?, requires_approval = ?, deny = ?, priority = ?, active = ?, updated_at = ?
        WHERE id = ?
      `).run(
        actionType,
        subjectType,
        subjectId,
        locationId,
        metric,
        operator,
        limitValue,
        requiresApproval ? 1 : 0,
        deny ? 1 : 0,
        priority,
        active ? 1 : 0,
        nowIso(),
        policyId,
      );
    }
    writeAdminAudit(db, actor, {
      action: 'auth.policy.update',
      objectType: 'auth_policy_rule',
      objectId: policyId,
      outcome: 'success',
      reason,
      before,
      after: { ...after, approverContext: auditActorContext(actor) },
    }, options);
    const row = readPolicyRow(db, policyId);
    if (!row) throw new Error('updated policy missing');
    return policyView(row);
  });
}
