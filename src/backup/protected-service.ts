import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, lstatSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from '../db/schema.ts';
import { withSqliteBusyRetry } from '../db/durability.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import {
  canonicalExistingLocalPath as sharedCanonicalExistingLocalPath,
  prepareContainedDirectory as sharedPrepareContainedDirectory,
  type LocalPathFailure,
} from '../lib/local-paths.ts';
import { assertBackupCapability } from './capability-matrix.ts';
import { encryptSnapshotBytes } from './crypto-envelope.ts';
import { activeBackupKey } from './key-management.ts';
import {
  backupManifestSigningPayload,
  parseBackupManifestV2,
  validateBackupArtifactSetManifest,
  validateBackupManifestV2,
  type BackupArtifactProvider,
  type BackupManifestV2,
} from './manifest.ts';
import { verifyEd25519Payload, type BackupSigner } from './signing.ts';
import { verifyAttachmentArtifactPackage } from './attachment-artifact-provider.ts';
import {
  activeApprovedBackupCatalogConfigs,
  appendBackupCatalogAnchor,
  backupCatalogAnchorChainHash,
  backupCatalogAnchorSigningPayload,
  findTrustedBackupCatalogConfig,
  readBackupCatalogAnchors,
} from './catalog.ts';
import { BackupError, createSqliteSnapshotFile, type BackupRecord } from './service.ts';

export type { BackupArtifactProvider } from './manifest.ts';

export interface ProtectedVerificationResult {
  id: string;
  backupId: string;
  copyPackageId: string | null;
  verificationKind: 'protected_package' | 'catalog_anchor' | 'copy_package' | 'restore_file_drill' | 'tamper_negative';
  result: 'pass' | 'fail' | 'blocked';
  payloadHashMatch: boolean | null;
  manifestHashMatch: boolean | null;
  signatureValid: boolean | null;
  catalogAnchorValid: boolean | null;
  artifactScanResult: 'pass' | 'skipped_interface_only' | 'fail' | null;
  reason: string | null;
}

