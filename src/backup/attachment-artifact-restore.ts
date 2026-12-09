import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  assertCanonicalLocalPath,
  assertLocalWorkingPath,
  canonicalizePathLenient,
  pathBelow,
  samePath,
  type LocalPathOptions,
} from '../lib/local-paths.ts';
import { failArtifact } from './artifact-provider.ts';
import {
  canonicalAttachmentArtifactIndexJson,
  collectAttachmentArtifactIndexFromSnapshot,
  parseAttachmentArtifactIndex,
  validateAttachmentArtifactIndex,
  type AttachmentArtifactIndex,
  type AttachmentBackupBlobRef,
} from './attachment-artifact-index.ts';
import {
  verifyAttachmentArtifactPackage,
  type AttachmentArtifactPackageExpectations,
} from './attachment-artifact-provider.ts';

/**
 * Scratch-only restore validator/copier for `attachment-external-bytes`.
 *
 * The bytes remain opaque evidence throughout: they are not parsed, rendered,
 * executed, sanitized, or claimed to be malware-safe. Before any scratch byte is
 * written this module verifies the packaged index and every packaged byte, then
 * optionally proves that the exact same canonical index is reproduced from the
 * scratch-restored SQLite snapshot. Active bytes are installed at the canonical
 * content-addressed object path beneath the caller-supplied scratch attachment
 * root. Quarantined bytes are installed beneath the scratch quarantine area with
 * a fresh opaque quarantine name, mirroring quarantine's non-canonical posture.
 *
 * This module has no production activation behavior. The protected restore drill
 * supplies a fresh scratch attachment root and deletes that scratch tree using the
 * same cleanup pattern as the rest of the drill.
 */
export type AttachmentArtifactRestoreExpectations = Omit<AttachmentArtifactPackageExpectations, 'artifactDirectory'>;

export interface RestoreAttachmentArtifactsToScratchInput {
  index: AttachmentArtifactIndex;
  artifactDirectory: string;
  scratchAttachmentRoot: string;
  /** When supplied, the canonical index must exactly match rows in this scratch SQLite snapshot. */
  scratchSnapshotPath?: string;
  /** Parent-manifest-bound expectations. Restore drills must supply these; byte-only contract callers may omit them. */
  expected?: AttachmentArtifactRestoreExpectations;
}

export interface RestoreAttachmentArtifactsToScratchResult {
  restoredActive: number;
  restoredQuarantined: number;
}

const HEX_64 = /^[0-9a-f]{64}$/;
const INPUT_KEYS = new Set(['index', 'artifactDirectory', 'scratchAttachmentRoot', 'scratchSnapshotPath', 'expected']);
const EXPECTED_KEYS = ['blobCount', 'blobIndexSha256', 'databaseSnapshotSha256', 'installationId', 'malwareScanPosture', 'totalBytes'] as const;

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function restorePathOptions(noun: string): LocalPathOptions {
  return {
    noun,
    invalidCode: 'invalid_restore_path',
    requireAbsoluteInput: true,
    rejectTraversal: true,
    fail: failArtifact,
  };
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[], noun: string): void {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    failArtifact('invalid_restore_input', `${noun} has unknown or missing fields`);
  }
}

function validateExpectations(input: unknown): AttachmentArtifactRestoreExpectations {
  if (!isObject(input)) failArtifact('invalid_restore_input', 'artifact restore expectations must be an object');
  exactKeys(input, EXPECTED_KEYS, 'artifact restore expectations');
  if (typeof input.installationId !== 'string' || input.installationId.trim().length === 0 || input.installationId.length > 512 || /[\u0000-\u001f\u007f]/.test(input.installationId)) {
    failArtifact('invalid_restore_input', 'artifact restore installation id is malformed');
  }
  if (typeof input.databaseSnapshotSha256 !== 'string' || !HEX_64.test(input.databaseSnapshotSha256)
    || typeof input.blobIndexSha256 !== 'string' || !HEX_64.test(input.blobIndexSha256)) {
    failArtifact('invalid_restore_input', 'artifact restore expectation hashes must be lowercase sha256 hex');
  }
  if (!Number.isSafeInteger(input.blobCount) || (input.blobCount as number) < 0
    || !Number.isSafeInteger(input.totalBytes) || (input.totalBytes as number) < 0) {
    failArtifact('invalid_restore_input', 'artifact restore expectation count or byte total is malformed');
  }
  if (input.malwareScanPosture !== 'not_scanned_opaque_evidence_no_safety_claim') {
    failArtifact('invalid_restore_input', 'artifact restore malware posture is unsupported');
  }
  return {
    installationId: input.installationId,
    databaseSnapshotSha256: input.databaseSnapshotSha256,
    blobCount: input.blobCount as number,
    totalBytes: input.totalBytes as number,
    blobIndexSha256: input.blobIndexSha256,
    malwareScanPosture: 'not_scanned_opaque_evidence_no_safety_claim',
  };
}

