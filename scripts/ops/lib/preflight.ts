import { existsSync, readdirSync, readFileSync, statfsSync, statSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { selectLatestProtectedBackupPackage } from './backup-copy.ts';
import { verifyProtectedBackupIntegrity } from './backup-integrity.ts';

export type OpsCheckStatus = 'PASS' | 'FAIL';

export interface OpsCheckItem {
  readonly id: string;
  readonly label: string;
  readonly status: OpsCheckStatus;
  readonly detail: string;
  readonly action?: string;
}

export interface PreflightReport {
  readonly overallStatus: OpsCheckStatus;
  readonly items: readonly OpsCheckItem[];
  readonly generatedAt: string;
}

export function defaultOpsPaths(input: {
  readonly platform: NodeJS.Platform;
  readonly homeDir: string;
  readonly computer: string;
}): { readonly opsRoot: string; readonly dbPath: string } {
  if (input.platform === 'win32') {
    return {
      opsRoot: `D:\\KasirOps\\exact-money\\${input.computer}`,
      dbPath: 'D:\\KasirSendiriData\\kasir.sqlite',
    };
  }
  const dataRoot = posix.join(input.homeDir, '.local', 'share', 'kasirsendiri');
  return {
    opsRoot: posix.join(dataRoot, 'ops', 'exact-money', input.computer),
    dbPath: posix.join(dataRoot, 'kasir.sqlite'),
  };
}

export interface ProcessInventoryEntry {
  readonly pid: number;
  readonly name: string;
  readonly commandLine?: string;
}

export interface PreflightOptions {
  readonly dbPath: string;
  readonly backupRoot: string;
  readonly opsRoot: string;
  readonly drillAdapterPath?: string;
  readonly policyMappingFile?: string;
  readonly approvalTransitionFile?: string;
  readonly processEntries?: readonly ProcessInventoryEntry[];
  readonly minFreeBytes?: number;
  readonly maxBackupAgeMs?: number;
  readonly now?: Date;
}

function item(id: string, label: string, pass: boolean, detail: string, action?: string): OpsCheckItem {
  return { id, label, status: pass ? 'PASS' : 'FAIL', detail, ...(action === undefined ? {} : { action }) };
}

function normalizeCommand(entry: ProcessInventoryEntry): string {
  return `${entry.name} ${entry.commandLine ?? ''}`.replaceAll(String.fromCharCode(92), '/').toLowerCase();
}

export function classifyProcessInventory(entries: readonly ProcessInventoryEntry[]): ProcessInventoryEntry[] {
  const writerNeedles = [
    'src/server/index.ts',
    'src/backup/cli.ts',
    'src/db/exact-money-production-migration.ts',
    'src/db/exact-money-operator-entrypoint.ts',
    'src/receivable-reminders/cli.ts',
    'scripts/drill/power-loss-writer.ts',
    'scripts/em5-rehearse-migration.ts',
  ];
  return entries.filter((entry) => {
    if (entry.pid === process.pid) return false;
    const command = normalizeCommand(entry);
    if (command.includes('scripts/ops/preflight-check.ts')) return false;
    return writerNeedles.some((needle) => command.includes(needle));
  });
}

function regularFileExists(path: string): boolean {
  return existsSync(path) && statSync(path).isFile();
}

function directoryExists(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}

function existingPathForStat(path: string): string {
  let current = path;
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return path;
    current = parent;
  }
  return current;
}

function recursiveEvidenceEntries(root: string): string[] {
  if (!existsSync(root)) return [];
  const found: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const relative = path.slice(root.length + 1);
      if (entry.isDirectory()) {
        if (entry.name.startsWith('work-')) found.push(relative);
        else visit(path);
      } else if (entry.isFile() && (/\.json$/i.test(entry.name) || /\.lock$/i.test(entry.name))) {
        found.push(relative);
      }
      if (found.length >= 20) return;
    }
  };
  visit(root);
  return found.slice(0, 20);
}

