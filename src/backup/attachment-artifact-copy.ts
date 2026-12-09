import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { join } from 'node:path';
import { canonicalJson } from '../lib/canonical-json.ts';
import {
  assertCanonicalLocalPath,
  assertLocalWorkingPath,
  canonicalizePathLenient,
  pathBelow,
  samePath,
  type LocalPathOptions,
} from '../lib/local-paths.ts';
import { failArtifact } from './artifact-provider.ts';
import type {
  AttachmentArtifactIndex,
  AttachmentBackupBlobRef,
} from './attachment-artifact-index.ts';

/**
 * Verified byte copier for the `attachment-external-bytes` artifact set
 * (attachment backup integration plan task 2). The copier treats attachment bytes
 * as opaque evidence: it never parses, renders, executes, rewrites, or makes a
 * malware-safety claim about them. Integrity means only byte size plus SHA-256
 * equality with the snapshot-derived index.
 *
 * Source resolution is deliberately narrow:
 * - the canonical content-addressed object path is tried first;
 * - active rows must resolve there;
 * - quarantined rows whose canonical object is absent are resolved by a controlled
 *   recursive content-hash scan of `quarantine` only, because quarantine move keys
 *   are random and are not persisted;
 * - `orphans` and `incoming` are never scanned or included.
 *
 * Destination writes are temp-file + fsync + hard-link no-overwrite into
 * `blobs/<2hex>/<sha256>` beneath the supplied artifact directory. Every copied
 * artifact is then reread and size/hash verified. The function returns
 * `copyStatus: 'verified'` only after every blob in the index passes that reread.
 * Any missing, corrupt, ambiguous, escaping, conflicting, or malformed input throws
 * a typed backup error instead of returning a verified claim.
 */
export interface CopyVerifiedBytesInput {
  index: AttachmentArtifactIndex;
  /**
   * Canonical local attachment storage root (the directory containing `objects`
   * and `quarantine`). The operator-configured data root is also accepted when it
   * contains exactly one canonical generated `attachments` child.
   */
  sourceRoot: string;
  /** Local artifact-set directory; blob files are laid out beneath its `blobs` child. */
  artifactDirectory: string;
}

export interface CopyVerifiedBytesResult {
  copyStatus: 'verified';
  copiedBytes: number;
}

const HEX_64 = /^[0-9a-f]{64}$/;
const INPUT_KEYS = ['artifactDirectory', 'index', 'sourceRoot'] as const;
const INDEX_KEYS = [
  'artifactSetId',
  'blobCount',
  'blobIndexSha256',
  'blobs',
  'databaseSnapshotSha256',
  'formatVersion',
  'installationId',
  'malwareScanPosture',
  'totalBytes',
] as const;
const BLOB_KEYS = [
  'byteSize',
  'referencedAttachmentCount',
  'sha256',
  'state',
  'tombstonedAttachmentCount',
] as const;

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[], noun: string, code: string): void {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    failArtifact(code, `${noun} has unknown or missing fields`);
  }
}

function invalidIndex(message: string): never {
  failArtifact('invalid_artifact_index', message);
}

function errorCode(error: unknown): string | null {
  return typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isMissingFilesystemNode(error: unknown): boolean {
  const code = errorCode(error);
  return code === 'ENOENT' || code === 'ENOTDIR';
}

function pathOptions(noun: string, invalidCode: string): LocalPathOptions {
  return {
    noun,
    invalidCode,
    requireAbsoluteInput: true,
    rejectTraversal: true,
    fail: failArtifact,
  };
}

function nonNegativeSafeInteger(value: unknown, noun: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    invalidIndex(`${noun} must be a non-negative safe integer`);
  }
  return value as number;
}

function validateBlobRef(value: unknown): AttachmentBackupBlobRef {
  if (!isObject(value)) invalidIndex('artifact blob ref must be an object');
  exactKeys(value, BLOB_KEYS, 'artifact blob ref', 'invalid_artifact_index');
  const hash = value.sha256;
  if (typeof hash !== 'string' || !HEX_64.test(hash)) {
    invalidIndex('artifact blob sha256 must be lowercase sha256 hex');
  }
  const byteSize = nonNegativeSafeInteger(value.byteSize, 'artifact blob byte size');
  const state = value.state;
  if (state !== 'active' && state !== 'quarantined') {
    invalidIndex('artifact blob state is unknown');
  }
  const referencedAttachmentCount = nonNegativeSafeInteger(value.referencedAttachmentCount, 'artifact referenced attachment count');
  const tombstonedAttachmentCount = nonNegativeSafeInteger(value.tombstonedAttachmentCount, 'artifact tombstoned attachment count');
  if (tombstonedAttachmentCount > referencedAttachmentCount) {
    invalidIndex('artifact tombstoned attachment count cannot exceed referenced attachment count');
  }
  return {
    sha256: hash as string,
    byteSize,
    state,
    referencedAttachmentCount,
    tombstonedAttachmentCount,
  };
}

