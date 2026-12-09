import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  linkSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  assertCanonicalLocalPath,
  assertLocalWorkingPath,
  pathBelow,
  samePath,
  type LocalPathOptions,
} from '../lib/local-paths.ts';
import {
  validateBackupArtifactSetManifest,
  type BackupArtifactProvider,
  type BackupArtifactProviderInput,
  type BackupArtifactSetManifest,
} from './manifest.ts';
import {
  assertArtifactStoreFingerprint,
  canonicalArtifactBlobIndexSha256,
  failArtifact,
  sortArtifactBlobRefs,
  sumArtifactTotalBytes,
  validateArtifactBlobRow,
} from './artifact-provider.ts';
import {
  canonicalAttachmentArtifactIndexJson,
  collectAttachmentArtifactIndexFromSnapshot,
  parseAttachmentArtifactIndex,
  type AttachmentArtifactIndex,
} from './attachment-artifact-index.ts';
import { copyVerifiedBytes as copyVerifiedArtifactBytes } from './attachment-artifact-copy.ts';

const HEX_64 = /^[0-9a-f]{64}$/;
const MALWARE_POSTURE = 'not_scanned_opaque_evidence_no_safety_claim' as const;

function errorCode(error: unknown): string | null {
  return typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Interface-only artifact manifest provider for the `attachment-external-bytes`
 * artifact set (backup substrate plan task 6). It commits the protected manifest to
 * the exact attachment blob index — every row of `attachment_blobs`, active and
 * quarantined — through the canonical hash-of-index. It never copies bytes and never
 * claims byte coverage: `copyStatus` is always `interface_only_not_copied` here.
 * Byte replication/verification belongs to the verified provider below.
 *
 * Fail-closed posture: a missing/unreadable `attachment_blobs` table is a substrate
 * failure, never silent empty coverage; malformed rows fail the whole backup rather
 * than being dropped, because dropping them would understate the committed index.
 */
export function createAttachmentArtifactManifestProvider(db: DatabaseSync, input: {
  storeFingerprint: string;
  includeBlobRefs?: boolean;
}): BackupArtifactProvider {
  if (!db || typeof db.prepare !== 'function') {
    failArtifact('artifact_store_unavailable', 'an open database is required to collect the attachment artifact index');
  }
  const storeFingerprint = assertArtifactStoreFingerprint(input?.storeFingerprint);
  const includeBlobRefs = input?.includeBlobRefs === true;
  return {
    artifactSetId: 'attachment-external-bytes',
    collectManifest({ installationId, createdAt }: BackupArtifactProviderInput): BackupArtifactSetManifest {
      let rows: unknown[];
      try {
        rows = db.prepare('SELECT sha256, byte_size, state FROM attachment_blobs').all() as unknown[];
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        failArtifact('artifact_index_unreadable', `attachment blob index cannot be read; this is a substrate failure, not empty coverage: ${reason}`);
      }
      const blobs = sortArtifactBlobRefs(rows!.map((row) => validateArtifactBlobRow(
        row !== null && typeof row === 'object'
          ? { sha256: (row as Record<string, unknown>).sha256, byteSize: (row as Record<string, unknown>).byte_size, state: (row as Record<string, unknown>).state }
          : row,
      )));
      const manifest: BackupArtifactSetManifest = {
        artifactSetId: 'attachment-external-bytes',
        formatVersion: 1,
        installationId,
        storeFormatVersion: 1,
        storeFingerprint,
        blobCount: blobs.length,
        totalBytes: sumArtifactTotalBytes(blobs),
        blobIndexSha256: canonicalArtifactBlobIndexSha256(blobs),
        ...(includeBlobRefs ? { blobs } : {}),
        createdAt,
        encryptionPosture: 'same_as_parent_backup_package',
        authenticityPosture: 'signed_by_parent_manifest',
        provenancePosture: 'anchored_with_parent_manifest',
        malwareScanPosture: MALWARE_POSTURE,
        copyCustody: { inheritsParentCustody: true, custodyEventsRequired: true },
        copyStatus: 'interface_only_not_copied',
      };
      return validateBackupArtifactSetManifest(manifest);
    },
  };
}

function writeTempTextExclusive(path: string, text: string): void {
  let fd: number | null = null;
  let createdByThisWriter = false;
  try {
    fd = openSync(path, 'wx', 0o600);
    createdByThisWriter = true;
    try {
      writeFileSync(fd, text, 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if (createdByThisWriter) {
      try { unlinkSync(path); } catch { }
    }
    failArtifact('artifact_index_write_failed', `artifact index temporary file cannot be written exclusively and fsynced: ${errorMessage(error)}`);
  }
}

/**
 * Install index.json through a unique temporary file plus no-overwrite hard link,
 * then reread the installed bytes. The index is metadata evidence and is never
 * rewritten in place. A crash leftover or conflicting pre-existing index makes the
 * package fail closed rather than being silently reused.
 */
function writeAttachmentArtifactIndexFile(artifactDirectory: string, index: AttachmentArtifactIndex): void {
  const text = canonicalAttachmentArtifactIndexJson(index);
  const indexPath = join(artifactDirectory, 'index.json');
  const tempPath = join(artifactDirectory, `.index.${randomUUID()}.tmp`);
  let tempExists = false;
  try {
    writeTempTextExclusive(tempPath, text);
    tempExists = true;
    try {
      linkSync(tempPath, indexPath);
    } catch (error) {
      if (errorCode(error) === 'EEXIST') {
        failArtifact('artifact_destination_conflict', 'artifact index destination already exists; overwrite or reuse is refused');
      }
      failArtifact('artifact_index_write_failed', `artifact index cannot be linked into place without overwrite: ${errorMessage(error)}`);
    }
    try {
      unlinkSync(tempPath);
      tempExists = false;
    } catch (error) {
      failArtifact('artifact_index_write_failed', `artifact index temporary file cannot be removed after install: ${errorMessage(error)}`);
    }
  } finally {
    if (tempExists) {
      try { unlinkSync(tempPath); } catch { }
    }
  }

  let reread: string;
  try {
    reread = readFileSync(indexPath, 'utf8');
  } catch (error) {
    failArtifact('artifact_index_write_failed', `installed artifact index cannot be reread: ${errorMessage(error)}`);
  }
  if (reread !== text) {
    failArtifact('artifact_index_write_failed', 'installed artifact index bytes differ from the verified snapshot index');
  }
  parseAttachmentArtifactIndex(reread);
}

/**
 * Verified attachment artifact provider for protected backups. It reads blob
 * metadata from the SQLite backup snapshot (never the live database), invokes the
 * task-2 verified copier for every byte, installs the canonical index beside those
 * bytes, and only then returns copyStatus `verified` metadata for the parent
 * manifest. Bytes remain opaque evidence; this is not malware scanning and makes
 * no safety claim.
 */
export function createAttachmentArtifactProvider(input: {
  sourceRoot: string;
  storeFingerprint: string;
}): BackupArtifactProvider {
  if (typeof input?.sourceRoot !== 'string' || input.sourceRoot.length === 0 || input.sourceRoot.includes('\0')) {
    failArtifact('invalid_artifact_source_root', 'attachment source root must be a non-empty local path string without NUL');
  }
  const sourceRoot = input.sourceRoot;
  const storeFingerprint = assertArtifactStoreFingerprint(input.storeFingerprint);
  return {
    artifactSetId: 'attachment-external-bytes',
    collectManifest(providerInput): BackupArtifactSetManifest {
      const index = collectAttachmentArtifactIndexFromSnapshot({
        snapshotPath: providerInput.snapshotPath,
        installationId: providerInput.installationId,
        databaseSnapshotSha256: providerInput.databaseSnapshotSha256,
      });
      const copied = copyVerifiedArtifactBytes({
        index,
        sourceRoot,
        artifactDirectory: providerInput.artifactDirectory,
      });
      if (copied.copyStatus !== 'verified' || copied.copiedBytes !== index.totalBytes) {
        failArtifact('artifact_coverage_not_verified', 'verified attachment byte coverage cannot be claimed before every indexed byte is copied and reread-verified');
      }
      writeAttachmentArtifactIndexFile(providerInput.artifactDirectory, index);
      return validateBackupArtifactSetManifest({
        artifactSetId: 'attachment-external-bytes',
        formatVersion: 1,
        installationId: providerInput.installationId,
        storeFormatVersion: 1,
        storeFingerprint,
        blobCount: index.blobCount,
        totalBytes: index.totalBytes,
        blobIndexSha256: index.blobIndexSha256,
        createdAt: providerInput.createdAt,
        encryptionPosture: 'same_as_parent_backup_package',
        authenticityPosture: 'signed_by_parent_manifest',
        provenancePosture: 'anchored_with_parent_manifest',
        malwareScanPosture: index.malwareScanPosture,
        copyCustody: { inheritsParentCustody: true, custodyEventsRequired: true },
        copyStatus: 'verified',
      });
    },
  };
}

export interface AttachmentArtifactPackageExpectations {
  artifactDirectory: string;
  installationId: string;
  databaseSnapshotSha256: string;
  blobCount: number;
  totalBytes: number;
  blobIndexSha256: string;
  malwareScanPosture: typeof MALWARE_POSTURE;
}

export interface AttachmentArtifactPackageVerification {
  result: 'pass' | 'fail';
  reason: string | null;
}

function verifierPathOptions(): LocalPathOptions {
  return {
    noun: 'attachment artifact package',
    invalidCode: 'invalid_artifact_directory',
    requireAbsoluteInput: true,
    rejectTraversal: true,
    fail: failArtifact,
  };
}

function verificationError(message: string): never {
  throw new Error(message);
}

function realpathOrVerificationError(path: string, message: string): string {
  try {
    return realpathSync(path);
  } catch {
    verificationError(message);
  }
}

function canonicalExistingPackageDirectory(input: unknown): string {
  if (typeof input !== 'string') verificationError('artifact package directory path is malformed');
  const options = verifierPathOptions();
  const lexical = assertLocalWorkingPath(input as string, options);
  const canonical = realpathOrVerificationError(lexical, 'artifact package directory is missing or cannot be canonicalized');
  assertCanonicalLocalPath(canonical, options);
  if (!samePath(lexical, canonical)) {
    verificationError('artifact package directory uses symlink, junction, or reparse indirection');
  }
  let stat: Stats;
  try {
    stat = lstatSync(canonical);
  } catch {
    verificationError('artifact package directory cannot be inspected');
  }
  if (stat!.isSymbolicLink() || !stat!.isDirectory()) {
    verificationError('artifact package path is not a real local directory');
  }
  return canonical;
}

function lstatRequired(path: string, noun: string): Stats {
  try {
    return lstatSync(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR') {
      verificationError(`${noun} is missing`);
    }
    verificationError(`${noun} cannot be inspected`);
  }
}

function assertCanonicalContained(root: string, candidate: string, noun: string): void {
  const canonical = realpathOrVerificationError(candidate, `${noun} cannot be canonicalized`);
  if (!samePath(candidate, canonical) || !pathBelow(root, canonical)) {
    verificationError(`${noun} escapes its artifact package containment root`);
  }
}

function regularFileInside(root: string, path: string, noun: string): void {
  const stat = lstatRequired(path, noun);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    verificationError(`${noun} is not a regular contained file`);
  }
  assertCanonicalContained(root, path, noun);
}

function directoryInside(root: string, path: string, noun: string): void {
  const stat = lstatRequired(path, noun);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    verificationError(`${noun} is not a real contained directory`);
  }
  assertCanonicalContained(root, path, noun);
}

function readUtf8OrVerificationError(path: string, noun: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    verificationError(`${noun} cannot be read`);
  }
}