function expectationsFromIndex(index: AttachmentArtifactIndex): AttachmentArtifactRestoreExpectations {
  return {
    installationId: index.installationId,
    databaseSnapshotSha256: index.databaseSnapshotSha256,
    blobCount: index.blobCount,
    totalBytes: index.totalBytes,
    blobIndexSha256: index.blobIndexSha256,
    malwareScanPosture: index.malwareScanPosture,
  };
}

function validateInput(input: RestoreAttachmentArtifactsToScratchInput): RestoreAttachmentArtifactsToScratchInput {
  if (!isObject(input)) failArtifact('invalid_restore_input', 'artifact restore input must be an object');
  for (const key of Object.keys(input)) {
    if (!INPUT_KEYS.has(key)) failArtifact('invalid_restore_input', `artifact restore input has unknown field: ${key}`);
  }
  for (const key of ['index', 'artifactDirectory', 'scratchAttachmentRoot'] as const) {
    if (input[key] === undefined) failArtifact('invalid_restore_input', `artifact restore input is missing required field: ${key}`);
  }
  if (typeof input.artifactDirectory !== 'string' || typeof input.scratchAttachmentRoot !== 'string') {
    failArtifact('invalid_restore_input', 'artifact restore paths must be absolute local path strings');
  }
  if (input.scratchSnapshotPath !== undefined && typeof input.scratchSnapshotPath !== 'string') {
    failArtifact('invalid_restore_input', 'scratch snapshot path must be an absolute local path string');
  }
  return input;
}

function lstatIfPresent(path: string, noun: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (error) {
    if (isMissingFilesystemNode(error)) return null;
    failArtifact('artifact_restore_path_unreadable', `${noun} cannot be inspected: ${errorMessage(error)}`);
  }
}

function assertContainedCanonicalPath(root: string, candidate: string, noun: string): void {
  let canonical: string;
  try {
    canonical = realpathSync(candidate);
  } catch (error) {
    failArtifact('artifact_restore_path_unreadable', `${noun} cannot be canonicalized: ${errorMessage(error)}`);
  }
  if (!samePath(candidate, canonical) || !pathBelow(root, canonical)) {
    failArtifact('artifact_restore_path_escape', `${noun} escapes its approved scratch containment root`);
  }
}

function canonicalExistingDirectory(input: unknown, noun: string): string {
  if (typeof input !== 'string') failArtifact('invalid_restore_path', `${noun} must be an absolute local path string`);
  const options = restorePathOptions(noun);
  const lexical = assertLocalWorkingPath(input, options);
  let canonical: string;
  try {
    canonical = realpathSync(lexical);
  } catch {
    failArtifact('invalid_restore_path', `${noun} does not exist or cannot be canonicalized`);
  }
  assertCanonicalLocalPath(canonical, options);
  if (!samePath(lexical, canonical)) {
    failArtifact('artifact_restore_path_escape', `${noun} uses symlink, junction, or reparse indirection`);
  }
  let stat: Stats;
  try {
    stat = lstatSync(canonical);
  } catch {
    failArtifact('invalid_restore_path', `${noun} does not exist or cannot be inspected`);
  }
  if (stat!.isSymbolicLink() || !stat!.isDirectory()) {
    failArtifact('artifact_restore_path_escape', `${noun} is not a real contained directory`);
  }
  return canonical!;
}