/**
 * SHA-256 over the canonical JSON array of extended blob refs. Hashing one small
 * ref at a time preserves the exact canonical bytes while keeping full-store
 * indexes outside the canonical-json single-payload breadth budget.
 */
function attachmentBlobIndexSha256(sortedBlobs: readonly AttachmentBackupBlobRef[]): string {
  const hash = createHash('sha256');
  hash.update('[', 'utf8');
  for (const [index, blob] of sortedBlobs.entries()) {
    if (index > 0) hash.update(',', 'utf8');
    hash.update(canonicalJson(blob), 'utf8');
  }
  hash.update(']', 'utf8');
  return hash.digest('hex');
}

function validateIndex(value: unknown): AttachmentArtifactIndex {
  if (!isObject(value)) invalidIndex('artifact index must be an object');
  exactKeys(value, INDEX_KEYS, 'artifact index', 'invalid_artifact_index');
  if (value.artifactSetId !== 'attachment-external-bytes') invalidIndex('artifact set id must be attachment-external-bytes');
  if (value.formatVersion !== 1) invalidIndex('artifact formatVersion must be 1');
  const installationId = value.installationId;
  if (typeof installationId !== 'string' || installationId.trim().length === 0 || installationId.length > 512 || /[\u0000-\u001f\u007f]/.test(installationId)) {
    invalidIndex('installation id must be a non-empty bounded string without control characters');
  }
  const databaseSnapshotSha256 = value.databaseSnapshotSha256;
  if (typeof databaseSnapshotSha256 !== 'string' || !HEX_64.test(databaseSnapshotSha256)) {
    invalidIndex('database snapshot sha256 must be lowercase sha256 hex');
  }
  const blobIndexSha256 = value.blobIndexSha256;
  if (typeof blobIndexSha256 !== 'string' || !HEX_64.test(blobIndexSha256)) {
    invalidIndex('blob index sha256 must be lowercase sha256 hex');
  }
  const blobCount = nonNegativeSafeInteger(value.blobCount, 'artifact blob count');
  const totalBytes = nonNegativeSafeInteger(value.totalBytes, 'artifact total bytes');
  if (!Array.isArray(value.blobs)) invalidIndex('artifact blobs must be an array');
  const rawBlobs = value.blobs as unknown[];
  const blobs: AttachmentBackupBlobRef[] = [];
  for (let index = 0; index < rawBlobs.length; index += 1) {
    if (!(index in rawBlobs)) invalidIndex('artifact blobs must not contain sparse holes');
    blobs.push(validateBlobRef(rawBlobs[index]));
  }
  if (blobCount !== blobs.length) invalidIndex('artifact blob count does not match blob refs');

  let summedBytes = 0;
  for (const [index, blob] of blobs.entries()) {
    if (index > 0) {
      const previous = blobs[index - 1].sha256;
      if (previous === blob.sha256) {
        failArtifact('artifact_blob_duplicate', 'backup artifact blob index contains a duplicate sha256');
      }
      if (previous > blob.sha256) invalidIndex('artifact blobs must be sorted by sha256 in canonical order');
    }
    summedBytes += blob.byteSize;
    if (!Number.isSafeInteger(summedBytes)) invalidIndex('artifact total bytes overflow the safe integer range');
  }
  if (summedBytes !== totalBytes) invalidIndex('artifact total bytes do not match blob refs');
  if (attachmentBlobIndexSha256(blobs) !== blobIndexSha256) invalidIndex('artifact blob index hash does not match canonical blob refs');
  if (value.malwareScanPosture !== 'not_scanned_opaque_evidence_no_safety_claim') {
    invalidIndex('artifact malware scan posture must remain not_scanned_opaque_evidence_no_safety_claim');
  }

  return {
    artifactSetId: 'attachment-external-bytes',
    formatVersion: 1,
    installationId: installationId as string,
    databaseSnapshotSha256: databaseSnapshotSha256 as string,
    blobCount,
    totalBytes,
    blobIndexSha256: blobIndexSha256 as string,
    blobs,
    malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim',
  };
}

