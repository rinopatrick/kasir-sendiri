import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb } from './helpers/identity-actor-context.ts';
import { canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { BackupError, createSqliteSnapshotFile } from '../src/backup/service.ts';
import { collectAttachmentArtifactIndexFromSnapshot } from '../src/backup/attachment-artifact-index.ts';

const INSTALLATION_ID = 'installation-fixture-0001';

function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
function hex256(char: string): string {
  return char.repeat(64);
}
function objectKey(sha256: string): string {
  return `objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
}
function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-attachment-index-'));
}
function snapshotOf(db: DatabaseSync, directory: string, name = 'snapshot.sqlite'): { snapshotPath: string; snapshotSha256: string } {
  const snapshotPath = join(directory, name);
  const bytes = createSqliteSnapshotFile(db, snapshotPath);
  return { snapshotPath, snapshotSha256: createHash('sha256').update(bytes).digest('hex') };
}
function collect(snapshotPath: string, snapshotSha256: string, installationId: string = INSTALLATION_ID) {
  return collectAttachmentArtifactIndexFromSnapshot({ snapshotPath, installationId, databaseSnapshotSha256: snapshotSha256 });
}
function assertBackupFailure(fn: () => unknown, code: string, noun: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof BackupError, `${noun}: expected typed BackupError, got ${String(error)}`);
    assert.equal((error as BackupError).code, code, `${noun}: unexpected error code`);
    return true;
  });
}

function insertBlob(
  db: DatabaseSync,
  blob: { sha256: string; byteSize: number; state: string; storageKey?: string; mimeType?: string },
): void {
  db.prepare(`INSERT INTO attachment_blobs(
    sha256, byte_size, mime_type, storage_key, state, first_seen_at, first_uploaded_by
  ) VALUES (?,?,?,?,?,?,?)`).run(
    blob.sha256,
    blob.byteSize,
    blob.mimeType ?? 'image/jpeg',
    blob.storageKey ?? objectKey(blob.sha256),
    blob.state,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
  );
}
function insertAttachment(
  db: DatabaseSync,
  attachment: { id: string; blobSha256: string; status: string; byteSize: number; mimeType?: string },
): void {
  db.prepare(`INSERT INTO attachments(
    id, blob_sha256, original_filename, mime_type, byte_size, capture_source,
    normalization_json, status, uploaded_at, uploaded_by, location_id, upload_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    attachment.id,
    attachment.blobSha256,
    `${attachment.id}.jpg`,
    attachment.mimeType ?? 'image/jpeg',
    attachment.byteSize,
    'file_picker',
    '{"reencoded":true}',
    attachment.status,
    '2026-12-08T00:00:00.000Z',
    'owner-user',
    1,
    `ik-${attachment.id}`,
  );
}

/**
 * Positive fixture: blob a is active with live and quarantined attachment references,
 * blob b is quarantined state, blob c is referenced only by tombstoned attachments,
 * blob d has no attachment rows at all. Insertion order is deliberately scrambled.
 */
function seedPositiveFixture(db: DatabaseSync): void {
  insertBlob(db, { sha256: hex256('d'), byteSize: 400, state: 'active' });
  insertBlob(db, { sha256: hex256('c'), byteSize: 300, state: 'active' });
  insertBlob(db, { sha256: hex256('a'), byteSize: 100, state: 'active' });
  insertBlob(db, { sha256: hex256('b'), byteSize: 200, state: 'quarantined' });
  insertAttachment(db, { id: 'att-c2', blobSha256: hex256('c'), status: 'tombstoned', byteSize: 300 });
  insertAttachment(db, { id: 'att-a1', blobSha256: hex256('a'), status: 'active', byteSize: 100 });
  insertAttachment(db, { id: 'att-c1', blobSha256: hex256('c'), status: 'tombstoned', byteSize: 300 });
  insertAttachment(db, { id: 'att-b1', blobSha256: hex256('b'), status: 'active', byteSize: 200 });
  insertAttachment(db, { id: 'att-a2', blobSha256: hex256('a'), status: 'quarantined', byteSize: 100 });
}

function expectedPositiveBlobs() {
  return [
    { sha256: hex256('a'), byteSize: 100, state: 'active', referencedAttachmentCount: 2, tombstonedAttachmentCount: 0 },
    { sha256: hex256('b'), byteSize: 200, state: 'quarantined', referencedAttachmentCount: 1, tombstonedAttachmentCount: 0 },
    { sha256: hex256('c'), byteSize: 300, state: 'active', referencedAttachmentCount: 2, tombstonedAttachmentCount: 2 },
    { sha256: hex256('d'), byteSize: 400, state: 'active', referencedAttachmentCount: 0, tombstonedAttachmentCount: 0 },
  ];
}

function corruptSnapshot(
  directory: string,
  input: {
    blobRows?: readonly Record<string, unknown>[];
    attachmentRows?: readonly Record<string, unknown>[];
    omitBlobsTable?: boolean;
    omitAttachmentsTable?: boolean;
  },
): { snapshotPath: string; snapshotSha256: string } {
  // Simulates a corrupted/tampered snapshot: same table/column names but without
  // the primary key, CHECK constraints, foreign keys, and column type affinity that
  // normally make malformed rows impossible. Typeless columns store values exactly
  // as bound, so type confusion (text/real/null in integer fields) is faithfully
  // reproduced the way a hand-crafted corrupt snapshot file could carry it.
  const db = new DatabaseSync(':memory:');
  if (input.omitBlobsTable !== true) {
    db.exec('CREATE TABLE attachment_blobs (sha256, byte_size, mime_type, storage_key, state)');
  }
  if (input.omitAttachmentsTable !== true) {
    db.exec('CREATE TABLE attachments (id, blob_sha256, status, mime_type, byte_size)');
  }
  for (const row of input.blobRows ?? []) {
    db.prepare('INSERT INTO attachment_blobs(sha256, byte_size, mime_type, storage_key, state) VALUES (?,?,?,?,?)')
      .run(row.sha256 as never, row.byte_size as never, ('mime_type' in row ? row.mime_type : 'image/jpeg') as never, row.storage_key as never, row.state as never);
  }
  for (const row of input.attachmentRows ?? []) {
    db.prepare('INSERT INTO attachments(id, blob_sha256, status, mime_type, byte_size) VALUES (?,?,?,?,?)')
      .run(row.id as never, row.blob_sha256 as never, row.status as never, ('mime_type' in row ? row.mime_type : 'image/jpeg') as never, ('byte_size' in row ? row.byte_size : 5) as never);
  }
  const snapshot = snapshotOf(db, directory);
  db.close();
  return snapshot;
}

test('extracts every blob row with deterministic ordering counts posture and totals', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    seedPositiveFixture(db);
    const snapshot = snapshotOf(db, dir);
    const index = collect(snapshot.snapshotPath, snapshot.snapshotSha256);

    assert.equal(index.artifactSetId, 'attachment-external-bytes');
    assert.equal(index.formatVersion, 1);
    assert.equal(index.installationId, INSTALLATION_ID);
    assert.equal(index.databaseSnapshotSha256, snapshot.snapshotSha256);
    assert.equal(index.malwareScanPosture, 'not_scanned_opaque_evidence_no_safety_claim');
    assert.equal(index.blobCount, 4);
    assert.equal(index.totalBytes, 1000);
    assert.deepEqual(index.blobs, expectedPositiveBlobs());
    assert.match(index.blobIndexSha256, /^[0-9a-f]{64}$/);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('blobIndexSha256 is the sha256 of the canonical json blob ref array', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    seedPositiveFixture(db);
    const snapshot = snapshotOf(db, dir);
    const index = collect(snapshot.snapshotPath, snapshot.snapshotSha256);

    // Hand-written canonical serialization: object keys sorted ascending, array in
    // canonical sha256 order. This independently pins the committed byte format.
    const canonical = '[' + [
      `{"byteSize":100,"referencedAttachmentCount":2,"sha256":"${hex256('a')}","state":"active","tombstonedAttachmentCount":0}`,
      `{"byteSize":200,"referencedAttachmentCount":1,"sha256":"${hex256('b')}","state":"quarantined","tombstonedAttachmentCount":0}`,
      `{"byteSize":300,"referencedAttachmentCount":2,"sha256":"${hex256('c')}","state":"active","tombstonedAttachmentCount":2}`,
      `{"byteSize":400,"referencedAttachmentCount":0,"sha256":"${hex256('d')}","state":"active","tombstonedAttachmentCount":0}`,
    ].join(',') + ']';
    assert.equal(index.blobIndexSha256, sha256Text(canonical));
    // Cross-check against the repository canonical implementation: for indexes within
    // the canonical payload budgets the streaming hash must be byte-identical.
    assert.equal(index.blobIndexSha256, canonicalPayloadHash(index.blobs));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('index extraction scales beyond canonical payload budgets for full stores', () => {
  const dir = tempDir();
  const db = new DatabaseSync(':memory:');
  try {
    // A full store can hold thousands of blobs (5 GiB quota / 2 MiB upload ceiling),
    // far beyond the canonical-json single-payload breadth/byte budgets. The index
    // hash commits to the same canonical bytes regardless of store size.
    db.exec('CREATE TABLE attachment_blobs (sha256, byte_size, mime_type, storage_key, state)');
    db.exec('CREATE TABLE attachments (id, blob_sha256, status, mime_type, byte_size)');
    const blobCount = 600;
    let totalBytes = 0;
    for (let index = 0; index < blobCount; index += 1) {
      const sha256 = createHash('sha256').update(`scale-blob-${index}`, 'utf8').digest('hex');
      db.prepare('INSERT INTO attachment_blobs(sha256, byte_size, mime_type, storage_key, state) VALUES (?,?,?,?,?)')
        .run(sha256, 10 + index, 'image/jpeg', objectKey(sha256), index % 2 === 0 ? 'active' : 'quarantined');
      totalBytes += 10 + index;
    }
    assert.throws(() => canonicalPayloadHash(Array.from({ length: blobCount }, (_, index) => index)), /exceeds maximum breadth/);
    const snapshot = snapshotOf(db, dir);
    const firstIndex = collect(snapshot.snapshotPath, snapshot.snapshotSha256);
    const secondIndex = collect(snapshot.snapshotPath, snapshot.snapshotSha256);
    assert.equal(firstIndex.blobCount, blobCount);
    assert.equal(firstIndex.totalBytes, totalBytes);
    assert.equal(firstIndex.blobIndexSha256, secondIndex.blobIndexSha256);
    const sortedSha256 = firstIndex.blobs.map((blob) => blob.sha256);
    assert.deepEqual(sortedSha256, [...sortedSha256].sort());
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('index is deterministic across row insertion order', () => {
  const dir = tempDir();
  const first = openIdentityTestDb();
  const second = openIdentityTestDb();
  try {
    seedPositiveFixture(first);
    insertBlob(second, { sha256: hex256('b'), byteSize: 200, state: 'quarantined' });
    insertBlob(second, { sha256: hex256('a'), byteSize: 100, state: 'active' });
    insertBlob(second, { sha256: hex256('d'), byteSize: 400, state: 'active' });
    insertBlob(second, { sha256: hex256('c'), byteSize: 300, state: 'active' });
    insertAttachment(second, { id: 'att-a2', blobSha256: hex256('a'), status: 'quarantined', byteSize: 100 });
    insertAttachment(second, { id: 'att-b1', blobSha256: hex256('b'), status: 'active', byteSize: 200 });
    insertAttachment(second, { id: 'att-c1', blobSha256: hex256('c'), status: 'tombstoned', byteSize: 300 });
    insertAttachment(second, { id: 'att-c2', blobSha256: hex256('c'), status: 'tombstoned', byteSize: 300 });
    insertAttachment(second, { id: 'att-a1', blobSha256: hex256('a'), status: 'active', byteSize: 100 });

    const firstSnapshot = snapshotOf(first, dir, 'first.sqlite');
    const secondSnapshot = snapshotOf(second, dir, 'second.sqlite');
    const firstIndex = collect(firstSnapshot.snapshotPath, firstSnapshot.snapshotSha256);
    const secondIndex = collect(secondSnapshot.snapshotPath, secondSnapshot.snapshotSha256);
    assert.deepEqual(secondIndex.blobs, firstIndex.blobs);
    assert.equal(secondIndex.blobIndexSha256, firstIndex.blobIndexSha256);
    assert.equal(secondIndex.totalBytes, firstIndex.totalBytes);
  } finally {
    first.close();
    second.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('extraction reads the snapshot file not the live database', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    insertBlob(db, { sha256: hex256('a'), byteSize: 100, state: 'active' });
    insertAttachment(db, { id: 'att-a1', blobSha256: hex256('a'), status: 'active', byteSize: 100 });
    const snapshot = snapshotOf(db, dir);

    // Mutate the live database after the snapshot: the post-snapshot blob must be absent.
    insertBlob(db, { sha256: hex256('e'), byteSize: 500, state: 'active' });
    const index = collect(snapshot.snapshotPath, snapshot.snapshotSha256);
    assert.equal(index.blobCount, 1);
    assert.deepEqual(index.blobs.map((blob) => blob.sha256), [hex256('a')]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('extraction succeeds after the source database is closed entirely', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  seedPositiveFixture(db);
  const snapshot = snapshotOf(db, dir);
  db.close();
  try {
    const index = collect(snapshot.snapshotPath, snapshot.snapshotSha256);
    assert.equal(index.blobCount, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('index carries no storage keys absolute paths or secret material', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    seedPositiveFixture(db);
    const snapshot = snapshotOf(db, dir);
    const index = collect(snapshot.snapshotPath, snapshot.snapshotSha256);
    const serialized = JSON.stringify(index);
    assert.ok(!serialized.includes('objects/'), 'storage object keys must not appear in the index');
    assert.ok(!serialized.includes(snapshot.snapshotPath), 'snapshot path must not appear in the index');
    assert.ok(!serialized.includes(dir), 'absolute fixture directory must not appear in the index');
    assert.ok(!serialized.includes('PRIVATE KEY'), 'key material must not appear in the index');
    assert.ok(!serialized.includes('owner-user'), 'uploader identity metadata must not appear in the index');
    assert.ok(!/secret|token|password/i.test(serialized), 'secret material must not appear in the index');
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('empty attachment store is honest zero-count coverage not an error', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    const snapshot = snapshotOf(db, dir);
    const index = collect(snapshot.snapshotPath, snapshot.snapshotSha256);
    assert.equal(index.blobCount, 0);
    assert.equal(index.totalBytes, 0);
    assert.deepEqual(index.blobs, []);
    assert.equal(index.blobIndexSha256, sha256Text('[]'));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unknown blob state fails closed with a typed error', () => {
  const dir = tempDir();
  try {
    for (const state of ['tombstoned', 'deleted', '', 'ACTIVE']) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_blob_malformed',
        `unknown blob state ${JSON.stringify(state)}`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('invalid blob sha256 fails closed with a typed error', () => {
  const dir = tempDir();
  try {
    for (const sha256 of ['xyz-not-hex', 'A'.repeat(64), hex256('a').slice(0, 63), hex256('a') + 'ff']) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256, byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_blob_malformed',
        `invalid sha256 ${JSON.stringify(sha256)}`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('invalid or non-canonical storage key fails closed with a typed error', () => {
  const dir = tempDir();
  try {
    const cases: readonly { noun: string; storageKey: unknown }[] = [
      { noun: 'absolute path', storageKey: '/etc/passwd' },
      { noun: 'windows absolute path', storageKey: 'C:\\attachments\\store\\object' },
      { noun: 'traversal', storageKey: 'objects/../aa/' + hex256('a') },
      { noun: 'truncated object key', storageKey: 'objects/aa/aa' },
      { noun: 'uppercase object key', storageKey: objectKey(hex256('a')).toUpperCase() },
      { noun: 'quarantine key is not canonical object storage', storageKey: 'quarantine/2026/12/random-uuid' },
      { noun: 'well-formed but not derived from the blob sha256', storageKey: objectKey(hex256('b')) },
      { noun: 'null storage key', storageKey: null },
    ];
    for (const entry of cases) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256: hex256('a'), byte_size: 5, storage_key: entry.storageKey, state: 'active' }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_blob_malformed',
        `invalid storage key: ${entry.noun}`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('negative non-integer or unsafe byte size fails closed with a typed error', () => {
  const dir = tempDir();
  try {
    const cases: readonly { noun: string; byteSize: unknown }[] = [
      { noun: 'negative byte size', byteSize: -1 },
      { noun: 'non-integer byte size', byteSize: 1.5 },
      { noun: 'unsafe integer byte size', byteSize: Number.MAX_SAFE_INTEGER + 1 },
      { noun: 'text byte size', byteSize: '100' },
      { noun: 'null byte size', byteSize: null },
    ];
    for (const entry of cases) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256: hex256('a'), byte_size: entry.byteSize, storage_key: objectKey(hex256('a')), state: 'active' }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_blob_malformed',
        `invalid byte size: ${entry.noun}`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('total byte overflow fails closed with a typed error', () => {
  const dir = tempDir();
  try {
    const snapshot = corruptSnapshot(dir, {
      blobRows: [
        { sha256: hex256('a'), byte_size: Number.MAX_SAFE_INTEGER, storage_key: objectKey(hex256('a')), state: 'active' },
        { sha256: hex256('b'), byte_size: Number.MAX_SAFE_INTEGER, storage_key: objectKey(hex256('b')), state: 'active' },
      ],
    });
    assertBackupFailure(
      () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
      'artifact_total_bytes_overflow',
      'total byte overflow',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicate blob rows fail closed instead of collapsing coverage', () => {
  const dir = tempDir();
  try {
    const snapshot = corruptSnapshot(dir, {
      blobRows: [
        { sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' },
        { sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' },
      ],
    });
    assertBackupFailure(
      () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
      'artifact_blob_duplicate',
      'duplicate blob rows',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('absent attachment tables are a typed failure never silent empty coverage', () => {
  const dir = tempDir();
  try {
    const missingBoth = corruptSnapshot(dir, { omitBlobsTable: true, omitAttachmentsTable: true });
    assertBackupFailure(
      () => collect(missingBoth.snapshotPath, missingBoth.snapshotSha256),
      'artifact_table_absent',
      'both tables absent',
    );
    rmSync(missingBoth.snapshotPath, { force: true });

    const missingBlobs = corruptSnapshot(dir, { omitBlobsTable: true });
    assertBackupFailure(
      () => collect(missingBlobs.snapshotPath, missingBlobs.snapshotSha256),
      'artifact_table_absent',
      'attachment_blobs absent',
    );
    rmSync(missingBlobs.snapshotPath, { force: true });

    const missingAttachments = corruptSnapshot(dir, {
      omitAttachmentsTable: true,
      blobRows: [{ sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' }],
    });
    assertBackupFailure(
      () => collect(missingAttachments.snapshotPath, missingAttachments.snapshotSha256),
      'artifact_table_absent',
      'attachments absent',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing or non-database snapshot file fails closed with a typed error', () => {
  const dir = tempDir();
  try {
    const missing = join(dir, 'absent.sqlite');
    assertBackupFailure(
      () => collect(missing, 'a'.repeat(64)),
      'artifact_snapshot_unreadable',
      'missing snapshot file',
    );

    const garbage = join(dir, 'garbage.sqlite');
    writeFileSync(garbage, 'this is not a sqlite database', { mode: 0o600 });
    const garbageHash = sha256Text('this is not a sqlite database');
    assertBackupFailure(
      () => collect(garbage, garbageHash),
      'artifact_snapshot_unreadable',
      'non-database snapshot file',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('databaseSnapshotSha256 must match the snapshot file bytes', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    seedPositiveFixture(db);
    const snapshot = snapshotOf(db, dir);
    const wrongHash = sha256Text('some other bytes');
    assert.notEqual(wrongHash, snapshot.snapshotSha256);
    assertBackupFailure(
      () => collect(snapshot.snapshotPath, wrongHash),
      'artifact_snapshot_hash_mismatch',
      'snapshot hash mismatch',
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unknown attachment status fails closed instead of miscounting', () => {
  const dir = tempDir();
  try {
    for (const status of ['purged', 'deleted', '', null]) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' }],
        attachmentRows: [{ id: 'att-1', blob_sha256: hex256('a'), status }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_attachment_malformed',
        `unknown attachment status ${JSON.stringify(status)}`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('attachment rows referencing a missing blob fail closed as corruption', () => {
  const dir = tempDir();
  try {
    const snapshot = corruptSnapshot(dir, {
      blobRows: [{ sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' }],
      attachmentRows: [{ id: 'att-orphan', blob_sha256: hex256('f'), status: 'active' }],
    });
    assertBackupFailure(
      () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
      'artifact_attachment_malformed',
      'dangling attachment reference',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('malformed attachment blob reference fails closed', () => {
  const dir = tempDir();
  try {
    const snapshot = corruptSnapshot(dir, {
      blobRows: [{ sha256: hex256('a'), byte_size: 5, storage_key: objectKey(hex256('a')), state: 'active' }],
      attachmentRows: [{ id: 'att-badref', blob_sha256: 'not-hex', status: 'active' }],
    });
    assertBackupFailure(
      () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
      'artifact_attachment_malformed',
      'malformed attachment blob reference',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('attachment byte size or MIME inconsistency with the referenced blob fails closed before coverage can be claimed', () => {
  const dir = tempDir();
  try {
    for (const mismatch of [
      { noun: 'byte size', attachment: { byte_size: 6, mime_type: 'image/jpeg' } },
      { noun: 'MIME type', attachment: { byte_size: 5, mime_type: 'image/png' } },
    ] as const) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256: hex256('a'), byte_size: 5, mime_type: 'image/jpeg', storage_key: objectKey(hex256('a')), state: 'active' }],
        attachmentRows: [{ id: `att-${mismatch.noun}`, blob_sha256: hex256('a'), status: 'active', ...mismatch.attachment }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_attachment_metadata_mismatch',
        `${mismatch.noun} mismatch`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('malformed attachment byte size or MIME metadata fails closed before consistency counting', () => {
  const dir = tempDir();
  try {
    for (const row of [
      { byte_size: -1, mime_type: 'image/jpeg' },
      { byte_size: 1.5, mime_type: 'image/jpeg' },
      { byte_size: null, mime_type: 'image/jpeg' },
      { byte_size: 5, mime_type: '' },
      { byte_size: 5, mime_type: null },
    ]) {
      const snapshot = corruptSnapshot(dir, {
        blobRows: [{ sha256: hex256('a'), byte_size: 5, mime_type: 'image/jpeg', storage_key: objectKey(hex256('a')), state: 'active' }],
        attachmentRows: [{ id: 'att-malformed-metadata', blob_sha256: hex256('a'), status: 'active', ...row }],
      });
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256),
        'artifact_attachment_malformed',
        `malformed attachment metadata ${JSON.stringify(row)}`,
      );
      rmSync(snapshot.snapshotPath, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('invalid extractor inputs fail closed before touching the snapshot', () => {
  const dir = tempDir();
  const db = openIdentityTestDb();
  try {
    seedPositiveFixture(db);
    const snapshot = snapshotOf(db, dir);
    for (const installationId of ['', '   ', 'install\nation', 'install\u0001ation']) {
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, snapshot.snapshotSha256, installationId),
        'invalid_installation_id',
        `invalid installation id ${JSON.stringify(installationId)}`,
      );
    }
    for (const hash of ['', 'zz', 'A'.repeat(64), 'a'.repeat(63)]) {
      assertBackupFailure(
        () => collect(snapshot.snapshotPath, hash),
        'invalid_snapshot_hash',
        `invalid snapshot hash input ${JSON.stringify(hash)}`,
      );
    }
    assertBackupFailure(
      () => collectAttachmentArtifactIndexFromSnapshot({ snapshotPath: '', installationId: INSTALLATION_ID, databaseSnapshotSha256: snapshot.snapshotSha256 }),
      'invalid_snapshot_path',
      'empty snapshot path',
    );
    assertBackupFailure(
      () => collectAttachmentArtifactIndexFromSnapshot({ snapshotPath: 'has\0nul', installationId: INSTALLATION_ID, databaseSnapshotSha256: snapshot.snapshotSha256 }),
      'invalid_snapshot_path',
      'snapshot path containing NUL',
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
