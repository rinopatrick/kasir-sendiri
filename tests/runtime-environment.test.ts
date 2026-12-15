import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from '../src/db/schema.ts';
import {
  assertSupportedNodeRuntime,
  prepareApplicationRuntime,
  resolveDataRoot,
} from '../src/runtime/environment.ts';

function tempDir(t: test.TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-runtime-environment-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

test('Node runtime gate accepts pinned supported major and rejects unsupported versions in Indonesian', () => {
  assert.doesNotThrow(() => assertSupportedNodeRuntime('v26.0.0'));
  assert.doesNotThrow(() => assertSupportedNodeRuntime('v26.12.1'));
  for (const version of ['v25.9.0', 'v22.14.0', 'v27.0.0', 'not-a-version']) {
    assert.throws(
      () => assertSupportedNodeRuntime(version),
      (error: unknown) => error instanceof Error
        && (error as { code?: string }).code === 'unsupported_node_runtime'
        && /Node\.js 26/.test(error.message)
        && /node:sqlite/.test(error.message),
    );
  }
});

test('data root resolution uses explicit root or documented platform-local root, never repository artifacts fallback', () => {
  const explicit = resolveDataRoot({ env: { KASIR_DATA_ROOT: 'D:\\KasirData' }, homeDir: 'C:\\Users\\kasir', platform: 'win32' });
  assert.equal(explicit.source, 'environment');
  assert.equal(explicit.root, 'D:\\KasirData');

  const platformDefault = resolveDataRoot({ env: {}, homeDir: '/home/kasir', platform: 'linux' });
  assert.equal(platformDefault.source, 'platform-default');
  assert.equal(platformDefault.root, '/home/kasir/.local/share/kasirsendiri');
  assert.equal(platformDefault.root.includes('artifacts'), false);

  assert.throws(
    () => resolveDataRoot({ env: { KASIR_DATA_ROOT: 'relative/data' }, homeDir: '/home/kasir', platform: 'linux' }),
    /eksplisit|absolute|absolut/i,
  );
  assert.throws(
    () => resolveDataRoot({ env: { KASIR_DATA_ROOT: '/' }, homeDir: '/home/kasir', platform: 'linux' }),
    /filesystem root|akar filesystem|tidak aman/i,
  );
  for (const windowsRoot of ['C:\\', 'C:/']) {
    assert.throws(
      () => resolveDataRoot({ env: { KASIR_DATA_ROOT: windowsRoot }, homeDir: 'C:\\Users\\kasir', platform: 'win32' }),
      /filesystem root|akar filesystem|tidak aman/i,
    );
  }
});


test('data root platform defaults normalize separators for Linux-style and Windows-style homes', () => {
  const linux = resolveDataRoot({ env: {}, homeDir: '/', platform: 'linux' });
  assert.equal(linux.root, '/.local/share/kasirsendiri');

  const windows = resolveDataRoot({ env: {}, homeDir: 'C:\\Users\\kasir\\', platform: 'win32' });
  assert.equal(windows.root, 'C:\\Users\\kasir\\AppData\\Local\\KasirSendiri');
});

test('first-run startup initializes explicit data root, verifies schema and WAL FULL posture, and closes idempotently', (t) => {
  const root = join(tempDir(t), 'data');
  const runtime = prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: root }, nodeVersion: 'v26.12.1' });
  try {
    assert.equal(runtime.firstRun, true);
    assert.equal(runtime.dataRoot, root);
    assert.equal((runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, SCHEMA_VERSION);
    assert.equal((runtime.db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode.toLowerCase(), 'wal');
    assert.equal((runtime.db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous, 2);
  } finally {
    runtime.close();
    runtime.close();
  }

  const second = prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: root }, nodeVersion: 'v26.12.1' });
  assert.equal(second.firstRun, false);
  second.close();
});

test('legacy KASIR_DB remains explicit while combining it with KASIR_DATA_ROOT is ambiguous fail-closed', (t) => {
  const root = join(tempDir(t), 'legacy');
  const dbPath = join(root, 'operator-copy.db');
  const runtime = prepareApplicationRuntime({ env: { KASIR_DB: dbPath }, nodeVersion: 'v26.12.1' });
  assert.equal(runtime.databasePath, dbPath);
  assert.equal(runtime.dataRoot, root);
  assert.equal(runtime.dataRootSource, 'legacy-database-path');
  runtime.close();

  assert.throws(
    () => prepareApplicationRuntime({ env: { KASIR_DB: dbPath, KASIR_DATA_ROOT: root }, nodeVersion: 'v26.12.1' }),
    /tidak boleh dipakai bersamaan|ambigu/i,
  );
});


test('data root symlink or reparse indirection is rejected before first-run writes', (t) => {
  const target = tempDir(t);
  const parent = tempDir(t);
  const link = join(parent, 'linked-data-root');
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(
    () => prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: link }, nodeVersion: 'v26.12.1' }),
    /symlink|reparse|indirection/i,
  );
});


test('runtime startup fail-closed Indonesian messages cover lock conflict, newer schema, and unsafe first-run sidecars', (t) => {
  const root = join(tempDir(t), 'data');
  const first = prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: root }, nodeVersion: 'v26.12.1' });
  try {
    assert.throws(
      () => prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: root }, nodeVersion: 'v26.12.1', lockTimeoutMs: 100 }),
      /Sudah ada proses KasirSendiri/,
    );
  } finally {
    first.close();
  }

  const newerRoot = join(tempDir(t), 'newer');
  mkdirSync(newerRoot, { recursive: true });
  const newerDb = join(newerRoot, 'kasir-sendiri.sqlite');
  const setup = new DatabaseSync(newerDb);
  setup.exec('PRAGMA user_version = 99');
  setup.close();
  assert.throws(
    () => prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: newerRoot }, nodeVersion: 'v26.12.1' }),
    /schema database lebih baru/i,
  );

  const unsafeRoot = join(tempDir(t), 'unsafe');
  mkdirSync(unsafeRoot, { recursive: true });
  writeFileSync(join(unsafeRoot, 'kasir-sendiri.sqlite-wal'), 'orphaned');
  assert.throws(
    () => prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: unsafeRoot }, nodeVersion: 'v26.12.1' }),
    /sidecar|tidak aman/i,
  );
});
