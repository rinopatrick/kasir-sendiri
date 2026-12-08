import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { postPurchase } from '../src/posting.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';

const OWNER_PASSWORD = 'owner test password';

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

async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}


function sha(value: string): string { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function directSession(db: DatabaseSync, userId: string, label: string, locationId: number, options: { remote?: boolean; pin?: boolean } = {}) {
  const csrfToken = sha(`token-${label}:csrf`);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by) VALUES (?,?,?,?,?,?,?)")
    .run(`dev-${label}`, label, 'counter', locationId, 'active', sha(`secret-${label}`), userId);
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,is_remote,credential_kind,expires_at,idle_expires_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(`ses-${label}`, userId, `dev-${label}`, sha(`token-${label}`), sha(csrfToken), 1, options.remote ? 1 : 0, options.pin ? 'pin' : 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z');
  return { cookie: `ks_session=token-${label}; ks_device=secret-${label}`, 'x-csrf-token': csrfToken };
}

function cookies(headers: IncomingHttpHeaders) {
  const value = headers['set-cookie'];
  return Array.isArray(value) ? value.map((cookie) => cookie.split(';')[0]).join('; ') : '';
}

async function ownerAuth(port: number) {
  const boot = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner', password: OWNER_PASSWORD, deviceName: 'owner device', locationId: 1,
  });
  assert.equal(boot.status, 201, JSON.stringify(boot.json));
  return { cookie: cookies(boot.headers), 'x-csrf-token': boot.json.csrfToken };
}

test('sales return routes require authentication and mutations require CSRF', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await ownerAuth(port);

  const unauthenticatedRead = await call(port, 'GET', '/api/sales-returns');
  assert.equal(unauthenticatedRead.status, 401);
  assert.equal(unauthenticatedRead.json.code, 'unauthenticated');

  const unauthenticatedCreate = await call(port, 'POST', '/api/sales-returns', {});
  assert.equal(unauthenticatedCreate.status, 401);
  assert.equal(unauthenticatedCreate.json.code, 'unauthenticated');

  const withoutCsrf = await call(port, 'POST', '/api/sales-returns', {}, { cookie: auth.cookie });
  assert.equal(withoutCsrf.status, 403);
  assert.equal(withoutCsrf.json.code, 'invalid_csrf');
});

function validCreateBody() {
  return {
    idempotencyKey: 'ret-wire',
    receiptMode: 'anchored',
    referenceSaleRef: 'missing-sale',
    locationId: 1,
    cashSessionId: 1,
    reasonCategory: 'other',
    reasonNote: 'valid wire shape',
    lines: [{ originalMovementId: 1, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'cash' },
  };
}

test('create return input is strict whitelist exact wire and unanchored is feature disabled', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const auth = await ownerAuth(port);

  for (const body of [
    { ...validCreateBody(), refundTotalMinor: '1' },
    { ...validCreateBody(), refund: { channelCode: 'cash', amountMinor: '1' } },
    { ...validCreateBody(), lines: [{ originalMovementId: 1, qty: 1, condition: 'sellable' }] },
    { ...validCreateBody(), lines: [{ originalMovementId: 1, qty: '1.2', condition: 'sellable' }] },
  ]) {
    const response = await call(port, 'POST', '/api/sales-returns', body, auth);
    assert.equal(response.status, 400, JSON.stringify(response.json));
    assert.equal(response.json.code, 'validation');
  }

  const unanchored = await call(port, 'POST', '/api/sales-returns', { ...validCreateBody(), receiptMode: 'unanchored' }, auth);
  assert.equal(unanchored.status, 403, JSON.stringify(unanchored.json));
  assert.equal(unanchored.json.code, 'feature_disabled');
});

