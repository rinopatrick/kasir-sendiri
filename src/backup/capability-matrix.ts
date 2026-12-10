import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { isBackupServiceActor, type BackupServiceActorId } from './service-actor.ts';

export type BackupCapability =
  | 'automatic_create' | 'manual_create' | 'read_metadata' | 'verify' | 'drill'
  | 'copy_tracked_local' | 'write_approved_encrypted_copy' | 'retention_hold'
  | 'export_bytes' | 'restore' | 'remote_restore' | 'retire_package';

export class BackupCapabilityError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function fail(code: string, message: string): never {
  throw new BackupCapabilityError(code, message);
}

const BACKUP_CAPABILITIES: readonly BackupCapability[] = Object.freeze([
  'automatic_create', 'manual_create', 'read_metadata', 'verify', 'drill',
  'copy_tracked_local', 'write_approved_encrypted_copy', 'retention_hold',
  'export_bytes', 'restore', 'remote_restore', 'retire_package',
]);

const SERVICE_CAPABILITIES: Readonly<Record<BackupServiceActorId, ReadonlySet<BackupCapability>>> = Object.freeze({
  'backup.scheduler': new Set<BackupCapability>(['automatic_create']),
  'backup.verifier': new Set<BackupCapability>(['read_metadata', 'verify', 'drill']),
});

const HUMAN_PERMISSION_BY_CAPABILITY = {
  manual_create: 'backup.create',
  read_metadata: 'backup.read',
  verify: 'backup.verify',
  drill: 'backup.drill',
  copy_tracked_local: 'backup.copy',
  write_approved_encrypted_copy: 'backup.copy',
  retention_hold: 'backup.retention_hold',
  restore: 'backup.restore',
  retire_package: 'backup.retire',
} as const;

const LOCAL_ONLY_CAPABILITIES: ReadonlySet<BackupCapability> = new Set<BackupCapability>([
  'drill',
  'copy_tracked_local',
  'write_approved_encrypted_copy',
  'restore',
  'retire_package',
]);

function assertKnownCapability(capability: BackupCapability): void {
  if (!(BACKUP_CAPABILITIES as readonly string[]).includes(capability)) {
    fail('unknown_backup_capability', `unknown backup capability: ${String(capability)}`);
  }
}

function hasOwnerRole(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare(`
    SELECT 1 AS found
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner' AND r.active = 1
  `).get(actor.userId) !== undefined;
}

function assertApprovedDestination(
  db: DatabaseSync,
  context: { approvedDestinationId?: string; operation?: string },
): void {
  const destinationId = context.approvedDestinationId;
  if (typeof destinationId !== 'string' || destinationId.trim().length === 0) {
    fail('approved_destination_required', 'an approved destination id is required for writing approved encrypted backup copies');
  }
  const row = db.prepare(`
    SELECT active, owner_approved, retired_at
    FROM backup_copy_destinations
    WHERE id = ?
  `).get(destinationId) as { active: number; owner_approved: number; retired_at: string | null } | undefined;
  if (!row || row.active !== 1 || row.owner_approved !== 1 || row.retired_at !== null) {
    fail('destination_not_owner_approved', `approved destination ${destinationId} is not registered, active, owner-approved, and unretired`);
  }
}

function assertHumanBackupCapability(
  db: DatabaseSync,
  actor: ActorContext,
  capability: BackupCapability,
  context: { approvedDestinationId?: string; operation?: string },
): void {
  if (capability === 'remote_restore') {
    fail('remote_restore_rejected', 'remote restore is rejected in V1; no approval can substitute for the missing structural capability');
  }
  if (capability === 'export_bytes') {
    fail('backup_export_not_implemented', 'backup_export_not_implemented: backup byte export remains reserved-future and has no route or implementation in this substrate');
  }
  if (capability === 'automatic_create') {
    fail('automatic_create_service_only', 'automatic backup creation is service-only; humans use the explicit manual backup surface');
  }
  if (actor.isRemote && LOCAL_ONLY_CAPABILITIES.has(capability)) {
    fail('local_only_capability', `backup capability ${capability} is local-only and cannot be used by a remote actor`);
  }

  const permission = HUMAN_PERMISSION_BY_CAPABILITY[capability as keyof typeof HUMAN_PERMISSION_BY_CAPABILITY];
  if (permission === undefined) fail('unknown_backup_capability', `unknown backup capability: ${String(capability)}`);
  const access = requireCapability(db, actor, permission, { locationId: null });
  if (!access.allowed) fail('permission_denied', `${permission}: ${access.reason}`);
  if ((capability === 'retention_hold' || capability === 'retire_package') && !hasOwnerRole(db, actor)) {
    fail('owner_required', `backup capability ${capability} is owner-only even when the exact permission is delegated`);
  }
  if (capability === 'write_approved_encrypted_copy') assertApprovedDestination(db, context);
}

export function assertBackupCapability(
  db: DatabaseSync,
  actor: ActorContext,
  capability: BackupCapability,
  context: { approvedDestinationId?: string; operation?: string } = {},
): void {
  assertKnownCapability(capability);
  if (capability === 'write_approved_encrypted_copy') {
    fail('approved_encrypted_copy_not_implemented', 'approved_encrypted_copy_not_implemented: encrypted copy orchestration has no production consumer in this substrate');
  }
  if (capability === 'retention_hold') {
    fail('backup_retention_hold_not_implemented', 'backup_retention_hold_not_implemented: retention/investigation hold has no production consumer in this substrate');
  }
  const serviceActorMarker = (actor as ActorContext & { serviceActorId?: unknown }).serviceActorId;
  if (serviceActorMarker !== undefined) {
    if (!isBackupServiceActor(actor)) {
      fail('invalid_service_actor', `invalid service actor representation: ${String(serviceActorMarker)}`);
    }
    if (!SERVICE_CAPABILITIES[actor.serviceActorId].has(capability)) {
      fail('service_actor_capability_denied', `service actor ${actor.serviceActorId} cannot use backup capability ${capability}`);
    }
    return;
  }
  assertHumanBackupCapability(db, actor, capability, context);
}