function jsonArrayFile(path: string): boolean {
  try {
    return Array.isArray(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return false;
  }
}

function evaluateDatabase(dbPath: string): { databaseFile: OpsCheckItem; databaseIntegrity: OpsCheckItem; db?: DatabaseSync } {
  if (!regularFileExists(dbPath)) {
    return {
      databaseFile: item('database-file', 'File database produksi', false, `database tidak ditemukan: ${dbPath}`, 'Periksa path database pada config operator.'),
      databaseIntegrity: item('database-integrity', 'Integritas SQLite', false, 'database tidak dapat dibuka karena file tidak ditemukan', 'STOP; jangan mulai window.'),
    };
  }
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const integrity = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    const fkViolations = db.prepare('PRAGMA foreign_key_check').all().length;
    const pass = integrity === 'ok' && fkViolations === 0;
    return {
      databaseFile: item('database-file', 'File database produksi', true, `database ditemukan: ${dbPath}`),
      databaseIntegrity: item('database-integrity', 'Integritas SQLite', pass, `integrity_check=${integrity}; foreign_key_violations=${fkViolations}`, pass ? undefined : 'STOP; jangan migrasi di atas database rusak.'),
      db,
    };
  } catch (error) {
    db?.close();
    return {
      databaseFile: item('database-file', 'File database produksi', true, `database ditemukan: ${dbPath}`),
      databaseIntegrity: item('database-integrity', 'Integritas SQLite', false, `database gagal dibuka read-only: ${error instanceof Error ? error.message : String(error)}`, 'STOP; perbaiki akses/file database.'),
    };
  }
}

function evaluateBackup(db: DatabaseSync | undefined, backupRoot: string, now: Date, maxBackupAgeMs: number): { backupPackage: OpsCheckItem; backupFreshness: OpsCheckItem } {
  if (!db) {
    return {
      backupPackage: item('backup-package', 'Integritas backup terakhir', false, 'database inventory backup tidak dapat dibuka', 'STOP; backup belum dapat dibuktikan.'),
      backupFreshness: item('backup-freshness', 'Umur backup terakhir', false, 'tidak dapat dievaluasi tanpa database', 'STOP.'),
    };
  }
  try {
    const latest = selectLatestProtectedBackupPackage(backupRoot);
    const integrity = verifyProtectedBackupIntegrity(db, latest.backupId, { backupRoot });
    const ageMs = now.getTime() - Date.parse(latest.createdAt);
    const fresh = Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= maxBackupAgeMs;
    const ageHours = Number.isFinite(ageMs) ? (ageMs / 3_600_000).toFixed(1) : 'tidak-valid';
    return {
      backupPackage: item('backup-package', 'Integritas backup terakhir', integrity.status === 'pass', integrity.status === 'pass'
        ? `backup ${latest.backupId} sequence ${latest.backupSequence}: hash payload, signature, inventory, dan catalog anchor valid`
        : `backup ${latest.backupId} gagal verifikasi: ${integrity.reasons.join('; ')}`, integrity.status === 'pass' ? undefined : 'STOP; buat/verifikasi backup resmi melalui lane backup, jangan edit file.'),
      backupFreshness: item('backup-freshness', 'Umur backup terakhir', fresh, `backup dibuat ${latest.createdAt}; umur ${ageHours} jam; batas ${(maxBackupAgeMs / 3_600_000).toFixed(1)} jam`, fresh ? undefined : 'Buat backup protected baru sebelum window.'),
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      backupPackage: item('backup-package', 'Integritas backup terakhir', false, detail, 'STOP; buat backup protected resmi lalu ulangi preflight.'),
      backupFreshness: item('backup-freshness', 'Umur backup terakhir', false, 'tidak ada backup valid yang dapat dievaluasi', 'STOP.'),
    };
  }
}

