import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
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
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { parseBackupManifestV2, type BackupArtifactSetManifest } from '../src/backup/manifest.ts';
import { createEd25519Signer, type BackupSigner } from '../src/backup/signing.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../src/backup/protected-service.ts';
import type { BackupRecord } from '../src/backup/service.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { canonicalJson } from '../src/lib/canonical-json.ts';
import {
  canonicalAttachmentArtifactIndexJson,
  collectAttachmentArtifactIndexFromSnapshot,
  parseAttachmentArtifactIndex,
} from '../src/backup/attachment-artifact-index.ts';
import {
  createAttachmentArtifactManifestProvider,
  createAttachmentArtifactProvider,
} from '../src/backup/attachment-artifact-provider.ts';

const STORE_FINGERPRINT = 'f'.repeat(64);

interface SeededBlob {
  metadata: AttachmentBlobMetadata;
  bytes: Buffer;
  blobState: 'active' | 'quarantined';
  attachmentStatus: 'active' | 'quarantined' | 'tombstoned';
}

interface BaseFixture {
  db: DatabaseSync;
  owner: ActorContext;
  dir: string;
  backupRoot: string;
  catalogPath: string;
  signer: BackupSigner;
  storage: AttachmentStorageRoot;
  seeded: SeededBlob[];
}

interface VerifiedFixture extends BaseFixture {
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

function seedEvidence(db: DatabaseSync, storage: AttachmentStorageRoot): SeededBlob[] {
  const activeBytes = Buffer.from('active attachment evidence for protected backup', 'utf8');
  const quarantinedBytes = Buffer.from('quarantined attachment evidence for protected backup', 'utf8');
  const tombstonedBytes = Buffer.from('tombstoned attachment evidence for protected backup', 'utf8');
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
    insertAttachment(db, { id: `att-manifest-${index}`, blob: blob.metadata, status: blob.attachmentStatus });
  }
  return seeded;
}

function createBaseFixture(): BaseFixture {
  const db = openIdentityTestDb();
  const owner = ownerActor(db);
  const dir = tempRoot();
  const backupRoot = join(dir, 'backup');
  const catalogDir = join(dir, 'catalog');
  mkdirSync(backupRoot, { recursive: true, mode: 0o700 });
  mkdirSync(catalogDir, { recursive: true, mode: 0o700 });
  const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
  const { signingEpoch } = registerProtectedKeys(db, owner);
  configureBackupCatalog(db, owner, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  const storage = resolveAttachmentRoot({ configuredRoot: join(dir, 'data') });
  const seeded = seedEvidence(db, storage);
  return { db, owner, dir, backupRoot, catalogPath, signer, storage, seeded };
}

function closeFixture(fixture: Pick<BaseFixture, 'db' | 'dir'>): void {
  fixture.db.close();
  cleanupRoot(fixture.dir);
}

function artifactDirectoryFor(fixture: BaseFixture, backup: BackupRecord): string {
  return join(fixture.backupRoot, backup.installationId, `${backup.id}.artifacts`, 'attachment-external-bytes');
}

function createVerifiedFixture(): VerifiedFixture {
  const fixture = createBaseFixture();
  try {
    const backup = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
      artifactProviders: [createAttachmentArtifactProvider({
        sourceRoot: fixture.storage.rootPath,
        storeFingerprint: STORE_FINGERPRINT,
      })],
    });
    return { ...fixture, backup, artifactDirectory: artifactDirectoryFor(fixture, backup) };
  } catch (error) {
    closeFixture(fixture);
    throw error;
  }
}

function blobArtifactPath(artifactDirectory: string, sha256: string): string {
  return join(artifactDirectory, 'blobs', sha256.slice(0, 2), sha256);
}

function listFilesRecursive(root: string): string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((first, second) => first.name.localeCompare(second.name))) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else files.push(relative(root, path).split(sep).join('/'));
    }
  };
  walk(root);
  return files.sort();
}

function verify(fixture: VerifiedFixture) {
  return verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, {
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
  });
}

function latestVerificationRow(db: DatabaseSync, backupId: string): Record<string, unknown> {
  return db.prepare(`SELECT result,artifact_scan_result,reason
    FROM backup_protected_verifications WHERE backup_id=? ORDER BY verified_at DESC,id DESC LIMIT 1`).get(backupId) as Record<string, unknown>;
}

