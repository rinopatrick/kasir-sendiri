import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';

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
    const resolved = resolveAttachmentRoot({ dataRoot: join(dataRoot, 'nested') });
    assert.equal(resolved.dataRoot, realpathSync(join(dataRoot, 'nested')));
    assert.equal(resolved.rootPath, join(realpathSync(join(dataRoot, 'nested')), 'attachments'));
    assert.equal(existsSync(resolved.rootPath), true);

    for (const remote of ['//server/share', '\\server\share', 'file://server/share', 'smb://server/share']) {
      expectPathError(() => resolveAttachmentRoot({ dataRoot: remote }), 'remote_path_refused');
    }
    expectPathError(() => resolveAttachmentRoot({ dataRoot: 'attachments-data' }), 'invalid_attachment_path');
    expectPathError(() => resolveAttachmentRoot({ dataRoot: `${dataRoot}/../nested` }), 'invalid_attachment_path');
    expectPathError(() => resolveAttachmentRoot({ dataRoot: `${dataRoot}\0x` }), 'invalid_attachment_path');

    symlinkSync(outside, join(symlinkParent, 'linked-data'), process.platform === 'win32' ? 'junction' : 'dir');
    expectPathError(() => resolveAttachmentRoot({ dataRoot: join(symlinkParent, 'linked-data') }), 'path_escape_refused');
  } finally {
    cleanup(dataRoot);
    cleanup(outside);
    cleanup(symlinkParent);
  }
});
