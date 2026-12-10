import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import {
  catalogInput,
  cleanupRoot,
  ownerActor,
  recoveryKeys,
  registerProtectedKeys,
  signingKeys,
  tempRoot,
} from './helpers/backup-protected-fixture.ts';
import {
  moveToQuarantine,
  resolveAttachmentRoot,
  writeBlobAtomic,
  type AttachmentBlobMetadata,
  type AttachmentStorageRoot,
} from '../src/attachments/storage.ts';
import {
  createAttachmentArtifactProvider,
} from '../src/backup/attachment-artifact-provider.ts';
import { parseAttachmentArtifactIndex } from '../src/backup/attachment-artifact-index.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { parseBackupManifestV2 } from '../src/backup/manifest.ts';
import {
  createProtectedBackup,
  verifyProtectedBackupCopyPackage,
} from '../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../src/backup/restore-drill.ts';
import { createEd25519Signer, type BackupSigner } from '../src/backup/signing.ts';
import type { BackupRecord } from '../src/backup/service.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { canonicalJson } from '../src/lib/canonical-json.ts';

const STORE_FINGERPRINT = 'f'.repeat(64);

// Approved destination replication and custody orchestration remain closed substrate
// work. This integration evidence therefore stages a copy-package directory directly
// and exercises only the approved read-only copy-package verifier; it does not claim
// live copy activation, production readiness, production attachment activation, or
// malware safety. The drill remains scratch-only.

interface SeededBlob {
  metadata: AttachmentBlobMetadata;
  bytes: Buffer;
  blobState: 'active' | 'quarantined';
  attachmentStatus: 'active' | 'quarantined' | 'tombstoned';
}

interface IntegrationFixture {
  db: DatabaseSync;
  owner: ActorContext;
  dir: string;
  backupRoot: string;
  catalogPath: string;
  signer: BackupSigner;
  storage: AttachmentStorageRoot;
  seeded: SeededBlob[];
  backup: BackupRecord;
  artifactDirectory: string;
}

function insertBlob(db: DatabaseSync, metadata: AttachmentBlobMetadata, state: 'active' | 'quarantined'): void {
  db.prepare(`INSERT INTO attachment_blobs(
    sha256, byte_size, mime_type, storage_key, state, first_seen_at, first_uploaded_by
  ) VALUES (?,?,?,?,?,?,?)`).run(
    metadata.sha256,
    metadata.byteSize,
    'image/jpeg',
    metadata.storageKey,
    state,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
  );
}

