import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { postBusinessDocument } from '../src/accounting/journal-service.ts';
import { buildSaleJournalLines, buildTransferJournalLines } from '../src/accounting/posting-rules.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { createServer } from '../src/server/http.ts';
import { deriveCsrfToken } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

const OWNER_TOKEN = 'owner-session-token';
const OWNER_DEVICE_SECRET = 'owner-device-secret';
const CASHIER_TOKEN = 'cashier-session-token';
const CASHIER_DEVICE_SECRET = 'cashier-device-secret';
const REMOTE_TOKEN = 'remote-session-token';
const RECON_TOKEN = 'recon-session-token';
const REMOTE_DEVICE_SECRET = 'remote-device-secret';
const RECON_DEVICE_SECRET = 'recon-device-secret';

function sha(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function bindSession(db: DatabaseSync, actor: ActorContext, token: string, deviceSecret: string): void {
  db.prepare('UPDATE auth_devices SET secret_hash = ? WHERE id = ?').run(sha(deviceSecret), actor.deviceId);
  db.prepare('UPDATE auth_sessions SET token_hash = ?, csrf_hash = ? WHERE id = ?').run(sha(token), sha(deriveCsrfToken(token)), actor.sessionId);
}

function authHeaders(token: string, deviceSecret: string): Record<string, string> {
  return {
    cookie: `ks_session=${token}; ks_device=${deviceSecret}`,
    'x-csrf-token': deriveCsrfToken(token),
  };
}

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1', port, path, method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
    }, (res) => {
      let textBody = '';
      res.on('data', (chunk) => { textBody += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: textBody ? JSON.parse(textBody) : null }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function fixture() {
  const db = openIdentityTestDb();
  ensureDevSeed(db);
  db.prepare("INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1, 1, 'cashier-api', 0, 'dev', 'open-api')").run();
  const owner = seedIdentityActor(db, { userId: 'owner-api', roleKey: 'owner', locationId: null });
  const cashier = seedIdentityActor(db, { userId: 'cashier-api', roleKey: 'cashier', locationId: 1 });
  const localAccountant = seedIdentityActor(db, {
    userId: 'acct-api', roleKey: null, locationId: null, locationScopeMode: 'selected', locationScopes: [1],
  });
  db.prepare("INSERT INTO auth_roles(id, key, name, description, system, active) VALUES ('role-acct-api', 'acct_api', 'API accounting reader', 'fixture', 0, 1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-acct-api', 'accounting.journal.read', 'allow'), ('role-acct-api', 'accounting.reconciliation.read', 'allow')").run();
  db.prepare("INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('acct-api', 'role-acct-api', 'owner-api')").run();
  const remoteAccountant = seedIdentityActor(db, { userId: 'remote-acct-api', roleKey: null, locationId: null, isRemote: true });
  db.prepare("INSERT INTO auth_roles(id, key, name, description, system, active) VALUES ('role-remote-acct-api', 'remote_acct_api', 'Remote settlement user', 'fixture', 0, 1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-remote-acct-api', 'accounting.settlement.import', 'allow')").run();
  db.prepare("INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('remote-acct-api', 'role-remote-acct-api', 'owner-api')").run();
  bindSession(db, owner, OWNER_TOKEN, OWNER_DEVICE_SECRET);
  bindSession(db, cashier, CASHIER_TOKEN, CASHIER_DEVICE_SECRET);
  const companyAccountant = seedIdentityActor(db, {
    userId: 'company-acct-api', roleKey: null, locationId: null, locationScopeMode: 'selected', locationScopes: [1],
  });
  db.prepare("INSERT INTO auth_roles(id, key, name, description, system, active) VALUES ('role-company-acct-api', 'company_acct_api', 'API company accounting reader', 'fixture', 0, 1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-company-acct-api', 'accounting.journal.read', 'allow'), ('role-company-acct-api', 'accounting.company.read', 'allow')").run();
  db.prepare("INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('company-acct-api', 'role-company-acct-api', 'owner-api')").run();
  const reconOnly = seedIdentityActor(db, {
    userId: 'recon-api', roleKey: null, locationId: null, locationScopeMode: 'selected', locationScopes: [1],
  });
  db.prepare("INSERT INTO auth_roles(id, key, name, description, system, active) VALUES ('role-recon-api', 'recon_api', 'API reconciliation reader', 'fixture', 0, 1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-recon-api', 'accounting.reconciliation.read', 'allow'), ('role-recon-api', 'accounting.company.read', 'allow')").run();
  db.prepare("INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('recon-api', 'role-recon-api', 'owner-api')").run();
  bindSession(db, remoteAccountant, REMOTE_TOKEN, REMOTE_DEVICE_SECRET);
  bindSession(db, reconOnly, RECON_TOKEN, RECON_DEVICE_SECRET);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port, owner, cashier, localAccountant, remoteAccountant, reconOnly, companyAccountant };
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function ownerAuth() { return authHeaders(OWNER_TOKEN, OWNER_DEVICE_SECRET); }
function cashierAuth() { return authHeaders(CASHIER_TOKEN, CASHIER_DEVICE_SECRET); }
function remoteAuth() { return authHeaders(REMOTE_TOKEN, REMOTE_DEVICE_SECRET); }
function reconAuth() { return authHeaders(RECON_TOKEN, RECON_DEVICE_SECRET); }
function today() { return new Date().toISOString().slice(0, 10); }

function postSale(db: DatabaseSync, owner: ActorContext) {
  return postBusinessDocument(db, {
    sourceType: 'sale', sourceId: 'api-sale-1', sourceEventVersion: 1, documentDate: today(),
    idempotencyKey: 'api-sale-journal-1', actor: owner, payload: { test: 'api-sale-1' },
    lines: buildSaleJournalLines({
      locationId: 1, cashSessionId: 1, taxMode: 'none',
      lines: [{ itemId: 1, sourceLineId: 'line-1', amountMinor: 100000n, discountMinor: 10000n, costMinor: 60000n, taxRateBasisPoints: 0 }],
      tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 100000n, changeMinor: 10000n }],
    }),
  });
}

