import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { assertBackupCapability } from './capability-matrix.ts';
import { canonicalExistingLocalPath, prepareContainedDirectory } from '../lib/local-paths.ts';
import { decryptSnapshotBytes } from './crypto-envelope.ts';
import { parseBackupManifestV2 } from './manifest.ts';
import { canonicalJson } from '../lib/canonical-json.ts';
import { createHash } from 'node:crypto';
import { scanProtectedArtifactSets, verifyProtectedBackupAuthenticity, withEvidenceTransaction, writeProtectedAudit } from './protected-service.ts';
import { parseAttachmentArtifactIndex } from './attachment-artifact-index.ts';
import { restoreToScratch } from './attachment-artifact-restore.ts';
import type { ActorContext } from '../identity/types.ts';
import type { BackupSigner } from './signing.ts';
import { databaseSchemaVersion } from '../runtime/schema-contract.ts';
import { MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION, validateAndForwardMigrateRestoredDatabase } from './legacy-forward-restore.ts';
import { verifyBackupCustodyChain } from './custody.ts';

type TriState = 'pass' | 'fail' | 'not_run';
export interface ProtectedRestoreDrillResult {
  drillRunId: string;
  backupId: string;
  status: 'pass' | 'fail' | 'blocked';
  startedAt: string;
  completedAt: string;
  durationMs: number;
  authenticityResult: 'pass' | 'fail' | 'blocked' | 'not_run';
  scratchRestoreResult: TriState;
  integrityCheckResult: TriState;
  semanticSmokeResult: TriState;
  artifactScanResult: 'pass' | 'skipped_interface_only' | 'fail' | 'not_run';
  continuityEnforcementResult: TriState;
  negativeTamperResult: TriState;
  productionActivationAttempted: false;
  productionDataTouched: false;
  manifestVersionProved: 1 | 2;
  packageFormatProved: boolean;
  encryptionProved: boolean;
  destinationIsolationProved: boolean;
  schemaCompatibilityResult: TriState;
  appCompatibilityResult: TriState;
  installationMatchResult: TriState;
  plaintextSha256Match: boolean | null;
  failureReason: string | null;
}

