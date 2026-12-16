import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { IncomingHttpHeaders, Server } from 'node:http';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decideDrawerVariance, listDrawerVarianceExceptions } from '../src/accounting/drawer-reconciliation.ts';
import { applyMigrations } from '../src/db/schema.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { closeDrawerSession, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, type PostingPolicy } from '../src/posting.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const policy: PostingPolicy = { allowNegativeStock: false };

function countRows(db: DatabaseSync, sql: string, ...params: Array<string | number>): number {
  return Number((db.prepare(sql).get(...params) as { count: number }).count);
}

function stockAt(db: DatabaseSync, itemId: number, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = ? AND location_id = ?').get(itemId, locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

test('drawer open and close preserve zero/one-minor boundaries while sub-minor failures do not consume idempotency keys', () => {
  const db = openIdentityTestDb();
  const actor = testActor(['drawer.close'], { id: 'r3-cashier', deviceId: 'r3-device-a', sessionId: 'r3-session-a' });
  postingActorContext(db, actor, 1);

  assert.throws(() => openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.id,
    openingFloat: 0.001,
    deviceId: actor.deviceId ?? 'r3-device-a',
    idempotencyKey: 'r3-open-subminor',
  }), /legacy drawer money precision unsupported/);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r3-open-subminor'"), 0);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM cash_sessions'), 0);

  const opened = openDrawerSession(db, {
    locationId: 1,
    cashierId: actor.id,
    openingFloat: 0,
    openingFloatMinor: '0',
    deviceId: actor.deviceId ?? 'r3-device-a',
    idempotencyKey: 'r3-open-zero',
  });
  assert.equal(opened.openingFloat, 0);

  const invalidClose = {
    sessionId: opened.sessionId,
    countedCash: 0.001,
    actor,
    deviceId: actor.deviceId ?? 'r3-device-a',
    idempotencyKey: 'r3-close-boundary',
  };
  assert.throws(() => closeDrawerSession(db, invalidClose), /legacy drawer money precision unsupported/);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r3-close-boundary'"), 0);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM cash_sessions WHERE id = ? AND closed_at IS NULL', opened.sessionId), 1);

  const closeInput = {
    ...invalidClose,
    countedCash: 0.01,
    countedCashMinor: '1',
  };
  const closed = closeDrawerSession(db, closeInput);
  assert.equal(closed.expectedCash, 0);
  assert.equal(closed.countedCash, 0.01);
  assert.equal(closed.difference, 0.01);
  const replay = closeDrawerSession(db, closeInput);
  assert.equal(replay.sessionId, closed.sessionId);
  assert.equal(replay.difference, closed.difference);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r3-close-boundary'"), 1);
  db.close();
});

function seedSecondDeviceSession(db: DatabaseSync, first: ActorContext, suffix: string): ActorContext {
  const deviceId = `${first.userId}-device-${suffix}`;
  const sessionId = `${first.userId}-session-${suffix}`;
  db.prepare(`
    INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
    VALUES (?, ?, ?, ?, 'active', ?, ?)
  `).run(deviceId, `Device ${deviceId}`, first.deviceType, first.locationId, `secret-${deviceId}`, first.userId);
  db.prepare(`
    INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
  `).run(sessionId, first.userId, deviceId, `token-${sessionId}`, `csrf-${sessionId}`, first.isRemote ? 1 : 0, first.credentialKind);
  return { ...first, deviceId, sessionId };
}

