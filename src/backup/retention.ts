import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  type Stats,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { withSqliteBusyRetry } from '../db/durability.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import {
  assertCanonicalLocalPath,
  assertLocalWorkingPath,
  canonicalExistingLocalPath as sharedCanonicalExistingLocalPath,
  pathBelow,
  samePath,
  type LocalPathFailure,
} from '../lib/local-paths.ts';
import { appendBackupCustodyEvent, backupCustodyLifecycleState, verifyBackupCustodyChain } from './custody.ts';
import { parseBackupManifestV2, type BackupManifestV2 } from './manifest.ts';
import { scanProtectedArtifactSets } from './protected-service.ts';
import { BackupError } from './service.ts';
import { isBackupServiceActor } from './service-actor.ts';

/**
 * All-or-nothing backup package retention and size accounting.
 *
 * Backup retention is package lifecycle only:
 * - the artifact directory is never selectively deleted while the parent
 *   manifest/package is retained — the unit of retention is the complete
 *   package (plaintext snapshot, encrypted payload, signed manifest, signature,
 *   and the artifact directory for external-byte coverage) or nothing;
 * - investigation holds, custody retention holds, evidence backup kinds
 *   (pre-update/pre-restore/drill), active restore incarnations, and
 *   unreconciled live copy package references block deletion;
 * - artifact bytes (index plus blob bytes) always count in package size
 *   accounting and custody evidence;
 * - missing or inconsistent artifact/package metadata fails closed — corrupted
 *   evidence is preserved for investigation, never silently deleted;
 * - attachment source store bytes (objects/quarantine/orphans/incoming) are
 *   never purged: deletion targets are exact canonical package member names
 *   reconciled against inventory metadata inside the package directory only.
 *
 * This lane-local implementation does not activate the closed
 * `write_approved_encrypted_copy`, `retention_hold`, export, or remote-restore
 * capabilities, and it makes no production-readiness or malware-safety claim.
 */

export interface BackupPackageMeasurement {
  packageFileCount: number;
  packageBytes: number;
  snapshotBytes: number;
  payloadBytes: number;
  manifestBytes: number;
  signatureBytes: number;
  artifactBytes: number;
  artifactFileCount: number;
}

export interface BackupPackageRetentionEvaluation {
  backupId: string;
  action: 'retain' | 'eligible_for_retirement';
  alreadyRetired: boolean;
  metadataConsistent: boolean;
  consistencyFailure: string | null;
  blockingReasons: readonly string[];
  custodyHoldActive: boolean;
  measurement: BackupPackageMeasurement | null;
}

export interface BackupPackageRetirementResult {
  backupId: string;
  dryRun: boolean;
  executed: boolean;
  evaluation: BackupPackageRetentionEvaluation;
  custodyEventId: number | null;
  removedBytes: number | null;
}

const BACKUP_ID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EVIDENCE_KINDS: ReadonlySet<string> = new Set(['pre_update', 'pre_restore', 'drill']);
const LIVE_COPY_STATUSES: ReadonlySet<string> = new Set(['created', 'verified', 'retirement_pending']);

function fail(code: string, message: string): never {
  throw new BackupError(code, message);
}
function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function nowIso(): string {
  return new Date().toISOString();
}
const pathFailure: LocalPathFailure = (code, message) => fail(code, message);
const pathOptions = { noun: 'backup retention', invalidCode: 'invalid_backup_path', requireAbsoluteInput: true, rejectTraversal: true, fail: pathFailure };
function canonicalExistingLocalPath(path: string): string {
  return sharedCanonicalExistingLocalPath(path, pathOptions);
}

function inconsistent(message: string): never {
  fail('backup_package_inconsistent', `backup package metadata or bytes are missing or inconsistent: ${message}`);
}

function filesystemNodeExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: unknown }).code : undefined;
    return code !== 'ENOENT' && code !== 'ENOTDIR';
  }
}

function lstatRequired(path: string, noun: string): Stats {
  try {
    return lstatSync(path);
  } catch {
    inconsistent(`${noun} cannot be inspected`);
  }
}

