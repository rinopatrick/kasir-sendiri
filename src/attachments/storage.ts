import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, closeSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { assertCanonicalLocalPath, assertLocalWorkingPath, canonicalizePathLenient, hasRemotePathSyntax, pathBelow, prepareContainedDirectory, samePath } from '../lib/local-paths.ts';
import { AttachmentError } from './types.ts';

export interface AttachmentStorageRoot {
  dataRoot: string;
  rootPath: string;
  objectsPath: string;
  quarantinePath: string;
  orphansPath: string;
  incomingPath: string;
  quotaBytes: number;
}

export interface AttachmentBlobMetadata {
  storageKey: string;
  sha256: string;
  byteSize: number;
}

export interface AttachmentFileMetadata {
  path?: string;
  storageKey?: string;
  sha256: string;
  byteSize: number;
}

const OBJECT_KEY = /^objects\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f]{64})$/;
const DEFAULT_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
const HEX64 = /^[0-9a-f]{64}$/;

function fail(code: string, message: string): never {
  throw new AttachmentError(code, message);
}

const attachmentPathOptions = { noun: 'attachment', invalidCode: 'invalid_attachment_path', fail };

function blobUnavailable(reason: string, message: string): never {
  throw new AttachmentError('attachment_blob_unavailable', message, { reason });
}

function rejectLexicallyUnsafeDataRoot(dataRoot: string): void {
  if (hasRemotePathSyntax(dataRoot)) fail('remote_path_refused', 'attachment artifacts must remain on local working media; network paths are refused');
  if (!isAbsolute(dataRoot)) fail('invalid_attachment_path', 'attachment data root must be an absolute local path');
  if (dataRoot.split(/[\\/]+/).includes('..')) fail('invalid_attachment_path', 'attachment data root must not contain traversal segments');
}

