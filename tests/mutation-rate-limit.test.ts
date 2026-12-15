import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { Server, IncomingHttpHeaders } from 'node:http';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { applyMigrations } from '../src/db/schema.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { createServer } from '../src/server/http.ts';
import { createRouter, DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const OWNER_PASSWORD = 'owner rate-limit test password';
const TEST_USER_PASSWORD = 'mutation rate-limit test password';

interface Fixture {
  db: DatabaseSync;
  server: Server;
  port: number;
  ownerAuth: Record<string, string>;
}

interface ProbeResponse {
  status: number;
  json: any;
  headers: IncomingHttpHeaders;
}

function call(
  port: number,
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<ProbeResponse> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
    }, (response) => {
      let text = '';
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: response.headers }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function authHeaders(response: ProbeResponse): Record<string, string> {
  const cookies = response.headers['set-cookie'];
  assert.ok(Array.isArray(cookies), 'mutation rate-limit fixture requires cookies');
  return {
    cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': response.json.csrfToken,
  };
}

async function startFixture(): Promise<Fixture> {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner',
    displayName: 'Owner',
    password: OWNER_PASSWORD,
    deviceName: 'Rate limit test device',
    locationId: 1,
  }, {});
  assert.equal(bootstrap.status, 201);
  return { db, server, port, ownerAuth: authHeaders(bootstrap) };
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `missing role ${key}`);
  return row.id;
}

function insertRole(db: DatabaseSync, key: string, permissions: readonly string[]): void {
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)')
    .run(`role_${key}`, key, key, 'mutation rate-limit fixture role');
  for (const permission of permissions) {
    db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)')
      .run(`role_${key}`, permission, 'allow');
  }
}

function insertUser(db: DatabaseSync, input: { id: string; username: string; roleKey: string }): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1)
  `).run(input.id, input.username, input.username, hashPassword(TEST_USER_PASSWORD));
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(input.id, roleId(db, input.roleKey), input.id);
}

async function loginUser(fixture: Fixture, username: string): Promise<Record<string, string>> {
  const deviceCookie = fixture.ownerAuth.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  assert.ok(deviceCookie, 'test device cookie missing');
  const login = await call(fixture.port, 'POST', '/api/auth/login', { username, password: TEST_USER_PASSWORD }, { cookie: deviceCookie });
  assert.equal(login.status, 200);
  return authHeaders(login);
}

async function burstSales(fixture: Fixture, auth: Record<string, string>, keyPrefix: string, count = 25): Promise<ProbeResponse[]> {
  const responses: ProbeResponse[] = [];
  for (let index = 0; index < count; index += 1) {
    responses.push(await call(fixture.port, 'POST', '/api/sales', {
      locationId: 1,
      idempotencyKey: `${keyPrefix}-${index}`,
    }, auth));
  }
  return responses;
}

function insertReceivableInvoice(db: DatabaseSync, invoiceId: string): void {
  const user = (db.prepare('SELECT id FROM auth_users ORDER BY rowid LIMIT 1').get() as { id: string }).id;
  const device = (db.prepare('SELECT id FROM auth_devices ORDER BY rowid LIMIT 1').get() as { id: string }).id;
  const cashSession = (db.prepare('SELECT id FROM cash_sessions ORDER BY id LIMIT 1').get() as { id: number }).id;
  db.prepare(`INSERT INTO customers(id, code, display_name, customer_type_id, customer_tier_id, source, created_by_user_id)
    VALUES (?, ?, ?, 'ctype-individual', 'ctier-umum', 'admin', ?) ON CONFLICT(id) DO NOTHING`)
    .run('customer-1', 'customer-1', 'customer-1', user);
  db.prepare(`INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES ('customer-1', 'customer', 'customer-1', 1, ?) ON CONFLICT(id) DO NOTHING`).run(user);
  db.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'test', ?, 1, '2026-01-05', 'rules-sale-v2', 'hash', ?, ?, ?)`)
    .run(`j-${invoiceId}`, `J-${invoiceId}`, invoiceId, user, device, `ik-${invoiceId}`);
  db.prepare(`INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES (?, ?, 1, ?, 0, 0, 0, ?, ?)`)
    .run(`sale-${invoiceId}`, `sk-${invoiceId}`, cashSession, user, device);
  db.prepare(`INSERT INTO receivable_documents(id, document_no, customer_id, source_type, sale_ref, document_date, due_date, original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source, journal_id, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'customer-1', 'sale', ?, '2026-01-01', '2099-01-01', 1000000, 1000000, 1, 'customer', ?, ?, ?, ?)`)
    .run(invoiceId, `AR-${invoiceId}`, `sale-${invoiceId}`, `j-${invoiceId}`, user, device, `rk-${invoiceId}`);
}