function canonicalRegularFile(containmentRoot: string, path: string, noun: string): string {
  const lexical = assertLocalWorkingPath(path, pathOptions);
  let canonical: string;
  try {
    canonical = realpathSync(lexical);
  } catch {
    inconsistent(`${noun} is missing or cannot be canonicalized`);
  }
  assertCanonicalLocalPath(canonical!, pathOptions);
  if (!samePath(lexical, canonical!)) inconsistent(`${noun} uses symlink, junction, or reparse indirection`);
  const stat = lstatRequired(canonical!, noun);
  if (stat.isSymbolicLink() || !stat.isFile()) inconsistent(`${noun} is not a regular file`);
  if (!pathBelow(containmentRoot, canonical!)) inconsistent(`${noun} escapes its backup package containment directory`);
  return canonical!;
}

interface BackupInventoryRow {
  id: string;
  installation_id: string;
  backup_sequence: number;
  created_at: string;
  kind: string;
  status: string;
  snapshot_path: string;
  snapshot_sha256: string;
  snapshot_bytes: number;
  manifest_json: string;
  manifest_path: string;
  manifest_sha256: string;
  investigation_hold: number;
}

interface ProtectionMetadataRow {
  payload_path: string;
  payload_sha256: string;
  payload_bytes: number;
  plaintext_sha256: string;
  plaintext_bytes: number;
  signature: string;
  artifact_coverage: BackupManifestV2['artifactCoverage'];
}

function loadBackupRow(db: DatabaseSync, backupId: string): BackupInventoryRow {
  const row = db.prepare(`SELECT id,installation_id,backup_sequence,created_at,kind,status,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,investigation_hold
    FROM backup_inventory WHERE id=?`).get(backupId) as BackupInventoryRow | undefined;
  if (!row) fail('backup_not_found', `backup not found: ${backupId}`);
  return row;
}

interface PackageInspection {
  measurement: BackupPackageMeasurement;
  packageDirectory: string;
  members: {
    sqlite: string;
    payload: string;
    manifest: string;
    signature: string;
    artifactRoot: string | null;
  };
}

function expectedName(backupId: string, suffix: string): string {
  return `${backupId}.${suffix}`;
}

function deterministicSort(names: readonly string[]): string[] {
  return [...names].sort((first, second) => (first < second ? -1 : first > second ? 1 : 0));
}

/**
 * Fail-closed package inspection. Every metadata claim is reconciled against
 * canonical on-disk bytes before any accounting is produced: exact member names
 * derived from the backup id, exact directory entries, payload/manifest/signature/
 * snapshot hashes and sizes, protection-row consistency, and — for external-byte
 * coverage — a full artifact scan. Anything missing, unexpected, corrupt, or
 * contradictory throws `backup_package_inconsistent`; nothing is repaired.
 */
