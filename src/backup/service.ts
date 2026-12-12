import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { databaseSchemaVersion, isBackupAwareSchemaVersion } from '../runtime/schema-contract.ts';
import { withSqliteBusyRetry } from '../db/durability.ts';
import { assertBackupCapability, type BackupCapability } from './capability-matrix.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import { canonicalExistingLocalPath as sharedCanonicalExistingLocalPath, prepareContainedDirectory as sharedPrepareContainedDirectory, type LocalPathFailure } from '../lib/local-paths.ts';
import type { ActorContext } from '../identity/types.ts';
import { continuityActivationReleaseBlocker, markContinuityActivationReleased } from './continuity.ts';

export class BackupError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface BackupRecord {
  id: string;
  installationId: string;
  backupSequence: number;
  createdAt: string;
  createdByUserId: string | null;
  kind: string;
  status: string;
  appVersion: string;
  schemaVersion: number;
  snapshotPath: string;
  snapshotSha256: string;
  snapshotBytes: number;
  manifestJson: string;
  manifestPath: string;
  manifestSha256: string;
  authenticityStatus: string;
  retentionClass: string;
}

export interface BackupCopy {
  id: string;
  backupId: string;
  createdAt: string;
  createdByUserId: string | null;
  copyPath: string;
  manifestPath: string;
  sha256: string;
  bytes: number;
  copyKind: 'local_working';
  status: string;
}

export interface VerificationResult {
  backupId: string;
  copyId?: string | null;
  kind: 'snapshot' | 'restore_file_drill';
  result: 'pass' | 'fail' | 'blocked';
  reason: string | null;
  hashMatch: boolean | null;
  bytesMatch: boolean | null;
  integrityOk: boolean | null;
  foreignKeyOk: boolean | null;
  installationMatch: boolean | null;
  schemaVersion: number | null;
  appVersion: string | null;
  semanticCounts: Record<string, number>;
}

