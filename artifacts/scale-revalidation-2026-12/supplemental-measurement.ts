import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buildTrialBalanceAggregateQuery } from '../../src/accounting/read-models.ts';
import { buildItemSkuLookup, findItemByScan } from '../../src/client/screens/kasir-model.ts';
import { getStockCard, STOCK_BALANCE_READ_SQL } from '../../src/read-models.ts';
import { listOpenReceivableItems } from '../../src/receivables/read-models.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { hashPassword } from '../../src/identity/credentials.ts';
import { issueSessionForProvisionedUser } from '../../src/identity/session-service.ts';
import { createServer } from '../../src/server/http.ts';

type Row = Record<string, unknown>;

const [sourceDb, outputJson, endDate, benchmarkItemIdRaw] = process.argv.slice(2);
if (!sourceDb || !outputJson || !endDate || !benchmarkItemIdRaw) {
  throw new Error('usage: node supplemental-measurement.ts <scale-rehearsal.sqlite> <output.json> <endDate> <benchmarkItemId>');
}
const benchmarkItemId = Number(benchmarkItemIdRaw);
const workDb = join(tmpdir(), `kasir-scale-r2-supplemental-${process.pid}.sqlite`);
mkdirSync(dirname(outputJson), { recursive: true });
copyFileSync(sourceDb, workDb);
const db = new DatabaseSync(workDb);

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

function measureSync(iterations: number, fn: () => unknown, warmup = 1) {
  for (let index = 0; index < warmup; index += 1) fn();
  const samples: number[] = [];
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    fn();
    samples.push(performance.now() - started);
  }
  return { ...distribution(samples), samplesMs: samples };
}

