import type { DatabaseSync } from 'node:sqlite';
import { prepareCachedStatement } from '../lib/sqlite-statement-cache.ts';
import { getPermissionDefinition, LOCATION_REQUIRED_PERMISSION_KEYS, PERMISSION_KEYS, PIN_SESSION_ALLOWED_KEYS, validatePermissionRegistry } from './permission-registry.ts';
import type {
  ActionPolicyContext,
  ActionPolicyDecision,
  ActorContext,
  CapabilityContext,
  EffectiveAccess,
  PermissionEffect,
} from './types.ts';

export const AUTH_CONFIG_DEFAULTS = Object.freeze({
  'pin.enabled': true,
  'pin.length': 6,
  'password.minLength': 12,
  'session.counter.absoluteMinutes': 720,
  'session.counter.idleMinutes': 30,
  'session.remoteAdmin.absoluteMinutes': 480,
  'session.remoteAdmin.idleMinutes': 15,
  'login.maxFailures': 5,
  'login.initialLockMinutes': 5,
  'approval.codeLength': 6,
  'approval.codeExpiryMinutes': 10,
  'approval.maxWrongAttempts': 5,
  'inventory.allowNegativeStock': false,
  'piutang.payment.futureDateToleranceDays': 0,
} as const);

const LOCATION_REQUIRED_PERMISSION_SET = new Set<string>(LOCATION_REQUIRED_PERMISSION_KEYS);
const PIN_SESSION_ALLOWED_PERMISSION_SET = new Set<string>(PIN_SESSION_ALLOWED_KEYS);

const SELF_PERMISSIONS = [
  'auth.session.read_self',
  'auth.session.logout_self',
  'auth.secret.change_self',
] as const;

const ADMIN_PERMISSIONS = [
  ...SELF_PERMISSIONS,
  'bootstrap.read',
  'inventory.stock.read',
  'inventory.movement.read',
  'inventory.transfer.read',
  'inventory.transfer.create',
  'inventory.purchase.create',
  'inventory.adjust.create',
  'inventory.opname.read',
  'inventory.opname.create',
  'inventory.opname.count',
  'inventory.opname.review',
  'inventory.opname.cancel',
  'inventory.adjustment.read',
  'payment.bank.read',
  'drawer.read',
  'drawer.open',
  'drawer.close',
  'sale.create',
  'approval.request',
  'approval.read',
  'piutang.reminder.view',
  'piutang.read',
  'piutang.reminder.configure',
  'piutang.reminder.manage_recipients',
  'piutang.followup.create',
  'auth.user.read',
  'auth.user.manage',
  'auth.device.read',
  'auth.device.manage',
  'customer.read',
  'customer.write',
  'customer.credit_policy.write',
  'customer.credit_hold.write',
  'customer.credit_evaluation.create',
  'sales_return.read',
  'sales_return.claim.read',
] as const;

const CASHIER_PERMISSIONS = [
  ...SELF_PERMISSIONS,
  'bootstrap.read',
  'inventory.stock.read',
  'inventory.movement.read',
  'payment.bank.read',
  'drawer.read',
  'drawer.open',
  'drawer.close',
  'sale.create',
  'sales_return.read',
  'sales_return.create',
  'attachment.create',
  'attachment.read_own',
  'approval.request',
  'customer.read',
  'customer.inline_create',
  'customer.credit_evaluation.create',
] as const;

const ROLE_SEEDS = [
  {
    id: 'role-owner',
    key: 'owner',
    name: 'Owner',
    description: 'Full owner access seed; owner can change assignments later through audited permission management.',
    permissions: PERMISSION_KEYS,
  },
  {
    id: 'role-admin',
    key: 'admin',
    name: 'Admin',
    description: 'Operational administration seed without owner-only sensitive capabilities.',
    permissions: ADMIN_PERMISSIONS,
  },
  {
    id: 'role-cashier',
    key: 'cashier',
    name: 'Cashier',
    description: 'Counter operational seed without cost visibility, override, administration, or audit powers.',
    permissions: CASHIER_PERMISSIONS,
  },
] as const;