function metadataManifest(
  index: ReturnType<typeof collectAttachmentArtifactIndexFromSnapshot>,
  input: { installationId: string; createdAt: string },
  copyStatus: BackupArtifactSetManifest['copyStatus'],
): BackupArtifactSetManifest {
  return {
    artifactSetId: 'attachment-external-bytes',
    formatVersion: 1,
    installationId: input.installationId,
    storeFormatVersion: 1,
    storeFingerprint: STORE_FINGERPRINT,
    blobCount: index.blobCount,
    totalBytes: index.totalBytes,
    blobIndexSha256: index.blobIndexSha256,
    createdAt: input.createdAt,
    encryptionPosture: 'plaintext_internal_protected_root_only',
    authenticityPosture: 'signed_by_parent_manifest',
    provenancePosture: 'anchored_with_parent_manifest',
    malwareScanPosture: index.malwareScanPosture,
    copyCustody: { inheritsParentCustody: true, custodyEventsRequired: true },
    copyStatus,
  };
}

test('protected backup embeds verified attachment artifact metadata and authenticity verification scans the bytes', () => {
  const fixture = createVerifiedFixture();
  try {
    const manifest = parseBackupManifestV2(fixture.backup.manifestJson);
    assert.equal(manifest.artifactCoverage, 'database_plus_external_bytes');
    assert.equal(manifest.artifactSets.length, 1);
    const artifact = manifest.artifactSets[0];
    const snapshotIndex = collectAttachmentArtifactIndexFromSnapshot({
      snapshotPath: fixture.backup.snapshotPath,
      installationId: fixture.backup.installationId,
      databaseSnapshotSha256: fixture.backup.snapshotSha256,
    });

    assert.equal(artifact.artifactSetId, 'attachment-external-bytes');
    assert.equal(artifact.copyStatus, 'verified');
    assert.equal(artifact.blobCount, fixture.seeded.length);
    assert.equal(artifact.totalBytes, fixture.seeded.reduce((total, blob) => total + blob.bytes.byteLength, 0));
    assert.equal(artifact.blobIndexSha256, snapshotIndex.blobIndexSha256);
    assert.equal(artifact.malwareScanPosture, 'not_scanned_opaque_evidence_no_safety_claim');
    assert.equal(artifact.encryptionPosture, 'plaintext_internal_protected_root_only');
    assert.equal(artifact.authenticityPosture, 'signed_by_parent_manifest');
    assert.equal(artifact.provenancePosture, 'anchored_with_parent_manifest');
    assert.equal(artifact.blobs, undefined, 'production-shaped manifests commit the hash-of-index without embedding every blob ref');

    const expectedFiles = [
      'index.json',
      ...snapshotIndex.blobs.map((blob) => `blobs/${blob.sha256.slice(0, 2)}/${blob.sha256}`),
    ].sort();
    assert.deepEqual(listFilesRecursive(fixture.artifactDirectory), expectedFiles);
    for (const blob of fixture.seeded) {
      assert.deepEqual(readFileSync(blobArtifactPath(fixture.artifactDirectory, blob.metadata.sha256)), blob.bytes);
    }
    const indexText = readFileSync(join(fixture.artifactDirectory, 'index.json'), 'utf8');
    assert.equal(indexText, canonicalAttachmentArtifactIndexJson(snapshotIndex));
    assert.equal(indexText, canonicalJson(snapshotIndex), 'small fixture indexes must use the same bytes as repository canonical JSON');
    assert.deepEqual(parseAttachmentArtifactIndex(indexText), snapshotIndex);
    for (const text of [fixture.backup.manifestJson, indexText]) {
      assert.ok(!text.includes(fixture.dir), 'artifact metadata must not carry the absolute fixture directory');
      assert.ok(!text.includes(fixture.storage.rootPath), 'artifact metadata must not carry the attachment storage path');
      assert.ok(!text.includes('objects/'), 'artifact metadata must not carry storage object keys');
      assert.ok(!text.includes('quarantine/'), 'artifact metadata must not carry quarantine file keys');
      assert.ok(!text.includes(signingKeys.privateKey), 'artifact metadata must not carry signing private keys');
      assert.ok(!text.includes(recoveryKeys.privateKey), 'artifact metadata must not carry recovery private keys');
      assert.ok(!text.includes('BEGIN PRIVATE KEY'), 'artifact metadata must not carry private key material');
      assert.ok(!text.includes('owner-user'), 'artifact metadata must not carry uploader identity metadata');
    }

    const result = verify(fixture);
    assert.equal(result.result, 'pass');
    assert.equal(result.artifactScanResult, 'pass');
    assert.equal(result.reason, null);
    const row = latestVerificationRow(fixture.db, fixture.backup.id);
    assert.equal(row.result, 'pass');
    assert.equal(row.artifact_scan_result, 'pass');
  } finally {
    closeFixture(fixture);
  }
});

