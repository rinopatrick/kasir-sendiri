import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import {
  acquireDatabaseProcessLock,
  checkpointWal,
  configureDurableSqlite,
  openDurableKasirDatabase,
  withSqliteBusyRetry,
} from '../src/db/durability.ts';

const helperPath = join(process.cwd(), 'tests', 'helpers', 'backup-durability-child.ts');

function tempDir(t: test.TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-durability-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function startChild(mode: string, dbPath: string): ChildProcess {
  return spawn(process.execPath, [helperPath, mode, dbPath], { stdio: ['ignore', 'pipe', 'pipe'] });
}

async function waitForOutput(child: ChildProcess, expected: string): Promise<void> {
  let output = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${expected}; stderr/output: ${output}`)), 10000);
    child.stdout?.on('data', (chunk) => {
      output += String(chunk);
      if (output.includes(expected)) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr?.on('data', (chunk) => { output += String(chunk); });
    child.on('exit', (code) => reject(new Error(`child exited ${code} before ${expected}; output: ${output}`)));
  });
}

async function waitForExit(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  await new Promise<void>((resolve, reject) => {
    child.once('exit', () => resolve());
    child.once('error', reject);
  });
}

function forceKill(child: ChildProcess): void {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  else child.kill('SIGKILL');
}

test('durable sqlite file database enforces WAL FULL busy timeout and explicit checkpoint', (t) => {
  const dir = tempDir(t);
  const opened = openDurableKasirDatabase(join(dir, 'main.sqlite'));
  try {
    const pragmas = configureDurableSqlite(opened.db);
    assert.equal(pragmas.journalMode.toLowerCase(), 'wal');
    assert.equal(pragmas.synchronous, 2);
    assert.equal((opened.db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous, 2);
    const busyTimeoutRow = opened.db.prepare('PRAGMA busy_timeout').get() as { busy_timeout?: number; timeout?: number };
    assert.equal(busyTimeoutRow.busy_timeout ?? busyTimeoutRow.timeout, 5000);
    opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    checkpointWal(opened.db, 'TRUNCATE');
  } finally {
    opened.close();
    opened.close();
  }
  assert.equal(existsSync(join(dir, 'main.sqlite-wal')), false);
  assert.equal(existsSync(join(dir, 'main.sqlite-shm')), false);
});

test('real child process holds single-instance database lock until clean exit', async (t) => {
  const dir = tempDir(t);
  const dbPath = join(dir, 'locked.sqlite');
  const child = startChild('hold', dbPath);
  try {
    await waitForOutput(child, 'ready');
    assert.throws(
      () => openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 }),
      (error: unknown) => error instanceof Error && (error as { code?: string }).code === 'database_process_locked',
    );
  } finally {
    child.kill();
    await waitForExit(child);
  }
  const reopened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 });
  reopened.close();
});

test('forced child crash rolls back uncommitted write and lock can be reacquired', async (t) => {
  const dir = tempDir(t);
  const dbPath = join(dir, 'crash.sqlite');
  const child = startChild('write-crash', dbPath);
  await waitForOutput(child, 'ready-to-crash');
  forceKill(child);
  await waitForExit(child);

  const reopened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 200 });
  try {
    const count = reopened.db.prepare('SELECT COUNT(*) AS count FROM durability_probe').get() as { count: number };
    assert.equal(count.count, 0);
    assert.equal((reopened.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check, 'ok');
  } finally {
    reopened.close();
  }
});

test('committed child-process write survives restart and integrity check', async (t) => {
  const dir = tempDir(t);
  const dbPath = join(dir, 'committed.sqlite');
  const child = startChild('write-commit', dbPath);
  await waitForExit(child);
  assert.equal(child.exitCode, 0);

  const reopened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 200 });
  try {
    const row = reopened.db.prepare('SELECT value FROM durability_probe ORDER BY id DESC LIMIT 1').get() as { value: string };
    assert.equal(row.value, 'committed');
    assert.equal((reopened.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check, 'ok');
  } finally {
    reopened.close();
  }
});

test('busy retry retries only SQLite busy failures within a bounded transaction unit', () => {
  let attempts = 0;
  const busy = Object.assign(new Error('database is locked'), { errcode: 5 });
  const result = withSqliteBusyRetry(() => {
    attempts += 1;
    if (attempts < 3) throw busy;
    return 'committed-unit';
  }, { timeoutMs: 1000, initialDelayMs: 1, maxDelayMs: 2 });
  assert.equal(result, 'committed-unit');
  assert.equal(attempts, 3);

  const logicError = new Error('constraint violation');
  assert.throws(() => withSqliteBusyRetry(() => { throw logicError; }, { timeoutMs: 100 }), /constraint violation/);
});


test('process lock rejects invalid timeout and refuses in-memory production durability claims', (t) => {
  const dir = tempDir(t);
  const dbPath = join(dir, 'main.sqlite');
  for (const timeoutMs of [0, -1, 1.5, 60_001]) {
    assert.throws(() => acquireDatabaseProcessLock(dbPath, { timeoutMs }), /timeout/i);
  }
  assert.throws(() => openDurableKasirDatabase(':memory:'), /memory|file/i);
  const raw = new DatabaseSync(':memory:');
  assert.throws(() => configureDurableSqlite(raw), (error: unknown) => (error as { code?: string }).code === 'durable_pragma_failed');
  raw.close();
});
