import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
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
import {
  canonicalAttachmentArtifactIndexJson,
  type AttachmentArtifactIndex,
  type AttachmentBackupBlobRef,
} from '../src/backup/attachment-artifact-index.ts';
import { restoreToScratch } from '../src/backup/attachment-artifact-restore.ts';
import { createEd25519Signer, type BackupSigner } from '../src/backup/signing.ts';
import {
  createAttachmentArtifactManifestProvider,
  createAttachmentArtifactProvider,
} from '../src/backup/attachment-artifact-provider.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../src/backup/restore-drill.ts';
import { createSqliteSnapshotFile, type BackupRecord } from '../src/backup/service.ts';
import { canonicalJson, canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import type { ActorContext } from '../src/identity/types.ts';

const STORE_FINGERPRINT = 'f'.repeat(64);
const wrongRecoveryKeys = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function canonicalObjectPath(root: string, sha256: string): string {
  return join(root, 'objects', sha256.slice(0, 2), sha256.slice(2, 4), sha256);
}

function recursiveFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const files: string[] = [];
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  visit(directory);
  return files.sort((first, second) => (first < second ? -1 : first > second ? 1 : 0));
}

interface DirectBlob extends AttachmentBackupBlobRef {
  bytes: Buffer;
  attachmentStatus: 'active' | 'quarantined' | 'tombstoned';
}

interface DirectRestoreFixture {
  dir: string;
  artifactDirectory: string;
  snapshotPath: string;
  snapshotSha256: string;
  index: AttachmentArtifactIndex;
  blobs: DirectBlob[];
}

function directBlob(content: string, state: 'active' | 'quarantined', attachmentStatus: DirectBlob['attachmentStatus']): DirectBlob {
  const bytes = Buffer.from(content, 'utf8');
  const sha256 = sha256Hex(bytes);
  return {
    bytes,
    sha256,
    byteSize: bytes.byteLength,
    state,
    referencedAttachmentCount: 1,
    tombstonedAttachmentCount: attachmentStatus === 'tombstoned' ? 1 : 0,
    attachmentStatus,
  };
}

function canonicalStorageKey(sha256: string): string {
  return `objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
}

function insertDirectBlob(db: DatabaseSync, blob: DirectBlob): void {
  db.prepare(`INSERT INTO attachment_blobs(
    sha256, byte_size, mime_type, storage_key, state, first_seen_at, first_uploaded_by
  ) VALUES (?,?,?,?,?,?,?)`).run(
    blob.sha256,
    blob.byteSize,
    'image/jpeg',
    canonicalStorageKey(blob.sha256),
    blob.state,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
  );
}

function insertDirectAttachment(db: DatabaseSync, id: string, blob: DirectBlob): void {
  db.prepare(`INSERT INTO attachments(
    id, blob_sha256, original_filename, mime_type, byte_size, capture_source,
    normalization_json, status, uploaded_at, uploaded_by, location_id, upload_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id,
    blob.sha256,
    `${id}.jpg`,
    'image/jpeg',
    blob.byteSize,
    'file_picker',
    '{"reencoded":true}',
    blob.attachmentStatus,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
    1,
    `ik-${id}`,
  );
}

function blobRefsForIndex(blobs: readonly DirectBlob[]): AttachmentBackupBlobRef[] {
  return blobs
    .map((blob) => ({
      sha256: blob.sha256,
      byteSize: blob.byteSize,
      state: blob.state,
      referencedAttachmentCount: blob.referencedAttachmentCount,
      tombstonedAttachmentCount: blob.tombstonedAttachmentCount,
    }))
    .sort((first, second) => (first.sha256 < second.sha256 ? -1 : first.sha256 > second.sha256 ? 1 : 0));
}

function fixtureDbExecDropTrigger(db: DatabaseSync): void {
  db.exec('DROP TRIGGER attachments_immutable_fields_no_update');
}