test('absent artifact provider remains database_only_no_external_bytes_claimed even when attachment rows exist', () => {
  const fixture = createBaseFixture();
  try {
    const backup = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
    });
    const manifest = parseBackupManifestV2(backup.manifestJson);
    assert.equal(manifest.artifactCoverage, 'database_only_no_external_bytes_claimed');
    assert.deepEqual(manifest.artifactSets, []);
    const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, backup.id, {
      catalogPath: fixture.catalogPath,
      signer: fixture.signer,
    });
    assert.equal(result.result, 'pass');
    assert.equal(result.artifactScanResult, null);
  } finally {
    closeFixture(fixture);
  }
});

test('interface-only artifact manifests remain interface coverage and are skipped as byte evidence', () => {
  const fixture = createBaseFixture();
  try {
    const backup = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
      artifactProviders: [createAttachmentArtifactManifestProvider({ storeFingerprint: STORE_FINGERPRINT })],
    });
    const manifest = parseBackupManifestV2(backup.manifestJson);
    assert.equal(manifest.artifactCoverage, 'database_plus_interface_manifest_only');
    assert.equal(manifest.artifactSets[0].copyStatus, 'interface_only_not_copied');
    assert.equal(manifest.artifactSets[0].malwareScanPosture, 'not_scanned_opaque_evidence_no_safety_claim');
    const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, backup.id, {
      catalogPath: fixture.catalogPath,
      signer: fixture.signer,
    });
    assert.equal(result.result, 'pass');
    assert.equal(result.artifactScanResult, 'skipped_interface_only');
  } finally {
    closeFixture(fixture);
  }
});

test('a manifest-only provider cannot promote itself to verified external-byte coverage', () => {
  const fixture = createBaseFixture();
  try {
    assert.throws(() => createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
      artifactProviders: [{
        artifactSetId: 'attachment-external-bytes',
        collectManifest: (input) => {
          const index = collectAttachmentArtifactIndexFromSnapshot({
            snapshotPath: input.snapshotPath,
            installationId: input.installationId,
            databaseSnapshotSha256: input.databaseSnapshotSha256,
          });
          return metadataManifest(index, input, 'verified');
        },
      }],
    }), /artifact|verified|external-byte|coverage/i);
    const inventoryCount = fixture.db.prepare('SELECT COUNT(*) AS count FROM backup_inventory').get() as { count: number };
    assert.equal(inventoryCount.count, 0, 'a false verified claim must not create backup inventory evidence');
  } finally {
    closeFixture(fixture);
  }
});

