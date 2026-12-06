import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { postPurchase, type Actor } from '../src/posting.ts';
import { approveOpeningBalanceBatch, createOpeningBalanceBatch } from '../src/accounting/cutover.ts';
import { createAccount } from '../src/accounting/coa.ts';
import { postSettlementEvidence, upsertChannelCustody } from '../src/accounting/custody.ts';
import { testActor } from './helpers/posting-actor.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

async function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; json: any; headers: IncomingHttpHeaders }>((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1', port, path, method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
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

async function ownerFixture(db: DatabaseSync, port: number): Promise<{ auth: Record<string, string>; actor: ActorContext; purchaseJournalId: string }> {
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: 'owner security password', deviceName: 'security test device', locationId: 1,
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
  const postingActor: Actor = testActor(['inventory.purchase.create'], { id: actor.userId });
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 1, unitCost: 1000,
    actor: postingActor, actorContext: actor, deviceId: actor.deviceId, idempotencyKey: 'security-purchase-1',
    settlement: { kind: 'paid_now', channelCode: 'cash' },
  });
  const journal = db.prepare(`SELECT id FROM accounting_journal_entries WHERE source_type = 'purchase'`).get() as { id: string };
  return {
    actor,
    purchaseJournalId: journal.id,
    auth: {
      cookie: (bootstrap.headers['set-cookie'] as string[]).map((cookie) => cookie.split(';')[0]).join('; '),
      'x-csrf-token': bootstrap.json.csrfToken,
    },
  };
}

test('accounting api error mapping is explicit without leaking internals or payload', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, purchaseJournalId } = await ownerFixture(db, port);

  const missing = await call(port, 'GET', '/api/accounting/journal/jrn_missing', undefined, auth);
  assert.equal(missing.status, 404);
  assert.equal(missing.json.code, 'not_found');
  assert.equal(missing.json.error, 'resource not found');

  const unbalanced = await call(port, 'POST', `/api/accounting/journal/${purchaseJournalId}/correct`, {
    reason: 'unbalanced test', idempotencyKey: 'security-unbalanced-1',
    correctionLines: [{ accountSlot: 'purchase.inventory', debitMinor: '100', dimensions: { itemId: 1, locationId: 1, sourceLineId: 'sec-1' } }],
  }, auth);
  assert.equal(unbalanced.status, 400);
  assert.equal(unbalanced.json.error, 'unbalanced journal');

  const unmapped = await call(port, 'POST', `/api/accounting/journal/${purchaseJournalId}/correct`, {
    reason: 'unmapped test', idempotencyKey: 'security-unmapped-1',
    correctionLines: [
      { accountSlot: 'attacker.controlled.slot', debitMinor: '100', dimensions: { locationId: 1 } },
      { accountSlot: 'purchase.cash', creditMinor: '100', dimensions: { locationId: 1 } },
    ],
  }, auth);
  assert.equal(unmapped.status, 400);
  assert.equal(unmapped.json.error, 'missing account mapping');
  assert.equal(JSON.stringify(unmapped.json).includes('attacker.controlled.slot'), false);
});

test('accounting mutations require csrf and never trust client actor authority', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, purchaseJournalId } = await ownerFixture(db, port);
  const withoutCsrf = await call(port, 'POST', `/api/accounting/journal/${purchaseJournalId}/reverse`, {
    reason: 'csrf test', idempotencyKey: 'security-csrf-1',
  }, { cookie: auth.cookie });
  assert.equal(withoutCsrf.status, 403);
  assert.equal(withoutCsrf.json.code, 'invalid_csrf');

  const forged = await call(port, 'POST', `/api/accounting/journal/${purchaseJournalId}/reverse`, {
    reason: 'forged actor test', idempotencyKey: 'security-forged-1',
    actor: { userId: 'attacker', permissions: ['accounting.journal.reverse'] },
    actorContext: { userId: 'attacker', roles: ['owner'] },
  }, auth);
  assert.equal(forged.status, 201);
  const journal = db.prepare('SELECT actor_user_id FROM accounting_journal_entries WHERE id = ?').get(forged.json.journalId) as { actor_user_id: string };
  assert.notEqual(journal.actor_user_id, 'attacker');
});