function insertAttachment(
  db: DatabaseSync,
  input: { id: string; blob: AttachmentBlobMetadata; status: 'active' | 'quarantined' | 'tombstoned' },
): void {
  db.prepare(`INSERT INTO attachments(
    id, blob_sha256, original_filename, mime_type, byte_size, capture_source,
    normalization_json, status, uploaded_at, uploaded_by, location_id, upload_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    input.id,
    input.blob.sha256,
    `${input.id}.jpg`,
    'image/jpeg',
    input.blob.byteSize,
    'file_picker',
    '{"reencoded":true}',
    input.status,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
    1,
    `ik-${input.id}`,
  );
}

function seedActiveTombstonedAndQuarantinedEvidence(db: DatabaseSync, storage: AttachmentStorageRoot): SeededBlob[] {
  const activeBytes = Buffer.from('active end-to-end attachment evidence', 'utf8');
  const quarantinedBytes = Buffer.from('quarantined end-to-end opaque attachment evidence', 'utf8');
  const tombstonedBytes = Buffer.from('tombstoned end-to-end attachment evidence', 'utf8');
  const activeMetadata = writeBlobAtomic(storage, activeBytes);
  const quarantinedMetadata = writeBlobAtomic(storage, quarantinedBytes);
  moveToQuarantine(storage, quarantinedMetadata);
  const tombstonedMetadata = writeBlobAtomic(storage, tombstonedBytes);

  const seeded: SeededBlob[] = [
    { metadata: activeMetadata, bytes: activeBytes, blobState: 'active', attachmentStatus: 'active' },
    { metadata: quarantinedMetadata, bytes: quarantinedBytes, blobState: 'quarantined', attachmentStatus: 'quarantined' },
    { metadata: tombstonedMetadata, bytes: tombstonedBytes, blobState: 'active', attachmentStatus: 'tombstoned' },
  ];
  for (const [index, blob] of seeded.entries()) {
    insertBlob(db, blob.metadata, blob.blobState);
    insertAttachment(db, { id: `att-end-to-end-${index}`, blob: blob.metadata, status: blob.attachmentStatus });
  }
  return seeded;
}

function createIntegrationFixture(): IntegrationFixture {
  const db = openIdentityTestDb();
  const owner = ownerActor(db);
  const dir = tempRoot();
  try {
    const backupRoot = join(dir, 'backup');
    const catalogDir = join(dir, 'catalog');
    mkdirSync(backupRoot, { recursive: true, mode: 0o700 });
    mkdirSync(catalogDir, { recursive: true, mode: 0o700 });
    const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(catalogPath));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    const storage = resolveAttachmentRoot({ configuredRoot: join(dir, 'data') });
    const seeded = seedActiveTombstonedAndQuarantinedEvidence(db, storage);
    const backup = createProtectedBackup(db, owner, {
      backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
      artifactProviders: [createAttachmentArtifactProvider({
        sourceRoot: storage.rootPath,
        storeFingerprint: STORE_FINGERPRINT,
      })],
    });
    return {
      db,
      owner,
      dir,
      backupRoot,
      catalogPath,
      signer,
      storage,
      seeded,
      backup,
      artifactDirectory: join(backupRoot, backup.installationId, `${backup.id}.artifacts`, 'attachment-external-bytes'),
    };
  } catch (error) {
    db.close();
    cleanupRoot(dir);
    throw error;
  }
}

function closeFixture(fixture: IntegrationFixture): void {
  fixture.db.close();
  cleanupRoot(fixture.dir);
}

function sourcePackageDirectory(fixture: IntegrationFixture): string {
  return join(fixture.backupRoot, fixture.backup.installationId);
}

function stageCopyPackage(fixture: IntegrationFixture): string {
  const copyDirectory = join(fixture.dir, 'staged-copy-package');
  mkdirSync(copyDirectory, { recursive: true, mode: 0o700 });
  const sourceDirectory = sourcePackageDirectory(fixture);
  for (const suffix of ['ksbrpkg', 'manifest.v2.json', 'sig']) {
    copyFileSync(join(sourceDirectory, `${fixture.backup.id}.${suffix}`), join(copyDirectory, `${fixture.backup.id}.${suffix}`));
  }
  cpSync(
    join(sourceDirectory, `${fixture.backup.id}.artifacts`),
    join(copyDirectory, `${fixture.backup.id}.artifacts`),
    { recursive: true },
  );
  return copyDirectory;
}

function copiedArtifactDirectory(fixture: IntegrationFixture, copyDirectory: string): string {
  return join(copyDirectory, `${fixture.backup.id}.artifacts`, 'attachment-external-bytes');
}

function artifactBlobPath(artifactDirectory: string, sha256: string): string {
  return join(artifactDirectory, 'blobs', sha256.slice(0, 2), sha256);
}

function verifyStagedCopy(fixture: IntegrationFixture, copyDirectory: string) {
  return verifyProtectedBackupCopyPackage(fixture.db, fixture.backup.id, { copyPackageDirectory: copyDirectory });
}

function runScratchDrill(fixture: IntegrationFixture) {
  return runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot: join(fixture.dir, 'scratch'),
    appVersion: '0.1.0-test',
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    runNegativeTamperCase: true,
  });
}


function latestDrillRow(db: DatabaseSync, backupId: string): Record<string, unknown> {
  return db.prepare(`SELECT status,artifact_scan_result,semantic_counts_json,evidence_json,error
    FROM backup_restore_drill_runs WHERE backup_id=? ORDER BY finished_at DESC,id DESC LIMIT 1`).get(backupId) as Record<string, unknown>;
}

function mutateArtifactEverywhere(
  fixture: IntegrationFixture,
  copyDirectory: string,
  mutation: 'delete' | 'corrupt',
): void {
  const target = fixture.seeded[0];
  for (const artifactDirectory of [fixture.artifactDirectory, copiedArtifactDirectory(fixture, copyDirectory)]) {
    const path = artifactBlobPath(artifactDirectory, target.metadata.sha256);
    if (mutation === 'delete') {
      rmSync(path, { force: true });
    } else {
      const bytes = Buffer.from(readFileSync(path));
      bytes[0] = (bytes[0] ?? 0) ^ 0xff;
      writeFileSync(path, bytes, { mode: 0o600 });
    }
  }
}

function mutateArtifactIndexSnapshotHashEverywhere(fixture: IntegrationFixture, copyDirectory: string): void {
  for (const artifactDirectory of [fixture.artifactDirectory, copiedArtifactDirectory(fixture, copyDirectory)]) {
    const indexPath = join(artifactDirectory, 'index.json');
    const parsed = JSON.parse(readFileSync(indexPath, 'utf8')) as Record<string, unknown>;
    const original = String(parsed.databaseSnapshotSha256);
    parsed.databaseSnapshotSha256 = `${original.startsWith('0') ? '1' : '0'}${original.slice(1)}`;
    writeFileSync(indexPath, canonicalJson(parsed), { mode: 0o600 });
  }
}

test('active tombstoned and quarantined attachment evidence passes protected backup and scratch drill while raw staged copy remains closed', () => {
  const fixture = createIntegrationFixture();
  try {
    const manifest = parseBackupManifestV2(fixture.backup.manifestJson);
    assert.equal(manifest.artifactCoverage, 'database_plus_external_bytes');
    assert.equal(manifest.artifactSets.length, 1);
    const artifact = manifest.artifactSets[0];
    assert.equal(artifact.copyStatus, 'verified');
    assert.equal(artifact.blobCount, 3);
    assert.equal(artifact.totalBytes, fixture.seeded.reduce((total, blob) => total + blob.bytes.byteLength, 0));
    assert.equal(artifact.malwareScanPosture, 'not_scanned_opaque_evidence_no_safety_claim');

    const packagedIndex = parseAttachmentArtifactIndex(readFileSync(join(fixture.artifactDirectory, 'index.json'), 'utf8'));
    assert.equal(packagedIndex.blobCount, 3);
    assert.equal(packagedIndex.blobs.filter((blob) => blob.state === 'active').length, 2);
    assert.equal(packagedIndex.blobs.filter((blob) => blob.state === 'quarantined').length, 1);
    assert.equal(packagedIndex.blobs.reduce((total, blob) => total + blob.tombstonedAttachmentCount, 0), 1);
    assert.ok(packagedIndex.blobs.every((blob) => blob.referencedAttachmentCount === 1));
    for (const blob of fixture.seeded) {
      assert.deepEqual(readFileSync(artifactBlobPath(fixture.artifactDirectory, blob.metadata.sha256)), blob.bytes);
    }

    const copyDirectory = stageCopyPackage(fixture);
    const copy = verifyStagedCopy(fixture, copyDirectory);
    assert.equal(copy.result, 'fail');
    assert.equal(copy.payloadHashMatch, true);
    assert.equal(copy.manifestHashMatch, true);
    assert.equal(copy.signatureValid, true);
    assert.equal(copy.artifactScanResult, 'pass');
    assert.match(copy.reason ?? '', /plaintext|internal-only|portable|encrypt/i);
    assert.equal(copy.packageFileCount, null, 'failed portable verification must not report verified package accounting');
    assert.equal(copy.packageBytes, null, 'failed portable verification must not report verified package accounting');
    assert.ok(copy.reason !== null);

    const drill = runScratchDrill(fixture);
    assert.equal(drill.status, 'pass');
    assert.equal(drill.authenticityResult, 'pass');
    assert.equal(drill.scratchRestoreResult, 'pass');
    assert.equal(drill.integrityCheckResult, 'pass');
    assert.equal(drill.semanticSmokeResult, 'pass');
    assert.equal(drill.artifactScanResult, 'pass');
    assert.equal(drill.continuityEnforcementResult, 'pass');
    assert.equal(drill.negativeTamperResult, 'pass');
    assert.equal(drill.productionActivationAttempted, false);
    assert.equal(drill.productionDataTouched, false);
    assert.equal(drill.failureReason, null);

    const drillRow = latestDrillRow(fixture.db, fixture.backup.id);
    assert.equal(drillRow.status, 'pass');
    assert.equal(drillRow.artifact_scan_result, 'pass');
    assert.equal(drillRow.error, null);
    const semanticCounts = JSON.parse(String(drillRow.semantic_counts_json)) as Record<string, unknown>;
    assert.equal(semanticCounts.attachmentArtifactActiveBlobs, 2);
    assert.equal(semanticCounts.attachmentArtifactQuarantinedBlobs, 1);
    const drillEvidence = JSON.parse(String(drillRow.evidence_json)) as Record<string, unknown>;
    assert.equal(drillEvidence.productionActivationAttempted, false);
    assert.equal(drillEvidence.scratchCleanup, 'pass');
    const artifactEvidence = drillEvidence.attachmentArtifactRestore as Record<string, unknown>;
    assert.equal(artifactEvidence.status, 'pass');
    assert.equal(artifactEvidence.scratchOnly, true);
    assert.equal(artifactEvidence.productionActivationAttempted, false);
    assert.equal(artifactEvidence.restoredActive, 2);
    assert.equal(artifactEvidence.restoredQuarantined, 1);
    assert.equal(artifactEvidence.blobCount, 3);
    assert.equal(artifactEvidence.malwareScanPosture, 'not_scanned_opaque_evidence_no_safety_claim');

    const protectedDrillVerification = fixture.db.prepare(`SELECT result,artifact_scan_result,reason,evidence_json
      FROM backup_protected_verifications
      WHERE backup_id=? AND verification_kind='restore_file_drill'
      ORDER BY verified_at DESC,id DESC LIMIT 1`).get(fixture.backup.id) as Record<string, unknown> | undefined;
    assert.ok(protectedDrillVerification);
    assert.equal(protectedDrillVerification.result, 'pass');
    assert.equal(protectedDrillVerification.artifact_scan_result, 'pass');
    assert.equal(protectedDrillVerification.reason, null);
    const protectedEvidence = JSON.parse(String(protectedDrillVerification.evidence_json)) as Record<string, unknown>;
    assert.equal(protectedEvidence.drillRunId, drill.drillRunId);
    assert.equal((protectedEvidence.attachmentArtifactRestore as Record<string, unknown>).blobCount, 3);

    const legacyDrillVerification = fixture.db.prepare(`SELECT result,reason,semantic_counts_json
      FROM backup_verifications
      WHERE backup_id=? AND verification_kind='restore_file_drill'
      ORDER BY verified_at DESC LIMIT 1`).get(fixture.backup.id) as Record<string, unknown> | undefined;
    assert.ok(legacyDrillVerification);
    assert.equal(legacyDrillVerification.result, 'pass');
    assert.equal(legacyDrillVerification.reason, null);
    const legacyCounts = JSON.parse(String(legacyDrillVerification.semantic_counts_json)) as Record<string, unknown>;
    assert.equal(legacyCounts.attachmentArtifactActiveBlobs, 2);
    assert.equal(legacyCounts.attachmentArtifactQuarantinedBlobs, 1);

    const createAudit = fixture.db.prepare(`SELECT outcome,after_json FROM audit_events
      WHERE object_type='backup' AND object_id=? AND action='backup.create'`).get(fixture.backup.id) as Record<string, unknown> | undefined;
    assert.ok(createAudit);
    assert.equal(createAudit.outcome, 'success');
    assert.equal((JSON.parse(String(createAudit.after_json)) as Record<string, unknown>).artifactCoverage, 'database_plus_external_bytes');
    const drillAudit = fixture.db.prepare(`SELECT outcome,after_json FROM audit_events
      WHERE object_type='backup' AND object_id=? AND action='backup.drill'`).get(fixture.backup.id) as Record<string, unknown> | undefined;
    assert.ok(drillAudit);
    assert.equal(drillAudit.outcome, 'success');
    const drillAuditAfter = JSON.parse(String(drillAudit.after_json)) as Record<string, unknown>;
    assert.equal(drillAuditAfter.drillRunId, drill.drillRunId);
    assert.equal(drillAuditAfter.status, 'pass');

    const custody = fixture.db.prepare(`SELECT event_type,evidence_json FROM backup_custody_events
      WHERE backup_id=? ORDER BY id ASC`).all(fixture.backup.id) as Array<Record<string, unknown>>;
    assert.equal(custody.length, 1);
    assert.equal(custody[0].event_type, 'package_created');
    const custodyEvidence = JSON.parse(String(custody[0].evidence_json)) as Record<string, unknown>;
    assert.equal(custodyEvidence.artifactCoverage, 'database_plus_external_bytes');
    assert.equal(custodyEvidence.artifactBlobCount, 3);
    assert.equal(custodyEvidence.artifactBlobBytes, artifact.totalBytes);
  } finally {
    closeFixture(fixture);
  }
});


test('attachment byte metadata inconsistent with the blob index prevents end-to-end backup creation', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    const owner = ownerActor(db);
    const backupRoot = join(dir, 'backup');
    const catalogDir = join(dir, 'catalog');
    mkdirSync(backupRoot, { recursive: true, mode: 0o700 });
    mkdirSync(catalogDir, { recursive: true, mode: 0o700 });
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(join(catalogDir, 'backup-catalog.jsonl')));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    const storage = resolveAttachmentRoot({ configuredRoot: join(dir, 'data') });
    const bytes = Buffer.from('metadata mismatch evidence', 'utf8');
    const metadata = writeBlobAtomic(storage, bytes);
    insertBlob(db, metadata, 'active');
    insertAttachment(db, { id: 'att-end-to-end-mismatch', blob: { ...metadata, byteSize: metadata.byteSize + 1 }, status: 'active' });
    assert.throws(() => createProtectedBackup(db, owner, {
      backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
      artifactProviders: [createAttachmentArtifactProvider({ sourceRoot: storage.rootPath, storeFingerprint: STORE_FINGERPRINT })],
    }), /metadata|byte size|mime|attachment/i);
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});

test('deleted or corrupted packaged artifact bytes fail both staged copy verification and the scratch drill', () => {
  for (const mutation of ['delete', 'corrupt'] as const) {
    const fixture = createIntegrationFixture();
    try {
      const copyDirectory = stageCopyPackage(fixture);
      mutateArtifactEverywhere(fixture, copyDirectory, mutation);

      const copy = verifyStagedCopy(fixture, copyDirectory);
      assert.equal(copy.result, 'fail', mutation);
      assert.equal(copy.artifactScanResult, 'fail', mutation);
      assert.equal(copy.packageFileCount, null, mutation);
      assert.equal(copy.packageBytes, null, mutation);
      assert.match(String(copy.reason), /artifact|missing|filesystem entries|SHA-256|hash/i, mutation);

      const drill = runScratchDrill(fixture);
      assert.equal(drill.status, 'fail', mutation);
      assert.equal(drill.authenticityResult, 'fail', mutation);
      assert.equal(drill.artifactScanResult, 'fail', mutation);
      assert.equal(drill.scratchRestoreResult, 'not_run', `${mutation}: authenticity and artifact evidence must gate scratch restore`);
      assert.equal(drill.productionActivationAttempted, false, mutation);
      assert.equal(drill.productionDataTouched, false, mutation);
      assert.match(String(drill.failureReason), /artifact|missing|filesystem entries|SHA-256|hash/i, mutation);

      const drillRow = latestDrillRow(fixture.db, fixture.backup.id);
      assert.equal(drillRow.status, 'fail', mutation);
      assert.equal(drillRow.artifact_scan_result, 'fail', mutation);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('snapshot metadata mismatch in the artifact index fails staged copy verification and the scratch drill', () => {
  const fixture = createIntegrationFixture();
  try {
    const copyDirectory = stageCopyPackage(fixture);
    mutateArtifactIndexSnapshotHashEverywhere(fixture, copyDirectory);

    const copy = verifyStagedCopy(fixture, copyDirectory);
    assert.equal(copy.result, 'fail');
    assert.equal(copy.artifactScanResult, 'fail');
    assert.match(String(copy.reason), /database snapshot hash|snapshot metadata|manifest metadata/i);

    const drill = runScratchDrill(fixture);
    assert.equal(drill.status, 'fail');
    assert.equal(drill.authenticityResult, 'fail');
    assert.equal(drill.artifactScanResult, 'fail');
    assert.equal(drill.scratchRestoreResult, 'not_run');
    assert.equal(drill.productionActivationAttempted, false);
    assert.equal(drill.productionDataTouched, false);
    assert.match(String(drill.failureReason), /database snapshot hash|snapshot metadata|manifest metadata/i);

    const drillRow = latestDrillRow(fixture.db, fixture.backup.id);
    assert.equal(drillRow.status, 'fail');
    assert.equal(drillRow.artifact_scan_result, 'fail');
  } finally {
    closeFixture(fixture);
  }
});
