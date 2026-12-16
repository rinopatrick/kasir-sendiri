import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { cpus, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { buildTrialBalanceAggregateQuery, buildIncomeStatementAggregateQuery } from '../../src/accounting/read-models.ts';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..');
const fixtureRoot = join(scriptDir, 'fixtures');
const runtimeRoot = join(scriptDir, 'runtime');
const evidenceRoot = join(scriptDir, 'evidence');
mkdirSync(runtimeRoot, { recursive: true }); mkdirSync(evidenceRoot, { recursive: true });
const scales = (process.env.KASIR_CAPACITY_SCALES ?? '50000,100000,250000,500000').split(',').map((x) => Number(x.trim())).filter((x) => Number.isSafeInteger(x) && x > 0);
const lightIterations = positiveInt(process.env.KASIR_CAPACITY_LIGHT_ITERATIONS, 9);
const heavyIterations = positiveInt(process.env.KASIR_CAPACITY_HEAVY_ITERATIONS, 5);
const exportIterations = positiveInt(process.env.KASIR_CAPACITY_EXPORT_ITERATIONS, 3);
const saleIterations = positiveInt(process.env.KASIR_CAPACITY_SALE_ITERATIONS, 7);
const memoryRounds = positiveInt(process.env.KASIR_CAPACITY_MEMORY_ROUNDS, 8);
const now = () => performance.now();
const round4 = (n: number) => Math.round(n * 10000) / 10000;
function positiveInt(value: string | undefined, fallback: number): number { if (value === undefined || value === '') return fallback; const n = Number(value); if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`positive integer required: ${value}`); return n; }
function quantile(sorted: number[], q: number): number { const pos = (sorted.length - 1) * q; const lo = Math.floor(pos), hi = Math.ceil(pos); return lo === hi ? sorted[lo]! : sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo); }
function stats(samples: number[]): Record<string, number> { const sorted = [...samples].sort((a, b) => a - b); return { n: samples.length, min: round4(sorted[0] ?? 0), p50: round4(quantile(sorted, .5)), p95: round4(quantile(sorted, .95)), max: round4(sorted[sorted.length - 1] ?? 0), mean: round4(samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length)) }; }
function writeJson(path: string, value: unknown): void { writeFileSync(path, JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry, 2)); }
function endDate(startDate: string, days: number): string { return new Date(Date.parse(`${startDate}T00:00:00Z`) + (days - 1) * 86400000).toISOString().slice(0, 10); }
async function reservePort(): Promise<number> { const s = net.createServer(); await new Promise<void>((res, rej) => { s.once('error', rej); s.listen(0, '127.0.0.1', () => res()); }); const a = s.address(); if (typeof a !== 'object' || a === null) throw new Error('port reservation failed'); const port = a.port; await new Promise<void>((res) => s.close(() => res())); return port; }
async function startServer(dbPath: string, port: number): Promise<{ child: ReturnType<typeof spawn>; startMs: number }> {
  const started = now(); const child = spawn(process.execPath, [join(repoRoot, 'src', 'server', 'index.ts')], { cwd: repoRoot, env: { ...process.env, KASIR_DB: dbPath, KASIR_HOST: '127.0.0.1', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  return await new Promise((resolvePromise, reject) => {
    const timeout = setTimeout(() => reject(new Error(`server startup timeout stdout=${stdout} stderr=${stderr}`)), 120000);
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString(); if (stdout.includes('KasirSendiri API listening on')) { clearTimeout(timeout); resolvePromise({ child, startMs: now() - started }); } });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    child.once('error', reject); child.once('exit', (code, signal) => { if (!stdout.includes('KasirSendiri API listening on')) { clearTimeout(timeout); reject(new Error(`server exited code=${code} signal=${signal} stdout=${stdout} stderr=${stderr}`)); } });
  });
}
async function stopServer(child: ReturnType<typeof spawn>): Promise<void> { if (child.exitCode !== null || child.signalCode !== null) return; child.kill(); const done = await Promise.race([new Promise<boolean>((res) => child.once('exit', () => res(true))), new Promise<boolean>((res) => setTimeout(() => res(false), 4000))]); if (!done && process.platform === 'win32' && child.pid !== undefined) { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { } } }
async function request(port: number, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; bytes: number; json: any; ms: number }> {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body)); const started = now();
  return await new Promise((resolvePromise, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { ...headers, ...(payload === null ? {} : { 'content-type': 'application/json', 'content-length': String(payload.length) }) } }, (res) => {
      const chunks: Buffer[] = []; res.on('data', (chunk) => chunks.push(Buffer.from(chunk))); res.on('end', () => { const raw = Buffer.concat(chunks); let json: any = null; try { json = JSON.parse(raw.toString('utf8')); } catch { } resolvePromise({ status: res.statusCode ?? 0, bytes: raw.length, json, ms: now() - started }); });
    });
    req.on('error', reject); req.setTimeout(180000, () => req.destroy(new Error('request timeout'))); if (payload !== null) req.write(payload); req.end();
  });
}
async function measureEndpoint(port: number, headers: Record<string, string>, method: string, path: string, sampleCount: number, warmup = 1): Promise<Record<string, unknown>> {
  const samples: number[] = [], bytes: number[] = [], statuses: Record<string, number> = {}; let firstColdMs = 0;
  for (let i = 0; i < warmup + sampleCount; i += 1) { const r = await request(port, method, path, headers); statuses[String(r.status)] = (statuses[String(r.status)] ?? 0) + 1; if (r.status < 200 || r.status >= 300) throw new Error(`${method} ${path} -> ${r.status}: ${JSON.stringify(r.json)?.slice(0, 500)}`); if (i === 0) firstColdMs = r.ms; if (i >= warmup) { samples.push(r.ms); bytes.push(r.bytes); } }
  return { stats: stats(samples), statuses, responseBytes: stats(bytes), firstColdMs: round4(firstColdMs), warmup };
}
function memoryBytes(pid: number): number { if (process.platform === 'win32') { const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).WorkingSet64`], { encoding: 'utf8' }).trim(); const n = Number(out); if (!Number.isFinite(n) || n <= 0) throw new Error(`bad WorkingSet64 ${out}`); return n; } const status = readFileSync(`/proc/${pid}/status`, 'utf8'); const m = status.match(/^VmRSS:\s+(\d+)\s+kB$/m); if (!m) throw new Error('VmRSS missing'); return Number(m[1]) * 1024; }
const mib = (bytes: number) => round4(bytes / 1048576);
function explain(db: DatabaseSync, label: string, sql: string, params: unknown[] = []): Record<string, unknown> { const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params as never[]) as Array<Record<string, unknown>>; return { label, plan: rows.map((r) => String(r.detail)) }; }
function timeSql(db: DatabaseSync, label: string, sql: string, params: unknown[], iterations: number): Record<string, unknown> { const st = db.prepare(sql); try { st.setReadBigInts(true); } catch { } const samples: number[] = []; let rows = 0; for (let i = 0; i < iterations; i += 1) { const t = now(); const result = st.all(...params as never[]); if (i === 0) rows = result.length; samples.push(now() - t); } return { label, rows, iterations, stats: stats(samples) }; }
const linkageSql = "(rd.source_type='sale' OR (rd.source_type='opening_balance' AND rd.opening_balance_batch_id IS NOT NULL AND rd.opening_balance_line_no IS NOT NULL AND EXISTS(SELECT 1 FROM accounting_opening_balance_batches obb JOIN accounting_journal_entries je ON je.id=obb.journal_id JOIN accounting_opening_balance_lines obl ON obl.batch_id=obb.id AND obl.line_no=rd.opening_balance_line_no JOIN accounting_journal_lines jl ON jl.journal_id=je.id AND jl.line_no=obl.line_no WHERE obb.id=rd.opening_balance_batch_id AND obb.status='posted' AND obb.journal_id=rd.journal_id AND je.source_type='opening_balance' AND je.source_id='opening-balance:'||obb.id AND jl.account_code_snapshot='1100' AND jl.debit_minor=rd.initial_outstanding_minor AND jl.credit_minor=0 AND jl.counterparty_type='customer' AND jl.counterparty_id=rd.customer_id AND jl.origin_location_id=rd.origin_location_id AND jl.transfer_reference=obl.evidence_ref AND obl.debit_minor=rd.initial_outstanding_minor AND obl.credit_minor=0 AND json_extract(obl.dimensions_json,'$.counterpartyType')='customer' AND json_extract(obl.dimensions_json,'$.counterpartyId')=rd.customer_id AND json_extract(obl.dimensions_json,'$.originLocationId')=rd.origin_location_id)))";
function openItemsSql(limit: number, singleLocation = false): string { const locationPredicate = singleLocation ? 'rd.origin_location_id = ?' : 'rd.origin_location_id IN (?,?,?)'; return `SELECT rd.id,rd.document_no,rd.customer_id,c.display_name customer_name,rd.document_date,rd.due_date,rd.original_amount_minor,rd.original_amount_unknown,rd.initial_outstanding_minor,rod.outstanding_minor,rod.derived_status,rod.last_payment_at,rd.origin_location_id,rd.source_type,COALESCE(cp.hold_active,0) hold_active,cp.hold_valid_until FROM receivable_documents rd JOIN customers c ON c.id=rd.customer_id JOIN receivable_outstanding_projection rod ON rod.receivable_id=rd.id LEFT JOIN customer_credit_policies cp ON cp.customer_id=rd.customer_id WHERE ${linkageSql} AND ${locationPredicate} AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0 ORDER BY rd.due_date,rd.id LIMIT ${limit}`; }
const stockCardSql = `SELECT m.id, m.type, m.qty, lf.name AS from_location_name, lt.name AS to_location_name, m.ref_id, m.created_at, m.actor_id, m.unit_cost, m.unit_price, m.discount_percent, m.reversal_of, m.note, m.qty_scaled, m.unit_cost_minor AS movement_unit_cost_minor, f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor, f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units FROM movements m LEFT JOIN locations lf ON lf.id = m.from_loc LEFT JOIN locations lt ON lt.id = m.to_loc LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id WHERE m.item_id = ? AND ((m.qty < 0 AND m.from_loc = ?) OR (m.qty > 0 AND m.to_loc = ?)) ORDER BY m.id DESC`;
const stockBalanceSql = 'SELECT item_id, location_id, qty FROM stock_balance_projection';
function collectPlansAndPrimitives(dbPath: string, profile: any, itemId: number): Record<string, unknown> {
  const db = new DatabaseSync(dbPath, { readOnly: true }); const end = endDate(profile.startDate, profile.days);
  const trial = buildTrialBalanceAggregateQuery({ locationId: null, to: end }); const income = buildIncomeStatementAggregateQuery({ locationId: null, from: profile.startDate, to: end });
  const openSql = openItemsSql(501); const openParams = [1, 2, 3]; const openSingleSql = openItemsSql(501, true); const openSingleParams = [1];
  const plans = [
    explain(db, 'bootstrap stock projection', stockBalanceSql),
    explain(db, 'open-items first page production query all locations', openSql, openParams),
    explain(db, 'open-items first page production query location 1', openSingleSql, openSingleParams),
    explain(db, 'stock card item hot path', stockCardSql, [itemId, 1, 1]),
    explain(db, 'trial balance SQL aggregate', trial.sql, [...trial.params]),
    explain(db, 'income statement SQL aggregate', income.sql, [...income.params]),
  ];
  const primitives = [
    timeSql(db, 'bootstrap stock projection rows', stockBalanceSql, [], 5),
    timeSql(db, 'open-items first page production query all locations', openSql, openParams, 5),
    timeSql(db, 'open-items first page production query location 1', openSingleSql, openSingleParams, 5),
    timeSql(db, 'stock card item hot path', stockCardSql, [itemId, 1, 1], 5),
    timeSql(db, 'trial balance SQL aggregate', trial.sql, [...trial.params], 3),
    timeSql(db, 'income statement SQL aggregate', income.sql, [...income.params], 3),
  ];
  const tables = ['items', 'movements', 'sale_documents', 'payment_allocations', 'accounting_journal_entries', 'accounting_journal_lines', 'receivable_documents', 'receivable_outstanding_projection', 'stock_balance_projection'];
  const indexes = Object.fromEntries(tables.map((table) => [table, (db.prepare(`SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name=? ORDER BY name`).all(table) as Array<Record<string, unknown>>).map((r) => ({ name: String(r.name), sql: r.sql === null ? null : String(r.sql) }))]));
  db.close(); return { plans, primitives, indexes };
}
async function measureScale(scale: number): Promise<Record<string, unknown>> {
  const fixturePath = join(fixtureRoot, `scale-${scale}.sqlite`); const metaPath = join(fixtureRoot, `scale-${scale}.meta.json`);
  if (!existsSync(fixturePath) || !existsSync(metaPath)) throw new Error(`fixture missing for ${scale}`);
  const meta = JSON.parse(readFileSync(metaPath, 'utf8')); const profile = meta.seedProfile; const end = endDate(profile.startDate, profile.days);
  const runtimeDb = join(runtimeRoot, `scale-${scale}.sqlite`); for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${runtimeDb}${suffix}`, { force: true }); copyFileSync(fixturePath, runtimeDb);
  const preDb = new DatabaseSync(runtimeDb, { readOnly: true }); const stockChoice = preDb.prepare('SELECT item_id AS itemId, qty FROM stock_balance_projection WHERE location_id = 1 ORDER BY qty DESC, item_id LIMIT 1').get() as { itemId: number; qty: number }; preDb.close();
  const port = await reservePort(); const server = await startServer(runtimeDb, port); const headers = { cookie: `ks_session=${meta.identity.sessionToken}; ks_device=${meta.identity.deviceSecret}`, 'x-csrf-token': meta.identity.csrfToken };
  const memory: Record<string, unknown> = {}; const endpoints: Record<string, unknown> = {}; const sale: Record<string, unknown> = {};
  try {
    if (server.child.pid === undefined) throw new Error('server pid missing'); memory.afterListenMiB = mib(memoryBytes(server.child.pid));
    endpoints.bootstrap = await measureEndpoint(port, headers, 'GET', '/api/bootstrap', lightIterations); memory.afterBootstrapMiB = mib(memoryBytes(server.child.pid));
    endpoints.openItemsFirstPage = await measureEndpoint(port, headers, 'GET', `/api/piutang/open-items?asOfDate=${end}&limit=500`, lightIterations);
    endpoints.openItemsFirstPageLocation1 = await measureEndpoint(port, headers, 'GET', `/api/piutang/open-items?asOfDate=${end}&limit=500&originLocationId=1`, lightIterations);
    endpoints.openItemsExport = await measureEndpoint(port, headers, 'GET', `/api/piutang/open-items/export?asOfDate=${end}`, exportIterations);
    memory.afterOpenItemsExportMiB = mib(memoryBytes(server.child.pid));
    endpoints.reminderDigest = await measureEndpoint(port, headers, 'GET', '/api/piutang/reminders/digest', lightIterations);
    endpoints.stockCard = await measureEndpoint(port, headers, 'GET', `/api/items/5000/movements?view=kartu-stok&locationId=1`, lightIterations);
    endpoints.trialBalance = await measureEndpoint(port, headers, 'GET', `/api/accounting/trial-balance?asOf=${end}`, heavyIterations);
    endpoints.incomeStatement = await measureEndpoint(port, headers, 'GET', `/api/accounting/income-statement?from=${profile.startDate}&to=${end}`, heavyIterations);
    memory.afterReportsMiB = mib(memoryBytes(server.child.pid));
    const boot = await request(port, 'GET', '/api/bootstrap', headers); const item = (boot.json.items as Array<Record<string, unknown>>).find((x) => Number(x.id) === Number(stockChoice.itemId)); if (item === undefined) throw new Error(`stock item ${stockChoice.itemId} missing`);
    const drawer = await request(port, 'POST', '/api/drawer/open', headers, { locationId: 1, openingFloatMinor: '10000000', idempotencyKey: `capacity-${scale}-drawer` }); if (drawer.status !== 201) throw new Error(`drawer open ${drawer.status}: ${JSON.stringify(drawer.json)}`);
    const cashSessionId = Number(drawer.json.sessionId); const priceMinor = String(item.priceMinor ?? Math.round(Number(item.price) * 100));
    const samples: number[] = [], statuses: Record<string, number> = {}, bytes: number[] = []; let retries429 = 0;
    for (let i = 0; i < 1 + saleIterations; i += 1) {
      const key = `capacity-${scale}-sale-${i}`; const body = { locationId: 1, cashSessionId, idempotencyKey: key, lines: [{ itemId: Number(item.id), qtyExact: '1', unitPriceMinor: priceMinor, discountPercentExact: '0' }], payments: [{ channelCode: 'cash', amountMinor: priceMinor }] };
      let r = await request(port, 'POST', '/api/sales', headers, body); let guard = 0;
      while (r.status === 429 && guard < 20) { retries429 += 1; guard += 1; await new Promise((res) => setTimeout(res, Number(r.json?.retryAfterSeconds ?? 1) * 1000 + 100)); r = await request(port, 'POST', '/api/sales', headers, body); }
      statuses[String(r.status)] = (statuses[String(r.status)] ?? 0) + 1; if (r.status !== 201) { sale.firstFailure = { iteration: i, status: r.status, response: r.json }; break; } if (i > 0) { samples.push(r.ms); bytes.push(r.bytes); }
    }
    sale.stats = stats(samples); sale.statuses = statuses; sale.responseBytes = stats(bytes); sale.retries429 = retries429; sale.itemId = Number(item.id); sale.stockBeforeQty = stockChoice.qty; sale.plannedIterations = saleIterations;
    memory.afterSalesMiB = mib(memoryBytes(server.child.pid));
    const memorySamples: Array<Record<string, unknown>> = [];
    for (let round = 0; round < memoryRounds; round += 1) { const a = await request(port, 'GET', '/api/bootstrap', headers); if (a.status !== 200) throw new Error(`memory bootstrap ${a.status}`); const b = await request(port, 'GET', `/api/piutang/open-items?asOfDate=${end}&limit=500`, headers); if (b.status !== 200) throw new Error(`memory open-items ${b.status}`); memorySamples.push({ round, workingSetMiB: mib(memoryBytes(server.child.pid)) }); }
    memory.steadyStateSamples = memorySamples; const vals = memorySamples.map((x) => Number(x.workingSetMiB)); memory.steadyStateMiB = { ...stats(vals), firstMiB: vals[0], lastMiB: vals[vals.length - 1], slopeMiBPerRound: vals.length > 1 ? round4((vals[vals.length - 1]! - vals[0]!) / (vals.length - 1)) : 0 };
  } finally { await stopServer(server.child); }
  const plans = collectPlansAndPrimitives(runtimeDb, profile, 5000);
  return { scaleSales: scale, profile, fixture: { hash: meta.datasetHash, counts: meta.counts, databaseBytes: meta.databaseBytes, seedMs: meta.seedMs, datasetHashMs: meta.datasetHashMs, mode: meta.mode }, coldStartMs: round4(server.startMs), endpoints, saleWriteExactCash: sale, memory, queryEvidence: plans, runtimeDatabaseBytes: statSync(runtimeDb).size };
}
const startedAt = new Date().toISOString(); const results: Array<Record<string, unknown>> = [];
for (const scale of scales) { console.log(`measuring scale ${scale}`); results.push(await measureScale(scale)); writeJson(join(evidenceRoot, 'capacity-measurements.partial.json'), results); }
const output = { audit: 'scale-capacity-2026-12', startedAt, completedAt: new Date().toISOString(), repository: { branch: execFileSync('git', ['branch', '--show-current'], { cwd: repoRoot, encoding: 'utf8' }).trim(), head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim(), implementationSurfaceStatus: execFileSync('git', ['status', '--short', '--', 'src', 'scripts', 'package.json', 'package-lock.json'], { cwd: repoRoot, encoding: 'utf8' }).trim() }, environment: { platform: process.platform, arch: process.arch, node: process.version, cpus: cpus().length, cpuModel: cpus()[0]?.model, totalMemoryBytes: totalmem() }, configuration: { scales, lightIterations, heavyIterations, exportIterations, saleIterations, memoryRounds }, results };
const outputPath = join(evidenceRoot, 'capacity-measurements.json'); writeJson(outputPath, output); rmSync(join(evidenceRoot, 'capacity-measurements.partial.json'), { force: true }); console.log(JSON.stringify({ outputPath, scales: results.map((r) => r.scaleSales) }));