export interface RestoreIncarnation {
  id: string;
  installationId: string;
  backupId: string;
  incidentId: string;
  status: string;
  continuityMode: 'fail_closed';
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
function sqlitePathLiteral(path: string): string {
  if (path.includes('\0')) fail('invalid_backup_path', 'backup path must not contain NUL');
  return `'${path.replace(/'/g, "''")}'`;
}
export function createSqliteSnapshotFile(db: DatabaseSync, snapshotPath: string): Uint8Array {
  try {
    writeFileSync(snapshotPath, new Uint8Array(), { flag: 'wx', mode: 0o600 });
    db.exec(`VACUUM INTO ${sqlitePathLiteral(snapshotPath)}`);
    return readFileSync(snapshotPath);
  } catch (error) {
    rmSync(snapshotPath, { force: true });
    throw error;
  }
}
function nowIso(): string {
  return new Date().toISOString();
}
function fail(code: string, message: string): never {
  throw new BackupError(code, message);
}
function writeBackupAuditEvent(db: DatabaseSync, event: Parameters<typeof writeAuditEvent>[1]): number {
  if (db.isTransaction) return writeAuditEvent(db, event);
  return withSqliteBusyRetry(() => writeAuditEvent(db, event));
}

type BackupServicePermission = 'backup.create' | 'backup.read' | 'backup.verify' | 'backup.copy' | 'backup.drill' | 'backup.restore';

const BACKUP_CAPABILITY_BY_PERMISSION: Readonly<Record<BackupServicePermission, BackupCapability>> = Object.freeze({
  'backup.create': 'manual_create',
  'backup.read': 'read_metadata',
  'backup.verify': 'verify',
  'backup.copy': 'copy_tracked_local',
  'backup.drill': 'drill',
  'backup.restore': 'restore',
});

function authorizeCapability(db: DatabaseSync, actor: ActorContext, capability: BackupCapability, action: string): void {
  try {
    assertBackupCapability(db, actor, capability);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    writeBackupAuditEvent(db, { actor, action, outcome: 'denied', reason });
    fail('permission_denied', reason);
  }
}

function authorize(db: DatabaseSync, actor: ActorContext, permission: BackupServicePermission, action: string): void {
  authorizeCapability(db, actor, BACKUP_CAPABILITY_BY_PERMISSION[permission], action);
}
function installationId(db: DatabaseSync): string {
  const row = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (row) return row.installation_id;
  const id = randomUUID();
  const insertIdentity = (): void => {
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(id);
  };
  if (db.isTransaction) insertIdentity();
  else withSqliteBusyRetry(insertIdentity);
  return id;
}
function mapBackup(row: Record<string, unknown>): BackupRecord {
  return {
    id: String(row.id), installationId: String(row.installation_id), backupSequence: Number(row.backup_sequence ?? 0), createdAt: String(row.created_at),
    createdByUserId: row.created_by_user_id === null ? null : String(row.created_by_user_id), kind: String(row.kind), status: String(row.status),
    appVersion: String(row.app_version), schemaVersion: Number(row.schema_version), snapshotPath: String(row.snapshot_path),
    snapshotSha256: String(row.snapshot_sha256), snapshotBytes: Number(row.snapshot_bytes), manifestJson: String(row.manifest_json), manifestPath: String(row.manifest_path),
    manifestSha256: String(row.manifest_sha256), authenticityStatus: String(row.authenticity_status), retentionClass: String(row.retention_class),
  };
}
function getBackup(db: DatabaseSync, id: string): BackupRecord {
  const row = db.prepare('SELECT * FROM backup_inventory WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!row) fail('backup_not_found', `backup not found: ${id}`);
  return mapBackup(row);
}
function insertVerification(db: DatabaseSync, actor: ActorContext, result: VerificationResult): void {
  db.prepare(`INSERT INTO backup_verifications(
    backup_id,copy_id,verified_at,actor_user_id,verification_kind,hash_match,bytes_match,integrity_ok,foreign_key_ok,installation_match,schema_version,app_version,semantic_counts_json,result,reason
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    result.backupId, result.copyId ?? null, nowIso(), actor.userId, result.kind, result.hashMatch === null ? null : Number(result.hashMatch),
    result.bytesMatch === null ? null : Number(result.bytesMatch), result.integrityOk === null ? null : Number(result.integrityOk),
    result.foreignKeyOk === null ? null : Number(result.foreignKeyOk), result.installationMatch === null ? null : Number(result.installationMatch),
    result.schemaVersion, result.appVersion, JSON.stringify(result.semanticCounts), result.result, result.reason,
  );
}

function withEvidenceTransaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  return withSqliteBusyRetry(() => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });
}

export function createLocalBackup(db: DatabaseSync, actor: ActorContext, options: { backupRoot: string; kind?: string; appVersion: string }): BackupRecord {
  const kind = options.kind ?? 'manual';
  if (!['manual', 'scheduled', 'pre_update', 'pre_restore', 'drill'].includes(kind)) fail('invalid_backup_kind', `invalid backup kind: ${kind}`);
  authorizeCapability(db, actor, kind === 'scheduled' ? 'automatic_create' : 'manual_create', 'backup.create');
  const id = randomUUID();
  const installId = installationId(db);
  const createdAt = nowIso();
  const directory = prepareContainedDirectory(options.backupRoot, installId);
  const snapshotPath = join(directory, `${id}.sqlite`);
  const manifestPath = join(directory, `${id}.manifest.json`);
  try {
    const backupSchemaVersion = databaseSchemaVersion(db);
    if (!isBackupAwareSchemaVersion(backupSchemaVersion)) fail('unsupported_backup_schema', `backup schema ${backupSchemaVersion} is neither the base production schema nor a recognized exact-money lane schema`);
    const bytes = createSqliteSnapshotFile(db, snapshotPath);
    const snapshotSha256 = sha256(bytes);
    const manifest = {
      formatVersion: 1, backupId: id, installationId: installId, createdAt, kind,
      appVersion: options.appVersion, schemaVersion: backupSchemaVersion, snapshotSha256, snapshotBytes: bytes.length,
    };
    const manifestJson = canonicalJson(manifest);
    const manifestSha256 = canonicalPayloadHash(manifest);
    writeFileSync(manifestPath, manifestJson, { flag: 'wx', mode: 0o600, encoding: 'utf8' });
    return withEvidenceTransaction(db, () => {
      db.prepare(`INSERT INTO backup_inventory(
        id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, installId, createdAt, actor.userId, kind, 'created', options.appVersion, backupSchemaVersion, snapshotPath, snapshotSha256, bytes.length, manifestJson, manifestPath, manifestSha256, 'unverified', 'interval',
      );
      const backup = getBackup(db, id);
      writeBackupAuditEvent(db, { actor, action: 'backup.create', objectType: 'backup', objectId: id, outcome: 'success', after: { kind, snapshotSha256, snapshotBytes: bytes.length, authenticityStatus: 'unverified' } });
      return backup;
    });
  } catch (error) {
    rmSync(snapshotPath, { force: true });
    rmSync(manifestPath, { force: true });
    throw error;
  }
}

