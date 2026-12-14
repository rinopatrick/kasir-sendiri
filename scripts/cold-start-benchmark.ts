import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const iterations = Math.max(1, Number(process.argv[2] ?? 7));
const outputPath = process.argv[3] ?? 'artifacts/cold-start-benchmark/latest.json';
const OWNER_PASSWORD = 'cold start benchmark owner password';
const DEVICE_SECRET = randomBytes(32).toString('base64url');

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

function distribution(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    iterations: samples.length,
    minMs: sorted[0],
    p50Ms: percentile(samples, 50),
    p95Ms: percentile(samples, 95),
    maxMs: sorted[sorted.length - 1],
    meanMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
  };
}

function buildFixture(root: string): string {
  mkdirSync(root, { recursive: true });
  const databasePath = join(root, 'kasir-sendiri.sqlite');
  const handle = openDurableKasirDatabase(databasePath);
  const db: DatabaseSync = handle.db;
  try {
    applyMigrations(db);
    ensureDevSeed(db);
    seedIdentityRoles(db);
    const ownerRole = db.prepare(`SELECT id FROM auth_roles WHERE key = 'owner' AND active = 1`).get() as { id: string };
    const nowIso = new Date().toISOString();
    const userId = `usr_${randomUUID()}`;
    const deviceId = `dev_${randomUUID()}`;
    db.prepare(`
      INSERT INTO auth_users(
        id, username, display_name, status, password_verifier, pin_enabled,
        must_change_password, location_scope_mode, auth_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1, ?, ?)
    `).run(userId, 'owner', 'Cold Start Owner', hashPassword(OWNER_PASSWORD), nowIso, nowIso);
    db.prepare(`
      INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by, enrolled_at)
      VALUES (?, ?, 'counter', 1, 'active', ?, ?, ?)
    `).run(deviceId, 'cold start counter', sha256Hex(DEVICE_SECRET), userId, nowIso);
    db.prepare(`INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)`)
      .run(userId, ownerRole.id, userId, nowIso);
    const insertMovement = db.prepare(`
      INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, actor_id, unit_cost)
      VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let index = 0; index < 40; index += 1) {
      const purchase = index % 4 === 0;
      insertMovement.run(
        purchase ? 'purchase' : 'sale',
        purchase ? 10 : -1,
        purchase ? null : 1,
        purchase ? 1 : null,
        `cold-ref-${index}`,
        deviceId,
        `cold-movement-${index}`,
        userId,
        purchase ? 8000 : null,
      );
    }
  } finally {
    handle.close();
  }
  return databasePath;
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

async function waitForServer(child: ChildProcess, output: { text: string }): Promise<number> {
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start: ${output.text}`)), 15_000);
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

async function requestJson(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const started = performance.now();
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const elapsedMs = performance.now() - started;
  let json: unknown = null;
  try { json = text.length === 0 ? null : JSON.parse(text); } catch { json = { parseError: text.slice(0, 200) }; }
  return { status: response.status, json, headers: response.headers, elapsedMs, bytes: text.length };
}

function sessionCookies(headers: Headers): string {
  const values = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  if (values.length === 0) throw new Error('login did not return session cookies');
  return values.map((cookie) => cookie.split(';')[0]).join('; ');
}

interface RunResult {
  iteration: number;
  spawnToListenMs: number;
  loginMs: number;
  firstKartuMs: number;
  secondKartuMs: number;
  firstKartuBytes: number;
}

async function runColdBoot(iteration: number, fixtureDatabase: string, workspace: string): Promise<RunResult> {
  const root = join(workspace, `boot-${iteration}`);
  mkdirSync(root, { recursive: true });
  copyFileSync(fixtureDatabase, join(root, 'kasir-sendiri.sqlite'));
  const port = 24000 + Math.floor(Math.random() * 9000);
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, KASIR_DATA_ROOT: root, PORT: String(port), KASIR_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = { text: '' };
  try {
    const spawnStarted = performance.now();
    const boundPort = await waitForServer(child, output);
    const spawnToListenMs = performance.now() - spawnStarted;
    const login = await requestJson(boundPort, 'POST', '/api/auth/login', {
      username: 'owner',
      password: OWNER_PASSWORD,
    }, { cookie: `ks_device=${DEVICE_SECRET}` });
    if (login.status !== 200) throw new Error(`login failed ${login.status}: ${JSON.stringify(login.json)}`);
    const authHeaders = { cookie: sessionCookies(login.headers) };
    const first = await requestJson(boundPort, 'GET', '/api/items/1/movements?view=kartu-stok&locationId=1', undefined, authHeaders);
    if (first.status !== 200) throw new Error(`first kartu failed ${first.status}: ${JSON.stringify(first.json)}`);
    const second = await requestJson(boundPort, 'GET', '/api/items/1/movements?view=kartu-stok&locationId=1', undefined, authHeaders);
    if (second.status !== 200) throw new Error(`second kartu failed ${second.status}: ${JSON.stringify(second.json)}`);
    return {
      iteration,
      spawnToListenMs,
      loginMs: login.elapsedMs,
      firstKartuMs: first.elapsedMs,
      secondKartuMs: second.elapsedMs,
      firstKartuBytes: first.bytes,
    };
  } finally {
    await stopServer(child);
  }
}

const workspace = mkdtempSync(join(tmpdir(), 'kasir-cold-start-bench-'));
try {
  const fixtureDatabase = buildFixture(join(workspace, 'fixture'));
  const runs: RunResult[] = [];
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    runs.push(await runColdBoot(iteration, fixtureDatabase, workspace));
  }
  const report = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    iterations,
    fixture: { movements: 40, itemId: 1, locationId: 1, note: 'fresh OS process per boot; login precedes kartu stok like a real morning operator flow' },
    aggregate: {
      spawnToListen: distribution(runs.map((run) => run.spawnToListenMs)),
      login: distribution(runs.map((run) => run.loginMs)),
      firstKartu: distribution(runs.map((run) => run.firstKartuMs)),
      secondKartu: distribution(runs.map((run) => run.secondKartuMs)),
    },
    runs,
  };
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  const row = (label: string, value: ReturnType<typeof distribution>) => `${label.padEnd(16)} p50=${value.p50Ms.toFixed(3)}ms min=${value.minMs.toFixed(3)}ms p95=${value.p95Ms.toFixed(3)}ms`;
  console.log(row('boot', report.aggregate.spawnToListen));
  console.log(row('login', report.aggregate.login));
  console.log(row('first kartu', report.aggregate.firstKartu));
  console.log(row('second kartu', report.aggregate.secondKartu));
  console.log(`wrote ${outputPath}`);
} finally {
  rmSync(workspace, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}
