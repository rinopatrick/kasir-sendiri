import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseBackupManifestV2, type BackupManifestV2 } from '../../../src/backup/manifest.ts';
import { canonicalExistingLocalPath, pathWithin, samePath } from '../../../src/lib/local-paths.ts';

const BACKUP_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface ProtectedBackupPackageOnDisk {
  readonly backupId: string;
  readonly installationId: string;
  readonly backupSequence: number;
  readonly createdAt: string;
  readonly sourceDirectory: string;
  readonly manifestPath: string;
  readonly payloadPath: string;
  readonly signaturePath: string;
  readonly manifest: BackupManifestV2;
  readonly manifestSha256: string;
  readonly payloadSha256: string;
  readonly signatureSha256: string;
}

export interface CopyFileReceipt {
  readonly fileName: string;
  readonly bytes: number;
  readonly sha256: string;
}

export interface BackupCopyResult {
  readonly status: 'pass';
  readonly backupId: string;
  readonly copyPackageDirectory: string;
  readonly receiptPath: string;
  readonly copiedFiles: readonly CopyFileReceipt[];
}

export type CopiedBackupVerificationStatus = 'pass' | 'fail';

export interface CopiedBackupVerification {
  readonly status: CopiedBackupVerificationStatus;
  readonly backupId: string | null;
  readonly manifestHashMatch: boolean;
  readonly payloadHashMatch: boolean;
  readonly signatureBytesMatch: boolean;
  readonly unexpectedEntries: readonly string[];
  readonly reasons: readonly string[];
  readonly fileResults: readonly (CopyFileReceipt & { readonly actualSha256: string | null; readonly match: boolean })[];
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function fail(message: string): never {
  throw new Error(`USB backup rotation failed: ${message}`);
}

function localDirectory(path: string, noun: string): string {
  try {
    return canonicalExistingLocalPath(path, { noun, requireAbsoluteInput: true, rejectTraversal: true });
  } catch (error) {
    fail(`${noun} harus berupa direktori lokal absolute yang sudah ada: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function assertBackupId(backupId: string): void {
  if (!BACKUP_ID_PATTERN.test(backupId)) fail(`backup id tidak aman untuk nama file: ${backupId}`);
}

function hashFile(path: string): { bytes: number; sha256: string } {
  const bytes = readFileSync(path);
  return { bytes: bytes.byteLength, sha256: sha256(bytes) };
}

function fsyncFile(path: string): void {
  const handle = openSync(path, 'r+');
  try {
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
}

function assertRegularFile(path: string, noun: string): void {
  if (!existsSync(path) || !statSync(path).isFile()) fail(`${noun} tidak ditemukan sebagai file biasa: ${path}`);
}

function readPackage(packageDirectory: string, manifestPath: string): ProtectedBackupPackageOnDisk {
  const manifestText = readFileSync(manifestPath, 'utf8');
  let manifest: BackupManifestV2;
  try {
    manifest = parseBackupManifestV2(manifestText);
  } catch (error) {
    fail(`manifest backup tidak valid: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertBackupId(manifest.backupId);
  const expectedManifestPath = join(packageDirectory, `${manifest.backupId}.manifest.v2.json`);
  const payloadPath = join(packageDirectory, `${manifest.backupId}.ksbrpkg`);
  const signaturePath = join(packageDirectory, `${manifest.backupId}.sig`);
  if (!samePath(manifestPath, expectedManifestPath)) fail(`nama file manifest tidak cocok dengan backup id: ${manifestPath}`);
  assertRegularFile(payloadPath, 'encrypted payload backup');
  assertRegularFile(signaturePath, 'signature backup');
  const manifestHash = hashFile(manifestPath);
  const payloadHash = hashFile(payloadPath);
  const signatureHash = hashFile(signaturePath);
  if (payloadHash.sha256 !== manifest.payloadSha256 || payloadHash.bytes !== manifest.payloadBytes) {
    fail(`checksum encrypted payload sumber tidak cocok dengan signed manifest untuk backup ${manifest.backupId}`);
  }
  return {
    backupId: manifest.backupId,
    installationId: manifest.installationId,
    backupSequence: manifest.backupSequence,
    createdAt: manifest.createdAt,
    sourceDirectory: packageDirectory,
    manifestPath,
    payloadPath,
    signaturePath,
    manifest,
    manifestSha256: manifestHash.sha256,
    payloadSha256: payloadHash.sha256,
    signatureSha256: signatureHash.sha256,
  };
}

export function listProtectedBackupPackages(backupRootInput: string): ProtectedBackupPackageOnDisk[] {
  const backupRoot = localDirectory(backupRootInput, 'backup root');
  const packages: ProtectedBackupPackageOnDisk[] = [];
  for (const installationEntry of readdirSync(backupRoot, { withFileTypes: true })) {
    if (!installationEntry.isDirectory()) continue;
    const directory = join(backupRoot, installationEntry.name);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.manifest.v2.json')) continue;
      packages.push(readPackage(directory, join(directory, entry.name)));
    }
  }
  return packages.sort((left, right) => left.backupSequence - right.backupSequence || left.createdAt.localeCompare(right.createdAt));
}

export function selectLatestProtectedBackupPackage(backupRootInput: string, backupId?: string): ProtectedBackupPackageOnDisk {
  const packages = listProtectedBackupPackages(backupRootInput);
  if (backupId !== undefined) {
    const found = packages.find((candidate) => candidate.backupId === backupId);
    if (!found) fail(`backup id tidak ditemukan di backup root: ${backupId}`);
    return found;
  }
  const latest = packages.at(-1);
  if (!latest) fail('tidak ada protected backup manifest v2 yang ditemukan; buat backup resmi dahulu');
  return latest;
}

function assertPortableCoverage(manifest: BackupManifestV2): void {
  if (manifest.artifactCoverage === 'database_plus_external_bytes') {
    fail('backup ini mengklaim external artifact bytes; byte attachment masih plaintext internal-protected-root dan belum boleh disalin ke USB sebagai paket portable. Gunakan lane activation/copy resmi setelah packaging terenkripsi aktif.');
  }
}

function assertSafeRoots(sourceDirectory: string, usbRoot: string): void {
  if (samePath(sourceDirectory, usbRoot) || pathWithin(sourceDirectory, usbRoot) || pathWithin(usbRoot, sourceDirectory)) {
    fail('USB root tidak boleh berada di dalam backup root atau sebaliknya');
  }
}

function copyFileFsync(source: string, target: string): CopyFileReceipt {
  copyFileSync(source, target);
  fsyncFile(target);
  const copied = hashFile(target);
  const sourceHash = hashFile(source);
  if (copied.sha256 !== sourceHash.sha256 || copied.bytes !== sourceHash.bytes) {
    fail(`checksum file hasil copy tidak sama dengan sumber: ${basename(source)}`);
  }
  return { fileName: basename(target), ...copied };
}

function receiptValue(input: {
  backup: ProtectedBackupPackageOnDisk;
  copyPackageDirectory: string;
  copiedFiles: readonly CopyFileReceipt[];
  operatorLabel?: string;
}): Record<string, unknown> {
  return {
    formatVersion: 1,
    receiptKind: 'protected-backup-usb-rotation',
    createdAt: new Date().toISOString(),
    backupId: input.backup.backupId,
    installationId: input.backup.installationId,
    backupSequence: input.backup.backupSequence,
    backupCreatedAt: input.backup.createdAt,
    artifactCoverage: input.backup.manifest.artifactCoverage,
    operatorLabel: input.operatorLabel ?? null,
    copyPackageDirectory: input.copyPackageDirectory,
    sourceManifestSha256: input.backup.manifestSha256,
    signedPayloadSha256: input.backup.manifest.payloadSha256,
    signedPayloadBytes: input.backup.manifest.payloadBytes,
    files: input.copiedFiles,
    plaintextSqliteCopied: false,
    externalArtifactBytesCopied: false,
    boundary: 'USB copy berisi encrypted payload, signed manifest, dan signature. Snapshot SQLite plaintext dan external artifact plaintext tidak disalin.',
  };
}

export function copyProtectedBackupToUsb(input: {
  readonly backupRoot: string;
  readonly usbRoot: string;
  readonly backupId?: string;
  readonly operatorLabel?: string;
}): BackupCopyResult {
  const backup = selectLatestProtectedBackupPackage(input.backupRoot, input.backupId);
  assertPortableCoverage(backup.manifest);
  const usbRoot = localDirectory(input.usbRoot, 'USB mount point');
  assertSafeRoots(backup.sourceDirectory, usbRoot);
  const rotationRoot = join(usbRoot, 'kasir-backups');
  mkdirSync(rotationRoot, { recursive: true });
  const finalDirectory = join(rotationRoot, backup.backupId);
  if (existsSync(finalDirectory)) fail(`copy package untuk backup ini sudah ada di USB; tidak boleh menimpa: ${finalDirectory}`);
  const stagingDirectory = join(rotationRoot, `.staging-${backup.backupId}-${process.pid}-${randomUUID()}`);
  mkdirSync(stagingDirectory, { recursive: false });
  try {
    const copiedFiles = [
      copyFileFsync(backup.payloadPath, join(stagingDirectory, basename(backup.payloadPath))),
      copyFileFsync(backup.manifestPath, join(stagingDirectory, basename(backup.manifestPath))),
      copyFileFsync(backup.signaturePath, join(stagingDirectory, basename(backup.signaturePath))),
    ];
    const receiptPath = join(rotationRoot, `${backup.backupId}.rotation-receipt.json`);
    if (existsSync(receiptPath)) fail(`rotation receipt sudah ada; tidak boleh menimpa: ${receiptPath}`);
    renameSync(stagingDirectory, finalDirectory);
    try {
      writeFileSync(receiptPath, `${JSON.stringify(receiptValue({ backup, copyPackageDirectory: finalDirectory, copiedFiles, operatorLabel: input.operatorLabel }), null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
      fsyncFile(receiptPath);
    } catch (error) {
      rmSync(finalDirectory, { recursive: true, force: true });
      throw error;
    }
    const verification = verifyCopiedBackupPackage({ copyPackageDirectory: finalDirectory });
    if (verification.status !== 'pass') {
      rmSync(finalDirectory, { recursive: true, force: true });
      rmSync(receiptPath, { force: true });
      fail(`verifikasi checksum setelah copy gagal: ${verification.reasons.join('; ')}`);
    }
    return { status: 'pass', backupId: backup.backupId, copyPackageDirectory: finalDirectory, receiptPath, copiedFiles };
  } catch (error) {
    rmSync(stagingDirectory, { recursive: true, force: true });
    throw error;
  }
}

function readReceipt(copyPackageDirectory: string): { path: string; files: CopyFileReceipt[] } {
  const path = join(dirname(copyPackageDirectory), `${basename(copyPackageDirectory)}.rotation-receipt.json`);
  if (!existsSync(path)) fail(`rotation receipt tidak ditemukan di samping copy package: ${path}`);
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { files?: unknown };
  if (!Array.isArray(parsed.files)) fail('rotation receipt tidak memiliki daftar checksum files');
  const files = parsed.files.map((entry) => {
    const file = entry as Partial<CopyFileReceipt>;
    if (typeof file.fileName !== 'string' || typeof file.sha256 !== 'string' || typeof file.bytes !== 'number') fail('rotation receipt memiliki checksum file yang malformed');
    return { fileName: file.fileName, sha256: file.sha256, bytes: file.bytes };
  });
  return { path, files };
}

export function verifyCopiedBackupPackage(input: { readonly copyPackageDirectory: string }): CopiedBackupVerification {
  const reasons: string[] = [];
  const fileResults: (CopyFileReceipt & { actualSha256: string | null; match: boolean })[] = [];
  let backupId: string | null = null;
  let manifestHashMatch = false;
  let payloadHashMatch = false;
  let signatureBytesMatch = false;
  let unexpectedEntries: string[] = [];
  try {
    const copyPackageDirectory = localDirectory(input.copyPackageDirectory, 'copy package directory');
    const entries = readdirSync(copyPackageDirectory, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
    const manifestName = entries.find((entry) => entry.endsWith('.manifest.v2.json'));
    if (!manifestName) {
      reasons.push('signed manifest tidak ditemukan di copy package');
    } else {
      readFileSync(join(copyPackageDirectory, manifestName), 'utf8');
      const manifest = parseBackupManifestV2(readFileSync(join(copyPackageDirectory, manifestName), 'utf8'));
      backupId = manifest.backupId;
      const expected = [`${manifest.backupId}.ksbrpkg`, `${manifest.backupId}.manifest.v2.json`, `${manifest.backupId}.sig`].sort();
      unexpectedEntries = entries.filter((entry) => !expected.includes(entry));
      const missingEntries = expected.filter((entry) => !entries.includes(entry));
      if (unexpectedEntries.length > 0) reasons.push(`copy package berisi file tidak terduga: ${unexpectedEntries.join(', ')}`);
      if (missingEntries.length > 0) reasons.push(`copy package kehilangan file wajib: ${missingEntries.join(', ')}`);
      const receipt = readReceipt(copyPackageDirectory);
      for (const expectedFile of receipt.files) {
        const filePath = join(copyPackageDirectory, expectedFile.fileName);
        if (!existsSync(filePath)) {
          fileResults.push({ ...expectedFile, actualSha256: null, match: false });
          reasons.push(`file receipt hilang dari USB: ${expectedFile.fileName}`);
          continue;
        }
        const actual = hashFile(filePath);
        const match = actual.sha256 === expectedFile.sha256 && actual.bytes === expectedFile.bytes;
        fileResults.push({ ...expectedFile, actualSha256: actual.sha256, match });
        if (!match) reasons.push(`checksum file USB tidak cocok dengan rotation receipt: ${expectedFile.fileName}`);
      }
      const manifestActual = hashFile(join(copyPackageDirectory, `${manifest.backupId}.manifest.v2.json`));
      const manifestReceipt = receipt.files.find((file) => file.fileName === `${manifest.backupId}.manifest.v2.json`);
      manifestHashMatch = manifestReceipt !== undefined && manifestActual.sha256 === manifestReceipt.sha256 && manifestActual.bytes === manifestReceipt.bytes;
      if (!manifestHashMatch) reasons.push('checksum signed manifest tidak cocok dengan receipt rotasi');
      const payloadActual = hashFile(join(copyPackageDirectory, `${manifest.backupId}.ksbrpkg`));
      payloadHashMatch = payloadActual.sha256 === manifest.payloadSha256 && payloadActual.bytes === manifest.payloadBytes;
      if (!payloadHashMatch) reasons.push('checksum encrypted payload tidak cocok dengan signed manifest');
      const signatureReceipt = receipt.files.find((file) => file.fileName === `${manifest.backupId}.sig`);
      const signaturePath = join(copyPackageDirectory, `${manifest.backupId}.sig`);
      const signatureActual = existsSync(signaturePath) ? hashFile(signaturePath) : null;
      signatureBytesMatch = signatureReceipt !== undefined && signatureActual !== null && signatureActual.sha256 === signatureReceipt.sha256 && signatureActual.bytes === signatureReceipt.bytes;
      if (!signatureBytesMatch) reasons.push('checksum signature backup tidak cocok dengan receipt rotasi');
      if (entries.some((entry) => entry.endsWith('.sqlite'))) reasons.push('snapshot SQLite plaintext tidak boleh berada di USB copy package');
      if (manifest.artifactCoverage === 'database_plus_external_bytes') reasons.push('manifest mengklaim external artifact bytes; paket USB portable belum sah untuk coverage tersebut');
    }
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : String(error));
  }
  const pass = reasons.length === 0 && backupId !== null && manifestHashMatch && payloadHashMatch && signatureBytesMatch && unexpectedEntries.length === 0;
  return { status: pass ? 'pass' : 'fail', backupId, manifestHashMatch, payloadHashMatch, signatureBytesMatch, unexpectedEntries, reasons, fileResults };
}