export function listBackups(db: DatabaseSync, actor: ActorContext): BackupRecord[] {
  authorize(db, actor, 'backup.read', 'backup.read');
  const rows = db.prepare('SELECT * FROM backup_inventory ORDER BY created_at DESC, id DESC').all() as Array<Record<string, unknown>>;
  writeBackupAuditEvent(db, { actor, action: 'backup.read', outcome: 'success', after: { count: rows.length } });
  return rows.map(mapBackup);
}

export function verifyBackupSnapshot(db: DatabaseSync, actor: ActorContext, backupId: string): VerificationResult {
  authorize(db, actor, 'backup.verify', 'backup.verify');
  const backup = getBackup(db, backupId);
  let result: VerificationResult;
  try {
    const bytes = readFileSync(canonicalExistingLocalPath(backup.snapshotPath));
    const hashMatch = sha256(bytes) === backup.snapshotSha256;
    const bytesMatch = bytes.length === backup.snapshotBytes;
    result = {
      backupId, kind: 'snapshot', result: hashMatch && bytesMatch ? 'pass' : 'fail', reason: hashMatch && bytesMatch ? null : 'snapshot hash or byte size mismatch',
      hashMatch, bytesMatch, integrityOk: null, foreignKeyOk: null, installationMatch: null, schemaVersion: backup.schemaVersion, appVersion: backup.appVersion, semanticCounts: {},
    };
  } catch (error) {
    result = { backupId, kind: 'snapshot', result: 'fail', reason: error instanceof Error ? error.message : String(error), hashMatch: false, bytesMatch: false, integrityOk: null, foreignKeyOk: null, installationMatch: null, schemaVersion: backup.schemaVersion, appVersion: backup.appVersion, semanticCounts: {} };
  }
  withEvidenceTransaction(db, () => {
    insertVerification(db, actor, result);
    writeBackupAuditEvent(db, { actor, action: 'backup.verify', objectType: 'backup', objectId: backupId, outcome: 'success', after: { result: result.result, reason: result.reason } });
  });
  return result;
}

export function assertBackupCompatibility(
  manifest: { formatVersion: number; schemaVersion: number; appVersion: string },
  current: { schemaVersion: number; appVersion: string },
): void {
  if (manifest.formatVersion !== 1) fail('unsupported_backup_format', `unsupported backup format: ${manifest.formatVersion}`);
  if (manifest.schemaVersion > current.schemaVersion) fail('schema_newer_than_app', `backup schema ${manifest.schemaVersion} is newer than supported ${current.schemaVersion}`);
  if (manifest.schemaVersion !== current.schemaVersion) fail('schema_migration_untested', 'restore requires the same schema version; forward migration is not tested in V1');
  if (manifest.appVersion !== current.appVersion) fail('app_version_mismatch', 'restore requires the same app version in V1');
}

function failedDrill(db: DatabaseSync, actor: ActorContext, backup: BackupRecord, reason: string, installationMatch: boolean | null, detail: Partial<VerificationResult> = {}): never {
  withEvidenceTransaction(db, () => {
    insertVerification(db, actor, {
      backupId: backup.id, kind: 'restore_file_drill', result: 'fail', reason, hashMatch: null, bytesMatch: null,
      integrityOk: null, foreignKeyOk: null, installationMatch, schemaVersion: backup.schemaVersion, appVersion: backup.appVersion, semanticCounts: {}, ...detail,
    });
    writeBackupAuditEvent(db, { actor, action: 'backup.drill', objectType: 'backup', objectId: backup.id, outcome: 'error', reason });
  });
  fail('drill_failed', reason);
}

