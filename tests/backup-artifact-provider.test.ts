import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import {
  catalogInput,
  cleanupRoot,
  ownerActor,
  registerProtectedKeys,
  signingKeys,
  tempRoot,
} from './helpers/backup-protected-fixture.ts';
import { canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { parseBackupManifestV2, type BackupArtifactSetManifest } from '../src/backup/manifest.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';
import { createSqliteSnapshotFile } from '../src/backup/service.ts';
import { createAttachmentArtifactManifestProvider } from '../src/backup/attachment-artifact-provider.ts';

const STORE_FINGERPRINT = 'f'.repeat(64);
const HEX = '0123456789abcdef';

function hex256(char: string): string {
  return char.repeat(64);
}
function insertBlob(
  db: DatabaseSync,
  blob: { sha256: string; byteSize: number; state: string; storageKey?: string },
): void {
  db.prepare(`INSERT INTO attachment_blobs(
    sha256, byte_size, mime_type, storage_key, state, first_seen_at, first_uploaded_by
  ) VALUES (?,?,?,?,?,?,?)`).run(
    blob.sha256,
    blob.byteSize,
    'image/jpeg',
    blob.storageKey ?? `objects/${blob.sha256.slice(0, 2)}/${blob.sha256.slice(2, 4)}/${blob.sha256}`,
    blob.state,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
  );
}
function insertAttachment(db: DatabaseSync, input: { id: string; blobSha256: string; byteSize: number; status?: string; mimeType?: string }): void {
  db.prepare(`INSERT INTO attachments(
    id, blob_sha256, original_filename, mime_type, byte_size, capture_source,
    normalization_json, status, uploaded_at, uploaded_by, location_id, upload_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    input.id,
    input.blobSha256,
    `${input.id}.jpg`,
    input.mimeType ?? 'image/jpeg',
    input.byteSize,
    'file_picker',
    '{"reencoded":true}',
    input.status ?? 'active',
    '2026-12-08T00:00:00.000Z',
    'owner-user',
    1,
    `ik-${input.id}`,
  );
}
function openCorruptBlobDb(rows: readonly Record<string, unknown>[]): DatabaseSync {
  // Simulates a corrupted/tampered store: same table name and columns but without
  // the CHECK constraints that normally make malformed rows impossible.
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE attachment_blobs (sha256 TEXT PRIMARY KEY, byte_size INTEGER, mime_type TEXT, storage_key TEXT, state TEXT)');
  db.exec('CREATE TABLE attachments (id TEXT, blob_sha256 TEXT, status TEXT, mime_type TEXT, byte_size INTEGER)');
  for (const row of rows) {
    db.prepare('INSERT INTO attachment_blobs(sha256, byte_size, mime_type, storage_key, state) VALUES (?,?,?,?,?)')
      .run(row.sha256 as string, row.byte_size as number, ('mime_type' in row ? row.mime_type : 'image/jpeg') as string, ('storage_key' in row ? row.storage_key : `objects/${String(row.sha256).slice(0, 2)}/${String(row.sha256).slice(2, 4)}/${row.sha256}`) as string, row.state as string);
  }
  return db;
}
function collect(db: DatabaseSync, input?: { storeFingerprint?: string; includeBlobRefs?: boolean }): BackupArtifactSetManifest {
  const provider = createAttachmentArtifactManifestProvider({
    storeFingerprint: input?.storeFingerprint ?? STORE_FINGERPRINT,
    ...(input?.includeBlobRefs ? { includeBlobRefs: true } : {}),
  });
  const dir = tempRoot();
  try {
    const snapshotPath = join(dir, 'interface-snapshot.sqlite');
    const bytes = createSqliteSnapshotFile(db, snapshotPath);
    return provider.collectManifest({
      installationId: 'installation-fixture',
      createdAt: '2026-12-08T00:00:00.000Z',
      snapshotPath,
      databaseSnapshotSha256: createHash('sha256').update(bytes).digest('hex'),
      artifactDirectory: join(dir, 'unused-interface-only-artifact-directory'),
    });
  } finally {
    cleanupRoot(dir);
  }
}

test('hash-of-index is deterministic regardless of insertion order', () => {
  const first = openIdentityTestDb();
  const second = openIdentityTestDb();
  try {
    const rows = [
      { sha256: hex256('a'), byteSize: 11, state: 'active' },
      { sha256: hex256('b'), byteSize: 22, state: 'quarantined' },
      { sha256: hex256('c'), byteSize: 33, state: 'active' },
    ];
    for (const row of rows) insertBlob(first, row);
    for (const row of [...rows].reverse()) insertBlob(second, row);
    const manifestA = collect(first);
    const manifestB = collect(second);
    assert.equal(manifestA.blobIndexSha256, manifestB.blobIndexSha256);
    assert.equal(manifestA.blobCount, 3);
    assert.equal(manifestA.totalBytes, 66);

    const embedded = collect(first, { includeBlobRefs: true });
    assert.deepEqual(
      embedded.blobs?.map((blob) => blob.sha256),
      [hex256('a'), hex256('b'), hex256('c')],
    );
    assert.equal(embedded.blobIndexSha256, canonicalPayloadHash(embedded.blobs));
  } finally {
    first.close();
    second.close();
  }
});

test('changing blob bytes or blob count changes the hash-of-index', () => {
  const base = openIdentityTestDb();
  const changedBytes = openIdentityTestDb();
  const changedCount = openIdentityTestDb();
  try {
    insertBlob(base, { sha256: hex256('a'), byteSize: 10, state: 'active' });
    insertBlob(changedBytes, { sha256: hex256('a'), byteSize: 11, state: 'active' });
    insertBlob(changedCount, { sha256: hex256('a'), byteSize: 10, state: 'active' });
    insertBlob(changedCount, { sha256: hex256('b'), byteSize: 10, state: 'active' });
    const baseHash = collect(base).blobIndexSha256;
    assert.notEqual(collect(changedBytes).blobIndexSha256, baseHash);
    assert.notEqual(collect(changedCount).blobIndexSha256, baseHash);
  } finally {
    base.close();
    changedBytes.close();
    changedCount.close();
  }
});

test('quarantined state is included in the canonical index', () => {
  const db = openIdentityTestDb();
  try {
    insertBlob(db, { sha256: hex256('a'), byteSize: 7, state: 'active' });
    insertBlob(db, { sha256: hex256('b'), byteSize: 9, state: 'quarantined' });
    const manifest = collect(db, { includeBlobRefs: true });
    const expected = [
      { sha256: hex256('a'), byteSize: 7, state: 'active', referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
      { sha256: hex256('b'), byteSize: 9, state: 'quarantined', referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
    ];
    assert.deepEqual(manifest.blobs, expected);
    assert.equal(manifest.blobIndexSha256, canonicalPayloadHash(expected));
    assert.equal(manifest.blobCount, 2);
    assert.equal(manifest.totalBytes, 16);
  } finally {
    db.close();
  }
});

test('empty attachment store is honest zero-count coverage not an error', () => {
  const db = openIdentityTestDb();
  try {
    const manifest = collect(db, { includeBlobRefs: true });
    assert.equal(manifest.blobCount, 0);
    assert.equal(manifest.totalBytes, 0);
    assert.deepEqual(manifest.blobs, []);
    assert.equal(manifest.blobIndexSha256, canonicalPayloadHash([]));
    assert.equal(manifest.copyStatus, 'interface_only_not_copied');
  } finally {
    db.close();
  }
});

test('artifact manifest carries no storage keys absolute paths or secret material', () => {
  const db = openIdentityTestDb();
  try {
    insertBlob(db, {
      sha256: hex256('a'),
      byteSize: 5,
      state: 'active',
      storageKey: 'objects/aa/aa/' + hex256('a'),
    });
    const manifest = collect(db, { includeBlobRefs: true });
    const serialized = JSON.stringify(manifest);
    assert.ok(!serialized.includes('objects/'), 'storage object keys must not leak into the manifest');
    assert.ok(!serialized.includes('C:\\'), 'absolute paths must not leak into the manifest');
    assert.ok(!serialized.includes('PRIVATE KEY'), 'key material must not leak into the manifest');
    assert.equal(manifest.storeFingerprint, STORE_FINGERPRINT);
  } finally {
    db.close();
  }
});

test('store fingerprint must be a sha256 hex digest never a raw path', () => {
  const db = openIdentityTestDb();
  try {
    for (const bad of ['C:\\attachments\\store', '\\\\server\\share\\store', 'not-hex', 'F'.repeat(64), '', 'f'.repeat(63)]) {
      assert.throws(
        () => createAttachmentArtifactManifestProvider({ storeFingerprint: bad }),
        /fingerprint|sha256|hex/i,
        `store fingerprint must be rejected: ${JSON.stringify(bad)}`,
      );
    }
  } finally {
    db.close();
  }
});

test('malformed blob hash negative byte size and unknown state fail closed instead of silent omission', () => {
  const cases: readonly { noun: string; row: Record<string, unknown> }[] = [
    { noun: 'malformed blob hash', row: { sha256: 'xyz-not-hex', byte_size: 5, state: 'active' } },
    { noun: 'uppercase blob hash', row: { sha256: 'A'.repeat(64), byte_size: 5, state: 'active' } },
    { noun: 'negative byte size', row: { sha256: hex256('a'), byte_size: -1, state: 'active' } },
    { noun: 'non-integer byte size', row: { sha256: hex256('a'), byte_size: 1.5, state: 'active' } },
    { noun: 'unsafe integer byte size', row: { sha256: hex256('a'), byte_size: Number.MAX_SAFE_INTEGER + 1, state: 'active' } },
    { noun: 'unknown state', row: { sha256: hex256('a'), byte_size: 5, state: 'tombstoned' } },
    { noun: 'empty state', row: { sha256: hex256('a'), byte_size: 5, state: '' } },
  ];
  for (const entry of cases) {
    const db = openCorruptBlobDb([entry.row]);
    try {
      assert.throws(
        () => collect(db),
        /artifact|blob|sha256|byte|state/i,
        `corrupted fixture must fail closed: ${entry.noun}`,
      );
    } finally {
      db.close();
    }
  }
});

test('blob total byte overflow fails closed', () => {
  const db = openCorruptBlobDb([
    { sha256: hex256('a'), byte_size: Number.MAX_SAFE_INTEGER, state: 'active' },
    { sha256: hex256('b'), byte_size: Number.MAX_SAFE_INTEGER, state: 'active' },
  ]);
  try {
    assert.throws(() => collect(db), /overflow|safe integer|total/i);
  } finally {
    db.close();
  }
});

test('missing attachment tables is a substrate failure not silent empty coverage', () => {
  const db = new DatabaseSync(':memory:');
  try {
    assert.throws(() => collect(db), /attachment_blobs|unreadable|substrate|artifact/i);
  } finally {
    db.close();
  }
});


test('interface-only and verified integration commitments use the same extended blob-ref shape', () => {
  const db = openIdentityTestDb();
  try {
    insertBlob(db, { sha256: hex256('a'), byteSize: 10, state: 'active' });
    insertBlob(db, { sha256: hex256('b'), byteSize: 20, state: 'quarantined' });
    insertAttachment(db, { id: 'att-interface-a', blobSha256: hex256('a'), byteSize: 10, status: 'active' });
    insertAttachment(db, { id: 'att-interface-b', blobSha256: hex256('b'), byteSize: 20, status: 'tombstoned' });
    const manifest = collect(db, { includeBlobRefs: true });
    assert.deepEqual(manifest.blobs, [
      { sha256: hex256('a'), byteSize: 10, state: 'active', referencedAttachmentCount: 1, tombstonedAttachmentCount: 0 },
      { sha256: hex256('b'), byteSize: 20, state: 'quarantined', referencedAttachmentCount: 1, tombstonedAttachmentCount: 1 },
    ]);
    assert.equal(manifest.blobIndexSha256, canonicalPayloadHash(manifest.blobs));
    assert.ok(!manifest.blobIndexSha256.includes('legacy'), 'hash is a commitment, not an ambiguous legacy label');
  } finally {
    db.close();
  }
});

test('interface-only extraction rejects attachment blob byte size or MIME inconsistency', () => {
  const db = openIdentityTestDb();
  try {
    insertBlob(db, { sha256: hex256('a'), byteSize: 10, state: 'active' });
    insertAttachment(db, { id: 'att-interface-mismatch', blobSha256: hex256('a'), byteSize: 11, status: 'active' });
    assert.throws(() => collect(db), /byte size|mime|metadata|attachment/i);
  } finally {
    db.close();
  }
});

test('protected backup carries the provider manifest as honest interface-only coverage', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    mkdirSync(join(dir, 'catalog'), { recursive: true });
    const owner = ownerActor(db);
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(join(dir, 'catalog', 'backup-catalog.jsonl')));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    insertBlob(db, { sha256: hex256('a'), byteSize: 12, state: 'active' });
    insertBlob(db, { sha256: hex256('b'), byteSize: 34, state: 'quarantined' });

    const protectedBackup = createProtectedBackup(db, owner, {
      backupRoot: dir,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
      artifactProviders: [createAttachmentArtifactManifestProvider({ storeFingerprint: STORE_FINGERPRINT })],
    });
    const manifest = parseBackupManifestV2(protectedBackup.manifestJson);
    assert.equal(manifest.formatVersion, 2);
    assert.equal(manifest.artifactCoverage, 'database_plus_interface_manifest_only');
    assert.equal(manifest.artifactSets.length, 1);
    assert.equal(manifest.artifactSets[0].copyStatus, 'interface_only_not_copied');
    assert.equal(manifest.artifactSets[0].artifactSetId, 'attachment-external-bytes');
    assert.equal(manifest.artifactSets[0].blobCount, 2);
    assert.equal(manifest.artifactSets[0].totalBytes, 46);
    assert.equal(manifest.artifactSets[0].storeFingerprint, STORE_FINGERPRINT);
    assert.equal(manifest.artifactSets[0].installationId, protectedBackup.installationId);
    // Interface-only manifests commit to the hash-of-index without embedding blob refs.
    assert.equal(manifest.artifactSets[0].blobs, undefined);
    const expectedHash = canonicalPayloadHash([
      { sha256: hex256('a'), byteSize: 12, state: 'active', referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
      { sha256: hex256('b'), byteSize: 34, state: 'quarantined', referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
    ]);
    assert.equal(manifest.artifactSets[0].blobIndexSha256, expectedHash);
    assert.ok(!protectedBackup.manifestJson.includes('objects/'), 'manifest json must not carry storage keys');
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});

test('absent provider yields database_only_no_external_bytes_claimed coverage', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    mkdirSync(join(dir, 'catalog'), { recursive: true });
    const owner = ownerActor(db);
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(join(dir, 'catalog', 'backup-catalog.jsonl')));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    insertBlob(db, { sha256: hex256('a'), byteSize: 12, state: 'active' });

    const protectedBackup = createProtectedBackup(db, owner, {
      backupRoot: dir,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
    });
    const manifest = parseBackupManifestV2(protectedBackup.manifestJson);
    assert.equal(manifest.artifactCoverage, 'database_only_no_external_bytes_claimed');
    assert.equal(manifest.artifactSets.length, 0);
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});

test('provider output cannot be promoted to copied or verified in this substrate', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    mkdirSync(join(dir, 'catalog'), { recursive: true });
    const owner = ownerActor(db);
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(join(dir, 'catalog', 'backup-catalog.jsonl')));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
    const honest = createAttachmentArtifactManifestProvider({ storeFingerprint: STORE_FINGERPRINT });
    for (const copyStatus of ['copied', 'verified'] as const) {
      assert.throws(() => createProtectedBackup(db, owner, {
        backupRoot: dir,
        kind: 'manual',
        appVersion: '0.1.0-test',
        signer,
        artifactProviders: [{
          artifactSetId: 'attachment-external-bytes',
          collectManifest: (input) => ({ ...honest.collectManifest(input), copyStatus }),
        }],
      }), /interface-only|external-byte coverage|not verified/i);
    }
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});