function validateCopyInput(value: unknown): { index: unknown; sourceRoot: unknown; artifactDirectory: unknown } {
  if (!isObject(value)) failArtifact('invalid_copy_input', 'copy input must be an object');
  exactKeys(value, INPUT_KEYS, 'copy input', 'invalid_copy_input');
  return {
    index: value.index,
    sourceRoot: value.sourceRoot,
    artifactDirectory: value.artifactDirectory,
  };
}

function canonicalExistingDirectory(
  input: unknown,
  invalidCode: string,
  unsafeCode: string,
  noun: string,
): string {
  if (typeof input !== 'string') failArtifact(invalidCode, `${noun} must be an absolute local path string`);
  const options = pathOptions(noun, invalidCode);
  const lexical = assertLocalWorkingPath(input, options);
  let canonical: string;
  try {
    canonical = realpathSync(lexical);
  } catch {
    failArtifact(invalidCode, `${noun} does not exist or cannot be canonicalized`);
  }
  assertCanonicalLocalPath(canonical, options);
  if (!samePath(lexical, canonical)) {
    failArtifact(unsafeCode, `${noun} must be canonical local storage; symlink, junction, or reparse indirection is refused`);
  }
  let stat: Stats;
  try {
    stat = lstatSync(canonical);
  } catch {
    failArtifact(invalidCode, `${noun} does not exist or cannot be inspected`);
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    failArtifact(invalidCode, `${noun} must be a real local directory`);
  }
  return canonical;
}

function childExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function validateSourceChildDirectory(storageRoot: string, childSegment: string): string {
  const candidate = join(storageRoot, childSegment);
  let stat: Stats;
  try {
    stat = lstatSync(candidate);
  } catch {
    failArtifact('invalid_artifact_source_root', `attachment source root is missing generated ${childSegment} storage`);
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    failArtifact('artifact_source_path_unsafe', `attachment source ${childSegment} must be a real generated directory`);
  }
  let canonical: string;
  try {
    canonical = realpathSync(candidate);
  } catch {
    failArtifact('invalid_artifact_source_root', `attachment source ${childSegment} cannot be canonicalized`);
  }
  if (!samePath(candidate, canonical) || !pathBelow(storageRoot, canonical)) {
    failArtifact('artifact_source_path_unsafe', `attachment source ${childSegment} escapes generated storage`);
  }
  return canonical;
}

interface SourceLayout {
  objectsPath: string;
  quarantinePath: string;
}

/**
 * Resolve the generated storage layout without creating or mutating anything.
 * Both the generated storage root (`<data>/attachments`) and the operator data
 * root (`<data>`) are accepted, but ambiguity between the two layouts fails
 * closed. Only the validated objects/quarantine branches are ever read.
 */
function resolveSourceLayout(input: unknown): SourceLayout {
  const root = canonicalExistingDirectory(input, 'invalid_artifact_source_root', 'artifact_source_path_unsafe', 'attachment source root');
  const nestedRoot = join(root, 'attachments');
  const directLayoutSignal = childExists(join(root, 'objects')) || childExists(join(root, 'quarantine'));
  const nestedLayoutSignal = childExists(nestedRoot) && (childExists(join(nestedRoot, 'objects')) || childExists(join(nestedRoot, 'quarantine')));
  if (directLayoutSignal && nestedLayoutSignal) {
    failArtifact('invalid_artifact_source_root', 'attachment source root is ambiguous between storage-root and data-root layouts');
  }
  let storageRoot = root;
  if (!directLayoutSignal) {
    if (!nestedLayoutSignal) {
      failArtifact('invalid_artifact_source_root', 'attachment source root does not contain generated objects/quarantine storage');
    }
    storageRoot = validateSourceChildDirectory(root, 'attachments');
  }
  return {
    objectsPath: validateSourceChildDirectory(storageRoot, 'objects'),
    quarantinePath: validateSourceChildDirectory(storageRoot, 'quarantine'),
  };
}