async function openDrawer(fixture: Fixture, key: string): Promise<number> {
  const opened = await call(fixture.port, 'POST', '/api/drawer/open', {
    locationId: 1,
    openingFloat: 0,
    idempotencyKey: key,
  }, fixture.ownerAuth);
  assert.equal(opened.status, 201, JSON.stringify(opened.json));
  return opened.json.sessionId as number;
}

function receivablePaymentBody(invoiceId: string, idempotencyKey: string, cashSessionId: number, deviceId: string): Record<string, unknown> {
  return {
    customerId: 'customer-1',
    collectionContext: 'counter',
    locationId: 1,
    deviceId,
    cashSessionId,
    receivedAt: new Date().toISOString().slice(0, 10),
    tenders: [{ channelCode: 'cash', grossMinor: '10000', changeMinor: '0' }],
    allocations: [{ receivableId: invoiceId, amountMinor: '10000' }],
    idempotencyKey,
  };
}

test('financial mutation burst is rejected with the canonical 429 error envelope', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const responses = await burstSales(fixture, fixture.ownerAuth, 'financial-burst');
  const limited = responses.find((response) => response.status === 429);
  assert.ok(limited, 'a 25-request financial mutation burst must eventually be rate limited');
  assert.equal(limited.json.code, 'mutation_rate_limited');
  assert.equal(typeof limited.json.error, 'string');
  assert.ok(responses.some((response) => response.status === 400), 'pre-limit invalid probes still reach validation');
});

test('exact idempotent replay is not counted against an exhausted financial mutation budget', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const openBody = { locationId: 1, openingFloat: 100000, idempotencyKey: 'rate-limit-open-replay' };
  const opened = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
  assert.equal(opened.status, 201);

  const burst = await burstSales(fixture, fixture.ownerAuth, 'financial-replay-budget');
  assert.ok(burst.some((response) => response.status === 429), 'fixture must exhaust the financial mutation budget before replaying');

  let lastReplay: ProbeResponse | undefined;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    lastReplay = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
    assert.notEqual(lastReplay.status, 429, `legitimate retry ${attempt + 1} must not be rate limited`);
    assert.equal(lastReplay.status, 201);
    assert.equal(lastReplay.json.sessionId, opened.json.sessionId);
  }

  const committed = fixture.db.prepare('SELECT COUNT(*) AS count FROM cash_sessions WHERE open_idempotency_key = ?')
    .get(openBody.idempotencyKey) as { count: number };
  assert.equal(committed.count, 1, 'replayed retries must remain one committed mutation');
});

test('roles in different mutation permission classes observe different burst limits', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  insertRole(fixture.db, 'finance_probe', ['sale.create']);
  insertRole(fixture.db, 'inventory_probe', ['inventory.transfer.create']);
  insertUser(fixture.db, { id: 'usr_finance_probe', username: 'finance-probe', roleKey: 'finance_probe' });
  insertUser(fixture.db, { id: 'usr_inventory_probe', username: 'inventory-probe', roleKey: 'inventory_probe' });
  const financeAuth = await loginUser(fixture, 'finance-probe');
  const inventoryAuth = await loginUser(fixture, 'inventory-probe');

  const financeResponses = await burstSales(fixture, financeAuth, 'finance-role-burst');
  const inventoryResponses: ProbeResponse[] = [];
  for (let index = 0; index < 25; index += 1) {
    inventoryResponses.push(await call(fixture.port, 'POST', '/api/transfers', {
      fromLoc: 1,
      idempotencyKey: `inventory-role-burst-${index}`,
    }, inventoryAuth));
  }

  assert.ok(financeResponses.some((response) => response.status === 429), 'financial-class mutations must hit their smaller burst ceiling');
  assert.ok(inventoryResponses.every((response) => response.status !== 429), 'operational inventory mutations must not share the financial burst ceiling');
  assert.ok(inventoryResponses.every((response) => response.status === 400), 'inventory probes remain authorized and reach validation');
});

