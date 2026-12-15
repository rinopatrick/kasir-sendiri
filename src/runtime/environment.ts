import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, resolve, win32 } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../db/schema.ts';
import { configureDurableSqlite, openDurableKasirDatabase, withSqliteBusyRetry, type DurableDatabaseHandle } from '../db/durability.ts';
import { classifyRuntimeSchemaCoherence, databaseSchemaVersion, isExactMoneyLaneSchemaVersion } from './schema-contract.ts';
import { canonicalizePathLenient, hasRemotePathSyntax, isFullyQualifiedAbsoluteLocalPath, samePath } from '../lib/local-paths.ts';

export class RuntimeEnvironmentError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function fail(code: string, message: string): never {
  throw new RuntimeEnvironmentError(code, message);
}

export function assertSupportedNodeRuntime(version: string = process.version): void {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version);
  const major = match === null ? Number.NaN : Number(match[1]);
  if (!Number.isInteger(major) || major !== 26) {
    fail(
      'unsupported_node_runtime',
      `KasirSendiri memerlukan Node.js 26.x karena memakai node:sqlite dan TypeScript type stripping bawaan Node. Runtime saat ini: ${version}. Hentikan startup dan jalankan dengan runtime yang didukung.`,
    );
  }
}

export interface DataRootResolution {
  root: string;
  source: 'environment' | 'platform-default';
}

function absoluteForPlatform(path: string, platform: NodeJS.Platform): boolean {
  return isFullyQualifiedAbsoluteLocalPath(path, platform);
}

function joinForPlatform(platform: NodeJS.Platform, ...segments: string[]): string {
  return (platform === 'win32' ? win32 : posix).join(...segments);
}

function filesystemRootForPlatform(path: string, platform: NodeJS.Platform): boolean {
  if (platform === 'win32') return /^[A-Za-z]:[\\/]+$/.test(path);
  return /^\/+$/.test(path);
}

function validateLocalPath(path: string, code = 'invalid_data_root'): string {
  if (path.trim().length === 0 || path.includes('\0')) {
    fail(code, 'Path data KasirSendiri harus berupa path lokal eksplisit yang tidak kosong.');
  }
  if (hasRemotePathSyntax(path)) {
    fail(code, 'Path data KasirSendiri harus berada di media lokal; path jaringan/remote ditolak.');
  }
  return path;
}

export function resolveDataRoot(options: {
  env?: Record<string, string | undefined>;
  homeDir?: string;
  platform?: NodeJS.Platform;
} = {}): DataRootResolution {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const homeDir = options.homeDir ?? homedir();
  const explicit = env.KASIR_DATA_ROOT;
  if (explicit !== undefined) {
    const root = validateLocalPath(explicit.trim());
    if (!absoluteForPlatform(root, platform)) {
      fail('invalid_data_root', 'KASIR_DATA_ROOT harus path absolut eksplisit; aplikasi tidak boleh menebak lokasi data relatif terhadap repository atau working directory.');
    }
    if (filesystemRootForPlatform(root, platform)) {
      fail('invalid_data_root', 'KASIR_DATA_ROOT tidak boleh akar filesystem; lokasi itu tidak aman untuk data operasional toko.');
    }
    return { root, source: 'environment' };
  }
  if (homeDir.trim().length === 0 || hasRemotePathSyntax(homeDir) || !absoluteForPlatform(homeDir, platform)) {
    fail('invalid_data_root', 'Direktori home pengguna tidak valid, sehingga data root default platform tidak dapat ditentukan secara aman. Set KASIR_DATA_ROOT secara eksplisit.');
  }
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA;
    const base = localAppData !== undefined && absoluteForPlatform(localAppData, platform) && !hasRemotePathSyntax(localAppData)
      ? localAppData
      : joinForPlatform(platform, homeDir, 'AppData', 'Local');
    return { root: joinForPlatform(platform, base, 'KasirSendiri'), source: 'platform-default' };
  }
  if (platform === 'darwin') return { root: joinForPlatform(platform, homeDir, 'Library', 'Application Support', 'KasirSendiri'), source: 'platform-default' };
  const xdg = env.XDG_DATA_HOME;
  const base = xdg !== undefined && absoluteForPlatform(xdg, platform) && !hasRemotePathSyntax(xdg) ? xdg : joinForPlatform(platform, homeDir, '.local', 'share');
  return { root: joinForPlatform(platform, base, 'kasirsendiri'), source: 'platform-default' };
}

