import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { PERMISSION_KEYS } from '../identity/permission-registry.ts';
import type { ActorContext, AuditNetworkContext } from '../identity/types.ts';

const AUTHENTICATED_DENIAL_WINDOW_MS = 60_000;
const AUTHENTICATED_DENIAL_MAX_PER_PERMISSION = 4;
const AUTHENTICATED_DENIAL_MAX_PER_ACTOR = 64;
const UNREGISTERED_PERMISSION_BUCKET = '(unregistered-permission)';
const PERMISSION_KEY_SET = new Set(PERMISSION_KEYS);

interface AuthenticatedDenialWindow {
  startedAt: number;
  audited: number;
  suppressed: number;
  auditedByPermission: Map<string, number>;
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
 * window shared by all per-key counters, so expiring or evicting an actor
 * cannot re-arm a key inside the same window. Four rows are emitted per
 * permission key, subject to a sixty-four-row actor backstop.
 *
 * Suppressed denials increment one actor-wide carry-over counter. The next
 * emitted row for that actor reports and clears the count even when that row
 * is for a different permission; this keeps accounting complete without
 * storing unbounded per-key spam. A window carrying a non-zero count is
 * retained until a later row can carry it, while zero-count expired windows
 * are evicted only after their window has ended.
 */
function createAuthenticatedDenialLimiter(): AuthenticatedDenialLimiter {
  const windows = new Map<string, AuthenticatedDenialWindow>();
  return (actorUserId, permissionKey) => {
    const now = Date.now();
    for (const [key, state] of windows) {
      if (now - state.startedAt >= AUTHENTICATED_DENIAL_WINDOW_MS && state.suppressed === 0) windows.delete(key);
    }

    let state = windows.get(actorUserId);
    if (state === undefined || now - state.startedAt >= AUTHENTICATED_DENIAL_WINDOW_MS) {
      state = {
        startedAt: now,
        audited: 0,
        suppressed: state?.suppressed ?? 0,
        auditedByPermission: new Map(),
      };
      windows.set(actorUserId, state);
    }

    const permissionBucket = boundedPermissionBucket(permissionKey);
    const auditedForPermission = state.auditedByPermission.get(permissionBucket) ?? 0;
    if (state.audited >= AUTHENTICATED_DENIAL_MAX_PER_ACTOR || auditedForPermission >= AUTHENTICATED_DENIAL_MAX_PER_PERMISSION) {
      state.suppressed += 1;
      return { write: false, suppressed: 0 };
    }

    state.audited += 1;
    state.auditedByPermission.set(permissionBucket, auditedForPermission + 1);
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