test('accounting journal API requires authentication validates query keys and returns exact strings', async () => {
  const { db, server, port, owner } = await fixture();
  try {
    const posted = postSale(db, owner);
    const unauthenticated = await call(port, 'GET', '/api/accounting/journal');
    assert.equal(unauthenticated.status, 401);
    const unknown = await call(port, 'GET', '/api/accounting/journal?bogus=1', undefined, ownerAuth());
    assert.equal(unknown.status, 400);
    const list = await call(port, 'GET', `/api/accounting/journal?from=${today()}&to=${today()}&sourceType=sale`, undefined, ownerAuth());
    assert.equal(list.status, 200, JSON.stringify(list.json));
    assert.equal(list.json.entries[0].journalId, posted.journalId);
    assert.equal(list.json.entries[0].totalDebitMinor, '160000');
    const detail = await call(port, 'GET', `/api/accounting/journal/${posted.journalId}`, undefined, ownerAuth());
    assert.equal(detail.status, 200);
    assert.equal(detail.json.lines.find((line: any) => line.accountCode === '1000').debitMinor, '90000');
    assert.equal(typeof detail.json.totalDebitMinor, 'string');
    const missing = await call(port, 'GET', '/api/accounting/journal/jrn_missing', undefined, ownerAuth());
    assert.equal(missing.status, 404);
  } finally { await close(server); db.close(); }
});

test('cashier is forbidden from accounting reads and denial is bounded-audited', async () => {
  const { db, server, port, owner } = await fixture();
  try {
    postSale(db, owner);
    const before = db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'authorization.denied'").get() as { count: number };
    const response = await call(port, 'GET', '/api/accounting/journal', undefined, cashierAuth());
    assert.equal(response.status, 403);
    const after = db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'authorization.denied'").get() as { count: number };
    assert.equal(after.count, before.count + 1);
  } finally { await close(server); db.close(); }
});