function evaluateDisk(paths: readonly string[], minFreeBytes: number): OpsCheckItem {
  const details: string[] = [];
  let pass = true;
  for (const path of paths) {
    try {
      const stats = statfsSync(existingPathForStat(path));
      const free = stats.bavail * stats.bsize;
      details.push(`${path}: ${(free / 1_073_741_824).toFixed(1)} GiB bebas`);
      if (free < minFreeBytes) pass = false;
    } catch (error) {
      pass = false;
      details.push(`${path}: gagal membaca free space (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  return item(
    'disk-space',
    'Ruang disk bebas',
    pass,
    `${details.join(' | ')}; minimum ${(minFreeBytes / 1_073_741_824).toFixed(1)} GiB`,
    pass ? undefined : 'Kosongkan disk atau pindahkan data dengan prosedur resmi; jangan hapus backup.',
  );
}

function evaluateArtifacts(opsRoot: string): OpsCheckItem {
  if (!directoryExists(opsRoot)) {
    return item('artifact-readiness', 'Kesiapan artifact migration', false, `ops root tidak ditemukan: ${opsRoot}`, 'Buat ops root sesuai runbook lalu ulangi preflight.');
  }
  const stale: string[] = [];
  for (const slice of ['em6', 'em7', 'em8', 'em9', 'em10']) {
    const root = join(opsRoot, `artifacts-${slice}`);
    const entries = recursiveEvidenceEntries(root);
    if (entries.length > 0) stale.push(`${slice}: ${entries.join(', ')}`);
  }
  const pass = stale.length === 0;
  return item(
    'artifact-readiness',
    'Kesiapan artifact migration',
    pass,
    pass
      ? 'artifact root em6..em10 kosong/belum dibuat; evidence generator dapat menulis immutable artifact baru'
      : `artifact/lock lama ditemukan dan dapat menyebabkan evidence generator fail-closed: ${stale.join(' | ')}`,
    pass ? undefined : 'Jangan hapus evidence produksi. Minta owner/maintainer menilai apakah ini sisa window lama; bila window baru sah, arsipkan sesuai runbook di luar artifact root.',
  );
}

function evaluateDrillAdapter(path: string | undefined): OpsCheckItem {
  if (!path || !regularFileExists(path)) {
    return item('drill-adapter', 'Adapter drill evidence', false, `adapter drill tidak ditemukan: ${path ?? '(belum dikonfigurasi)'}`, 'Buat adapter persis dari Appendix A runbook production migration.');
  }
  const text = readFileSync(path, 'utf8');
  const pass = text.includes('run-drills') && text.includes('continuity') && text.includes('rollback');
  return item(
    'drill-adapter',
    'Adapter drill evidence',
    pass,
    pass ? `adapter ditemukan dan memuat runner drill lengkap: ${path}` : `adapter ada tetapi tidak tampak memanggil empat drill resmi: ${path}`,
    pass ? undefined : 'Perbaiki adapter dari Appendix A; jangan membuat wrapper produksi baru.',
  );
}

function evaluateEm8Inputs(policyMappingFile: string | undefined, approvalTransitionFile: string | undefined): OpsCheckItem {
  const missing: string[] = [];
  if (!policyMappingFile || !jsonArrayFile(policyMappingFile)) missing.push(`policy mapping tidak valid/hilang: ${policyMappingFile ?? '-'}`);
  if (!approvalTransitionFile || !jsonArrayFile(approvalTransitionFile)) missing.push(`approval transition tidak valid/hilang: ${approvalTransitionFile ?? '-'}`);
  const pass = missing.length === 0;
  return item(
    'em8-input-files',
    'Input owner-approved EM-8',
    pass,
    pass ? 'policy mapping dan approval transition JSON array siap' : missing.join(' | '),
    pass ? undefined : 'Siapkan file JSON array yang sudah owner-approved; jangan tambal artifact setelah evidence dibuat.',
  );
}

export function evaluatePreflight(options: PreflightOptions): PreflightReport {
  const now = options.now ?? new Date();
  const minFreeBytes = options.minFreeBytes ?? 5 * 1_073_741_824;
  const maxBackupAgeMs = options.maxBackupAgeMs ?? 24 * 3_600_000;
  const database = evaluateDatabase(options.dbPath);
  const backup = evaluateBackup(database.db, options.backupRoot, now, maxBackupAgeMs);
  const disk = evaluateDisk([options.dbPath, options.backupRoot, options.opsRoot], minFreeBytes);
  let processInventory: OpsCheckItem;
  if (options.processEntries === undefined) {
    processInventory = item('process-inventory', 'Inventaris proses writer', false, 'inventory proses tidak tersedia', 'Jalankan script resmi sehingga inventory Windows dapat dibaca.');
  } else {
    const writers = classifyProcessInventory(options.processEntries);
    const pass = writers.length === 0;
    processInventory = item(
      'process-inventory',
      'Inventaris proses writer',
      pass,
      pass
        ? `tidak ada writer POS/backup/restore/migration/scheduler yang terdeteksi dari ${options.processEntries.length} proses`
        : `writer masih aktif: ${writers.map((entry) => `PID ${entry.pid} ${entry.name} ${entry.commandLine ?? ''}`).join(' | ')}`,
      pass ? undefined : 'Hentikan aplikasi POS, backup/restore job, reminder, CLI migration, dan writer lain; tunggu idle lalu ulangi preflight.',
    );
  }
  const items = [
    database.databaseFile,
    database.databaseIntegrity,
    backup.backupPackage,
    backup.backupFreshness,
    disk,
    processInventory,
    evaluateArtifacts(options.opsRoot),
    evaluateDrillAdapter(options.drillAdapterPath),
    evaluateEm8Inputs(options.policyMappingFile, options.approvalTransitionFile),
  ];
  database.db?.close();
  return {
    overallStatus: items.every((entry) => entry.status === 'PASS') ? 'PASS' : 'FAIL',
    items,
    generatedAt: now.toISOString(),
  };
}