test('committed replay exemption survives refill windows while the budget stays under pressure', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const realDateNow = Date.now;
  let nowMs = realDateNow();
  Date.now = () => nowMs;
  try {
    const openBody = { locationId: 1, openingFloat: 100000, idempotencyKey: 'rate-limit-open-aged-replay' };
    const opened = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
    assert.equal(opened.status, 201);

    const exhaustBudget = async (keyPrefix: string): Promise<void> => {
      const responses = await burstSales(fixture, fixture.ownerAuth, keyPrefix);
      assert.ok(responses.some((response) => response.status === 429), `${keyPrefix} must keep the financial budget exhausted`);
    };
    await exhaustBudget('aged-replay-initial-pressure');
    nowMs += 5 * 60_000;
    await exhaustBudget('aged-replay-later-pressure');

    const replay = await call(fixture.port, 'POST', '/api/drawer/open', openBody, fixture.ownerAuth);
    assert.equal(replay.status, 201, 'an exact committed replay must remain exempt even when unrelated traffic keeps the bucket empty');
    assert.equal(replay.json.sessionId, opened.json.sessionId);
  } finally {
    Date.now = realDateNow;
  }
});

test('two users acting on one invoice hit the per-target ceiling before either per-user ceiling', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  insertRole(fixture.db, 'target_probe', ['piutang.followup.create']);
  insertUser(fixture.db, { id: 'usr_target_probe_a', username: 'target-probe-a', roleKey: 'target_probe' });
  insertUser(fixture.db, { id: 'usr_target_probe_b', username: 'target-probe-b', roleKey: 'target_probe' });
  const authA = await loginUser(fixture, 'target-probe-a');
  const authB = await loginUser(fixture, 'target-probe-b');
  const followup = (key: string, invoiceId = 'invoice-shared-target') => ({
    invoiceId,
    locationId: 1,
    outcome: 'contacted',
    idempotencyKey: key,
  });

  for (let index = 0; index < 15; index += 1) {
    const response = await call(fixture.port, 'POST', '/api/piutang/followups', followup(`target-a-${index}`), authA);
    assert.equal(response.status, 400, `user A probe ${index} should reach validation below both ceilings`);
  }
  for (let index = 0; index < 15; index += 1) {
    const response = await call(fixture.port, 'POST', '/api/piutang/followups', followup(`target-b-${index}`), authB);
    assert.equal(response.status, 400, `user B probe ${index} should reach validation below both ceilings`);
  }

  const limited = await call(fixture.port, 'POST', '/api/piutang/followups', followup('target-b-15'), authB);
  assert.equal(limited.status, 429, 'the thirty-first cross-user mutation against this target must stop before either user reaches 20 financial mutations');
  assert.equal(limited.json.code, 'mutation_rate_limited');

  const otherTarget = await call(fixture.port, 'POST', '/api/piutang/followups', followup('target-b-other', 'invoice-other-target'), authB);
  assert.equal(otherTarget.status, 400, 'target exhaustion must not leak onto a different invoice');
});

