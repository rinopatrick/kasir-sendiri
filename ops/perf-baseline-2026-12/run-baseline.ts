import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { deriveCsrfToken } from '../../src/server/router.ts';
import { EXACT_STOCK_AT_LOCATION_SQL } from '../../src/stock-exact.ts';
import { buildItemSkuLookup, findItemByScan, lineSubtotalMinor, paymentSettlement, saleSubmissionPayload, saleTotalMinor } from '../../src/client/screens/kasir-model.ts';
import { restoreCartDraft, snapshotCartDraft, writeCartDraft, type KeyValueStorage } from '../../src/client/screens/kasir-draft.ts';
import { ensureScaleLocations, seedProductionScale, computeScaleDatasetHash, PRODUCTION_SCALE_PROFILE } from '../../scripts/scale/seed-production-scale.ts';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..');
const artifactRoot = process.env.KASIR_PERF_ARTIFACT_ROOT ?? join(tmpdir(), 'kasir-perf-baseline-2026-12');
const iterations = positiveInt(process.env.KASIR_PERF_ITERATIONS, 30);
const coldStartCount = positiveInt(process.env.KASIR_PERF_COLD_STARTS, 5);
const memoryRounds = positiveInt(process.env.KASIR_PERF_MEMORY_ROUNDS, 20);
const batchIterations = positiveInt(process.env.KASIR_PERF_CLIENT_BATCH_ITERATIONS, 20);
const scanOpsPerSample = positiveInt(process.env.KASIR_PERF_SCAN_OPS_PER_SAMPLE, 10000);
const draftOpsPerSample = positiveInt(process.env.KASIR_PERF_DRAFT_OPS_PER_SAMPLE, 1000);
const sourceDb = process.env.KASIR_PERF_SOURCE_DB;
const runId = new Date().toISOString().replaceAll(/[^0-9]/g, '').slice(0, 14);
const outputPath = process.env.KASIR_PERF_OUTPUT ?? join(scriptDir, 'evidence', 'perf-baseline-frozen.json');

function positiveInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(`positive integer required, got ${value}`);
  return parsed;
}
function now(): number { return performance.now(); }
async function sleep(ms: number): Promise<void> { await new Promise<void>((resolvePromise) => setTimeout(resolvePromise, ms)); }
function round4(value: number): number { return Math.round(value * 10000) / 10000; }
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) throw new Error('quantile requires samples');
  const pos = (sorted.length - 1) * q;
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sorted[lower]!;
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (pos - lower);
}
function stats(samples: number[]): Record<string, number> {
  if (samples.length === 0) throw new Error('statistics require samples');
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = samples.reduce((total, value) => total + value, 0);
  return {
    n: samples.length,
    min: round4(sorted[0]!),
    p50: round4(quantile(sorted, 0.5)),
    p95: round4(quantile(sorted, 0.95)),
    max: round4(sorted[sorted.length - 1]!),
    mean: round4(sum / samples.length),
  };
}
function sha256(value: string): string { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function removeSqliteFiles(path: string): void {
  for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${path}${suffix}`, { force: true });
}
function copyFixture(basePath: string, targetPath: string): void {
  removeSqliteFiles(targetPath);
  copyFileSync(basePath, targetPath);
}
function count(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
}
function gitOutput(args: string[]): string {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' }).trim();
}

function insertMeasurementIdentity(db: DatabaseSync): { userId: string; sessionToken: string; deviceSecret: string; csrfToken: string } {
  seedIdentityRoles(db);
  const userId = 'perf-baseline-user';
  const deviceId = 'perf-baseline-device';
  const sessionId = `perf-baseline-session-${randomUUID()}`;
  const sessionToken = randomBytes(32).toString('base64url');
  const deviceSecret = randomBytes(32).toString('base64url');
  const csrfToken = deriveCsrfToken(sessionToken);
  const ownerRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner'").get() as { id: number } | undefined;
  if (ownerRole === undefined) throw new Error('owner role missing');
  db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version) VALUES (?, ?, ?, 'active', 'perf-baseline-verifier', 'all', 1)`)
    .run(userId, 'perf-baseline', 'Perf Baseline Owner');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, ownerRole.id, userId);
  db.prepare(`INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by) VALUES (?, ?, 'backoffice', 1, 'active', ?, ?)`)
    .run(deviceId, 'Perf baseline device', sha256(deviceSecret), userId);
  db.prepare(`INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'password', ?, ?)`)
    .run(sessionId, userId, deviceId, sha256(sessionToken), sha256(csrfToken), '2099-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z');
  return { userId, sessionToken, deviceSecret, csrfToken };
}

