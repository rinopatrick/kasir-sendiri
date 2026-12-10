import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import {
  catalogInput,
  cleanupRoot,
  ownerActor,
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
import { createEd25519Signer, type BackupSigner } from '../src/backup/signing.ts';
import {
  createProtectedBackup,
  verifyProtectedBackupAuthenticity,
  verifyProtectedBackupCopyPackage,
} from '../src/backup/protected-service.ts';
import {
  createAttachmentArtifactManifestProvider,
  createAttachmentArtifactProvider,
} from '../src/backup/attachment-artifact-provider.ts';
import type { BackupRecord } from '../src/backup/service.ts';
import type { ActorContext } from '../src/identity/types.ts';

const STORE_FINGERPRINT = 'f'.repeat(64);

// Approved destination replication and custody orchestration remain closed substrate
// work. These tests stage copy-package directories directly so the read-only
// task-4 verifier can prove payload+artifact unit integrity without activating
// that copy capability or making any production-readiness claim.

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

interface BackupCopyFixture extends BaseFixture {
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
  const activeBytes = Buffer.from('active attachment bytes for copy package verification', 'utf8');
  const quarantinedBytes = Buffer.from('quarantined attachment bytes for copy package verification', 'utf8');
  const tombstonedBytes = Buffer.from('tombstoned attachment bytes for copy package verification', 'utf8');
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
    insertAttachment(db, { id: `att-copy-package-${index}`, blob: blob.metadata, status: blob.attachmentStatus });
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

function createBackupFixture(coverage: 'verified' | 'interface-only' | 'none'): BackupCopyFixture {
  const fixture = createBaseFixture();
  try {
    const artifactProviders = coverage === 'verified'
      ? [createAttachmentArtifactProvider({ sourceRoot: fixture.storage.rootPath, storeFingerprint: STORE_FINGERPRINT })]
      : coverage === 'interface-only'
        ? [createAttachmentArtifactManifestProvider({ storeFingerprint: STORE_FINGERPRINT })]
        : undefined;
    const backup = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: fixture.signer,
      ...(artifactProviders === undefined ? {} : { artifactProviders }),
    });
    return {
      ...fixture,
      backup,
      artifactDirectory: coverage === 'verified' ? artifactDirectoryFor(fixture, backup) : null,
    };
  } catch (error) {
    closeFixture(fixture);
    throw error;
  }
}

function sourceBackupDirectory(fixture: BackupCopyFixture): string {
  return join(fixture.backupRoot, fixture.backup.installationId);
}

function stageCopyPackage(fixture: BackupCopyFixture, options: { includeArtifacts?: boolean } = {}): string {
  const copyDirectory = join(fixture.dir, 'copy-package');
  mkdirSync(copyDirectory, { recursive: true, mode: 0o700 });
  const sourceDirectory = sourceBackupDirectory(fixture);
  for (const suffix of ['ksbrpkg', 'manifest.v2.json', 'sig']) {
    copyFileSync(join(sourceDirectory, `${fixture.backup.id}.${suffix}`), join(copyDirectory, `${fixture.backup.id}.${suffix}`));
  }
  if (options.includeArtifacts !== false && fixture.artifactDirectory !== null) {
    cpSync(
      join(sourceDirectory, `${fixture.backup.id}.artifacts`),
      join(copyDirectory, `${fixture.backup.id}.artifacts`),
      { recursive: true },
    );
  }
  return copyDirectory;
}

function verifyCopy(fixture: BackupCopyFixture, copyDirectory: string) {
  return verifyProtectedBackupCopyPackage(fixture.db, fixture.backup.id, { copyPackageDirectory: copyDirectory });
}

function copiedArtifactDirectory(fixture: BackupCopyFixture, copyDirectory: string): string {
  return join(copyDirectory, `${fixture.backup.id}.artifacts`, 'attachment-external-bytes');
}

function copiedBlobPath(fixture: BackupCopyFixture, copyDirectory: string, sha256: string): string {
  return join(copiedArtifactDirectory(fixture, copyDirectory), 'blobs', sha256.slice(0, 2), sha256);
}


test('internally consistent raw plaintext artifact tree is rejected as a portable copy package', () => {
  const fixture = createBackupFixture('verified');
  try {
    const copyDirectory = stageCopyPackage(fixture);
    const result = verifyCopy(fixture, copyDirectory);
    assert.equal(result.result, 'fail');
    assert.equal(result.payloadHashMatch, true);
    assert.equal(result.manifestHashMatch, true);
    assert.equal(result.signatureValid, true);
    assert.equal(result.artifactScanResult, 'pass');
    assert.match(String(result.reason), /plaintext|internal-only|portable|encrypt/i);
    assert.equal(result.packageFileCount, null, 'failed portable verification must not report verified package accounting');
    assert.equal(result.packageBytes, null, 'failed portable verification must not report verified package accounting');
  } finally {
    closeFixture(fixture);
  }
});


