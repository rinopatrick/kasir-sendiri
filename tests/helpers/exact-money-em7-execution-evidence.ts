import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXACT_MONEY_EM6_SCHEMA_VERSION } from '../../src/db/exact-money-em6-migration.ts';
import { SCHEMA_VERSION } from '../../src/db/schema.ts';
import type { ExactMoneyEm7PreconditionEvidence } from '../../src/db/exact-money-em7-migration.ts';
import { buildExactMoneySemanticSnapshot } from '../../src/lib/exact-money-semantic-snapshot.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';

interface CanonicalArtifactReference {
  readonly path: string;
  readonly sha256: string;
}

interface Em7ExecutionEvidenceSeed {
  readonly root: string;
  readonly evidence: Omit<ExactMoneyEm7PreconditionEvidence, 'em6ReportHash'>;
  readonly executionWindow: { readonly id: string; readonly startedAt: string; readonly endsAt: string };
  readonly times: { readonly backupCreatedAt: string; readonly drillVerifiedAt: string };
  readonly cleanup: () => void;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function writeCanonicalEm7Artifact(root: string, input: {
  readonly kind: string;
  readonly installationId: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly executionWindow: { readonly id: string; readonly startedAt: string; readonly endsAt: string };
  readonly backupId: string;
  readonly createdAt: string;
  readonly body: Record<string, unknown>;
}): CanonicalArtifactReference {
  const artifact = {
    formatVersion: 1,
    artifactKind: input.kind,
    installationId: input.installationId,
    schemaVersion: input.schemaVersion,
    appVersion: input.appVersion,
    executionWindow: input.executionWindow,
    backupId: input.backupId,
    createdAt: input.createdAt,
    body: input.body,
  };
  const bytes = `${JSON.stringify(artifact, null, 2)}\n`;
  const path = join(root, `${input.kind}.json`);
  writeFileSync(path, bytes, { encoding: 'utf8', flag: 'wx' });
  return { path, sha256: createHash('sha256').update(bytes, 'utf8').digest('hex') };
}


export function seedEm6CanonicalExecutionEvidence(db: DatabaseSync, installationId = 'em6-install', actor = 'em6-test', process = 'node-test', backupId = 'em6-backup', verificationId = 41): Em7ExecutionEvidenceSeed {
  return seedEm7CanonicalExecutionEvidence(db, [], installationId, actor, process, backupId, verificationId, SCHEMA_VERSION);
}

function ensureActiveOwner(db: DatabaseSync, actor: string): void {
  const existing = db.prepare('SELECT id, status FROM auth_users WHERE id=?').get(actor) as { id: string; status: string } | undefined;
  if (existing === undefined) {
    db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
      VALUES (?,?,?,'active','fixture-verifier','all',1)`).run(actor, actor, `${actor} fixture owner`);
  } else if (existing.status !== 'active') {
    throw new Error(`canonical evidence fixture actor ${actor} is not active`);
  }
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner' AND active=1").get() as { id: string } | undefined;
  if (role === undefined) throw new Error('canonical evidence fixture requires an active owner role');
  db.prepare('INSERT OR IGNORE INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run(actor, role.id, actor);
}

export function seedEm7CanonicalExecutionEvidence(db: DatabaseSync, corrections: Array<Record<string, unknown>> = [], installationId = 'em7-install', actor = 'em7-test', process = 'node-test', backupId = 'em7-backup', verificationId = 42, schemaVersion = EXACT_MONEY_EM6_SCHEMA_VERSION): Em7ExecutionEvidenceSeed {
  const root = mkdtempSync(join(tmpdir(), 'kasir-em7-preconditions-'));
  const now = Date.now();
  const startedMs = now - 90 * 60_000;
  const endsMs = now + 90 * 60_000;
  const firstProcessObservationAt = iso(now - 65 * 60_000);
  const finalProcessObservationAt = iso(now - 60 * 60_000);
  const semanticCapturedAt = iso(now - 50 * 60_000);
  const backupCreatedAt = iso(now - 40 * 60_000);
  const drillVerifiedAt = iso(now - 30 * 60_000);
  const sealedAt = iso(now - 20 * 60_000);
  const lockAcquiredAt = iso(now - 15 * 60_000);
  const executionWindow = { id: 'em7-window-test', startedAt: iso(startedMs), endsAt: iso(endsMs) };
  const appVersion = applicationVersion();
  ensureActiveOwner(db, actor);
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,?)").run(installationId);
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    backupId, installationId, backupCreatedAt, 'em0-owner', 'pre_update', 'verified', appVersion, schemaVersion,
    'pre.sqlite', '1'.repeat(64), 1, '{}', 'manifest.json', '2'.repeat(64), 'verified',
  );
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,app_version,semantic_counts_json,result)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    verificationId, backupId, drillVerifiedAt, 'em0-owner', 'restore_file_drill', 1, 1, 1, schemaVersion, appVersion, '{}', 'pass',
  );
  const common = {
    installationId,
    schemaVersion,
    appVersion,
    executionWindow,
    backupId,
    createdAt: sealedAt,
  };
  const artifact = (kind: string, body: Record<string, unknown>) => writeCanonicalEm7Artifact(root, { kind, ...common, body });
  const artifacts = {
    semanticSnapshot: artifact('semantic_snapshot', { capturedAt: semanticCapturedAt, snapshot: buildExactMoneySemanticSnapshot(db) }),
    maintenanceWindowAttestation: artifact('maintenance_window_attestation', {
      finalizedAt: sealedAt, window: executionWindow, ownerApproved: true, writerScopeComplete: true, serialIntegrationLockId: 'em7-lock-1',
      approvedBy: actor, ownerDecisionRef: 'em7-owner-decision-test',
    }),
    stoppedProcessList: artifact('stopped_process_list', {
      firstObservedAt: firstProcessObservationAt, finalObservedAt: finalProcessObservationAt, idleObservationSeconds: 300,
      writerInventoryComplete: true, remainingWriterCount: 0, remainingWriters: [],
    }),
    twoProcessWriterRehearsal: artifact('two_process_writer_rehearsal', {
      rehearsalCompletedAt: iso(now - 55 * 60_000), result: 'pass', singleWriterEnforced: true, secondWriterDenied: true,
    }),
    continuityProcedure: artifact('continuity_procedure', {
      finalizedAt: sealedAt, restoreOnlyRollback: true, reverseSqlRollback: false, continuityReplayRequired: true,
    }),
    ownerDowntimeAcceptance: artifact('owner_downtime_acceptance', {
      acceptedAt: sealedAt, acceptedBy: actor, ownerAccepted: true, window: executionWindow, decisionRef: 'em7-owner-decision-test',
    }),
    serialIntegrationLock: artifact('serial_integration_lock', {
      acquiredAt: lockAcquiredAt, lockId: 'em7-lock-1', lockOwnerProcess: process, migrationActor: actor, singleWriter: true, windowId: executionWindow.id,
    }),
    ...(corrections.length === 0 ? {} : {
      saleSplitOwnerCorrections: artifact('sale_split_owner_corrections', { decidedAt: sealedAt, corrections }),
    }),
  };
  return {
    root,
    executionWindow,
    times: { backupCreatedAt, drillVerifiedAt },
    evidence: {
      verifiedBackupId: backupId,
      restoreDrillVerificationId: verificationId,
      executionWindow,
      artifacts,
    },
    cleanup: () => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }),
  };
}