function inspectBackupPackage(db: DatabaseSync, backup: BackupInventoryRow): PackageInspection {
  if (!BACKUP_ID_SHAPE.test(backup.id)) inconsistent('backup id cannot safely derive package member filenames');
  const protection = db.prepare(`SELECT payload_path,payload_sha256,payload_bytes,plaintext_sha256,plaintext_bytes,signature,artifact_coverage
    FROM backup_payload_protection WHERE backup_id=?`).get(backup.id) as ProtectionMetadataRow | undefined;
  if (!protection) inconsistent('protected payload metadata is missing');

  let manifest: BackupManifestV2;
  try {
    manifest = parseBackupManifestV2(backup.manifest_json);
  } catch (error) {
    inconsistent(`inventory manifest cannot be parsed as canonical manifest v2: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (manifest!.backupId !== backup.id || manifest!.installationId !== backup.installation_id) {
    inconsistent('inventory manifest does not match the backup identity');
  }
  if (protection.artifact_coverage !== manifest!.artifactCoverage) {
    inconsistent('protected payload artifact coverage metadata does not match the signed parent manifest');
  }

  const expected = {
    sqlite: expectedName(backup.id, 'sqlite'),
    payload: expectedName(backup.id, 'ksbrpkg'),
    manifest: expectedName(backup.id, 'manifest.v2.json'),
    signature: expectedName(backup.id, 'sig'),
    artifactRoot: expectedName(backup.id, 'artifacts'),
  };
  if (basename(backup.snapshot_path) !== expected.sqlite) inconsistent('inventory snapshot path does not match the backup package member contract');
  if (basename(protection.payload_path) !== expected.payload) inconsistent('protection payload path does not match the backup package member contract');
  if (basename(backup.manifest_path) !== expected.manifest) inconsistent('inventory manifest path does not match the backup package member contract');

  const snapshotDir = canonicalExistingLocalPath(dirname(backup.snapshot_path));
  const payloadDir = canonicalExistingLocalPath(dirname(protection.payload_path));
  const manifestDir = canonicalExistingLocalPath(dirname(backup.manifest_path));
  if (!samePath(snapshotDir, payloadDir) || !samePath(snapshotDir, manifestDir)) {
    inconsistent('backup package members are not contained in one canonical package directory');
  }
  const packageDirectory = snapshotDir;
  const dirStat = lstatRequired(packageDirectory, 'backup package directory');
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) inconsistent('backup package directory is not a real directory');

  const sqlitePath = canonicalRegularFile(packageDirectory, join(packageDirectory, expected.sqlite), 'plaintext snapshot');
  const payloadPath = canonicalRegularFile(packageDirectory, join(packageDirectory, expected.payload), 'encrypted payload');
  const manifestPath = canonicalRegularFile(packageDirectory, join(packageDirectory, expected.manifest), 'signed manifest');
  const signaturePath = canonicalRegularFile(packageDirectory, join(packageDirectory, expected.signature), 'manifest signature');
  if (!samePath(sqlitePath, canonicalExistingLocalPath(backup.snapshot_path))) inconsistent('inventory snapshot path does not resolve to the canonical package member');
  if (!samePath(payloadPath, canonicalExistingLocalPath(protection.payload_path))) inconsistent('protection payload path does not resolve to the canonical package member');
  if (!samePath(manifestPath, canonicalExistingLocalPath(backup.manifest_path))) inconsistent('inventory manifest path does not resolve to the canonical package member');

  const externalCoverage = manifest!.artifactCoverage === 'database_plus_external_bytes';
  const expectedEntries = [expected.sqlite, expected.payload, expected.manifest, expected.signature, ...(externalCoverage ? [expected.artifactRoot] : [])];
  let actualEntries: string[];
  try {
    actualEntries = deterministicSort(readdirSync(packageDirectory).filter((name) => name.startsWith(`${backup.id}.`)));
  } catch {
    inconsistent('backup package directory cannot be scanned for package reconciliation');
  }
  const wanted = deterministicSort(expectedEntries);
  if (actualEntries!.length !== wanted.length || actualEntries!.some((name, index) => name !== wanted[index])) {
    inconsistent('backup package contains unexpected or missing filesystem entries');
  }

  const snapshotBytes = readFileSync(sqlitePath);
  if (snapshotBytes.byteLength !== backup.snapshot_bytes || sha256(snapshotBytes) !== backup.snapshot_sha256) {
    inconsistent('plaintext snapshot hash or byte size does not match inventory metadata');
  }
  if (protection.plaintext_sha256 !== backup.snapshot_sha256 || protection.plaintext_bytes !== backup.snapshot_bytes) {
    inconsistent('protection plaintext metadata does not match inventory snapshot metadata');
  }
  if (manifest!.snapshotSha256 !== backup.snapshot_sha256 || manifest!.snapshotBytes !== backup.snapshot_bytes) {
    inconsistent('signed manifest snapshot metadata does not match inventory snapshot metadata');
  }

  const payloadBytes = readFileSync(payloadPath);
  if (payloadBytes.byteLength !== manifest!.payloadBytes || sha256(payloadBytes) !== manifest!.payloadSha256
    || protection.payload_sha256 !== manifest!.payloadSha256 || protection.payload_bytes !== manifest!.payloadBytes) {
    inconsistent('encrypted payload hash, byte size, or protection metadata mismatch');
  }

  const manifestBytes = readFileSync(manifestPath);
  if (!manifestBytes.equals(Buffer.from(backup.manifest_json, 'utf8')) || sha256(manifestBytes) !== backup.manifest_sha256) {
    inconsistent('signed manifest bytes or hash do not match inventory metadata');
  }
  const signatureBytes = readFileSync(signaturePath);
  if (signatureBytes.toString('utf8') !== protection.signature) inconsistent('manifest signature file does not match protection metadata');

  const artifactScan = scanProtectedArtifactSets(manifest!, payloadPath, backup.id);
  if (externalCoverage) {
    if (artifactScan.artifactScanResult !== 'pass') {
      inconsistent(`attachment artifact scan failed for external-byte coverage: ${artifactScan.reason ?? 'unknown artifact scan failure'}`);
    }
  } else if (artifactScan.artifactScanResult === 'fail') {
    inconsistent(artifactScan.reason ?? 'unexpected artifact bytes accompany non-external coverage');
  }

  let artifactBytes = 0;
  let artifactFileCount = 0;
  let artifactRoot: string | null = null;
  if (externalCoverage) {
    const artifact = manifest!.artifactSets[0];
    if (!artifact) inconsistent('external-byte coverage is missing its attachment artifact set metadata');
    artifactRoot = join(packageDirectory, expected.artifactRoot);
    const indexStat = lstatRequired(join(artifactRoot, artifact.artifactSetId, 'index.json'), 'artifact index');
    artifactBytes = indexStat.size + artifact.totalBytes;
    artifactFileCount = artifact.blobCount + 1;
  }

  const measurement: BackupPackageMeasurement = {
    packageFileCount: 4 + artifactFileCount,
    packageBytes: snapshotBytes.byteLength + payloadBytes.byteLength + manifestBytes.byteLength + signatureBytes.byteLength + artifactBytes,
    snapshotBytes: snapshotBytes.byteLength,
    payloadBytes: payloadBytes.byteLength,
    manifestBytes: manifestBytes.byteLength,
    signatureBytes: signatureBytes.byteLength,
    artifactBytes,
    artifactFileCount,
  };
  return {
    measurement,
    packageDirectory,
    members: { sqlite: sqlitePath, payload: payloadPath, manifest: manifestPath, signature: signaturePath, artifactRoot },
  };
}

function retiredResidualConsistent(backup: BackupInventoryRow): string | null {
  if (!BACKUP_ID_SHAPE.test(backup.id)) return 'backup id cannot safely derive package member filenames';
  const candidates = [
    backup.snapshot_path,
    backup.manifest_path,
    join(dirname(backup.manifest_path), expectedName(backup.id, 'ksbrpkg')),
    join(dirname(backup.manifest_path), expectedName(backup.id, 'sig')),
    join(dirname(backup.manifest_path), expectedName(backup.id, 'artifacts')),
  ];
  return candidates.some((path) => filesystemNodeExists(path))
    ? 'package files remain after a recorded retirement; residual state is inconsistent and requires investigation'
    : null;
}

/**
 * Read-only retention evaluation for one backup package. It never deletes,
 * never mutates, and never repairs: the answer is exactly `retain` with precise
 * blocking reasons, or `eligible_for_retirement` with full size accounting in
 * which artifact bytes are always included for external-byte coverage.
 */
export function evaluateBackupPackageRetention(db: DatabaseSync, backupId: string): BackupPackageRetentionEvaluation {
  const backup = loadBackupRow(db, backupId);
  const lifecycle = backupCustodyLifecycleState(db, backupId);

  if (lifecycle.retirementExecuted || backup.status === 'superseded') {
    const residualFailure = retiredResidualConsistent(backup);
    return {
      backupId,
      action: 'retain',
      alreadyRetired: true,
      metadataConsistent: residualFailure === null,
      consistencyFailure: residualFailure,
      blockingReasons: residualFailure === null
        ? ['backup package is already retired; retirement is terminal evidence']
        : [residualFailure],
      custodyHoldActive: lifecycle.holdActive,
      measurement: null,
    };
  }

  let measurement: BackupPackageMeasurement | null = null;
  let consistencyFailure: string | null = null;
  try {
    measurement = inspectBackupPackage(db, backup).measurement;
  } catch (error) {
    consistencyFailure = error instanceof Error ? error.message : String(error);
  }

  const blockingReasons: string[] = [];
  if (consistencyFailure !== null) {
    blockingReasons.push('package metadata or bytes are missing or inconsistent; fail-closed investigation is required before any deletion');
  }
  if (lifecycle.eventCount > 0) {
    const chainVerification = verifyBackupCustodyChain(db, backupId);
    if (chainVerification.result !== 'pass') {
      blockingReasons.push(`custody chain evidence is broken${chainVerification.reason === null ? '' : ` (${chainVerification.reason})`}; fail-closed investigation is required before any deletion`);
    }
  }
  if (EVIDENCE_KINDS.has(backup.kind)) {
    blockingReasons.push(`backup kind ${backup.kind} is retained evidence and is never deleted by backup retention`);
  }
  if (backup.investigation_hold === 1) {
    blockingReasons.push('an investigation hold is active on the backup inventory record');
  }
  if (lifecycle.holdActive) {
    blockingReasons.push('a custody retention hold is applied and has not been released');
  }
  const incarnation = db.prepare(`SELECT id FROM restore_incarnations
    WHERE backup_id=? AND status IN ('prepared','continuity_required','active') LIMIT 1`).get(backupId) as { id: string } | undefined;
  if (incarnation) {
    blockingReasons.push('an active or prepared restore incarnation still references this backup');
  }
  const copyReference = db.prepare(`SELECT id,status FROM backup_copy_packages WHERE backup_id=?`).all(backupId) as unknown as Array<{ id: string; status: string }>;
  if (copyReference.some((row) => LIVE_COPY_STATUSES.has(row.status))) {
    blockingReasons.push('live tracked copy package evidence references this backup and cannot be reconciled in this lane');
  }

  const metadataConsistent = consistencyFailure === null;
  return {
    backupId,
    action: metadataConsistent && blockingReasons.length === 0 ? 'eligible_for_retirement' : 'retain',
    alreadyRetired: false,
    metadataConsistent,
    consistencyFailure,
    blockingReasons,
    custodyHoldActive: lifecycle.holdActive,
    measurement,
  };
}

function hasOwnerRole(db: DatabaseSync, actor: ActorContext): boolean {
  return db.prepare(`
    SELECT 1 AS found
    FROM auth_user_roles ur
    JOIN auth_roles r ON r.id = ur.role_id
    WHERE ur.user_id = ? AND r.key = 'owner' AND r.active = 1
  `).get(actor.userId) !== undefined;
}

function writeRetentionAudit(db: DatabaseSync, event: Parameters<typeof writeAuditEvent>[1]): void {
  if (db.isTransaction) writeAuditEvent(db, event);
  else withSqliteBusyRetry(() => writeAuditEvent(db, event));
}

function withRetentionTransaction<T>(db: DatabaseSync, work: () => T): T {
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

function assertReason(input: unknown): string {
  if (typeof input !== 'string' || input.trim().length === 0 || input.length > 500 || /[\u0000-\u001f\u007f]/.test(input)) {
    fail('invalid_retirement_reason', 'a non-empty bounded owner retirement reason is required');
  }
  return input.trim();
}

function stageAndRemovePackage(inspection: PackageInspection, backupId: string): void {
  const stagingName = `${backupId}.retiring-${randomUUID()}`;
  const stagingPath = join(inspection.packageDirectory, stagingName);
  const memberNames = [basename(inspection.members.sqlite), basename(inspection.members.payload), basename(inspection.members.manifest), basename(inspection.members.signature)];
  const memberPaths = [inspection.members.sqlite, inspection.members.payload, inspection.members.manifest, inspection.members.signature];
  if (inspection.members.artifactRoot !== null) {
    memberNames.push(basename(inspection.members.artifactRoot));
    memberPaths.push(inspection.members.artifactRoot);
  }
  const staged: Array<{ from: string; to: string }> = [];
  try {
    mkdirSync(stagingPath, { mode: 0o700 });
  } catch (error) {
    fail('backup_retirement_failed', `retirement staging directory cannot be created: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    for (const [index, memberPath] of memberPaths.entries()) {
      const target = join(stagingPath, memberNames[index]);
      renameSync(memberPath, target);
      staged.push({ from: memberPath, to: target });
    }
  } catch (error) {
    // Nothing has been deleted yet; move every staged member back so the package
    // either retires as one unit or remains complete. Rollback failure is reported
    // fail-closed either way — silent partial state is never acceptable.
    let rollbackFailure: string | null = null;
    for (const entry of staged.reverse()) {
      try {
        renameSync(entry.to, entry.from);
      } catch (rollbackError) {
        rollbackFailure = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
      }
    }
    try {
      if (existsSync(stagingPath) && readdirSync(stagingPath).length === 0) rmdirSync(stagingPath);
    } catch { }
    const reason = error instanceof Error ? error.message : String(error);
    fail('backup_retirement_failed', `package members cannot be staged as one unit; nothing was deleted: ${reason}${rollbackFailure === null ? '' : `; rollback also failed: ${rollbackFailure}`}`);
  }
  try {
    rmSync(stagingPath, { recursive: true });
  } catch (error) {
    fail('backup_retirement_incomplete', `package was removed from its live location as one unit but staged cleanup failed; residual staged evidence requires operator attention: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (filesystemNodeExists(stagingPath)) {
    fail('backup_retirement_incomplete', 'staged package bytes remain after cleanup; residual staged evidence requires operator attention');
  }
}

/**
 * Owner-explicit all-or-nothing retirement of one backup package. `execute: false`
 * is a pure dry-run: it deletes nothing and writes no evidence. `execute: true`
 * requires the owner role and a non-empty reason, reuses the read-only evaluation,
 * and then removes the complete package unit — plaintext snapshot, encrypted
 * payload, signed manifest, signature, and the artifact directory for
 * external-byte coverage — in one staging operation before recording the
 * hash-chained `retirement_executed` custody event. Attachment source store
 * bytes are never in scope: deletion targets are exact canonical package member
 * names inside the backup package directory only.
 */
export function retireBackupPackage(db: DatabaseSync, actor: ActorContext, backupId: string, input: {
  execute: boolean;
  reason: string;
}): BackupPackageRetirementResult {
  if (!db || typeof db.prepare !== 'function') fail('invalid_backup_path', 'an open database is required for backup retention');
  if (!actor || typeof actor.userId !== 'string') fail('permission_denied', 'an authenticated actor is required for backup retention');
  const reason = assertReason(input?.reason);
  const execute = input?.execute === true;

  const backup = loadBackupRow(db, backupId);
  if (!hasOwnerRole(db, actor)) {
    writeRetentionAudit(db, {
      actor,
      action: 'backup.package_retired',
      objectType: 'backup',
      objectId: backupId,
      outcome: 'denied',
      reason: 'backup package retirement is owner-only',
    });
    fail('permission_denied', 'backup package retirement is owner-only');
  }

  const evaluation = evaluateBackupPackageRetention(db, backupId);
  if (!execute) {
    return { backupId, dryRun: true, executed: false, evaluation, custodyEventId: null, removedBytes: null };
  }
  if (evaluation.alreadyRetired) {
    fail('backup_already_retired', 'backup package is already retired; retirement is terminal and cannot be repeated');
  }
  if (evaluation.action !== 'eligible_for_retirement') {
    writeRetentionAudit(db, {
      actor,
      action: 'backup.package_retired',
      objectType: 'backup',
      objectId: backupId,
      outcome: 'denied',
      reason: `retirement blocked: ${evaluation.blockingReasons.join('; ')}`,
    });
    fail('backup_retention_blocked', `backup package retirement is blocked: ${evaluation.blockingReasons.join('; ')}`);
  }

  const inspection = inspectBackupPackage(db, backup);
  stageAndRemovePackage(inspection, backupId);

  const retiredAt = nowIso();
  const measurement = inspection.measurement;
  const manifest = parseBackupManifestV2(backup.manifest_json);
  const custodyEvidence = {
    formatVersion: 1 as const,
    backupId,
    backupSequence: backup.backup_sequence,
    kind: backup.kind,
    reason,
    artifactCoverage: manifest.artifactCoverage,
    packageFileCount: measurement.packageFileCount,
    packageBytes: measurement.packageBytes,
    snapshotBytes: measurement.snapshotBytes,
    payloadBytes: measurement.payloadBytes,
    manifestBytes: measurement.manifestBytes,
    signatureBytes: measurement.signatureBytes,
    artifactBytes: measurement.artifactBytes,
    artifactFileCount: measurement.artifactFileCount,
    retiredAt,
  };
  const custodyEventId = withRetentionTransaction(db, () => {
    const appended = appendBackupCustodyEvent(db, {
      backupId,
      eventType: 'retirement_executed',
      actorKind: isBackupServiceActor(actor) ? 'service' : 'human',
      actorId: actor.userId,
      occurredAt: retiredAt,
      evidence: custodyEvidence,
    });
    db.prepare('UPDATE backup_inventory SET status=? WHERE id=?').run('superseded', backupId);
    writeRetentionAudit(db, {
      actor,
      action: 'backup.package_retired',
      objectType: 'backup',
      objectId: backupId,
      outcome: 'success',
      after: {
        backupSequence: backup.backup_sequence,
        kind: backup.kind,
        artifactCoverage: manifest.artifactCoverage,
        packageFileCount: measurement.packageFileCount,
        packageBytes: measurement.packageBytes,
        artifactBytes: measurement.artifactBytes,
        custodyEventId: appended.id,
      },
    });
    return appended.id;
  });
  return {
    backupId,
    dryRun: false,
    executed: true,
    evaluation,
    custodyEventId,
    removedBytes: measurement.packageBytes,
  };
}