export function resolveAttachmentRoot(options: { configuredRoot?: string; quotaBytes?: number } = {}): AttachmentStorageRoot {
  const inputRoot = options.configuredRoot ?? join(process.cwd(), 'artifacts');
  rejectLexicallyUnsafeDataRoot(inputRoot);
  const lexicalDataRoot = assertLocalWorkingPath(inputRoot, attachmentPathOptions);
  const canonicalDataRoot = canonicalizePathLenient(lexicalDataRoot, attachmentPathOptions);
  assertCanonicalLocalPath(canonicalDataRoot, attachmentPathOptions);
  if (!samePath(lexicalDataRoot, canonicalDataRoot)) {
    fail('path_escape_refused', 'attachment data root must be canonical local storage; symlink, junction, or reparse indirection is refused');
  }
  mkdirSync(canonicalDataRoot, { recursive: true, mode: 0o700 });
  const rootPath = prepareContainedDirectory(canonicalDataRoot, 'attachments', attachmentPathOptions);
  const objectsPath = prepareContainedDirectory(rootPath, 'objects', attachmentPathOptions);
  const quarantinePath = prepareContainedDirectory(rootPath, 'quarantine', attachmentPathOptions);
  const orphansPath = prepareContainedDirectory(rootPath, 'orphans', attachmentPathOptions);
  const incomingPath = prepareContainedDirectory(rootPath, 'incoming', attachmentPathOptions);
  for (const path of [rootPath, objectsPath, quarantinePath, orphansPath, incomingPath]) {
    try { chmodSync(path, 0o700); } catch { }
  }
  const quotaBytes = options.quotaBytes ?? DEFAULT_QUOTA_BYTES;
  if (!Number.isSafeInteger(quotaBytes) || quotaBytes < 1) fail('invalid_attachment_path', 'attachment storage quota must be a positive integer');
  return { dataRoot: canonicalDataRoot, rootPath, objectsPath, quarantinePath, orphansPath, incomingPath, quotaBytes };
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function validateMetadata(metadata: AttachmentBlobMetadata): void {
  if (!HEX64.test(metadata.sha256) || !Number.isSafeInteger(metadata.byteSize) || metadata.byteSize < 0 || !OBJECT_KEY.test(metadata.storageKey)) {
    blobUnavailable('invalid_metadata', 'attachment blob metadata is invalid');
  }
}

function objectPath(root: AttachmentStorageRoot, storageKey: string): string {
  const match = OBJECT_KEY.exec(storageKey);
  if (match === null) blobUnavailable('invalid_metadata', 'attachment object key is not generated object storage');
  const candidate = join(root.objectsPath, match[1], match[2], match[3]);
  if (!pathBelow(root.objectsPath, candidate)) blobUnavailable('path_unsafe', 'attachment object path escapes generated object storage');
  return candidate;
}

function canonicalExistingObjectPath(root: AttachmentStorageRoot, storageKey: string): string {
  const candidate = objectPath(root, storageKey);
  let canonical: string;
  try {
    canonical = realpathSync(candidate);
  } catch {
    blobUnavailable('missing', 'attachment object bytes are missing');
  }
  assertCanonicalLocalPath(canonical, attachmentPathOptions);
  if (!samePath(canonical, candidate) || !pathBelow(root.objectsPath, canonical)) {
    blobUnavailable('path_unsafe', 'attachment object path is not canonical generated object storage');
  }
  return canonical;
}

export function readVerifiedBlob(root: AttachmentStorageRoot, metadata: AttachmentBlobMetadata): Buffer {
  validateMetadata(metadata);
  const path = canonicalExistingObjectPath(root, metadata.storageKey);
  const bytes = readFileSync(path);
  if (bytes.length !== metadata.byteSize) blobUnavailable('size_mismatch', 'attachment object byte size does not match metadata');
  if (sha256Hex(bytes) !== metadata.sha256) blobUnavailable('hash_mismatch', 'attachment object SHA-256 does not match metadata');
  return bytes;
}

function writeTempExclusive(path: string, bytes: Uint8Array): void {
  const fd = openSync(path, 'wx', 0o600);
  try {
    writeFileSync(fd, bytes);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function moveGeneratedFileNoOverwrite(sourcePath: string, destinationPath: string): void {
  mkdirSync(dirname(destinationPath), { recursive: true, mode: 0o700 });
  linkSync(sourcePath, destinationPath);
  unlinkSync(sourcePath);
}

export function moveToOrphans(root: AttachmentStorageRoot, metadata: AttachmentFileMetadata): string {
  return moveVerifiedFile(root, metadata, 'orphans');
}

export function moveToQuarantine(root: AttachmentStorageRoot, metadata: AttachmentFileMetadata): string {
  return moveVerifiedFile(root, metadata, 'quarantine');
}

function cleanupTempAsOrphan(root: AttachmentStorageRoot, tempPath: string, sha256: string, byteSize: number): void {
  try {
    moveToOrphans(root, { path: tempPath, sha256, byteSize });
  } catch {
    try { unlinkSync(tempPath); } catch { }
  }
}

function directoryBytes(path: string): number {
  let total = 0;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) {
      total += directoryBytes(child);
    } else if (entry.isFile()) {
      total += statSync(child).size;
    } else {
      throw new AttachmentError('attachment_blob_unavailable', 'attachment storage contains non-file generated entries', { reason: 'path_unsafe' });
    }
  }
  return total;
}

export function physicalStoreBytes(root: AttachmentStorageRoot): number {
  return directoryBytes(root.objectsPath) + directoryBytes(root.quarantinePath) + directoryBytes(root.orphansPath);
}

function assertQuotaAvailable(root: AttachmentStorageRoot, additionalBytes: number): void {
  if (physicalStoreBytes(root) + additionalBytes > root.quotaBytes) {
    throw new AttachmentError('attachment_storage_quota_exceeded', 'attachment storage quota exceeded', { quotaBytes: root.quotaBytes, physicalStoreBytes: physicalStoreBytes(root) });
  }
}

export function writeBlobAtomic(root: AttachmentStorageRoot, bytes: Uint8Array): AttachmentBlobMetadata & { reused: boolean } {
  const sha256 = sha256Hex(bytes);
  const byteSize = bytes.byteLength;
  const storageKey = `objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
  const metadata = { storageKey, sha256, byteSize };
  validateMetadata(metadata);
  const destination = objectPath(root, storageKey);
  if (existsSync(destination)) {
    readVerifiedBlob(root, metadata);
    return { ...metadata, reused: true };
  }
  assertQuotaAvailable(root, byteSize);
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const tempPath = join(root.incomingPath, `${randomUUID()}.part`);
  let tempExists = false;
  try {
    writeTempExclusive(tempPath, bytes);
    tempExists = true;
    assertQuotaAvailable(root, byteSize);
    try {
      linkSync(tempPath, destination);
    } catch (error) {
      if (existsSync(destination)) {
        unlinkSync(tempPath);
        tempExists = false;
        readVerifiedBlob(root, metadata);
        return { ...metadata, reused: true };
      }
      throw error;
    }
    unlinkSync(tempPath);
    tempExists = false;
    readVerifiedBlob(root, metadata);
    return { ...metadata, reused: false };
  } catch (error) {
    if (tempExists && existsSync(tempPath)) cleanupTempAsOrphan(root, tempPath, sha256, byteSize);
    throw error;
  }
}

function sourcePathForMove(root: AttachmentStorageRoot, metadata: AttachmentFileMetadata): string {
  if (typeof metadata.path === 'string') {
    let candidate: string;
    try {
      candidate = realpathSync(metadata.path);
    } catch {
      throw new AttachmentError('attachment_blob_unavailable', 'attachment file bytes are missing', { reason: 'missing' });
    }
    assertCanonicalLocalPath(candidate, attachmentPathOptions);
    if (!pathBelow(root.rootPath, candidate)) throw new AttachmentError('attachment_blob_unavailable', 'attachment file path is outside generated storage', { reason: 'path_unsafe' });
    return candidate;
  }
  if (typeof metadata.storageKey === 'string') return canonicalExistingObjectPath(root, metadata.storageKey);
  throw new AttachmentError('attachment_blob_unavailable', 'attachment file metadata has no generated source path', { reason: 'invalid_metadata' });
}

function moveVerifiedFile(root: AttachmentStorageRoot, metadata: AttachmentFileMetadata, area: 'orphans' | 'quarantine'): string {
  if (!HEX64.test(metadata.sha256) || !Number.isSafeInteger(metadata.byteSize) || metadata.byteSize < 0) {
    throw new AttachmentError('attachment_blob_unavailable', 'attachment file metadata is invalid', { reason: 'invalid_metadata' });
  }
  const source = sourcePathForMove(root, metadata);
  const bytes = readFileSync(source);
  if (bytes.length !== metadata.byteSize) throw new AttachmentError('attachment_blob_unavailable', 'attachment file byte size does not match metadata', { reason: 'size_mismatch' });
  if (sha256Hex(bytes) !== metadata.sha256) throw new AttachmentError('attachment_blob_unavailable', 'attachment file SHA-256 does not match metadata', { reason: 'hash_mismatch' });
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const name = randomUUID();
  const key = `${area}/${yyyy}/${mm}/${name}`;
  const destination = join(root.rootPath, area, yyyy, mm, name);
  if (!pathBelow(join(root.rootPath, area), destination)) throw new AttachmentError('attachment_blob_unavailable', 'attachment destination escapes generated storage', { reason: 'path_unsafe' });
  if (existsSync(destination)) throw new AttachmentError('attachment_storage_conflict', `${area} object already exists`);
  moveGeneratedFileNoOverwrite(source, destination);
  return key;
}