function ensureWritableDirectory(root: string): string {
  const lexicalRoot = resolve(root);
  let prospectiveRoot: string;
  try {
    prospectiveRoot = canonicalizePathLenient(lexicalRoot);
  } catch (error) {
    fail('invalid_data_root', `Data root KasirSendiri tidak dapat dicanonicalize dengan aman: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!samePath(lexicalRoot, prospectiveRoot)) {
    fail('data_root_indirection_refused', 'Data root memakai symlink, junction, atau reparse indirection; startup ditolak sebelum ada write first-run.');
  }
  let canonical: string;
  try {
    mkdirSync(prospectiveRoot, { recursive: true, mode: 0o700 });
    canonical = realpathSync(prospectiveRoot);
  } catch (error) {
    fail('data_root_not_writable', `Data root KasirSendiri tidak dapat dibuat atau dibaca dengan aman: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (hasRemotePathSyntax(canonical)) fail('invalid_data_root', 'Canonical data root berada di path remote; startup ditolak.');
  if (!samePath(prospectiveRoot, canonical)) {
    fail('data_root_indirection_refused', 'Data root memakai symlink, junction, atau reparse indirection; startup ditolak sebelum ada write first-run.');
  }
  const probePath = join(canonical, `.preflight-${process.pid}-${randomUUID()}`);
  const payload = Buffer.from('kasirsendiri-preflight\n', 'utf8');
  let fd: number | undefined;
  try {
    fd = openSync(probePath, 'wx', 0o600);
    writeSync(fd, payload);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    if (!readFileSync(probePath).equals(payload)) {
      fail('data_root_not_writable', 'Preflight writability gagal: data yang ditulis ke data root tidak sama saat dibaca ulang.');
    }
  } catch (error) {
    if (error instanceof RuntimeEnvironmentError) throw error;
    fail('data_root_not_writable', `Data root KasirSendiri tidak dapat ditulis dengan aman: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* cleanup best-effort */ }
    }
    try { rmSync(probePath, { force: true }); } catch { /* cleanup best-effort */ }
  }
  return canonical;
}

function databaseLocation(env: Record<string, string | undefined>, platform: NodeJS.Platform, home: string): {
  root: string;
  databasePath: string;
  source: DataRootResolution['source'] | 'legacy-database-path';
} {
  const explicitRoot = env.KASIR_DATA_ROOT;
  const legacyDb = env.KASIR_DB;
  if (explicitRoot !== undefined && legacyDb !== undefined) {
    fail('ambiguous_database_location', 'KASIR_DATA_ROOT dan KASIR_DB tidak boleh dipakai bersamaan. Pilih satu lokasi data eksplisit agar startup tidak ambigu.');
  }
  if (legacyDb !== undefined) {
    const databasePath = validateLocalPath(legacyDb.trim());
    if (!absoluteForPlatform(databasePath, platform)) {
      fail('invalid_data_root', 'KASIR_DB harus path file absolut eksplisit; fallback relatif artifacts/ tidak lagi diizinkan.');
    }
    const root = dirname(databasePath);
    if (filesystemRootForPlatform(root, platform)) {
      fail('invalid_data_root', 'KASIR_DB tidak boleh langsung di akar filesystem; lokasi itu tidak aman untuk data operasional toko.');
    }
    return { root, databasePath, source: 'legacy-database-path' };
  }
  const resolved = resolveDataRoot({ env, homeDir: home, platform });
  return { root: resolved.root, databasePath: join(resolved.root, 'kasir-sendiri.sqlite'), source: resolved.source };
}

function assertSafeFirstRun(databasePath: string, firstRun: boolean): void {
  if (!firstRun) return;
  const sidecars = [`${databasePath}-wal`, `${databasePath}-shm`, `${databasePath}-journal`].filter((path) => existsSync(path));
  if (sidecars.length > 0) {
    fail('unsafe_first_run_sidecars', 'Ditemukan sidecar SQLite tanpa database utama pada first-run. Kondisi ini tidak aman untuk inisialisasi otomatis; periksa data root sebelum menjalankan aplikasi.');
  }
}

function verifySchemaCoherence(db: DatabaseSync, schemaAccess: 'operational' | 'maintenance'): void {
  const coherence = classifyRuntimeSchemaCoherence(db);
  if (coherence.kind === 'exact-money-incomplete' && schemaAccess === 'operational') {
    fail('exact_money_lane_incomplete', `Schema database berada pada lane maintenance exact-money (${coherence.schemaVersion}) tetapi belum menjadi state operasional. Startup POS dihentikan fail-closed; lanjutkan window migration yang sah atau pulihkan backup terverifikasi. Detail: ${coherence.detail}`);
  }
  if (coherence.kind !== 'base-schema' && coherence.kind !== 'exact-money-em9-dual-write' && coherence.kind !== 'exact-money-final' && coherence.kind !== 'exact-money-incomplete') {
    fail('schema_version_incoherent', `Schema database (${coherence.schemaVersion}) tidak koheren dengan versi aplikasi. Startup dihentikan; jangan mengubah database secara manual. Detail: ${coherence.detail}`);
  }
  const posture = configureDurableSqlite(db);
  if (posture.journalMode.toLowerCase() !== 'wal' || posture.synchronous !== 2) {
    fail('durability_posture_failed', 'Posture durability SQLite tidak aktif: WAL dan synchronous=FULL wajib sebelum aplikasi menerima traffic.');
  }
}

export interface ApplicationRuntime {
  db: DatabaseSync;
  dataRoot: string;
  databasePath: string;
  dataRootSource: string;
  firstRun: boolean;
  close(): void;
}

function operatorStartupFailure(error: unknown): never {
  if (error instanceof RuntimeEnvironmentError) throw error;
  const detail = error instanceof Error ? error.message : String(error);
  if ((error as { code?: unknown } | null)?.code === 'database_process_locked') {
    fail('database_process_locked', 'Sudah ada proses KasirSendiri yang memegang database ini. Tutup aplikasi yang sedang berjalan; startup instance kedua dihentikan untuk melindungi data toko.');
  }
  if (/newer than migration target/i.test(detail)) {
    fail('schema_newer_than_application', `Schema database lebih baru daripada versi aplikasi. Startup dihentikan; jalankan versi KasirSendiri yang sesuai atau pulihkan backup yang sah. Detail: ${detail}`);
  }
  fail('startup_preflight_failed', `Preflight startup KasirSendiri gagal dan aplikasi berhenti fail-closed. Detail: ${detail}`);
}

export function prepareApplicationRuntime(options: {
  env?: Record<string, string | undefined>;
  nodeVersion?: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  lockTimeoutMs?: number;
  schemaAccess?: 'operational' | 'maintenance';
} = {}): ApplicationRuntime {
  assertSupportedNodeRuntime(options.nodeVersion ?? process.version);
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const location = databaseLocation(env, platform, options.homeDir ?? homedir());
  const canonicalRoot = ensureWritableDirectory(location.root);
  const databasePath = join(canonicalRoot, basename(location.databasePath));
  if (existsSync(databasePath) && !samePath(databasePath, realpathSync(databasePath))) {
    fail('data_root_indirection_refused', 'File database memakai symlink atau reparse indirection; startup ditolak.');
  }
  const firstRun = !existsSync(databasePath);
  assertSafeFirstRun(databasePath, firstRun);
  let handle: DurableDatabaseHandle;
  try {
    handle = openDurableKasirDatabase(databasePath, { lockTimeoutMs: options.lockTimeoutMs ?? 5000 });
  } catch (error) {
    operatorStartupFailure(error);
  }
  try {
    const initialSchemaVersion = databaseSchemaVersion(handle.db);
    if (initialSchemaVersion <= SCHEMA_VERSION || !isExactMoneyLaneSchemaVersion(initialSchemaVersion)) {
      withSqliteBusyRetry(() => applyMigrations(handle.db));
    }
    verifySchemaCoherence(handle.db, options.schemaAccess ?? 'operational');
  } catch (error) {
    try { handle.close(); } catch { /* preserve startup failure */ }
    operatorStartupFailure(error);
  }
  return {
    db: handle.db,
    dataRoot: canonicalRoot,
    databasePath,
    dataRootSource: location.source,
    firstRun,
    close: () => handle.close(),
  };
}