function lstatIfPresent(path: string, unavailableCode: string, noun: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (error) {
    if (isMissingFilesystemNode(error)) return null;
    failArtifact(unavailableCode, `${noun} cannot be inspected: ${errorMessage(error)}`);
  }
}

function assertGeneratedPathInside(root: string, candidate: string, unsafeCode: string, unavailableCode: string, noun: string): void {
  let canonical: string;
  try {
    canonical = realpathSync(candidate);
  } catch (error) {
    failArtifact(unavailableCode, `${noun} cannot be canonicalized: ${errorMessage(error)}`);
  }
  if (!samePath(candidate, canonical) || !pathBelow(root, canonical)) {
    failArtifact(unsafeCode, `${noun} escapes its generated containment root`);
  }
}

function objectPrefixDirectoryIfPresent(objectsPath: string, candidate: string): boolean {
  const stat = lstatIfPresent(candidate, 'artifact_source_unreadable', 'attachment object prefix directory');
  if (stat === null) return false;
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    failArtifact('artifact_source_path_unsafe', 'attachment object prefix must be a real generated directory');
  }
  assertGeneratedPathInside(objectsPath, candidate, 'artifact_source_path_unsafe', 'artifact_source_unreadable', 'attachment object prefix directory');
  return true;
}

/**
 * Read a canonical object candidate if it exists. An existing candidate is
 * authoritative: corruption, non-file shape, symlink/reparse indirection, or a
 * containment escape fails immediately rather than being masked by a fallback.
 * Corrupt prefix directories are authoritative too; they are generated storage
 * shape, not a missing object.
 */
function readCanonicalObjectIfPresent(objectsPath: string, blob: AttachmentBackupBlobRef): Buffer | null {
  const firstPrefix = join(objectsPath, blob.sha256.slice(0, 2));
  if (!objectPrefixDirectoryIfPresent(objectsPath, firstPrefix)) return null;
  const secondPrefix = join(firstPrefix, blob.sha256.slice(2, 4));
  if (!objectPrefixDirectoryIfPresent(objectsPath, secondPrefix)) return null;
  const candidate = join(secondPrefix, blob.sha256);
  if (!pathBelow(objectsPath, candidate)) {
    failArtifact('artifact_source_path_unsafe', 'attachment canonical object path escapes generated object storage');
  }
  const stat = lstatIfPresent(candidate, 'artifact_source_unreadable', 'attachment canonical object');
  if (stat === null) return null;
  if (stat.isSymbolicLink() || !stat.isFile()) {
    failArtifact('artifact_source_path_unsafe', 'attachment canonical object must be a regular file, not a symlink or non-file');
  }
  assertGeneratedPathInside(objectsPath, candidate, 'artifact_source_path_unsafe', 'artifact_source_unreadable', 'attachment canonical object');
  let bytes: Buffer;
  try {
    bytes = readFileSync(candidate);
  } catch (error) {
    failArtifact('artifact_source_unreadable', `attachment canonical object cannot be read: ${errorMessage(error)}`);
  }
  if (bytes.length !== blob.byteSize) {
    failArtifact('artifact_source_size_mismatch', 'attachment source byte size does not match the artifact index');
  }
  if (sha256Hex(bytes) !== blob.sha256) {
    failArtifact('artifact_source_hash_mismatch', 'attachment source SHA-256 does not match the artifact index');
  }
  return bytes;
}

function quarantineLookupKey(byteSize: number, sha256: string): string {
  return `${byteSize}:${sha256}`;
}

/**
 * Reread the single quarantine candidate selected by the scan index. The scan
 * proves what was present when the controlled walk ran; this second validation
 * closes the mutation window before bytes are copied. Any disappearance,
 * replacement, type change, size change, or hash change fails closed.
 */
function readVerifiedQuarantineCandidate(quarantinePath: string, candidate: string, blob: AttachmentBackupBlobRef): Buffer {
  const stat = lstatIfPresent(candidate, 'artifact_source_unreadable', 'quarantine content-hash candidate');
  if (stat === null) {
    failArtifact('artifact_source_missing', 'quarantine content-hash candidate disappeared before copy');
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    failArtifact('artifact_source_path_unsafe', 'quarantine content-hash candidate is not a regular contained file');
  }
  assertGeneratedPathInside(quarantinePath, candidate, 'artifact_source_path_unsafe', 'artifact_source_unreadable', 'quarantine content-hash candidate');
  let bytes: Buffer;
  try {
    bytes = readFileSync(candidate);
  } catch (error) {
    failArtifact('artifact_source_unreadable', `quarantine content-hash candidate cannot be read: ${errorMessage(error)}`);
  }
  if (bytes.length !== blob.byteSize) {
    failArtifact('artifact_source_size_mismatch', 'quarantine content-hash candidate byte size changed before copy');
  }
  if (sha256Hex(bytes) !== blob.sha256) {
    failArtifact('artifact_source_hash_mismatch', 'quarantine content-hash candidate SHA-256 changed before copy');
  }
  return bytes;
}