export function runRestoreFileDrill(
  db: DatabaseSync,
  actor: ActorContext,
  backupId: string,
  options: { scratchRoot: string; appVersion: string },
): VerificationResult {
  authorize(db, actor, 'backup.drill', 'backup.drill');
  const backup = getBackup(db, backupId);
  const appVersion = options.appVersion;
  const currentInstallation = installationId(db);
  const installationMatch = backup.installationId === currentInstallation;
  if (!installationMatch) failedDrill(db, actor, backup, 'installation mismatch: backup belongs to a different installation', false);
  let manifest: { formatVersion: number; schemaVersion: number; appVersion: string };
  try {
    if (sha256Text(backup.manifestJson) !== backup.manifestSha256) fail('manifest_hash_mismatch', 'backup manifest hash mismatch; metadata may have been modified');
    if (readFileSync(canonicalExistingLocalPath(backup.manifestPath), 'utf8') !== backup.manifestJson) fail('manifest_file_mismatch', 'backup manifest file does not match inventory metadata');
    manifest = JSON.parse(backup.manifestJson) as typeof manifest;
    if (manifest.formatVersion === 2) {
      failedDrill(db, actor, backup, 'protected manifest v2 requires the protected restore drill harness; legacy plaintext drill is refused', true);
    }
    assertBackupCompatibility(manifest, { schemaVersion: databaseSchemaVersion(db), appVersion });
  } catch (error) {
    if (error instanceof BackupError && error.code === 'drill_failed') throw error;
    failedDrill(db, actor, backup, error instanceof Error ? error.message : String(error), true);
  }
  const scratchDir = prepareContainedDirectory(options.scratchRoot, `drill-${randomUUID()}`);
  const scratchPath = join(scratchDir, 'candidate.sqlite');
  let sourceHashMatch = false;
  let sourceBytesMatch = false;
  try {
    const sourceBytes = readFileSync(canonicalExistingLocalPath(backup.snapshotPath));
    sourceHashMatch = sha256(sourceBytes) === backup.snapshotSha256;
    sourceBytesMatch = sourceBytes.length === backup.snapshotBytes;
    if (!sourceHashMatch || !sourceBytesMatch) {
      failedDrill(db, actor, backup, 'snapshot hash or byte size mismatch before scratch copy', true, { hashMatch: sourceHashMatch, bytesMatch: sourceBytesMatch });
    }
    writeFileSync(scratchPath, sourceBytes, { flag: 'wx', mode: 0o600 });
    const scratch = new DatabaseSync(scratchPath);
    try {
      const actualVersion = Number((scratch.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
      if (actualVersion !== backup.schemaVersion) failedDrill(db, actor, backup, `snapshot schema ${actualVersion} does not match manifest schema ${backup.schemaVersion}`, true);
      const integrity = String((scratch.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check) === 'ok';
      const foreignKeys = scratch.prepare('PRAGMA foreign_key_check').all().length === 0;
      const count = (table: string): number => Number((scratch.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
      const semanticCounts = {
        users: count('auth_users'), items: count('items'), movements: count('movements'), auditEvents: count('audit_events'), installationIdentityRows: count('installation_identity'),
      };
      const scratchInstallation = scratch.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
      const pass = integrity && foreignKeys && semanticCounts.installationIdentityRows === 1 && scratchInstallation?.installation_id === backup.installationId;
      const result: VerificationResult = {
        backupId, kind: 'restore_file_drill', result: pass ? 'pass' : 'fail', reason: pass ? null : 'integrity, foreign-key, or installation identity semantic check failed',
        hashMatch: sourceHashMatch, bytesMatch: sourceBytesMatch, integrityOk: integrity, foreignKeyOk: foreignKeys, installationMatch: true, schemaVersion: actualVersion, appVersion, semanticCounts,
      };
      withEvidenceTransaction(db, () => {
        insertVerification(db, actor, result);
        writeBackupAuditEvent(db, { actor, action: 'backup.drill', objectType: 'backup', objectId: backupId, outcome: 'success', after: { result: result.result, semanticCounts } });
      });
      return result;
    } finally {
      scratch.close();
    }
  } catch (error) {
    if (error instanceof BackupError) throw error;
    failedDrill(db, actor, backup, error instanceof Error ? error.message : String(error), true);
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }
}

function isOwner(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare(`SELECT 1 AS found FROM auth_user_roles ur JOIN auth_roles r ON r.id=ur.role_id WHERE ur.user_id=? AND r.key='owner' AND r.active=1`).get(actor.userId) !== undefined;
}

export function prepareRestoreIncarnation(
  db: DatabaseSync,
  actor: ActorContext,
  input: { backupId: string; incidentId: string; ownerRiskAcceptance?: { reason: string; witness: string } },
): RestoreIncarnation {
  authorize(db, actor, 'backup.restore', 'backup.restore_prepare');
  if (!isOwner(db, actor)) {
    writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: input.backupId, outcome: 'denied', reason: 'restore preparation is owner-only in V1' });
    fail('owner_required', 'restore preparation is owner-only in V1');
  }
  const backup = getBackup(db, input.backupId);
  if (backup.installationId !== installationId(db)) fail('installation_mismatch', 'installation mismatch: restore preparation refused');
  const currentBytes = readFileSync(canonicalExistingLocalPath(backup.snapshotPath));
  if (sha256(currentBytes) !== backup.snapshotSha256 || currentBytes.length !== backup.snapshotBytes) {
    writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: backup.id, outcome: 'denied', reason: 'current backup bytes no longer match inventory hash or byte size' });
    fail('backup_hash_mismatch', 'current backup bytes no longer match inventory hash or byte size');
  }
  if (sha256Text(backup.manifestJson) !== backup.manifestSha256 || readFileSync(canonicalExistingLocalPath(backup.manifestPath), 'utf8') !== backup.manifestJson) {
    writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: backup.id, outcome: 'denied', reason: 'backup manifest metadata or artifact no longer matches' });
    fail('manifest_mismatch', 'backup manifest metadata or artifact no longer matches');
  }
  let manifestFormatVersion: number | null = null;
  try {
    const parsed = JSON.parse(backup.manifestJson) as { formatVersion?: unknown };
    manifestFormatVersion = typeof parsed.formatVersion === 'number' ? parsed.formatVersion : null;
  } catch {
    manifestFormatVersion = null;
  }
  if (manifestFormatVersion === 2) {
    const authenticityProof = db.prepare(`SELECT 1 AS found FROM backup_protected_verifications
      WHERE backup_id=? AND verification_kind='catalog_anchor' AND result='pass'
        AND payload_hash_match=1 AND manifest_hash_match=1 AND signature_valid=1 AND catalog_anchor_valid=1
      ORDER BY verified_at DESC LIMIT 1`).get(backup.id);
    const protectedDrillProof = db.prepare(`SELECT 1 AS found FROM backup_protected_verifications
      WHERE backup_id=? AND verification_kind='restore_file_drill' AND result='pass'
      ORDER BY verified_at DESC LIMIT 1`).get(backup.id);
    if (backup.authenticityStatus !== 'verified' || !authenticityProof || !protectedDrillProof) {
      const reason = 'protected manifest v2 requires verified catalog-anchored authenticity and a passing protected restore drill before restore preparation';
      writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: backup.id, outcome: 'denied', reason });
      fail('protected_drill_required', reason);
    }
  }
  const passingDrill = db.prepare("SELECT 1 AS found FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' AND result='pass' ORDER BY id DESC LIMIT 1").get(backup.id);
  if (!passingDrill) {
    writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: backup.id, outcome: 'denied', reason: 'no passing non-production restore-file drill verification exists' });
    fail('drill_required', 'a passing non-production restore-file drill verification is required before restore preparation');
  }
  if (backup.authenticityStatus === 'failed') {
    writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: backup.id, outcome: 'denied', reason: 'authenticity/provenance previously failed and cannot be overridden' });
    fail('authenticity_failed', 'authenticity/provenance failed; restore preparation is refused');
  }
  if (backup.authenticityStatus !== 'verified' && backup.authenticityStatus !== 'risk_accepted') {
    const acceptance = input.ownerRiskAcceptance;
    if (!acceptance || acceptance.reason.trim().length < 10 || acceptance.witness.trim().length === 0) {
      writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'backup', objectId: backup.id, outcome: 'denied', reason: 'authenticity/provenance is unverified and no explicit owner-written risk acceptance was supplied' });
      fail('authenticity_unverified', 'authenticity/provenance is unverified; explicit owner-written incident risk acceptance is required');
    }
  }
  if (!input.incidentId || input.incidentId.trim().length < 3) fail('incident_required', 'incident id is required');
  const id = randomUUID();
  const createdAt = nowIso();
  withEvidenceTransaction(db, () => {
    db.prepare(`INSERT INTO restore_incarnations(id,installation_id,backup_id,incident_id,status,continuity_mode,owner_risk_acceptance_json,created_at,created_by_user_id)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      id, backup.installationId, backup.id, input.incidentId, 'continuity_required', 'fail_closed', input.ownerRiskAcceptance ? JSON.stringify(input.ownerRiskAcceptance) : null, createdAt, actor.userId,
    );
    for (const marker of ['restore_gate', 'security_reconciliation', 'replay_suppression', 'activation']) {
      db.prepare('INSERT INTO continuity_markers(id,incarnation_id,marker_type,state,reason,created_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), id, marker, 'pending', 'continuity required before any production activation', createdAt);
    }
    writeBackupAuditEvent(db, { actor, action: 'backup.restore_prepare', objectType: 'restore_incarnation', objectId: id, outcome: 'success', after: { backupId: backup.id, incidentId: input.incidentId, continuityMode: 'fail_closed', ownerRiskAcceptanceSupplied: Boolean(input.ownerRiskAcceptance) } });
  });
  return { id, installationId: backup.installationId, backupId: backup.id, incidentId: input.incidentId, status: 'continuity_required', continuityMode: 'fail_closed' };
}

export function releaseContinuityMarker(db: DatabaseSync, actor: ActorContext, incarnationId: string, markerType: 'restore_gate' | 'security_reconciliation' | 'replay_suppression' | 'activation'): void {
  authorize(db, actor, 'backup.restore', 'backup.continuity_release');
  if (!isOwner(db, actor)) fail('owner_required', 'continuity release is owner-only in V1');
  if (markerType === 'activation') {
    const blocker = continuityActivationReleaseBlocker(db, incarnationId);
    if (blocker !== null) {
      writeBackupAuditEvent(db, { actor, action: 'backup.continuity_release', objectType: 'restore_incarnation', objectId: incarnationId, outcome: 'denied', reason: blocker });
      fail('activation_not_ready', `activation release is blocked: ${blocker}`);
    }
  }
  const row = db.prepare('SELECT id,state FROM continuity_markers WHERE incarnation_id=? AND marker_type=?').get(incarnationId, markerType) as { id: string; state: string } | undefined;
  if (!row) fail('marker_not_found', `continuity marker not found: ${markerType}`);
  if (row.state !== 'pending') fail('marker_not_pending', `continuity marker ${markerType} is ${row.state}`);
  withEvidenceTransaction(db, () => {
    db.prepare('UPDATE continuity_markers SET state=?,released_at=?,released_by_user_id=? WHERE id=?').run('released', nowIso(), actor.userId, row.id);
    if (markerType === 'activation') markContinuityActivationReleased(db, actor, incarnationId);
    writeBackupAuditEvent(db, { actor, action: 'backup.continuity_release', objectType: 'restore_incarnation', objectId: incarnationId, outcome: 'success', after: { markerType, state: 'released' } });
  });
}

function mapCopy(row: Record<string, unknown>): BackupCopy {
  return {
    id: String(row.id), backupId: String(row.backup_id), createdAt: String(row.created_at),
    createdByUserId: row.created_by_user_id === null ? null : String(row.created_by_user_id), copyPath: String(row.copy_path), manifestPath: String(row.manifest_path),
    sha256: String(row.sha256), bytes: Number(row.bytes), copyKind: 'local_working', status: String(row.status),
  };
}

const backupPathFailure: LocalPathFailure = (code, message) => fail(code, message);
const backupPathOptions = { noun: 'backup', invalidCode: 'invalid_backup_path', fail: backupPathFailure };

function canonicalExistingLocalPath(path: string): string {
  return sharedCanonicalExistingLocalPath(path, backupPathOptions);
}

function prepareContainedDirectory(rootInput: string, childSegment: string): string {
  return sharedPrepareContainedDirectory(rootInput, childSegment, backupPathOptions);
}

function isSqliteVolatileArtifactPath(path: string): boolean {
  const normalized = path.replace(/\\/g, '/').toLowerCase();
  return normalized.endsWith('-wal')
    || normalized.endsWith('-shm')
    || normalized.endsWith('-journal')
    || normalized.endsWith('.process-lock.sqlite')
    || normalized.endsWith('.process-lock.sqlite-wal')
    || normalized.endsWith('.process-lock.sqlite-shm')
    || normalized.endsWith('.process-lock.sqlite-journal');
}

export function copyBackupToLocalDirectory(
  db: DatabaseSync,
  actor: ActorContext,
  backupId: string,
  options: { destinationRoot: string },
): BackupCopy {
  authorize(db, actor, 'backup.copy', 'backup.copy');
  const backup = getBackup(db, backupId);
  if (backup.manifestJson.includes('"formatVersion":2')) fail('protected_copy_required', 'plaintext local copy is forbidden for protected v2 backups');
  if (backup.installationId !== installationId(db)) fail('installation_mismatch', 'installation mismatch: backup copy refused');
  const snapshotCanonicalPath = canonicalExistingLocalPath(backup.snapshotPath);
  const manifestCanonicalPath = canonicalExistingLocalPath(backup.manifestPath);
  if (
    isSqliteVolatileArtifactPath(backup.snapshotPath)
    || isSqliteVolatileArtifactPath(snapshotCanonicalPath)
    || isSqliteVolatileArtifactPath(backup.manifestPath)
    || isSqliteVolatileArtifactPath(manifestCanonicalPath)
  ) {
    writeBackupAuditEvent(db, { actor, action: 'backup.copy', objectType: 'backup', objectId: backupId, outcome: 'error', reason: 'sqlite sidecar or process-lock artifact path refused' });
    fail('sqlite_sidecar_artifact_refused', 'sqlite sidecar or process-lock artifact paths are never valid backup copy sources');
  }
  const bytes = readFileSync(snapshotCanonicalPath);
  const hashMatch = sha256(bytes) === backup.snapshotSha256;
  const bytesMatch = bytes.length === backup.snapshotBytes;
  if (!hashMatch || !bytesMatch) {
    writeBackupAuditEvent(db, { actor, action: 'backup.copy', objectType: 'backup', objectId: backupId, outcome: 'error', reason: 'source snapshot hash or byte size mismatch' });
    fail('source_hash_mismatch', 'source snapshot hash or byte size mismatch; copy refused');
  }
  const sourceManifest = readFileSync(manifestCanonicalPath, 'utf8');
  if (sourceManifest !== backup.manifestJson || sha256Text(sourceManifest) !== backup.manifestSha256) {
    writeBackupAuditEvent(db, { actor, action: 'backup.copy', objectType: 'backup', objectId: backupId, outcome: 'error', reason: 'source manifest file does not match inventory metadata' });
    fail('source_manifest_mismatch', 'source manifest file does not match inventory metadata; copy refused');
  }
  const id = randomUUID();
  const directory = prepareContainedDirectory(options.destinationRoot, backup.installationId);
  const copyPath = join(directory, `${id}.sqlite`);
  const manifestPath = join(directory, `${id}.manifest.json`);
  try {
    writeFileSync(copyPath, bytes, { flag: 'wx', mode: 0o600 });
    writeFileSync(manifestPath, sourceManifest, { flag: 'wx', mode: 0o600, encoding: 'utf8' });
    const reread = readFileSync(copyPath);
    const verified = sha256(reread) === backup.snapshotSha256 && reread.length === backup.snapshotBytes && readFileSync(manifestPath, 'utf8') === backup.manifestJson;
    const createdAt = nowIso();
    withEvidenceTransaction(db, () => {
      db.prepare(`INSERT INTO backup_copies(id,backup_id,created_at,created_by_user_id,copy_path,manifest_path,sha256,bytes,copy_kind,status)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, backupId, createdAt, actor.userId, copyPath, manifestPath, backup.snapshotSha256, bytes.length, 'local_working', verified ? 'verified' : 'failed');
      insertVerification(db, actor, {
        backupId, copyId: id, kind: 'snapshot', result: verified ? 'pass' : 'fail', reason: verified ? null : 'copied bytes did not verify after write',
        hashMatch: verified, bytesMatch: verified, integrityOk: null, foreignKeyOk: null, installationMatch: true, schemaVersion: backup.schemaVersion, appVersion: backup.appVersion, semanticCounts: {},
      });
      writeBackupAuditEvent(db, { actor, action: 'backup.copy', objectType: 'backup_copy', objectId: id, outcome: verified ? 'success' : 'error', after: { backupId, sha256: backup.snapshotSha256, bytes: bytes.length, copyKind: 'local_working' } });
    });
    if (!verified) fail('copy_verification_failed', 'copied bytes did not verify after write');
    const row = db.prepare('SELECT * FROM backup_copies WHERE id=?').get(id) as Record<string, unknown>;
    return mapCopy(row);
  } catch (error) {
    rmSync(copyPath, { force: true });
    rmSync(manifestPath, { force: true });
    throw error;
  }
}

