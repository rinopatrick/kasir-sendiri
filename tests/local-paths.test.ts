import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertLocalWorkingPath,
  isFullyQualifiedAbsoluteLocalPath,
  canonicalizePathLenient,
  pathBelow,
  pathWithin,
  prepareContainedDirectory,
} from '../src/lib/local-paths.ts';

const attachmentPaths = { noun: 'attachment', invalidCode: 'invalid_attachment_path' };

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-local-paths-'));
}

test('local path validation rejects network syntax, NUL, relative paths, and traversal fail-closed', () => {
  const remoteExamples = [
    '//server/share',
    '\\server\share',
    '\\?\UNC\server\share',
    's3://bucket/attachments',
    'file://server/share',
  ];
  for (const input of remoteExamples) {
    assert.throws(
      () => assertLocalWorkingPath(input, attachmentPaths),
      (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'remote_path_refused',
      input,
    );
  }

  assert.throws(
    () => assertLocalWorkingPath('relative/attachments', { ...attachmentPaths, requireAbsoluteInput: true }),
    (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'invalid_attachment_path',
  );
  assert.throws(
    () => assertLocalWorkingPath(`${tempRoot()}/base/../escape`, { ...attachmentPaths, rejectTraversal: true }),
    (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'invalid_attachment_path',
  );
  assert.throws(
    () => assertLocalWorkingPath(`bad\0path`, attachmentPaths),
    (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'invalid_attachment_path',
  );
});


test('fully qualified absolute path detection simulates Windows and Linux path grammar', () => {
  assert.equal(isFullyQualifiedAbsoluteLocalPath('C:\\catalog\\backup.jsonl', 'win32'), true);
  assert.equal(isFullyQualifiedAbsoluteLocalPath('C:/catalog/backup.jsonl', 'win32'), true);
  assert.equal(isFullyQualifiedAbsoluteLocalPath('/catalog/backup.jsonl', 'win32'), false);
  assert.equal(isFullyQualifiedAbsoluteLocalPath('C:catalog\\backup.jsonl', 'win32'), false);
  assert.equal(isFullyQualifiedAbsoluteLocalPath('\\\\server\\share\\backup.jsonl', 'win32'), false);

  assert.equal(isFullyQualifiedAbsoluteLocalPath('/var/lib/kasir/backup.jsonl', 'linux'), true);
  assert.equal(isFullyQualifiedAbsoluteLocalPath('C:\\catalog\\backup.jsonl', 'linux'), false);
  assert.equal(isFullyQualifiedAbsoluteLocalPath('var/lib/kasir/backup.jsonl', 'linux'), false);
});

test('local working path validation enforces the host fully-qualified absolute grammar', () => {
  const options = { ...attachmentPaths, requireAbsoluteInput: true };
  if (process.platform === 'win32') {
    assert.throws(
      () => assertLocalWorkingPath('/catalog/backup.jsonl', options),
      (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'invalid_attachment_path',
    );
    assert.doesNotThrow(() => assertLocalWorkingPath('C:\\catalog\\backup.jsonl', options));
  } else {
    assert.doesNotThrow(() => assertLocalWorkingPath('/catalog/backup.jsonl', options));
    assert.throws(
      () => assertLocalWorkingPath('C:\\catalog\\backup.jsonl', options),
      (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'invalid_attachment_path',
    );
  }
});

test('contained directory preparation rejects symlink escape before creating outside directories', (t) => {
  const base = tempRoot();
  const outside = tempRoot();
  t.after(() => {
    rmSync(base, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  const callerRoot = join(base, 'caller-root');
  mkdirSync(callerRoot, { recursive: true });
  const escapedChild = join(callerRoot, 'installation-child');
  symlinkSync(outside, escapedChild, 'junction');

  assert.throws(
    () => prepareContainedDirectory(callerRoot, 'installation-child', attachmentPaths),
    (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'path_escape_refused',
  );
  assert.equal(existsSync(join(outside, 'unexpected-write')), false);
});

test('canonical lenient paths and containment helpers distinguish inside from sibling-prefix escape', (t) => {
  const base = tempRoot();
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, 'store');
  const child = join(root, 'objects', 'ab');
  const siblingPrefix = join(base, 'store-evil');

  assert.equal(pathWithin(root, child), true);
  assert.equal(pathBelow(root, child), true);
  assert.equal(pathWithin(root, siblingPrefix), false);
  assert.equal(pathBelow(root, root), false);
  assert.equal(canonicalizePathLenient(child).includes('objects'), true);
});