test('financial report endpoints expose trial balance ledger statements reconciliation and cash positions', async () => {
  const { db, server, port, owner } = await fixture();
  try {
    postSale(db, owner);
    const auth = ownerAuth();
    const trial = await call(port, 'GET', `/api/accounting/trial-balance?from=${today()}&to=${today()}&locationId=1`, undefined, auth);
    assert.equal(trial.status, 200, JSON.stringify(trial.json));
    assert.equal(trial.json.rows.find((row: any) => row.accountCode === '1000').balanceMinor, '90000');
    const cashAccountId = trial.json.rows.find((row: any) => row.accountCode === '1000').accountId;
    const gl = await call(port, 'GET', `/api/accounting/gl?accountId=${cashAccountId}&from=${today()}&to=${today()}&locationId=1`, undefined, auth);
    assert.equal(gl.status, 200);
    assert.equal(gl.json.closingBalanceMinor, '90000');
    for (const [path, assertion] of [
      ['/api/accounting/income-statement?locationId=1', (json: any) => json.totals.netIncomeMinor === '30000'],
      ['/api/accounting/balance-sheet?locationId=1', (json: any) => json.totals.balanced === true],
      ['/api/accounting/cash-flow?locationId=1', (json: any) => json.totals.closingCashMinor === '90000'],
      ['/api/accounting/reconciliation/cash-bank?locationId=1', (json: any) => json.totals.balanceMinor === '90000'],
      ['/api/accounting/reconciliation/clearing', (json: any) => Array.isArray(json.rows)],
      ['/api/accounting/reconciliation/inventory?locationId=1', (json: any) => Array.isArray(json.rows)],
    ] as const) {
      const response = await call(port, 'GET', path, undefined, auth);
      assert.equal(response.status, 200, `${path}: ${JSON.stringify(response.json)}`);
      assert.equal(assertion(response.json), true, path);
    }
    assert.equal((await call(port, 'GET', '/api/accounting/gl?locationId=1', undefined, auth)).status, 400);
  } finally { await close(server); db.close(); }
});

test('cross-location journals are hidden from actors scoped to only one side', async () => {
  const { db, server, port, owner, localAccountant, companyAccountant } = await fixture();
  try {
    const transfer = postBusinessDocument(db, {
      sourceType: 'transfer', sourceId: 'api-transfer-1', sourceEventVersion: 1, documentDate: today(),
      idempotencyKey: 'api-transfer-journal-1', actor: owner, payload: { test: 'api-transfer-1' },
      lines: buildTransferJournalLines({ itemId: 1, amountMinor: 5000n, originLocationId: 1, destinationLocationId: 2, transferReference: 'TR-API-1' }),
    });
    const token = 'acct-token'; const secret = 'acct-secret';
    bindSession(db, localAccountant, token, secret);
    const auth = authHeaders(token, secret);
    const detail = await call(port, 'GET', `/api/accounting/journal/${transfer.journalId}`, undefined, auth);
    assert.equal(detail.status, 403);
    const companyToken = 'company-acct-token'; const companySecret = 'company-acct-secret';
    bindSession(db, companyAccountant, companyToken, companySecret);
    const companyDetail = await call(port, 'GET', `/api/accounting/journal/${transfer.journalId}`, undefined, authHeaders(companyToken, companySecret));
    assert.equal(companyDetail.status, 200, JSON.stringify(companyDetail.json));
    const list = await call(port, 'GET', '/api/accounting/journal?sourceType=transfer', undefined, auth);
    assert.equal(list.status, 200);
    assert.equal(list.json.entries.length, 0);
  } finally { await close(server); db.close(); }
});

test('journal reverse endpoint is permissioned idempotent and prevents double reversal', async () => {
  const { db, server, port, owner } = await fixture();
  try {
    const posted = postSale(db, owner);
    const payload = { reason: 'semantic test reversal', idempotencyKey: 'reverse-api-1' };
    const first = await call(port, 'POST', `/api/accounting/journal/${posted.journalId}/reverse`, payload, ownerAuth());
    assert.equal(first.status, 201, JSON.stringify(first.json));
    assert.equal(first.json.totalDebitMinor, '160000');
    const replay = await call(port, 'POST', `/api/accounting/journal/${posted.journalId}/reverse`, payload, ownerAuth());
    assert.equal(replay.status, 200);
    assert.equal(replay.json.journalId, first.json.journalId);
    const second = await call(port, 'POST', `/api/accounting/journal/${posted.journalId}/reverse`, { reason: 'second', idempotencyKey: 'reverse-api-2' }, ownerAuth());
    assert.equal(second.status, 409);
  } finally { await close(server); db.close(); }
});

test('journal correction validation exposes safe accounting error categories', async () => {
  const { db, server, port, owner } = await fixture();
  try {
    const posted = postSale(db, owner);
    const unbalanced = await call(port, 'POST', `/api/accounting/journal/${posted.journalId}/correct`, {
      reason: 'semantic correction test', idempotencyKey: 'correct-unbalanced-api-1',
      correctionLines: [
        { accountSlot: 'sale.asset.cash', debitMinor: '1000', dimensions: { locationId: 1, cashSessionId: 1 } },
        { accountSlot: 'sale.revenue', creditMinor: '999', dimensions: { locationId: 1 } },
      ],
    }, ownerAuth());
    assert.equal(unbalanced.status, 400, JSON.stringify(unbalanced.json));
    assert.equal(unbalanced.json.error, 'unbalanced journal');
  } finally { await close(server); db.close(); }
});