function prepareFixture() {
  mkdirSync(artifactRoot, { recursive: true });
  const basePath = join(artifactRoot, 'base-fixture.sqlite');
  const metaPath = join(artifactRoot, 'base-fixture-meta.json');
  if (existsSync(basePath) && existsSync(metaPath)) {
    const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
    return { basePath, meta, reused: true };
  }
  removeSqliteFiles(basePath);
  rmSync(metaPath, { force: true });
  const generated = sourceDb === undefined;
  const preparationStart = now();
  let migrationMs = 0;
  let seedMs = 0;
  if (generated) {
    const db = new DatabaseSync(basePath);
    const migrationStart = now();
    applyMigrations(db);
    migrationMs = now() - migrationStart;
    const seedStart = now();
    ensureScaleLocations(db);
    const owner = bootstrapOwner(db, {
      username: 'owner',
      displayName: 'Owner',
      password: 'perf baseline owner password',
      deviceName: 'perf baseline owner device',
      locationId: 1,
    });
    seedProductionScale(db, {
      actorUserId: owner.userId,
      actorSessionId: owner.session.sessionId,
      actorDeviceId: owner.deviceId,
      profile: PRODUCTION_SCALE_PROFILE,
    });
    seedMs = now() - seedStart;
    db.close();
  } else {
    copyFileSync(sourceDb, basePath);
    const db = new DatabaseSync(basePath);
    const migrationStart = now();
    applyMigrations(db);
    migrationMs = now() - migrationStart;
    db.close();
  }
  const fixturePreparationMs = now() - preparationStart;
  const db = new DatabaseSync(basePath);
  const identity = insertMeasurementIdentity(db);
  const counts = {
    items: count(db, 'items'),
    customers: count(db, 'customers'),
    sale_documents: count(db, 'sale_documents'),
    payment_allocations: count(db, 'payment_allocations'),
    movements: count(db, 'movements'),
    accounting_journal_entries: count(db, 'accounting_journal_entries'),
    accounting_journal_lines: count(db, 'accounting_journal_lines'),
    receivable_documents: count(db, 'receivable_documents'),
    cash_sessions: count(db, 'cash_sessions'),
    stock_balance_projection: count(db, 'stock_balance_projection'),
  };
  if (counts.items !== 10000 || counts.sale_documents !== 100000 || counts.movements < 170000) {
    db.close();
    throw new Error(`fixture does not match production-scale expectation: ${JSON.stringify(counts)}`);
  }
  const hashStart = now();
  const datasetHash = computeScaleDatasetHash(db);
  const datasetHashMs = now() - hashStart;
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const userVersion = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  const item5000 = db.prepare('SELECT id, sku, name, price, unit FROM items WHERE id = 5000').get();
  const stock5000 = db.prepare('SELECT qty FROM stock_balance_projection WHERE item_id = 5000 AND location_id = 1').get();
  db.close();
  const meta = {
    metaFormatVersion: 2,
    generated,
    sourceDb: generated ? null : sourceDb,
    schemaUserVersion: userVersion,
    migrationMs: round4(migrationMs),
    seedMs: round4(seedMs),
    fixturePreparationMs: round4(fixturePreparationMs),
    datasetHash,
    datasetHashMs: round4(datasetHashMs),
    counts,
    item5000,
    stock5000Location1: stock5000,
    identity,
    seedProfile: PRODUCTION_SCALE_PROFILE,
    createdAt: new Date().toISOString(),
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  return { basePath, meta, reused: false };
}

async function reservePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolvePromise());
  });
  const address = server.address();
  if (typeof address !== 'object' || address === null) throw new Error('port reservation failed');
  const port = address.port;
  await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
  return port;
}