/**
 * Lazily build one controlled content-hash index of quarantine and reuse it for
 * every quarantined blob in this copy. Scanning once avoids quadratic rehashing
 * of a full store. The walk still inspects every entry for type and containment;
 * only regular files whose size is needed by a quarantined index row are hashed.
 * Paths stay internal to the copier and are never exposed in the result.
 */
function createQuarantineContentResolver(
  quarantinePath: string,
  neededByteSizes: ReadonlySet<number>,
): (blob: AttachmentBackupBlobRef) => Buffer {
  let scanIndex: Map<string, string[]> | null = null;
  const buildIndex = (): Map<string, string[]> => {
    const matches = new Map<string, string[]>();
    const scan = (directory: string): void => {
      let names: string[];
      try {
        names = readdirSync(directory).sort((first, second) => (first < second ? -1 : first > second ? 1 : 0));
      } catch (error) {
        failArtifact('artifact_source_unreadable', `quarantine directory cannot be scanned: ${errorMessage(error)}`);
      }
      for (const name of names!) {
        const candidate = join(directory, name);
        let stat: Stats;
        try {
          stat = lstatSync(candidate);
        } catch (error) {
          failArtifact('artifact_source_unreadable', `quarantine entry cannot be inspected during controlled scan: ${errorMessage(error)}`);
        }
        if (stat.isSymbolicLink()) {
          failArtifact('artifact_source_path_unsafe', 'quarantine contains a symlink or reparse point; controlled scan refuses to follow it');
        }
        if (stat.isDirectory()) {
          assertGeneratedPathInside(quarantinePath, candidate, 'artifact_source_path_unsafe', 'artifact_source_unreadable', 'quarantine directory');
          scan(candidate);
          continue;
        }
        if (!stat.isFile()) {
          failArtifact('artifact_source_path_unsafe', 'quarantine contains a non-file entry; controlled scan fails closed');
        }
        assertGeneratedPathInside(quarantinePath, candidate, 'artifact_source_path_unsafe', 'artifact_source_unreadable', 'quarantine file');
        if (!neededByteSizes.has(stat.size)) continue;
        let bytes: Buffer;
        try {
          bytes = readFileSync(candidate);
        } catch (error) {
          failArtifact('artifact_source_unreadable', `quarantine file cannot be read during controlled scan: ${errorMessage(error)}`);
        }
        if (bytes.length !== stat.size) {
          failArtifact('artifact_source_size_mismatch', 'quarantine file changed size during controlled scan');
        }
        const key = quarantineLookupKey(stat.size, sha256Hex(bytes));
        const paths = matches.get(key) ?? [];
        paths.push(candidate);
        matches.set(key, paths);
      }
    };
    scan(quarantinePath);
    return matches;
  };

  return (blob: AttachmentBackupBlobRef): Buffer => {
    if (scanIndex === null) scanIndex = buildIndex();
    const candidates = scanIndex.get(quarantineLookupKey(blob.byteSize, blob.sha256)) ?? [];
    if (candidates.length > 1) {
      failArtifact('artifact_source_duplicate', 'multiple quarantine files match the same artifact content hash');
    }
    if (candidates.length === 0) {
      failArtifact('artifact_source_missing', 'attachment bytes are missing from canonical object storage and controlled quarantine scan');
    }
    return readVerifiedQuarantineCandidate(quarantinePath, candidates[0], blob);
  };
}

function resolveSourceBytes(
  layout: SourceLayout,
  blob: AttachmentBackupBlobRef,
  resolveQuarantinedBytes: (blob: AttachmentBackupBlobRef) => Buffer,
): Buffer {
  const canonicalBytes = readCanonicalObjectIfPresent(layout.objectsPath, blob);
  if (canonicalBytes !== null) return canonicalBytes;
  if (blob.state === 'active') {
    failArtifact('artifact_source_missing', 'active attachment bytes are missing from canonical object storage');
  }
  return resolveQuarantinedBytes(blob);
}