test('settlement evidence endpoint posts clearing cycle replayably and rejects unbalanced evidence', async () => {
  const { db, server, port } = await fixture();
  try {
    const payload = {
      evidenceRef: 'evidence-api-1', channelCode: 'qris', bankId: 1, locationId: 1,
      grossMinor: '30000', feeMinor: '1000', netMinor: '29000',
      settledAt: `${today()}T10:00:00.000Z`, idempotencyKey: 'settlement-api-1',
    };
    const first = await call(port, 'POST', '/api/accounting/settlement-evidence', payload, ownerAuth());
    assert.equal(first.status, 201, JSON.stringify(first.json));
    assert.equal(first.json.totalDebitMinor, '30000');
    const evidenceLink = db.prepare('SELECT journal_id FROM accounting_settlement_evidence WHERE evidence_ref = ?').get('evidence-api-1') as { journal_id: string | null };
    assert.equal(evidenceLink.journal_id, first.json.journalId);
    const replay = await call(port, 'POST', '/api/accounting/settlement-evidence', payload, ownerAuth());
    assert.equal(replay.status, 200);
    assert.equal(replay.json.evidenceId, first.json.evidenceId);
    const duplicateRef = await call(port, 'POST', '/api/accounting/settlement-evidence', { ...payload, idempotencyKey: 'settlement-api-2' }, ownerAuth());
    assert.equal(duplicateRef.status, 409);
    const unbalanced = await call(port, 'POST', '/api/accounting/settlement-evidence', { ...payload, evidenceRef: 'bad-evidence', idempotencyKey: 'settlement-api-3', feeMinor: '999' }, ownerAuth());
    assert.equal(unbalanced.status, 400);
    const remote = await call(port, 'POST', '/api/accounting/settlement-evidence', { ...payload, evidenceRef: 'remote-evidence', idempotencyKey: 'settlement-remote-1' }, remoteAuth());
    assert.equal(remote.status, 403);
  } finally { await close(server); db.close(); }
});

test('cutover batch detail and COA read endpoints are permissioned additive read surfaces', async () => {
  const { db, server, port } = await fixture();
  try {
    const cash = db.prepare("SELECT id FROM accounting_accounts WHERE code = '1000'").get() as { id: number };
    db.prepare(`INSERT INTO accounting_opening_balance_batches(id, status, cutover_date, source, evidence_summary, created_by, idempotency_key)
      VALUES ('batch-api-1', 'draft', ?, 'manual_test', 'fixture evidence', 'owner-api', 'cutover-api-1')`).run(today());
    db.prepare(`INSERT INTO accounting_opening_balance_lines(batch_id, line_no, account_id, debit_minor, credit_minor, dimensions_json, evidence_ref)
      VALUES ('batch-api-1', 1, ?, 1000, 0, '{}', 'evidence-line-1')`).run(cash.id);
    const detail = await call(port, 'GET', '/api/accounting/cutover-batches/batch-api-1', undefined, ownerAuth());
    assert.equal(detail.status, 200, JSON.stringify(detail.json));
    assert.equal(detail.json.lines[0].debitMinor, '1000');
    const coa = await call(port, 'GET', '/api/accounting/coa', undefined, ownerAuth());
    assert.equal(coa.status, 200);
    assert.equal(coa.json.accounts.some((account: any) => account.code === '1000'), true);
    assert.equal((await call(port, 'GET', '/api/accounting/coa', undefined, cashierAuth())).status, 403);
  } finally { await close(server); db.close(); }
});

test('reconciliation read permission is sufficient for reconciliation reports but not journals', async () => {
  const { server, port } = await fixture();
  try {
    const reconciliation = await call(port, 'GET', '/api/accounting/reconciliation/cash-bank?locationId=1', undefined, reconAuth());
    assert.equal(reconciliation.status, 200, JSON.stringify(reconciliation.json));
    const companyWide = await call(port, 'GET', '/api/accounting/reconciliation/cash-bank', undefined, reconAuth());
    assert.equal(companyWide.status, 200, JSON.stringify(companyWide.json));
    const journal = await call(port, 'GET', '/api/accounting/journal?locationId=1', undefined, reconAuth());
    assert.equal(journal.status, 403);
  } finally {
    await close(server);
  }
});