async function startServer(dbPath: string, port: number): Promise<{ child: ReturnType<typeof spawn>; startMs: number; stdout: string; stderr: string }> {
  const started = now();
  const child = spawn(process.execPath, [join(repoRoot, 'src', 'server', 'index.ts')], {
    cwd: repoRoot,
    env: {
      ...process.env,
      KASIR_DB: dbPath,
      KASIR_HOST: '127.0.0.1',
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  return await new Promise((resolvePromise, reject) => {
    const timeout = setTimeout(() => reject(new Error(`server startup timeout; stdout=${stdout}; stderr=${stderr}`)), 30000);
    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.includes('KasirSendiri API listening on')) {
        clearTimeout(timeout);
        resolvePromise({ child, startMs: now() - started, stdout, stderr });
      }
    });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('exit', (code, signal) => {
      if (!stdout.includes('KasirSendiri API listening on')) {
        clearTimeout(timeout);
        reject(new Error(`server exited before listen code=${code} signal=${signal}; stdout=${stdout}; stderr=${stderr}`));
      }
    });
  });
}

async function stopServer(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill();
  const exited = await Promise.race([
    new Promise<boolean>((resolvePromise) => child.once('exit', () => resolvePromise(true))),
    new Promise<boolean>((resolvePromise) => setTimeout(() => resolvePromise(false), 3000)),
  ]);
  if (!exited && process.platform === 'win32' && child.pid !== undefined) {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { }
  }
}

