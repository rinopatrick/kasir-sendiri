import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { createServer } from '../../src/server/http.ts';
import { deriveCsrfToken } from '../../src/server/router.ts';
import { getCustomerReceivableExposure, listOpenReceivableItems } from '../../src/receivables/read-models.ts';
import { readOpenItems } from '../../src/receivable-reminders/store.ts';

interface HttpResult { status: number; text: string; durationMs: number }
interface Stats { min: number; p50: number; p95: number; max: number; mean: number }
interface EndpointMeasurement { path: string; iterations: number; payloadBytes: number; rowsOrCount: number; ms: Stats }

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}
function argNumber(name: string, fallback: number): number {
  const raw = argValue(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${name} must be a positive integer`);
  return value;
}
function requiredArg(name: string): string {
  const value = argValue(name);
  if (value === undefined || value.trim() === '') throw new TypeError(`${name} is required`);
  return value;
}
function round(value: number): number { return Math.round(value * 1000) / 1000 }
function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1))];
}
function stats(samples: readonly number[]): Stats {
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    min: round(sorted[0] ?? 0),
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1] ?? 0),
    mean: round(samples.reduce((sum, sample) => sum + sample, 0) / Math.max(1, samples.length)),
  };
}
function sha256Text(value: string): string { return createHash('sha256').update(value, 'utf8').digest('hex') }
function countRows(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get() as { count: number }).count);
}
function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}
function timedCall(port: number, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const started = performance.now();
    const req = request({
      host: '127.0.0.1', port, path, method, agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
    }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text, durationMs: performance.now() - started }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}
async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
function provisionOwner(db: DatabaseSync, runId: string): { userId: string; deviceId: string; headers: Record<string, string> } {
  const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner'").get() as { id: string } | undefined;
  if (role === undefined) throw new Error('owner role missing');
  const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
  const userId = `usr_pv_${suffix}`;
  const deviceId = `dev_pv_${suffix}`;
  const sessionId = `ses_pv_${suffix}`;
  const sessionToken = randomBytes(32).toString('base64url');
  const deviceSecret = randomBytes(32).toString('base64url');
  db.prepare("INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version) VALUES (?, ?, ?, 'active', 'projection-validation-verifier', 'all', 1)")
    .run(userId, `pv-${suffix}`, 'Projection Validation Owner');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, role.id, userId);
  db.prepare("INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by) VALUES (?, ?, 'backoffice', 1, 'active', ?, ?)")
    .run(deviceId, 'Projection validation device', sha256Text(deviceSecret), userId);
  db.prepare("INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')")
    .run(sessionId, userId, deviceId, sha256Text(sessionToken), sha256Text(deriveCsrfToken(sessionToken)));
  return {
    userId,
    deviceId,
    headers: {
      cookie: `ks_session=${sessionToken}; ks_device=${deviceSecret}`,
      'x-csrf-token': deriveCsrfToken(sessionToken),
    },
  };
}
async function measureEndpoint(port: number, headers: Record<string, string>, path: string, iterations: number, rowsOrCountOf: (json: any) => number): Promise<EndpointMeasurement> {
  for (let index = 0; index < 3; index += 1) {
    const warm = await timedCall(port, 'GET', path, headers);
    if (warm.status !== 200) throw new Error(`warmup ${path} failed ${warm.status}: ${warm.text.slice(0, 240)}`);
  }
  const samples: number[] = [];
  let payloadBytes = 0;
  let rowsOrCount = 0;
  for (let index = 0; index < iterations; index += 1) {
    const result = await timedCall(port, 'GET', path, headers);
    if (result.status !== 200) throw new Error(`${path} failed ${result.status}: ${result.text.slice(0, 240)}`);
    samples.push(result.durationMs);
    payloadBytes = Buffer.byteLength(result.text);
    rowsOrCount = rowsOrCountOf(JSON.parse(result.text));
  }
  return { path, iterations, payloadBytes, rowsOrCount, ms: stats(samples) };
}
function measureDirectReadPaths(db: DatabaseSync, asOfDate: string, agingCustomerId: string, iterations: number) {
  const measure = (operation: () => unknown) => {
    for (let index = 0; index < 3; index += 1) operation();
    const samples: number[] = [];
    for (let index = 0; index < iterations; index += 1) {
      const started = performance.now();
      operation();
      samples.push(performance.now() - started);
    }
    return stats(samples);
  };
  return {
    openItemsService: measure(() => listOpenReceivableItems(db, { asOfDate, originLocationIds: [1], limit: 501 })),
    customerExposureService: measure(() => getCustomerReceivableExposure(db, agingCustomerId, asOfDate)),
    reminderSourceService: measure(() => readOpenItems(db, { locationIds: [1], openOnly: true })),
  };
}
async function measureReadEndpoints(port: number, headers: Record<string, string>, asOfDate: string, agingCustomerId: string, iterations: number) {
  return {
    openItems: await measureEndpoint(port, headers, `/api/piutang/open-items?asOfDate=${asOfDate}`, iterations, (json) => Array.isArray(json.items) ? json.items.length : 0),
    customerExposure: await measureEndpoint(port, headers, `/api/piutang/customers/${encodeURIComponent(agingCustomerId)}/exposure?asOfDate=${asOfDate}`, iterations, (json) => Number(json.openDocumentCount ?? 0)),
    reminderDigest: await measureEndpoint(port, headers, '/api/piutang/reminders/digest?locationId=1', iterations, (json) => Number(json.totalCount ?? 0)),
  };
}
function addNeutralPaymentReversalPairs(db: DatabaseSync, actorUserId: string, count: number, runId: string, asOfDate: string): { insertedPairs: number; durationMs: number } {
  if (count === 0) return { insertedPairs: 0, durationMs: 0 };
  const candidates = db.prepare(`
    SELECT rd.id, rd.customer_id, rd.origin_location_id
    FROM receivable_documents rd
    JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id
    WHERE rod.outstanding_minor > 0 AND rod.derived_status IN ('open','partial')
    ORDER BY rd.id
  `).all() as Array<{ id: string; customer_id: string; origin_location_id: number }>;
  if (candidates.length === 0) throw new Error('no unallocated receivables available for allocation growth fixture');
  const byCustomer = new Map<string, typeof candidates>();
  for (const candidate of candidates) {
    const group = byCustomer.get(candidate.customer_id) ?? [];
    group.push(candidate);
    byCustomer.set(candidate.customer_id, group);
  }
  const groups = [...byCustomer.values()].sort((left, right) => right.length - left.length);
  const journalStatement = db.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key) VALUES (?, ?, 'projection-validation-growth', ?, 1, ?, 'rules-sale-v2', ?, ?, 'projection-validation-device', ?)`);
  const paymentStatement = db.prepare(`INSERT INTO receivable_payment_documents(id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id, cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key) VALUES (?, ?, ?, 'payment', 'counter', ?, 1, 'projection-validation-device', NULL, 'none', ?, 0, ?, ?, ?, 'projection-validation-device', 1, ?)`);
  const reversalStatement = db.prepare(`INSERT INTO receivable_payment_documents(id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at, location_id, device_id, cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key) VALUES (?, ?, ?, 'reversal', ?, 'counter', ?, 1, 'projection-validation-device', NULL, 'none', ?, 0, ?, ?, ?, 'projection-validation-device', 1, ?)`);
  const allocationStatement = db.prepare(`INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`);
  const started = performance.now();
  let inserted = 0;
  let roundIndex = 0;
  db.exec('BEGIN');
  try {
    while (inserted < count) {
      let progressed = false;
      for (const group of groups) {
        if (inserted >= count) break;
        const batchSize = Math.min(group.length, count - inserted);
        if (batchSize <= 0) continue;
        progressed = true;
        const customerId = group[0].customer_id;
        const batch = `${runId}-r${roundIndex}-c${customerId.replace(/[^a-zA-Z0-9]/g, '')}`;
        const paymentId = `pv-gp-${batch}`;
        const reversalId = `pv-gr-${batch}`;
        const paymentJournalId = `pv-gjp-${batch}`;
        const reversalJournalId = `pv-gjr-${batch}`;
        const receivedAt = `${asOfDate}T09:00:00.000Z`;
        journalStatement.run(paymentJournalId, `PVJP-${batch}`, paymentId, asOfDate, `hash-${paymentJournalId}`, actorUserId, `journal-key-${paymentJournalId}`);
        paymentStatement.run(paymentId, `PVGP-${batch}`, customerId, receivedAt, batchSize, batchSize, paymentJournalId, actorUserId, `payment-key-${paymentId}`);
        for (let index = 0; index < batchSize; index += 1) {
          const candidate = group[index];
          allocationStatement.run(`pv-gap-${batch}-${index}`, paymentId, index + 1, candidate.id, 'payment', candidate.origin_location_id, `allocation-key-pay-${batch}-${index}`);
        }
        journalStatement.run(reversalJournalId, `PVJR-${batch}`, reversalId, asOfDate, `hash-${reversalJournalId}`, actorUserId, `journal-key-${reversalJournalId}`);
        reversalStatement.run(reversalId, `PVGR-${batch}`, customerId, paymentId, receivedAt, batchSize, batchSize, reversalJournalId, actorUserId, `payment-key-${reversalId}`);
        for (let index = 0; index < batchSize; index += 1) {
          const candidate = group[index];
          allocationStatement.run(`pv-gar-${batch}-${index}`, reversalId, index + 1, candidate.id, 'reversal', candidate.origin_location_id, `allocation-key-rev-${batch}-${index}`);
        }
        inserted += batchSize;
      }
      roundIndex += 1;
      if (!progressed || roundIndex > count) throw new Error('allocation growth fixture made no progress');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { insertedPairs: inserted, durationMs: round(performance.now() - started) };
}
async function measureSaleWrites(port: number, headers: Record<string, string>, db: DatabaseSync, iterations: number, runId: string) {
  const stockItem = db.prepare(`SELECT i.id AS item_id, i.price AS price FROM movement_stock_exact s JOIN items i ON i.id = s.item_id JOIN movements m ON m.item_id = i.id AND m.type = 'purchase' AND m.to_loc = 1 WHERE s.location_id = 1 AND s.qty_scaled >= 200000000 AND ABS(m.unit_cost - ROUND(m.unit_cost)) < 0.000000001 GROUP BY i.id ORDER BY s.qty_scaled DESC LIMIT 1`).get() as { item_id: number; price: number } | undefined;
  if (stockItem === undefined) throw new Error('no location-1 item with at least 200 units for write benchmark');
  const writePriceMinor = BigInt(stockItem.price) * 100n;
  const drawerOpen = await timedCall(port, 'POST', '/api/drawer/open', headers, { locationId: 1, openingFloatMinor: '10000000', idempotencyKey: `pv-write-${runId}:drawer-open` });
  if (drawerOpen.status !== 201) throw new Error(`drawer open failed ${drawerOpen.status}: ${drawerOpen.text.slice(0, 240)}`);
  const sessionId = Number((JSON.parse(drawerOpen.text) as { sessionId?: number }).sessionId);
  const saleBody = (kind: 'cash' | 'credit', sequence: number) => {
    const base = { locationId: 1, cashSessionId: sessionId, idempotencyKey: `pv-write-${runId}:${kind}:${sequence}`, lines: [{ itemId: Number(stockItem.item_id), qtyExact: '1', unitPriceMinor: writePriceMinor.toString() }] };
    if (kind === 'cash') return { ...base, payments: [{ channelCode: 'cash', amountMinor: writePriceMinor.toString() }] };
    const cashMinor = writePriceMinor / 2n;
    const creditMinor = writePriceMinor - cashMinor;
    return { ...base, payments: [{ channelCode: 'cash', amountMinor: cashMinor.toString() }, { channelCode: 'customer_credit', amountMinor: creditMinor.toString() }], credit: { customerId: 'cust_scale_0001' } };
  };
  async function postSale(kind: 'cash' | 'credit', sequence: number): Promise<HttpResult> {
    const result = await timedCall(port, 'POST', '/api/sales', headers, saleBody(kind, sequence));
    if (result.status !== 201) throw new Error(`${kind} sale failed ${result.status}: ${result.text.slice(0, 300)}`);
    return result;
  }
  await postSale('cash', 0);
  await postSale('credit', 0);
  const cashSamples: number[] = [];
  const creditSamples: number[] = [];
  const pairDeltas: number[] = [];
  for (let iteration = 1; iteration <= iterations; iteration += 1) {
    const cash = await postSale('cash', iteration);
    const credit = await postSale('credit', iteration);
    cashSamples.push(cash.durationMs);
    creditSamples.push(credit.durationMs);
    pairDeltas.push(credit.durationMs - cash.durationMs);
  }
  return { itemId: Number(stockItem.item_id), iterations, cashSale: stats(cashSamples), mixedCreditSale: stats(creditSamples), pairedCreditMinusCashMs: stats(pairDeltas) };
}
function measureWriteTriggerMicrobench(db: DatabaseSync, actorUserId: string, iterations: number, runId: string) {
  const session = db.prepare('SELECT id FROM cash_sessions WHERE location_id = 1 ORDER BY id LIMIT 1').get() as { id: number } | undefined;
  const receivable = db.prepare('SELECT id, customer_id, origin_location_id FROM receivable_documents ORDER BY id LIMIT 1').get() as { id: string; customer_id: string; origin_location_id: number } | undefined;
  if (session === undefined || receivable === undefined) throw new Error('write trigger microbench requires cash session and receivable');
  const journalInsert = db.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key) VALUES (?, ?, 'projection-validation-micro', ?, 1, '2026-03-30', 'rules-sale-v2', ?, ?, 'projection-validation-device', ?)`);
  const saleInsert = db.prepare(`INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id, customer_id, total_tendered_minor, total_financed_minor, change_minor) VALUES (?, ?, 1, ?, 10, 10, 0, ?, 'projection-validation-device', ?, 1000, 1000, 0)`);
  const receivableInsert = db.prepare(`INSERT INTO receivable_documents(id, document_no, customer_id, source_type, sale_ref, document_date, due_date, original_amount_minor, original_amount_unknown, initial_outstanding_minor, origin_location_id, due_date_source, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key) VALUES (?, ?, ?, 'sale', ?, '2026-03-30', '2026-04-06', 1000, 0, 1000, 1, 'customer', ?, ?, 'projection-validation-device', 1, ?)`);
  const paymentInsert = db.prepare(`INSERT INTO receivable_payment_documents(id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id, cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key) VALUES (?, ?, ?, 'payment', 'backoffice', '2026-03-30T10:00:00.000Z', 1, 'projection-validation-device', NULL, 'none', 1, 0, 1, ?, ?, 'projection-validation-device', 1, ?)`);
  const allocationInsert = db.prepare(`INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key) VALUES (?, ?, 1, ?, 'payment', 1, ?, ?)`);
  const saleSamples: number[] = [];
  const allocationSamples: number[] = [];
  for (let iteration = 0; iteration < iterations + 5; iteration += 1) {
    const tag = `${runId}-${iteration}`;
    db.exec('BEGIN');
    try {
      journalInsert.run(`pv-mj-sale-${tag}`, `PVMJS-${tag}`, `pv-ms-${tag}`, `hash-sale-${tag}`, actorUserId, `journal-key-sale-${tag}`);
      saleInsert.run(`pv-ms-${tag}`, `sale-key-${tag}`, session.id, actorUserId, receivable.customer_id);
      const saleStarted = performance.now();
      receivableInsert.run(`pv-mr-${tag}`, `PVMR-${tag}`, receivable.customer_id, `pv-ms-${tag}`, `pv-mj-sale-${tag}`, actorUserId, `receivable-key-${tag}`);
      if (iteration >= 5) saleSamples.push(performance.now() - saleStarted);
      journalInsert.run(`pv-mj-pay-${tag}`, `PVMJP-${tag}`, `pv-mp-${tag}`, `hash-pay-${tag}`, actorUserId, `journal-key-pay-${tag}`);
      paymentInsert.run(`pv-mp-${tag}`, `PVMP-${tag}`, receivable.customer_id, `pv-mj-pay-${tag}`, actorUserId, `payment-key-${tag}`);
      const allocationStarted = performance.now();
      allocationInsert.run(`pv-ma-${tag}`, `pv-mp-${tag}`, receivable.id, receivable.origin_location_id, `allocation-key-${tag}`);
      if (iteration >= 5) allocationSamples.push(performance.now() - allocationStarted);
      db.exec('ROLLBACK');
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }
  return { iterations, receivableDocumentInsert: stats(saleSamples), paymentAllocationInsert: stats(allocationSamples) };
}
function projectionParity(db: DatabaseSync): Record<string, unknown> {
  const projectionExists = db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'receivable_outstanding_projection'").get() !== undefined;
  if (!projectionExists) return { projectionPresent: false };
  const row = db.prepare(`
    WITH allocation_totals AS (
      SELECT pa.receivable_id, SUM(CASE WHEN pa.allocation_type = 'payment' THEN pa.amount_minor ELSE -pa.amount_minor END) AS allocated_minor, MAX(CASE WHEN pa.allocation_type = 'payment' THEN pd.received_at END) AS last_payment_at
      FROM receivable_payment_allocations pa JOIN receivable_payment_documents pd ON pd.id = pa.payment_document_id GROUP BY pa.receivable_id
    ), expected AS (
      SELECT rd.id AS receivable_id, rd.customer_id, rd.origin_location_id, rd.initial_outstanding_minor, COALESCE(at.allocated_minor, 0) AS allocated_minor,
        rd.initial_outstanding_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rc.cancelled_amount_minor, 0) AS outstanding_minor,
        COALESCE(rc.cancelled_amount_minor, 0) AS cancelled_amount_minor, at.last_payment_at,
        CASE WHEN rc.id IS NOT NULL THEN 'cancelled' WHEN rd.initial_outstanding_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rc.cancelled_amount_minor, 0) = 0 THEN 'paid' WHEN COALESCE(at.allocated_minor, 0) > 0 THEN 'partial' ELSE 'open' END AS derived_status
      FROM receivable_documents rd LEFT JOIN allocation_totals at ON at.receivable_id = rd.id LEFT JOIN receivable_document_cancellations rc ON rc.receivable_id = rd.id
    )
    SELECT (SELECT COUNT(*) FROM receivable_outstanding_projection) AS projection_rows, (SELECT COUNT(*) FROM receivable_documents) AS receivable_rows,
      (SELECT COUNT(*) FROM expected e JOIN receivable_outstanding_projection p ON p.receivable_id = e.receivable_id WHERE p.customer_id <> e.customer_id OR p.origin_location_id <> e.origin_location_id OR p.initial_outstanding_minor <> e.initial_outstanding_minor OR p.allocated_minor <> e.allocated_minor OR p.outstanding_minor <> e.outstanding_minor OR p.cancelled_amount_minor <> e.cancelled_amount_minor OR COALESCE(p.last_payment_at, '') <> COALESCE(e.last_payment_at, '') OR p.derived_status <> e.derived_status) AS mismatched_rows,
      (SELECT COUNT(*) FROM expected e LEFT JOIN receivable_outstanding_projection p ON p.receivable_id = e.receivable_id WHERE p.receivable_id IS NULL) AS missing_rows,
      (SELECT COUNT(*) FROM receivable_outstanding_projection p LEFT JOIN expected e ON e.receivable_id = p.receivable_id WHERE e.receivable_id IS NULL) AS extra_rows
  `).get() as Record<string, unknown>;
  return { projectionPresent: true, ...row };
}
function explainPlans(db: DatabaseSync, agingCustomerId: string): Record<string, string[]> {
  const source = readFileSync('src/receivables/read-models.ts', 'utf8');
  const match = /const VALID_RECEIVABLE_LINKAGE_SQL=`([\s\S]*?)`;/.exec(source);
  if (!match) throw new Error('VALID_RECEIVABLE_LINKAGE_SQL not found');
  const linkage = match[1];
  const projectionExists = db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'receivable_outstanding_projection'").get() !== undefined;
  const rodSource = projectionExists ? 'receivable_outstanding_projection' : 'receivable_outstanding_derived';
  const select = `SELECT rd.id,rd.document_no,rd.customer_id,c.display_name customer_name,rd.document_date,rd.due_date,rd.original_amount_minor,rd.original_amount_unknown,rd.initial_outstanding_minor,rod.outstanding_minor,rod.derived_status,rod.last_payment_at,rd.origin_location_id,rd.source_type,COALESCE(cp.hold_active,0) hold_active,cp.hold_valid_until
 FROM receivable_documents rd JOIN customers c ON c.id=rd.customer_id JOIN ${rodSource} rod ON rod.receivable_id=rd.id LEFT JOIN customer_credit_policies cp ON cp.customer_id=rd.customer_id`;
  const queries: Record<string, { sql: string; params: Array<string | number> }> = {
    openItemsFirstPage: { sql: `${select} WHERE ${linkage} AND rd.origin_location_id = ? AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0 ORDER BY rd.due_date,rd.id LIMIT ?`, params: [1, 501] },
    customerExposureAging: { sql: `SELECT rd.id AS document_id, rd.due_date, rod.outstanding_minor FROM receivable_documents rd JOIN ${rodSource} rod ON rod.receivable_id = rd.id WHERE rd.customer_id = ? AND rod.outstanding_minor > 0 AND rod.derived_status IN ('open','partial') ORDER BY rd.due_date,rd.id`, params: [agingCustomerId] },
    reminderDigestScopedOpenOnly: { sql: `SELECT invoice_id, customer_id, customer_name, location_id, document_date, due_date, original_amount_minor, original_amount_unknown, outstanding_amount_minor, status FROM receivable_reminder_open_items WHERE location_id IN (?) AND outstanding_amount_minor > 0 AND status IN ('open','partial')`, params: [1] },
  };
  const result: Record<string, string[]> = {};
  for (const [name, query] of Object.entries(queries)) result[name] = (db.prepare(`EXPLAIN QUERY PLAN ${query.sql}`).all(...query.params) as Array<{ detail: string }>).map((row) => row.detail);
  return result;
}
async function main(): Promise<void> {
  const databasePath = requiredArg('--db');
  const outPath = argValue('--out');
  const readIterations = argNumber('--read-iterations', 30);
  const writeIterations = argNumber('--write-iterations', 20);
  const microIterations = argNumber('--micro-iterations', 200);
  const asOfDate = argValue('--as-of') ?? '2026-03-30';
  const agingCustomerId = argValue('--aging-customer') ?? 'cust_scale_0029';
  const growthSpec = argValue('--growth-stages') ?? '0,5000,15000,30000';
  const stages = growthSpec.split(',').map((value) => {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 0) throw new TypeError('--growth-stages must be comma-separated non-negative integers');
    return parsed;
  });
  if (stages.length === 0 || stages[0] !== 0 || stages.some((value, index) => index > 0 && value <= stages[index - 1])) throw new TypeError('--growth-stages must start at 0 and increase strictly');
  const runId = randomUUID().replaceAll('-', '').slice(0, 12);
  const db = new DatabaseSync(databasePath);
  const initialUserVersion = userVersion(db);
  const migrationStarted = performance.now();
  applyMigrations(db);
  const migrationMs = round(performance.now() - migrationStarted);
  const migratedUserVersion = userVersion(db);
  const owner = provisionOwner(db, runId);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as AddressInfo).port;
    const baseCounts = {
      saleDocuments: countRows(db, 'sale_documents'), receivableDocuments: countRows(db, 'receivable_documents'),
      receivablePaymentDocuments: countRows(db, 'receivable_payment_documents'), receivablePaymentAllocations: countRows(db, 'receivable_payment_allocations'),
      movements: countRows(db, 'movements'), journalLines: countRows(db, 'accounting_journal_lines'),
    };
    const parityAfterMigration = projectionParity(db);
    const writes = await measureSaleWrites(port, owner.headers, db, writeIterations, runId);
    const writeMicrobench = measureWriteTriggerMicrobench(db, owner.userId, microIterations, runId);
    const allocationGrowth = [];
    let insertedPairs = 0;
    for (const stage of stages) {
      const addition = addNeutralPaymentReversalPairs(db, owner.userId, stage - insertedPairs, `${runId}-s${stage}`, asOfDate);
      insertedPairs += addition.insertedPairs;
      allocationGrowth.push({
        neutralPaymentReversalPairs: insertedPairs,
        allocations: countRows(db, 'receivable_payment_allocations'),
        fixtureInsertMs: addition.durationMs,
        endpoints: await measureReadEndpoints(port, owner.headers, asOfDate, agingCustomerId, readIterations),
        readPaths: measureDirectReadPaths(db, asOfDate, agingCustomerId, readIterations),
      });
    }
    const result = {
      generatedAt: new Date().toISOString(), databasePath,
      schema: { initialUserVersion, migratedUserVersion, migrationMs },
      run: { runId, asOfDate, agingCustomerId, readIterations, writeIterations, microIterations },
      baseCounts,
      parityAfterMigration,
      writes, writeMicrobench, allocationGrowth, explainFinal: explainPlans(db, agingCustomerId),
    };
    const output = `${JSON.stringify(result, null, 2)}\n`;
    if (outPath !== undefined) writeFileSync(outPath, output);
    process.stdout.write(output);
  } finally {
    await closeServer(server);
    db.close();
  }
}
await main();
