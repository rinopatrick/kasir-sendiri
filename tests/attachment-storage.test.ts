import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { moveToOrphans, moveToQuarantine, readVerifiedBlob, resolveAttachmentRoot, writeBlobAtomic } from '../src/attachments/storage.ts';

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-attachment-root-'));
}

function cleanup(path: string): void {
  rmSync(path, { recursive: true, force: true });
}

function expectPathError(work: () => unknown, code: string): void {
  assert.throws(work, (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: string }).code === code);
}

test('attachment root is canonical local generated storage and rejects remote relative traversal NUL and symlink escape', () => {
  const dataRoot = tempRoot();
  const outside = tempRoot();
  const symlinkParent = tempRoot();
  try {
    mkdirSync(join(dataRoot, 'nested'));
    const resolved = resolveAttachmentRoot({ configuredRoot: join(dataRoot, 'nested') });
    assert.equal(resolved.dataRoot, realpathSync(join(dataRoot, 'nested')));
    assert.equal(resolved.rootPath, join(realpathSync(join(dataRoot, 'nested')), 'attachments'));
    assert.equal(existsSync(resolved.rootPath), true);

    const backslash = String.fromCharCode(92);
    for (const remote of ['//server/share', `${backslash}${backslash}server${backslash}share`, 'file://server/share', 'smb://server/share']) {
      expectPathError(() => resolveAttachmentRoot({ configuredRoot: remote }), 'remote_path_refused');
    }
    expectPathError(() => resolveAttachmentRoot({ configuredRoot: 'attachments-data' }), 'invalid_attachment_path');
    expectPathError(() => resolveAttachmentRoot({ configuredRoot: `${dataRoot}/../nested` }), 'invalid_attachment_path');
    expectPathError(() => resolveAttachmentRoot({ configuredRoot: `${dataRoot}\0x` }), 'invalid_attachment_path');

    symlinkSync(outside, join(symlinkParent, 'linked-data'), process.platform === 'win32' ? 'junction' : 'dir');
    expectPathError(() => resolveAttachmentRoot({ configuredRoot: join(symlinkParent, 'linked-data') }), 'path_escape_refused');
  } finally {
    cleanup(dataRoot);
    cleanup(outside);
    cleanup(symlinkParent);
  }
});

test('blob writes are atomic no-overwrite content addressed and reads fail closed on corruption or unsafe metadata', () => {
  const dataRoot = tempRoot();
  try {
    const root = resolveAttachmentRoot({ configuredRoot: dataRoot });
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    const written = writeBlobAtomic(root, bytes);
    assert.match(written.storageKey, /^objects\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{64}$/);
    assert.equal(written.sha256, '74f81fe167d99b4cb41d6d0ccda82278caee9f3e2f25d5e5a3936ff3dcec60d0');
    assert.equal(written.byteSize, 5);
    assert.equal(written.reused, false);
    assert.deepEqual([...readVerifiedBlob(root, written)], [...bytes]);

    const replay = writeBlobAtomic(root, bytes);
    assert.equal(replay.storageKey, written.storageKey);
    assert.equal(replay.reused, true);

    const objectPath = join(root.rootPath, ...written.storageKey.split('/'));
    const tampered = { ...written, byteSize: 6 };
    expectPathError(() => readVerifiedBlob(root, tampered), 'attachment_blob_unavailable');
    const mismatchedHash = { ...written, sha256: '0'.repeat(64) };
    expectPathError(() => readVerifiedBlob(root, mismatchedHash), 'attachment_blob_unavailable');
    for (const badKey of ['../x', 'objects/../../x', 'objects//x', `objects/${written.sha256}${String.fromCharCode(0)}`, 'quarantine/' + written.sha256]) {
      expectPathError(() => readVerifiedBlob(root, { ...written, storageKey: badKey }), 'attachment_blob_unavailable');
    }

    const orphan = writeBlobAtomic(root, new Uint8Array([9, 8, 7]));
    const orphanKey = moveToOrphans(root, orphan);
    assert.match(orphanKey, /^orphans\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/);
    expectPathError(() => readVerifiedBlob(root, orphan), 'attachment_blob_unavailable');

    const quarantined = writeBlobAtomic(root, new Uint8Array([6, 6, 6]));
    const quarantineKey = moveToQuarantine(root, quarantined);
    assert.match(quarantineKey, /^quarantine\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/);
    expectPathError(() => readVerifiedBlob(root, { ...quarantined, storageKey: quarantineKey }), 'attachment_blob_unavailable');
    assert.equal(existsSync(objectPath), true);
  } finally {
    cleanup(dataRoot);
  }
});


test('attachment root has incoming staging and storage quota fails closed without counting reused bytes', () => {
  const dataRoot = tempRoot();
  try {
    const root = resolveAttachmentRoot({ configuredRoot: dataRoot, quotaBytes: 8 });
    assert.equal(existsSync(join(root.rootPath, 'incoming')), true);
    const first = writeBlobAtomic(root, new Uint8Array([1, 2, 3, 4]));
    assert.equal(first.reused, false);
    const replay = writeBlobAtomic(root, new Uint8Array([1, 2, 3, 4]));
    assert.equal(replay.reused, true);
    expectPathError(() => writeBlobAtomic(root, new Uint8Array([5, 6, 7, 8, 9])), 'attachment_storage_quota_exceeded');
    assert.equal(existsSync(join(root.rootPath, 'incoming')), true);
    assert.deepEqual(readVerifiedBlob(root, first), Buffer.from([1, 2, 3, 4]));
  } finally {
    cleanup(dataRoot);
  }
});