async function saleFixture() {
  const base = await fixture();
  const auth = await ownerAuth(base.port);
  const me = await call(base.port, 'GET', '/api/auth/me', undefined, auth);
  assert.equal(me.status, 200, JSON.stringify(me.json));
  const actorContext: ActorContext = {
    userId: me.json.user.id,
    username: me.json.user.username,
    displayName: me.json.user.displayName,
    sessionId: me.json.session.id,
    deviceId: me.json.device.id,
    deviceType: me.json.device.type,
    locationId: me.json.device.locationId,
    roles: ['owner'],
    isRemote: false,
    authVersion: 1,
    credentialKind: 'password',
  };
  postPurchase(base.db, {
    itemId: 1, locationId: 1, qty: 20, unitCost: 8000,
    actor: { id: actorContext.userId, permissions: ['inventory.purchase.create'] },
    actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: actorContext.deviceId,
    idempotencyKey: 'buy-return-api',
  });
  const opened = await call(base.port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: 'open-return-api' }, auth);
  assert.equal(opened.status, 201, JSON.stringify(opened.json));
  const sale = await call(base.port, 'POST', '/api/sales', {
    locationId: 1,
    cashSessionId: opened.json.sessionId,
    idempotencyKey: 'sale-return-api',
    lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }, { channelCode: 'qris', amount: 12000, bankId: 1 }],
  }, auth);
  assert.equal(sale.status, 201, JSON.stringify(sale.json));
  const movement = base.db.prepare("SELECT id FROM movements WHERE ref_id = ? AND type = 'sale' ORDER BY id LIMIT 1").get(sale.json.refId) as { id: number };
  const cashAllocation = base.db.prepare("SELECT id FROM payment_allocations WHERE sale_ref = ? AND channel_code = 'cash'").get(sale.json.refId) as { id: number };
  const qrisAllocation = base.db.prepare("SELECT id FROM payment_allocations WHERE sale_ref = ? AND channel_code = 'qris'").get(sale.json.refId) as { id: number };
  return { ...base, auth, me, actorContext, sessionId: opened.json.sessionId as number, sale: sale.json, saleMovementId: Number(movement.id), cashAllocationId: Number(cashAllocation.id), qrisAllocationId: Number(qrisAllocation.id) };
}

test('cash return create is exact idempotent and returnable read exposes fixed wire strings', async (t) => {
  const { db, server, port, auth, sessionId, sale, saleMovementId, cashAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  const body = {
    ...validCreateBody(),
    idempotencyKey: 'ret-cash-api',
    referenceSaleRef: sale.refId,
    cashSessionId: sessionId,
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  };
  const created = await call(port, 'POST', '/api/sales-returns', body, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.equal(created.json.refundTotalMinor, '1200000');
  assert.equal(created.json.idempotentReplay, false);
  assert.equal(created.json.claim, null);
  assert.equal(JSON.stringify(created.json).includes('cost'), false);

  const replay = await call(port, 'POST', '/api/sales-returns', body, auth);
  assert.equal(replay.status, 200, JSON.stringify(replay.json));
  assert.equal(replay.json.idempotentReplay, true);
  assert.equal(replay.json.returnId, created.json.returnId);

  const conflict = await call(port, 'POST', '/api/sales-returns', { ...body, lines: [{ ...body.lines[0], qty: '1.500000' }] }, auth);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, 'conflict');

  const doubleRefund = await call(port, 'POST', '/api/sales-returns', { ...body, idempotencyKey: 'ret-cash-api-double', lines: [{ ...body.lines[0], qty: '2.000000' }] }, auth);
  assert.equal(doubleRefund.status, 409);
  assert.equal(doubleRefund.json.code, 'return_qty_exceeded');

  const returnable = await call(port, 'GET', `/api/sales/returnable?refId=${encodeURIComponent(sale.refId)}`, undefined, auth);
  assert.equal(returnable.status, 200, JSON.stringify(returnable.json));
  assert.equal(returnable.json.lines[0].returnedQty, '1.000000');
  assert.equal(returnable.json.lines[0].remainingQty, '1.000000');
  assert.equal(returnable.json.lines[0].unitPriceText, '12000.00');
  assert.equal(returnable.json.sale.totalMinor, '2400000');
});

function insertRoleUser(db: DatabaseSync, id: string, username: string, roleKey: string, password = 'operational test password') {
  const role = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(roleKey) as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,pin_enabled,must_change_password,location_scope_mode,auth_version) VALUES(?,?,?,'active',?,0,0,'all',1)")
    .run(id, username, username, hashPassword(password));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES(?,?,?)').run(id, role.id, id);
}
async function loginRoleUser(port: number, ownerHeaders: Record<string, string>, username: string, password = 'operational test password') {
  const deviceCookie = ownerHeaders.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  assert.ok(deviceCookie, 'missing device cookie');
  const login = await call(port, 'POST', '/api/auth/login', { username, password }, { cookie: deviceCookie });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  return { cookie: cookies(login.headers), 'x-csrf-token': login.json.csrfToken };
}

