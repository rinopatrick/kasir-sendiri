import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { insertExactInventoryMovement } from '../src/opname/stock.ts';
import {
  activateOpnameSession,
  createOpnameSession,
  submitOpnameCount,
  submitOpnameReview,
} from '../src/opname/session-service.ts';
import { closeDrawerSession, openDrawerSession } from '../src/payments.ts';
import { postPurchase } from '../src/posting.ts';
import { postReceivablePayment, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

interface ChildResult { code: number | null; stdout: string; stderr: string }
function runChild(script: string, args: string[]): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}
function rows(result: ChildResult): Array<Record<string, unknown>> {
  return result.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
}
function countRows(db: DatabaseSync, sql: string, ...params: Array<string | number>): number {
  return Number((db.prepare(sql).get(...params) as { count: number }).count);
}

async function removeDirectory(directory: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      rmSync(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw lastError;
}

test('concurrent shift close and reopen serialize without duplicate open drawers or mixed cash snapshots', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-r5-shift-race-'));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  try {
    applyMigrations(setup);
    setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
    const original = openDrawerSession(setup, {
      locationId: 1,
      cashierId: 'r5-shift-cashier',
      openingFloat: 1000,
      openingFloatMinor: '100000',
      deviceId: 'shared-shift-device',
      idempotencyKey: 'r5-shift-race-original-open',
    });
    assert.equal(original.sessionId, 1, 'helper expects the first cash session id in an isolated database');
    setup.close();

    const [closeResult, openResult] = await Promise.all([
      runChild('tests/helpers/edge-r5-shift-open-close-child.ts', [dbPath, '1', 'close']),
      runChild('tests/helpers/edge-r5-shift-open-close-child.ts', [dbPath, '2', 'open']),
    ]);
    assert.equal(closeResult.code, 0, closeResult.stderr);
    assert.equal(openResult.code, 0, openResult.stderr);
    const closeRow = rows(closeResult)[0];
    const openRow = rows(openResult)[0];
    assert.equal(closeRow.ok, true, `valid close must win or wait then commit in either order: ${JSON.stringify(closeRow)}`);

    const verify = new DatabaseSync(dbPath, { readOnly: true });
    const sessions = verify.prepare('SELECT id, opening_float, closed_at, close_idempotency_key, open_idempotency_key FROM cash_sessions ORDER BY id').all() as Array<Record<string, unknown>>;
    assert.equal(sessions[0]?.id, 1);
    assert.notEqual(sessions[0]?.closed_at, null, 'the original shift must be closed exactly once in either serialization order');
    assert.equal(sessions[0]?.close_idempotency_key, 'r5-shift-race-close');
    assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM cash_sessions WHERE device_id = 'shared-shift-device' AND location_id = 1 AND closed_at IS NULL") <= 1 ? 1 : 0, 1);
    if (openRow.ok === true) {
      assert.equal(sessions.length, 2);
      assert.equal(sessions[1]?.closed_at, null);
      assert.equal(sessions[1]?.open_idempotency_key, 'r5-shift-race-open');
      assert.notEqual(sessions[1]?.id, sessions[0]?.id);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key IN ('r5-shift-race-close','r5-shift-race-open')"), 2);
    } else {
      assert.match(String(openRow.error), /open drawer session already exists|UNIQUE constraint/);
      assert.equal(sessions.length, 1, 'if open serialized before close, its rejection must roll back rather than leave a second session');
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r5-shift-race-open'"), 0);
      assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r5-shift-race-close'"), 1);
    }
    assert.equal(Number(sessions[0]?.opening_float), 1000, 'close snapshot remains scoped to the original shift float');
    verify.close();
  } finally {
    try { setup.close(); } catch { /* already closed */ }
    await removeDirectory(directory);
  }
});

