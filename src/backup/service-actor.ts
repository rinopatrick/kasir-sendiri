import type { ActorContext } from '../identity/types.ts';

export type BackupServiceActorId = 'backup.scheduler' | 'backup.verifier';

export interface BackupServiceActor extends ActorContext {
  serviceActorId: BackupServiceActorId;
}

const BACKUP_SERVICE_ACTOR_IDS: readonly BackupServiceActorId[] = Object.freeze(['backup.scheduler', 'backup.verifier']);

function isKnownBackupServiceActorId(id: unknown): id is BackupServiceActorId {
  return typeof id === 'string' && (BACKUP_SERVICE_ACTOR_IDS as readonly string[]).includes(id);
}

export function backupServiceActor(id: BackupServiceActorId): BackupServiceActor {
  if (!isKnownBackupServiceActorId(id)) throw new TypeError(`unknown backup service actor: ${String(id)}`);
  return Object.freeze({
    userId: `service:${id}`,
    username: id,
    displayName: id,
    sessionId: `service:${id}`,
    deviceId: 'service-local',
    deviceType: 'backoffice',
    locationId: null,
    roles: Object.freeze([]) as unknown as string[],
    isRemote: false,
    authVersion: 0,
    credentialKind: 'password',
    serviceActorId: id,
  });
}

export function isBackupServiceActor(actor: ActorContext): actor is BackupServiceActor {
  const candidate = actor as ActorContext & { serviceActorId?: unknown };
  if (!isKnownBackupServiceActorId(candidate.serviceActorId)) return false;
  const id = candidate.serviceActorId;
  return candidate.userId === `service:${id}`
    && candidate.username === id
    && candidate.displayName === id
    && candidate.sessionId === `service:${id}`
    && candidate.deviceId === 'service-local'
    && candidate.deviceType === 'backoffice'
    && candidate.locationId === null
    && Array.isArray(candidate.roles)
    && candidate.roles.length === 0
    && candidate.isRemote === false
    && candidate.authVersion === 0
    && candidate.credentialKind === 'password';
}