function readBytesOrVerificationError(path: string, noun: string): Buffer {
  try {
    return readFileSync(path);
  } catch {
    verificationError(`${noun} cannot be read`);
  }
}

function parseIndexOrVerificationError(text: string): AttachmentArtifactIndex {
  try {
    return parseAttachmentArtifactIndex(text);
  } catch (error) {
    verificationError(`artifact index metadata is malformed or noncanonical: ${errorMessage(error)}`);
  }
}

function assertIndexMatchesManifest(index: AttachmentArtifactIndex, expected: AttachmentArtifactPackageExpectations): void {
  if (index.installationId !== expected.installationId) verificationError('artifact index installation id does not match protected manifest metadata');
  if (index.databaseSnapshotSha256 !== expected.databaseSnapshotSha256) verificationError('artifact index database snapshot hash does not match protected manifest metadata');
  if (index.blobCount !== expected.blobCount) verificationError('artifact index blob count does not match protected manifest metadata');
  if (index.totalBytes !== expected.totalBytes) verificationError('artifact index total bytes do not match protected manifest metadata');
  if (index.blobIndexSha256 !== expected.blobIndexSha256) verificationError('artifact index hash does not match protected manifest metadata');
  if (index.malwareScanPosture !== expected.malwareScanPosture) verificationError('artifact malware scan posture does not match protected manifest metadata');
}