function insertInvoiceJournal(db: DatabaseSync, id: string): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key
    ) VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', 'user-counter', 'dev-counter', ?)
  `).run(id, `JRN-TEST-${id}`, id, id);
}

function piutangFixture() {
  const db = openIdentityTestDb();
  const actorContext = seedIdentityActor(db, {
    userId: 'user-counter',
    roleKey: 'owner',
    deviceType: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    sessionId: 'ses-counter',
  });
  db.exec(`
    INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES ('customer-1', 'CUST-1', 'Customer One', 'ctype-individual', 'ctier-umum', 'admin', 'user-counter');
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('customer-1', 'customer', 'Customer One', 1, 'user-counter');
  `);
  const drawer = openDrawerSession(db, {
    locationId: 1,
    cashierId: actorContext.userId,
    openingFloat: 0,
    openingFloatMinor: '0',
    deviceId: 'dev-counter',
    idempotencyKey: 'r5-quantum-open-drawer',
  });
  db.prepare(`
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-inv-quantum', 'sale-key-inv-quantum', 1, ?, 0, 0, 0, 'user-counter', 'dev-counter')
  `).run(drawer.sessionId);
  insertInvoiceJournal(db, 'journal-inv-quantum');
  db.prepare(`
    INSERT INTO receivable_documents(
      id, document_no, customer_id, source_type, sale_ref, document_date, due_date,
      original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source,
      journal_id, actor_user_id, actor_device_id, idempotency_key
    ) VALUES ('inv-quantum', 'AR-inv-quantum', 'customer-1', 'sale', 'sale-inv-quantum', '2026-01-01', '2026-01-11', 101, 101, 1, 'customer', 'journal-inv-quantum', 'user-counter', 'dev-counter', 'invoice-key-inv-quantum')
  `).run();
  return { db, actorContext, drawer };
}

function quantumPayment(overrides: Partial<PostReceivablePaymentInput>): PostReceivablePaymentInput {
  return {
    customerId: 'customer-1',
    collectionContext: 'counter',
    locationId: 1,
    deviceId: 'dev-counter',
    cashSessionId: 1,
    idempotencyKey: 'r5-quantum-payment',
    tenders: [{ channelCode: 'cash', grossMinor: 1n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-quantum', amountMinor: 1n }],
    ...overrides,
  };
}

test('piutang final one-minor quantum is exact: over-allocation rolls back then net tender pays to zero', () => {
  const { db, actorContext, drawer } = piutangFixture();
  const first = postReceivablePayment(db, quantumPayment({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'r5-quantum-partial',
    tenders: [{ channelCode: 'cash', grossMinor: 100n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-quantum', amountMinor: 100n }],
  }), actorContext);
  assert.equal(first.outstandingByReceivableId['inv-quantum'], '1');

  const beforePayments = countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_documents');
  const beforeAllocations = countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_allocations');
  assert.throws(() => postReceivablePayment(db, quantumPayment({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'r5-quantum-final',
    tenders: [{ channelCode: 'cash', grossMinor: 3n, changeMinor: 1n }],
    allocations: [{ receivableId: 'inv-quantum', amountMinor: 2n }],
  }), actorContext), /allocation over-allocation exceeds outstanding/);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_documents'), beforePayments);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_allocations'), beforeAllocations);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r5-quantum-final'"), 0);

  const input = quantumPayment({
    cashSessionId: drawer.sessionId,
    idempotencyKey: 'r5-quantum-final',
    tenders: [{ channelCode: 'cash', grossMinor: 2n, changeMinor: 1n }],
    allocations: [{ receivableId: 'inv-quantum', amountMinor: 1n }],
  });
  const final = postReceivablePayment(db, input, actorContext);
  assert.equal(final.totalTenderedMinor, '2');
  assert.equal(final.cashChangeMinor, '1');
  assert.equal(final.totalAllocatedMinor, '1');
  assert.equal(final.outstandingByReceivableId['inv-quantum'], '0');
  const projection = db.prepare("SELECT outstanding_minor, derived_status FROM receivable_outstanding_projection WHERE receivable_id = 'inv-quantum'").get() as { outstanding_minor: number | bigint; derived_status: string };
  assert.equal(Number(projection.outstanding_minor), 0);
  assert.equal(projection.derived_status, 'paid');
  const replay = postReceivablePayment(db, input, actorContext);
  assert.equal(replay.replay, true);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM receivable_payment_documents'), beforePayments + 1);
  db.close();
});

function opnameFixture() {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'R5-OP', 'round five opname item', 1000, 'pcs')");
  const creator = seedIdentityActor(db, { userId: 'r5-op-creator', roleKey: 'owner', locationId: 1 });
  const counterA = seedIdentityActor(db, { userId: 'r5-op-counter-a', roleKey: 'owner', locationId: 1 });
  const counterB = seedIdentityActor(db, { userId: 'r5-op-counter-b', roleKey: 'owner', locationId: 1 });
  const reviewer = seedIdentityActor(db, { userId: 'r5-op-reviewer', roleKey: 'owner', locationId: 1 });
  insertExactInventoryMovement(db, {
    type: 'purchase', itemId: 1, qtyExact: '10', fromLocationId: null, toLocationId: 1,
    unitCostMinor: '100', refId: 'r5-opname-seed-purchase', idempotencyKey: 'r5-opname-seed-purchase', actor: creator,
  });
  const created = createOpnameSession(db, creator, { locationId: 1, countMode: 'blind', itemIds: [1], idempotencyKey: 'r5-opname-create' });
  const active = activateOpnameSession(db, creator, { sessionId: created.sessionId, expectedSessionVersion: created.version });
  return { db, creator, counterA, counterB, reviewer, session: active, line: active.lines[0] };
}

test('opname count idempotency is user-isolated and a second user recount preserves both observations', () => {
  const { db, counterA, counterB, reviewer, session, line } = opnameFixture();
  submitOpnameCount(db, counterA, {
    sessionId: session.sessionId, lineId: line.id, countedQty: '9', note: 'hitungan pertama',
    idempotencyKey: 'r5-opname-shared-count-key', expectedSessionVersion: session.version,
  });
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM stock_opname_count_observations'), 1);
  assert.throws(() => submitOpnameCount(db, counterB, {
    sessionId: session.sessionId, lineId: line.id, countedQty: '9', note: 'hitungan pertama',
    idempotencyKey: 'r5-opname-shared-count-key', expectedSessionVersion: session.version,
  }), /idempotency key conflict/);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM stock_opname_count_observations'), 1);

  const recountState = submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'recount', note: 'hitung ulang oleh petugas kedua' }],
  });
  assert.equal(recountState.status, 'counting');
  submitOpnameCount(db, counterB, {
    sessionId: session.sessionId, lineId: line.id, countedQty: '9', note: 'hitungan kedua independen',
    idempotencyKey: 'r5-opname-second-count-key', expectedSessionVersion: recountState.version,
  });
  const observations = db.prepare('SELECT attempt_no, actor_user_id, counted_qty_scaled, note FROM stock_opname_count_observations ORDER BY attempt_no').all() as Array<Record<string, unknown>>;
  assert.equal(observations.length, 2);
  assert.equal(observations[0]?.actor_user_id, counterA.userId);
  assert.equal(observations[1]?.actor_user_id, counterB.userId);
  assert.equal(Number(observations[0]?.counted_qty_scaled), 9_000_000);
  assert.equal(Number(observations[1]?.counted_qty_scaled), 9_000_000);
  assert.equal(observations[0]?.note, 'hitungan pertama');

  const reviewed = submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: recountState.version,
    decisions: [{ lineId: line.id, action: 'accept', reasonCode: 'selisih_opname', note: 'hitungan kedua dikonfirmasi' }],
  });
  assert.equal(reviewed.status, 'in_review');
  assert.equal(reviewed.lines[0]?.state, 'accepted');
  assert.equal(reviewed.lines[0]?.varianceQty, '-1');
  db.close();
});

test('expired session actor snapshot is revalidated inside the opname mutation transaction and writes nothing', () => {
  const { db, counterA, session, line } = opnameFixture();
  db.prepare("UPDATE auth_sessions SET expires_at = '2000-01-01T00:00:00.000Z', idle_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(counterA.sessionId);
  assert.throws(() => submitOpnameCount(db, counterA, {
    sessionId: session.sessionId, lineId: line.id, countedQty: '10',
    idempotencyKey: 'r5-opname-expired-count', expectedSessionVersion: session.version,
  }), /access denied/);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM stock_opname_count_observations'), 0);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'opname:v1:count:r5-opname-expired-count'"), 0);
  const persistedLine = db.prepare('SELECT state, version FROM stock_opname_lines WHERE id = ?').get(line.id) as { state: string; version: number };
  assert.equal(persistedLine.state, 'pending');
  assert.equal(persistedLine.version, 1);
  const persistedSession = db.prepare('SELECT status, version FROM stock_opname_sessions WHERE id = ?').get(session.sessionId) as { status: string; version: number };
  assert.equal(persistedSession.status, 'counting');
  assert.equal(persistedSession.version, session.version);
  db.close();
});

function callRaw(port: number, method: string, pathName: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: pathName, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}
function callJson(port: number, method: string, pathName: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path: pathName, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}
function cookies(headers: IncomingHttpHeaders): string {
  const values = headers['set-cookie'];
  assert.ok(Array.isArray(values));
  return values.map((value) => value.split(';')[0]).join('; ');
}
async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
function numericQuantityCell(text: string): number {
  const match = /(-?\d+(?:\.\d+)?)$/.exec(text.trim());
  assert.ok(match, `quantity cell must end in a numeric projection: ${text}`);
  return Number(match[1]);
}

test('stock export under concurrent purchase writes stays a complete internally consistent CSV snapshot', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-r5-export-race-'));
  const dbPath = path.join(directory, 'shared.db');
  const db = new DatabaseSync(dbPath);
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const bootstrap = await callJson(port, 'POST', '/api/auth/bootstrap-owner', {
      username: 'owner', displayName: 'Owner', password: 'owner test password', deviceName: 'owner device', locationId: 1,
    });
    assert.equal(bootstrap.status, 201, JSON.stringify(bootstrap.json));
    const auth = { cookie: cookies(bootstrap.headers), 'x-csrf-token': bootstrap.json.csrfToken };
    const writerContext: ActorContext = {
      userId: bootstrap.json.user.id,
      username: 'owner',
      displayName: 'Owner',
      sessionId: bootstrap.json.session.id,
      deviceId: bootstrap.json.device.id,
      deviceType: bootstrap.json.device.type,
      locationId: 1,
      roles: [],
      isRemote: false,
      authVersion: 1,
      credentialKind: 'password',
    };

    postPurchase(db, {
      itemId: 1,
      locationId: 1,
      qty: 1,
      unitCost: 10,
      actor: { id: writerContext.userId, permissions: ['inventory.purchase.create'], deviceId: writerContext.deviceId, sessionId: writerContext.sessionId },
      actorContext: writerContext,
      settlement: { kind: 'paid_now', channelCode: 'cash' },
      deviceId: writerContext.deviceId,
      idempotencyKey: 'r5-export-seed-purchase',
      exactInput: { qty: '1.000000', unitCostMinor: '1000' },
    });

    const writer = runChild('tests/helpers/edge-r5-purchase-writer-child.ts', [dbPath, JSON.stringify(writerContext), '24']);
    const responses = [];
    for (let index = 0; index < 8; index += 1) {
      responses.push(await callRaw(port, 'GET', '/api/items/1/movements/export?view=kartu-stok&locationId=1', auth));
    }
    const writerResult = await writer;
    assert.equal(writerResult.code, 0, writerResult.stderr);
    const writerRow = rows(writerResult)[0];
    assert.equal(writerRow.ok, true, JSON.stringify(writerRow));
    assert.equal(writerRow.written, 24);

    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.deepEqual([...response.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      const lines = response.body.subarray(3).toString('utf8').trimEnd().split('\r\n');
      assert.equal(lines[0], 'Tanggal,Kantor,Jenis,No/Ref,Keterangan,Masuk,Keluar,Saldo,Status Kuantitas,Biaya Satuan (minor),Harga Jual (minor),Diskon (%)');
      const summaryIndex = lines.indexOf('RINGKASAN');
      assert.ok(summaryIndex > 1, `export must contain detail rows and a summary: ${lines.join('\n')}`);
      const detail = lines.slice(1, summaryIndex).map((line) => line.split(','));
      let previous = 0;
      let totalIn = 0;
      let totalOut = 0;
      for (const cells of detail) {
        const inQty = cells[5] === '' ? 0 : numericQuantityCell(cells[5]);
        const outQty = cells[6] === '' ? 0 : numericQuantityCell(cells[6]);
        const saldo = numericQuantityCell(cells[7]);
        assert.equal(saldo, previous + inQty - outQty, `running stock balance must be internally consistent: ${lines.join('\n')}`);
        previous = saldo;
        totalIn += inQty;
        totalOut += outQty;
      }
      const summary = new Map(lines.slice(summaryIndex + 1).map((line) => {
        const cells = line.split(',');
        return [cells[0], cells.slice(1).join(',')] as const;
      }));
      assert.equal(numericQuantityCell(summary.get('Total masuk') ?? ''), totalIn);
      assert.equal(numericQuantityCell(summary.get('Total keluar') ?? ''), totalOut);
      assert.equal(numericQuantityCell(summary.get('Saldo akhir') ?? ''), previous);
      assert.equal(numericQuantityCell(summary.get('Saldo awal') ?? ''), 0);
    }
  } finally {
    await closeServer(server);
    try { db.close(); } catch { /* already closed */ }
    await removeDirectory(directory);
  }
});
