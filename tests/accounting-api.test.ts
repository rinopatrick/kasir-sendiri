import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createOpeningBalanceBatch } from '../src/accounting/cutover.ts';
import { postBusinessDocument } from '../src/accounting/journal-service.ts';
import { buildSaleJournalLines } from '../src/accounting/posting-rules.ts';
import { createDeviceEnrollment } from '../src/identity/device-service.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { postPurchase, postTransfer, type Actor, type PostingPolicy } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const OWNER_PASSWORD = 'owner test password';
const TEST_USER_PASSWORD = 'accounting api test password';

async function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function call(port: number, method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1', port, path, method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...extraHeaders },
    }, (res) => {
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

async function authenticate(port: number, db: DatabaseSync): Promise<{ auth: Record<string, string>; actor: ActorContext }> {
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: OWNER_PASSWORD, deviceName: 'API test device', locationId: 1,
  });
  assert.equal(bootstrap.status, 201);
  const actor: ActorContext = {
    userId: bootstrap.json.user.id,
    username: bootstrap.json.user.username,
    displayName: bootstrap.json.user.displayName,
    sessionId: bootstrap.json.session.id,
    deviceId: bootstrap.json.device.id,
    deviceType: bootstrap.json.device.type,
    locationId: bootstrap.json.device.locationId,
    roles: ['owner'],
    isRemote: bootstrap.json.session.isRemote,
    authVersion: 1,
    credentialKind: 'password',
  };
  const enrollment = createDeviceEnrollment(db, actor, { deviceName: 'accounting backoffice', deviceType: 'backoffice', locationId: null });
  const enrolled = await call(port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(enrolled.status, 201);
  const deviceCookies = enrolled.headers['set-cookie'];
  assert.ok(Array.isArray(deviceCookies));
  const login = await call(port, 'POST', '/api/auth/login', { username: 'owner', password: OWNER_PASSWORD }, {
    cookie: deviceCookies.map((cookie) => cookie.split(';')[0]).join('; '),
  });
  assert.equal(login.status, 200);
  const loginCookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(loginCookies));
  return {
    actor,
    auth: {
      cookie: loginCookies.map((cookie) => cookie.split(';')[0]).join('; '),
      'x-csrf-token': login.json.csrfToken,
    },
  };
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `missing role ${key}`);
  return row.id;
}

function insertRole(db: DatabaseSync, key: string, permissions: readonly string[]): void {
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)')
    .run(`role-${key}`, key, key, 'accounting api test role');
  for (const permission of permissions) {
    db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)')
      .run(`role-${key}`, permission, 'allow');
  }
}

