import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { BackupError, createSqliteSnapshotFile } from '../src/backup/service.ts';
import { canonicalAttachmentArtifactIndexJson, collectAttachmentArtifactIndexFromSnapshot } from '../src/backup/attachment-artifact-index.ts';
import {
  moveToOrphans,
  moveToQuarantine,
  resolveAttachmentRoot,
  writeBlobAtomic,
  type AttachmentStorageRoot,
} from '../src/attachments/storage.ts';
import type {
  AttachmentArtifactIndex,
  AttachmentBackupBlobRef,
} from '../src/backup/attachment-artifact-index.ts';
import {
  ARTIFACT_COPY_FILESYSTEM_RESERVE_BYTES,
  artifactCopyRequiredBytes,
  assertArtifactCopySpaceAvailable,
  copyVerifiedBytes,
} from '../src/backup/attachment-artifact-copy.ts';

const INSTALLATION_ID = 'installation-copy-fixture-0001';
const SNAPSHOT_SHA256 = '5'.repeat(64);

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-attachment-copy-'));
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeStorage(directory: string, name = 'data'): AttachmentStorageRoot {
  return resolveAttachmentRoot({ configuredRoot: join(directory, name) });
}

function blobRef(
  bytes: Uint8Array,
  state: AttachmentBackupBlobRef['state'],
  referencedAttachmentCount = 1,
  tombstonedAttachmentCount = 0,
): AttachmentBackupBlobRef {
  return {
    sha256: sha256(bytes),
    byteSize: bytes.byteLength,
    state,
    referencedAttachmentCount,
    tombstonedAttachmentCount,
  };
}

function manualBlobRef(
  hash: string,
  byteSize: number,
  state: AttachmentBackupBlobRef['state'],
): AttachmentBackupBlobRef {
  return {
    sha256: hash,
    byteSize,
    state,
    referencedAttachmentCount: 1,
    tombstonedAttachmentCount: 0,
  };
}

function makeIndex(
  blobs: readonly AttachmentBackupBlobRef[],
  options: { preserveOrder?: boolean } = {},
): AttachmentArtifactIndex {
  const ordered = options.preserveOrder === true
    ? [...blobs]
    : [...blobs].sort((first, second) => (first.sha256 < second.sha256 ? -1 : first.sha256 > second.sha256 ? 1 : 0));
  return {
    artifactSetId: 'attachment-external-bytes',
    formatVersion: 1,
    installationId: INSTALLATION_ID,
    databaseSnapshotSha256: SNAPSHOT_SHA256,
    blobCount: ordered.length,
    totalBytes: ordered.reduce((total, blob) => total + blob.byteSize, 0),
    blobIndexSha256: canonicalPayloadHash(ordered),
    blobs: ordered,
    malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim',
  };
}

function copy(
  index: AttachmentArtifactIndex,
  sourceRoot: string,
  artifactDirectory: string,
): { copyStatus: 'verified'; copiedBytes: number } {
  return copyVerifiedBytes({ index, sourceRoot, artifactDirectory });
}

function assertBackupFailure(fn: () => unknown, code: string, noun: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof BackupError, `${noun}: expected typed BackupError, got ${String(error)}`);
    assert.equal((error as BackupError).code, code, `${noun}: unexpected error code`);
    return true;
  });
}

function canonicalObjectPath(storage: AttachmentStorageRoot, hash: string): string {
  return join(storage.objectsPath, hash.slice(0, 2), hash.slice(2, 4), hash);
}

function objectKey(hash: string): string {
  return `objects/${hash.slice(0, 2)}/${hash.slice(2, 4)}/${hash}`;
}

function writeCanonicalBytes(storage: AttachmentStorageRoot, hash: string, bytes: Uint8Array): void {
  const path = canonicalObjectPath(storage, hash);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, bytes, { mode: 0o600 });
}

function artifactDestination(artifactDirectory: string, hash: string): string {
  return join(artifactDirectory, 'blobs', hash.slice(0, 2), hash);
}