test('cutover approval payload is canonicalized by the http approval registry from authoritative batch state', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, actor } = await ownerFixture(db, port);
  const batch = createOpeningBalanceBatch(db, actor, {
    cutoverDate: '2026-12-01',
    source: 'legacy_evidence',
    evidenceSummary: 'opname opening security test',
    idempotencyKey: 'security-opening-batch-1',
    lines: [{ accountCode: '1200', debitMinor: 1000n, dimensions: { itemId: 1, locationId: 1 }, evidenceRef: 'opname-security-1' }],
  });
  approveOpeningBalanceBatch(db, actor, batch.id);

  const response = await call(port, 'POST', '/api/approvals', {
    actionType: 'accounting.cutover.post',
    reason: 'owner kedua memeriksa evidence opening balance',
    payload: { batchId: batch.id },
  }, auth);
  assert.equal(response.status, 201);
  assert.deepEqual(response.json.approval.payloadSnapshot, {
    actionType: 'accounting.cutover.post',
    batchId: batch.id,
    cutoverDate: '2026-12-01',
    locationId: 1,
    totalDebitMinor: '1000',
  });
  assert.equal(JSON.stringify(response.json).includes('approval code'), false);
});

test('api rejects malformed minor strings without creating correction journals or consuming side effects', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, purchaseJournalId } = await ownerFixture(db, port);
  const before = Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count);
  for (const [index, amount] of ['1e6', '1.5', '-100', 'NaN', 'Infinity', '01'].entries()) {
    const response = await call(port, 'POST', `/api/accounting/journal/${purchaseJournalId}/correct`, {
      reason: 'malformed minor test', idempotencyKey: `security-malformed-${index}`,
      correctionLines: [
        { accountSlot: 'purchase.inventory', debitMinor: amount, dimensions: { itemId: 1, locationId: 1, sourceLineId: `bad-${index}` } },
        { accountSlot: 'purchase.cash', creditMinor: amount, dimensions: { locationId: 1 } },
      ],
    }, auth);
    assert.equal(response.status, 400, amount);
    assert.equal(response.json.code, 'validation');
  }
  const after = Number((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count);
  assert.equal(after, before);
});

test('accounting audit payloads keep operational facts readable instead of redacting safe names', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { actor } = await ownerFixture(db, port);
  createAccount(db, actor, {
    code: '6100', name: 'Biaya Operasional', type: 'expense', normalBalance: 'debit', reason: 'audit naming test',
  });
  postSettlementEvidence(db, actor, {
    evidenceRef: 'audit-naming-settlement', channelCode: 'qris', bankId: 1, locationId: 1,
    grossMinor: 1000n, feeMinor: 25n, netMinor: 975n, settledAt: '2026-01-02T03:04:05.000Z',
    source: 'manual_evidence', idempotencyKey: 'audit-naming-settlement-1',
  });
  upsertChannelCustody(db, actor, { channelCode: 'qris', custody: 'bank_direct', bankId: 1, reason: 'audit naming test' });

  const rows = db.prepare(`
    SELECT action, before_json AS beforeJson, after_json AS afterJson
    FROM audit_events WHERE action LIKE 'accounting.%' ORDER BY id
  `).all() as Array<{ action: string; beforeJson: string | null; afterJson: string | null }>;
  assert.equal(rows.length >= 5, true, 'fixture must exercise journal, COA, custody, and settlement accounting audits');
  const redacted = rows.filter((row) => `${row.beforeJson ?? ''}${row.afterJson ?? ''}`.includes('[redacted]')).map((row) => row.action);
  assert.deepEqual(redacted, [], 'safe operational accounting facts must use redaction-safe audit names');

  const accountAudit = rows.find((row) => row.action === 'accounting.coa.create');
  assert.equal(JSON.parse(String(accountAudit?.afterJson)).accountRef, '6100');
  const custodyAudit = rows.find((row) => row.action === 'accounting.custody.upsert');
  assert.equal(JSON.parse(String(custodyAudit?.afterJson)).paymentChannel, 'qris');
  const settlementAudit = rows.find((row) => row.action === 'accounting.settlement_evidence.posted');
  assert.equal(JSON.parse(String(settlementAudit?.afterJson)).paymentChannel, 'qris');
});


test('api correction accepts exact minor strings beyond max safe integer and returns them unchanged', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const { auth, purchaseJournalId } = await ownerFixture(db, port);
  const large = '9007199254740993';
  const correction = await call(port, 'POST', `/api/accounting/journal/${purchaseJournalId}/correct`, {
    reason: 'large exact minor correction', idempotencyKey: 'security-large-correction-1',
    correctionLines: [
      { accountSlot: 'purchase.inventory', debitMinor: large, dimensions: { itemId: 1, locationId: 1, sourceLineId: 'large-api' } },
      { accountSlot: 'purchase.cash', creditMinor: large, dimensions: { locationId: 1 } },
    ],
  }, auth);
  assert.equal(correction.status, 201);
  assert.equal(correction.json.totalDebitMinor, large);
  assert.equal(correction.json.totalCreditMinor, large);
  const detail = await call(port, 'GET', `/api/accounting/journal/${correction.json.journalId}`, undefined, auth);
  assert.equal(detail.status, 200);
  assert.equal(detail.json.totalDebitMinor, large);
  assert.equal(detail.json.lines[0].debitMinor, large);
});