function deterministicSort(names: readonly string[]): string[] {
  return [...names].sort((first, second) => (first < second ? -1 : first > second ? 1 : 0));
}

function directoryEntryNames(path: string, noun: string): string[] {
  try {
    return deterministicSort(readdirSync(path));
  } catch {
    verificationError(`${noun} cannot be scanned for package reconciliation`);
  }
}

function assertExactEntryNames(actualInput: readonly string[], expectedInput: readonly string[], noun: string): void {
  const actual = deterministicSort(actualInput);
  const expected = deterministicSort(expectedInput);
  if (actual.length !== expected.length || actual.some((name, index) => name !== expected[index])) {
    verificationError(`${noun} contains unexpected or missing filesystem entries`);
  }
}

/**
 * The artifact set has a fixed two-level evidence layout:
 * `index.json` plus `blobs/<2hex>/<sha256>`. Verification therefore reconciles
 * directory entries exactly instead of merely proving that every indexed file is
 * present. A leftover temporary file, attacker-added byte, empty extra prefix,
 * missing prefix, or renamed entry all make the package fail closed.
 */
function assertExactArtifactLayout(artifactRoot: string, blobsPath: string, index: AttachmentArtifactIndex): void {
  assertExactEntryNames(directoryEntryNames(artifactRoot, 'artifact package root'), ['blobs', 'index.json'], 'artifact package root');

  const expectedFilesByPrefix = new Map<string, string[]>();
  for (const blob of index.blobs) {
    const prefix = blob.sha256.slice(0, 2);
    const files = expectedFilesByPrefix.get(prefix) ?? [];
    files.push(blob.sha256);
    expectedFilesByPrefix.set(prefix, files);
  }
  const expectedPrefixes = deterministicSort([...expectedFilesByPrefix.keys()]);
  assertExactEntryNames(directoryEntryNames(blobsPath, 'artifact blobs directory'), expectedPrefixes, 'artifact blobs directory');
  for (const prefix of expectedPrefixes) {
    const prefixPath = join(blobsPath, prefix);
    directoryInside(blobsPath, prefixPath, 'artifact blob prefix directory');
    assertExactEntryNames(directoryEntryNames(prefixPath, 'artifact blob prefix directory'), expectedFilesByPrefix.get(prefix) ?? [], 'artifact blob prefix directory');
  }
}

