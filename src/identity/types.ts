export type PermissionEffect = 'allow' | 'deny';
export type UserStatus = 'active' | 'disabled' | 'suspended';
export type DeviceType = 'counter' | 'backoffice' | 'owner_remote';
export type DeviceStatus = 'active' | 'revoked';
export type CredentialKind = 'password' | 'pin';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'revoked' | 'consumed';

export interface ActorContext {
  userId: string;
  username: string;
  displayName: string;
  sessionId: string;
  deviceId: string;
  deviceType: DeviceType;
  locationId: number | null;
  roles: string[];
  isRemote: boolean;
  authVersion: number;
  credentialKind: CredentialKind;
}

export interface EffectiveAccess {
  key: string;
  allowed: boolean;
  effect: PermissionEffect | 'default-deny';
  source: 'user-override' | 'role' | 'default' | 'system';
  sourceId: string | null;
  reason: string;
}

export interface AuthSession {
  sessionId: string;
  userId: string;
  deviceId: string;
  csrfToken: string;
  expiresAt: string;
  idleExpiresAt: string;
  isRemote: boolean;
  credentialKind: CredentialKind;
}

export interface IssuedSession extends AuthSession {
  sessionToken: string;
}

export interface RoutePermission {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  permission: string;
  dynamicByActionType?: boolean;
}

export interface PublicRoute {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
}

export interface PermissionDefinition {
  key: string;
  description: string;
  status: 'active' | 'reserved-future';
  remoteRestricted: boolean;
}

export type PermissionedInternalSurfaceCategory = 'read-model' | 'domain' | 'authorization-modifier';
export type NonPermissionedInternalSurfaceCategory = 'system-process' | 'development-harness' | 'public-local-break-glass';

export interface PermissionedInternalSurface {
  category: PermissionedInternalSurfaceCategory;
  surface: string;
  permission: string;
  justification: string;
}

export interface NonPermissionedInternalSurface {
  category: NonPermissionedInternalSurfaceCategory;
  surface: string;
  permission: null;
  justification: string;
}

export type InternalSurfacePermission = PermissionedInternalSurface | NonPermissionedInternalSurface;

export interface CapabilityContext {
  locationId?: number | null;
}

export interface ActionPolicyContext {
  locationId?: number | null;
  amountMinor?: number | bigint;
  backdateDays?: number;
}

export interface ActionPolicyDecision {
  /**
   * Policy-overlay outcome only. `allow` means "no policy objection"; it is not
   * permission authorization, and callers must still pass `requireCapability`.
   */
  decision: 'allow' | 'deny' | 'require-approval';
  ruleId: string | null;
  reason: string;
}

export interface AuditNetworkContext {
  remoteAddress?: string | null;
  userAgent?: string | null;
  isLoopback?: boolean | null;
  transport?: 'http' | 'https' | null;
}

export interface AuditActor {
  userId: string;
  sessionId?: string;
  deviceId?: string;
  locationId?: number | null;
  isRemote?: boolean | null;
}

export interface AuditEventInput {
  actor: ActorContext | AuditActor | null;
  action: string;
  objectType?: string;
  objectId?: string;
  outcome: 'success' | 'denied' | 'error';
  reason?: string;
  before?: unknown;
  after?: unknown;
  approvalId?: string;
  correlationId?: string;
  networkContext?: AuditNetworkContext;
}

export interface AuditEventRow {
  id: number;
  occurredAt: string;
  actorUserId: string | null;
  actorSessionId: string | null;
  actorDeviceId: string | null;
  locationId: number | null;
  isRemote: boolean | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  outcome: 'success' | 'denied' | 'error';
  reason: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  approvalId: string | null;
  correlationId: string | null;
}

export interface ApprovalRecord {
  id: string;
  actionType: string;
  status: ApprovalStatus;
  payloadHash: string;
  payloadSnapshot: Record<string, unknown>;
  payloadSummary: Record<string, unknown>;
  requesterUserId: string;
  requesterDeviceId: string;
  requesterLocationId: number | null;
  requestReason: string;
  requestedAt: string;
  expiresAt: string;
  approverUserId: string | null;
  approverDeviceId: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
  codeExpiresAt: string | null;
  wrongAttempts: number;
  consumedAt: string | null;
  consumedBy: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  revokeReason: string | null;
}

export interface ApprovalConsumeInput {
  approvalId: string;
  code?: string;
  actionType: string;
  payload: unknown;
  actor: ActorContext;
  idempotencyKey: string;
}