test('return create accepts frozen qtyExact input beside legacy fixed qty and rejects conflicts without writes', async (t) => {
  const { db, server, port, auth, sessionId, sale, saleMovementId, cashAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  const base = {
    ...validCreateBody(),
    referenceSaleRef: sale.refId,
    cashSessionId: sessionId,
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  };

  const exactOnly = await call(port, 'POST', '/api/sales-returns', {
    ...base,
    idempotencyKey: 'ret-qty-exact-only',
    lines: [{ originalMovementId: saleMovementId, qtyExact: '0.25', condition: 'sellable' }],
  }, auth);
  assert.equal(exactOnly.status, 201, JSON.stringify(exactOnly.json));
  assert.equal(exactOnly.json.refundTotalMinor, '300000');

  const bothAgree = await call(port, 'POST', '/api/sales-returns', {
    ...base,
    idempotencyKey: 'ret-qty-both-agree',
    lines: [{ originalMovementId: saleMovementId, qty: '0.500000', qtyExact: '0.5', condition: 'sellable' }],
  }, auth);
  assert.equal(bothAgree.status, 201, JSON.stringify(bothAgree.json));
  assert.equal(bothAgree.json.refundTotalMinor, '600000');

  const before = Number((db.prepare('SELECT COUNT(*) AS count FROM sales_return_documents').get() as { count: number }).count);
  for (const [key, line] of [
    ['ret-qty-conflict', { originalMovementId: saleMovementId, qty: '0.500000', qtyExact: '0.500001', condition: 'sellable' }],
    ['ret-qty-exact-malformed', { originalMovementId: saleMovementId, qtyExact: '1e0', condition: 'sellable' }],
    ['ret-qty-exact-overscale', { originalMovementId: saleMovementId, qtyExact: '0.0000001', condition: 'sellable' }],
    ['ret-qty-exact-number', { originalMovementId: saleMovementId, qtyExact: 1, condition: 'sellable' }],
  ] as const) {
    const response = await call(port, 'POST', '/api/sales-returns', { ...base, idempotencyKey: key, lines: [line] }, auth);
    assert.equal(response.status, 400, `${key}: ${JSON.stringify(response.json)}`);
    assert.equal(response.json.code, 'validation');
  }
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM sales_return_documents').get() as { count: number }).count), before);
});

test('return list/detail keyset read models use exact strings and omit cost without inventory.cost.read', async (t) => {
  const { db, server, port, auth, sessionId, sale, saleMovementId, cashAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  insertRoleUser(db, 'usr-cashier-read', 'cashier-read', 'cashier');
  const cashierAuth = await loginRoleUser(port, auth, 'cashier-read');

  const created = await call(port, 'POST', '/api/sales-returns', {
    ...validCreateBody(),
    idempotencyKey: 'ret-read-api',
    referenceSaleRef: sale.refId,
    cashSessionId: sessionId,
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  }, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));

  const list = await call(port, 'GET', '/api/sales-returns?locationId=1&limit=10', undefined, cashierAuth);
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.equal(list.json.items.length, 1);
  assert.equal(list.json.items[0].returnId, created.json.returnId);
  assert.equal(list.json.items[0].refundTotalMinor, '1200000');
  assert.equal(list.json.items[0].status, 'posted');
  assert.equal(list.json.items[0].settlementKind, 'drawer_cash_out');
  assert.equal(list.json.nextCursor, null);
  assert.equal(JSON.stringify(list.json).includes('cost'), false);

  const cashierDetail = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, cashierAuth);
  assert.equal(cashierDetail.status, 200, JSON.stringify(cashierDetail.json));
  assert.equal(cashierDetail.json.lines[0].qty, '1.000000');
  assert.equal(cashierDetail.json.lines[0].refundMinor, '1200000');
  assert.equal('unitCostText' in cashierDetail.json.lines[0], false);
  assert.equal('costReversalMinor' in cashierDetail.json.lines[0], false);
  assert.equal('inventoryCostTotalMinor' in cashierDetail.json, false);

  const ownerDetail = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, auth);
  assert.equal(ownerDetail.status, 200, JSON.stringify(ownerDetail.json));
  assert.equal(ownerDetail.json.lines[0].unitCostText, '8000');
  assert.equal(ownerDetail.json.lines[0].costReversalMinor, '800000');
  assert.equal(ownerDetail.json.inventoryCostTotalMinor, '800000');
});