function fail(code: string, message: string): never {
  throw new BackupError(code, message);
}
function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
function nowIso(): string {
  return new Date().toISOString();
}
const pathFailure: LocalPathFailure = (code, message) => fail(code, message);
const pathOptions = { noun: 'backup', invalidCode: 'invalid_backup_path', fail: pathFailure };
function canonicalExistingLocalPath(path: string): string {
  return sharedCanonicalExistingLocalPath(path, pathOptions);
}
function prepareContainedDirectory(root: string, child: string): string {
  return sharedPrepareContainedDirectory(root, child, pathOptions);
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
function writeExclusiveFsync(path: string, data: string | Buffer): void {
  const handle = openSync(path, 'wx', 0o600);
  try {
    if (typeof data === 'string') writeSync(handle, data, undefined, 'utf8');
    else writeSync(handle, data);
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
}
function installationId(db: DatabaseSync): string {
  const row = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (row) return row.installation_id;
  const id = randomUUID();
  const insert = (): void => {
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run(id);
  };
  if (db.isTransaction) insert();
  else withSqliteBusyRetry(insert);
  return id;
}
export function withEvidenceTransaction<T>(db: DatabaseSync, work: () => T): T {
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
export function writeProtectedAudit(db: DatabaseSync, event: Parameters<typeof writeAuditEvent>[1]): void {
  if (db.isTransaction) writeAuditEvent(db, event);
  else withSqliteBusyRetry(() => writeAuditEvent(db, event));
}
function authorize(db: DatabaseSync, actor: ActorContext, capability: 'manual_create' | 'automatic_create' | 'verify', action: string): void {
  try {
    assertBackupCapability(db, actor, capability);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    writeProtectedAudit(db, { actor, action, outcome: 'denied', reason });
    fail('permission_denied', reason);
  }
}
function mapBackup(row: Record<string, unknown>): BackupRecord {
  return {
    id: String(row.id),
    installationId: String(row.installation_id),
    backupSequence: Number(row.backup_sequence ?? 0),
    createdAt: String(row.created_at),
    createdByUserId: row.created_by_user_id === null ? null : String(row.created_by_user_id),
    kind: String(row.kind),
    status: String(row.status),
    appVersion: String(row.app_version),
    schemaVersion: Number(row.schema_version),
    snapshotPath: String(row.snapshot_path),
    snapshotSha256: String(row.snapshot_sha256),
    snapshotBytes: Number(row.snapshot_bytes),
    manifestJson: String(row.manifest_json),
    manifestPath: String(row.manifest_path),
    manifestSha256: String(row.manifest_sha256),
    authenticityStatus: String(row.authenticity_status),
    retentionClass: String(row.retention_class),
  };
}
function getBackup(db: DatabaseSync, backupId: string): BackupRecord {
  const row = db.prepare('SELECT * FROM backup_inventory WHERE id=?').get(backupId) as Record<string, unknown> | undefined;
  if (!row) fail('backup_not_found', `backup not found: ${backupId}`);
  return mapBackup(row);
}
function signerShape(signer: BackupSigner): void {
  if (typeof signer !== 'object' || signer === null || typeof signer.signPayload !== 'function'
    || typeof signer.keyEpochId !== 'string' || signer.keyEpochId.trim().length === 0
    || !/^[0-9a-f]{64}$/.test(signer.publicKeyFingerprint)) {
    fail('missing_signer', 'an in-memory Ed25519 signer bound to the active signing key epoch is required');
  }
}
function collectArtifactManifests(
  providers: readonly BackupArtifactProvider[] | undefined,
  input: {
    installationId: string;
    createdAt: string;
    snapshotPath: string;
    databaseSnapshotSha256: string;
    artifactRootPath: string;
  },
): BackupManifestV2['artifactSets'] {
  if (!providers || providers.length === 0) return [];
  if (providers.length > 1) fail('duplicate_artifact_provider', 'duplicate artifact set providers are forbidden');
  return providers.map((provider) => {
    if (provider.artifactSetId !== 'attachment-external-bytes' || typeof provider.collectManifest !== 'function') {
      fail('invalid_artifact_provider', 'artifact provider must implement the attachment-external-bytes manifest contract');
    }
    const artifactDirectory = join(input.artifactRootPath, provider.artifactSetId);
    const manifest = validateBackupArtifactSetManifest(provider.collectManifest({
      installationId: input.installationId,
      createdAt: input.createdAt,
      snapshotPath: input.snapshotPath,
      databaseSnapshotSha256: input.databaseSnapshotSha256,
      artifactDirectory,
    }));
    if (manifest.artifactSetId !== provider.artifactSetId) fail('artifact_provider_mismatch', 'artifact provider returned a mismatched artifact set id');
    if (manifest.installationId !== input.installationId) fail('artifact_provider_mismatch', 'artifact provider returned a mismatched installation id');
    if (manifest.createdAt !== input.createdAt) fail('artifact_provider_mismatch', 'artifact provider returned a mismatched creation timestamp');
    if (manifest.copyStatus === 'copied') {
      fail('artifact_coverage_not_verified', 'copied artifact bytes cannot be represented as external-byte coverage because those bytes are not verified');
    }
    if (manifest.copyStatus === 'verified') {
      const artifactScan = verifyAttachmentArtifactPackage({
        artifactDirectory,
        installationId: input.installationId,
        databaseSnapshotSha256: input.databaseSnapshotSha256,
        blobCount: manifest.blobCount,
        totalBytes: manifest.totalBytes,
        blobIndexSha256: manifest.blobIndexSha256,
        malwareScanPosture: manifest.malwareScanPosture,
      });
      if (artifactScan.result !== 'pass') {
        fail('artifact_coverage_not_verified', `verified external-byte coverage requires a complete verified artifact package: ${artifactScan.reason ?? 'artifact scan failed'}`);
      }
    } else if (filesystemNodeExists(artifactDirectory)) {
      fail('artifact_coverage_not_verified', 'interface-only artifact metadata cannot be accompanied by unverified artifact bytes');
    }
    return manifest;
  });
}
function artifactCoverage(artifactSets: BackupManifestV2['artifactSets']): BackupManifestV2['artifactCoverage'] {
  if (artifactSets.length === 0) return 'database_only_no_external_bytes_claimed';
  if (artifactSets.every((artifact) => artifact.copyStatus === 'verified')) return 'database_plus_external_bytes';
  if (artifactSets.every((artifact) => artifact.copyStatus === 'interface_only_not_copied')) return 'database_plus_interface_manifest_only';
  fail('artifact_coverage_not_verified', 'artifact coverage cannot mix unverified byte-copy states');
}

export function createProtectedBackup(db: DatabaseSync, actor: ActorContext, options: {
  backupRoot: string;
  kind: 'manual' | 'scheduled' | 'pre_update' | 'pre_restore' | 'drill';
  appVersion: string;
  signer: BackupSigner;
  artifactProviders?: readonly BackupArtifactProvider[];
}): BackupRecord {
  if (!['manual', 'scheduled', 'pre_update', 'pre_restore', 'drill'].includes(options.kind)) fail('invalid_backup_kind', `invalid backup kind: ${String(options.kind)}`);
  authorize(db, actor, options.kind === 'scheduled' ? 'automatic_create' : 'manual_create', 'backup.create');
  signerShape(options.signer);
  const recoveryEpoch = activeBackupKey(db, 'recovery');
  const signingEpoch = activeBackupKey(db, 'signing');
  if (options.signer.keyEpochId !== signingEpoch.id || options.signer.publicKeyFingerprint !== signingEpoch.publicKeyFingerprint) {
    fail('signing_key_epoch_mismatch', 'signer must be bound to the active registered signing key epoch');
  }
  const catalogs = activeApprovedBackupCatalogConfigs(db);
  if (catalogs.length === 0) fail('catalog_configuration_required', 'an active owner-controlled write-protected separated owner-approved catalog configuration is required');

  const id = randomUUID();
  const installId = installationId(db);
  const backupSequence = Number((db.prepare('SELECT COALESCE(MAX(backup_sequence),0) AS max_sequence FROM backup_inventory WHERE installation_id=?').get(installId) as { max_sequence: number }).max_sequence) + 1;
  const createdAt = nowIso();
  const directory = prepareContainedDirectory(options.backupRoot, installId);
  const snapshotPath = join(directory, `${id}.sqlite`);
  const packagePath = join(directory, `${id}.ksbrpkg`);
  const manifestPath = join(directory, `${id}.manifest.v2.json`);
  const signaturePath = join(directory, `${id}.sig`);
  const artifactRootPath = join(directory, `${id}.artifacts`);
  if ((options.artifactProviders?.length ?? 0) > 0 && filesystemNodeExists(artifactRootPath)) {
    fail('artifact_destination_conflict', 'per-backup artifact directory already exists; overwrite or reuse is refused');
  }
  const writtenPaths = [snapshotPath, packagePath, manifestPath, signaturePath];
  const appendedManifestAnchors: Array<{ catalogPath: string }> = [];
  let signedManifestSha256 = '0'.repeat(64);
  try {
    const plaintext = createSqliteSnapshotFile(db, snapshotPath);
    const snapshotSha256 = sha256(plaintext);
    const artifactSets = collectArtifactManifests(options.artifactProviders, {
      installationId: installId,
      createdAt,
      snapshotPath,
      databaseSnapshotSha256: snapshotSha256,
      artifactRootPath,
    });
    const coverage = artifactCoverage(artifactSets);
    const encrypted = encryptSnapshotBytes({
      plaintext,
      recipientPublicKeyPem: recoveryEpoch.publicKeyPem,
      recipientKeyFingerprint: recoveryEpoch.publicKeyFingerprint,
      keyEpochId: recoveryEpoch.id,
    });
    const packageBytes = Buffer.from(encrypted.packageBytes);
    const unsignedManifest: BackupManifestV2 = {
      formatVersion: 2,
      backupId: id,
      backupSequence,
      installationId: installId,
      createdAt,
      kind: options.kind,
      appVersion: options.appVersion,
      schemaVersion: SCHEMA_VERSION,
      snapshotSha256,
      snapshotBytes: plaintext.byteLength,
      payloadSha256: sha256(packageBytes),
      payloadBytes: packageBytes.length,
      encryption: {
        algorithm: 'RSA_OAEP_SHA256+AES_256_GCM',
        recipientKeyFingerprint: recoveryEpoch.publicKeyFingerprint,
        recoveryKeyEpochId: recoveryEpoch.id,
      },
      authenticity: {
        signatureAlgorithm: 'Ed25519',
        signingKeyFingerprint: signingEpoch.publicKeyFingerprint,
        signingKeyEpochId: signingEpoch.id,
        signedManifestSha256: '0'.repeat(64),
      },
      artifactCoverage: coverage,
      artifactSets,
      copyCustody: { custodyRequired: true, catalogAnchorRequired: true },
    };
    const signingPayload = backupManifestSigningPayload(unsignedManifest);
    signedManifestSha256 = canonicalPayloadHash(signingPayload);
    const manifest = validateBackupManifestV2({
      ...unsignedManifest,
      authenticity: { ...unsignedManifest.authenticity, signedManifestSha256 },
    });
    const manifestJson = canonicalJson(manifest);
    const signature = options.signer.signPayload(signingPayload);
    if (!verifyEd25519Payload(signingPayload, signature, signingEpoch.publicKeyPem)) {
      fail('signing_key_mismatch', 'signer private key does not correspond to the active registered signing public key');
    }

    writeExclusiveFsync(packagePath, packageBytes);
    writeExclusiveFsync(manifestPath, manifestJson);
    writeExclusiveFsync(signaturePath, signature);
    const anchors = catalogs.map((catalog) => {
      const anchor = appendBackupCatalogAnchor({
        catalogPath: catalog.catalogPath,
        signer: options.signer,
        anchorKind: 'manifest',
        backupId: id,
        installationId: installId,
        anchorPayloadSha256: signedManifestSha256,
        backupSequence,
      });
      appendedManifestAnchors.push({ catalogPath: catalog.catalogPath });
      return { catalogPath: catalog.catalogPath, anchor };
    });
    return withEvidenceTransaction(db, () => {
      db.prepare(`INSERT INTO backup_inventory(
        id,installation_id,backup_sequence,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status,retention_class
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, installId, backupSequence, createdAt, actor.userId, options.kind, 'created', options.appVersion, SCHEMA_VERSION,
        snapshotPath, snapshotSha256, plaintext.byteLength, manifestJson, manifestPath, canonicalPayloadHash(manifest), 'unverified', 'interval',
      );
      db.prepare(`INSERT INTO backup_payload_protection(
        backup_id,payload_format_version,payload_path,payload_sha256,payload_bytes,plaintext_sha256,plaintext_bytes,encryption_algorithm,recovery_key_epoch_id,wrapped_dek_sha256,signature_algorithm,signature,signing_key_epoch_id,signed_manifest_sha256,artifact_coverage,created_at,created_by_actor_id
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id,
        1,
        packagePath,
        manifest.payloadSha256,
        manifest.payloadBytes,
        snapshotSha256,
        plaintext.byteLength,
        'RSA_OAEP_SHA256+AES_256_GCM',
        recoveryEpoch.id,
        sha256(Buffer.from(encrypted.envelope.wrappedDekBase64, 'base64')),
        'Ed25519',
        signature,
        signingEpoch.id,
        signedManifestSha256,
        coverage,
        createdAt,
        actor.userId,
      );
      for (const { catalogPath, anchor } of anchors) {
        db.prepare(`INSERT INTO backup_catalog_anchors(
          id,backup_id,anchor_kind,anchor_payload_sha256,catalog_sequence,backup_sequence,previous_anchor_sha256,anchor_sha256,signature,signing_key_fingerprint,catalog_path,status,created_at,actor_id
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          `bca_${randomUUID()}`, id, 'manifest', signedManifestSha256, anchor.catalogSequence, anchor.backupSequence, anchor.previousAnchorSha256, backupCatalogAnchorChainHash(anchor), anchor.signature, anchor.signingKeyFingerprint, catalogPath, 'written', anchor.anchoredAt, actor.userId,
        );
      }
      writeProtectedAudit(db, {
        actor,
        action: 'backup.create',
        objectType: 'backup',
        objectId: id,
        outcome: 'success',
        after: {
          kind: options.kind,
          protected: true,
          formatVersion: 2,
          snapshotSha256,
          snapshotBytes: plaintext.byteLength,
          payloadSha256: manifest.payloadSha256,
          payloadBytes: manifest.payloadBytes,
          artifactCoverage: coverage,
          artifactSetCount: artifactSets.length,
          catalogAnchorCount: anchors.length,
          authenticityStatus: 'unverified',
        },
      });
      return getBackup(db, id);
    });
  } catch (error) {
    for (const path of writtenPaths) rmSync(path, { force: true });
    rmSync(artifactRootPath, { recursive: true, force: true });
    for (const appended of appendedManifestAnchors) {
      try {
        appendBackupCatalogAnchor({
          catalogPath: appended.catalogPath,
          signer: options.signer,
          anchorKind: 'verification',
          backupId: id,
          installationId: installId,
          anchorPayloadSha256: canonicalPayloadHash({
            formatVersion: 1,
            backupId: id,
            backupSequence,
            installationId: installId,
            result: 'aborted_before_inventory_commit',
            signedManifestSha256,
            abortedAt: nowIso(),
          }),
          backupSequence,
        });
      } catch {
        // The original creation failure remains authoritative; compensation is best-effort
        // because the catalog failure domain may be the reason creation failed.
      }
    }
    throw error;
  }
}

interface ProtectionRow {
  payload_path: string;
  payload_sha256: string;
  payload_bytes: number;
  plaintext_sha256: string;
  plaintext_bytes: number;
  signature: string;
  signing_key_epoch_id: string;
  signed_manifest_sha256: string;
  artifact_coverage: BackupManifestV2['artifactCoverage'];
}
interface KeyRow {
  id: string;
  key_kind: string;
  public_key_pem: string;
  public_key_fingerprint: string;
  status: 'active' | 'retired' | 'compromised';
}
interface AnchorRow {
  id: string;
  anchor_payload_sha256: string;
  signature: string;
  signing_key_fingerprint: string;
  catalog_path: string;
}
interface VerificationComputation {
  result: 'pass' | 'fail' | 'blocked';
  payloadHashMatch: boolean | null;
  manifestHashMatch: boolean | null;
  signatureValid: boolean | null;
  catalogAnchorValid: boolean | null;
  artifactScanResult: 'pass' | 'skipped_interface_only' | 'fail' | null;
  reason: string;
  updateAnchor: boolean;
  verificationAnchorEvidence: boolean;
}

interface CatalogHeadMirrorRow {
  catalog_sequence: number;
  anchor_sha256: string;
}

function catalogContinuityFailure(db: DatabaseSync, backup: BackupRecord, catalogPath: string, anchors: ReturnType<typeof readBackupCatalogAnchors>): string | null {
  if (anchors.length === 0) return 'catalog continuity head is missing';
  let highestManifestBackupSequence = 0;
  for (const anchor of anchors) {
    if (anchor.installationId !== backup.installationId) return 'catalog continuity contains a foreign installation anchor';
    if (anchor.anchorKind === 'manifest') highestManifestBackupSequence = Math.max(highestManifestBackupSequence, anchor.backupSequence);
    const key = db.prepare(`SELECT id,key_kind,public_key_pem,public_key_fingerprint,status
      FROM backup_key_epochs WHERE public_key_fingerprint=?`).get(anchor.signingKeyFingerprint) as KeyRow | undefined;
    if (!key || key.key_kind !== 'signing' || key.status === 'compromised') {
      return 'catalog continuity contains an anchor with a missing or compromised signing key';
    }
    if (!verifyEd25519Payload(backupCatalogAnchorSigningPayload(anchor), anchor.signature, key.public_key_pem)) {
      return 'catalog continuity contains an anchor with an invalid Ed25519 signature';
    }
  }
  const head = anchors[anchors.length - 1];
  const mirror = db.prepare(`SELECT catalog_sequence,anchor_sha256 FROM backup_catalog_anchors
    WHERE catalog_path=? ORDER BY catalog_sequence DESC LIMIT 1`).get(catalogPath) as CatalogHeadMirrorRow | undefined;
  if (!mirror) return 'catalog continuity mirror is missing; catalog state cannot be reconciled with inventory evidence';
  if (mirror.catalog_sequence !== head.catalogSequence || mirror.anchor_sha256 !== backupCatalogAnchorChainHash(head)) {
    return 'catalog head continuity mismatch; rollback, truncation, or unreconciled fork is refused';
  }
  const inventoryHead = db.prepare('SELECT COALESCE(MAX(backup_sequence),0) AS max_sequence FROM backup_inventory WHERE installation_id=?')
    .get(backup.installationId) as { max_sequence: number };
  if (highestManifestBackupSequence < inventoryHead.max_sequence) {
    return 'catalog continuity does not include the latest inventory backup sequence; rollback tail is refused';
  }
  return null;
}

function scanProtectedArtifactSets(
  manifest: BackupManifestV2,
  payloadPath: string,
  backupId: string,
): { artifactScanResult: VerificationComputation['artifactScanResult']; reason: string | null } {
  if (manifest.artifactCoverage === 'database_only_no_external_bytes_claimed') {
    return { artifactScanResult: null, reason: null };
  }
  if (manifest.artifactCoverage === 'database_plus_interface_manifest_only') {
    return { artifactScanResult: 'skipped_interface_only', reason: null };
  }
  if (manifest.artifactSets.length !== 1 || manifest.artifactSets[0].artifactSetId !== 'attachment-external-bytes') {
    return { artifactScanResult: 'fail', reason: 'external-byte coverage is missing its attachment artifact set metadata' };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(backupId)) {
    return { artifactScanResult: 'fail', reason: 'backup id cannot safely derive the artifact package location' };
  }
  const artifact = manifest.artifactSets[0];
  if (artifact.copyStatus !== 'verified') {
    return { artifactScanResult: 'fail', reason: 'external-byte coverage requires verified artifact copy status' };
  }
  const artifactDirectory = join(dirname(payloadPath), `${backupId}.artifacts`, artifact.artifactSetId);
  const scan = verifyAttachmentArtifactPackage({
    artifactDirectory,
    installationId: manifest.installationId,
    databaseSnapshotSha256: manifest.snapshotSha256,
    blobCount: artifact.blobCount,
    totalBytes: artifact.totalBytes,
    blobIndexSha256: artifact.blobIndexSha256,
    malwareScanPosture: artifact.malwareScanPosture,
  });
  return scan.result === 'pass'
    ? { artifactScanResult: 'pass', reason: null }
    : { artifactScanResult: 'fail', reason: scan.reason ?? 'attachment artifact byte scan failed' };
}

function computeAuthenticity(db: DatabaseSync, backup: BackupRecord, catalogPath: string): VerificationComputation {
  const trusted = findTrustedBackupCatalogConfig(db, catalogPath);
  if (!trusted) {
    return {
      result: 'blocked', payloadHashMatch: null, manifestHashMatch: null, signatureValid: null,
      catalogAnchorValid: false, artifactScanResult: null,
      reason: 'catalog path is not the canonical path of an active owner-approved controlled write-protected separated catalog configuration',
      updateAnchor: false,
      verificationAnchorEvidence: false,
    };
  }
  const protection = db.prepare(`SELECT payload_path,payload_sha256,payload_bytes,plaintext_sha256,plaintext_bytes,signature,signing_key_epoch_id,signed_manifest_sha256,artifact_coverage
    FROM backup_payload_protection WHERE backup_id=?`).get(backup.id) as ProtectionRow | undefined;
  const anchorRow = db.prepare(`SELECT id,anchor_payload_sha256,signature,signing_key_fingerprint,catalog_path
    FROM backup_catalog_anchors WHERE backup_id=? AND anchor_kind='manifest' AND catalog_path=?
    ORDER BY created_at DESC,id DESC LIMIT 1`).get(backup.id, trusted.catalogPath) as AnchorRow | undefined;
  if (!protection) {
    return {
      result: 'fail', payloadHashMatch: false, manifestHashMatch: false, signatureValid: false,
      catalogAnchorValid: false, artifactScanResult: null, reason: 'protected payload metadata is missing', updateAnchor: true, verificationAnchorEvidence: true,
    };
  }

  let payloadHashMatch: boolean | null = false;
  let manifestHashMatch: boolean | null = false;
  let signatureValid: boolean | null = false;
  let catalogAnchorValid: boolean | null = false;
  try {
    const manifestText = readFileSync(canonicalExistingLocalPath(backup.manifestPath), 'utf8');
    const inventoryManifestMatch = manifestText === backup.manifestJson && sha256Text(manifestText) === backup.manifestSha256;
    const manifest = parseBackupManifestV2(manifestText);
    if (manifest.backupId !== backup.id || manifest.installationId !== backup.installationId) {
      throw new Error('manifest backup id or installation id does not match inventory');
    }

    const payloadPath = canonicalExistingLocalPath(protection.payload_path);
    const packageBytes = readFileSync(payloadPath);
    payloadHashMatch = sha256(packageBytes) === manifest.payloadSha256
      && packageBytes.length === manifest.payloadBytes
      && protection.payload_sha256 === manifest.payloadSha256
      && protection.payload_bytes === manifest.payloadBytes
      && protection.plaintext_sha256 === manifest.snapshotSha256
      && protection.plaintext_bytes === manifest.snapshotBytes;

    const keyRow = db.prepare(`SELECT id,key_kind,public_key_pem,public_key_fingerprint,status
      FROM backup_key_epochs WHERE id=?`).get(manifest.authenticity.signingKeyEpochId) as KeyRow | undefined;
    const keyUsable = keyRow !== undefined
      && keyRow.key_kind === 'signing'
      && keyRow.public_key_fingerprint === manifest.authenticity.signingKeyFingerprint
      && (keyRow.status === 'active' || keyRow.status === 'retired');
    const signingPayload = backupManifestSigningPayload(manifest);
    const signedHash = canonicalPayloadHash(signingPayload);
    const signedHashMatch = signedHash === manifest.authenticity.signedManifestSha256 && signedHash === protection.signed_manifest_sha256;
    const signaturePath = join(dirname(payloadPath), `${backup.id}.sig`);
    const signatureText = readFileSync(canonicalExistingLocalPath(signaturePath), 'utf8');
    signatureValid = keyUsable
      && signedHashMatch
      && protection.signing_key_epoch_id === manifest.authenticity.signingKeyEpochId
      && protection.signature === signatureText
      && keyRow !== undefined
      && verifyEd25519Payload(signingPayload, signatureText, keyRow.public_key_pem);
    manifestHashMatch = inventoryManifestMatch && signedHashMatch;

    if (!existsSync(trusted.catalogPath)) {
      catalogAnchorValid = false;
      return {
        result: anchorRow ? 'fail' : 'blocked', payloadHashMatch, manifestHashMatch, signatureValid,
        catalogAnchorValid, artifactScanResult: null,
        reason: anchorRow ? 'catalog file is missing after a recorded anchor write; rollback or removal is refused' : 'catalog anchor is missing',
        updateAnchor: Boolean(anchorRow),
        verificationAnchorEvidence: false,
      };
    }
    const anchors = readBackupCatalogAnchors(trusted.catalogPath);
    const continuityFailure = catalogContinuityFailure(db, backup, trusted.catalogPath, anchors);
    if (continuityFailure !== null) {
      catalogAnchorValid = false;
      return {
        result: 'fail', payloadHashMatch, manifestHashMatch, signatureValid,
        catalogAnchorValid, artifactScanResult: null,
        reason: continuityFailure,
        updateAnchor: true,
        verificationAnchorEvidence: false,
      };
    }
    const anchor = anchors.find((candidate) => candidate.backupId === backup.id && candidate.anchorKind === 'manifest');
    if (!anchor) {
      catalogAnchorValid = false;
      return {
        result: anchorRow ? 'fail' : 'blocked', payloadHashMatch, manifestHashMatch, signatureValid,
        catalogAnchorValid, artifactScanResult: null,
        reason: anchorRow ? 'recorded catalog anchor is absent; catalog rollback or truncation is refused' : 'catalog anchor is missing',
        updateAnchor: Boolean(anchorRow),
        verificationAnchorEvidence: false,
      };
    }
    catalogAnchorValid = keyUsable
      && anchor.installationId === backup.installationId
      && anchor.anchorPayloadSha256 === manifest.authenticity.signedManifestSha256
      && anchor.backupSequence === manifest.backupSequence
      && anchor.backupSequence === backup.backupSequence
      && anchor.signingKeyFingerprint === manifest.authenticity.signingKeyFingerprint
      && anchorRow !== undefined
      && anchorRow.anchor_payload_sha256 === anchor.anchorPayloadSha256
      && anchorRow.signature === anchor.signature
      && anchorRow.signing_key_fingerprint === anchor.signingKeyFingerprint
      && keyRow !== undefined
      && verifyEd25519Payload(backupCatalogAnchorSigningPayload(anchor), anchor.signature, keyRow.public_key_pem);

    const artifactScan = scanProtectedArtifactSets(manifest, payloadPath, backup.id);
    const artifactScanResult = artifactScan.artifactScanResult;
    const artifactEvidenceValid = manifest.artifactCoverage === 'database_plus_external_bytes'
      ? artifactScanResult === 'pass'
      : artifactScanResult !== 'fail';
    const pass = payloadHashMatch === true && manifestHashMatch === true && signatureValid === true && catalogAnchorValid === true && artifactEvidenceValid;
    const reason = pass ? '' : !keyRow
      ? 'signing key epoch is missing or mismatched'
      : keyRow.status === 'compromised'
        ? 'signing key epoch is compromised and cannot authenticate backups'
        : payloadHashMatch !== true
          ? 'encrypted payload hash, byte size, or protection metadata mismatch'
          : manifestHashMatch !== true
            ? 'manifest canonical hash, inventory metadata, or signed manifest hash mismatch'
            : signatureValid !== true
              ? 'Ed25519 manifest signature verification failed'
              : catalogAnchorValid !== true
                ? 'catalog anchor hash, rollback protection, key, or signature verification failed'
                : artifactScan.reason ?? 'artifact byte scan failed for external-byte coverage';
    return {
      result: pass ? 'pass' : 'fail', payloadHashMatch, manifestHashMatch, signatureValid,
      catalogAnchorValid, artifactScanResult, reason, updateAnchor: true, verificationAnchorEvidence: true,
    };
  } catch (error) {
    return {
      result: 'fail', payloadHashMatch, manifestHashMatch, signatureValid,
      catalogAnchorValid, artifactScanResult: null,
      reason: error instanceof Error ? error.message : String(error),
      updateAnchor: true,
      verificationAnchorEvidence: !(error instanceof Error && error.message.startsWith('backup catalog')),
    };
  }
}

function insertCatalogAnchorMirror(db: DatabaseSync, input: {
  backupId: string;
  anchorKind: 'manifest' | 'verification';
  anchor: ReturnType<typeof appendBackupCatalogAnchor>;
  catalogPath: string;
  status: 'written' | 'verified' | 'failed' | 'refused';
  actorUserId: string;
}): void {
  db.prepare(`INSERT INTO backup_catalog_anchors(
    id,backup_id,anchor_kind,anchor_payload_sha256,catalog_sequence,backup_sequence,previous_anchor_sha256,anchor_sha256,signature,signing_key_fingerprint,catalog_path,status,created_at,actor_id
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    `bca_${randomUUID()}`,
    input.backupId,
    input.anchorKind,
    input.anchor.anchorPayloadSha256,
    input.anchor.catalogSequence,
    input.anchor.backupSequence,
    input.anchor.previousAnchorSha256,
    backupCatalogAnchorChainHash(input.anchor),
    input.anchor.signature,
    input.anchor.signingKeyFingerprint,
    input.catalogPath,
    input.status,
    input.anchor.anchoredAt,
    input.actorUserId,
  );
}

function finalizeVerification(
  db: DatabaseSync,
  actor: ActorContext,
  backupId: string,
  catalogPath: string,
  computation: VerificationComputation,
  signer: BackupSigner,
): ProtectedVerificationResult {
  const id = `bpv_${randomUUID()}`;
  const verifiedAt = nowIso();
  const result: ProtectedVerificationResult = {
    id,
    backupId,
    copyPackageId: null,
    verificationKind: 'catalog_anchor',
    result: computation.result,
    payloadHashMatch: computation.payloadHashMatch,
    manifestHashMatch: computation.manifestHashMatch,
    signatureValid: computation.signatureValid,
    catalogAnchorValid: computation.catalogAnchorValid,
    artifactScanResult: computation.artifactScanResult,
    reason: computation.reason === '' ? null : computation.reason,
  };
  const inventoryStatus = computation.result === 'pass' ? 'verified' : computation.result === 'fail' ? 'failed' : 'unverified';
  const backup = getBackup(db, backupId);
  const evidencePayload = {
    formatVersion: 1 as const,
    verificationId: id,
    backupId,
    backupSequence: backup.backupSequence,
    installationId: backup.installationId,
    catalogPath,
    verifiedAt,
    verificationKind: 'catalog_anchor' as const,
    result: computation.result,
    payloadHashMatch: computation.payloadHashMatch,
    manifestHashMatch: computation.manifestHashMatch,
    signatureValid: computation.signatureValid,
    catalogAnchorValid: computation.catalogAnchorValid,
    artifactScanResult: computation.artifactScanResult,
    reason: result.reason,
  };
  const verificationPayloadSha256 = canonicalPayloadHash(evidencePayload);
  const verificationAnchor = computation.verificationAnchorEvidence
    ? appendBackupCatalogAnchor({
        catalogPath,
        signer,
        anchorKind: 'verification',
        backupId,
        installationId: backup.installationId,
        anchorPayloadSha256: verificationPayloadSha256,
        backupSequence: backup.backupSequence,
      })
    : null;
  const evidenceJson = canonicalJson({
    ...evidencePayload,
    verificationAnchorSequence: verificationAnchor?.catalogSequence ?? null,
    verificationAnchorSha256: verificationAnchor === null ? null : backupCatalogAnchorChainHash(verificationAnchor),
  });
  withEvidenceTransaction(db, () => {
    db.prepare(`INSERT INTO backup_protected_verifications(
      id,backup_id,copy_package_id,verified_at,actor_id,verification_kind,result,payload_hash_match,manifest_hash_match,signature_valid,catalog_anchor_valid,artifact_scan_result,reason,evidence_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id,
      backupId,
      null,
      verifiedAt,
      actor.userId,
      'catalog_anchor',
      computation.result,
      computation.payloadHashMatch === null ? null : Number(computation.payloadHashMatch),
      computation.manifestHashMatch === null ? null : Number(computation.manifestHashMatch),
      computation.signatureValid === null ? null : Number(computation.signatureValid),
      computation.catalogAnchorValid === null ? null : Number(computation.catalogAnchorValid),
      computation.artifactScanResult,
      result.reason,
      evidenceJson,
    );
    db.prepare('UPDATE backup_inventory SET authenticity_status=? WHERE id=?').run(inventoryStatus, backupId);
    if (verificationAnchor !== null) {
      insertCatalogAnchorMirror(db, {
        backupId,
        anchorKind: 'verification',
        anchor: verificationAnchor,
        catalogPath,
        status: 'written',
        actorUserId: actor.userId,
      });
    }
    if (computation.updateAnchor) {
      db.prepare(`UPDATE backup_catalog_anchors SET status=?, verified_at=? WHERE backup_id=? AND anchor_kind='manifest' AND catalog_path=?`).run(
        computation.result === 'pass' ? 'verified' : computation.result === 'fail' ? 'failed' : 'refused',
        verifiedAt,
        backupId,
        catalogPath,
      );
    }
    writeProtectedAudit(db, {
      actor,
      action: 'backup.protected_verify',
      objectType: 'backup',
      objectId: backupId,
      outcome: computation.result === 'pass' ? 'success' : computation.result === 'blocked' ? 'denied' : 'error',
      reason: result.reason ?? undefined,
      after: {
        verificationId: id,
        result: computation.result,
        payloadHashMatch: computation.payloadHashMatch,
        manifestHashMatch: computation.manifestHashMatch,
        signatureValid: computation.signatureValid,
        catalogAnchorValid: computation.catalogAnchorValid,
        artifactScanResult: computation.artifactScanResult,
      },
    });
  });
  return result;
}

export function verifyProtectedBackupAuthenticity(db: DatabaseSync, actor: ActorContext, backupId: string, options: {
  catalogPath: string;
  signer: BackupSigner;
}): ProtectedVerificationResult {
  authorize(db, actor, 'verify', 'backup.protected_verify');
  signerShape(options.signer);
  let signerAnchoringAvailable = true;
  try {
    const signingEpoch = activeBackupKey(db, 'signing');
    signerAnchoringAvailable = options.signer.keyEpochId === signingEpoch.id && options.signer.publicKeyFingerprint === signingEpoch.publicKeyFingerprint;
  } catch {
    signerAnchoringAvailable = false;
  }
  const backup = getBackup(db, backupId);
  const trusted = findTrustedBackupCatalogConfig(db, options.catalogPath);
  const computation = computeAuthenticity(db, backup, options.catalogPath);
  const terminalFailure = backup.authenticityStatus === 'failed' && computation.result === 'pass'
    ? {
        ...computation,
        result: 'fail' as const,
        reason: 'prior authenticity failure cannot be overridden by reverification; only the separate owner-written incident risk path may record the owner decision',
      }
    : computation;
  const anchoredComputation = signerAnchoringAvailable
    ? terminalFailure
    : {
        ...terminalFailure,
        result: terminalFailure.result === 'pass' ? 'blocked' as const : terminalFailure.result,
        reason: terminalFailure.result === 'pass'
          ? 'verification evidence cannot be anchored because the signer is not bound to the active signing key epoch'
          : terminalFailure.reason,
        verificationAnchorEvidence: false,
      };
  return finalizeVerification(db, actor, backupId, trusted?.catalogPath ?? options.catalogPath, anchoredComputation, options.signer);
}
