import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  configureDurableSqlite,
  checkpointWal,
  isSqliteBusyError,
  openDurableKasirDatabase,
  withSqliteBusyRetry,
} from '../src/db/durability.ts';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { copyBackupToLocalDirectory, createLocalBackup, listBackups, verifyBackupSnapshot } from '../src/backup/service.ts';
import { executeBackupCli } from '../src/backup/cli.ts';
import { executeReminderCli } from '../src/receivable-reminders/cli.ts';

const helperPath = fileURLToPath(new URL('./helpers/backup-durability-child.ts', import.meta.url));

function tempDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `kasir-durability-${label}-`));
}

function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnDurabilityChild(mode: string, dbPath: string, detail?: string): { child: ChildProcess; output: { stdout: string; stderr: string } } {
  const args = [helperPath, mode, dbPath, ...(detail === undefined ? [] : [detail])];
  const child = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  const output = { stdout: '', stderr: '' };
  child.stdout?.on('data', (chunk: Buffer) => { output.stdout += chunk.toString('utf8'); });
  child.stderr?.on('data', (chunk: Buffer) => { output.stderr += chunk.toString('utf8'); });
  return { child, output };
}

async function waitForText(child: ChildProcess, output: { stdout: string; stderr: string }, text: string, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!output.stdout.includes(text)) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`child exited before ${text}: code=${String(child.exitCode)} signal=${String(child.signalCode)} stderr=${output.stderr}`);
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${text}; stdout=${output.stdout} stderr=${output.stderr}`);
    await sleep(10);
  }
}

async function waitForExit(child: ChildProcess, timeoutMs = 5_000): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  const deadline = Date.now() + timeoutMs;
  while (child.exitCode === null && child.signalCode === null) {
    if (Date.now() > deadline) throw new Error('timed out waiting for child exit');
    await sleep(10);
  }
  return { code: child.exitCode, signal: child.signalCode };
}

function forceKill(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGKILL');
  }
}

async function stopHoldChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.stdin?.end();
  try {
    await waitForExit(child, 2_000);
  } catch {
    forceKill(child);
    await waitForExit(child, 2_000);
  }
}

function integrityCheck(db: DatabaseSync): string {
  return String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
}

function collectFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(path));
    else files.push(path);
  }
  return files;
}

function ownerActor(db: DatabaseSync): ActorContext {
  const role = db.prepare('SELECT id FROM auth_roles WHERE key=?').get('owner') as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','owner','active','x','all',1)").run();
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner','backoffice',NULL,'active','h')").run();
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at) VALUES ('s-owner','u-owner','d-owner','t','c',1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')").run();
  return { userId: 'u-owner', username: 'owner', displayName: 'owner', sessionId: 's-owner', deviceId: 'd-owner', deviceType: 'backoffice', locationId: null, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' };
}

function unusedLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createTcpServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close((error) => {
        if (error !== undefined) reject(error);
        else resolve(port);
      });
    });
  });
}

test('durable sqlite file database enforces WAL FULL busy timeout foreign keys and checkpoint', () => {
  const dir = tempDir('pragma');
  const dbPath = join(dir, 'main.sqlite');
  const opened = openDurableKasirDatabase(dbPath);
  try {
    assert.equal((opened.db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode.toLowerCase(), 'wal');
    assert.equal((opened.db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous, 2);
    const busyTimeout = opened.db.prepare('PRAGMA busy_timeout').get() as { timeout?: number; busy_timeout?: number };
    assert.equal(busyTimeout.timeout ?? busyTimeout.busy_timeout, 5_000);
    assert.equal((opened.db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys, 1);
    opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('checkpointed')").run();
    checkpointWal(opened.db, 'TRUNCATE');
    opened.db.exec('PRAGMA synchronous=NORMAL');
    assert.equal(configureDurableSqlite(opened.db).synchronous, 2);
  } finally {
    opened.close();
    cleanup(dir);
  }
});

test('durable open rejects in-memory databases and invalid lock timeouts before touching files', () => {
  assert.throws(() => openDurableKasirDatabase(':memory:'), /memory|file-scoped|file scoped/i);
  const dir = tempDir('invalid-timeout');
  const dbPath = join(dir, 'main.sqlite');
  try {
    for (const timeoutMs of [0, -1, 1.5, 60_001, Number.NaN]) {
      assert.throws(() => openDurableKasirDatabase(dbPath, { lockTimeoutMs: timeoutMs }), /lock timeout/i);
    }
    assert.equal(existsSync(dbPath), false);
    assert.equal(existsSync(`${dbPath}.process-lock.sqlite`), false);
  } finally {
    cleanup(dir);
  }
});

test('clean close is idempotent and leaves truncated or absent wal sidecars', () => {
  const dir = tempDir('close');
  const dbPath = join(dir, 'main.sqlite');
  const opened = openDurableKasirDatabase(dbPath);
  opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
  opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('clean')").run();
  opened.close();
  assert.doesNotThrow(() => opened.close());
  const walPath = `${dbPath}-wal`;
  if (existsSync(walPath)) assert.equal(statSync(walPath).size, 0);
  assert.equal(existsSync(`${dbPath}-journal`), false);
  cleanup(dir);
});

test('clean close releases the process lock while the same process remains alive', () => {
  const dir = tempDir('live-relock');
  const dbPath = join(dir, 'main.sqlite');
  try {
    const first = openDurableKasirDatabase(dbPath);
    first.close();
    const second = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 });
    second.close();
  } finally {
    cleanup(dir);
  }
});

test('checkpoint reports sqlite busy rows fail closed instead of being discarded', () => {
  const dir = tempDir('checkpoint-busy');
  const dbPath = join(dir, 'main.sqlite');
  const opened = openDurableKasirDatabase(dbPath);
  const reader = new DatabaseSync(dbPath);
  try {
    opened.db.exec('PRAGMA busy_timeout=50');
    opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('checkpoint-target')").run();
    reader.exec('BEGIN');
    reader.prepare('SELECT COUNT(*) AS count FROM durable_probe').get();
    assert.throws(() => checkpointWal(opened.db, 'TRUNCATE'), /wal checkpoint.*busy|checkpoint.*incomplete/i);
  } finally {
    if (reader.isTransaction) reader.exec('ROLLBACK');
    reader.close();
    opened.close();
    cleanup(dir);
  }
});

test('checkpoint accepts complete restart frames and rejects non-wal databases fail-closed', () => {
  const dir = tempDir('checkpoint-mode-semantics');
  const walPath = join(dir, 'wal.sqlite');
  const plainPath = join(dir, 'plain.sqlite');
  const opened = openDurableKasirDatabase(walPath);
  const plain = new DatabaseSync(plainPath);
  try {
    opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('restart-target')").run();
    assert.doesNotThrow(() => checkpointWal(opened.db, 'RESTART'));
    for (const mode of ['PASSIVE', 'FULL', 'RESTART', 'TRUNCATE'] as const) {
      assert.throws(() => checkpointWal(plain, mode), /wal checkpoint.*(incomplete|unavailable|failed)/i, mode);
    }
  } finally {
    plain.close();
    opened.close();
    cleanup(dir);
  }
});

test('close surfaces a blocked truncate checkpoint and still releases the process lock', () => {
  const dir = tempDir('close-checkpoint-busy');
  const dbPath = join(dir, 'main.sqlite');
  const opened = openDurableKasirDatabase(dbPath);
  const reader = new DatabaseSync(dbPath);
  try {
    opened.db.exec('PRAGMA busy_timeout=50');
    opened.db.exec('CREATE TABLE durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('close-target')").run();
    reader.exec('BEGIN');
    reader.prepare('SELECT COUNT(*) AS count FROM durable_probe').get();
    assert.throws(() => opened.close(), /wal checkpoint.*busy|checkpoint.*incomplete/i);
    assert.doesNotThrow(() => opened.close());
    const reacquired = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 });
    if (reader.isTransaction) reader.exec('ROLLBACK');
    reader.close();
    reacquired.close();
  } finally {
    if (reader.isOpen && reader.isTransaction) reader.exec('ROLLBACK');
    if (reader.isOpen) reader.close();
    cleanup(dir);
  }
});

test('corrupted process lock database fails closed', () => {
  const dir = tempDir('lock-corrupt');
  const dbPath = join(dir, 'main.sqlite');
  try {
    writeFileSync(`${dbPath}.process-lock.sqlite`, 'not a sqlite database');
    assert.throws(() => openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 }), /process lock|corrupt|not a database/i);
    assert.equal(existsSync(dbPath), false);
  } finally {
    cleanup(dir);
  }
});

test('real child process holds database process lock and clean exit permits reacquisition', async () => {
  const dir = tempDir('process-lock');
  const dbPath = join(dir, 'main.sqlite');
  const first = spawnDurabilityChild('hold', dbPath);
  try {
    await waitForText(first.child, first.output, 'ready');
    assert.throws(() => openDurableKasirDatabase(dbPath, { lockTimeoutMs: 100 }), /database_process_locked/);
    await stopHoldChild(first.child);
    const reopened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 500 });
    reopened.close();
  } finally {
    await stopHoldChild(first.child);
    cleanup(dir);
  }
});

test('two real child processes cannot both hold the process lock', async () => {
  const dir = tempDir('two-holders');
  const dbPath = join(dir, 'main.sqlite');
  const first = spawnDurabilityChild('hold', dbPath);
  let second: { child: ChildProcess; output: { stdout: string; stderr: string } } | undefined;
  try {
    await waitForText(first.child, first.output, 'ready');
    second = spawnDurabilityChild('hold', dbPath, '100');
    const exited = await waitForExit(second.child, 3_000);
    assert.notEqual(exited.code, 0);
    assert.match(second.output.stderr, /database_process_locked|process lock/i);
  } finally {
    if (second !== undefined && second.child.exitCode === null && second.child.signalCode === null) forceKill(second.child);
    await stopHoldChild(first.child);
    cleanup(dir);
  }
});

test('committed child-process write survives restart and integrity check passes', async () => {
  const dir = tempDir('commit');
  const dbPath = join(dir, 'main.sqlite');
  const writer = spawnDurabilityChild('write-commit', dbPath);
  try {
    await waitForText(writer.child, writer.output, 'rowId');
    const exited = await waitForExit(writer.child);
    assert.equal(exited.code, 0, writer.output.stderr);
    const opened = openDurableKasirDatabase(dbPath);
    try {
      const row = opened.db.prepare("SELECT value FROM durable_probe WHERE value='committed'").get() as { value: string } | undefined;
      assert.equal(row?.value, 'committed');
      assert.equal(integrityCheck(opened.db), 'ok');
    } finally {
      opened.close();
    }
  } finally {
    if (writer.child.exitCode === null && writer.child.signalCode === null) forceKill(writer.child);
    cleanup(dir);
  }
});

test('force-killed child process preserves an already committed row and lock can be reacquired', async () => {
  const dir = tempDir('committed-crash');
  const dbPath = join(dir, 'main.sqlite');
  const crashed = spawnDurabilityChild('write-commit-crash', dbPath);
  try {
    await waitForText(crashed.child, crashed.output, 'committed-ready-to-crash');
    forceKill(crashed.child);
    await waitForExit(crashed.child);
    const opened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 1_000 });
    try {
      assert.equal(integrityCheck(opened.db), 'ok');
      const row = opened.db.prepare("SELECT value FROM durable_probe WHERE value='committed-crash'").get() as { value: string } | undefined;
      assert.equal(row?.value, 'committed-crash');
    } finally {
      opened.close();
    }
    const reacquired = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 500 });
    reacquired.close();
  } finally {
    if (crashed.child.exitCode === null && crashed.child.signalCode === null) forceKill(crashed.child);
    cleanup(dir);
  }
});

test('force-killed child process rolls back uncommitted row and lock can be reacquired', async () => {
  const dir = tempDir('crash');
  const dbPath = join(dir, 'main.sqlite');
  const crashed = spawnDurabilityChild('write-crash', dbPath);
  try {
    await waitForText(crashed.child, crashed.output, 'ready-to-crash');
    forceKill(crashed.child);
    await waitForExit(crashed.child);
    const opened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 1_000 });
    try {
      assert.equal(integrityCheck(opened.db), 'ok');
      const count = (opened.db.prepare("SELECT COUNT(*) AS count FROM durable_probe WHERE value='uncommitted'").get() as { count: number }).count;
      assert.equal(count, 0);
      checkpointWal(opened.db, 'TRUNCATE');
    } finally {
      opened.close();
    }
    const reacquired = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 500 });
    reacquired.close();
  } finally {
    if (crashed.child.exitCode === null && crashed.child.signalCode === null) forceKill(crashed.child);
    cleanup(dir);
  }
});

test('sqlite busy classification includes extended busy and locked result codes', () => {
  for (const errcode of [5, 6, 261, 262, 517, 518, 773]) {
    assert.equal(isSqliteBusyError({ errcode, message: 'sqlite extended result' }), true, `errcode ${errcode}`);
  }
  assert.equal(isSqliteBusyError({ message: 'database table is locked' }), true);
  assert.equal(isSqliteBusyError({ errcode: 19, message: 'constraint failed' }), false);
});

test('busy retry timeout uses a monotonic clock rather than operator-adjusted wall time', async () => {
  const durabilityUrl = new URL('../src/db/durability.ts', import.meta.url).href;
  const workerSource = `
    performance.now = (() => { let now = 0; return () => { now += 100; return now; }; })();
    Date.now = () => 0;
    Promise.all([import('node:worker_threads'), import(${JSON.stringify(durabilityUrl)})]).then(([{ parentPort }, { withSqliteBusyRetry }]) => {
      try {
        withSqliteBusyRetry(() => {
          const error = new Error('database is locked');
          error.errcode = 5;
          throw error;
        }, { timeoutMs: 50, initialDelayMs: 1, maxDelayMs: 1 });
        parentPort.postMessage('returned');
      } catch {
        parentPort.postMessage('threw');
      }
    });
  `;
  const worker = new Worker(workerSource, { eval: true });
  const outcome = await new Promise<string>((resolve) => {
    const timeout = setTimeout(() => resolve('timeout'), 1_000);
    worker.once('message', (message: string) => {
      clearTimeout(timeout);
      resolve(message);
    });
    worker.once('error', () => {
      clearTimeout(timeout);
      resolve('worker-error');
    });
  });
  await worker.terminate();
  assert.equal(outcome, 'threw');
});

test('busy retry survives a real concurrent writer and never retries non-busy errors', async () => {
  const dir = tempDir('busy-retry');
  const dbPath = join(dir, 'main.sqlite');
  const holder = spawnDurabilityChild('hold-write-then-commit', dbPath, '150');
  try {
    await waitForText(holder.child, holder.output, 'write-lock-held');
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout = 0');
      withSqliteBusyRetry(() => {
        db.prepare("INSERT INTO retry_probe(value) VALUES ('parent')").run();
      }, { timeoutMs: 2_000, initialDelayMs: 10, maxDelayMs: 40 });
      const values = db.prepare('SELECT value FROM retry_probe ORDER BY id').all() as Array<{ value: string }>;
      assert.deepEqual(values.map((row) => row.value), ['child', 'parent']);
    } finally {
      db.close();
    }
    const exited = await waitForExit(holder.child);
    assert.equal(exited.code, 0, holder.output.stderr);

    let attempts = 0;
    assert.throws(() => withSqliteBusyRetry(() => {
      attempts += 1;
      throw new Error('constraint violation');
    }, { timeoutMs: 100 }), /constraint violation/);
    assert.equal(attempts, 1);

    const busy = new Error('database is locked');
    let thrown: unknown;
    attempts = 0;
    try {
      withSqliteBusyRetry(() => {
        attempts += 1;
        throw busy;
      }, { timeoutMs: 30, initialDelayMs: 5, maxDelayMs: 5 });
    } catch (error) {
      thrown = error;
    }
    assert.equal(thrown, busy);
    assert.ok(attempts > 1);
    assert.equal(isSqliteBusyError(new Error('UNIQUE constraint failed')), false);
    assert.equal(isSqliteBusyError(busy), true);
  } finally {
    if (holder.child.exitCode === null && holder.child.signalCode === null) forceKill(holder.child);
    cleanup(dir);
  }
});

test('backup copy artifacts exclude sqlite sidecars and process lock databases', () => {
  const dir = tempDir('backup-artifacts');
  const dbPath = join(dir, 'main.sqlite');
  const backupRoot = join(dir, 'backup-root');
  const copyRoot = join(dir, 'copy-root');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(copyRoot, { recursive: true });
  const opened = openDurableKasirDatabase(dbPath);
  try {
    applyMigrations(opened.db);
    seedIdentityRoles(opened.db);
    const owner = ownerActor(opened.db);
    const backup = createLocalBackup(opened.db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    writeFileSync(`${backup.snapshotPath}-wal`, 'sidecar must not be copied');
    writeFileSync(`${backup.snapshotPath}-shm`, 'sidecar must not be copied');
    writeFileSync(`${backup.snapshotPath}-journal`, 'sidecar must not be copied');
    writeFileSync(`${backup.snapshotPath}.process-lock.sqlite`, 'lock artifact must not be copied');
    copyBackupToLocalDirectory(opened.db, owner, backup.id, { destinationRoot: copyRoot });
    for (const file of collectFiles(copyRoot)) {
      const name = basename(file);
      assert.equal(name.endsWith('-wal'), false, name);
      assert.equal(name.endsWith('-shm'), false, name);
      assert.equal(name.endsWith('-journal'), false, name);
      assert.equal(name.includes('process-lock'), false, name);
    }
    assert.equal(collectFiles(copyRoot).filter((file) => file.endsWith('.sqlite')).length, 1);
    assert.equal(collectFiles(copyRoot).filter((file) => file.endsWith('.manifest.json')).length, 1);
  } finally {
    opened.close();
    cleanup(dir);
  }
});


test('backup copy refuses inventory paths that name sqlite sidecars or process lock files', () => {
  const dir = tempDir('backup-sidecar-refusal');
  const dbPath = join(dir, 'main.sqlite');
  const backupRoot = join(dir, 'backup-root');
  const copyRoot = join(dir, 'copy-root');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(copyRoot, { recursive: true });
  const opened = openDurableKasirDatabase(dbPath);
  try {
    applyMigrations(opened.db);
    seedIdentityRoles(opened.db);
    const owner = ownerActor(opened.db);
    const backup = createLocalBackup(opened.db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    for (const suffix of ['-wal', '-shm', '-journal', '.process-lock.sqlite']) {
      const sidecarPath = `${backup.snapshotPath}${suffix}`;
      copyFileSync(backup.snapshotPath, sidecarPath);
      copyFileSync(backup.manifestPath, `${sidecarPath}.manifest.json`);
      opened.db.prepare('UPDATE backup_inventory SET snapshot_path=?, manifest_path=? WHERE id=?').run(sidecarPath, `${sidecarPath}.manifest.json`, backup.id);
      assert.throws(
        () => copyBackupToLocalDirectory(opened.db, owner, backup.id, { destinationRoot: copyRoot }),
        /sqlite sidecar|process-lock|sidecar artifact/i,
        suffix,
      );
    }
  } finally {
    opened.close();
    cleanup(dir);
  }
});

test('backup copy refuses canonical symlink targets that are sqlite sidecars', () => {
  const dir = tempDir('backup-sidecar-canonical');
  const dbPath = join(dir, 'main.sqlite');
  const backupRoot = join(dir, 'backup-root');
  const copyRoot = join(dir, 'copy-root');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(copyRoot, { recursive: true });
  const opened = openDurableKasirDatabase(dbPath);
  try {
    applyMigrations(opened.db);
    seedIdentityRoles(opened.db);
    const owner = ownerActor(opened.db);
    const backup = createLocalBackup(opened.db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    const sidecarSnapshot = `${backup.snapshotPath}-wal`;
    const sidecarManifest = `${backup.manifestPath}-wal`;
    copyFileSync(backup.snapshotPath, sidecarSnapshot);
    copyFileSync(backup.manifestPath, sidecarManifest);
    const snapshotAlias = join(dir, 'benign-snapshot.sqlite');
    const manifestAlias = join(dir, 'benign-manifest.json');
    symlinkSync(sidecarSnapshot, snapshotAlias, 'file');
    symlinkSync(sidecarManifest, manifestAlias, 'file');
    opened.db.prepare('UPDATE backup_inventory SET snapshot_path=?, manifest_path=? WHERE id=?').run(snapshotAlias, manifestAlias, backup.id);
    assert.throws(
      () => copyBackupToLocalDirectory(opened.db, owner, backup.id, { destinationRoot: copyRoot }),
      /sqlite sidecar|process-lock|sidecar artifact/i,
    );
  } finally {
    opened.close();
    cleanup(dir);
  }
});

test('backup verification evidence transaction retries a real bounded busy writer', async () => {
  const dir = tempDir('backup-busy');
  const dbPath = join(dir, 'main.sqlite');
  const backupRoot = join(dir, 'backup-root');
  mkdirSync(backupRoot, { recursive: true });
  const opened = openDurableKasirDatabase(dbPath);
  let holder: { child: ChildProcess; output: { stdout: string; stderr: string } } | undefined;
  try {
    applyMigrations(opened.db);
    seedIdentityRoles(opened.db);
    const owner = ownerActor(opened.db);
    const backup = createLocalBackup(opened.db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    const before = (opened.db.prepare('SELECT COUNT(*) AS count FROM backup_verifications').get() as { count: number }).count;
    holder = spawnDurabilityChild('hold-write-then-commit', dbPath, '400');
    await waitForText(holder.child, holder.output, 'write-lock-held');
    opened.db.exec('PRAGMA busy_timeout=50');
    const verification = verifyBackupSnapshot(opened.db, owner, backup.id);
    assert.equal(verification.result, 'pass');
    const after = (opened.db.prepare('SELECT COUNT(*) AS count FROM backup_verifications').get() as { count: number }).count;
    assert.equal(after, before + 1);
    const exited = await waitForExit(holder.child, 3_000);
    assert.equal(exited.code, 0, holder.output.stderr);
  } finally {
    opened.close();
    if (holder !== undefined && holder.child.exitCode === null && holder.child.signalCode === null) forceKill(holder.child);
    cleanup(dir);
  }
});


test('backup audit evidence outside an explicit service transaction retries a bounded busy writer', async () => {
  const dir = tempDir('backup-audit-busy');
  const dbPath = join(dir, 'main.sqlite');
  const opened = openDurableKasirDatabase(dbPath);
  let holder: { child: ChildProcess; output: { stdout: string; stderr: string } } | undefined;
  try {
    applyMigrations(opened.db);
    seedIdentityRoles(opened.db);
    const owner = ownerActor(opened.db);
    holder = spawnDurabilityChild('hold-write-then-commit', dbPath, '400');
    await waitForText(holder.child, holder.output, 'write-lock-held');
    opened.db.exec('PRAGMA busy_timeout=50');
    assert.deepEqual(listBackups(opened.db, owner), []);
    const auditCount = (opened.db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.read' AND outcome='success'").get() as { count: number }).count;
    assert.equal(auditCount, 1);
    const exited = await waitForExit(holder.child, 3_000);
    assert.equal(exited.code, 0, holder.output.stderr);
  } finally {
    opened.close();
    if (holder !== undefined && holder.child.exitCode === null && holder.child.signalCode === null) forceKill(holder.child);
    cleanup(dir);
  }
});


test('backup creation retries lazy installation identity writes across a bounded busy writer', async () => {
  const dir = tempDir('backup-create-busy');
  const dbPath = join(dir, 'main.sqlite');
  const backupRoot = join(dir, 'backup-root');
  mkdirSync(backupRoot, { recursive: true });
  const opened = openDurableKasirDatabase(dbPath);
  let holder: { child: ChildProcess; output: { stdout: string; stderr: string } } | undefined;
  try {
    applyMigrations(opened.db);
    seedIdentityRoles(opened.db);
    const owner = ownerActor(opened.db);
    holder = spawnDurabilityChild('hold-write-then-commit', dbPath, '400');
    await waitForText(holder.child, holder.output, 'write-lock-held');
    opened.db.exec('PRAGMA busy_timeout=50');
    const backup = createLocalBackup(opened.db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-test' });
    assert.ok(existsSync(backup.snapshotPath));
    assert.equal((opened.db.prepare('SELECT COUNT(*) AS count FROM installation_identity').get() as { count: number }).count, 1);
    const exited = await waitForExit(holder.child, 3_000);
    assert.equal(exited.code, 0, holder.output.stderr);
  } finally {
    opened.close();
    if (holder !== undefined && holder.child.exitCode === null && holder.child.signalCode === null) forceKill(holder.child);
    cleanup(dir);
  }
});

test('migration application retries a bounded busy outer transaction and preserves committed work', async () => {
  const dir = tempDir('migration-busy');
  const dbPath = join(dir, 'main.sqlite');
  const holder = spawnDurabilityChild('hold-write-then-commit', dbPath, '2000');
  const opened = openDurableKasirDatabase(dbPath);
  try {
    await waitForText(holder.child, holder.output, 'write-lock-held');
    applyMigrations(opened.db);
    assert.equal((opened.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 19);
    const busyTimeout = opened.db.prepare('PRAGMA busy_timeout').get() as { timeout?: number; busy_timeout?: number };
    assert.equal(busyTimeout.timeout ?? busyTimeout.busy_timeout, 5_000);
    assert.equal(integrityCheck(opened.db), 'ok');
    const exited = await waitForExit(holder.child, 5_000);
    assert.equal(exited.code, 0, holder.output.stderr);
    assert.ok((opened.db.prepare("SELECT COUNT(*) AS count FROM retry_probe WHERE value='child'").get() as { count: number }).count === 1);
  } finally {
    opened.close();
    if (holder.child.exitCode === null && holder.child.signalCode === null) forceKill(holder.child);
    cleanup(dir);
  }
});

test('file-backed backup and reminder CLI entry points fail closed while the process lock is held', async () => {
  const dir = tempDir('cli-lock');
  const dbPath = join(dir, 'main.sqlite');
  const holder = spawnDurabilityChild('hold', dbPath);
  try {
    await waitForText(holder.child, holder.output, 'ready');
    assert.throws(
      () => executeBackupCli(['list', '--db', dbPath, '--username', 'owner']),
      /database_process_locked/,
    );
    await assert.rejects(
      () => executeReminderCli(['--daily', '--db', dbPath]),
      /database_process_locked/,
    );
  } finally {
    await stopHoldChild(holder.child);
    cleanup(dir);
  }
});

test('server startup exits fail-closed while the file-backed database process lock is held', async () => {
  const dir = tempDir('server-lock');
  const dbPath = join(dir, 'main.sqlite');
  const holder = spawnDurabilityChild('hold', dbPath);
  const serverPath = fileURLToPath(new URL('../src/server/index.ts', import.meta.url));
  let server: ChildProcess | undefined;
  const output = { stdout: '', stderr: '' };
  try {
    await waitForText(holder.child, holder.output, 'ready');
    server = spawn(process.execPath, [serverPath], {
      env: { ...process.env, KASIR_DB: dbPath, PORT: '46879', KASIR_HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout?.on('data', (chunk: Buffer) => { output.stdout += chunk.toString('utf8'); });
    server.stderr?.on('data', (chunk: Buffer) => { output.stderr += chunk.toString('utf8'); });
    const exited = await waitForExit(server, 8_000);
    assert.notEqual(exited.code, 0);
    assert.match(output.stderr, /database_process_locked/);
  } finally {
    if (server !== undefined && server.exitCode === null && server.signalCode === null) forceKill(server);
    await stopHoldChild(holder.child);
    cleanup(dir);
  }
});

test('server bind failure is handled fail-closed rather than as an unhandled error event', async () => {
  const dir = tempDir('server-bind-error');
  const dbPath = join(dir, 'main.sqlite');
  const serverPath = fileURLToPath(new URL('../src/server/index.ts', import.meta.url));
  const blocker = createTcpServer();
  const port = await unusedLoopbackPort();
  await new Promise<void>((resolve, reject) => {
    blocker.once('error', reject);
    blocker.listen(port, '127.0.0.1', () => resolve());
  });
  const output = { stdout: '', stderr: '' };
  let server: ChildProcess | undefined;
  try {
    server = spawn(process.execPath, [serverPath], {
      env: { ...process.env, KASIR_DB: dbPath, PORT: String(port), KASIR_HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout?.on('data', (chunk: Buffer) => { output.stdout += chunk.toString('utf8'); });
    server.stderr?.on('data', (chunk: Buffer) => { output.stderr += chunk.toString('utf8'); });
    const exited = await waitForExit(server, 8_000);
    assert.notEqual(exited.code, 0);
    assert.doesNotMatch(output.stderr, /Unhandled 'error' event/);
    const reacquired = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 500 });
    reacquired.close();
  } finally {
    if (server !== undefined && server.exitCode === null && server.signalCode === null) forceKill(server);
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
    cleanup(dir);
  }
});

test('server shutdown forcibly bounds an incomplete active request and unrelated live handle then closes the durable database', async () => {
  const dir = tempDir('server-forced-shutdown');
  const dbPath = join(dir, 'main.sqlite');
  const port = await unusedLoopbackPort();
  const child = spawnDurabilityChild('server-shutdown-forced', dbPath, String(port));
  try {
    const exited = await waitForExit(child.child, 10_000);
    assert.equal(exited.code, 0, `stdout=${child.output.stdout} stderr=${child.output.stderr}`);
    const reacquired = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 500 });
    try {
      assert.equal(integrityCheck(reacquired.db), 'ok');
    } finally {
      reacquired.close();
    }
  } finally {
    if (child.child.exitCode === null && child.child.signalCode === null) forceKill(child.child);
    cleanup(dir);
  }
});
