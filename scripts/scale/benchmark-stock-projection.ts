import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { STOCK_BALANCE_READ_SQL } from '../../src/read-models.ts';
import { deriveCsrfToken } from '../../src/server/router.ts';
import { createServer } from '../../src/server/http.ts';

function arg(name: string): string {
  const index = process.argv.indexOf(name);
  if (index < 0 || index + 1 >= process.argv.length) throw new Error(`missing required ${name}`);
  return process.argv[index + 1];
}

function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function percentile(sorted: number[], ratio: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1));
  return sorted[index];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function stats(samples: readonly number[]): { min: number; p50: number; p95: number; max: number; mean: number } {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    min: round(sorted[0] ?? 0),
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1] ?? 0),
    mean: round(samples.reduce((sum, sample) => sum + sample, 0) / samples.length),
  };
}

interface HttpResult {
  status: number;
  text: string;
  durationMs: number;
}

function timedCall(port: number, path: string, headers: Record<string, string>): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method: 'GET',
      headers,
    }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text, durationMs: performance.now() - started }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function insertBenchmarkIdentity(db: DatabaseSync): Record<string, string> {
  seedIdentityRoles(db);
  const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner'").get() as { id: string } | undefined;
  if (role === undefined) throw new Error('owner role missing');
  const userId = 'usr_p02_benchmark';
  const deviceId = 'dev_p02_benchmark';
  const sessionId = 'ses_p02_benchmark';
  const sessionToken = randomBytes(32).toString('base64url');
  const deviceSecret = randomBytes(32).toString('base64url');
  db.prepare("INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version) VALUES (?, ?, ?, 'active', 'p02-benchmark-verifier', 'all', 1)")
    .run(userId, 'p02-benchmark-owner', 'P0-2 Benchmark Owner');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, role.id, userId);
  db.prepare("INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by) VALUES (?, ?, 'backoffice', 1, 'active', ?, ?)")
    .run(deviceId, 'P0-2 benchmark device', sha256Text(deviceSecret), userId);
  db.prepare("INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')")
    .run(sessionId, userId, deviceId, sha256Text(sessionToken), sha256Text(deriveCsrfToken(sessionToken)));
  return {
    cookie: `ks_session=${sessionToken}; ks_device=${deviceSecret}`,
    'x-csrf-token': deriveCsrfToken(sessionToken),
  };
}

async function main(): Promise<void> {
  const dbPath = arg('--db');
  const outPath = arg('--out');
  const iterations = Number(arg('--iterations'));
  const primitiveIterationsIndex = process.argv.indexOf('--primitive-iterations');
  const primitiveIterations = primitiveIterationsIndex >= 0 ? Number(process.argv[primitiveIterationsIndex + 1]) : iterations;
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error('--iterations must be a positive integer');
  if (!Number.isInteger(primitiveIterations) || primitiveIterations < 1) throw new Error('--primitive-iterations must be a positive integer');
  const db = new DatabaseSync(dbPath);
  let server: Server | undefined;
  try {
    applyMigrations(db);
    const headers = insertBenchmarkIdentity(db);
    server = createServer(db);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const path = '/api/bootstrap';
    const warm = await timedCall(port, path, headers);
    if (warm.status !== 200) throw new Error(`bootstrap warmup failed ${warm.status}: ${warm.text.slice(0, 300)}`);
    const endpointSamples: number[] = [];
    let rowsOrBytes = 0;
    let responseBytes = 0;
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      const result = await timedCall(port, path, headers);
      if (result.status !== 200) throw new Error(`bootstrap benchmark failed ${result.status}: ${result.text.slice(0, 300)}`);
      endpointSamples.push(result.durationMs);
      const json = JSON.parse(result.text) as { items?: unknown[] };
      rowsOrBytes = Array.isArray(json.items) ? json.items.length : 0;
      responseBytes = Buffer.byteLength(result.text);
    }

    const primitivePlan = db.prepare(`EXPLAIN QUERY PLAN ${STOCK_BALANCE_READ_SQL}`).all() as Array<{ detail: string }>;
    const primitiveStatement = db.prepare(STOCK_BALANCE_READ_SQL);
    let rows = primitiveStatement.all().length;
    const primitiveSamples: number[] = [];
    for (let iteration = 0; iteration < primitiveIterations; iteration += 1) {
      const started = performance.now();
      rows = primitiveStatement.all().length;
      primitiveSamples.push(performance.now() - started);
    }

    const output = {
      generatedAt: new Date().toISOString(),
      databasePath: dbPath,
      endpoint: {
        name: 'kasir-bootstrap-catalog',
        path,
        iterations,
        ms: stats(endpointSamples),
        rowsOrBytes,
        responseBytes,
        samples: endpointSamples.map(round),
      },
      primitive: {
        name: 'stock-balance-read',
        sql: STOCK_BALANCE_READ_SQL,
        plan: primitivePlan.map((row) => row.detail),
        iterations: primitiveIterations,
        rows,
        ms: stats(primitiveSamples),
        samples: primitiveSamples.map(round),
      },
    };
    writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`);
    console.log(JSON.stringify(output, null, 2));
  } finally {
    if (server !== undefined) await closeServer(server);
    db.close();
  }
}

await main();