function withSavepoint(db: DatabaseSync, name: string, work: () => void): void {
  db.exec(`SAVEPOINT ${name}`);
  try {
    work();
    db.exec(`RELEASE ${name}`);
  } catch (error) {
    db.exec(`ROLLBACK TO ${name}`);
    db.exec(`RELEASE ${name}`);
    throw error;
  }
}

export function seedIdentityRoles(db: DatabaseSync): void {
  validatePermissionRegistry();
  const roleExists = db.prepare('SELECT 1 AS found FROM auth_roles WHERE key = ?');
  const insertRole = db.prepare(`
    INSERT INTO auth_roles(id, key, name, description, system, active)
    VALUES (?, ?, ?, ?, 1, 1)
  `);
  const insertPermission = db.prepare(`
    INSERT INTO auth_role_permissions(role_id, permission_key, effect)
    VALUES (?, ?, 'allow')
  `);

  withSavepoint(db, 'seed_identity_roles', () => {
    for (const role of ROLE_SEEDS) {
      if (roleExists.get(role.key)) continue;
      insertRole.run(role.id, role.key, role.name, role.description);
      for (const permission of role.permissions) insertPermission.run(role.id, permission);
    }
    topUpOwnerRoleTemplate(db);
    seedAuthConfigDefaults(db);
  });
}

/**
 * Closes the registry-growth trap on the owner power anchor. The owner role
 * permission template is immutable through the admin API, so an install
 * seeded before a migration adds registry keys would otherwise carry the gap
 * forever: every new key would be default-deny for everyone including owners,
 * with no recovery path. Because no legitimate administration flow can ever
 * remove owner template keys, a missing key is always a growth gap rather
 * than an admin edit — unlike the editable admin/cashier templates, which
 * seeding must not clobber. The top-up is strictly additive: INSERT OR IGNORE
 * never rewrites or removes existing rows, so entries written by a newer
 * registry survive a boot of older code, and repeat boots are idempotent
 * no-ops. Seeding writes no audit event: there is no honest actor context at
 * migration/boot time, and the resulting template state is deterministically
 * explainable from the registry plus the stored rows.
 */
function topUpOwnerRoleTemplate(db: DatabaseSync): void {
  const ownerRole = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get('owner') as { id: string } | undefined;
  if (!ownerRole) return;
  const topUp = db.prepare(`
    INSERT OR IGNORE INTO auth_role_permissions(role_id, permission_key, effect)
    VALUES (?, ?, 'allow')
  `);
  for (const key of PERMISSION_KEYS) topUp.run(ownerRole.id, key);
}