function scanAttachmentArtifactPackage(expected: AttachmentArtifactPackageExpectations): void {
  if (!HEX_64.test(expected.databaseSnapshotSha256) || !HEX_64.test(expected.blobIndexSha256)) {
    verificationError('protected manifest artifact metadata contains malformed hashes');
  }
  if (!Number.isSafeInteger(expected.blobCount) || expected.blobCount < 0
    || !Number.isSafeInteger(expected.totalBytes) || expected.totalBytes < 0) {
    verificationError('protected manifest artifact metadata contains malformed count or byte total');
  }
  if (expected.malwareScanPosture !== MALWARE_POSTURE) {
    verificationError('protected manifest artifact malware scan posture is unsupported');
  }

  const artifactRoot = canonicalExistingPackageDirectory(expected.artifactDirectory);
  const indexPath = join(artifactRoot, 'index.json');
  regularFileInside(artifactRoot, indexPath, 'artifact index');
  const indexText = readUtf8OrVerificationError(indexPath, 'artifact index');
  const index = parseIndexOrVerificationError(indexText);
  assertIndexMatchesManifest(index, expected);

  const blobsPath = join(artifactRoot, 'blobs');
  directoryInside(artifactRoot, blobsPath, 'artifact blobs directory');
  assertExactArtifactLayout(artifactRoot, blobsPath, index);
  let scannedCount = 0;
  let scannedBytes = 0;
  for (const blob of index.blobs) {
    const prefixPath = join(blobsPath, blob.sha256.slice(0, 2));
    directoryInside(blobsPath, prefixPath, 'artifact blob prefix directory');
    const blobPath = join(prefixPath, blob.sha256);
    regularFileInside(blobsPath, blobPath, 'artifact blob bytes');
    const bytes = readBytesOrVerificationError(blobPath, 'artifact blob bytes');
    if (bytes.length !== blob.byteSize) {
      verificationError('artifact blob byte size does not match the canonical artifact index');
    }
    if (sha256Hex(bytes) !== blob.sha256) {
      verificationError('artifact blob SHA-256 does not match the canonical artifact index');
    }
    scannedCount += 1;
    scannedBytes += bytes.length;
    if (!Number.isSafeInteger(scannedBytes)) verificationError('artifact byte total overflowed the safe integer range');
  }
  if (scannedCount !== index.blobCount || scannedBytes !== index.totalBytes) {
    verificationError('artifact byte count or total does not reconcile with the canonical artifact index');
  }
}

/**
 * Verify the local protected-backup attachment artifact set against metadata
 * committed by the signed parent manifest. Missing or malformed index metadata,
 * installation/snapshot/hash/count mismatches, missing files, unexpected or
 * leftover files/directories, non-file/symlink shapes, containment escapes,
 * wrong sizes, wrong hashes, or byte-count/total mismatches all fail closed.
 * This verifies opaque byte integrity only; it is not a malware scan.
 */
export function verifyAttachmentArtifactPackage(expected: AttachmentArtifactPackageExpectations): AttachmentArtifactPackageVerification {
  try {
    scanAttachmentArtifactPackage(expected);
    return { result: 'pass', reason: null };
  } catch (error) {
    return { result: 'fail', reason: `attachment artifact verification failed: ${errorMessage(error)}` };
  }
}
