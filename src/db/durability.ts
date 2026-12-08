import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export class DurabilityError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface DurableDatabaseHandle {
  db: DatabaseSync;
  dbPath: string;
  close(): void;
}

export interface ProcessLockHandle {
  close(): void;
}

function fail(code: string, message: string): never {
  throw new DurabilityError(code, message);
}

function validateLockTimeout(timeoutMs: number): void {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60_000) {
    throw new RangeError('process lock timeout must be an integer between 1 and 60000 milliseconds');
  }
}

function sqliteErrorCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const value = (error as { errcode?: unknown; code?: unknown }).errcode ?? (error as { code?: unknown }).code;
  return typeof value === 'number' ? value : undefined;
}

export function isSqliteBusyError(error: unknown): boolean {
  const numeric = sqliteErrorCode(error);
  if (numeric !== undefined && ((numeric & 0xff) === 5 || (numeric & 0xff) === 6)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /database is locked|database table is locked|SQLITE_BUSY|SQLITE_LOCKED/i.test(message);
}

export function configureDurableSqlite(db: DatabaseSync): { journalMode: string; synchronous: number } {
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  const journalMode = String((db.prepare('PRAGMA journal_mode').get() as { journal_mode: unknown } | undefined)?.journal_mode ?? '');
  const synchronous = Number((db.prepare('PRAGMA synchronous').get() as { synchronous: unknown } | undefined)?.synchronous ?? -1);
  const busyTimeoutRow = db.prepare('PRAGMA busy_timeout').get() as { busy_timeout?: unknown; timeout?: unknown } | undefined;
  const busyTimeout = Number(busyTimeoutRow?.busy_timeout ?? busyTimeoutRow?.timeout ?? -1);
  const foreignKeys = Number((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: unknown } | undefined)?.foreign_keys ?? -1);
  if (journalMode.toLowerCase() !== 'wal' || synchronous !== 2 || busyTimeout !== 5000 || foreignKeys !== 1) {
    fail('durable_pragma_failed', `required SQLite durability pragmas were not applied (journal_mode=${journalMode}, synchronous=${synchronous}, busy_timeout=${busyTimeout}, foreign_keys=${foreignKeys})`);
  }
  return { journalMode, synchronous };
}

export function checkpointWal(db: DatabaseSync, mode: 'PASSIVE' | 'FULL' | 'RESTART' | 'TRUNCATE' = 'TRUNCATE'): void {
  if (!['PASSIVE', 'FULL', 'RESTART', 'TRUNCATE'].includes(mode)) throw new TypeError(`invalid WAL checkpoint mode: ${String(mode)}`);
  db.prepare(`PRAGMA wal_checkpoint(${mode})`).get();
}

export function acquireDatabaseProcessLock(dbPath: string, options: { timeoutMs?: number } = {}): ProcessLockHandle {
  const timeoutMs = options.timeoutMs ?? 5000;
  validateLockTimeout(timeoutMs);
  if (dbPath === ':memory:' || dbPath.trim().length === 0) fail('invalid_database_path', 'production process lock requires a file-backed database path');
  const lockPath = `${dbPath}.process-lock.sqlite`;
  const lockDb = new DatabaseSync(lockPath);
  let transactionOpen = false;
  let closed = false;
  try {
    lockDb.exec(`PRAGMA busy_timeout = ${timeoutMs}`);
    lockDb.exec('PRAGMA journal_mode = DELETE');
    lockDb.exec('PRAGMA synchronous = FULL');
    lockDb.exec('CREATE TABLE IF NOT EXISTS process_lock(id INTEGER PRIMARY KEY CHECK(id = 1), holder TEXT NOT NULL)');
    lockDb.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    lockDb.prepare('INSERT OR REPLACE INTO process_lock(id, holder) VALUES (1, ?)').run(randomUUID());
  } catch (error) {
    if (transactionOpen && lockDb.isTransaction) {
      try { lockDb.exec('ROLLBACK'); } catch { /* preserve original failure */ }
    }
    try { lockDb.close(); } catch { /* preserve original failure */ }
    if (isSqliteBusyError(error)) fail('database_process_locked', `database process lock is already held for ${dbPath}`);
    throw error;
  }
  return {
    close() {
      if (closed) return;
      closed = true;
      let firstError: unknown;
      if (transactionOpen && lockDb.isTransaction) {
        try { lockDb.exec('ROLLBACK'); } catch (error) { firstError = error; }
      }
      try { lockDb.close(); } catch (error) { firstError ??= error; }
      if (firstError !== undefined) throw firstError;
    },
  };
}

export function openDurableKasirDatabase(dbPath: string, options: { lockTimeoutMs?: number } = {}): DurableDatabaseHandle {
  const timeoutMs = options.lockTimeoutMs ?? 5000;
  validateLockTimeout(timeoutMs);
  if (dbPath === ':memory:' || dbPath.trim().length === 0) fail('invalid_database_path', 'production durability requires a file-backed database path');
  const lock = acquireDatabaseProcessLock(dbPath, { timeoutMs });
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(dbPath);
    configureDurableSqlite(db);
  } catch (error) {
    try { db?.close(); } catch { /* preserve original failure */ }
    try { lock.close(); } catch { /* preserve original failure */ }
    throw error;
  }
  let closed = false;
  return {
    db,
    dbPath,
    close() {
      if (closed) return;
      closed = true;
      let firstError: unknown;
      try { checkpointWal(db, 'TRUNCATE'); } catch (error) { firstError = error; }
      try { db.close(); } catch (error) { firstError ??= error; }
      try { lock.close(); } catch (error) { firstError ??= error; }
      if (firstError !== undefined) throw firstError;
    },
  };
}

function sleepSync(milliseconds: number): void {
  if (milliseconds <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

export function withSqliteBusyRetry<T>(work: () => T, options: { timeoutMs?: number; initialDelayMs?: number; maxDelayMs?: number } = {}): T {
  const timeoutMs = options.timeoutMs ?? 5000;
  const initialDelayMs = options.initialDelayMs ?? 25;
  const maxDelayMs = options.maxDelayMs ?? 250;
  validateLockTimeout(timeoutMs);
  if (!Number.isInteger(initialDelayMs) || initialDelayMs <= 0 || !Number.isInteger(maxDelayMs) || maxDelayMs < initialDelayMs) {
    throw new RangeError('busy retry delays must be positive integers and maxDelayMs must be at least initialDelayMs');
  }
  const deadline = Date.now() + timeoutMs;
  let delay = initialDelayMs;
  for (;;) {
    try {
      return work();
    } catch (error) {
      const remaining = deadline - Date.now();
      if (!isSqliteBusyError(error) || remaining <= 0) throw error;
      sleepSync(Math.min(delay + Math.floor(Math.random() * 10), remaining));
      delay = Math.min(delay * 2, maxDelayMs);
    }
  }
}