function createDirectRestoreFixture(options: { omitScratchBlobIndex?: number; empty?: boolean; extraScratchBlob?: boolean; inconsistentMetadata?: 'byte-size' | 'mime-type' } = {}): DirectRestoreFixture {
  const dir = tempRoot();
  const db = openIdentityTestDb();
  try {
    const blobs = options.empty === true ? [] : [
      directBlob('active bytes restored into canonical scratch object storage', 'active', 'active'),
      directBlob('quarantined opaque evidence bytes restored into scratch quarantine', 'quarantined', 'quarantined'),
      directBlob('tombstoned evidence remains active object bytes in scratch storage', 'active', 'tombstoned'),
    ];
    for (const [index, blob] of blobs.entries()) {
      if (index === options.omitScratchBlobIndex) continue;
      insertDirectBlob(db, blob);
      insertDirectAttachment(db, `direct-restore-${index}`, blob);
    }
    if (options.extraScratchBlob === true) {
      const scratchOnly = directBlob('scratch sqlite row deliberately absent from the artifact index', 'active', 'active');
      insertDirectBlob(db, scratchOnly);
      insertDirectAttachment(db, 'direct-restore-scratch-only', scratchOnly);
    }
    if (options.inconsistentMetadata !== undefined) {
      // Corruption simulation: bypass the immutable-row trigger in the scratch fixture
      // to model a legacy/tampered database image, then prove extraction fails closed.
      fixtureDbExecDropTrigger(db);
      const target = blobs[0];
      db.prepare('UPDATE attachments SET byte_size=?, mime_type=? WHERE blob_sha256=?').run(
        options.inconsistentMetadata === 'byte-size' ? target.byteSize + 1 : target.byteSize,
        options.inconsistentMetadata === 'mime-type' ? 'image/png' : 'image/jpeg',
        target.sha256,
      );
    }
    const snapshotPath = join(dir, 'scratch.sqlite');
    const snapshotBytes = createSqliteSnapshotFile(db, snapshotPath);
    const snapshotSha256 = sha256Hex(snapshotBytes);
    const refs = blobRefsForIndex(blobs);
    const index: AttachmentArtifactIndex = {
      artifactSetId: 'attachment-external-bytes',
      formatVersion: 1,
      installationId: 'direct-restore-installation',
      databaseSnapshotSha256: snapshotSha256,
      blobCount: refs.length,
      totalBytes: refs.reduce((total, blob) => total + blob.byteSize, 0),
      blobIndexSha256: canonicalPayloadHash(refs),
      blobs: refs,
      malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim',
    };
    const artifactDirectory = join(dir, 'artifact-set');
    mkdirSync(artifactDirectory, { recursive: true, mode: 0o700 });
    mkdirSync(join(artifactDirectory, 'blobs'), { recursive: true, mode: 0o700 });
    writeFileSync(join(artifactDirectory, 'index.json'), canonicalAttachmentArtifactIndexJson(index), { mode: 0o600 });
    for (const blob of blobs) {
      const prefix = join(artifactDirectory, 'blobs', blob.sha256.slice(0, 2));
      mkdirSync(prefix, { recursive: true, mode: 0o700 });
      writeFileSync(join(prefix, blob.sha256), blob.bytes, { mode: 0o600 });
    }
    return { dir, artifactDirectory, snapshotPath, snapshotSha256, index, blobs };
  } finally {
    db.close();
  }
}

function closeDirectFixture(fixture: DirectRestoreFixture): void {
  cleanupRoot(fixture.dir);
}

function expectedFromIndex(index: AttachmentArtifactIndex) {
  return {
    installationId: index.installationId,
    databaseSnapshotSha256: index.databaseSnapshotSha256,
    blobCount: index.blobCount,
    totalBytes: index.totalBytes,
    blobIndexSha256: index.blobIndexSha256,
    malwareScanPosture: index.malwareScanPosture,
  };
}

function restoreInput(fixture: DirectRestoreFixture, scratchAttachmentRoot = join(fixture.dir, 'scratch-attachments')) {
  return {
    index: fixture.index,
    artifactDirectory: fixture.artifactDirectory,
    scratchAttachmentRoot,
    scratchSnapshotPath: fixture.snapshotPath,
    expected: expectedFromIndex(fixture.index),
  };
}

function rewriteArtifactIndex(fixture: DirectRestoreFixture, mutate: (index: Record<string, unknown>) => void): void {
  const indexPath = join(fixture.artifactDirectory, 'index.json');
  const parsed = JSON.parse(readFileSync(indexPath, 'utf8')) as Record<string, unknown>;
  mutate(parsed);
  writeFileSync(indexPath, canonicalJson(parsed), { mode: 0o600 });
}

