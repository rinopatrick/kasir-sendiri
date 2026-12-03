export type PermissionEffect = 'allow' | 'deny';
export type UserStatus = 'active' | 'disabled' | 'suspended';
export type DeviceType = 'counter' | 'backoffice' | 'owner_remote';
export type DeviceStatus = 'active' | 'revoked';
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

export interface InternalSurfacePermission {
  surface: string;
  permission: string;
  justification: string;
}

export interface CapabilityContext {
  locationId?: number | null;
}

export interface ActionPolicyContext {
  locationId?: number | null;
  amountMinor?: number;
}

export interface ActionPolicyDecision {
  decision: 'allow' | 'deny' | 'require-approval';
  ruleId: string | null;
  reason: string;
}

export interface AuditEventInput {
  actor: ActorContext | null;
  action: string;
  objectType?: string;
  objectId?: string;
  outcome: 'success' | 'denied' | 'error';
  reason?: string;
  before?: unknown;
  after?: unknown;
  approvalId?: string;
  correlationId?: string;
}

export interface AuditEventRow {
  id: number;
  occurredAt: string;
  actorUserId: string | null;
  actorDeviceId: string | null;
  locationId: number | null;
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
  payloadSummary: Record<string, unknown>;
  requesterUserId: string;
  requestedAt: string;
  expiresAt: string;
  approverUserId: string | null;
  wrongAttempts: number;
  consumedAt: string | null;
}

export interface ApprovalConsumeInput {
  approvalId: string;
  code?: string;
  actionType: string;
  payload: unknown;
  actor: ActorContext;
  idempotencyKey: string;
}