test('reversal route accepts only opaque ids, reverses whole document once, and restores returnable qty', async (t) => {
  const { db, server, port, auth, sessionId, sale, saleMovementId, cashAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  const created = await call(port, 'POST', '/api/sales-returns', {
    ...validCreateBody(), idempotencyKey: 'ret-reverse-api', referenceSaleRef: sale.refId, cashSessionId: sessionId,
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  }, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));

  const badBody = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, { idempotencyKey: 'rv-api', reason: 'salah retur', extra: true }, auth);
  assert.equal(badBody.status, 400);
  assert.equal(badBody.json.code, 'validation');

  const byRef = await call(port, 'POST', `/api/sales-returns/${encodeURIComponent(created.json.refId)}/reversal`, { idempotencyKey: 'rv-ref', reason: 'salah retur' }, auth);
  assert.equal(byRef.status, 400);
  assert.equal(byRef.json.code, 'validation');

  const reversalBody = { idempotencyKey: 'rv-api', reason: 'salah retur' };
  const reversed = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, reversalBody, auth);
  assert.equal(reversed.status, 201, JSON.stringify(reversed.json));
  assert.equal(reversed.json.returnId, created.json.returnId);
  assert.match(reversed.json.reversalRefId, /\/RV\//);
  assert.equal(reversed.json.idempotentReplay, false);

  const exactReplay = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, reversalBody, auth);
  assert.equal(exactReplay.status, 200, JSON.stringify(exactReplay.json));
  assert.equal(exactReplay.json.idempotentReplay, true);
  assert.equal(exactReplay.json.reversalId, reversed.json.reversalId);
  assert.equal(exactReplay.json.journalId, reversed.json.journalId);

  insertRoleUser(db, 'usr-reversal-replay-owner', 'reversal-replay-owner', 'owner');
  const otherReversalActor = directSession(db, 'usr-reversal-replay-owner', 'reversal-replay-owner', 1);
  const differentActorReplay = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, reversalBody, otherReversalActor);
  assert.equal(differentActorReplay.status, 409);
  assert.equal(differentActorReplay.json.code, 'conflict');

  const detail = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, auth);
  assert.equal(detail.json.status, 'reversed');
  assert.equal(detail.json.refundTotalMinor, '1200000');
  assert.equal(detail.json.reversal.reason, 'salah retur');

  const returnable = await call(port, 'GET', `/api/sales/returnable?refId=${encodeURIComponent(sale.refId)}`, undefined, auth);
  assert.equal(returnable.json.lines[0].returnedQty, '0.000000');
  assert.equal(returnable.json.lines[0].remainingQty, '2.000000');

  const twice = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, { idempotencyKey: 'rv-api-2', reason: 'lagi' }, auth);
  assert.equal(twice.status, 409);
  assert.equal(twice.json.code, 'return_already_reversed');
});