test('internal plaintext artifact verification can still pass inside the protected package without portable copy approval', () => {
  const fixture = createBackupFixture('verified');
  try {
    const copyDirectory = stageCopyPackage(fixture);
    const copyResult = verifyCopy(fixture, copyDirectory);
    assert.equal(copyResult.result, 'fail', 'raw plaintext copy-package bytes remain a closed portable contract');
    assert.equal(copyResult.artifactScanResult, 'pass', 'internal plaintext artifact consistency remains separately diagnostic');
    const authenticity = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, {
      catalogPath: fixture.catalogPath,
      signer: fixture.signer,
    });
    assert.equal(authenticity.result, 'pass', 'internal plaintext verification remains valid inside the protected package');
    assert.equal(authenticity.artifactScanResult, 'pass');
  } finally {
    closeFixture(fixture);
  }
});

test('payload alone cannot pass when the signed parent manifest claims external byte coverage', () => {
  const fixture = createBackupFixture('verified');
  try {
    const copyDirectory = stageCopyPackage(fixture, { includeArtifacts: false });
    const result = verifyCopy(fixture, copyDirectory);
    assert.equal(result.result, 'fail');
    assert.equal(result.artifactScanResult, 'fail');
    assert.equal(result.packageFileCount, null);
    assert.equal(result.packageBytes, null);
    assert.match(String(result.reason), /artifact|external-byte|missing|package/i);
  } finally {
    closeFixture(fixture);
  }
});

test('missing truncated corrupted or unexpected artifact files fail manifest-driven copy package verification', () => {
  for (const mutation of ['missing-blob', 'truncated-blob', 'corrupted-blob', 'extra-root-file', 'extra-artifact-root-file', 'extra-prefix-file', 'leftover-temp-file'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      const copyDirectory = stageCopyPackage(fixture);
      assert.ok(fixture.artifactDirectory !== null);
      const target = copiedBlobPath(fixture, copyDirectory, fixture.seeded[0].metadata.sha256);
      if (mutation === 'missing-blob') {
        rmSync(target, { force: true });
      } else if (mutation === 'truncated-blob') {
        const bytes = readFileSync(target);
        writeFileSync(target, bytes.subarray(0, bytes.byteLength - 1), { mode: 0o600 });
      } else if (mutation === 'corrupted-blob') {
        const bytes = readFileSync(target);
        bytes[0] = (bytes[0] ?? 0) ^ 0xff;
        writeFileSync(target, bytes, { mode: 0o600 });
      } else if (mutation === 'extra-root-file') {
        writeFileSync(join(copiedArtifactDirectory(fixture, copyDirectory), 'unexpected.bin'), 'unexpected', { mode: 0o600 });
      } else if (mutation === 'extra-artifact-root-file') {
        writeFileSync(join(copyDirectory, `${fixture.backup.id}.artifacts`, 'unexpected.bin'), 'unexpected', { mode: 0o600 });
      } else if (mutation === 'extra-prefix-file') {
        writeFileSync(join(copiedArtifactDirectory(fixture, copyDirectory), 'blobs', fixture.seeded[0].metadata.sha256.slice(0, 2), 'unexpected.bin'), 'unexpected', { mode: 0o600 });
      } else {
        writeFileSync(join(copiedArtifactDirectory(fixture, copyDirectory), '.index.leftover.tmp'), 'leftover', { mode: 0o600 });
      }

      const result = verifyCopy(fixture, copyDirectory);
      assert.equal(result.result, 'fail', mutation);
      assert.equal(result.artifactScanResult, 'fail', mutation);
      if (mutation === 'extra-root-file' || mutation === 'extra-artifact-root-file' || mutation === 'extra-prefix-file' || mutation === 'leftover-temp-file') {
        assert.match(String(result.reason), /unexpected|entries|package/i, mutation);
      } else {
        assert.match(String(result.reason), /artifact|missing|size|hash|index/i, mutation);
      }
    } finally {
      closeFixture(fixture);
    }
  }
});