function createProbeOwner() {
  seedIdentityRoles(db);
  const ownerRole = db.prepare(`SELECT id FROM auth_roles WHERE key = 'owner' AND active = 1`).get() as { id: string };
  const nowIso = new Date().toISOString();
  const userId = `usr_${randomUUID()}`;
  const deviceId = `dev_${randomUUID()}`;
  const deviceSecret = randomBytes(32).toString('base64url');
  const username = `scale_probe_${randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO auth_users(
      id, username, display_name, status, password_verifier, pin_enabled,
      must_change_password, location_scope_mode, auth_version, created_at, updated_at
    ) VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1, ?, ?)
  `).run(userId, username, 'Scale probe owner', hashPassword('scale probe password'), nowIso, nowIso);
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by, enrolled_at)
    VALUES (?, ?, 'backoffice', 1, 'active', ?, ?, ?)
  `).run(deviceId, 'scale probe device', sha256Hex(deviceSecret), userId, nowIso);
  db.prepare(`INSERT INTO auth_user_roles(user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)`).run(userId, ownerRole.id, userId, nowIso);
  const session = issueSessionForProvisionedUser(db, {
    userId,
    deviceId,
    authVersion: 1,
    isRemote: false,
    credentialKind: 'password',
  });
  return { deviceSecret, session };
}

function seedFraudFixture(probeUserId: string) {
  const existing = Number((db.prepare(`SELECT COUNT(*) AS count FROM fraud_findings`).get() as Row).count);
  if (existing >= 500) return { inserted: 0, total: existing };
  const now = Date.parse(`${endDate}T00:00:00Z`);
  const scanResult = db.prepare(`
    INSERT INTO fraud_scan_runs(
      policy_version_id, rule_id, rule_version, trigger_type, status, started_at, completed_at,
      audit_highwater_id, movement_highwater_id, payment_allocation_highwater_id, cash_session_highwater_id,
      non_integer_highwater_json, coverage, error_summary, generation_id
    ) VALUES (NULL, 'scale.fixture', 1, 'historical', 'complete', ?, ?, 0, 0, 0, 0, '{}', 'complete', NULL, 'scale-revalidation-r2')
  `).run(new Date(now).toISOString(), new Date(now + 1000).toISOString());
  const scanRunId = Number(scanResult.lastInsertRowid);
  const insertFinding = db.prepare(`
    INSERT INTO fraud_findings(
      rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
      window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind,
      observed_money_minor, threshold_money_minor, observed_quantity_units, threshold_quantity_units,
      observed_percent_units, threshold_percent_units, first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
    ) VALUES (?, 1, NULL, ?, 'complete', ?, NULL, NULL, ?, ?, ?, 'money_minor', ?, 'money_minor', ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, 'scale-revalidation-r2', ?)
  `);
  const insertSource = db.prepare(`INSERT INTO fraud_finding_sources(finding_id, source_type, source_id, source_generation, source_role) VALUES (?, ?, ?, 'scale-revalidation-r2', ?)`);
  const insertReview = db.prepare(`INSERT INTO fraud_finding_reviews(finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id, reviewer_device_id, reviewed_at, audit_event_id) VALUES (?, NULL, 'acknowledged', 'scale fixture review', ?, NULL, NULL, ?, NULL)`);
  db.exec('BEGIN IMMEDIATE');
  try {
    for (let index = 0; index < 500; index += 1) {
      const detected = new Date(now - index * 60_000).toISOString();
      const findingId = Number(insertFinding.run(
        index % 2 === 0 ? 'scale.cash_variance' : 'scale.sensitive_change',
        index % 5 === 0 ? 'critical' : 'warning',
        index % 4 === 0 ? null : 1,
        new Date(now - 86_400_000).toISOString(), detected,
        String(10_000 + index), String(5_000 + index), 10_000 + index, 5_000 + index,
        detected, detected, `scale-r2-finding-${index}`, scanRunId,
      ).lastInsertRowid);
      for (let sourceIndex = 0; sourceIndex < 3; sourceIndex += 1) {
        insertSource.run(findingId, sourceIndex === 0 ? 'sale' : sourceIndex === 1 ? 'movement' : 'audit', `scale-source-${index}-${sourceIndex}`, sourceIndex === 0 ? 'primary' : 'corroborating');
      }
      insertReview.run(findingId, probeUserId, new Date(now - index * 60_000 + 30_000).toISOString());
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { inserted: 500, total: 500 };
}

function explain(sql: string, params: unknown[] = []) {
  return db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params as never[]).map((row) => String((row as Row).detail));
}

async function measureEndpoint(port: number, headers: Record<string, string>, path: string, iterations: number, warmup = 0) {
  const samples: number[] = [];
  let bytes = 0;
  let rows: number | null = null;
  for (let index = 0; index < warmup; index += 1) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers });
    await response.text();
  }
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers });
    const text = await response.text();
    samples.push(performance.now() - started);
    if (response.status !== 200) throw new Error(`${path} returned ${response.status}: ${text.slice(0, 200)}`);
    bytes = text.length;
    const json = JSON.parse(text) as { items?: unknown[]; findings?: unknown[] };
    rows = Array.isArray(json) ? json.length : Array.isArray(json.items) ? json.items.length : Array.isArray(json.findings) ? json.findings.length : rows;
  }
  return { ...distribution(samples), samplesMs: samples, responseBytes: bytes, rows };
}

let server: Server | null = null;
try {
  const owner = createProbeOwner();
  const probeUserId = (db.prepare('SELECT user_id FROM auth_sessions WHERE id = ?').get(owner.session.sessionId) as { user_id: string }).user_id;
  const fraudFixture = seedFraudFixture(probeUserId);

  const stockPrimitiveSql = STOCK_BALANCE_READ_SQL;
  const stockPrimitive = measureSync(30, () => db.prepare(stockPrimitiveSql).all(), 1);
  const trialQuery = buildTrialBalanceAggregateQuery({ locationId: null, to: endDate });
  const trialSqlPrimitive = measureSync(8, () => db.prepare(trialQuery.sql).all(...trialQuery.params as never[]), 1);

  const items = db.prepare('SELECT id, sku, name, unit FROM items ORDER BY name').all() as never[];
  const lookup = buildItemSkuLookup(items);
  const lastSku = String((items[items.length - 1] as { sku: string }).sku);
  const measureLookup = (needle: string) => {
    const batch = 10_000;
    const samples: number[] = [];
    for (let sample = 0; sample < 80; sample += 1) {
      const started = performance.now();
      for (let index = 0; index < batch; index += 1) findItemByScan(lookup, needle);
      samples.push((performance.now() - started) / batch);
    }
    return { ...distribution(samples), batchLookups: batch, samplesMsPerLookup: samples };
  };
  const posSearch = {
    missingLookup: measureLookup('SKU-NOT-PRESENT'),
    lastHitLookup: measureLookup(lastSku.toUpperCase()),
    buildLookupOnce: measureSync(30, () => buildItemSkuLookup(items), 1),
  };

  server = createServer(db);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const headers = {
    cookie: `ks_session=${owner.session.sessionToken}; ks_device=${owner.deviceSecret}`,
  };
  const fraudEndpoint = await measureEndpoint(port, headers, '/api/fraud/findings', 30, 5);
  const kartuEndpoint = await measureEndpoint(port, headers, `/api/items/${benchmarkItemId}/movements?view=kartu-stok`, 30, 5);
  const piutangEndpoint = await measureEndpoint(port, headers, `/api/piutang/open-items?asOfDate=${endDate}`, 30, 5);
  const bootstrapEndpoint = await measureEndpoint(port, headers, '/api/bootstrap', 15, 3);
  const fraudIds = (db.prepare('SELECT id FROM fraud_findings ORDER BY detected_at DESC, id DESC LIMIT 200').all() as Array<{ id: number }>).map((row) => row.id);
  const fraudPlaceholders = fraudIds.map(() => '?').join(',');
  const fraudMainSql = 'SELECT * FROM fraud_findings ORDER BY detected_at DESC, id DESC LIMIT 200';
  const fraudReviewsSql = `SELECT * FROM fraud_finding_reviews WHERE finding_id IN (${fraudPlaceholders}) ORDER BY finding_id, id DESC`;
  const fraudSourcesSql = `SELECT * FROM fraud_finding_sources WHERE finding_id IN (${fraudPlaceholders}) ORDER BY finding_id, source_type, source_id`;
  const fraudBatchedSqlPrimitive = measureSync(30, () => {
    db.prepare(fraudMainSql).all();
    db.prepare(fraudReviewsSql).all(...fraudIds);
    db.prepare(fraudSourcesSql).all(...fraudIds);
  }, 1);

  const piutangSql = `SELECT rd.id,rd.document_no,rd.customer_id,c.display_name customer_name,rd.document_date,rd.due_date,rd.original_amount_minor,rd.original_amount_unknown,rd.initial_outstanding_minor,rod.outstanding_minor,rod.derived_status,rod.last_payment_at,rd.origin_location_id,rd.source_type,COALESCE(cp.hold_active,0) hold_active,cp.hold_valid_until
 FROM receivable_documents rd JOIN customers c ON c.id=rd.customer_id JOIN receivable_outstanding_derived rod ON rod.receivable_id=rd.id LEFT JOIN customer_credit_policies cp ON cp.customer_id=rd.customer_id
 WHERE rd.origin_location_id IN (?) AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0 ORDER BY rd.due_date,rd.id LIMIT ?`;
  const movementColumns = new Set(db.prepare('PRAGMA table_info(movements)').all().map((row) => String((row as Row).name)));
  const exactOnlyMovements = movementColumns.has('unit_price_minor') && !movementColumns.has('unit_price');
  const kartuSql = exactOnlyMovements ? `SELECT m.id, m.type, m.qty_scaled, lf.name AS from_location_name, lt.name AS to_location_name,
      m.ref_id, m.created_at, m.actor_id, m.unit_cost_minor, m.unit_price_minor, m.discount_percent_scaled, m.reversal_of, m.note,
      f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor,
      f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units
    FROM movements m
    LEFT JOIN locations lf ON lf.id = m.from_loc
    LEFT JOIN locations lt ON lt.id = m.to_loc
    LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id
    WHERE m.item_id = ? AND ((m.qty_scaled < 0 AND m.from_loc = ?) OR (m.qty_scaled > 0 AND m.to_loc = ?))
    ORDER BY m.id DESC` : `SELECT m.id, m.type, m.qty, lf.name AS from_location_name, lt.name AS to_location_name,
      m.ref_id, m.created_at, m.actor_id, m.unit_cost, m.unit_price, m.discount_percent, m.reversal_of, m.note,
      m.qty_scaled, m.unit_cost_minor AS movement_unit_cost_minor,
      f.qty_units AS evidence_qty_units, f.unit_cost_minor AS evidence_unit_cost_minor,
      f.unit_price_minor AS evidence_unit_price_minor, f.discount_percent_units AS evidence_discount_percent_units
    FROM movements m
    LEFT JOIN locations lf ON lf.id = m.from_loc
    LEFT JOIN locations lt ON lt.id = m.to_loc
    LEFT JOIN fraud_sale_line_evidence f ON f.movement_id = m.id
    WHERE m.item_id = ? AND ((m.qty < 0 AND m.from_loc = ?) OR (m.qty > 0 AND m.to_loc = ?))
    ORDER BY m.id DESC`;
  const piutangSqlPrimitive = measureSync(30, () => db.prepare(piutangSql).all(1, 501), 1);
  const piutangServicePrimitive = measureSync(30, () => listOpenReceivableItems(db, { asOfDate: endDate, originLocationIds: [1], limit: 501 }), 1);
  const kartuSqlPrimitive = measureSync(30, () => db.prepare(kartuSql).all(benchmarkItemId, 1, 1), 1);
  const kartuServicePrimitive = measureSync(30, () => getStockCard(db, benchmarkItemId, 1), 1);

  const output = {
    generatedAt: new Date().toISOString(),
    sourceDatabase: sourceDb,
    workingDatabase: workDb,
    endDate,
    benchmarkItemId,
    fraudFixture,
    endpoint: {
      fraudFindingsBatched: fraudEndpoint,
      kartuStokWarm: kartuEndpoint,
      piutangOpenItemsWarm: piutangEndpoint,
      bootstrapWarm: bootstrapEndpoint,
    },
    primitives: {
      stockBalanceProjection: { ...stockPrimitive, sql: stockPrimitiveSql, rowCount: db.prepare('SELECT COUNT(*) AS count FROM stock_balance_projection').get() as Row },
      trialBalanceSqlAggregate: { ...trialSqlPrimitive, sql: trialQuery.sql, params: trialQuery.params },
      piutangOpenItemsFirstPage: { ...piutangSqlPrimitive, sql: piutangSql, params: [1, 501] },
      piutangOpenItemsServiceActual: piutangServicePrimitive,
      kartuStokExactProjection: { ...kartuSqlPrimitive, sql: kartuSql, params: [benchmarkItemId, 1, 1] },
      kartuStokServiceActual: kartuServicePrimitive,
      fraudFindingsBatchedSql: { ...fraudBatchedSqlPrimitive, findingIdsRead: fraudIds.length, statementsPerRead: 3 },
      posSearch,
    },
    explain: {
      stockBalanceProjection: explain(stockPrimitiveSql),
      trialBalanceSqlAggregate: explain(trialQuery.sql, trialQuery.params),
      piutangOpenItemsFirstPage: explain(piutangSql, [1, 501]),
      kartuStokExactProjection: explain(kartuSql, [benchmarkItemId, 1, 1]),
      fraudMainQuery: explain('SELECT * FROM fraud_findings ORDER BY detected_at DESC, id DESC LIMIT ?', [200]),
      fraudBatchedReviews: explain(`SELECT * FROM fraud_finding_reviews WHERE finding_id IN (${Array.from({ length: 100 }, () => '?').join(',')}) ORDER BY finding_id, id DESC`, Array.from({ length: 100 }, (_, index) => index + 1)),
      fraudBatchedSources: explain(`SELECT * FROM fraud_finding_sources WHERE finding_id IN (${Array.from({ length: 100 }, () => '?').join(',')}) ORDER BY finding_id, source_type, source_id`, Array.from({ length: 100 }, (_, index) => index + 1)),
    },
  };
  writeFileSync(outputJson, JSON.stringify(output, (key, value) => typeof value === 'bigint' ? value.toString() : value, 2));
  console.log(JSON.stringify({ outputJson, fraudEndpoint: { p50Ms: fraudEndpoint.p50Ms, p95Ms: fraudEndpoint.p95Ms }, stockP50Ms: stockPrimitive.p50Ms, trialSqlP50Ms: trialSqlPrimitive.p50Ms, posMissingP50Ms: posSearch.missingLookup.p50Ms }));
} finally {
  if (server !== null) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
  db.close();
}