test('restoreToScratch restores active bytes canonically and quarantined bytes as opaque scratch evidence consistent with scratch SQLite rows', () => {
  const fixture = createDirectRestoreFixture();
  try {
    const scratchAttachmentRoot = join(fixture.dir, 'scratch-attachments');
    const restored = restoreToScratch(restoreInput(fixture, scratchAttachmentRoot));
    assert.deepEqual(restored, { restoredActive: 2, restoredQuarantined: 1 });

    for (const blob of fixture.blobs.filter((candidate) => candidate.state === 'active')) {
      const path = canonicalObjectPath(scratchAttachmentRoot, blob.sha256);
      assert.ok(existsSync(path), `active canonical object missing: ${blob.sha256}`);
      assert.deepEqual(readFileSync(path), blob.bytes);
    }
    const quarantined = fixture.blobs.find((blob) => blob.state === 'quarantined');
    assert.ok(quarantined);
    assert.equal(existsSync(canonicalObjectPath(scratchAttachmentRoot, quarantined.sha256)), false);
    const quarantineFiles = recursiveFiles(join(scratchAttachmentRoot, 'quarantine'));
    assert.equal(quarantineFiles.length, 1);
    assert.equal(basename(quarantineFiles[0]) === quarantined.sha256, false, 'quarantine restore must use an opaque non-canonical name');
    assert.deepEqual(readFileSync(quarantineFiles[0]), quarantined.bytes);
    assert.equal(sha256Hex(readFileSync(quarantineFiles[0])), quarantined.sha256);
  } finally {
    closeDirectFixture(fixture);
  }
});

test('restoreToScratch treats an empty attachment store as honest zero-byte scratch coverage', () => {
  const fixture = createDirectRestoreFixture({ empty: true });
  try {
    const scratchAttachmentRoot = join(fixture.dir, 'scratch-attachments');
    assert.deepEqual(restoreToScratch(restoreInput(fixture, scratchAttachmentRoot)), { restoredActive: 0, restoredQuarantined: 0 });
    assert.deepEqual(readdirSync(join(scratchAttachmentRoot, 'objects')), []);
    assert.deepEqual(readdirSync(join(scratchAttachmentRoot, 'quarantine')), []);
  } finally {
    closeDirectFixture(fixture);
  }
});


test('restoreToScratch rejects attachment blob byte size or MIME inconsistency in the scratch SQLite rows before writing bytes', () => {
  for (const inconsistentMetadata of ['byte-size', 'mime-type'] as const) {
    const fixture = createDirectRestoreFixture({ inconsistentMetadata });
    try {
      assert.throws(
        () => restoreToScratch(restoreInput(fixture)),
        /byte size|MIME type|metadata/i,
        inconsistentMetadata,
      );
      assert.equal(existsSync(join(fixture.dir, 'scratch-attachments', 'objects')), false, `${inconsistentMetadata} must fail before restored object bytes appear`);
    } finally {
      closeDirectFixture(fixture);
    }
  }
});

test('restoreToScratch fails closed for missing bytes hash mismatch count mismatch blob absence duplicates and invalid index state', () => {
  for (const mutation of ['missing-file', 'hash-mismatch', 'count-mismatch', 'expected-count-mismatch', 'blob-absent-from-sqlite', 'extra-blob-in-sqlite', 'duplicate-index-entry', 'invalid-index-state'] as const) {
    const fixture = createDirectRestoreFixture({
      omitScratchBlobIndex: mutation === 'blob-absent-from-sqlite' ? 0 : undefined,
      extraScratchBlob: mutation === 'extra-blob-in-sqlite',
    });
    try {
      const target = fixture.blobs[0];
      const artifactBlobPath = join(fixture.artifactDirectory, 'blobs', target.sha256.slice(0, 2), target.sha256);
      if (mutation === 'missing-file') {
        rmSync(artifactBlobPath, { force: true });
      } else if (mutation === 'hash-mismatch') {
        const bytes = readFileSync(artifactBlobPath);
        bytes[0] = (bytes[0] ?? 0) ^ 0xff;
        writeFileSync(artifactBlobPath, bytes, { mode: 0o600 });
      } else if (mutation === 'count-mismatch') {
        rewriteArtifactIndex(fixture, (index) => {
          index.blobCount = Number(index.blobCount) + 1;
        });
      } else if (mutation === 'duplicate-index-entry') {
        rewriteArtifactIndex(fixture, (index) => {
          const blobs = index.blobs as unknown[];
          blobs.splice(1, 0, blobs[0]);
          index.blobCount = blobs.length;
          index.totalBytes = Number(index.totalBytes) + target.byteSize;
        });
      } else if (mutation === 'invalid-index-state') {
        rewriteArtifactIndex(fixture, (index) => {
          (index.blobs as Array<Record<string, unknown>>)[0].state = 'sealed';
        });
      }

      const input = restoreInput(fixture);
      if (mutation === 'expected-count-mismatch') {
        input.expected = { ...input.expected, blobCount: input.expected.blobCount + 1 };
      }
      const expectedError = {
        'missing-file': /missing|filesystem entries/i,
        'hash-mismatch': /SHA-256|hash/i,
        'count-mismatch': /blob count|count/i,
        'expected-count-mismatch': /blob count|count/i,
        'blob-absent-from-sqlite': /scratch-restored SQLite|index/i,
        'extra-blob-in-sqlite': /scratch-restored SQLite|index/i,
        'duplicate-index-entry': /duplicate/i,
        'invalid-index-state': /state|unknown/i,
      }[mutation];
      assert.throws(
        () => restoreToScratch(input),
        expectedError,
        mutation,
      );
      assert.equal(existsSync(join(fixture.dir, 'scratch-attachments', 'objects')), false, `${mutation} must fail before restored object bytes appear`);
    } finally {
      closeDirectFixture(fixture);
    }
  }
});

