import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface DurableDatabaseHandle {
  db: DatabaseSync;
  dbPath: string;
  close(): void;
}

const activeDurableDatabaseHandles = new Map<string, number>();

function canonicalDatabasePath(dbPath: string): string {
  const resolved = resolve(dbPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function registerDurableDatabaseHandle(dbPath: string): void {
  const key = canonicalDatabasePath(dbPath);
  activeDurableDatabaseHandles.set(key, (activeDurableDatabaseHandles.get(key) ?? 0) + 1);
}

function unregisterDurableDatabaseHandle(dbPath: string): void {
  const key = canonicalDatabasePath(dbPath);
  const count = activeDurableDatabaseHandles.get(key) ?? 0;
  if (count <= 1) activeDurableDatabaseHandles.delete(key);
  else activeDurableDatabaseHandles.set(key, count - 1);
}

export function isDurableKasirDatabaseProcessLockHeld(dbPath: string): boolean {
  return activeDurableDatabaseHandles.has(canonicalDatabasePath(dbPath));
}

export class DurableSqliteError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const sleepBuffer = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  Atomics.wait(sleepBuffer, 0, 0, ms);
}

function durableFailure(code: string, message: string): never {
  throw new DurableSqliteError(code, message);
}

function validLockTimeout(timeoutMs: number): void {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60_000) {
    durableFailure('invalid_lock_timeout', `lock timeout must be an integer between 1 and 60000 ms: ${String(timeoutMs)}`);
  }
}

function validDatabasePath(dbPath: string): void {
  if (dbPath.trim().length === 0 || dbPath.includes('\0')) durableFailure('invalid_database_path', 'database path must be a non-empty local file path without NUL');
  if (dbPath === ':memory:') durableFailure('memory_database_refused', 'durable process locking is file-scoped; :memory: databases are refused');
}

function sqlitePrimaryResultCode(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return undefined;
  return value & 0xff;
}

export function isSqliteBusyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; errcode?: unknown; errno?: unknown; message?: unknown };
  const errcode = sqlitePrimaryResultCode(candidate.errcode);
  const errno = sqlitePrimaryResultCode(candidate.errno);
  if (errcode === 5 || errcode === 6 || errno === 5 || errno === 6) return true;
  if (typeof candidate.code === 'string' && /SQLITE_(BUSY|LOCKED)/i.test(candidate.code)) return true;
  return typeof candidate.message === 'string' && /database(?: table)? is (?:locked|busy)|SQLITE_(?:BUSY|LOCKED)/i.test(candidate.message);
}