test('refund repayment claims list and verify use opaque ids exact strings and exact idempotent replay', async (t) => {
  const { db, server, port, auth, sessionId, sale, saleMovementId, qrisAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  const createBody = {
    idempotencyKey: 'ret-external-api', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, reasonCategory: 'other', reasonNote: 'valid wire shape',
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'qris', bankId: 1, originalPaymentAllocationId: qrisAllocationId },
  };
  const created = await call(port, 'POST', '/api/sales-returns', createBody, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.equal(created.json.claim.status, 'unverified');
  const claimId = created.json.claim.id as string;

  insertRoleUser(db, 'usr-create-replay-owner', 'create-replay-owner', 'owner');
  const otherCreateActor = directSession(db, 'usr-create-replay-owner', 'create-replay-owner', 1);
  const differentActorCreate = await call(port, 'POST', '/api/sales-returns', createBody, otherCreateActor);
  assert.equal(differentActorCreate.status, 409);
  assert.equal(differentActorCreate.json.code, 'conflict');

  const list = await call(port, 'GET', '/api/refund-repayment-claims?locationId=1&claimStatus=unverified&limit=10', undefined, auth);
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.equal(list.json.items.length, 1);
  assert.equal(list.json.items[0].claimId, claimId);
  assert.equal(list.json.items[0].amountMinor, '1200000');
  assert.equal(list.json.items[0].settlementKind, 'external_repayment_claim');
  assert.equal(list.json.nextCursor, null);

  const verifyBody = { idempotencyKey: 'verify-claim-api', verificationMethod: 'provider_export_reference', verificationReference: 'provider-export-001', reason: 'mutasi provider cocok' };
  const bad = await call(port, 'POST', `/api/refund-repayment-claims/${claimId}/verify`, { ...verifyBody, amountMinor: '1200000' }, auth);
  assert.equal(bad.status, 400);
  assert.equal(bad.json.code, 'validation');

  const verified = await call(port, 'POST', `/api/refund-repayment-claims/${claimId}/verify`, verifyBody, auth);
  assert.equal(verified.status, 201, JSON.stringify(verified.json));
  assert.equal(verified.json.status, 'verified');
  assert.equal(verified.json.claimId, claimId);
  assert.equal(verified.json.idempotentReplay, false);

  const replay = await call(port, 'POST', `/api/refund-repayment-claims/${claimId}/verify`, verifyBody, auth);
  assert.equal(replay.status, 200, JSON.stringify(replay.json));
  assert.equal(replay.json.idempotentReplay, true);
  assert.equal(replay.json.verificationJournalId, verified.json.verificationJournalId);

  const differentActorVerify = await call(port, 'POST', `/api/refund-repayment-claims/${claimId}/verify`, verifyBody, otherCreateActor);
  assert.equal(differentActorVerify.status, 409);
  assert.equal(differentActorVerify.json.code, 'conflict');

  const differentPayload = await call(port, 'POST', `/api/refund-repayment-claims/${claimId}/verify`, { ...verifyBody, verificationReference: 'different' }, auth);
  assert.equal(differentPayload.status, 409);
  assert.equal(differentPayload.json.code, 'conflict');

  const detail = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, auth);
  assert.equal(detail.json.claim.status, 'verified');
  assert.equal(detail.json.claim.verificationReference, 'provider-export-001');
  assert.equal(detail.json.claim.amountMinor, '1200000');
});