test('attachment byte size or MIME inconsistency prevents protected backup creation before any copy or drill pass claim', () => {
  for (const mismatch of ['byte-size', 'mime-type'] as const) {
    const fixture = createBaseFixture();
    try {
      const target = fixture.seeded[0].metadata;
      fixture.db.prepare(`INSERT INTO attachments(
        id, blob_sha256, original_filename, mime_type, byte_size, capture_source,
        normalization_json, status, uploaded_at, uploaded_by, location_id, upload_idempotency_key
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        `att-inconsistent-${mismatch}`,
        target.sha256,
        'inconsistent.jpg',
        mismatch === 'mime-type' ? 'image/png' : 'image/jpeg',
        mismatch === 'byte-size' ? target.byteSize + 1 : target.byteSize,
        'file_picker',
        '{"reencoded":true}',
        'active',
        '2026-12-08T00:00:00.000Z',
        'owner-user',
        1,
        `ik-inconsistent-${mismatch}`,
      );
      assert.throws(() => createProtectedBackup(fixture.db, fixture.owner, {
        backupRoot: fixture.backupRoot,
        kind: 'manual',
        appVersion: '0.1.0-test',
        signer: fixture.signer,
        artifactProviders: [createAttachmentArtifactProvider({ sourceRoot: fixture.storage.rootPath, storeFingerprint: STORE_FINGERPRINT })],
      }), /attachment|metadata|byte size|mime/i, mismatch);
      const inventoryCount = fixture.db.prepare('SELECT COUNT(*) AS count FROM backup_inventory').get() as { count: number };
      assert.equal(inventoryCount.count, 0, `${mismatch}: inconsistent metadata must not create backup/pass evidence`);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('artifact byte tampering fails protected verification instead of preserving external-byte coverage', () => {
  const fixture = createVerifiedFixture();
  try {
    const target = blobArtifactPath(fixture.artifactDirectory, fixture.seeded[0].metadata.sha256);
    const bytes = readFileSync(target);
    bytes[0] = (bytes[0] ?? 0) ^ 0xff;
    writeFileSync(target, bytes, { mode: 0o600 });

    const result = verify(fixture);
    assert.equal(result.result, 'fail');
    assert.equal(result.artifactScanResult, 'fail');
    assert.match(String(result.reason), /artifact|hash|byte|index/i);
    const row = latestVerificationRow(fixture.db, fixture.backup.id);
    assert.equal(row.result, 'fail');
    assert.equal(row.artifact_scan_result, 'fail');
  } finally {
    closeFixture(fixture);
  }
});

test('artifact manifest tampering fails protected verification', () => {
  const fixture = createVerifiedFixture();
  try {
    const manifest = parseBackupManifestV2(fixture.backup.manifestJson);
    const committedHash = manifest.artifactSets[0].blobIndexSha256;
    const replacement = '0'.repeat(64);
    assert.notEqual(replacement, committedHash);
    writeFileSync(
      fixture.backup.manifestPath,
      fixture.backup.manifestJson.replace(committedHash, replacement),
      { mode: 0o600 },
    );

    const result = verify(fixture);
    assert.equal(result.result, 'fail');
    assert.equal(result.artifactScanResult, 'fail');
    assert.match(String(result.reason), /manifest|artifact|hash|signature/i);
  } finally {
    closeFixture(fixture);
  }
});

test('missing artifact blob bytes fail protected verification', () => {
  const fixture = createVerifiedFixture();
  try {
    rmSync(blobArtifactPath(fixture.artifactDirectory, fixture.seeded[0].metadata.sha256), { force: true });
    const result = verify(fixture);
    assert.equal(result.result, 'fail');
    assert.equal(result.artifactScanResult, 'fail');
    assert.match(String(result.reason), /artifact|missing|byte/i);
  } finally {
    closeFixture(fixture);
  }
});

test('missing malformed or inconsistent artifact index metadata fails closed', () => {
  for (const mutation of ['missing', 'malformed-json', 'noncanonical-whitespace', 'count-mismatch', 'hash-mismatch', 'unknown-state', 'wrong-posture'] as const) {
    const fixture = createVerifiedFixture();
    try {
      const indexPath = join(fixture.artifactDirectory, 'index.json');
      const originalText = readFileSync(indexPath, 'utf8');
      const original = JSON.parse(originalText) as { blobCount: number; blobIndexSha256: string };
      if (mutation === 'missing') {
        rmSync(indexPath, { force: true });
      } else if (mutation === 'malformed-json') {
        writeFileSync(indexPath, '{malformed artifact index', { mode: 0o600 });
      } else if (mutation === 'noncanonical-whitespace') {
        writeFileSync(indexPath, `${originalText}\n`, { mode: 0o600 });
      } else if (mutation === 'count-mismatch') {
        writeFileSync(indexPath, originalText.replace(`"blobCount":${original.blobCount}`, `"blobCount":${original.blobCount + 1}`), { mode: 0o600 });
      } else if (mutation === 'hash-mismatch') {
        const replacement = '0'.repeat(64);
        assert.notEqual(replacement, original.blobIndexSha256);
        writeFileSync(indexPath, originalText.replace(original.blobIndexSha256, replacement), { mode: 0o600 });
      } else if (mutation === 'unknown-state') {
        assert.ok(originalText.includes('"state":"active"'), 'fixture must contain an active state to mutate');
        writeFileSync(indexPath, originalText.replace('"state":"active"', '"state":"purged"'), { mode: 0o600 });
      } else {
        writeFileSync(indexPath, originalText.replaceAll('not_scanned_opaque_evidence_no_safety_claim', 'scanned_safe'), { mode: 0o600 });
      }

      const result = verify(fixture);
      assert.equal(result.result, 'fail', mutation);
      assert.equal(result.artifactScanResult, 'fail', mutation);
      assert.match(String(result.reason), /artifact|index|metadata|malformed|missing/i, mutation);
    } finally {
      closeFixture(fixture);
    }
  }
});
