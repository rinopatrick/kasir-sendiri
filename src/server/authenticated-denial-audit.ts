import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { PERMISSION_KEYS } from '../identity/permission-registry.ts';
import type { ActorContext, AuditNetworkContext } from '../identity/types.ts';

const AUTHENTICATED_DENIAL_WINDOW_MS = 60_000;
const AUTHENTICATED_DENIAL_MAX_PER_PERMISSION = 4;
const AUTHENTICATED_DENIAL_MAX_PER_ACTOR = 64;
const UNREGISTERED_PERMISSION_BUCKET = '(unregistered-permission)';
const PERMISSION_KEY_SET = new Set(PERMISSION_KEYS);

interface PermissionDenialWindow {
  startedAt: number;
  audited: number;
}

interface AuthenticatedDenialWindow {
  actorWindowStartedAt: number;
  audited: number;
  suppressed: number;
  auditedByPermission: Map<string, PermissionDenialWindow>;
}

interface AuthenticatedDenialAdmission {
  write: boolean;
  suppressed: number;
}

type AuthenticatedDenialLimiter = (actorUserId: string, permissionKey: string) => AuthenticatedDenialAdmission;

function boundedPermissionBucket(permissionKey: string): string {
  // Production authorization failures use registry keys. Coalescing any future
  // non-registry defect keeps the detail map bounded instead of letting a bad
  // caller recreate unbounded key rotation inside the global backstop.
  return PERMISSION_KEY_SET.has(permissionKey) ? permissionKey : UNREGISTERED_PERMISSION_BUCKET;
}

/**
 * Process-local compacting limiter for authenticated authorization.denied
 * rows. Detail is keyed by actor|permission because the action is constant for
 * every row while `after.permission` is the forensic dimension that
 * distinguishes independent probes. Each actor has one fixed sixty-second
 * global backstop window, while each actor|permission detail counter has its
 * own fixed sixty-second window anchored at that key's first use. Resetting or
 * evicting the actor backstop never clears an active per-key window, so window
 * edges cannot re-arm a key early. Four rows are emitted per permission key,
 * subject to a sixty-four-row actor backstop.
 *
 * Suppressed denials increment one actor-wide carry-over counter. The next
 * emitted row for that actor reports and clears the count even when that row
 * is for a different permission; this keeps accounting complete without
 * storing unbounded per-key spam. A window carrying a non-zero count is
 * retained until a later row can carry it. Zero-count actor state is evicted
 * only after both its backstop window and every detail window have ended.
 */
function createAuthenticatedDenialLimiter(): AuthenticatedDenialLimiter {
  const windows = new Map<string, AuthenticatedDenialWindow>();
  return (actorUserId, permissionKey) => {
    const now = Date.now();
    const expired = (startedAt: number): boolean => now - startedAt >= AUTHENTICATED_DENIAL_WINDOW_MS;
    for (const [key, state] of windows) {
      if (state.suppressed !== 0 || !expired(state.actorWindowStartedAt)) continue;
      let hasActivePermissionWindow = false;
      for (const [permission, permissionState] of state.auditedByPermission) {
        if (expired(permissionState.startedAt)) state.auditedByPermission.delete(permission);
        else hasActivePermissionWindow = true;
      }
      if (!hasActivePermissionWindow) windows.delete(key);
    }

    let state = windows.get(actorUserId);
    if (state === undefined) {
      state = {
        actorWindowStartedAt: now,
        audited: 0,
        suppressed: 0,
        auditedByPermission: new Map(),
      };
      windows.set(actorUserId, state);
    } else if (expired(state.actorWindowStartedAt)) {
      // The global backstop rolls into a new window independently. Active
      // per-key windows intentionally survive this edge so a late key cannot
      // be re-armed before its own sixty seconds have elapsed.
      state.actorWindowStartedAt = now;
      state.audited = 0;
    }

    const permissionBucket = boundedPermissionBucket(permissionKey);
    let permissionState = state.auditedByPermission.get(permissionBucket);
    if (permissionState === undefined || expired(permissionState.startedAt)) {
      permissionState = { startedAt: now, audited: 0 };
      state.auditedByPermission.set(permissionBucket, permissionState);
    }

    if (state.audited >= AUTHENTICATED_DENIAL_MAX_PER_ACTOR || permissionState.audited >= AUTHENTICATED_DENIAL_MAX_PER_PERMISSION) {
      state.suppressed += 1;
      return { write: false, suppressed: 0 };
    }

    state.audited += 1;
    permissionState.audited += 1;
    const suppressed = state.suppressed;
    state.suppressed = 0;
    return { write: true, suppressed };
  };
}

const authenticatedDenialLimiters = new WeakMap<DatabaseSync, AuthenticatedDenialLimiter>();
function authenticatedDenialLimiter(db: DatabaseSync): AuthenticatedDenialLimiter {
  const existing = authenticatedDenialLimiters.get(db);
  if (existing !== undefined) return existing;
  const created = createAuthenticatedDenialLimiter();
  authenticatedDenialLimiters.set(db, created);
  return created;
}

export interface AuthenticatedAuthorizationDenialInput {
  actor: ActorContext;
  /**
   * Registry permission protecting the attempted surface. Forced credential-change
   * denials use the route permission even though evaluation did not run, charging
   * noise to the surface being probed.
   */
  permissionKey: string;
  objectType?: string;
  objectId?: string;
  reason: string;
  after?: Record<string, unknown>;
  networkContext?: AuditNetworkContext;
}

/**
 * Shared writer for every authenticated authorization.denied HTTP audit row.
 * Keeping both admission and payload decoration here prevents the middleware
 * and domain-denial paths from diverging while still returning identical 403
 * responses when audit detail is compacted.
 */
export function writeBoundedAuthenticatedAuthorizationDenial(
  db: DatabaseSync,
  input: AuthenticatedAuthorizationDenialInput,
): void {
  const admission = authenticatedDenialLimiter(db)(input.actor.userId, input.permissionKey);
  if (!admission.write) return;
  writeAuditEvent(db, {
    actor: input.actor,
    action: 'authorization.denied',
    objectType: input.objectType,
    objectId: input.objectId,
    outcome: 'denied',
    reason: input.reason,
    after: {
      ...(input.after ?? {}),
      suppressedAuthenticatedDenials: admission.suppressed,
    },
    networkContext: input.networkContext,
  });
}