test('same user on a second device cannot reuse or cross-post the first device drawer and conflicting keys fail atomically', () => {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'R3-MD', 'multi device item', 1000, 'pcs')");
  const firstContext = seedIdentityActor(db, {
    userId: 'r3-multi-user',
    roleKey: 'owner',
    deviceType: 'counter',
    locationId: 1,
    deviceId: 'r3-device-first',
    sessionId: 'r3-session-first',
  });
  const secondContext = seedSecondDeviceSession(db, firstContext, 'second');
  const firstActor = testActor(['inventory.purchase.create', 'sale.create', 'drawer.close'], { id: firstContext.userId, deviceId: firstContext.deviceId, sessionId: firstContext.sessionId });
  const secondActor = testActor(['sale.create', 'drawer.close'], { id: firstContext.userId, deviceId: secondContext.deviceId, sessionId: secondContext.sessionId });
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 5,
    unitCost: 100,
    actor: firstActor,
    actorContext: firstContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: firstContext.deviceId,
    idempotencyKey: 'r3-multi-device-purchase',
  });

  const firstDrawer = openDrawerSession(db, { locationId: 1, cashierId: firstContext.userId, openingFloat: 100, deviceId: firstContext.deviceId, idempotencyKey: 'r3-open-first-device' });
  const secondDrawer = openDrawerSession(db, { locationId: 1, cashierId: firstContext.userId, openingFloat: 200, deviceId: secondContext.deviceId, idempotencyKey: 'r3-open-second-device' });
  assert.notEqual(firstDrawer.sessionId, secondDrawer.sessionId);

  const firstSaleInput = {
    locationId: 1,
    cashSessionId: firstDrawer.sessionId,
    actor: firstActor,
    actorContext: firstContext,
    deviceId: firstContext.deviceId,
    idempotencyKey: 'r3-shared-sale-key',
    lines: [{ itemId: 1, qty: 1, unitPrice: 1000 }],
    payments: [{ channelCode: 'cash', amount: 1000 }],
  };
  postSaleDocument(db, firstSaleInput, policy);
  assert.equal(stockAt(db, 1, 1), 4);

  assert.throws(() => postSaleDocument(db, {
    ...firstSaleInput,
    cashSessionId: secondDrawer.sessionId,
    actor: secondActor,
    actorContext: secondContext,
    deviceId: secondContext.deviceId,
  }, policy), /idempotency key conflict/);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM sale_documents WHERE idempotency_key = 'r3-shared-sale-key'"), 1);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'"), 1);
  assert.equal(stockAt(db, 1, 1), 4);

  assert.throws(() => postSaleDocument(db, {
    ...firstSaleInput,
    idempotencyKey: 'r3-cross-device-sale',
    actor: secondActor,
    actorContext: secondContext,
    deviceId: secondContext.deviceId,
  }, policy), /drawer session device mismatch/);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r3-cross-device-sale'"), 0);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'"), 1);
  assert.equal(stockAt(db, 1, 1), 4);

  assert.throws(() => closeDrawerSession(db, {
    sessionId: firstDrawer.sessionId,
    countedCash: 1100,
    actor: secondActor,
    deviceId: secondContext.deviceId,
    idempotencyKey: 'r3-cross-device-close',
  }), /drawer session device mismatch/);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r3-cross-device-close'"), 0);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM cash_sessions WHERE id = ? AND closed_at IS NULL', firstDrawer.sessionId), 1);

  const closed = closeDrawerSession(db, {
    sessionId: firstDrawer.sessionId,
    countedCash: 1100,
    actor: firstActor,
    deviceId: firstContext.deviceId,
    idempotencyKey: 'r3-close-first-device',
  });
  assert.equal(closed.expectedCash, 1100);
  assert.equal(closed.difference, 0);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM cash_sessions WHERE id = ? AND closed_at IS NULL', secondDrawer.sessionId), 1);
  db.close();
});

interface ChildResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runChild(script: string, args: string[]): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function parseChildRows(result: ChildResult): Array<Record<string, unknown>> {
  return result.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
}

test('two writer processes cannot open duplicate cash sessions for one device and location', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-r3-open-race-'));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  try {
    applyMigrations(setup);
    setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
    setup.close();

    const [first, second] = await Promise.all([
      runChild('tests/helpers/edge-r3-drawer-open-child.ts', [dbPath, '1']),
      runChild('tests/helpers/edge-r3-drawer-open-child.ts', [dbPath, '2']),
    ]);
    assert.equal(first.code, 0, `first open child stderr: ${first.stderr}`);
    assert.equal(second.code, 0, `second open child stderr: ${second.stderr}`);
    const rows = [...parseChildRows(first), ...parseChildRows(second)];
    assert.equal(rows.length, 2);
    assert.equal(rows.filter((row) => row.ok === true).length, 1, `expected exactly one winner, got ${JSON.stringify(rows)}`);
    const loser = rows.find((row) => row.ok !== true);
    assert.match(String(loser?.error), /open drawer session already exists|UNIQUE constraint/);

    const verify = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(countRows(verify, 'SELECT COUNT(*) AS count FROM cash_sessions'), 1);
    assert.equal(countRows(verify, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key LIKE 'r3-open-race-%'"), 1);
    const session = verify.prepare('SELECT location_id AS locationId, device_id AS deviceId, closed_at AS closedAt FROM cash_sessions').get() as { locationId: number; deviceId: string; closedAt: string | null };
    assert.equal(session.locationId, 1);
    assert.equal(session.deviceId, 'shared-counter-device');
    assert.equal(session.closedAt, null);
    verify.close();
  } finally {
    try { setup.close(); } catch { /* already closed after setup */ }
    rmSync(directory, { recursive: true, force: true });
  }
});