function listFilesRecursive(root: string): string[] {
  if (!existsSync(root)) return [];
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

test('copies canonical active and random-path quarantined bytes into verified content-addressed artifact layout', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const activeBytes = Buffer.from('active attachment evidence bytes', 'utf8');
    const quarantinedBytes = Buffer.from([0, 1, 1, 2, 3, 5, 8, 13, 21, 34]);
    const secondQuarantinedBytes = Buffer.from('second random-path quarantined evidence', 'utf8');
    const activeMetadata = writeBlobAtomic(storage, activeBytes);
    const quarantinedMetadata = writeBlobAtomic(storage, quarantinedBytes);
    const quarantineKey = moveToQuarantine(storage, quarantinedMetadata);
    const secondQuarantinedMetadata = writeBlobAtomic(storage, secondQuarantinedBytes);
    const secondQuarantineKey = moveToQuarantine(storage, secondQuarantinedMetadata);

    assert.match(quarantineKey, /^quarantine\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/);
    assert.match(secondQuarantineKey, /^quarantine\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/);
    assert.equal(existsSync(canonicalObjectPath(storage, quarantinedMetadata.sha256)), false);
    assert.equal(existsSync(canonicalObjectPath(storage, secondQuarantinedMetadata.sha256)), false);
    assert.equal(activeMetadata.sha256, sha256(activeBytes));
    assert.equal(quarantinedMetadata.sha256, sha256(quarantinedBytes));
    assert.equal(secondQuarantinedMetadata.sha256, sha256(secondQuarantinedBytes));

    const expectedBytesByHash = new Map([
      [activeMetadata.sha256, activeBytes],
      [quarantinedMetadata.sha256, quarantinedBytes],
      [secondQuarantinedMetadata.sha256, secondQuarantinedBytes],
    ]);
    const blobs = [
      blobRef(activeBytes, 'active'),
      blobRef(quarantinedBytes, 'quarantined'),
      blobRef(secondQuarantinedBytes, 'quarantined'),
    ];
    const index = makeIndex(blobs);
    const expectedFiles = index.blobs.map((blob) => `blobs/${blob.sha256.slice(0, 2)}/${blob.sha256}`).sort();

    // The primary contract root is the generated attachment storage root. The data
    // root that operators configure is also accepted and resolved strictly to its
    // generated `attachments` child; neither form causes orphans/incoming scanning.
    for (const [label, sourceRoot] of [
      ['storage-root', storage.rootPath],
      ['data-root', storage.dataRoot],
    ] as const) {
      const artifactDirectory = join(dir, `artifact-${label}`);
      const result = copy(index, sourceRoot, artifactDirectory);

      assert.deepEqual(result, { copyStatus: 'verified', copiedBytes: activeBytes.byteLength + quarantinedBytes.byteLength + secondQuarantinedBytes.byteLength });
      assert.deepEqual(listFilesRecursive(artifactDirectory), expectedFiles);
      for (const blob of index.blobs) {
        const destination = artifactDestination(artifactDirectory, blob.sha256);
        const expected = expectedBytesByHash.get(blob.sha256);
        assert.ok(expected !== undefined, `${label}: fixture must contain expected bytes for ${blob.sha256}`);
        assert.deepEqual(readFileSync(destination), expected, `${label}: copied bytes must be exact opaque bytes`);
      }
      assert.equal(JSON.stringify(result).includes(dir), false, 'copy result must not carry source or destination paths');
      assert.equal(JSON.stringify(result).includes('malware'), false, 'copy result must not make a malware claim');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('accepts the exact snapshot index produced by the task 1 extractor', () => {
  const dir = tempDir();
  const db = new DatabaseSync(':memory:');
  try {
    const storage = makeStorage(dir);
    const activeBytes = Buffer.from('contract active bytes', 'utf8');
    const quarantinedBytes = Buffer.from('contract quarantined bytes', 'utf8');
    writeBlobAtomic(storage, activeBytes);
    const quarantinedMetadata = writeBlobAtomic(storage, quarantinedBytes);
    moveToQuarantine(storage, quarantinedMetadata);

    // Minimal snapshot schema with the columns consumed by the extractor. The
    // important contract surface here is the real extractor output, not a test-
    // hand-written facsimile of the AttachmentArtifactIndex shape or hash.
    db.exec('CREATE TABLE attachment_blobs (sha256, byte_size, mime_type, storage_key, state)');
    db.exec('CREATE TABLE attachments (id, blob_sha256, status, mime_type, byte_size)');
    for (const entry of [
      { bytes: activeBytes, state: 'active', attachmentStatus: 'active', id: 'contract-active' },
      { bytes: quarantinedBytes, state: 'quarantined', attachmentStatus: 'quarantined', id: 'contract-quarantined' },
    ] as const) {
      const hash = sha256(entry.bytes);
      db.prepare('INSERT INTO attachment_blobs(sha256, byte_size, mime_type, storage_key, state) VALUES (?,?,?,?,?)')
        .run(hash, entry.bytes.byteLength, 'image/jpeg', objectKey(hash), entry.state);
      db.prepare('INSERT INTO attachments(id, blob_sha256, status, mime_type, byte_size) VALUES (?,?,?,?,?)')
        .run(entry.id, hash, entry.attachmentStatus, 'image/jpeg', entry.bytes.byteLength);
    }
    const snapshotPath = join(dir, 'contract-snapshot.sqlite');
    const snapshotBytes = createSqliteSnapshotFile(db, snapshotPath);
    const index = collectAttachmentArtifactIndexFromSnapshot({
      snapshotPath,
      installationId: INSTALLATION_ID,
      databaseSnapshotSha256: sha256(snapshotBytes),
    });

    const artifactDirectory = join(dir, 'contract-artifact');
    const result = copy(index, storage.rootPath, artifactDirectory);
    assert.deepEqual(result, { copyStatus: 'verified', copiedBytes: activeBytes.byteLength + quarantinedBytes.byteLength });
    assert.deepEqual(readFileSync(artifactDestination(artifactDirectory, sha256(activeBytes))), activeBytes);
    assert.deepEqual(readFileSync(artifactDestination(artifactDirectory, sha256(quarantinedBytes))), quarantinedBytes);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('empty index is verified zero-byte coverage and creates only the artifact blobs container', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const artifactDirectory = join(dir, 'empty-artifact');
    const result = copy(makeIndex([]), storage.rootPath, artifactDirectory);
    assert.deepEqual(result, { copyStatus: 'verified', copiedBytes: 0 });
    assert.equal(existsSync(join(artifactDirectory, 'blobs')), true);
    assert.deepEqual(listFilesRecursive(artifactDirectory), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('copy preflight calculates required artifact bytes and fails closed on insufficient or unavailable destination space', () => {
  const bytes = Buffer.from('space accounting evidence', 'utf8');
  const index = makeIndex([blobRef(bytes, 'active')]);
  const indexBytes = Buffer.byteLength(canonicalAttachmentArtifactIndexJson(index), 'utf8');
  const required = artifactCopyRequiredBytes(index);
  assert.equal(required, index.totalBytes + indexBytes + ARTIFACT_COPY_FILESYSTEM_RESERVE_BYTES, 'required bytes must exactly cover blob payload bytes, canonical index bytes, and filesystem metadata reserve');

  assert.doesNotThrow(() => assertArtifactCopySpaceAvailable({ requiredBytes: required, availableBytes: BigInt(required) + 1n }));
  assertBackupFailure(
    () => assertArtifactCopySpaceAvailable({ requiredBytes: required, availableBytes: BigInt(required) }),
    'artifact_copy_insufficient_space',
    'exactly zero slack must fail closed because directory/metadata allocation is not represented exactly',
  );
  assertBackupFailure(
    () => assertArtifactCopySpaceAvailable({ requiredBytes: required, availableBytes: BigInt(required) - 1n }),
    'artifact_copy_insufficient_space',
    'insufficient free space',
  );
  assertBackupFailure(
    () => assertArtifactCopySpaceAvailable({ requiredBytes: required, availableBytes: null }),
    'artifact_copy_free_space_unavailable',
    'unsupported free-space probe portability fallback',
  );
});

test('missing active and quarantined bytes fail closed without a verified claim', () => {
  const dir = tempDir();
  try {
    for (const state of ['active', 'quarantined'] as const) {
      const caseDir = join(dir, state);
      mkdirSync(caseDir, { recursive: true });
      const storage = makeStorage(caseDir);
      const bytes = Buffer.from(`missing ${state} bytes`, 'utf8');
      const index = makeIndex([blobRef(bytes, state)]);
      const artifactDirectory = join(caseDir, 'artifact');
      assertBackupFailure(
        () => copy(index, storage.rootPath, artifactDirectory),
        'artifact_source_missing',
        `${state} byte missing`,
      );
      assert.equal(existsSync(artifactDestination(artifactDirectory, index.blobs[0].sha256)), false);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('canonical source bytes with wrong size or hash fail closed for active and quarantined rows', () => {
  const dir = tempDir();
  try {
    const cases = [
      {
        noun: 'wrong size',
        corrupt: (expected: Buffer) => Buffer.concat([expected, Buffer.from([0])]),
        code: 'artifact_source_size_mismatch',
      },
      {
        noun: 'wrong hash at the same size',
        corrupt: (expected: Buffer) => {
          const changed = Buffer.from(expected);
          changed[0] = changed[0] ^ 0xff;
          return changed;
        },
        code: 'artifact_source_hash_mismatch',
      },
    ] as const;
    for (const state of ['active', 'quarantined'] as const) {
      for (const entry of cases) {
        const caseDir = join(dir, `${state}-${entry.noun.replaceAll(' ', '-')}`);
        mkdirSync(caseDir, { recursive: true });
        const storage = makeStorage(caseDir);
        const expectedBytes = Buffer.from(`expected ${state} ${entry.noun}`, 'utf8');
        const hash = sha256(expectedBytes);
        writeCanonicalBytes(storage, hash, entry.corrupt(expectedBytes));
        const index = makeIndex([blobRef(expectedBytes, state)]);
        assertBackupFailure(
          () => copy(index, storage.rootPath, join(caseDir, 'artifact')),
          entry.code,
          `${state} ${entry.noun}`,
        );
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('bytes present only in orphans or incoming are never scanned or included', () => {
  const dir = tempDir();
  try {
    for (const state of ['active', 'quarantined'] as const) {
      for (const area of ['orphans', 'incoming'] as const) {
        const caseDir = join(dir, `${state}-${area}`);
        mkdirSync(caseDir, { recursive: true });
        const storage = makeStorage(caseDir);
        const bytes = Buffer.from(`${state} bytes only in ${area}`, 'utf8');
        const hash = sha256(bytes);
        const areaRoot = area === 'orphans' ? storage.orphansPath : storage.incomingPath;
        // Deliberately mimic a canonical object layout beneath the forbidden area.
        // A implementation that scans whole trees would find this; the contract
        // requires orphans/incoming to remain invisible even when shaped like objects.
        const decoy = join(areaRoot, 'objects', hash.slice(0, 2), hash.slice(2, 4), hash);
        mkdirSync(dirname(decoy), { recursive: true, mode: 0o700 });
        writeFileSync(decoy, bytes, { mode: 0o600 });

        const index = makeIndex([blobRef(bytes, state)]);
        const artifactDirectory = join(caseDir, 'artifact');
        assertBackupFailure(
          () => copy(index, storage.rootPath, artifactDirectory),
          'artifact_source_missing',
          `${state} bytes only in ${area}`,
        );
        assert.equal(existsSync(artifactDestination(artifactDirectory, hash)), false);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('canonical object symlink or non-file path fails closed as unsafe', () => {
  const dir = tempDir();
  try {
    for (const kind of ['symlink', 'directory'] as const) {
      const caseDir = join(dir, kind);
      mkdirSync(caseDir, { recursive: true });
      const storage = makeStorage(caseDir);
      const bytes = Buffer.from(`unsafe canonical ${kind}`, 'utf8');
      const hash = sha256(bytes);
      const objectPath = canonicalObjectPath(storage, hash);
      mkdirSync(dirname(objectPath), { recursive: true, mode: 0o700 });
      if (kind === 'symlink') {
        const outside = join(caseDir, 'outside-bytes');
        writeFileSync(outside, bytes, { mode: 0o600 });
        symlinkSync(outside, objectPath, 'file');
      } else {
        mkdirSync(objectPath, { mode: 0o700 });
      }
      const index = makeIndex([blobRef(bytes, 'active')]);
      assertBackupFailure(
        () => copy(index, storage.rootPath, join(caseDir, 'artifact')),
        'artifact_source_path_unsafe',
        `canonical object ${kind}`,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('canonical object prefix file or symlink is unsafe rather than a missing object', () => {
  const dir = tempDir();
  try {
    for (const kind of ['file', 'symlink'] as const) {
      const caseDir = join(dir, `prefix-${kind}`);
      mkdirSync(caseDir, { recursive: true });
      const storage = makeStorage(caseDir);
      const bytes = Buffer.from(`unsafe object prefix ${kind}`, 'utf8');
      const hash = sha256(bytes);
      const firstPrefix = join(storage.objectsPath, hash.slice(0, 2));
      if (kind === 'file') {
        writeFileSync(firstPrefix, 'not a generated directory', 'utf8');
      } else {
        const outside = join(caseDir, 'outside-prefix');
        mkdirSync(outside, { recursive: true, mode: 0o700 });
        symlinkSync(outside, firstPrefix, process.platform === 'win32' ? 'junction' : 'dir');
      }
      const index = makeIndex([blobRef(bytes, 'active')]);
      assertBackupFailure(
        () => copy(index, storage.rootPath, join(caseDir, 'artifact')),
        'artifact_source_path_unsafe',
        `object prefix ${kind}`,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('quarantine content-hash scan rejects symlinks instead of following path escapes', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('quarantined evidence behind symlink test', 'utf8');
    const hash = sha256(bytes);
    const outside = join(dir, 'outside-quarantine-bytes');
    writeFileSync(outside, bytes, { mode: 0o600 });
    symlinkSync(outside, join(storage.quarantinePath, 'linked-escape'), 'file');

    const index = makeIndex([blobRef(bytes, 'quarantined')]);
    assertBackupFailure(
      () => copy(index, storage.rootPath, join(dir, 'artifact')),
      'artifact_source_path_unsafe',
      'quarantine symlink escape',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('duplicate matching quarantine source bytes are ambiguous and fail closed', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('duplicated quarantined evidence', 'utf8');
    const hash = sha256(bytes);
    for (const name of ['first-copy', 'second-copy']) {
      const path = join(storage.quarantinePath, '2026', '12', name);
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      writeFileSync(path, bytes, { mode: 0o600 });
    }
    const index = makeIndex([blobRef(bytes, 'quarantined')]);
    assertBackupFailure(
      () => copy(index, storage.rootPath, join(dir, 'artifact')),
      'artifact_source_duplicate',
      'duplicate quarantine content matches',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pre-existing artifact destination file directory or symlink is a no-overwrite conflict', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('destination conflict evidence', 'utf8');
    writeBlobAtomic(storage, bytes);
    const hash = sha256(bytes);
    const index = makeIndex([blobRef(bytes, 'active')]);

    for (const kind of ['file', 'directory', 'symlink'] as const) {
      const artifactDirectory = join(dir, `artifact-${kind}`);
      const destination = artifactDestination(artifactDirectory, hash);
      mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
      if (kind === 'file') {
        writeFileSync(destination, bytes, { mode: 0o600 });
      } else if (kind === 'directory') {
        mkdirSync(destination, { mode: 0o700 });
      } else {
        const outside = join(dir, 'outside-conflict-target');
        writeFileSync(outside, 'do not overwrite', 'utf8');
        symlinkSync(outside, destination, 'file');
      }

      assertBackupFailure(
        () => copy(index, storage.rootPath, artifactDirectory),
        'artifact_destination_conflict',
        `pre-existing destination ${kind}`,
      );
      if (kind === 'file') assert.deepEqual(readFileSync(destination), bytes, 'no-overwrite conflict must leave existing bytes untouched');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('artifact directory and blobs container symlink escapes fail closed', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('artifact path escape evidence', 'utf8');
    writeBlobAtomic(storage, bytes);
    const index = makeIndex([blobRef(bytes, 'active')]);

    assertBackupFailure(
      () => copy(index, storage.rootPath, 'relative-artifact-directory'),
      'invalid_artifact_directory',
      'relative artifact directory',
    );
    const artifactFile = join(dir, 'artifact-file');
    writeFileSync(artifactFile, 'not a directory', 'utf8');
    assertBackupFailure(
      () => copy(index, storage.rootPath, artifactFile),
      'invalid_artifact_directory',
      'artifact path is a regular file',
    );

    const realArtifact = join(dir, 'real-artifact');
    mkdirSync(realArtifact, { recursive: true, mode: 0o700 });
    const linkedArtifact = join(dir, 'linked-artifact');
    symlinkSync(realArtifact, linkedArtifact, process.platform === 'win32' ? 'junction' : 'dir');
    assertBackupFailure(
      () => copy(index, storage.rootPath, linkedArtifact),
      'artifact_destination_path_unsafe',
      'artifact directory symlink',
    );

    const artifactWithLinkedBlobs = join(dir, 'artifact-with-linked-blobs');
    mkdirSync(artifactWithLinkedBlobs, { recursive: true, mode: 0o700 });
    const outsideBlobs = join(dir, 'outside-blobs');
    mkdirSync(outsideBlobs, { recursive: true, mode: 0o700 });
    symlinkSync(outsideBlobs, join(artifactWithLinkedBlobs, 'blobs'), process.platform === 'win32' ? 'junction' : 'dir');
    assertBackupFailure(
      () => copy(index, storage.rootPath, artifactWithLinkedBlobs),
      'artifact_destination_path_unsafe',
      'artifact blobs symlink',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('malformed inconsistent duplicate or noncanonical index input fails before copying', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('index validation evidence', 'utf8');
    writeBlobAtomic(storage, bytes);
    const valid = makeIndex([blobRef(bytes, 'active')]);
    const artifactDirectory = join(dir, 'artifact');

    const inconsistent: readonly { noun: string; index: AttachmentArtifactIndex; code: string }[] = [
      {
        noun: 'wrong artifact set id',
        index: { ...valid, artifactSetId: 'other-artifact-set' } as unknown as AttachmentArtifactIndex,
        code: 'invalid_artifact_index',
      },
      {
        noun: 'wrong malware posture',
        index: { ...valid, malwareScanPosture: 'scanned_safe' } as unknown as AttachmentArtifactIndex,
        code: 'invalid_artifact_index',
      },
      {
        noun: 'blob count mismatch',
        index: { ...valid, blobCount: valid.blobCount + 1 },
        code: 'invalid_artifact_index',
      },
      {
        noun: 'total byte mismatch',
        index: { ...valid, totalBytes: valid.totalBytes + 1 },
        code: 'invalid_artifact_index',
      },
      {
        noun: 'blob index hash mismatch',
        index: { ...valid, blobIndexSha256: '0'.repeat(64) },
        code: 'invalid_artifact_index',
      },
      {
        noun: 'unsafe negative byte size',
        index: {
          ...valid,
          blobs: [{ ...valid.blobs[0], byteSize: -1 }],
        },
        code: 'invalid_artifact_index',
      },
      {
        noun: 'tombstoned count above referenced count',
        index: {
          ...valid,
          blobs: [{ ...valid.blobs[0], referencedAttachmentCount: 0, tombstonedAttachmentCount: 1 }],
        },
        code: 'invalid_artifact_index',
      },
      {
        noun: 'duplicate blob hash',
        index: makeIndex([valid.blobs[0], valid.blobs[0]], { preserveOrder: true }),
        code: 'artifact_blob_duplicate',
      },
    ];

    for (const entry of inconsistent) {
      assertBackupFailure(
        () => copy(entry.index, storage.rootPath, artifactDirectory),
        entry.code,
        entry.noun,
      );
    }

    const sparseBlobs = [valid.blobs[0]] as unknown[];
    sparseBlobs.length = 2;
    assertBackupFailure(
      () => copy({ ...valid, blobCount: 2, blobs: sparseBlobs } as AttachmentArtifactIndex, storage.rootPath, artifactDirectory),
      'invalid_artifact_index',
      'sparse blob array hole',
    );

    const first = manualBlobRef('a'.repeat(64), 1, 'active');
    const second = manualBlobRef('b'.repeat(64), 1, 'active');
    const unsorted = makeIndex([second, first], { preserveOrder: true });
    assertBackupFailure(
      () => copy(unsorted, storage.rootPath, artifactDirectory),
      'invalid_artifact_index',
      'noncanonical blob ordering',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('source roots that are relative missing remote or symlinked fail closed', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('source root validation evidence', 'utf8');
    writeBlobAtomic(storage, bytes);
    const index = makeIndex([blobRef(bytes, 'active')]);
    const artifactDirectory = join(dir, 'artifact');

    assertBackupFailure(
      () => copy(index, 'relative-source-root', artifactDirectory),
      'invalid_artifact_source_root',
      'relative source root',
    );
    assertBackupFailure(
      () => copy(index, join(dir, 'missing-source'), artifactDirectory),
      'invalid_artifact_source_root',
      'missing source root',
    );
    assertBackupFailure(
      () => copy(index, '//server/share/attachments', artifactDirectory),
      'remote_path_refused',
      'remote source root',
    );

    const linkParent = join(dir, 'link-parent');
    mkdirSync(linkParent, { recursive: true });
    symlinkSync(storage.rootPath, join(linkParent, 'linked-source'), process.platform === 'win32' ? 'junction' : 'dir');
    assertBackupFailure(
      () => copy(index, join(linkParent, 'linked-source'), artifactDirectory),
      'artifact_source_path_unsafe',
      'symlinked source root',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('quarantined rows can resolve a valid canonical object left by an incomplete quarantine move', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('quarantined metadata with canonical bytes still present', 'utf8');
    const metadata = writeBlobAtomic(storage, bytes);
    assert.equal(existsSync(canonicalObjectPath(storage, metadata.sha256)), true);

    const index = makeIndex([blobRef(bytes, 'quarantined')]);
    const artifactDirectory = join(dir, 'artifact');
    const result = copy(index, storage.rootPath, artifactDirectory);
    assert.deepEqual(result, { copyStatus: 'verified', copiedBytes: bytes.byteLength });
    assert.deepEqual(readFileSync(artifactDestination(artifactDirectory, metadata.sha256)), bytes);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('active rows do not fall back to quarantine when their canonical object is missing', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('active index but physically quarantined bytes', 'utf8');
    const metadata = writeBlobAtomic(storage, bytes);
    moveToQuarantine(storage, metadata);
    assert.equal(existsSync(canonicalObjectPath(storage, metadata.sha256)), false);

    // The byte content is present in quarantine, but the snapshot index says the
    // blob is active. That state/location inconsistency (typically concurrent
    // mutation after the snapshot) is not evidence the copier may silently
    // reinterpret; active rows must resolve at the canonical object path.
    const index = makeIndex([blobRef(bytes, 'active')]);
    assertBackupFailure(
      () => copy(index, storage.rootPath, join(dir, 'artifact')),
      'artifact_source_missing',
      'active row with bytes only in quarantine',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('orphans produced by the storage lifecycle are visible there but still excluded from backup evidence', () => {
  const dir = tempDir();
  try {
    const storage = makeStorage(dir);
    const bytes = Buffer.from('orphaned lifecycle bytes', 'utf8');
    const metadata = writeBlobAtomic(storage, bytes);
    const orphanKey = moveToOrphans(storage, metadata);
    assert.match(orphanKey, /^orphans\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/);

    const index = makeIndex([blobRef(bytes, 'active')]);
    assertBackupFailure(
      () => copy(index, storage.rootPath, join(dir, 'artifact')),
      'artifact_source_missing',
      'lifecycle orphan exclusion',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