test('restoreToScratch rejects traversal and symlink path escapes before writing outside scratch storage', () => {
  const traversalFixture = createDirectRestoreFixture();
  try {
    assert.throws(
      () => restoreToScratch(restoreInput(traversalFixture, `${traversalFixture.dir}/scratch/../escape-attachments`)),
      /traversal|path|escape/i,
    );
    assert.equal(existsSync(join(traversalFixture.dir, 'escape-attachments')), false);
  } finally {
    closeDirectFixture(traversalFixture);
  }

  const symlinkFixture = createDirectRestoreFixture();
  const outside = join(symlinkFixture.dir, 'outside');
  try {
    mkdirSync(outside, { recursive: true, mode: 0o700 });
    const linkedRoot = join(symlinkFixture.dir, 'linked-scratch-attachments');
    symlinkSync(outside, linkedRoot, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(
      () => restoreToScratch(restoreInput(symlinkFixture, linkedRoot)),
      /symlink|junction|reparse|escape|canonical/i,
    );
    assert.deepEqual(readdirSync(outside), []);
  } finally {
    closeDirectFixture(symlinkFixture);
  }

  const nestedFixture = createDirectRestoreFixture();
  try {
    const root = join(nestedFixture.dir, 'scratch-attachments');
    const active = nestedFixture.blobs.find((blob) => blob.state === 'active');
    assert.ok(active);
    const prefix = join(root, 'objects', active.sha256.slice(0, 2));
    mkdirSync(join(root, 'objects'), { recursive: true, mode: 0o700 });
    mkdirSync(join(nestedFixture.dir, 'nested-outside'), { recursive: true, mode: 0o700 });
    symlinkSync(join(nestedFixture.dir, 'nested-outside'), prefix, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(
      () => restoreToScratch(restoreInput(nestedFixture, root)),
      /symlink|junction|reparse|escape|canonical/i,
    );
    assert.deepEqual(readdirSync(join(nestedFixture.dir, 'nested-outside')), []);
  } finally {
    closeDirectFixture(nestedFixture);
  }
});

interface SeededBlob {
  metadata: AttachmentBlobMetadata;
  bytes: Buffer;
  blobState: 'active' | 'quarantined';
  attachmentStatus: 'active' | 'quarantined' | 'tombstoned';
}

interface BackupDrillFixture {
  db: DatabaseSync;
  owner: ActorContext;
  dir: string;
  backupRoot: string;
  catalogPath: string;
  signer: BackupSigner;
  storage: AttachmentStorageRoot;
  seeded: SeededBlob[];
  backup: BackupRecord;
  artifactDirectory: string | null;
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
  const activeBytes = Buffer.from('active attachment bytes for protected restore drill', 'utf8');
  const quarantinedBytes = Buffer.from('quarantined attachment bytes for protected restore drill', 'utf8');
  const tombstonedBytes = Buffer.from('tombstoned attachment bytes for protected restore drill', 'utf8');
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
    insertAttachment(db, { id: `att-restore-drill-${index}`, blob: blob.metadata, status: blob.attachmentStatus });
  }
  return seeded;
}

function artifactDirectoryFor(backupRoot: string, backup: BackupRecord): string {
  return join(backupRoot, backup.installationId, `${backup.id}.artifacts`, 'attachment-external-bytes');
}

function createBackupDrillFixture(coverage: 'verified' | 'interface-only'): BackupDrillFixture {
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
    const seeded = seedEvidence(db, storage);
    const artifactProviders = coverage === 'verified'
      ? [createAttachmentArtifactProvider({ sourceRoot: storage.rootPath, storeFingerprint: STORE_FINGERPRINT })]
      : [createAttachmentArtifactManifestProvider({ storeFingerprint: STORE_FINGERPRINT })];
    const backup = createProtectedBackup(db, owner, {
      backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
      artifactProviders,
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
      artifactDirectory: coverage === 'verified' ? artifactDirectoryFor(backupRoot, backup) : null,
    };
  } catch (error) {
    db.close();
    cleanupRoot(dir);
    throw error;
  }
}

function closeBackupDrillFixture(fixture: BackupDrillFixture): void {
  fixture.db.close();
  cleanupRoot(fixture.dir);
}

function runDrill(fixture: BackupDrillFixture) {
  return runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, {
    scratchRoot: join(fixture.dir, 'scratch'),
    appVersion: '0.1.0-test',
    catalogPath: fixture.catalogPath,
    signer: fixture.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    runNegativeTamperCase: true,
  });
}