test('ordinary followup snooze and payment workflow on one invoice remains unaffected', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const cashSessionId = await openDrawer(fixture, 'target-legitimate-open');
  insertReceivableInvoice(fixture.db, 'invoice-legitimate');
  fixture.db.exec("UPDATE auth_devices SET type = 'counter'");
  const me = await call(fixture.port, 'GET', '/api/auth/me', undefined, fixture.ownerAuth);
  assert.equal(me.status, 200);

  const followup = await call(fixture.port, 'POST', '/api/piutang/followups', {
    invoiceId: 'invoice-legitimate',
    locationId: 1,
    outcome: 'contacted',
    note: 'customer asked for a copy',
  }, fixture.ownerAuth);
  assert.equal(followup.status, 201, JSON.stringify(followup.json));

  const snooze = await call(fixture.port, 'POST', '/api/piutang/reminders/snoozes', {
    targetType: 'invoice',
    targetId: 'invoice-legitimate',
    locationId: 1,
    snoozedUntil: '2099-01-02',
    reason: 'customer promised to visit the store',
  }, fixture.ownerAuth);
  assert.equal(snooze.status, 201, JSON.stringify(snooze.json));

  const payment = await call(fixture.port, 'POST', '/api/piutang/payments',
    receivablePaymentBody('invoice-legitimate', 'target-legitimate-payment', cashSessionId, me.json.device.id),
    fixture.ownerAuth);
  assert.equal(payment.status, 201, JSON.stringify(payment.json));
});

test('exact payment replay does not consume an exhausted per-target invoice budget', async (t) => {
  const fixture = await startFixture();
  t.after(async () => { await close(fixture.server); });

  const realDateNow = Date.now;
  const nowMs = realDateNow();
  Date.now = () => nowMs;
  try {
    const cashSessionId = await openDrawer(fixture, 'target-replay-open');
    insertReceivableInvoice(fixture.db, 'invoice-payment-target');
    fixture.db.exec("UPDATE auth_devices SET type = 'counter'");
    const me = await call(fixture.port, 'GET', '/api/auth/me', undefined, fixture.ownerAuth);
    assert.equal(me.status, 200);

    const firstBody = receivablePaymentBody('invoice-payment-target', 'target-payment-replay', cashSessionId, me.json.device.id);
    const first = await call(fixture.port, 'POST', '/api/piutang/payments', firstBody, fixture.ownerAuth);
    assert.equal(first.status, 201, JSON.stringify(first.json));

    insertRole(fixture.db, 'target_replay_fill', ['piutang.followup.create']);
    insertUser(fixture.db, { id: 'usr_target_fill_a', username: 'target-fill-a', roleKey: 'target_replay_fill' });
    insertUser(fixture.db, { id: 'usr_target_fill_b', username: 'target-fill-b', roleKey: 'target_replay_fill' });
    const fillAuths = [await loginUser(fixture, 'target-fill-a'), await loginUser(fixture, 'target-fill-b')];
    for (let index = 0; index < 29; index += 1) {
      const response = await call(fixture.port, 'POST', '/api/piutang/followups', {
        invoiceId: 'invoice-payment-target',
        locationId: 1,
        outcome: 'not-a-valid-outcome',
        idempotencyKey: `target-invoice-fill-${index}`,
      }, fillAuths[index % 2]);
      assert.equal(response.status, 400, `budget-filling target probe ${index} must pass below the target ceiling`);
    }

    const limited = await call(fixture.port, 'POST', '/api/piutang/payments',
      receivablePaymentBody('invoice-payment-target', 'target-payment-new-after-exhaustion', cashSessionId, me.json.device.id),
      fixture.ownerAuth);
    assert.equal(limited.status, 429, 'a distinct thirty-first payment mutation against the invoice must be target limited');
    assert.equal(limited.json.code, 'mutation_rate_limited');

    const replay = await call(fixture.port, 'POST', '/api/piutang/payments', firstBody, fixture.ownerAuth);
    assert.equal(replay.status, 200, 'the exact committed replay must remain exempt from the exhausted target budget');
    assert.equal(replay.json.replay, true);
    assert.equal(replay.json.paymentId, first.json.paymentId);
  } finally {
    Date.now = realDateNow;
  }
});

test('router construction rejects unclassified authenticated mutation permissions', () => {
  const db = new DatabaseSync(':memory:');
  try {
    assert.throws(() => createRouter(db, [{
      method: 'POST',
      path: '/rate-limit-probe',
      auth: 'required',
      csrf: true,
      permission: 'audit.read',
      handler: () => ({ status: 200, body: {} }),
    }]), /unclassified mutation permission/);
  } finally {
    db.close();
  }
});
