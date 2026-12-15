import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { request, type IncomingHttpHeaders } from 'node:http';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';
import { hashPassword } from '../src/identity/credentials.ts';

const OWNER_PASSWORD = 'server smoke owner password';
const DEVICE_SECRET = 'server-smoke-device-secret';

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-em-server-smoke-'));
}

function buildRetiredChain(root: string): string {
  mkdirSync(root, { recursive: true });
  const databasePath = join(root, 'kasir-sendiri.sqlite');
  const handle = openDurableKasirDatabase(databasePath);
  const db = handle.db;
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'server-smoke-install', 'server-smoke', 7500);
    const activation = activateEm9(db, 'server-smoke-install', 'server-smoke', 7503, chain.em8ReportHash);
    retireEm10(db, 'server-smoke-install', 'server-smoke', 7504, activation.checksum);
    seedIdentityActor(db, { userId: 'server-smoke-owner', roleKey: 'owner' });
    db.prepare('UPDATE auth_users SET password_verifier=? WHERE id=?').run(hashPassword(OWNER_PASSWORD), 'server-smoke-owner');
    db.prepare('UPDATE auth_devices SET secret_hash=? WHERE id=?').run(createHash('sha256').update(DEVICE_SECRET, 'utf8').digest('hex'), 'server-smoke-owner-device');
    assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 905);
    return databasePath;
  } finally {
    handle.close();
  }
}

function call(port: number, method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...extraHeaders } }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject); req.end(payload);
  });
}

async function waitForServer(child: ChildProcess, output: { text: string }): Promise<number> {
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start: ${output.text}`)), 60_000);
    child.stdout?.on('data', (chunk) => {
      output.text += String(chunk);
      const match = output.text.match(/listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.stderr?.on('data', (chunk) => { output.text += String(chunk); });
    child.once('exit', (code) => reject(new Error(`server exited ${String(code)} before listening: ${output.text}`)));
  });
}

async function stopServer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 3000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
  });
}

test('production server entrypoint boots a retired EM-10 database and serves exact POS open-sale-close smoke', async (t) => {
  const root = tempDir();
  buildRetiredChain(root);
  const port = 24000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, KASIR_DATA_ROOT: root, PORT: String(port), KASIR_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    await stopServer(child);
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const output = { text: '' };
  const boundPort = await waitForServer(child, output);

  const login = await call(boundPort, 'POST', '/api/auth/login', { username: 'server-smoke-owner', password: OWNER_PASSWORD }, { cookie: `ks_device=${DEVICE_SECRET}` });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  const cookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  const auth = { cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '), 'x-csrf-token': login.json.csrfToken };

  const opened = await call(boundPort, 'POST', '/api/drawer/open', { locationId: 1, openingFloatMinor: '10000000', idempotencyKey: 'server-smoke-open' }, auth);
  assert.equal(opened.status, 201, JSON.stringify(opened.json));
  assert.equal(opened.json.openingFloatMinor, '10000000');

  const sale = await call(boundPort, 'POST', '/api/sales', {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'server-smoke-sale',
    lines: [{ itemId: 1, qtyExact: '0.25', unitPriceMinor: '1500000' }],
    payments: [{ channelCode: 'cash', amountMinor: '375000' }],
  }, auth);
  assert.equal(sale.status, 201, JSON.stringify(sale.json));
  assert.equal(sale.json.totalMinor, '375000');
  assert.equal(sale.json.totalTenderedMinor, '375000');
  assert.equal(sale.json.changeMinor, '0');

  const closed = await call(boundPort, 'POST', '/api/drawer/close', { sessionId: opened.json.sessionId, countedCashMinor: '10375000', idempotencyKey: 'server-smoke-close' }, auth);
  assert.equal(closed.status, 201, JSON.stringify(closed.json));
  assert.equal(closed.json.expectedCashMinor, '10375000');
  assert.equal(closed.json.countedCashMinor, '10375000');
  assert.equal(closed.json.differenceMinor, '0');
});