export function seedAuthConfigDefaults(db: DatabaseSync): void {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO auth_config(key, value_json, updated_by)
    VALUES (?, ?, NULL)
  `);
  withSavepoint(db, 'seed_auth_config_defaults', () => {
    for (const [key, value] of Object.entries(AUTH_CONFIG_DEFAULTS)) {
      insert.run(key, JSON.stringify(value));
    }
  });
}

function access(
  key: string,
  effect: PermissionEffect | 'default-deny',
  source: EffectiveAccess['source'],
  sourceId: string | null,
  reason: string,
): EffectiveAccess {
  return {
    key,
    allowed: effect === 'allow',
    effect,
    source,
    sourceId,
    reason,
  };
}

function systemDeny(key: string, reason: string, sourceId: string | null = null): EffectiveAccess {
  return access(key, 'deny', 'system', sourceId, reason);
}

interface UserAccessRow {
  id: string;
  status: 'active' | 'disabled' | 'suspended';
  location_scope_mode: 'all' | 'selected';
  auth_version: number;
}

function getUserAccessRow(db: DatabaseSync, userId: string): UserAccessRow | undefined {
  return prepareCachedStatement(db, `
    SELECT id, status, location_scope_mode, auth_version
    FROM auth_users
    WHERE id = ?
  `).get(userId) as UserAccessRow | undefined;
}

function isKnownPermission(key: string): boolean {
  return PERMISSION_KEYS.includes(key);
}

export function getEffectiveAccess(db: DatabaseSync, userId: string, key: string): EffectiveAccess {
  const user = getUserAccessRow(db, userId);
  if (!user) return systemDeny(key, 'user does not exist', userId);
  if (user.status !== 'active') return systemDeny(key, `user is ${user.status}`, userId);
  if (!isKnownPermission(key)) {
    return access(key, 'default-deny', 'default', null, 'permission is not registered; default deny');
  }

  const override = prepareCachedStatement(db, `
    SELECT effect
    FROM auth_user_permission_overrides
    WHERE user_id = ? AND permission_key = ?
  `).get(userId, key) as { effect: PermissionEffect } | undefined;
  if (override) {
    return access(
      key,
      override.effect,
      'user-override',
      userId,
      `user-specific override is ${override.effect}`,
    );
  }

  const roleRows = prepareCachedStatement(db, `
    SELECT r.id AS role_id, rp.effect AS effect
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    JOIN auth_role_permissions rp ON rp.role_id = r.id
    WHERE ur.user_id = ?
      AND r.active = 1
      AND rp.permission_key = ?
    ORDER BY r.id ASC
  `).all(userId, key) as Array<{ role_id: string; effect: PermissionEffect }>;

  const deny = roleRows.find((row) => row.effect === 'deny');
  if (deny) return access(key, 'deny', 'role', deny.role_id, `role ${deny.role_id} explicitly denies permission`);
  const allow = roleRows.find((row) => row.effect === 'allow');
  if (allow) return access(key, 'allow', 'role', allow.role_id, `role ${allow.role_id} allows permission`);
  return access(key, 'default-deny', 'default', null, 'no user override or active role grant; default deny');
}

interface ActorSessionRow {
  session_id: string;
  session_user_id: string;
  session_device_id: string;
  session_auth_version: number;
  session_is_remote: number;
  session_credential_kind: 'password' | 'pin';
  expires_at: string;
  idle_expires_at: string;
  revoked_at: string | null;
  user_status: 'active' | 'disabled' | 'suspended';
  user_auth_version: number;
  device_status: 'active' | 'revoked';
  device_type: ActorContext['deviceType'];
  device_location_id: number | null;
}

function parseIsoTime(value: string): number {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : Number.NaN;
}

function validateActorSession(
  db: DatabaseSync,
  actor: ActorContext,
): { valid: true; deviceLocationId: number | null } | { valid: false; reason: string } {
  if (!actor.sessionId || !actor.userId || !actor.deviceId) return { valid: false, reason: 'actor session context is incomplete' };
  const row = prepareCachedStatement(db, `
    SELECT
      s.id AS session_id,
      s.user_id AS session_user_id,
      s.device_id AS session_device_id,
      s.auth_version AS session_auth_version,
      s.is_remote AS session_is_remote,
      s.credential_kind AS session_credential_kind,
      s.expires_at,
      s.idle_expires_at,
      s.revoked_at,
      u.status AS user_status,
      u.auth_version AS user_auth_version,
      d.status AS device_status,
      d.type AS device_type,
      d.location_id AS device_location_id
    FROM auth_sessions s
    JOIN auth_users u ON u.id = s.user_id
    JOIN auth_devices d ON d.id = s.device_id
    WHERE s.id = ? AND s.user_id = ? AND s.device_id = ?
  `).get(actor.sessionId, actor.userId, actor.deviceId) as ActorSessionRow | undefined;

  if (!row) return { valid: false, reason: 'session is invalid for user and device' };
  if (row.user_status !== 'active') return { valid: false, reason: `user is ${row.user_status}` };
  if (row.revoked_at !== null) return { valid: false, reason: 'session is revoked' };
  if (row.device_status !== 'active') return { valid: false, reason: 'device is revoked' };
  if (Number(row.session_auth_version) !== Number(row.user_auth_version) || Number(row.session_auth_version) !== Number(actor.authVersion)) {
    return { valid: false, reason: 'session authorization version is stale' };
  }
  if ((Number(row.session_is_remote) === 1) !== actor.isRemote) return { valid: false, reason: 'session remote context does not match actor' };
  if (row.session_credential_kind !== actor.credentialKind) return { valid: false, reason: 'session credential kind does not match actor' };
  if (row.device_type !== actor.deviceType) return { valid: false, reason: 'session device type does not match actor' };
  const deviceLocationId = row.device_location_id === null ? null : Number(row.device_location_id);
  if (deviceLocationId !== actor.locationId) return { valid: false, reason: 'session device location does not match actor' };
  const now = Date.now();
  if (!(parseIsoTime(row.expires_at) > now)) return { valid: false, reason: 'session is expired' };
  if (!(parseIsoTime(row.idle_expires_at) > now)) return { valid: false, reason: 'session idle timeout is expired' };
  return { valid: true, deviceLocationId };
}

export function canAccessLocation(db: DatabaseSync, actor: ActorContext, locationId: number): boolean {
  if (!Number.isInteger(locationId)) return false;
  const location = prepareCachedStatement(db, 'SELECT 1 AS found FROM locations WHERE id = ?').get(locationId) as { found: number } | undefined;
  if (!location) return false;
  const session = validateActorSession(db, actor);
  if (!session.valid) return false;
  if (session.deviceLocationId !== null && session.deviceLocationId !== locationId) return false;

  const user = getUserAccessRow(db, actor.userId);
  if (!user || user.status !== 'active') return false;
  if (user.location_scope_mode === 'all') return true;
  const scoped = prepareCachedStatement(db, `
    SELECT 1 AS found
    FROM auth_user_location_scopes
    WHERE user_id = ? AND location_id = ?
  `).get(actor.userId, locationId) as { found: number } | undefined;
  return scoped !== undefined;
}

export function requireCapability(
  db: DatabaseSync,
  actor: ActorContext,
  key: string,
  context: CapabilityContext = {},
): EffectiveAccess {
  const session = validateActorSession(db, actor);
  if (!session.valid) return systemDeny(key, session.reason, actor.sessionId);
  if (actor.credentialKind === 'pin' && !PIN_SESSION_ALLOWED_PERMISSION_SET.has(key)) {
    return systemDeny(key, `PIN session cannot use capability outside approved POS scope: ${key}`, actor.sessionId);
  }

  const base = getEffectiveAccess(db, actor.userId, key);
  if (!base.allowed) return base;

  const effectiveLocationId = context.locationId === undefined ? actor.locationId : context.locationId;
  if (LOCATION_REQUIRED_PERMISSION_SET.has(key) && effectiveLocationId === null) {
    return systemDeny(key, `location is required for operational capability: ${key}`, actor.sessionId);
  }
  if (effectiveLocationId !== null) {
    if (!Number.isInteger(effectiveLocationId) || !canAccessLocation(db, actor, effectiveLocationId)) {
      return systemDeny(key, `location scope mismatch for location ${String(effectiveLocationId)}`, actor.locationId === null ? null : String(actor.locationId));
    }
  }

  const definition = getPermissionDefinition(key);
  if (actor.isRemote && definition?.remoteRestricted) {
    const remoteAdmin = getEffectiveAccess(db, actor.userId, 'remote.admin');
    if (!remoteAdmin.allowed) {
      return systemDeny(key, `remote-restricted capability requires remote.admin: ${key}`, actor.sessionId);
    }
  }

  return base;
}

interface ActiveRoleRow {
  role_id: string;
}

function getActiveRoleIds(db: DatabaseSync, userId: string): string[] {
  const rows = db.prepare(`
    SELECT r.id AS role_id
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.active = 1
    ORDER BY r.id ASC
  `).all(userId) as unknown as ActiveRoleRow[];
  return rows.map((row) => row.role_id);
}

interface PolicyRuleRow {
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
  limit_value_minor_text?: string | null;
  limit_value_exact_contract?: string | null;
}

function exactPolicyThresholdsPresent(db: DatabaseSync): boolean {
  return db.prepare("SELECT 1 FROM pragma_table_info('auth_policy_rules') WHERE name='limit_value_minor'").get() !== undefined;
}

function policyRuleSelect(db: DatabaseSync): string {
  const exact = exactPolicyThresholdsPresent(db);
  return exact
    ? 'id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value, requires_approval, deny, priority, active, CAST(limit_value_minor AS TEXT) AS limit_value_minor_text, limit_value_exact_contract'
    : "id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value, requires_approval, deny, priority, active, NULL AS limit_value_minor_text, 'legacy_schema' AS limit_value_exact_contract";
}

function querySubjectPolicyRules(
  db: DatabaseSync,
  actionType: string,
  subjectType: 'role' | 'user',
  subjectId: string,
  locationId: number | null,
): PolicyRuleRow[] {
  return db.prepare(`
    SELECT ${policyRuleSelect(db)}
    FROM auth_policy_rules
    WHERE active = 1
      AND action_type = ?
      AND subject_type = ?
      AND subject_id = ?
      AND (location_id IS NULL OR location_id = ?)
  `).all(actionType, subjectType, subjectId, locationId) as unknown as PolicyRuleRow[];
}

function queryGlobalPolicyRules(db: DatabaseSync, actionType: string, locationId: number | null): PolicyRuleRow[] {
  return db.prepare(`
    SELECT ${policyRuleSelect(db)}
    FROM auth_policy_rules
    WHERE active = 1
      AND action_type = ?
      AND subject_type = 'global'
      AND subject_id IS NULL
      AND (location_id IS NULL OR location_id = ?)
  `).all(actionType, locationId) as unknown as PolicyRuleRow[];
}

function subjectRank(subjectType: 'global' | 'role' | 'user'): number {
  if (subjectType === 'user') return 0;
  if (subjectType === 'role') return 1;
  return 2;
}

function comparePolicyRules(locationId: number | null, left: PolicyRuleRow, right: PolicyRuleRow): number {
  const subjectDifference = subjectRank(left.subject_type) - subjectRank(right.subject_type);
  if (subjectDifference !== 0) return subjectDifference;

  const leftLocationRank = left.location_id !== null && left.location_id === locationId ? 0 : 1;
  const rightLocationRank = right.location_id !== null && right.location_id === locationId ? 0 : 1;
  if (leftLocationRank !== rightLocationRank) return leftLocationRank - rightLocationRank;

  const priorityDifference = Number(right.priority) - Number(left.priority);
  if (priorityDifference !== 0) return priorityDifference;

  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
}

function parseIntegerMinorText(value: string): bigint | null {
  if (!/^-?\d+$/.test(value)) return null;
  return BigInt(value);
}

function parseCanonicalNonnegativeIntegerText(value: string): bigint | null {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) return null;
  return BigInt(value);
}

function parseActionAmountMinor(value: bigint | string): bigint {
  if (typeof value === 'bigint') {
    if (value < 0n) throw new TypeError('context.amountMinor must be a non-negative exact minor-unit bigint or canonical integer string');
    return value;
  }
  if (typeof value !== 'string') throw new TypeError('context.amountMinor must be a non-negative exact minor-unit bigint or canonical integer string');
  const parsed = parseCanonicalNonnegativeIntegerText(value);
  if (parsed === null) throw new TypeError('context.amountMinor must be a non-negative exact minor-unit bigint or canonical integer string');
  return parsed;
}

function isValidActionType(actionType: unknown): actionType is string {
  return typeof actionType === 'string' && /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(actionType);
}

/**
 * Evaluates the policy overlay for an already authenticated actor. `allow` means
 * only "no policy objection"; it is not permission authorization. Callers must
 * still pass `requireCapability` for the relevant permission before acting.
 */
export function evaluateActionPolicy(
  db: DatabaseSync,
  actor: ActorContext,
  actionType: string,
  context: ActionPolicyContext = {},
): ActionPolicyDecision {
  const principal = validateActorSession(db, actor);
  if (!principal.valid) {
    return { decision: 'deny', ruleId: null, reason: `invalid principal for policy evaluation: ${principal.reason}` };
  }
  if (!isValidActionType(actionType)) {
    return { decision: 'deny', ruleId: null, reason: 'malformed action type for policy evaluation' };
  }

  const locationId = context.locationId === undefined ? actor.locationId : context.locationId;
  if (locationId !== null && !Number.isInteger(locationId)) throw new TypeError('context.locationId must be an integer location id');
  if (context.amountMinor !== undefined) parseActionAmountMinor(context.amountMinor);
  if (context.backdateDays !== undefined && (!Number.isSafeInteger(context.backdateDays) || context.backdateDays < 0)) {
    throw new TypeError('context.backdateDays must be a non-negative integer day count');
  }

  const candidates: PolicyRuleRow[] = [];
  candidates.push(...querySubjectPolicyRules(db, actionType, 'user', actor.userId, locationId));
  for (const roleId of getActiveRoleIds(db, actor.userId)) {
    candidates.push(...querySubjectPolicyRules(db, actionType, 'role', roleId, locationId));
  }
  candidates.push(...queryGlobalPolicyRules(db, actionType, locationId));

  if (candidates.length === 0) {
    return { decision: 'allow', ruleId: null, reason: 'no active policy rule matches action subject and location' };
  }

  candidates.sort((left, right) => comparePolicyRules(locationId, left, right));
  const rule = candidates[0];

  if (rule.metric !== 'amount_minor' && rule.metric !== 'backdate_days') {
    return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} uses unsupported metric: ${rule.metric}` };
  }
  if (rule.operator !== 'gt') {
    return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} uses unsupported operator: ${rule.operator}` };
  }
  if (![0, 1].includes(Number(rule.requires_approval)) || ![0, 1].includes(Number(rule.deny))) {
    return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed decision flags` };
  }

  let thresholdExceeded = true;
  if (rule.metric === 'amount_minor') {
    const requireAmount = () => {
      if (context.amountMinor === undefined) throw new TypeError('context.amountMinor must be an exact minor-unit bigint or canonical integer string');
      return parseActionAmountMinor(context.amountMinor);
    };
    let limit: bigint | null = null;
    if (rule.limit_value_exact_contract === 'legacy_schema') {
      if (rule.limit_value === null) {
        thresholdExceeded = true;
      } else {
        if (typeof rule.limit_value !== 'string') {
          return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed limit_value shape` };
        }
        limit = parseIntegerMinorText(rule.limit_value);
        if (limit === null) return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed integer minor-unit limit_value` };
        thresholdExceeded = requireAmount() > limit;
      }
    } else {
      if (rule.limit_value_exact_contract !== 'certified_scale2_minor') {
        return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has unmapped or malformed exact threshold representation` };
      }
      if (rule.limit_value_minor_text === null) {
        thresholdExceeded = true;
      } else {
        if (typeof rule.limit_value_minor_text !== 'string') {
          return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed exact threshold shape` };
        }
        limit = parseCanonicalNonnegativeIntegerText(rule.limit_value_minor_text);
        if (limit === null) return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed exact integer minor-unit threshold` };
        thresholdExceeded = requireAmount() > limit;
      }
    }
  } else if (rule.limit_value !== null) {
    if (typeof rule.limit_value !== 'string') {
      return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed limit_value shape` };
    }
    const limit = parseIntegerMinorText(rule.limit_value);
    if (limit === null) {
      return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} has malformed integer minor-unit limit_value` };
    }
    if (context.backdateDays === undefined) throw new TypeError('context.backdateDays must be an integer day-count value');
    thresholdExceeded = BigInt(context.backdateDays) > limit;
  }

  if (!thresholdExceeded) {
    return { decision: 'allow', ruleId: rule.id, reason: `policy ${rule.id} threshold was not exceeded` };
  }
  if (rule.deny === 1) {
    return { decision: 'deny', ruleId: rule.id, reason: `policy ${rule.id} denies ${actionType}` };
  }
  if (rule.requires_approval === 1) {
    return { decision: 'require-approval', ruleId: rule.id, reason: `policy ${rule.id} requires approval for ${actionType}` };
  }
  return { decision: 'allow', ruleId: rule.id, reason: `policy ${rule.id} allows ${actionType}` };
}