function prepareArtifactRoot(input: unknown): string {
  if (typeof input !== 'string') failArtifact('invalid_artifact_directory', 'artifact directory must be an absolute local path string');
  const options = pathOptions('artifact directory', 'invalid_artifact_directory');
  const lexical = assertLocalWorkingPath(input, options);
  const prospective = canonicalizePathLenient(lexical, options);
  assertCanonicalLocalPath(prospective, options);
  if (!samePath(lexical, prospective)) {
    failArtifact('artifact_destination_path_unsafe', 'artifact directory must be canonical local storage; symlink, junction, or reparse indirection is refused');
  }
  const stat = lstatIfPresent(lexical, 'invalid_artifact_directory', 'artifact directory');
  if (stat !== null) {
    if (stat.isSymbolicLink()) {
      failArtifact('artifact_destination_path_unsafe', 'artifact directory symlink or reparse indirection is refused');
    }
    if (!stat.isDirectory()) failArtifact('invalid_artifact_directory', 'artifact directory must be a directory');
  } else {
    try {
      mkdirSync(lexical, { recursive: true, mode: 0o700 });
    } catch (error) {
      failArtifact('invalid_artifact_directory', `artifact directory cannot be created: ${errorMessage(error)}`);
    }
  }
  let canonical: string;
  try {
    canonical = realpathSync(lexical);
  } catch (error) {
    failArtifact('invalid_artifact_directory', `artifact directory cannot be canonicalized: ${errorMessage(error)}`);
  }
  assertCanonicalLocalPath(canonical, options);
  if (!samePath(lexical, canonical)) {
    failArtifact('artifact_destination_path_unsafe', 'artifact directory changed through symlink, junction, or reparse indirection');
  }
  return canonical;
}

function prepareContainedChildDirectory(parent: string, childSegment: string): string {
  const candidate = join(parent, childSegment);
  let stat = lstatIfPresent(candidate, 'invalid_artifact_directory', 'artifact child directory');
  if (stat === null) {
    try {
      mkdirSync(candidate, { mode: 0o700 });
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') {
        failArtifact('invalid_artifact_directory', `artifact child directory cannot be created: ${errorMessage(error)}`);
      }
    }
    stat = lstatIfPresent(candidate, 'invalid_artifact_directory', 'artifact child directory');
  }
  if (stat === null || stat.isSymbolicLink() || !stat.isDirectory()) {
    failArtifact('artifact_destination_path_unsafe', 'artifact child directory must be a real contained directory');
  }
  let canonical: string;
  try {
    canonical = realpathSync(candidate);
  } catch (error) {
    failArtifact('invalid_artifact_directory', `artifact child directory cannot be canonicalized: ${errorMessage(error)}`);
  }
  if (!samePath(candidate, canonical) || !pathBelow(parent, canonical)) {
    failArtifact('artifact_destination_path_unsafe', 'artifact child directory escapes the artifact directory');
  }
  return canonical;
}