export function configureDurableSqlite(db: DatabaseSync): { journalMode: string; synchronous: number } {
  try {
    db.exec('PRAGMA journal_mode=WAL');
    db.exec('PRAGMA synchronous=FULL');
    db.exec('PRAGMA busy_timeout=5000');
    db.exec('PRAGMA foreign_keys=ON');
    const journalMode = String((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string } | undefined)?.journal_mode ?? '');
    const synchronous = Number((db.prepare('PRAGMA synchronous').get() as { synchronous: number } | undefined)?.synchronous ?? -1);
    if (journalMode.toLowerCase() !== 'wal' || synchronous !== 2) {
      durableFailure('durable_pragma_failed', `durable sqlite pragmas were not applied: journal_mode=${journalMode || 'unknown'} synchronous=${String(synchronous)}`);
    }
    return { journalMode, synchronous };
  } catch (error) {
    if (error instanceof DurableSqliteError) throw error;
    durableFailure('durable_pragma_failed', `durable sqlite pragmas could not be applied: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function checkpointWal(db: DatabaseSync, mode: 'PASSIVE' | 'FULL' | 'RESTART' | 'TRUNCATE' = 'TRUNCATE'): void {
  if (!['PASSIVE', 'FULL', 'RESTART', 'TRUNCATE'].includes(mode)) durableFailure('invalid_checkpoint_mode', `invalid WAL checkpoint mode: ${String(mode)}`);
  const row = db.prepare(`PRAGMA wal_checkpoint(${mode})`).get() as { busy?: number; log?: number; checkpointed?: number } | undefined;
  if (row === undefined) durableFailure('wal_checkpoint_failed', `WAL checkpoint ${mode} returned no status row`);
  const busy = Number(row.busy ?? -1);
  const logFrames = Number(row.log ?? -1);
  const checkpointedFrames = Number(row.checkpointed ?? -1);
  if (busy !== 0) {
    durableFailure('wal_checkpoint_busy', `WAL checkpoint ${mode} busy: log=${String(logFrames)} checkpointed=${String(checkpointedFrames)}`);
  }
  if (logFrames < 0 || checkpointedFrames < 0) {
    durableFailure('wal_checkpoint_unavailable', `WAL checkpoint ${mode} unavailable outside WAL mode: log=${String(logFrames)} checkpointed=${String(checkpointedFrames)}`);
  }
  if (checkpointedFrames !== logFrames || (mode === 'TRUNCATE' && (logFrames !== 0 || checkpointedFrames !== 0))) {
    durableFailure('wal_checkpoint_incomplete', `WAL checkpoint ${mode} incomplete: log=${String(logFrames)} checkpointed=${String(checkpointedFrames)}`);
  }
}

export function acquireDatabaseProcessLock(dbPath: string, options: { timeoutMs?: number } = {}): { close(): void } {
  validDatabasePath(dbPath);
  const timeoutMs = options.timeoutMs ?? 5_000;
  validLockTimeout(timeoutMs);
  const lockPath = `${dbPath}.process-lock.sqlite`;
  const lockDb = new DatabaseSync(lockPath);
  const closeLock = (): void => {
    try {
      if (lockDb.isTransaction) lockDb.exec('ROLLBACK');
    } finally {
      lockDb.close();
    }
  };
  try {
    lockDb.exec(`PRAGMA busy_timeout=${Math.min(50, timeoutMs)}`);
    lockDb.exec('CREATE TABLE IF NOT EXISTS process_lock(id INTEGER PRIMARY KEY CHECK(id=1), holder TEXT NOT NULL)');
    const started = performance.now();
    for (;;) {
      try {
        lockDb.exec('BEGIN IMMEDIATE');
        break;
      } catch (error) {
        if (!isSqliteBusyError(error)) throw error;
        if (performance.now() - started >= timeoutMs) throw error;
        sleepSync(Math.min(10, Math.max(1, timeoutMs - (performance.now() - started))));
      }
    }
    lockDb.prepare('INSERT OR REPLACE INTO process_lock(id, holder) VALUES (1, ?)').run(randomUUID());
    let closed = false;
    return {
      close(): void {
        if (closed) return;
        closed = true;
        closeLock();
      },
    };
  } catch (error) {
    try {
      closeLock();
    } catch {
    }
    if (isSqliteBusyError(error)) {
      durableFailure('database_process_locked', `database_process_locked: another process holds the database write lock for ${dbPath}`);
    }
    durableFailure('database_process_lock_failed', `database process lock failed closed for ${dbPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function openDurableKasirDatabase(dbPath: string, options: { lockTimeoutMs?: number } = {}): DurableDatabaseHandle {
  validDatabasePath(dbPath);
  const lock = acquireDatabaseProcessLock(dbPath, { timeoutMs: options.lockTimeoutMs ?? 5_000 });
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(dbPath);
    configureDurableSqlite(db);
    registerDurableDatabaseHandle(dbPath);
  } catch (error) {
    try {
      db?.close();
    } catch {
    }
    lock.close();
    throw error;
  }

  let closed = false;
  return {
    db,
    dbPath,
    close(): void {
      if (closed) return;
      closed = true;
      let primaryError: unknown;
      try {
        checkpointWal(db, 'TRUNCATE');
      } catch (error) {
        primaryError = error;
      }
      try {
        db.close();
      } catch (error) {
        primaryError ??= error;
      }
      try {
        lock.close();
      } catch (error) {
        primaryError ??= error;
      }
      unregisterDurableDatabaseHandle(dbPath);
      if (primaryError !== undefined) throw primaryError;
    },
  };
}

export function withSqliteBusyRetry<T>(work: () => T, options: { timeoutMs?: number; initialDelayMs?: number; maxDelayMs?: number } = {}): T {
  const timeoutMs = options.timeoutMs ?? 5_000;
  const initialDelayMs = options.initialDelayMs ?? 25;
  const maxDelayMs = options.maxDelayMs ?? 250;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) durableFailure('invalid_busy_retry_timeout', 'busy retry timeout must be positive and finite');
  if (!Number.isFinite(initialDelayMs) || initialDelayMs <= 0) durableFailure('invalid_busy_retry_delay', 'busy retry initial delay must be positive and finite');
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < initialDelayMs) durableFailure('invalid_busy_retry_delay', 'busy retry max delay must be at least the initial delay');

  const started = performance.now();
  let attempt = 0;
  for (;;) {
    try {
      return work();
    } catch (error) {
      if (!isSqliteBusyError(error)) throw error;
      const elapsed = performance.now() - started;
      const remaining = timeoutMs - elapsed;
      if (remaining <= 0) throw error;
      const exponential = Math.min(maxDelayMs, initialDelayMs * (2 ** attempt));
      const deterministicJitter = 0.75 + (attempt % 4) * 0.1;
      const delay = Math.max(1, Math.floor(Math.min(maxDelayMs, exponential * deterministicJitter, remaining)));
      sleepSync(delay);
      attempt += 1;
    }
  }
}