function canonicalExistingRegularFile(input: unknown, noun: string): string {
  if (typeof input !== 'string') failArtifact('invalid_restore_path', `${noun} must be an absolute local path string`);
  const options = restorePathOptions(noun);
  const lexical = assertLocalWorkingPath(input, options);
  let canonical: string;
  try {
    canonical = realpathSync(lexical);
  } catch {
    failArtifact('invalid_restore_path', `${noun} does not exist or cannot be canonicalized`);
  }
  assertCanonicalLocalPath(canonical, options);
  if (!samePath(lexical, canonical)) {
    failArtifact('artifact_restore_path_escape', `${noun} uses symlink, junction, or reparse indirection`);
  }
  let stat: Stats;
  try {
    stat = lstatSync(canonical);
  } catch {
    failArtifact('invalid_restore_path', `${noun} does not exist or cannot be inspected`);
  }
  if (stat!.isSymbolicLink() || !stat!.isFile()) {
    failArtifact('artifact_restore_path_escape', `${noun} is not a regular local file`);
  }
  return canonical!;
}

function prepareScratchAttachmentRoot(input: unknown): string {
  if (typeof input !== 'string') failArtifact('invalid_restore_path', 'scratch attachment root must be an absolute local path string');
  const options = restorePathOptions('scratch attachment root');
  const lexical = assertLocalWorkingPath(input, options);
  const prospective = canonicalizePathLenient(lexical, options);
  assertCanonicalLocalPath(prospective, options);
  if (!samePath(lexical, prospective)) {
    failArtifact('artifact_restore_path_escape', 'scratch attachment root uses symlink, junction, or reparse indirection');
  }
  const stat = lstatIfPresent(lexical, 'scratch attachment root');
  if (stat !== null) {
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      failArtifact('artifact_restore_path_escape', 'scratch attachment root must be a real local directory');
    }
  } else {
    try {
      mkdirSync(lexical, { recursive: true, mode: 0o700 });
    } catch (error) {
      failArtifact('invalid_restore_path', `scratch attachment root cannot be created: ${errorMessage(error)}`);
    }
  }
  let canonical: string;
  try {
    canonical = realpathSync(lexical);
  } catch (error) {
    failArtifact('invalid_restore_path', `scratch attachment root cannot be canonicalized: ${errorMessage(error)}`);
  }
  assertCanonicalLocalPath(canonical, options);
  if (!samePath(lexical, canonical)) {
    failArtifact('artifact_restore_path_escape', 'scratch attachment root changed through symlink, junction, or reparse indirection');
  }
  return canonical;
}

function prepareContainedChildDirectory(parent: string, childSegment: string, noun: string): string {
  const candidate = join(parent, childSegment);
  let stat = lstatIfPresent(candidate, noun);
  if (stat === null) {
    try {
      mkdirSync(candidate, { mode: 0o700 });
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') {
        failArtifact('artifact_restore_write_failed', `${noun} cannot be created: ${errorMessage(error)}`);
      }
    }
    stat = lstatIfPresent(candidate, noun);
  }
  if (stat === null || stat.isSymbolicLink() || !stat.isDirectory()) {
    failArtifact('artifact_restore_path_escape', `${noun} must be a real contained directory; symlink, junction, reparse, escape, or non-directory shape is refused`);
  }
  let canonical: string;
  try {
    canonical = realpathSync(candidate);
  } catch (error) {
    failArtifact('artifact_restore_path_unreadable', `${noun} cannot be canonicalized: ${errorMessage(error)}`);
  }
  if (!samePath(candidate, canonical) || !pathBelow(parent, canonical)) {
    failArtifact('artifact_restore_path_escape', `${noun} escapes the scratch attachment root`);
  }
  return canonical;
}

function existingContainedChildDirectory(parent: string, childSegment: string, noun: string): string {
  const candidate = join(parent, childSegment);
  const stat = lstatIfPresent(candidate, noun);
  if (stat === null) failArtifact('artifact_restore_source_missing', `${noun} is missing`);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    failArtifact('artifact_restore_path_escape', `${noun} is not a real contained directory`);
  }
  assertContainedCanonicalPath(parent, candidate, noun);
  return candidate;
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
    if (createdByThisWriter) {
      try { unlinkSync(path); } catch { }
    }
    failArtifact('artifact_restore_write_failed', `scratch restore temporary file cannot be written exclusively and fsynced: ${errorMessage(error)}`);
  }
}