async function request(port: number, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; bytes: number; json: unknown; ms: number }> {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const started = now();
  return await new Promise((resolvePromise, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method, path,
      headers: {
        ...headers,
        ...(payload === null ? {} : { 'content-type': 'application/json', 'content-length': String(payload.length) }),
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        let json: unknown = null;
        try { json = JSON.parse(raw.toString('utf8')); } catch { }
        resolvePromise({ status: res.statusCode ?? 0, bytes: raw.length, json, ms: now() - started });
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => { req.destroy(new Error('request timeout')); });
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function authHeaders(identity: { sessionToken: string; deviceSecret: string; csrfToken: string }): Record<string, string> {
  return {
    cookie: `ks_session=${identity.sessionToken}; ks_device=${identity.deviceSecret}`,
    'x-csrf-token': identity.csrfToken,
  };
}

async function measureEndpoint(port: number, headers: Record<string, string>, method: string, path: string, warmupCount = 3, sampleCount = iterations): Promise<{ stats: Record<string, number>; statuses: Record<string, number>; responseBytes: Record<string, number>; firstColdMs: number }> {
  const samples: number[] = [];
  const statuses: Record<string, number> = {};
  const bytes: number[] = [];
  let firstColdMs = 0;
  const total = warmupCount + sampleCount;
  for (let index = 0; index < total; index += 1) {
    const result = await request(port, method, path, headers);
    statuses[String(result.status)] = (statuses[String(result.status)] ?? 0) + 1;
    if (result.status < 200 || result.status >= 300) throw new Error(`${method} ${path} returned ${result.status}: ${JSON.stringify(result.json)}`);
    if (index === 0) firstColdMs = result.ms;
    else if (index >= warmupCount) {
      samples.push(result.ms);
      bytes.push(result.bytes);
    }
  }
  return { stats: stats(samples), statuses, responseBytes: stats(bytes), firstColdMs: round4(firstColdMs) };
}

let benchmarkBlackhole: unknown;
function measureLoop(sampleCount: number, opsPerSample: number, operation: () => unknown): { batchMs: Record<string, number>; perOpMicroseconds: Record<string, number>; opsPerSample: number } {
  const samples: number[] = [];
  for (let sample = 0; sample < sampleCount; sample += 1) {
    const started = now();
    for (let index = 0; index < opsPerSample; index += 1) benchmarkBlackhole = operation();
    samples.push(now() - started);
  }
  if (benchmarkBlackhole === Symbol.for('kasir-perf-blackhole-unreachable')) throw new Error('unreachable benchmark blackhole state');
  const batchStats = stats(samples);
  const perOpStats = Object.fromEntries(Object.entries(batchStats).map(([key, value]) => [key, key === 'n' ? value : round4(value * 1000 / opsPerSample)]));
  return { batchMs: batchStats, perOpMicroseconds: perOpStats, opsPerSample };
}

function memoryBytes(pid: number): number {
  if (process.platform === 'win32') {
    const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).WorkingSet64`], { encoding: 'utf8' }).trim();
    const value = Number(output);
    if (!Number.isFinite(value) || value <= 0) throw new Error(`invalid WorkingSet64 output ${output}`);
    return value;
  }
  const status = readFileSync(`/proc/${pid}/status`, 'utf8');
  const match = status.match(/^VmRSS:\s+(\d+)\s+kB$/m);
  if (match === null) throw new Error('VmRSS missing');
  return Number(match[1]) * 1024;
}
function memoryStats(values: number[]): Record<string, number> {
  const base = stats(values.map((value) => value / (1024 * 1024)));
  const first = values[0]!;
  const last = values[values.length - 1]!;
  const slopeMiBPerRound = values.length > 1 ? (last - first) / (1024 * 1024) / (values.length - 1) : 0;
  return { ...base, slopeMiBPerRound: round4(slopeMiBPerRound), firstMiB: round4(first / (1024 * 1024)), lastMiB: round4(last / (1024 * 1024)) };
}

function explain(db: DatabaseSync, label: string, sql: string, params: unknown[] = []) {
  const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as Array<Record<string, unknown>>;
  return { label, sql, params, plan: rows.map((row) => String(row.detail)) };
}
function collectQueryPlans(dbPath: string) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const missingExactEvidenceSql = `
SELECT
  (SELECT COUNT(*) FROM movements WHERE item_id = ? AND from_loc = ? AND qty_scaled IS NULL AND qty < 0) +
  (SELECT COUNT(*) FROM movements WHERE item_id = ? AND to_loc = ? AND qty_scaled IS NULL AND qty > 0) AS count
`;
  const stockCardSql = `
SELECT m.id, m.type, m.qty, lf.name AS from_location_name, lt.name AS to_location_name,
  m.ref_id, m.created_at, m.actor_id, m.unit_cost, m.unit_price, m.discount_percent, m.reversal_of, m.note,
  m.qty_scaled, m.unit_cost_minor AS movement_unit_cost_minor,
  f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor,
  f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units
FROM movements m
LEFT JOIN locations lf ON lf.id = m.from_loc
LEFT JOIN locations lt ON lt.id = m.to_loc
LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id
WHERE m.item_id = ? AND ((m.qty < 0 AND m.from_loc = ?) OR (m.qty > 0 AND m.to_loc = ?))
ORDER BY m.id DESC
`;
  const plans = [
    explain(db, 'bootstrap items catalog', 'SELECT id, sku, name, price, unit FROM items ORDER BY name'),
    explain(db, 'bootstrap stock projection scan', 'SELECT item_id, location_id, qty FROM stock_balance_projection'),
    explain(db, 'sale availability exact stock', EXACT_STOCK_AT_LOCATION_SQL, [5000, 1, 5000, 1]),
    explain(db, 'sale availability missing exact evidence', missingExactEvidenceSql, [5000, 1, 5000, 1]),
    explain(db, 'posting idempotency lookup', 'SELECT payload_hash FROM posting_requests WHERE idempotency_key = ?', ['perf-plan-key']),
    explain(db, 'sale document by ref', 'SELECT ref_id, total, total_tendered_minor, total_financed_minor, change_minor, location_id, cash_session_id, device_id, created_at FROM sale_documents WHERE ref_id = ?', ['JL-1-00000001']),
    explain(db, 'journal entries by source sale', "SELECT id, journal_no, source_type, source_id, document_date, memo FROM accounting_journal_entries WHERE source_type = 'sale' AND source_id = ? ORDER BY document_date DESC, id DESC", ['sale:JL-1-00000001']),
    explain(db, 'journal lines by entry', 'SELECT journal_id, line_no, account_id, account_code_snapshot, debit_minor, credit_minor, item_id, location_id, counterparty_type, counterparty_id FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no', ['jrnl-plan']),
    explain(db, 'item movements stock card location 1', stockCardSql, [5000, 1, 1]),
    explain(db, 'open receivables for credit policy', "SELECT rd.id AS document_id, rd.due_date, rod.outstanding_minor FROM receivable_documents rd JOIN receivable_outstanding_projection rod ON rod.receivable_id = rd.id WHERE rd.customer_id = ? AND rod.outstanding_minor > 0 AND rod.derived_status IN ('open', 'partial') ORDER BY rd.due_date, rd.id", ['cust-0001']),
  ];
  const indexes = Object.fromEntries(['items', 'movements', 'sale_documents', 'payment_allocations', 'accounting_journal_entries', 'accounting_journal_lines', 'receivable_documents', 'posting_requests', 'stock_balance_projection'].map((table) => [
    table,
    (db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? ORDER BY name`).all(table) as Array<Record<string, unknown>>).map((row) => ({ name: String(row.name), sql: row.sql === null ? null : String(row.sql) })),
  ]));
  db.close();
  return { plans, indexes };
}