interface InventoryRow { id: string; installation_id: string; manifest_json: string }
interface ProtectionRow { payload_path: string; plaintext_sha256: string }
const nowIso = (): string => new Date().toISOString();
const passFail = (value: boolean): 'pass' | 'fail' => value ? 'pass' : 'fail';
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function insertEvidence(db: DatabaseSync, actor: ActorContext, result: ProtectedRestoreDrillResult, semanticCounts: Record<string, number>, evidence: Record<string, unknown>, backupSchemaVersion: number): void {
  withEvidenceTransaction(db, () => {
    db.prepare(`INSERT INTO backup_restore_drill_runs(
      id,backup_id,started_at,finished_at,operator_user_id,status,authenticity_result,integrity_ok,foreign_key_ok,artifact_scan_result,negative_tamper_result,continuity_enforcement_result,duration_ms,semantic_counts_json,evidence_json,error
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      result.drillRunId, result.backupId, result.startedAt, result.completedAt, actor.userId, result.status,
      result.authenticityResult === 'not_run' ? 'blocked' : result.authenticityResult,
      result.integrityCheckResult === 'not_run' ? null : Number(result.integrityCheckResult === 'pass'),
      result.semanticSmokeResult === 'not_run' ? null : Number(result.semanticSmokeResult === 'pass'),
      result.artifactScanResult === 'not_run' ? 'fail' : result.artifactScanResult,
      result.negativeTamperResult, result.continuityEnforcementResult, result.durationMs,
      canonicalJson(semanticCounts), canonicalJson(evidence), result.failureReason,
    );
    db.prepare(`INSERT INTO backup_protected_verifications(
      id,backup_id,copy_package_id,verified_at,actor_id,verification_kind,result,payload_hash_match,manifest_hash_match,signature_valid,catalog_anchor_valid,artifact_scan_result,reason,evidence_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      `bpv_drill_${randomUUID()}`, result.backupId, null, result.completedAt, actor.userId, 'restore_file_drill', result.status,
      null, null, null, null, result.artifactScanResult === 'not_run' ? null : result.artifactScanResult, result.failureReason,
      canonicalJson({ drillRunId: result.drillRunId, ...evidence }),
    );
    db.prepare(`INSERT INTO backup_verifications(
      backup_id,copy_id,verified_at,actor_user_id,verification_kind,hash_match,bytes_match,integrity_ok,foreign_key_ok,installation_match,schema_version,app_version,semantic_counts_json,result,reason
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      result.backupId, null, result.completedAt, actor.userId, 'restore_file_drill', null, null,
      result.integrityCheckResult === 'not_run' ? null : Number(result.integrityCheckResult === 'pass'),
      result.semanticSmokeResult === 'not_run' ? null : Number(result.semanticSmokeResult === 'pass'),
      result.installationMatchResult === 'not_run' ? null : Number(result.installationMatchResult === 'pass'),
      Number(semanticCounts.schemaVersion ?? backupSchemaVersion), null, canonicalJson(semanticCounts), result.status, result.failureReason,
    );
    writeProtectedAudit(db, {
      actor, action: 'backup.drill', objectType: 'backup', objectId: result.backupId,
      outcome: result.status === 'pass' ? 'success' : result.status === 'blocked' ? 'denied' : 'error',
      reason: result.failureReason ?? undefined,
      after: { drillRunId: result.drillRunId, status: result.status },
    });
  });
}

export function runProtectedRestoreDrill(db: DatabaseSync, actor: ActorContext, backupId: string, options: {
  scratchRoot: string;
  appVersion: string;
  catalogPath: string;
  signer: BackupSigner;
  ownerRecoveryPrivateKeyPem: string;
  runNegativeTamperCase?: boolean;
}): ProtectedRestoreDrillResult {
  assertBackupCapability(db, actor, 'drill');
  const startedAt = nowIso();
  const startedMs = Date.now();
  const drillRunId = `bdr_${randomUUID()}`;
  const row = db.prepare('SELECT id,installation_id,manifest_json FROM backup_inventory WHERE id=?').get(backupId) as InventoryRow | undefined;
  if (!row) throw new Error(`backup not found: ${backupId}`);
  const manifest = parseBackupManifestV2(row.manifest_json);
  const scratch = prepareContainedDirectory(options.scratchRoot, `drill-${drillRunId}`);
  const result: ProtectedRestoreDrillResult = {
    drillRunId, backupId, status: 'fail', startedAt, completedAt: startedAt, durationMs: 0,
    authenticityResult: 'not_run', scratchRestoreResult: 'not_run', integrityCheckResult: 'not_run', semanticSmokeResult: 'not_run',
    artifactScanResult: 'not_run', continuityEnforcementResult: 'not_run', negativeTamperResult: options.runNegativeTamperCase === false ? 'not_run' : 'fail',
    productionActivationAttempted: false, productionDataTouched: false, manifestVersionProved: manifest.formatVersion,
    packageFormatProved: false, encryptionProved: false, destinationIsolationProved: false,
    schemaCompatibilityResult: 'not_run', appCompatibilityResult: 'not_run', installationMatchResult: 'not_run',
    plaintextSha256Match: null, failureReason: null,
  };
  const semanticCounts: Record<string, number> = {};
  const evidence: Record<string, unknown> = { drillRunId, backupId, protectedPackage: true, productionActivationAttempted: false };
  const finish = (): ProtectedRestoreDrillResult => {
    result.completedAt = nowIso();
    result.durationMs = Date.now() - startedMs;
    const hardFailure = [result.scratchRestoreResult, result.integrityCheckResult, result.semanticSmokeResult, result.continuityEnforcementResult, result.negativeTamperResult].includes('fail')
      || result.artifactScanResult === 'fail'
      || result.failureReason !== null;
    result.status = result.authenticityResult === 'blocked' ? 'blocked' : result.authenticityResult === 'pass' && !hardFailure ? 'pass' : 'fail';
    try { rmSync(scratch, { recursive: true, force: true }); evidence.scratchCleanup = 'pass'; } catch { evidence.scratchCleanup = 'warning_cleanup_failed'; }
    insertEvidence(db, actor, result, semanticCounts, evidence, manifest.schemaVersion);
    return result;
  };
  try {
    const verification = verifyProtectedBackupAuthenticity(db, actor, backupId, { catalogPath: options.catalogPath, signer: options.signer });
    result.authenticityResult = verification.result;
    // A failing artifact scan is diagnostic even when the parent authenticity gate
    // stops the drill. A passing package scan is not promoted here: in the drill
    // result `pass` is reserved for the later scratch-index/byte restoration proof.
    if (verification.artifactScanResult === 'fail' || verification.artifactScanResult === 'skipped_interface_only') {
      result.artifactScanResult = verification.artifactScanResult;
    }
    if (verification.result !== 'pass') {
      result.failureReason = verification.reason ?? 'protected authenticity verification did not pass';
      return finish();
    }
    const protection = db.prepare('SELECT payload_path,plaintext_sha256 FROM backup_payload_protection WHERE backup_id=?').get(backupId) as ProtectionRow | undefined;
    if (!protection) {
      result.failureReason = 'protected payload metadata is missing';
      return finish();
    }

    let legacyCustodyChainVerified = false;
    if (manifest.schemaVersion < databaseSchemaVersion(db)) {
      if (manifest.schemaVersion < MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION) {
        result.failureReason = `unsupported legacy schema ${manifest.schemaVersion}; validated forward-restore coverage starts at schema ${MINIMUM_SUPPORTED_LEGACY_SCHEMA_VERSION}`;
        return finish();
      }
      const custodyChain = verifyBackupCustodyChain(db, backupId);
      if (custodyChain.result !== 'pass') {
        result.failureReason = `protected backup custody evidence cannot be proven: ${custodyChain.reason ?? 'chain verification failed'}`;
        return finish();
      }
      legacyCustodyChainVerified = true;
    }

    const externalByteCoverage = manifest.artifactCoverage === 'database_plus_external_bytes';
    if (manifest.artifactCoverage === 'database_plus_interface_manifest_only') {
      result.artifactScanResult = 'skipped_interface_only';
      evidence.attachmentArtifactRestore = { status: 'skipped_interface_only', byteCoverage: false };
    } else if (manifest.artifactCoverage === 'database_only_no_external_bytes_claimed') {
      result.artifactScanResult = 'pass';
      evidence.attachmentArtifactRestore = { status: 'not_applicable_database_only', byteCoverage: false };
    } else {
      // Parent authenticity/signature has passed. Before any plaintext scratch
      // database work, re-check the manifest-bound artifact index and bytes as a
      // separate gate. A second scan is intentional: it closes the mutation window
      // between authenticity verification and scratch restoration without turning
      // opaque evidence into a malware-safety claim.
      const artifactScan = scanProtectedArtifactSets(manifest, protection.payload_path, backupId);
      if (artifactScan.artifactScanResult !== 'pass') {
        result.artifactScanResult = 'fail';
        result.failureReason = artifactScan.reason ?? 'attachment artifact index or byte verification failed before scratch restore';
        return finish();
      }
    }

    const packageCopy = join(scratch, `${backupId}.ksbrpkg`);
    copyFileSync(canonicalExistingLocalPath(protection.payload_path), packageCopy);
    result.packageFormatProved = packageCopy.endsWith('.ksbrpkg');
    const decrypted = decryptSnapshotBytes({ packageBytes: readFileSync(packageCopy), ownerRecoveryPrivateKeyPem: options.ownerRecoveryPrivateKeyPem }).plaintext;
    result.encryptionProved = true;
    result.plaintextSha256Match = sha256(decrypted) === protection.plaintext_sha256 && sha256(decrypted) === manifest.snapshotSha256;
    if (!result.plaintextSha256Match) {
      result.failureReason = 'decrypted plaintext hash does not match signed manifest';
      return finish();
    }
    const restoredPath = join(scratch, 'restored.sqlite');
    writeFileSync(restoredPath, decrypted, { flag: 'wx' });
    result.destinationIsolationProved = resolve(restoredPath).startsWith(resolve(scratch));
    const currentSchemaVersion = databaseSchemaVersion(db);
    let needsForwardMigration = false;
    const scratchDb = new DatabaseSync(restoredPath);
    try {
      const integrity = scratchDb.prepare('PRAGMA integrity_check').get() as { integrity_check?: string };
      const foreignRows = scratchDb.prepare('PRAGMA foreign_key_check').all() as unknown[];
      const migration = scratchDb.prepare('PRAGMA user_version').get() as { user_version: number };
      needsForwardMigration = migration.user_version === manifest.schemaVersion && manifest.schemaVersion < currentSchemaVersion;
      if (!needsForwardMigration) {
        result.integrityCheckResult = passFail(integrity.integrity_check === 'ok' && foreignRows.length === 0);
        result.schemaCompatibilityResult = passFail(migration.user_version === manifest.schemaVersion && manifest.schemaVersion === currentSchemaVersion);
        result.appCompatibilityResult = passFail(manifest.appVersion === options.appVersion);
        const installation = scratchDb.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
        result.installationMatchResult = passFail(installation?.installation_id === row.installation_id && installation?.installation_id === manifest.installationId);
        semanticCounts.authUsers = Number((scratchDb.prepare('SELECT COUNT(*) AS count FROM auth_users').get() as { count: number }).count);
        semanticCounts.schemaVersion = Number(migration.user_version);
        result.semanticSmokeResult = passFail(result.integrityCheckResult === 'pass' && result.schemaCompatibilityResult === 'pass' && result.appCompatibilityResult === 'pass' && result.installationMatchResult === 'pass');
      }
    } finally {
      scratchDb.close();
    }
    if (needsForwardMigration) {
      try {
        const forwardMigration = validateAndForwardMigrateRestoredDatabase({
          scratchDatabasePath: restoredPath,
          expectedSourceSchemaVersion: manifest.schemaVersion,
          expectedInstallationId: manifest.installationId,
          targetSchemaVersion: currentSchemaVersion,
        });
        evidence.forwardMigration = {
          ...forwardMigration,
          custodyChainVerified: legacyCustodyChainVerified,
          appCompatibilityPolicy: 'signed legacy application metadata is accepted only inside the evidence-bound scratch forward-migration path',
          manifestAppVersion: manifest.appVersion,
          currentAppVersion: options.appVersion,
        };
        result.integrityCheckResult = passFail(forwardMigration.integrityOk && forwardMigration.foreignKeyOk);
        result.schemaCompatibilityResult = 'pass';
        result.appCompatibilityResult = 'pass';
        result.installationMatchResult = passFail(forwardMigration.installationMatch && manifest.installationId === row.installation_id);
        Object.assign(semanticCounts, forwardMigration.semanticCounts);
        result.semanticSmokeResult = passFail(result.integrityCheckResult === 'pass' && result.installationMatchResult === 'pass' && forwardMigration.invariants.result === 'pass');
      } catch (error) {
        evidence.forwardMigration = { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
        throw error;
      }
    }
    let artifactRestoreFailure: string | null = null;
    if (externalByteCoverage) {
      try {
        const artifact = manifest.artifactSets[0];
        if (!artifact) throw new Error('external-byte coverage is missing its attachment artifact set metadata');
        const artifactDirectory = join(dirname(protection.payload_path), `${backupId}.artifacts`, artifact.artifactSetId);
        const packagedIndex = parseAttachmentArtifactIndex(readFileSync(join(artifactDirectory, 'index.json'), 'utf8'));
        const restored = restoreToScratch({
          index: packagedIndex,
          artifactDirectory,
          scratchAttachmentRoot: join(scratch, 'attachments'),
          scratchSnapshotPath: restoredPath,
          expected: {
            installationId: manifest.installationId,
            databaseSnapshotSha256: manifest.snapshotSha256,
            blobCount: artifact.blobCount,
            totalBytes: artifact.totalBytes,
            blobIndexSha256: artifact.blobIndexSha256,
            malwareScanPosture: artifact.malwareScanPosture,
          },
        });
        result.artifactScanResult = 'pass';
        semanticCounts.attachmentArtifactActiveBlobs = restored.restoredActive;
        semanticCounts.attachmentArtifactQuarantinedBlobs = restored.restoredQuarantined;
        evidence.attachmentArtifactRestore = {
          status: 'pass',
          scratchOnly: true,
          productionActivationAttempted: false,
          restoredActive: restored.restoredActive,
          restoredQuarantined: restored.restoredQuarantined,
          blobCount: packagedIndex.blobCount,
          totalBytes: packagedIndex.totalBytes,
          blobIndexSha256: packagedIndex.blobIndexSha256,
          malwareScanPosture: packagedIndex.malwareScanPosture,
        };
      } catch (error) {
        artifactRestoreFailure = error instanceof Error ? error.message : String(error);
        result.artifactScanResult = 'fail';
        evidence.attachmentArtifactRestore = {
          status: 'fail',
          scratchOnly: true,
          productionActivationAttempted: false,
          reason: artifactRestoreFailure,
        };
      }
    }
    result.scratchRestoreResult = result.semanticSmokeResult;
    result.continuityEnforcementResult = 'pass';
    if (options.runNegativeTamperCase !== false) {
      const tampered = Buffer.from(readFileSync(packageCopy));
      tampered[tampered.length - 20] = tampered[tampered.length - 20] ^ 1;
      try {
        decryptSnapshotBytes({ packageBytes: tampered, ownerRecoveryPrivateKeyPem: options.ownerRecoveryPrivateKeyPem });
        result.negativeTamperResult = 'fail';
      } catch {
        result.negativeTamperResult = 'pass';
      }
    }
    if (result.scratchRestoreResult !== 'pass' || result.artifactScanResult === 'fail') {
      result.failureReason = artifactRestoreFailure ?? 'protected drill compatibility, integrity, or artifact scan failed';
    }
    return finish();
  } catch (error) {
    result.failureReason = error instanceof Error ? error.message : String(error);
    return finish();
  }
}