function verifyRestoredFile(areaRoot: string, destination: string, blob: AttachmentBackupBlobRef, noun: string): void {
  const stat = lstatIfPresent(destination, noun);
  if (stat === null || stat.isSymbolicLink() || !stat.isFile()) {
    failArtifact('artifact_restore_verify_failed', `${noun} is missing or is not a regular contained file after restore`);
  }
  assertContainedCanonicalPath(areaRoot, destination, noun);
  let bytes: Buffer;
  try {
    bytes = readFileSync(destination);
  } catch (error) {
    failArtifact('artifact_restore_verify_failed', `${noun} cannot be reread after restore: ${errorMessage(error)}`);
  }
  if (bytes!.length !== blob.byteSize) {
    failArtifact('artifact_restore_verify_failed', `${noun} byte size does not match the artifact index after restore`);
  }
  if (sha256Hex(bytes!) !== blob.sha256) {
    failArtifact('artifact_restore_verify_failed', `${noun} SHA-256 does not match the artifact index after restore`);
  }
}

function installRestoredFileNoOverwrite(areaRoot: string, destination: string, bytes: Buffer, blob: AttachmentBackupBlobRef, noun: string): void {
  if (!pathBelow(areaRoot, destination)) {
    failArtifact('artifact_restore_path_escape', `${noun} destination escapes its scratch containment area`);
  }
  const existing = lstatIfPresent(destination, noun);
  if (existing !== null) {
    failArtifact('artifact_restore_conflict', `${noun} destination already exists; scratch restore overwrite or reuse is refused`);
  }
  const tempPath = join(dirname(destination), `.restore-${randomUUID()}.tmp`);
  let tempExists = false;
  try {
    writeTempExclusive(tempPath, bytes);
    tempExists = true;
    try {
      linkSync(tempPath, destination);
    } catch (error) {
      const conflict = lstatIfPresent(destination, noun);
      if (conflict !== null) {
        failArtifact('artifact_restore_conflict', `${noun} destination appeared during no-overwrite scratch restore`);
      }
      failArtifact('artifact_restore_write_failed', `${noun} cannot be linked into scratch storage without overwrite: ${errorMessage(error)}`);
    }
    try {
      unlinkSync(tempPath);
      tempExists = false;
    } catch (error) {
      failArtifact('artifact_restore_write_failed', `${noun} temporary file cannot be removed after restore: ${errorMessage(error)}`);
    }
  } finally {
    if (tempExists) {
      try { unlinkSync(tempPath); } catch { }
    }
  }
  verifyRestoredFile(areaRoot, destination, blob, noun);
}

function readVerifiedArtifactBlob(blobsRoot: string, blob: AttachmentBackupBlobRef): Buffer {
  const prefixPath = existingContainedChildDirectory(blobsRoot, blob.sha256.slice(0, 2), 'artifact blob prefix directory');
  const candidate = join(prefixPath, blob.sha256);
  if (!pathBelow(blobsRoot, candidate)) {
    failArtifact('artifact_restore_path_escape', 'artifact blob source escapes the verified artifact blobs directory');
  }
  const stat = lstatIfPresent(candidate, 'artifact blob source');
  if (stat === null) failArtifact('artifact_restore_source_missing', 'artifact blob bytes are missing before scratch restore');
  if (stat.isSymbolicLink() || !stat.isFile()) {
    failArtifact('artifact_restore_path_escape', 'artifact blob source is not a regular contained file');
  }
  assertContainedCanonicalPath(blobsRoot, candidate, 'artifact blob source');
  let bytes: Buffer;
  try {
    bytes = readFileSync(candidate);
  } catch (error) {
    failArtifact('artifact_restore_source_unreadable', `artifact blob bytes cannot be read before scratch restore: ${errorMessage(error)}`);
  }
  if (bytes!.length !== blob.byteSize) {
    failArtifact('artifact_restore_source_size_mismatch', 'artifact blob byte size changed after package verification');
  }
  if (sha256Hex(bytes!) !== blob.sha256) {
    failArtifact('artifact_restore_source_hash_mismatch', 'artifact blob SHA-256 changed after package verification');
  }
  return bytes!;
}