function writeTempExclusive(path: string, bytes: Uint8Array): void {
  let fd: number | null = null;
  let createdByThisWriter = false;
  try {
    fd = openSync(path, 'wx', 0o600);
    createdByThisWriter = true;
    try {
      writeFileSync(fd, bytes);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    // Once `wx` open succeeds this writer owns the temporary name, so a partial
    // write/fsync/close failure must not leave an unverified artifact-looking
    // file behind. If open itself failed, remove nothing: the conflicting name
    // belongs to someone else and no-overwrite posture applies there too.
    if (createdByThisWriter) {
      try { unlinkSync(path); } catch { }
    }
    failArtifact('artifact_copy_write_failed', `artifact temporary file cannot be written exclusively and fsynced: ${errorMessage(error)}`);
  }
}

function verifyCopiedArtifact(blobsPath: string, destination: string, blob: AttachmentBackupBlobRef): number {
  const stat = lstatIfPresent(destination, 'artifact_copy_verify_unreadable', 'copied artifact');
  if (stat === null || stat.isSymbolicLink() || !stat.isFile()) {
    failArtifact('artifact_copy_verify_unsafe', 'copied artifact is missing or is not a regular contained file');
  }
  assertGeneratedPathInside(blobsPath, destination, 'artifact_copy_verify_unsafe', 'artifact_copy_verify_unreadable', 'copied artifact');
  let bytes: Buffer;
  try {
    bytes = readFileSync(destination);
  } catch (error) {
    failArtifact('artifact_copy_verify_unreadable', `copied artifact cannot be reread: ${errorMessage(error)}`);
  }
  if (bytes.length !== blob.byteSize) {
    failArtifact('artifact_copy_verify_size_mismatch', 'copied artifact byte size does not match the artifact index after reread');
  }
  if (sha256Hex(bytes) !== blob.sha256) {
    failArtifact('artifact_copy_verify_hash_mismatch', 'copied artifact SHA-256 does not match the artifact index after reread');
  }
  return bytes.length;
}

/**
 * Write one artifact through a unique temporary file in the destination prefix,
 * fsync it, then hard-link it into place with no-overwrite semantics. The final
 * artifact bytes — not the source buffer — are reread and verified before this
 * blob contributes to copiedBytes.
 */
function copyOneVerifiedArtifact(blobsPath: string, blob: AttachmentBackupBlobRef, sourceBytes: Buffer): number {
  const prefixPath = prepareContainedChildDirectory(blobsPath, blob.sha256.slice(0, 2));
  const destination = join(prefixPath, blob.sha256);
  if (!pathBelow(blobsPath, destination)) {
    failArtifact('artifact_destination_path_unsafe', 'artifact blob destination escapes the artifact blobs directory');
  }
  const existing = lstatIfPresent(destination, 'artifact_copy_write_failed', 'artifact blob destination');
  if (existing !== null) {
    failArtifact('artifact_destination_conflict', 'artifact blob destination already exists; overwrite or reuse is refused');
  }

  const tempPath = join(prefixPath, `.${blob.sha256}.${randomUUID()}.tmp`);
  let tempExists = false;
  try {
    writeTempExclusive(tempPath, sourceBytes);
    tempExists = true;
    try {
      linkSync(tempPath, destination);
    } catch (error) {
      const conflict = lstatIfPresent(destination, 'artifact_copy_write_failed', 'artifact blob destination');
      if (conflict !== null) {
        failArtifact('artifact_destination_conflict', 'artifact blob destination appeared during no-overwrite copy');
      }
      failArtifact('artifact_copy_write_failed', `artifact blob cannot be linked into place without overwrite: ${errorMessage(error)}`);
    }
    try {
      unlinkSync(tempPath);
      tempExists = false;
    } catch (error) {
      failArtifact('artifact_copy_write_failed', `artifact temporary file cannot be removed after copy: ${errorMessage(error)}`);
    }
  } finally {
    if (tempExists) {
      try { unlinkSync(tempPath); } catch { }
    }
  }
  return verifyCopiedArtifact(blobsPath, destination, blob);
}

/** Contract-compatible verified copier for the attachment-external-bytes artifact set. */
export function copyVerifiedBytes(input: CopyVerifiedBytesInput): CopyVerifiedBytesResult {
  const copyInput = validateCopyInput(input);
  const index = validateIndex(copyInput.index);
  const sourceLayout = resolveSourceLayout(copyInput.sourceRoot);
  const artifactRoot = prepareArtifactRoot(copyInput.artifactDirectory);
  const blobsPath = prepareContainedChildDirectory(artifactRoot, 'blobs');
  const quarantinedByteSizes = new Set(
    index.blobs
      .filter((blob) => blob.state === 'quarantined')
      .map((blob) => blob.byteSize),
  );
  const resolveQuarantinedBytes = createQuarantineContentResolver(sourceLayout.quarantinePath, quarantinedByteSizes);

  let copiedBytes = 0;
  for (const blob of index.blobs) {
    const sourceBytes = resolveSourceBytes(sourceLayout, blob, resolveQuarantinedBytes);
    copiedBytes += copyOneVerifiedArtifact(blobsPath, blob, sourceBytes);
    if (!Number.isSafeInteger(copiedBytes)) {
      failArtifact('invalid_artifact_index', 'copied byte total overflowed the safe integer range');
    }
  }
  if (copiedBytes !== index.totalBytes) {
    failArtifact('invalid_artifact_index', 'copied byte total does not match the validated artifact index');
  }
  return { copyStatus: 'verified', copiedBytes };
}