test('protected restore drill validates manifest bound artifact bytes in scratch and cleans every scratch byte', () => {
  const fixture = createBackupDrillFixture('verified');
  try {
    const drill = runDrill(fixture);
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

    const row = fixture.db.prepare(`SELECT status,artifact_scan_result,semantic_counts_json,evidence_json,error
      FROM backup_restore_drill_runs WHERE backup_id=? ORDER BY finished_at DESC,id DESC LIMIT 1`).get(fixture.backup.id) as Record<string, unknown>;
    assert.equal(row.status, 'pass');
    assert.equal(row.artifact_scan_result, 'pass');
    assert.equal(row.error, null);
    const semanticCounts = JSON.parse(String(row.semantic_counts_json)) as Record<string, unknown>;
    assert.equal(semanticCounts.attachmentArtifactActiveBlobs, 2);
    assert.equal(semanticCounts.attachmentArtifactQuarantinedBlobs, 1);
    const evidence = JSON.parse(String(row.evidence_json)) as Record<string, unknown>;
    const artifactEvidence = evidence.attachmentArtifactRestore as Record<string, unknown>;
    assert.equal(artifactEvidence.restoredActive, 2);
    assert.equal(artifactEvidence.restoredQuarantined, 1);
    assert.equal(artifactEvidence.blobCount, 3);
    assert.equal(artifactEvidence.scratchOnly, true);
    assert.equal(artifactEvidence.malwareScanPosture, 'not_scanned_opaque_evidence_no_safety_claim');
    assert.equal(evidence.scratchCleanup, 'pass');
    assert.deepEqual(readdirSync(join(fixture.dir, 'scratch')), []);
  } finally {
    closeBackupDrillFixture(fixture);
  }
});

test('protected restore drill keeps artifact mutations behind the authenticity gate and never reaches scratch restore', () => {
  for (const mutation of ['missing-blob', 'corrupted-blob', 'count-mismatch', 'invalid-index-state', 'duplicate-index-entry', 'artifact-root-escape'] as const) {
    const fixture = createBackupDrillFixture('verified');
    try {
      assert.ok(fixture.artifactDirectory);
      const first = fixture.seeded[0];
      const artifactBlobPath = join(fixture.artifactDirectory, 'blobs', first.metadata.sha256.slice(0, 2), first.metadata.sha256);
      const artifactIndexPath = join(fixture.artifactDirectory, 'index.json');
      if (mutation === 'missing-blob') {
        rmSync(artifactBlobPath, { force: true });
      } else if (mutation === 'corrupted-blob') {
        const bytes = readFileSync(artifactBlobPath);
        bytes[0] = (bytes[0] ?? 0) ^ 0xff;
        writeFileSync(artifactBlobPath, bytes, { mode: 0o600 });
      } else if (mutation === 'count-mismatch' || mutation === 'invalid-index-state' || mutation === 'duplicate-index-entry') {
        const parsed = JSON.parse(readFileSync(artifactIndexPath, 'utf8')) as Record<string, unknown>;
        if (mutation === 'count-mismatch') {
          parsed.blobCount = Number(parsed.blobCount) + 1;
        } else if (mutation === 'invalid-index-state') {
          (parsed.blobs as Array<Record<string, unknown>>)[0].state = 'sealed';
        } else {
          const blobs = parsed.blobs as unknown[];
          blobs.splice(1, 0, blobs[0]);
          parsed.blobCount = blobs.length;
          parsed.totalBytes = Number(parsed.totalBytes) + first.metadata.byteSize;
        }
        writeFileSync(artifactIndexPath, canonicalJson(parsed), { mode: 0o600 });
      } else {
        const artifactRoot = join(fixture.backupRoot, fixture.backup.installationId, `${fixture.backup.id}.artifacts`);
        const outside = join(fixture.dir, 'artifact-outside');
        mkdirSync(outside, { recursive: true, mode: 0o700 });
        cpSync(artifactRoot, join(outside, 'copied-artifacts'), { recursive: true });
        rmSync(artifactRoot, { recursive: true, force: true });
        symlinkSync(outside, artifactRoot, process.platform === 'win32' ? 'junction' : 'dir');
      }

      const drill = runDrill(fixture);
      assert.equal(drill.status, 'fail', mutation);
      assert.equal(drill.authenticityResult, 'fail', mutation);
      assert.equal(drill.artifactScanResult, 'fail', mutation);
      assert.equal(drill.scratchRestoreResult, 'not_run', `${mutation}: parent authenticity must gate scratch restore`);
      assert.equal(drill.productionActivationAttempted, false, mutation);
      assert.equal(drill.productionDataTouched, false, mutation);
      const row = fixture.db.prepare(`SELECT status,artifact_scan_result,evidence_json FROM backup_restore_drill_runs
        WHERE backup_id=? ORDER BY finished_at DESC,id DESC LIMIT 1`).get(fixture.backup.id) as Record<string, unknown>;
      assert.equal(row.status, 'fail', mutation);
      assert.equal(row.artifact_scan_result, 'fail', mutation);
    } finally {
      closeBackupDrillFixture(fixture);
    }
  }
});