class MemoryStorage implements KeyValueStorage {
  private values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
  get length(): number { return this.values.size; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
}

function measureClientPosOperations(items: Array<Record<string, unknown>>) {
  const lookupSamples: number[] = [];
  for (let index = 0; index < batchIterations; index += 1) {
    const started = now();
    buildItemSkuLookup(items as never);
    lookupSamples.push(now() - started);
  }
  const lookup = buildItemSkuLookup(items as never);
  const hitSku = 'sku-005000';
  const missingSku = 'SKU-NOT-PRESENT';
  const scanHit = measureLoop(batchIterations, scanOpsPerSample, () => findItemByScan(lookup, hitSku));
  const scanMiss = measureLoop(batchIterations, scanOpsPerSample, () => findItemByScan(lookup, missingSku));
  const cartLines = items.slice(0, 20).map((item, index) => ({
    item,
    qtyExact: String((index % 3) + 1),
    unitPriceMinor: String(item.priceMinor),
    discountPercentExact: '0',
  }));
  const totalMinor = saleTotalMinor(cartLines as never);
  const totals = measureLoop(batchIterations, scanOpsPerSample, () => {
    const total = saleTotalMinor(cartLines as never);
    return paymentSettlement(total, [{ channelCode: 'cash', amountMinor: total }]);
  });
  const mutationTarget = cartLines[0]!;
  const scanAddMutations = measureLoop(batchIterations, scanOpsPerSample, () => {
    const scanned = findItemByScan(lookup, hitSku);
    const next = cartLines.filter((line) => line.item.id !== mutationTarget.item.id);
    next.push({ ...mutationTarget, item: scanned as never });
    return lineSubtotalMinor(next[next.length - 1] as never);
  });
  const payloadBuilds = measureLoop(batchIterations, scanOpsPerSample, () => {
    return saleSubmissionPayload({ locationId: 1, cashSessionId: 1, idempotencyKey: 'perf-client-payload', lines: cartLines as never, payments: [{ channelCode: 'cash', amountMinor: totalMinor }] });
  });
  const storage = new MemoryStorage();
  const scope = { userId: 'perf-baseline-user', deviceId: 'perf-baseline-device', locationId: 1, cashSessionId: 1 };
  const snapshot = snapshotCartDraft({ lines: cartLines as never, paymentAmounts: { cash: totalMinor }, bankSelections: {}, idempotencyKey: 'perf-client-payload' });
  const draftWrite = measureLoop(batchIterations, draftOpsPerSample, () => { writeCartDraft(storage, scope, snapshot); });
  const draftRestore = measureLoop(batchIterations, draftOpsPerSample, () => restoreCartDraft(storage, scope, items as never));
  return {
    note: 'Operasi ini adalah komputasi client-side cashier; tidak ada endpoint server product-search atau cart di frozen HEAD.',
    representativeCartLines: cartLines.length,
    skuLookupBuildMs: stats(lookupSamples),
    scanHit: scanHit,
    scanMiss: scanMiss,
    cartScanAddLineMutation: scanAddMutations,
    cartTotalsAndSettlement: totals,
    salePayloadBuild: payloadBuilds,
    cartDraftWrite: draftWrite,
    cartDraftRestore: draftRestore,
  };
}

async function main() {
  const startedAt = new Date().toISOString();
  const fixture = prepareFixture();
  const identity = fixture.meta.identity;
  const headers = authHeaders(identity);
  const coldStarts: Array<Record<string, unknown>> = [];
  for (let index = 0; index < coldStartCount; index += 1) {
    const dbPath = join(artifactRoot, `cold-${index + 1}.sqlite`);
    copyFixture(fixture.basePath, dbPath);
    const port = await reservePort();
    const server = await startServer(dbPath, port);
    coldStarts.push({ run: index + 1, port, startMs: round4(server.startMs) });
    await stopServer(server.child);
  }

  const runtimeDb = join(artifactRoot, 'runtime-measurement.sqlite');
  copyFixture(fixture.basePath, runtimeDb);
  const port = await reservePort();
  const server = await startServer(runtimeDb, port);
  const endpoints: Record<string, unknown> = {};
  const clientOperations: Record<string, unknown> = {};
  const memory: Record<string, unknown> = {};
  try {
    if (server.child.pid === undefined) throw new Error('server pid unavailable');
    memory.idleAfterListenMiB = round4(memoryBytes(server.child.pid) / (1024 * 1024));
    endpoints.bootstrap = await measureEndpoint(port, headers, 'GET', '/api/bootstrap');
    endpoints.itemMovementsStockCard = await measureEndpoint(port, headers, 'GET', '/api/items/5000/movements?view=kartu-stok&locationId=1');
    memory.afterReadEndpointsMiB = round4(memoryBytes(server.child.pid) / (1024 * 1024));

    const bootstrap = await request(port, 'GET', '/api/bootstrap', headers);
    const bootstrapBody = bootstrap.json as { items: Array<Record<string, unknown>> };
    clientOperations.productSearchAndCart = measureClientPosOperations(bootstrapBody.items);

    const drawer = await request(port, 'POST', '/api/drawer/open', headers, { locationId: 1, openingFloat: 100000, openingFloatExact: '10000000', idempotencyKey: `perf-baseline-${runId}-drawer-open` });
    if (drawer.status !== 201) throw new Error(`drawer open failed ${drawer.status}: ${JSON.stringify(drawer.json)}`);
    const cashSessionId = Number((drawer.json as { sessionId?: unknown }).sessionId);
    if (!Number.isSafeInteger(cashSessionId)) throw new Error(`drawer session id missing: ${JSON.stringify(drawer.json)}`);

    const item = bootstrapBody.items.find((candidate) => Number(candidate.id) === 5000);
    if (item === undefined) throw new Error('item 5000 missing from bootstrap');
    const priceMinor = String(item.priceMinor);
    const saleSamples: number[] = [];
    const saleStatuses: Record<string, number> = {};
    const saleResponseBytes: number[] = [];
    let firstSaleColdMs = 0;
    let saleRateLimitRetries = 0;
    const warmupSales = 3;
    for (let index = 0; index < warmupSales + iterations; index += 1) {
      const totalMinor = String(BigInt(priceMinor));
      const body = {
        locationId: 1,
        cashSessionId,
        idempotencyKey: `perf-baseline-${runId}-sale-${index}`,
        lines: [{ itemId: 5000, qtyExact: '1', unitPriceMinor: priceMinor, discountPercentExact: '0' }],
        payments: [{ channelCode: 'cash', amountMinor: totalMinor }],
      };
      let result = await request(port, 'POST', '/api/sales', headers, body);
      let rateLimitRetries = 0;
      while (result.status === 429 && rateLimitRetries < 20) {
        saleStatuses[String(result.status)] = (saleStatuses[String(result.status)] ?? 0) + 1;
        rateLimitRetries += 1;
        saleRateLimitRetries += 1;
        const retryAfterSeconds = Number((result.json as { retryAfterSeconds?: unknown }).retryAfterSeconds ?? 1);
        await sleep(Math.max(1, retryAfterSeconds) * 1000 + 100);
        result = await request(port, 'POST', '/api/sales', headers, body);
      }
      saleStatuses[String(result.status)] = (saleStatuses[String(result.status)] ?? 0) + 1;
      if (result.status !== 201) throw new Error(`sale ${index} failed ${result.status}: ${JSON.stringify(result.json)}`);
      if (index === 0) firstSaleColdMs = result.ms;
      if (index >= warmupSales) {
        saleSamples.push(result.ms);
        saleResponseBytes.push(result.bytes);
      }
    }
    endpoints.salePostExactCash = {
      stats: stats(saleSamples),
      statuses: saleStatuses,
      responseBytes: stats(saleResponseBytes),
      firstSaleAfterDrawerOpenMs: round4(firstSaleColdMs),
      warmupSalesExcluded: warmupSales,
      rateLimitRetries: saleRateLimitRetries,
      rateLimitMethod: 'HTTP 429 dihormati dengan menunggu retryAfterSeconds+100ms lalu retry idempotency key yang sama; percobaan 429 tidak masuk sampel latency.',
      lineProfile: { itemId: 5000, qtyExact: '1', sku: item.sku },
    };

    memory.afterSalesMiB = round4(memoryBytes(server.child.pid) / (1024 * 1024));
    const memorySamples: Array<Record<string, unknown>> = [];
    for (let round = 0; round < memoryRounds; round += 1) {
      const bootstrapResult = await request(port, 'GET', '/api/bootstrap', headers);
      if (bootstrapResult.status !== 200) throw new Error(`memory bootstrap round failed ${bootstrapResult.status}`);
      const scanLookup = buildItemSkuLookup((bootstrapResult.json as { items: Array<Record<string, unknown>> }).items as never);
      for (let scan = 0; scan < 1000; scan += 1) findItemByScan(scanLookup, scan % 2 === 0 ? 'sku-005000' : 'SKU-NOT-PRESENT');
      memorySamples.push({ round, rssBytes: memoryBytes(server.child.pid), at: new Date().toISOString() });
    }
    const rssValues = memorySamples.map((sample) => Number(sample.rssBytes));
    memory.serverWorkingSetMiB = memoryStats(rssValues);
    memory.method = process.platform === 'win32' ? 'Windows WorkingSet64 dibaca external dari PID server child process; tiap round menjalankan GET /api/bootstrap dan 1000 scan lookup client-side.' : 'Linux VmRSS dibaca external dari PID server child process; tiap round menjalankan GET /api/bootstrap dan 1000 scan lookup client-side.';
    memory.samples = memorySamples;
  } finally {
    await stopServer(server.child);
  }

  const queryPlans = collectQueryPlans(runtimeDb);
  const result = {
    audit: 'perf-baseline-frozen-2026-12',
    startedAt,
    completedAt: new Date().toISOString(),
    repository: {
      cwd: repoRoot,
      branch: gitOutput(['branch', '--show-current']),
      head: gitOutput(['rev-parse', 'HEAD']),
      implementationSurfaceStatus: gitOutput(['status', '--short', '--', 'src', 'scripts', 'package.json', 'package-lock.json']),
    },
    environment: {
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      cpus: (await import('node:os')).cpus().length,
      cpuModel: (await import('node:os')).cpus()[0]?.model ?? null,
      totalMemoryBytes: (await import('node:os')).totalmem(),
    },
    configuration: { iterations, coldStartCount, memoryRounds, batchIterations, scanOpsPerSample, draftOpsPerSample, artifactRoot, sourceDb: sourceDb ?? null },
    fixture: {
      reused: fixture.reused,
      schemaUserVersion: fixture.meta.schemaUserVersion,
      migrationMs: fixture.meta.metaFormatVersion === 2 ? fixture.meta.migrationMs : null,
      seedMs: fixture.meta.seedMs ?? null,
      fixturePreparationMs: fixture.meta.fixturePreparationMs ?? fixture.meta.migrationMs,
      datasetHash: fixture.meta.datasetHash,
      datasetHashMs: fixture.meta.datasetHashMs,
      counts: fixture.meta.counts,
      seedProfile: fixture.meta.seedProfile ?? PRODUCTION_SCALE_PROFILE,
      item5000: fixture.meta.item5000,
      stock5000Location1: fixture.meta.stock5000Location1,
    },
    coldStart: {
      definition: 'spawn child process node src/server/index.ts dengan KASIR_DB copy fixture schema sudah v25 sampai stdout memuat KasirSendiri API listening; termasuk module load, migration no-op, dependency loading, bind/listen; tidak termasuk request pertama.',
      samplesMs: coldStarts,
      statsMs: stats(coldStarts.map((sample) => Number(sample.startMs))),
    },
    endpoints,
    clientOperations,
    memory,
    queryPlans,
    artifacts: {
      baseFixture: fixture.basePath,
      runtimeFixture: runtimeDb,
      outputPath,
    },
  };
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ outputPath, coldStart: result.coldStart.statsMs, salePostExactCash: (endpoints.salePostExactCash as { stats: unknown }).stats, bootstrap: (endpoints.bootstrap as { stats: unknown }).stats }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