function insertUser(db: DatabaseSync, input: { id: string; username: string; roleKey: string; scopedLocationId?: number }): void {
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, 0, 0, ?, 1)
  `).run(input.id, input.username, input.username, hashPassword(TEST_USER_PASSWORD), input.scopedLocationId === undefined ? 'all' : 'selected');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(input.id, roleId(db, input.roleKey), input.id);
  if (input.scopedLocationId !== undefined) {
    db.prepare('INSERT INTO auth_user_location_scopes(user_id, location_id) VALUES (?, ?)')
      .run(input.id, input.scopedLocationId);
  }
}

async function loginUser(port: number, ownerAuth: Record<string, string>, username: string): Promise<Record<string, string>> {
  const deviceCookie = ownerAuth.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  assert.ok(deviceCookie, 'test device cookie missing');
  const login = await call(port, 'POST', '/api/auth/login', { username, password: TEST_USER_PASSWORD }, { cookie: deviceCookie });
  assert.equal(login.status, 200);
  const loginCookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(loginCookies));
  return {
    cookie: loginCookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': login.json.csrfToken,
  };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function seedDirectSaleJournal(db: DatabaseSync, actor: ActorContext, keySuffix = '1', documentDate = today()): string {
  const existingCashSession = db.prepare('SELECT id FROM cash_sessions WHERE location_id = 1 AND device_id = ?').get(actor.deviceId) as { id: number } | undefined;
  const cashSession = existingCashSession ?? { id: Number(db.prepare(`
    INSERT INTO cash_sessions(location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (1, ?, 0, ?, ?)
  `).run(actor.userId, actor.deviceId, `api-direct-sale-cash-session-${keySuffix}`).lastInsertRowid) };
  const posted = postBusinessDocument(db, {
    sourceType: 'sale', sourceId: `api-direct-sale-${keySuffix}`, sourceEventVersion: 1, documentDate,
    idempotencyKey: `api-direct-sale-journal-${keySuffix}`, actor, payload: { fixture: `api-direct-sale-${keySuffix}` },
    lines: buildSaleJournalLines({
      locationId: 1,
      cashSessionId: cashSession.id,
      taxMode: 'none',
      lines: [{ itemId: 1, sourceLineId: 'api-sale-line-1', amountMinor: 100000n, discountMinor: 10000n, costMinor: 60000n, taxRateBasisPoints: 0 }],
      tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 100000n, changeMinor: 10000n }],
    }),
  });
  return posted.journalId;
}

function seedInventoryJournals(db: DatabaseSync, actor: ActorContext): { purchaseJournalId: string; transferJournalId: string } {
  const postingActor: Actor = testActor(['inventory.purchase.create', 'inventory.transfer.create'], { id: actor.userId });
  const policy: PostingPolicy = { allowNegativeStock: false };
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 10, unitCost: 8000,
    actor: postingActor, actorContext: actor, deviceId: actor.deviceId, idempotencyKey: 'api-purchase-1',
    settlement: { kind: 'paid_now', channelCode: 'cash' },
  });
  postTransfer(db, {
    itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 2,
    actor: postingActor, actorContext: actor, deviceId: actor.deviceId, idempotencyKey: 'api-transfer-1',
  }, policy);
  const purchase = db.prepare(`SELECT id FROM accounting_journal_entries WHERE source_type = 'purchase'`).get() as { id: string };
  const transfer = db.prepare(`SELECT id FROM accounting_journal_entries WHERE source_type = 'transfer'`).get() as { id: string };
  return { purchaseJournalId: purchase.id, transferJournalId: transfer.id };
}

test('accounting api requires authentication and denies cashier with bounded audit', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const unauthenticated = await call(port, 'GET', '/api/accounting/journal');
  assert.equal(unauthenticated.status, 401);

  const { auth } = await authenticate(port, db);
  insertUser(db, { id: 'cashier-api', username: 'cashier-api', roleKey: 'cashier' });
  const cashierAuth = await loginUser(port, auth, 'cashier-api');
  const denied = await call(port, 'GET', '/api/accounting/journal', undefined, cashierAuth);
  assert.equal(denied.status, 403);
  assert.equal(denied.json.code, 'forbidden');
  const denial = db.prepare(`
    SELECT * FROM audit_events WHERE action = 'authorization.denied' AND actor_user_id = 'cashier-api' ORDER BY id DESC LIMIT 1
  `).get() as Record<string, unknown> | undefined;
  assert.ok(denial, 'cashier denial must be audited');
  const after = JSON.parse(String(denial.after_json)) as Record<string, unknown>;
  assert.equal(after.permission, 'accounting.journal.read');
});

test('owner reads journal detail trial balance general ledger and inventory reconciliation with exact minor strings', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await authenticate(port, db);
  const seeded = seedInventoryJournals(db, actor);

  const unknownKey = await call(port, 'GET', '/api/accounting/journal?unexpected=1', undefined, auth);
  assert.equal(unknownKey.status, 400);
  const list = await call(port, 'GET', '/api/accounting/journal?sourceType=purchase&accountCode=1200&locationId=1', undefined, auth);
  assert.equal(list.status, 200);
  assert.equal(list.json.entries.length, 1);
  assert.equal(list.json.entries[0].journalId, seeded.purchaseJournalId);
  assert.equal(typeof list.json.entries[0].totalDebitMinor, 'string');
  assert.equal(list.json.entries[0].totalDebitMinor, '8000000');

  const detail = await call(port, 'GET', `/api/accounting/journal/${seeded.purchaseJournalId}`, undefined, auth);
  assert.equal(detail.status, 200);
  assert.equal(detail.json.totalDebitMinor, '8000000');
  assert.equal(detail.json.lines.some((line: any) => line.accountCode === '1200' && line.debitMinor === '8000000'), true);
  assert.equal(detail.json.lines.every((line: any) => typeof line.debitMinor === 'string' && typeof line.creditMinor === 'string'), true);

  const trialBalance = await call(port, 'GET', '/api/accounting/trial-balance', undefined, auth);
  assert.equal(trialBalance.status, 200);
  assert.equal(trialBalance.json.totals.debitMinor, trialBalance.json.totals.creditMinor);
  assert.equal(trialBalance.json.rows.some((row: any) => row.accountCode === '1200'), true);

  const locationTrialBalance = await call(port, 'GET', '/api/accounting/trial-balance?locationId=1', undefined, auth);
  assert.equal(locationTrialBalance.status, 200);
  assert.equal(locationTrialBalance.json.totals.debitMinor, '8000000');
  assert.equal(locationTrialBalance.json.totals.creditMinor, '9600000');
  assert.equal(locationTrialBalance.json.totals.balanced, false);

  const account = db.prepare(`SELECT id FROM accounting_accounts WHERE code = '1200'`).get() as { id: number };
  const gl = await call(port, 'GET', `/api/accounting/gl?accountId=${account.id}&locationId=1`, undefined, auth);
  assert.equal(gl.status, 200);
  assert.equal(gl.json.rows.length > 0, true);
  assert.equal(typeof gl.json.rows[0].runningBalanceMinor, 'string');

  const reconciliation = await call(port, 'GET', '/api/accounting/reconciliation/inventory?locationId=1', undefined, auth);
  assert.equal(reconciliation.status, 200);
  assert.equal(reconciliation.json.status, 'matched');
  assert.equal(reconciliation.json.rows.every((row: any) => row.status === 'matched'), true);
});

test('financial report endpoints expose statement cash-position and exact minor values', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await authenticate(port, db);
  const journalId = seedDirectSaleJournal(db, actor);
  seedDirectSaleJournal(db, actor, 'future', '2099-01-01');
  const date = today();

  const trialAsOf = await call(port, 'GET', `/api/accounting/trial-balance?asOf=${date}&locationId=1`, undefined, auth);
  assert.equal(trialAsOf.status, 200, JSON.stringify(trialAsOf.json));
  assert.equal(trialAsOf.json.filter.to, date);
  assert.equal(trialAsOf.json.totals.debitMinor, '160000');
  assert.equal(trialAsOf.json.totals.creditMinor, '160000');

  const journal = await call(port, 'GET', `/api/accounting/journal/${journalId}`, undefined, auth);
  assert.equal(journal.status, 200);
  assert.equal(journal.json.totalDebitMinor, '160000');
  assert.equal(journal.json.lines.find((line: any) => line.accountCode === '1000').debitMinor, '90000');

  const income = await call(port, 'GET', `/api/accounting/income-statement?from=${date}&to=${date}&locationId=1`, undefined, auth);
  assert.equal(income.status, 200, JSON.stringify(income.json));
  assert.equal(income.json.totals.grossRevenueMinor, '100000');
  assert.equal(income.json.totals.contraRevenueMinor, '10000');
  assert.equal(income.json.totals.expenseMinor, '60000');
  assert.equal(income.json.totals.netIncomeMinor, '30000');

  const balance = await call(port, 'GET', `/api/accounting/balance-sheet?asOf=${date}&locationId=1`, undefined, auth);
  assert.equal(balance.status, 200, JSON.stringify(balance.json));
  assert.equal(balance.json.totals.assetMinor, '30000');
  assert.equal(balance.json.totals.currentEarningsMinor, '30000');
  assert.equal(balance.json.totals.balanced, true);

  const cashFlow = await call(port, 'GET', `/api/accounting/cash-flow?from=${date}&to=${date}&locationId=1`, undefined, auth);
  assert.equal(cashFlow.status, 200, JSON.stringify(cashFlow.json));
  assert.equal(cashFlow.json.totals.closingCashMinor, '90000');

  const cashBank = await call(port, 'GET', `/api/accounting/reconciliation/cash-bank?asOf=${date}&locationId=1`, undefined, auth);
  assert.equal(cashBank.status, 200, JSON.stringify(cashBank.json));
  assert.equal(cashBank.json.totals.balanceMinor, '90000');
});

test('scoped accounting reader cannot open or list a cross-location transfer journal but company reader can', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await authenticate(port, db);
  const seeded = seedInventoryJournals(db, actor);
  insertRole(db, 'scoped-accounting', ['accounting.journal.read', 'accounting.reconciliation.read']);
  insertUser(db, { id: 'scoped-accounting-user', username: 'scoped-accounting', roleKey: 'scoped-accounting', scopedLocationId: 1 });
  const scopedAuth = await loginUser(port, auth, 'scoped-accounting');

  const denied = await call(port, 'GET', `/api/accounting/journal/${seeded.transferJournalId}`, undefined, scopedAuth);
  assert.equal(denied.status, 403);
  const scopedList = await call(port, 'GET', '/api/accounting/journal?locationId=1', undefined, scopedAuth);
  assert.equal(scopedList.status, 200);
  assert.equal(scopedList.json.entries.some((entry: any) => entry.journalId === seeded.transferJournalId), false);
  assert.equal(scopedList.json.entries.some((entry: any) => entry.journalId === seeded.purchaseJournalId), true);

  const inventoryAccount = db.prepare(`SELECT id FROM accounting_accounts WHERE code = '1200'`).get() as { id: number };
  const scopedGl = await call(port, 'GET', `/api/accounting/gl?accountId=${inventoryAccount.id}&locationId=1`, undefined, scopedAuth);
  assert.equal(scopedGl.status, 200);
  assert.equal(scopedGl.json.rows.every((row: any) => row.locationId === 1), true, 'scoped GL must never expose destination-location valuation through origin metadata');
  assert.equal(scopedGl.json.rows.some((row: any) => row.journalId === seeded.transferJournalId && row.creditMinor !== '0'), true);

  const foreignGl = await call(port, 'GET', `/api/accounting/gl?accountId=${inventoryAccount.id}&locationId=2`, undefined, scopedAuth);
  assert.equal(foreignGl.status, 403);
  const unfilteredGl = await call(port, 'GET', `/api/accounting/gl?accountId=${inventoryAccount.id}`, undefined, scopedAuth);
  assert.equal(unfilteredGl.status, 403);
  const scopedClearing = await call(port, 'GET', '/api/accounting/reconciliation/clearing?locationId=1', undefined, scopedAuth);
  assert.equal(scopedClearing.status, 200);
  assert.equal(scopedClearing.json.rows.every((row: any) => row.locationId === 1 || row.locationId === null), true);
  const foreignClearing = await call(port, 'GET', '/api/accounting/reconciliation/clearing?locationId=2', undefined, scopedAuth);
  assert.equal(foreignClearing.status, 403);
  const unfilteredClearing = await call(port, 'GET', '/api/accounting/reconciliation/clearing', undefined, scopedAuth);
  assert.equal(unfilteredClearing.status, 403);

  const ownerDetail = await call(port, 'GET', `/api/accounting/journal/${seeded.transferJournalId}`, undefined, auth);
  assert.equal(ownerDetail.status, 200);
});

test('journal reverse and correction endpoints post linked semantic journals idempotently', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await authenticate(port, db);
  const seeded = seedInventoryJournals(db, actor);

  const reversed = await call(port, 'POST', `/api/accounting/journal/${seeded.purchaseJournalId}/reverse`, {
    reason: 'supplier return evidence mismatch', idempotencyKey: 'reverse-api-1',
  }, auth);
  assert.equal(reversed.status, 201);
  assert.equal(reversed.json.reversalOf, seeded.purchaseJournalId);
  const replay = await call(port, 'POST', `/api/accounting/journal/${seeded.purchaseJournalId}/reverse`, {
    reason: 'supplier return evidence mismatch', idempotencyKey: 'reverse-api-1',
  }, auth);
  assert.equal(replay.status, 200);
  assert.equal(replay.json.journalId, reversed.json.journalId);
  assert.equal(replay.json.replay, true);

  const correction = await call(port, 'POST', `/api/accounting/journal/${seeded.purchaseJournalId}/correct`, {
    reason: 'reclassify rounding evidence', idempotencyKey: 'correct-api-1',
    correctionLines: [
      { accountSlot: 'purchase.inventory', debitMinor: '100', dimensions: { itemId: 1, locationId: 1, sourceLineId: 'correction-evidence-1' } },
      { accountSlot: 'purchase.cash', creditMinor: '100', dimensions: { locationId: 1 } },
    ],
  }, auth);
  assert.equal(correction.status, 201);
  assert.equal(correction.json.correctionOf, seeded.purchaseJournalId);
  assert.equal(correction.json.totalDebitMinor, '100');

  const unbalanced = await call(port, 'POST', `/api/accounting/journal/${seeded.purchaseJournalId}/correct`, {
    reason: 'unsafe category regression', idempotencyKey: 'correct-api-unbalanced',
    correctionLines: [
      { accountSlot: 'purchase.inventory', debitMinor: '1000', dimensions: { itemId: 1, locationId: 1, sourceLineId: 'correction-evidence-2' } },
      { accountSlot: 'purchase.cash', creditMinor: '999', dimensions: { locationId: 1 } },
    ],
  }, auth);
  assert.equal(unbalanced.status, 400);
  assert.equal(unbalanced.json.code, 'validation');
  assert.equal(unbalanced.json.error, 'unbalanced journal');
});

test('settlement evidence endpoint posts clearing settlement and rejects idempotency conflict safely', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth } = await authenticate(port, db);
  const bank = await call(port, 'POST', '/api/banks', { name: 'BCA', kind: 'bank' }, auth);
  assert.equal(bank.status, 201);
  const body = {
    evidenceRef: 'qris-settlement-001', channelCode: 'qris', bankId: bank.json.id, locationId: 1,
    grossMinor: '10000', feeMinor: '250', netMinor: '9750', settledAt: '2026-01-02T03:04:05.000Z',
    source: 'manual_evidence', idempotencyKey: 'settlement-api-1',
  };
  const posted = await call(port, 'POST', '/api/accounting/settlement-evidence', body, auth);
  assert.equal(posted.status, 201);
  assert.equal(typeof posted.json.journalId, 'string');
  const replay = await call(port, 'POST', '/api/accounting/settlement-evidence', body, auth);
  assert.equal(replay.status, 200);
  assert.equal(replay.json.evidenceId, posted.json.evidenceId);
  const conflict = await call(port, 'POST', '/api/accounting/settlement-evidence', { ...body, grossMinor: '11000', netMinor: '10750' }, auth);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, 'conflict');
  const duplicateEvidenceRef = await call(port, 'POST', '/api/accounting/settlement-evidence', { ...body, idempotencyKey: 'settlement-api-different-key' }, auth);
  assert.equal(duplicateEvidenceRef.status, 409);
  assert.equal(duplicateEvidenceRef.json.code, 'conflict');
});

test('accounting configuration clearing cash-bank and cutover read endpoints expose permissioned read models', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await authenticate(port, db);
  seedInventoryJournals(db, actor);
  const batch = createOpeningBalanceBatch(db, actor, {
    cutoverDate: '2026-01-01', source: 'legacy workbook', evidenceSummary: 'physical count and bank statement', idempotencyKey: 'cutover-api-read-1',
    lines: [
      { accountCode: '1200', debitMinor: 80000n, dimensions: { itemId: 1, locationId: 1 }, evidenceRef: 'count-sheet-1' },
    ],
  });

  const accounts = await call(port, 'GET', '/api/accounting/accounts', undefined, auth);
  assert.equal(accounts.status, 200);
  assert.equal(accounts.json.accounts.some((account: any) => account.code === '1200'), true);
  const clearing = await call(port, 'GET', '/api/accounting/reconciliation/clearing', undefined, auth);
  assert.equal(clearing.status, 200);
  assert.equal(Array.isArray(clearing.json.rows), true);
  const cashBank = await call(port, 'GET', '/api/accounting/reconciliation/cash-bank', undefined, auth);
  assert.equal(cashBank.status, 200);
  assert.equal(Array.isArray(cashBank.json.rows), true);
  const cutover = await call(port, 'GET', `/api/accounting/cutover-batches/${batch.id}`, undefined, auth);
  assert.equal(cutover.status, 200);
  assert.equal(cutover.json.id, batch.id);
  assert.equal(cutover.json.status, 'draft');
  assert.equal(cutover.json.lines[0].debitMinor, '80000');
});

test('reconciliation read permission is sufficient for reconciliation reports but not journals', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth } = await authenticate(port, db);
  insertRole(db, 'recon-only', ['accounting.reconciliation.read', 'accounting.company.read']);
  insertUser(db, { id: 'recon-api-user', username: 'recon-api', roleKey: 'recon-only' });
  const reconAuth = await loginUser(port, auth, 'recon-api');

  const scoped = await call(port, 'GET', '/api/accounting/reconciliation/cash-bank?locationId=1', undefined, reconAuth);
  assert.equal(scoped.status, 200, JSON.stringify(scoped.json));
  const companyWide = await call(port, 'GET', '/api/accounting/reconciliation/cash-bank', undefined, reconAuth);
  assert.equal(companyWide.status, 200, JSON.stringify(companyWide.json));
  const journal = await call(port, 'GET', '/api/accounting/journal?locationId=1', undefined, reconAuth);
  assert.equal(journal.status, 403);
  assert.equal(journal.json.code, 'forbidden');
});

test('drawer exception list and decision endpoints expose server-owned exact minor workflow', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await authenticate(port, db);
  db.prepare(`
    INSERT INTO cash_sessions(location_id, cashier_id, opening_float, closed_at, expected_cash, counted_cash, difference, closed_by, device_id, open_idempotency_key, close_idempotency_key)
    VALUES (1, ?, 10000, '2026-01-02T10:00:00.000Z', 10000, 9950, -50, ?, ?, 'drawer-open-api-test', 'drawer-close-api-test')
  `).run(actor.userId, actor.userId, actor.deviceId);

  const list = await call(port, 'GET', '/api/accounting/drawer-exceptions?locationId=1', undefined, auth);
  assert.equal(list.status, 200);
  assert.equal(list.json.exceptions.length, 1);
  assert.equal(list.json.exceptions[0].varianceMinor, '-5000');
  assert.equal(typeof list.json.exceptions[0].expectedMinor, 'string');

  const decision = await call(port, 'POST', '/api/accounting/drawer-exceptions/decision', {
    cashSessionId: list.json.exceptions[0].cashSessionId,
    decision: 'accept_short',
    reason: 'selisih akhir shift diverifikasi owner',
    idempotencyKey: 'drawer-decision-api-test',
  }, auth);
  assert.equal(decision.status, 201);
  assert.equal(typeof decision.json.decisionId, 'string');
  const replay = await call(port, 'POST', '/api/accounting/drawer-exceptions/decision', {
    cashSessionId: list.json.exceptions[0].cashSessionId,
    decision: 'accept_short',
    reason: 'selisih akhir shift diverifikasi owner',
    idempotencyKey: 'drawer-decision-api-test',
  }, auth);
  assert.equal(replay.status, 201);
  assert.equal(replay.json.decisionId, decision.json.decisionId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_drawer_variance_decisions').get() as { count: number }).count, 1);
});