test('a passing artifact package scan is not promoted when parent payload authenticity fails before scratch restore', () => {
  const fixture = createBackupDrillFixture('verified');
  try {
    const packagePath = join(fixture.backupRoot, fixture.backup.installationId, `${fixture.backup.id}.ksbrpkg`);
    const bytes = readFileSync(packagePath);
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    writeFileSync(packagePath, bytes, { mode: 0o600 });
    const drill = runDrill(fixture);
    assert.equal(drill.status, 'fail');
    assert.equal(drill.authenticityResult, 'fail');
    assert.equal(drill.artifactScanResult, 'not_run');
    assert.equal(drill.scratchRestoreResult, 'not_run');
  } finally {
    closeBackupDrillFixture(fixture);
  }
});

test('a drill exception after authenticity remains a failed drill even when optional negative tamper evidence is disabled', () => {
  const fixture = createBackupDrillFixture('interface-only');
  try {
    const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, {
      scratchRoot: join(fixture.dir, 'scratch'),
      appVersion: '0.1.0-test',
      catalogPath: fixture.catalogPath,
      signer: fixture.signer,
      ownerRecoveryPrivateKeyPem: wrongRecoveryKeys.privateKey,
      runNegativeTamperCase: false,
    });
    assert.equal(drill.status, 'fail');
    assert.equal(drill.authenticityResult, 'pass');
    assert.equal(drill.scratchRestoreResult, 'not_run');
    assert.notEqual(drill.failureReason, null);
  } finally {
    closeBackupDrillFixture(fixture);
  }
});

test('interface-only coverage is explicitly skipped and can never produce artifactScanResult pass', () => {
  const clean = createBackupDrillFixture('interface-only');
  try {
    const drill = runDrill(clean);
    assert.equal(drill.status, 'pass');
    assert.equal(drill.artifactScanResult, 'skipped_interface_only');
    assert.notEqual(drill.artifactScanResult, 'pass');
  } finally {
    closeBackupDrillFixture(clean);
  }

  const withUnverifiedBytes = createBackupDrillFixture('interface-only');
  try {
    const artifactSetDirectory = join(
      withUnverifiedBytes.backupRoot,
      withUnverifiedBytes.backup.installationId,
      `${withUnverifiedBytes.backup.id}.artifacts`,
      'attachment-external-bytes',
    );
    mkdirSync(artifactSetDirectory, { recursive: true, mode: 0o700 });
    writeFileSync(join(artifactSetDirectory, 'unexpected.bin'), 'unverified bytes', { mode: 0o600 });
    const drill = runDrill(withUnverifiedBytes);
    assert.equal(drill.status, 'fail');
    assert.equal(drill.artifactScanResult, 'fail');
    assert.notEqual(drill.artifactScanResult, 'pass');
    assert.equal(drill.scratchRestoreResult, 'not_run');
  } finally {
    closeBackupDrillFixture(withUnverifiedBytes);
  }
});