test('refund routes enforce PIN scope remote restriction cross-location bounds and approval-backed cashier create', async (t) => {
  const { db, server, port, auth, me, sale, saleMovementId, qrisAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  const created = await call(port, 'POST', '/api/sales-returns', {
    idempotencyKey: 'ret-negative-api', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, reasonCategory: 'other', reasonNote: 'negative fixture',
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'qris', bankId: 1, originalPaymentAllocationId: qrisAllocationId },
  }, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const claimId = created.json.claim.id as string;

  insertRoleUser(db, 'usr-remote-verify', 'remote-verify', 'cashier');
  db.prepare('INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?,?,?,?,?)')
    .run('usr-remote-verify', 'sales_return.claim.verify', 'allow', 'test remote restriction', 'usr-remote-verify');
  const remote = directSession(db, 'usr-remote-verify', 'remote-verify', 1, { remote: true });
  const remoteDenied = await call(port, 'POST', `/api/refund-repayment-claims/${claimId}/verify`, {
    idempotencyKey: 'remote-verify', verificationMethod: 'provider_export_reference', verificationReference: 'x', reason: 'remote attempt',
  }, remote);
  assert.equal(remoteDenied.status, 403);
  assert.equal(remoteDenied.json.code, 'forbidden');

  const pin = directSession(db, me.json.user.id, 'pin-owner', 1, { pin: true });
  const pinDenied = await call(port, 'POST', '/api/sales-returns', validCreateBody(), pin);
  assert.equal(pinDenied.status, 403);
  assert.equal(pinDenied.json.code, 'forbidden');

  db.prepare('INSERT OR IGNORE INTO locations(id,name) VALUES (2,?)').run('Cabang');
  insertRoleUser(db, 'usr-owner-loc2', 'owner-loc2', 'owner');
  const loc2 = directSession(db, 'usr-owner-loc2', 'owner-loc2', 2);
  const crossLocation = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, loc2);
  assert.equal(crossLocation.status, 403);
  assert.equal(crossLocation.json.code, 'forbidden');

  insertRoleUser(db, 'usr-cashier-create', 'cashier-create', 'cashier');
  const cashier = directSession(db, 'usr-cashier-create', 'cashier-create', 1);
  const cashierCreate = await call(port, 'POST', '/api/sales-returns', {
    idempotencyKey: 'ret-cashier-needs-approval', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, reasonCategory: 'other', reasonNote: 'cashier needs approval',
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'qris', bankId: 1, originalPaymentAllocationId: qrisAllocationId },
  }, cashier);
  assert.equal(cashierCreate.status, 403, JSON.stringify(cashierCreate.json));
  assert.equal(cashierCreate.json.code, 'APPROVAL_REQUIRED');
  assert.equal(cashierCreate.json.approvalRequest.actionType, 'sales_return.create');
  assert.equal(cashierCreate.json.approvalRequest.payload.version, 'sales-return-v1');
  assert.equal(cashierCreate.json.approvalRequest.payload.refundTotalMinor, '1200000');
  assert.equal(cashierCreate.json.approvalRequest.payload.lines[0].qty, '1.000000');
  assert.equal(JSON.stringify(cashierCreate.json.approvalRequest).includes('cost'), false);
  assert.equal(JSON.stringify(cashierCreate.json.approvalRequest).includes('code'), false);
});


