import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const PASSWORD = 'owner test password';

async function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function owner(port: number): Promise<Record<string, string> & { userId: string }> {
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: PASSWORD, deviceName: 'owner device', locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  const cookies = bootstrap.headers['set-cookie'];
  assert.ok(Array.isArray(cookies));
  return {
    cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': bootstrap.json.csrfToken,
    userId: bootstrap.json.user.id,
  };
}

function insertJournal(db: DatabaseSync, id: string, userId: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'test', ?, 1, '2026-01-01', 'rules-sale-v2', ?, ?, 'device-pagination', ?)
  `).run(id, `JRN-${id}`, id, `hash-${id}`, userId, `journal-key-${id}`);
}

function insertOpenReceivable(db: DatabaseSync, userId: string, invoiceId: string, dueDate: string, amountMinor = 10_000): void {
  db.prepare(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES (?, ?, 1, 991, 0, 0, 0, ?, 'device-pagination')
  `).run(`sale-${invoiceId}`, `sale-key-${invoiceId}`, userId);
  insertJournal(db, `journal-${invoiceId}`, userId);
  db.prepare(`
    INSERT INTO receivable_documents(id, document_no, customer_id, source_type, sale_ref, document_date, due_date, original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key)
    VALUES (?, ?, 'cust-pagination', 'sale', ?, '2026-01-01', ?, ?, ?, 1, 'customer', ?, ?, 'device-pagination', 1, ?)
  `).run(invoiceId, `AR-${invoiceId}`, `sale-${invoiceId}`, dueDate, amountMinor, amountMinor, `journal-${invoiceId}`, userId, `invoice-key-${invoiceId}`);
}

function seedFixtureBase(db: DatabaseSync, userId: string): void {
  db.exec(`
    INSERT OR IGNORE INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM');
    INSERT OR IGNORE INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('cust-pagination', 'CUST-PAG', 'Customer Pagination', 'ctype-individual', 'ctier-umum', 'admin', '${userId}');
    INSERT OR IGNORE INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (991, 1, '${userId}', 0, 'device-pagination', 'open-pagination-991');
  `);
}

function seedTieFixture(db: DatabaseSync, userId: string): void {
  seedFixtureBase(db, userId);
  const rows = [
    ['inv-001', '2026-01-05'], ['inv-002', '2026-01-05'], ['inv-003', '2026-01-05'],
    ['inv-004', '2026-01-06'], ['inv-005', '2026-01-06'], ['inv-006', '2026-01-07'], ['inv-007', '2026-01-07'],
  ] as const;
  db.exec('BEGIN');
  try {
    for (const [invoiceId, dueDate] of rows) insertOpenReceivable(db, userId, invoiceId, dueDate);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

test('GET open-items keyset pages are deterministic complete non-duplicative and backward compatible', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await owner(port);
  seedTieFixture(db, auth.userId);

  const first = await call(port, 'GET', '/api/piutang/open-items?originLocationId=1&asOfDate=2026-01-20&limit=2', undefined, auth);
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.deepEqual(first.json.items.map((item: any) => item.invoiceId), ['inv-001', 'inv-002']);
  assert.equal(typeof first.json.nextCursor, 'string');
  assert.equal(first.json.asOfDate, '2026-01-20');

  const seen = [...first.json.items.map((item: any) => item.invoiceId)] as string[];
  let cursor = first.json.nextCursor as string | null;
  let lastPage = first.json;
  while (cursor !== null) {
    const page = await call(port, 'GET', `/api/piutang/open-items?originLocationId=1&asOfDate=2026-01-20&limit=2&cursor=${encodeURIComponent(cursor)}`, undefined, auth);
    assert.equal(page.status, 200, JSON.stringify(page.json));
    assert.ok(page.json.items.length <= 2);
    seen.push(...page.json.items.map((item: any) => item.invoiceId));
    cursor = page.json.nextCursor;
    lastPage = page.json;
  }

  assert.deepEqual(seen, ['inv-001', 'inv-002', 'inv-003', 'inv-004', 'inv-005', 'inv-006', 'inv-007']);
  assert.equal(new Set(seen).size, seen.length, 'keyset pagination must not duplicate rows across pages');
  assert.equal(lastPage.nextCursor, null);
});

test('GET open-items caps limit at 500 and rejects malformed pagination input', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await owner(port);
  seedFixtureBase(db, auth.userId);
  db.exec('BEGIN');
  try {
    for (let index = 1; index <= 505; index += 1) {
      const invoiceId = `bulk-${String(index).padStart(4, '0')}`;
      insertOpenReceivable(db, auth.userId, invoiceId, '2026-01-05');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const legacy = await call(port, 'GET', '/api/piutang/open-items?originLocationId=1&asOfDate=2026-01-20', undefined, auth);
  assert.equal(legacy.status, 200, JSON.stringify(legacy.json));
  assert.equal(legacy.json.items.length, 500);
  assert.equal(typeof legacy.json.nextCursor, 'string');

  const capped = await call(port, 'GET', '/api/piutang/open-items?originLocationId=1&asOfDate=2026-01-20&limit=999', undefined, auth);
  assert.equal(capped.status, 200, JSON.stringify(capped.json));
  assert.equal(capped.json.items.length, 500);
  assert.equal(typeof capped.json.nextCursor, 'string');

  for (const path of [
    '/api/piutang/open-items?originLocationId=1&limit=0',
    '/api/piutang/open-items?originLocationId=1&limit=abc',
    '/api/piutang/open-items?originLocationId=1&cursor=not-a-valid-cursor',
  ]) {
    const response = await call(port, 'GET', path, undefined, auth);
    assert.equal(response.status, 400, `${path}: ${JSON.stringify(response.json)}`);
  }
});