function drawerFixture() {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'r3-owner', roleKey: 'owner', locationId: 1 });
  seedIdentityActor(db, { userId: 'r3-cashier-user', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  return { db, owner };
}

function closedSession(db: DatabaseSync, difference: number, suffix: string): number {
  const result = db.prepare(`
    INSERT INTO cash_sessions(
      location_id, cashier_id, opening_float, opened_at, closed_at, expected_cash, counted_cash,
      difference, closed_by, device_id, open_idempotency_key, close_idempotency_key
    ) VALUES (1, 'r3-cashier-user', 100, '2026-12-06T08:00:00.000Z', '2026-12-06T18:00:00.000Z', 100, ?, ?, 'r3-cashier-user', 'dev', ?, ?)
  `).run(100 + difference, difference, `r3-open-${suffix}`, `r3-close-${suffix}`);
  return Number(result.lastInsertRowid);
}

test('drawer variance approval threshold is exact at the one-minor boundary', () => {
  const { db, owner } = drawerFixture();
  db.prepare(`
    INSERT INTO auth_policy_rules(id, action_type, subject_type, metric, operator, limit_value, requires_approval, active, created_by)
    VALUES ('r3-drawer-threshold', 'accounting.drawer_variance_decision', 'global', 'amount_minor', 'gt', '1', 1, 1, 'r3-owner')
  `).run();

  const boundarySession = closedSession(db, -0.01, 'boundary-short');
  const exceptionsBefore = listDrawerVarianceExceptions(db, owner, { locationId: 1 });
  assert.deepEqual(exceptionsBefore.map((row) => row.varianceMinor), ['-1']);
  const boundary = decideDrawerVariance(db, owner, {
    cashSessionId: boundarySession,
    decision: 'accept_short',
    reason: 'selisih satu minor exact boundary',
    idempotencyKey: 'r3-drawer-boundary-decision',
  });
  assert.ok(boundary.journalId);
  const amounts = db.prepare(`
    SELECT debit_minor AS debit, credit_minor AS credit FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no
  `).all(boundary.journalId!) as Array<{ debit: number | bigint; credit: number | bigint }>;
  assert.deepEqual(amounts.map((row) => [Number(row.debit), Number(row.credit)]), [[1, 0], [0, 1]]);

  const aboveBoundarySession = closedSession(db, -0.02, 'above-boundary-short');
  const journalCountBefore = countRows(db, 'SELECT COUNT(*) AS count FROM accounting_journal_entries');
  const decisionCountBefore = countRows(db, 'SELECT COUNT(*) AS count FROM accounting_drawer_variance_decisions');
  assert.throws(() => decideDrawerVariance(db, owner, {
    cashSessionId: aboveBoundarySession,
    decision: 'accept_short',
    reason: 'selisih dua minor memerlukan approval',
    idempotencyKey: 'r3-drawer-above-boundary',
  }), /approval required/);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM accounting_journal_entries'), journalCountBefore);
  assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM accounting_drawer_variance_decisions'), decisionCountBefore);
  assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = 'r3-drawer-above-boundary'"), 0);
  db.close();
});

async function exportFixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function callRaw(port: number, method: string, requestPath: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: requestPath, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

function callJson(port: number, method: string, requestPath: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path: requestPath, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function cookies(headers: IncomingHttpHeaders): string {
  const values = headers['set-cookie'];
  assert.ok(Array.isArray(values));
  return values.map((value) => value.split(';')[0]).join('; ');
}

test('export failures stay structured JSON errors rather than partial CSV downloads', async (t) => {
  const { db, server, port } = await exportFixture();
  t.after(async () => { await closeServer(server); db.close(); });
  const bootstrap = await callJson(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner',
    displayName: 'Owner',
    password: 'owner export failure password',
    deviceName: 'owner export device',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201, JSON.stringify(bootstrap.json));
  const auth = { cookie: cookies(bootstrap.headers), 'x-csrf-token': bootstrap.json.csrfToken };

  const cases = [
    '/api/accounting/trial-balance/export?from=not-a-date&to=2026-12-31&locationId=1',
    '/api/accounting/trial-balance/export?from=2026-01-01&to=2026-12-31&to=2026-12-30&locationId=1',
    '/api/piutang/open-items/export?originLocationId=1&asOfDate=not-a-date',
    '/api/items/1/movements/export?view=wrong&locationId=1',
  ];
  for (const pathUnderTest of cases) {
    const response = await callRaw(port, 'GET', pathUnderTest, auth);
    assert.equal(response.status, 400, `${pathUnderTest}: ${response.body.toString('utf8')}`);
    assert.equal(/text\/csv/.test(String(response.headers['content-type'])), false);
    assert.equal(response.headers['content-disposition'], undefined);
    assert.notDeepEqual([...response.body.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const error = JSON.parse(response.body.toString('utf8')) as { code?: string };
    assert.equal(error.code, 'validation');
  }
});
