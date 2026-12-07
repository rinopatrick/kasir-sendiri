import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { assertCanonicalLocalPath, assertLocalWorkingPath, canonicalizePathLenient, hasRemotePathSyntax, prepareContainedDirectory, samePath } from '../lib/local-paths.ts';
import { AttachmentError } from './types.ts';

export interface AttachmentStorageRoot {
  dataRoot: string;
  rootPath: string;
  objectsPath: string;
  quarantinePath: string;
  orphansPath: string;
}

function fail(code: string, message: string): never {
  const mapped = code === 'invalid_local_path' ? 'invalid_attachment_path' : code;
  throw new AttachmentError(mapped, message.replace(/^backup\b/, 'attachment'));
}

function rejectLexicallyUnsafeDataRoot(dataRoot: string): void {
  if (hasRemotePathSyntax(dataRoot)) fail('remote_path_refused', 'attachment artifacts must remain on local working media; network paths are refused');
  if (!isAbsolute(dataRoot)) fail('invalid_attachment_path', 'attachment data root must be an absolute local path');
  if (dataRoot.split(/[\/]+/).includes('..')) fail('invalid_attachment_path', 'attachment data root must not contain traversal segments');
}

export function resolveAttachmentRoot(options: { dataRoot: string }): AttachmentStorageRoot {
  rejectLexicallyUnsafeDataRoot(options.dataRoot);
  const lexicalDataRoot = assertLocalWorkingPath(options.dataRoot, fail, 'attachment');
  const canonicalDataRoot = canonicalizePathLenient(lexicalDataRoot, fail, 'attachment');
  assertCanonicalLocalPath(canonicalDataRoot, fail, 'attachment');
  if (!samePath(lexicalDataRoot, canonicalDataRoot)) {
    fail('path_escape_refused', 'attachment data root must be canonical local storage; symlink, junction, or reparse indirection is refused');
  }
  mkdirSync(canonicalDataRoot, { recursive: true, mode: 0o700 });
  const rootPath = prepareContainedDirectory(canonicalDataRoot, 'attachments', fail, 'attachment');
  const objectsPath = prepareContainedDirectory(rootPath, 'objects', fail, 'attachment');
  const quarantinePath = prepareContainedDirectory(rootPath, 'quarantine', fail, 'attachment');
  const orphansPath = prepareContainedDirectory(rootPath, 'orphans', fail, 'attachment');
  for (const path of [rootPath, objectsPath, quarantinePath, orphansPath]) {
    try { chmodSync(path, 0o700); } catch { /* Windows ACLs do not expose POSIX mode reliably. */ }
  }
  return { dataRoot: canonicalDataRoot, rootPath, objectsPath, quarantinePath, orphansPath };
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
