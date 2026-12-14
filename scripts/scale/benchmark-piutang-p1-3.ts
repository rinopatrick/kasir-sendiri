import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { createServer } from '../../src/server/http.ts';
import { ensureDevSeed } from '../../src/server/seed.ts';
import { getCustomerReceivableExposure, listOpenReceivableItems } from '../../src/receivables/read-models.ts';
import { readOpenItems } from '../../src/receivable-reminders/store.ts';

const PASSWORD = 'owner benchmark password';

interface HttpResult {
  status: number;
  text: string;
  durationMs: number;
}

interface EndpointMeasurement {
  path: string;
  iterations: number;
  payloadBytes: number;
  rowsOrCount: number;
  ms: { min: number; p50: number; p95: number; max: number; mean: number };
}

function argNumber(name: string, fallback: number): number {
  const index = process.argv.indexOf(name);
  if (index < 0) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${name} must be a positive integer`);
  return value;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1))];
}

function stats(samples: readonly number[]): EndpointMeasurement['ms'] {
  const sorted = [...samples].sort((left, right) => left - right);
  return {
    min: round(sorted[0] ?? 0),
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1] ?? 0),
    mean: round(samples.reduce((sum, sample) => sum + sample, 0) / Math.max(1, samples.length)),
  };
}

function call(port: number, path: string, cookie: string): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const req = request({ host: '127.0.0.1', port, path, method: 'GET', headers: { cookie } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text, durationMs: performance.now() - started }));
    });
    req.on('error', reject);
    req.end();
  });
}

function postBootstrap(port: number): Promise<{ status: number; json: any; cookie: string }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ username: 'benchowner', displayName: 'Benchmark Owner', password: PASSWORD, deviceName: 'benchmark device', locationId: 1 });
    const req = request({ host: '127.0.0.1', port, path: '/api/auth/bootstrap-owner', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => {
        const cookies = res.headers['set-cookie'];
        resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, cookie: Array.isArray(cookies) ? cookies.map((cookie) => cookie.split(';')[0]).join('; ') : '' });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function seedBenchmark(db: DatabaseSync, ownerUserId: string, documentCount: number, businessDate: string): { receivableDocuments: number; allocations: number; seedMs: number } {
  const started = performance.now();
  db.exec(`
    INSERT OR IGNORE INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM'), (2, 'Cabang Timur', 'CBT'), (3, 'Cabang Barat', 'CBB');
    INSERT OR IGNORE INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (991, 1, '${ownerUserId}', 0, 'bench-device', 'bench-open-991');
  `);
  const customerStatement = db.prepare(`
    INSERT OR IGNORE INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES (?, ?, ?, 'ctype-individual', 'ctier-umum', 'admin', ?)
  `);
  for (let index = 1; index <= 100; index += 1) customerStatement.run(`bench-customer-${index}`, `BC${index}`, `Benchmark Customer ${index}`, ownerUserId);

  const journalStatement = db.prepare(`
    INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'bench', ?, 1, '2026-01-01', 'rules-sale-v2', ?, ?, 'bench-device', ?)
  `);
  const saleStatement = db.prepare('INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id) VALUES (?, ?, ?, 991, 0, 0, 0, ?, ?)');
  const receivableStatement = db.prepare(`
    INSERT INTO receivable_documents(id, document_no, customer_id, source_type, sale_ref, document_date, due_date, original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key)
    VALUES (?, ?, ?, 'sale', ?, ?, ?, ?, ?, ?, 'customer', ?, ?, 'bench-device', ?, ?)
  `);
  const paymentStatement = db.prepare(`
    INSERT INTO receivable_payment_documents(id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id, cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key)
    VALUES (?, ?, ?, 'payment', 'counter', ?, ?, 'bench-device', 991, 'none', ?, 0, ?, ?, ?, 'bench-device', ?, ?)
  `);
  const tenderStatement = db.prepare('INSERT INTO receivable_payment_tenders(id, payment_document_id, line_no, channel_code, custody, gross_minor, change_minor, idempotency_key) VALUES (?, ?, 1, ?, ?, ?, 0, ?)');
  const allocationStatement = db.prepare('INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key) VALUES (?, ?, 1, ?, ?, ?, ?, ?)');

  let allocations = 0;
  db.exec('BEGIN');
  try {
    for (let index = 1; index <= documentCount; index += 1) {
      const invoiceId = `bench-inv-${String(index).padStart(6, '0')}`;
      const locationId = (index % 3) + 1;
      const customerId = `bench-customer-${(index % 100) + 1}`;
      const amount = 100_000 + (index % 97) * 1_000;
      const modulo = index % 10;
      const dueOffset = modulo === 0 ? 7 : modulo === 1 ? 1 : modulo === 2 ? 0 : modulo >= 3 && modulo <= 6 ? -(1 + (index % 30)) : 30 + (index % 20);
      const dueDate = addDays(businessDate, dueOffset);
      const documentDate = addDays(dueDate, -14);
      saleStatement.run(`sale-${invoiceId}`, `sale-key-${invoiceId}`, locationId, ownerUserId, 'bench-device');
      journalStatement.run(`journal-inv-${invoiceId}`, `JRN-inv-${invoiceId}`, invoiceId, `hash-inv-${invoiceId}`, ownerUserId, `journal-key-inv-${invoiceId}`);
      receivableStatement.run(invoiceId, `AR-${invoiceId}`, customerId, `sale-${invoiceId}`, documentDate, dueDate, amount, amount, locationId, `journal-inv-${invoiceId}`, ownerUserId, locationId, `invoice-key-${invoiceId}`);

      const paymentAmount = index % 7 === 0 ? amount : index % 5 === 0 ? Math.floor(amount / 2) : 0;
      if (paymentAmount > 0) {
        const paymentId = `bench-pay-${invoiceId}`;
        const journalId = `journal-pay-${invoiceId}`;
        journalStatement.run(journalId, `JRN-pay-${invoiceId}`, paymentId, `hash-pay-${invoiceId}`, ownerUserId, `journal-key-pay-${invoiceId}`);
        paymentStatement.run(paymentId, `PTG-${invoiceId}`, customerId, `${businessDate}T08:00:00.000Z`, locationId, paymentAmount, paymentAmount, journalId, ownerUserId, locationId, `payment-key-${invoiceId}`);
        tenderStatement.run(`bench-tender-${invoiceId}`, paymentId, 'cash', 'cash_drawer', paymentAmount, `tender-key-${invoiceId}`);
        allocationStatement.run(`bench-alloc-${invoiceId}`, paymentId, invoiceId, 'payment', paymentAmount, locationId, `allocation-key-${invoiceId}`);
        allocations += 1;
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { receivableDocuments: documentCount, allocations, seedMs: round(performance.now() - started) };
}

async function measure(port: number, path: string, cookie: string, iterations: number, rowsOrCount: (json: any) => number): Promise<EndpointMeasurement> {
  for (let index = 0; index < 3; index += 1) await call(port, path, cookie);
  const samples: number[] = [];
  let first: HttpResult | undefined;
  for (let index = 0; index < iterations; index += 1) {
    const result = await call(port, path, cookie);
    if (result.status !== 200) throw new Error(`${path} returned ${result.status}: ${result.text.slice(0, 300)}`);
    first ??= result;
    samples.push(result.durationMs);
  }
  const json = JSON.parse(first!.text);
  return { path, iterations, payloadBytes: Buffer.byteLength(first!.text), rowsOrCount: rowsOrCount(json), ms: stats(samples) };
}

function measureSamples(iterations: number, operation: () => unknown): EndpointMeasurement['ms'] {
  for (let index = 0; index < 3; index += 1) operation();
  const samples: number[] = [];
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now();
    operation();
    samples.push(performance.now() - started);
  }
  return stats(samples);
}

function measureReadPaths(db: DatabaseSync, businessDate: string, iterations: number) {
  return {
    openItems: {
      rowsOrCount: 500,
      ms: measureSamples(iterations, () => listOpenReceivableItems(db, {
        asOfDate: businessDate,
        originLocationIds: [1],
        limit: 501,
      })),
    },
    customerExposureAging: {
      ms: measureSamples(iterations, () => getCustomerReceivableExposure(db, 'bench-customer-1', businessDate)),
    },
    reminderSource: {
      ms: measureSamples(iterations, () => readOpenItems(db, { locationIds: [1], openOnly: true })),
    },
  };
}

function addNeutralPaymentReversalPairs(db: DatabaseSync, ownerUserId: string, businessDate: string, count: number): number {
  if (count === 0) return 0;
  const candidates = db.prepare(`
    SELECT rd.id, rd.customer_id, rd.origin_location_id
    FROM receivable_documents rd
    WHERE NOT EXISTS (SELECT 1 FROM receivable_payment_allocations pa WHERE pa.receivable_id = rd.id)
    ORDER BY rd.id
    LIMIT ?
  `).all(count) as Array<{ id: string; customer_id: string; origin_location_id: number }>;
  if (candidates.length < count) throw new Error(`only ${candidates.length} unallocated receivables available for growth benchmark`);
  const byCustomer = new Map<string, typeof candidates>();
  for (const candidate of candidates) {
    const group = byCustomer.get(candidate.customer_id) ?? [];
    group.push(candidate);
    byCustomer.set(candidate.customer_id, group);
  }
  const journalStatement = db.prepare(`
    INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'bench-growth', ?, 1, '2026-01-01', 'rules-sale-v2', ?, ?, 'bench-device', ?)
  `);
  const paymentStatement = db.prepare(`
    INSERT INTO receivable_payment_documents(id, payment_no, customer_id, document_kind, collection_context, received_at, location_id, device_id, cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key)
    VALUES (?, ?, ?, 'payment', 'counter', ?, 1, 'bench-device', 991, 'none', ?, 0, ?, ?, ?, 'bench-device', 1, ?)
  `);
  const reversalStatement = db.prepare(`
    INSERT INTO receivable_payment_documents(id, payment_no, customer_id, document_kind, reversal_of_payment_id, collection_context, received_at, location_id, device_id, cash_session_id, overpayment_outcome, total_tendered_minor, cash_change_minor, total_allocated_minor, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key)
    VALUES (?, ?, ?, 'reversal', ?, 'counter', ?, 1, 'bench-device', 991, 'none', ?, 0, ?, ?, ?, 'bench-device', 1, ?)
  `);
  const allocationStatement = db.prepare('INSERT INTO receivable_payment_allocations(id, payment_document_id, line_no, receivable_id, allocation_type, amount_minor, origin_location_id, idempotency_key) VALUES (?, ?, ?, ?, ?, 1, ?, ?)');
  db.exec('BEGIN');
  try {
    for (const [customerId, group] of byCustomer) {
      const batchKey = group[0].id;
      const paymentId = `growth-pay-${batchKey}`;
      const reversalId = `growth-rev-${batchKey}`;
      const paymentJournalId = `growth-journal-pay-${batchKey}`;
      const reversalJournalId = `growth-journal-rev-${batchKey}`;
      const receivedAt = `${businessDate}T09:00:00.000Z`;
      journalStatement.run(paymentJournalId, `JRN-gp-${batchKey}`, paymentId, `hash-gp-${batchKey}`, ownerUserId, `growth-journal-pay-key-${batchKey}`);
      paymentStatement.run(paymentId, `PTG-G-${batchKey}`, customerId, receivedAt, group.length, group.length, paymentJournalId, ownerUserId, `growth-payment-key-${batchKey}`);
      group.forEach((candidate, index) => {
        allocationStatement.run(`growth-alloc-pay-${candidate.id}`, paymentId, index + 1, candidate.id, 'payment', candidate.origin_location_id, `growth-alloc-pay-key-${candidate.id}`);
      });
      journalStatement.run(reversalJournalId, `JRN-gr-${batchKey}`, reversalId, `hash-gr-${batchKey}`, ownerUserId, `growth-journal-rev-key-${batchKey}`);
      reversalStatement.run(reversalId, `PTG-GR-${batchKey}`, customerId, paymentId, receivedAt, group.length, group.length, reversalJournalId, ownerUserId, `growth-reversal-key-${batchKey}`);
      group.forEach((candidate, index) => {
        allocationStatement.run(`growth-alloc-rev-${candidate.id}`, reversalId, index + 1, candidate.id, 'reversal', candidate.origin_location_id, `growth-alloc-rev-key-${candidate.id}`);
      });
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return candidates.length;
}

function allocationCount(db: DatabaseSync): number {
  return Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_allocations').get() as { count: number }).count);
}

async function main(): Promise<void> {
  const documentCount = argNumber('--documents', 8_400);
  const iterations = argNumber('--iterations', 30);
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = (server.address() as AddressInfo).port;
    const bootstrap = await postBootstrap(port);
    if (bootstrap.status !== 201) throw new Error(`bootstrap failed: ${bootstrap.status}`);
    const businessDate = new Date().toISOString().slice(0, 10);
    const seed = seedBenchmark(db, String(bootstrap.json.user.id), documentCount, businessDate);
    const growthSpec = argValue('--growth-stages');
    const result: Record<string, unknown> = {
      generatedAt: new Date().toISOString(),
      businessDate,
      profile: { receivableDocuments: seed.receivableDocuments, allocations: seed.allocations, locations: 3, iterations },
      seedMs: seed.seedMs,
    };
    if (growthSpec === undefined) {
      const openItems = await measure(port, `/api/piutang/open-items?asOfDate=${businessDate}`, bootstrap.cookie, iterations, (json) => json.items.length);
      const digest = await measure(port, '/api/piutang/reminders/digest?locationId=1', bootstrap.cookie, iterations, (json) => json.totalCount);
      result.endpoints = { openItems, digest };
    } else {
      const stages = growthSpec.split(',').map((value) => {
        const parsed = Number(value);
        if (!Number.isSafeInteger(parsed) || parsed < 0) throw new TypeError('--growth-stages must be comma-separated non-negative integers');
        return parsed;
      });
      if (stages.length === 0 || stages[0] !== 0 || stages.some((value, index) => index > 0 && value <= stages[index - 1])) {
        throw new TypeError('--growth-stages must start at 0 and increase strictly');
      }
      let insertedPairs = 0;
      const allocationGrowth = [];
      for (const stage of stages) {
        insertedPairs += addNeutralPaymentReversalPairs(db, String(bootstrap.json.user.id), businessDate, stage - insertedPairs);
        allocationGrowth.push({
          neutralPaymentReversalPairs: insertedPairs,
          allocations: allocationCount(db),
          readPaths: measureReadPaths(db, businessDate, iterations),
        });
      }
      result.allocationGrowth = allocationGrowth;
    }
    const output = `${JSON.stringify(result, null, 2)}\n`;
    const outPath = argValue('--out');
    if (outPath) writeFileSync(outPath, output);
    process.stdout.write(output);
  } finally {
    await close(server);
    db.close();
  }
}

await main();