function restoreVerifiedBytes(artifactRoot: string, index: AttachmentArtifactIndex, scratchAttachmentRoot: string): RestoreAttachmentArtifactsToScratchResult {
  const blobsRoot = existingContainedChildDirectory(artifactRoot, 'blobs', 'artifact blobs directory');
  const scratchRoot = prepareScratchAttachmentRoot(scratchAttachmentRoot);
  const objectsRoot = prepareContainedChildDirectory(scratchRoot, 'objects', 'scratch objects directory');
  const quarantineRoot = prepareContainedChildDirectory(scratchRoot, 'quarantine', 'scratch quarantine directory');

  let restoredActive = 0;
  let restoredQuarantined = 0;
  for (const blob of index.blobs) {
    const bytes = readVerifiedArtifactBlob(blobsRoot, blob);
    if (blob.state === 'active') {
      const firstPrefix = prepareContainedChildDirectory(objectsRoot, blob.sha256.slice(0, 2), 'scratch object prefix directory');
      const secondPrefix = prepareContainedChildDirectory(firstPrefix, blob.sha256.slice(2, 4), 'scratch object prefix directory');
      const destination = join(secondPrefix, blob.sha256);
      installRestoredFileNoOverwrite(objectsRoot, destination, bytes, blob, 'restored active attachment object');
      restoredActive += 1;
    } else {
      const now = new Date();
      const year = String(now.getUTCFullYear());
      const month = String(now.getUTCMonth() + 1).padStart(2, '0');
      const yearDirectory = prepareContainedChildDirectory(quarantineRoot, year, 'scratch quarantine year directory');
      const monthDirectory = prepareContainedChildDirectory(yearDirectory, month, 'scratch quarantine month directory');
      const destination = join(monthDirectory, randomUUID());
      installRestoredFileNoOverwrite(quarantineRoot, destination, bytes, blob, 'restored quarantined attachment evidence');
      restoredQuarantined += 1;
    }
  }
  return { restoredActive, restoredQuarantined };
}

function assertScratchSnapshotIndex(scratchSnapshotPath: string, expected: AttachmentArtifactRestoreExpectations, packagedIndexText: string): void {
  const canonicalSnapshotPath = canonicalExistingRegularFile(scratchSnapshotPath, 'scratch SQLite snapshot');
  const scratchIndex = collectAttachmentArtifactIndexFromSnapshot({
    snapshotPath: canonicalSnapshotPath,
    installationId: expected.installationId,
    databaseSnapshotSha256: expected.databaseSnapshotSha256,
  });
  if (canonicalAttachmentArtifactIndexJson(scratchIndex) !== packagedIndexText) {
    failArtifact('artifact_snapshot_index_mismatch', 'attachment artifact index does not match rows in the scratch-restored SQLite snapshot');
  }
}

/**
 * Contract-compatible scratch restore entry point. The function verifies the
 * artifact package before writing, validates the caller-supplied index against
 * the packaged canonical index, validates scratch SQLite rows whenever
 * `scratchSnapshotPath` is supplied, and only then installs bytes beneath the
 * scratch attachment root with no-overwrite semantics.
 */
export function restoreToScratch(input: RestoreAttachmentArtifactsToScratchInput): RestoreAttachmentArtifactsToScratchResult {
  const restoreInput = validateInput(input);
  const index = validateAttachmentArtifactIndex(restoreInput.index);
  const expected = restoreInput.expected === undefined
    ? expectationsFromIndex(index)
    : validateExpectations(restoreInput.expected);
  const scan = verifyAttachmentArtifactPackage({
    artifactDirectory: restoreInput.artifactDirectory,
    ...expected,
  });
  if (scan.result !== 'pass') {
    failArtifact('artifact_restore_verification_failed', scan.reason ?? 'attachment artifact package verification failed');
  }

  const artifactRoot = canonicalExistingDirectory(restoreInput.artifactDirectory, 'attachment artifact package directory');
  const indexPath = join(artifactRoot, 'index.json');
  let packagedIndexText: string;
  try {
    packagedIndexText = readFileSync(indexPath, 'utf8');
  } catch (error) {
    failArtifact('artifact_restore_source_unreadable', `artifact index cannot be reread before scratch restore: ${errorMessage(error)}`);
  }
  parseAttachmentArtifactIndex(packagedIndexText!);
  if (canonicalAttachmentArtifactIndexJson(index) !== packagedIndexText) {
    failArtifact('artifact_restore_index_mismatch', 'caller-supplied artifact index does not match the verified packaged canonical index');
  }
  if (restoreInput.scratchSnapshotPath !== undefined) {
    assertScratchSnapshotIndex(restoreInput.scratchSnapshotPath, expected, packagedIndexText!);
  }
  return restoreVerifiedBytes(artifactRoot, index, restoreInput.scratchAttachmentRoot);
}