function getBackupCopy(db: DatabaseSync, backupId: string, copyId: string): BackupCopy {
  const row = db.prepare('SELECT * FROM backup_copies WHERE backup_id=? AND id=?').get(backupId, copyId) as Record<string, unknown> | undefined;
  if (!row) fail('backup_copy_not_found', `backup copy not found: ${copyId}`);
  return mapCopy(row);
}

export function verifyBackupCopy(db: DatabaseSync, actor: ActorContext, backupId: string, copyId: string): VerificationResult {
  authorize(db, actor, 'backup.verify', 'backup.verify');
  const backup = getBackup(db, backupId);
  const copy = getBackupCopy(db, backupId, copyId);
  const installationMatch = backup.installationId === installationId(db);
  let result: VerificationResult;
  try {
    const bytes = readFileSync(canonicalExistingLocalPath(copy.copyPath));
    const digest = sha256(bytes);
    const hashMatch = digest === copy.sha256 && digest === backup.snapshotSha256;
    const bytesMatch = bytes.length === copy.bytes && bytes.length === backup.snapshotBytes;
    const manifest = readFileSync(canonicalExistingLocalPath(copy.manifestPath), 'utf8');
    const manifestMatch = manifest === backup.manifestJson && sha256Text(manifest) === backup.manifestSha256;
    const pass = hashMatch && bytesMatch && manifestMatch && installationMatch;
    result = {
      backupId, copyId, kind: 'snapshot', result: pass ? 'pass' : 'fail', reason: pass ? null : installationMatch ? 'copy hash, byte size, or manifest mismatch' : 'installation mismatch: backup belongs to a different installation',
      hashMatch, bytesMatch, integrityOk: null, foreignKeyOk: null, installationMatch, schemaVersion: backup.schemaVersion, appVersion: backup.appVersion, semanticCounts: {},
    };
  } catch (error) {
    result = {
      backupId, copyId, kind: 'snapshot', result: 'fail', reason: error instanceof Error ? error.message : String(error),
      hashMatch: false, bytesMatch: false, integrityOk: null, foreignKeyOk: null, installationMatch, schemaVersion: backup.schemaVersion, appVersion: backup.appVersion, semanticCounts: {},
    };
  }
  withEvidenceTransaction(db, () => {
    insertVerification(db, actor, result);
    db.prepare('UPDATE backup_copies SET status=? WHERE id=?').run(result.result === 'pass' ? 'verified' : 'failed', copyId);
    writeBackupAuditEvent(db, { actor, action: 'backup.verify', objectType: 'backup_copy', objectId: copyId, outcome: 'success', after: { backupId, result: result.result, reason: result.reason } });
  });
  return result;
}

export function listBackupCopies(db: DatabaseSync, actor: ActorContext, backupId: string): BackupCopy[] {
  authorize(db, actor, 'backup.read', 'backup.read');
  const rows = db.prepare('SELECT * FROM backup_copies WHERE backup_id=? ORDER BY created_at DESC,id DESC').all(backupId) as Array<Record<string, unknown>>;
  return rows.map(mapCopy);
}