test('claim review permission is split from cashier return read and mutation routes have no read alternative', async (t) => {
  const { db, server, port, auth, sale, saleMovementId, qrisAllocationId } = await saleFixture();
  t.after(async () => { await close(server); db.close(); });
  const created = await call(port, 'POST', '/api/sales-returns', {
    ...validCreateBody(), idempotencyKey: 'ret-claim-acl', referenceSaleRef: sale.refId, cashSessionId: undefined,
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'qris', bankId: 1, originalPaymentAllocationId: qrisAllocationId },
  }, auth);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  db.prepare("INSERT INTO auth_roles(id,key,name,description,system,active) VALUES ('role-return-readonly','return-readonly','Return Readonly','fixture custom read-only role',0,1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id,permission_key,effect) VALUES ('role-return-readonly','sales_return.read','allow')").run();
  insertRoleUser(db, 'usr-cashier-claim-acl', 'cashier-claim-acl', 'cashier');
  insertRoleUser(db, 'usr-admin-claim-acl', 'admin-claim-acl', 'admin');
  insertRoleUser(db, 'usr-return-readonly-acl', 'return-readonly-acl', 'return-readonly');
  const cashier = await loginRoleUser(port, auth, 'cashier-claim-acl');
  const admin = await loginRoleUser(port, auth, 'admin-claim-acl');
  const readonly = await loginRoleUser(port, auth, 'return-readonly-acl');

  const cashierClaims = await call(port, 'GET', '/api/refund-repayment-claims?locationId=1', undefined, cashier);
  assert.equal(cashierClaims.status, 403, 'cashier create/read context must not expose sensitive claim review queue');
  const cashierDetail = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, cashier);
  assert.equal(cashierDetail.status, 200, JSON.stringify(cashierDetail.json));
  assert.equal(cashierDetail.json.claim, null, 'cashier return detail must redact sensitive claim evidence');
  const adminClaims = await call(port, 'GET', '/api/refund-repayment-claims?locationId=1', undefined, admin);
  assert.equal(adminClaims.status, 200, JSON.stringify(adminClaims.json));
  assert.equal(adminClaims.json.items.length, 1, 'admin seed must retain backoffice claim review access');
  const ownerClaims = await call(port, 'GET', '/api/refund-repayment-claims?locationId=1', undefined, auth);
  assert.equal(ownerClaims.status, 200, 'owner template must retain sensitive claim review access');
  const readonlyDetail = await call(port, 'GET', `/api/sales-returns/${created.json.returnId}`, undefined, readonly);
  assert.equal(readonlyDetail.status, 200, 'custom read-only actor may read return operational context');
  assert.equal(readonlyDetail.json.claim, null, 'custom read-only actor must not receive sensitive claim evidence');
  const readonlyClaims = await call(port, 'GET', '/api/refund-repayment-claims?locationId=1', undefined, readonly);
  assert.equal(readonlyClaims.status, 403, 'custom read-only actor is denied sensitive claim queue');

  const { refundRoutes } = await import('../src/server/refund-routes.ts');
  const reversalRoute = refundRoutes().find((route) => route.path === '/api/sales-returns/:id/reversal');
  const verifyRoute = refundRoutes().find((route) => route.path === '/api/refund-repayment-claims/:id/verify');
  assert.deepEqual(reversalRoute?.alternativePermissions ?? [], []);
  assert.deepEqual(verifyRoute?.alternativePermissions ?? [], []);

  const reversalDenied = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, { idempotencyKey: 'rv-readonly-negative', reason: 'read-only attempt' }, cashier);
  assert.equal(reversalDenied.status, 403);
  const readonlyReversalDenied = await call(port, 'POST', `/api/sales-returns/${created.json.returnId}/reversal`, { idempotencyKey: 'rv-custom-readonly-negative', reason: 'read-only attempt' }, readonly);
  assert.equal(readonlyReversalDenied.status, 403);
  const verifyDenied = await call(port, 'POST', `/api/refund-repayment-claims/${created.json.claim.id}/verify`, { idempotencyKey: 'verify-readonly-negative', verificationMethod: 'bank_mutation_reference', verificationReference: 'readonly', reason: 'read-only attempt' }, cashier);
  assert.equal(verifyDenied.status, 403);
  const readonlyVerifyDenied = await call(port, 'POST', `/api/refund-repayment-claims/${created.json.claim.id}/verify`, { idempotencyKey: 'verify-custom-readonly-negative', verificationMethod: 'bank_mutation_reference', verificationReference: 'readonly', reason: 'read-only attempt' }, readonly);
  assert.equal(readonlyVerifyDenied.status, 403);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM sales_return_reversals').get() as { n: number }).n, 0, 'read-only reversal attempt writes no reversal facts');
  assert.equal(String((db.prepare('SELECT status FROM refund_repayment_claims WHERE id = ?').get(created.json.claim.id) as { status: string }).status), 'unverified', 'read-only verify attempt does not mutate claim');
});