test('copied manifest or signature tampering fails even when payload and artifact bytes are intact', () => {
  for (const mutation of ['manifest-whitespace', 'signature-byte'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      const copyDirectory = stageCopyPackage(fixture);
      if (mutation === 'manifest-whitespace') {
        const manifestPath = join(copyDirectory, `${fixture.backup.id}.manifest.v2.json`);
        writeFileSync(manifestPath, `${readFileSync(manifestPath, 'utf8')}\n`, { mode: 0o600 });
      } else {
        const signaturePath = join(copyDirectory, `${fixture.backup.id}.sig`);
        const signature = readFileSync(signaturePath, 'utf8');
        writeFileSync(signaturePath, `${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`, { mode: 0o600 });
      }
      const result = verifyCopy(fixture, copyDirectory);
      assert.equal(result.result, 'fail', mutation);
      if (mutation === 'manifest-whitespace') assert.notEqual(result.manifestHashMatch, true, mutation);
      else assert.notEqual(result.signatureValid, true, mutation);
      assert.match(String(result.reason), /manifest|signature/i, mutation);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('artifact bytes cannot compensate for a missing truncated or corrupted database payload in the copy package', () => {
  for (const mutation of ['missing-payload', 'truncated-payload', 'corrupted-payload'] as const) {
    const fixture = createBackupFixture('verified');
    try {
      const copyDirectory = stageCopyPackage(fixture);
      const payloadPath = join(copyDirectory, `${fixture.backup.id}.ksbrpkg`);
      if (mutation === 'missing-payload') {
        rmSync(payloadPath, { force: true });
      } else {
        const bytes = readFileSync(payloadPath);
        if (mutation === 'truncated-payload') writeFileSync(payloadPath, bytes.subarray(0, bytes.byteLength - 1), { mode: 0o600 });
        else {
          bytes[0] = (bytes[0] ?? 0) ^ 0xff;
          writeFileSync(payloadPath, bytes, { mode: 0o600 });
        }
      }
      const result = verifyCopy(fixture, copyDirectory);
      assert.equal(result.result, 'fail', mutation);
      assert.notEqual(result.payloadHashMatch, true, mutation);
      assert.match(String(result.reason), /payload|package|missing/i, mutation);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('plaintext database snapshots or any other unexpected top-level file are not part of a verified copy package', () => {
  const fixture = createBackupFixture('verified');
  try {
    const copyDirectory = stageCopyPackage(fixture);
    copyFileSync(fixture.backup.snapshotPath, join(copyDirectory, `${fixture.backup.id}.sqlite`));
    const result = verifyCopy(fixture, copyDirectory);
    assert.equal(result.result, 'fail');
    assert.match(String(result.reason), /unexpected|plaintext|package|entries/i);
  } finally {
    closeFixture(fixture);
  }
});

test('interface-only and no-external coverage copy packages pass without claiming artifact bytes', () => {
  for (const coverage of ['interface-only', 'none'] as const) {
    const fixture = createBackupFixture(coverage);
    try {
      const copyDirectory = stageCopyPackage(fixture);
      const result = verifyCopy(fixture, copyDirectory);
      assert.equal(result.result, 'pass', coverage);
      assert.equal(result.payloadHashMatch, true, coverage);
      assert.equal(result.manifestHashMatch, true, coverage);
      assert.equal(result.signatureValid, true, coverage);
      assert.equal(result.artifactScanResult, coverage === 'interface-only' ? 'skipped_interface_only' : null, coverage);
      assert.equal(result.packageFileCount, 3, coverage);
      assert.equal(result.reason, null, coverage);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('interface-only and no-external copy packages fail closed when unverified artifact bytes appear', () => {
  for (const coverage of ['interface-only', 'none'] as const) {
    const fixture = createBackupFixture(coverage);
    try {
      const copyDirectory = stageCopyPackage(fixture);
      const artifactSetDirectory = join(copyDirectory, `${fixture.backup.id}.artifacts`, 'attachment-external-bytes');
      mkdirSync(artifactSetDirectory, { recursive: true, mode: 0o700 });
      writeFileSync(join(artifactSetDirectory, 'unexpected.bin'), 'unverified bytes', { mode: 0o600 });
      const result = verifyCopy(fixture, copyDirectory);
      assert.equal(result.result, 'fail', coverage);
      assert.notEqual(result.artifactScanResult, 'pass', coverage);
      assert.match(String(result.reason), /unexpected|artifact|package|entries/i, coverage);
    } finally {
      closeFixture(fixture);
    }
  }
});

test('interface-only and no-external protected packages also reject artifact bytes that appear after creation', () => {
  for (const coverage of ['interface-only', 'none'] as const) {
    const fixture = createBackupFixture(coverage);
    try {
      const artifactSetDirectory = join(sourceBackupDirectory(fixture), `${fixture.backup.id}.artifacts`, 'attachment-external-bytes');
      mkdirSync(artifactSetDirectory, { recursive: true, mode: 0o700 });
      writeFileSync(join(artifactSetDirectory, 'unexpected.bin'), 'unverified bytes', { mode: 0o600 });
      const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, {
        catalogPath: fixture.catalogPath,
        signer: fixture.signer,
      });
      assert.equal(result.result, 'fail', coverage);
      assert.equal(result.artifactScanResult, 'fail', coverage);
      assert.match(String(result.reason), /artifact|interface-only|database-only|unexpected/i, coverage);
    } finally {
      closeFixture(fixture);
    }
  }
});
