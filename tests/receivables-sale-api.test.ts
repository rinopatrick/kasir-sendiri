import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { postPurchase } from '../src/posting.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';

const OWNER_PASSWORD = 'owner test password';
const USER_PASSWORD = 'credit api user password';

async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { db, server, port: (server.address() as AddressInfo).port };
}
function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject); req.end(payload);
  });
}
async function close(server: Server) { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
function cookies(headers: IncomingHttpHeaders): string {
  const value = headers['set-cookie'];
  return Array.isArray(value) ? value.map((cookie) => cookie.split(';')[0]).join('; ') : '';
}
async function ownerAuth(port: number, db: DatabaseSync) {
  const boot = await call(port, 'POST', '/api/auth/bootstrap-owner', { username: 'owner', displayName: 'Owner', password: OWNER_PASSWORD, deviceName: 'owner device', locationId: 1 });
  assert.equal(boot.status, 201);
  const actor: ActorContext = {
    userId: boot.json.user.id, username: 'owner', displayName: 'Owner', sessionId: boot.json.session.id,
    deviceId: boot.json.device.id, deviceType: boot.json.device.type, locationId: 1, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password',
  };
  postPurchase(db, { itemId: 1, locationId: 1, qty: 20, unitCost: 8000, actor: { id: actor.userId, permissions: ['inventory.purchase.create'] }, actorContext: actor, settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: actor.deviceId, idempotencyKey: 'credit-api-purchase' });
  return { auth: { cookie: cookies(boot.headers), 'x-csrf-token': boot.json.csrfToken }, actor };
}
async function creditCustomer(port: number, auth: Record<string, string>, dueDays = 10) {
  const created = await call(port, 'POST', '/api/customers/inline', { displayName: `Credit API ${Math.random()}` }, auth);
  assert.equal(created.status, 200);
  const policy = await call(port, 'PATCH', `/api/customers/${created.json.id}/credit-policy`, { creditEnabled: true, defaultDueDays: dueDays, reason: 'aktivasi kredit teruji' }, auth);
  assert.equal(policy.status, 200);
  return created.json.id as string;
}
async function openDrawer(port: number, auth: Record<string, string>, key: string) {
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: key }, auth);
  assert.equal(opened.status, 201);
  return opened.json.sessionId as number;
}
function exactSale(sessionId: number, customerId: string, key = 'credit-api-sale') {
  return {
    locationId: 1, cashSessionId: sessionId, idempotencyKey: key,
    lines: [{ itemId: 1, qty: '1', unitPriceMinor: '1200000' }],
    payments: [{ channelCode: 'cash', amountMinor: '700000' }, { channelCode: 'customer_credit', amountMinor: '500000' }],
    credit: { customerId },
  };
}
function roleId(db: DatabaseSync, key: string): string {
  return (db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string }).id;
}
function insertUser(db: DatabaseSync, id: string, permissions: string[]) {
  db.prepare(`INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version) VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1)`)
    .run(id, id, id, hashPassword(USER_PASSWORD));
  db.prepare('INSERT INTO auth_roles(id, key, name, description, system, active) VALUES (?, ?, ?, ?, 0, 1)').run(`role_${id}`, `role_${id}`, id, 'test role');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(id, `role_${id}`, id);
  for (const permission of ['sale.create', ...permissions]) db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)').run(`role_${id}`, permission, 'allow');
}
async function loginUser(port: number, ownerCookie: string, id: string) {
  const device = ownerCookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${DEVICE_COOKIE}=`));
  const login = await call(port, 'POST', '/api/auth/login', { username: id, password: USER_PASSWORD }, { cookie: device! });
  assert.equal(login.status, 200);
  return { cookie: cookies(login.headers), 'x-csrf-token': login.json.csrfToken };
}

test('POST /api/sales accepts exact mixed cash credit and returns exact receivable evidence', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth, 21);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-1');
  const sale = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId), auth);
  assert.equal(sale.status, 201, JSON.stringify(sale.json));
  assert.equal(sale.json.totalTenderedMinor, '700000');
  assert.equal(sale.json.totalFinancedMinor, '500000');
  assert.equal(sale.json.changeMinor, '0');
  assert.ok(sale.json.receivableDocumentId);
  assert.ok(sale.json.journalId);
  assert.match(sale.json.policySnapshotHash, /^[0-9a-f]{64}$/);
  assert.equal(sale.json.policyDecision, 'allowed');
  const invoice = db.prepare('SELECT customer_id, due_date_source, original_amount_minor FROM receivable_documents WHERE id = ?').get(sale.json.receivableDocumentId) as Record<string, unknown>;
  assert.equal(invoice.customer_id, customerId);
  assert.equal(invoice.due_date_source, 'customer');
  assert.equal(Number(invoice.original_amount_minor), 500000);
});

test('legacy cash sale remains compatible while credit contract financing rules and mixed conflicts are enforced', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-2');
  const legacy = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: sessionId, idempotencyKey: 'legacy-cash-still-works',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 12000 }],
  }, auth);
  assert.equal(legacy.status, 201, JSON.stringify(legacy.json));
  assert.equal(legacy.json.totalTenderedMinor, '1200000');
  const missingCredit = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'credit-required'), credit: undefined }, auth);
  assert.equal(missingCredit.status, 400);
  assert.equal(missingCredit.json.code, 'credit_required');
  const forbiddenCredit = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: sessionId, idempotencyKey: 'credit-forbidden',
    lines: [{ itemId: 1, qty: '1', unitPriceMinor: '1200000' }], payments: [{ channelCode: 'cash', amountMinor: '1200000' }], credit: { customerId },
  }, auth);
  assert.equal(forbiddenCredit.status, 400);
  assert.equal(forbiddenCredit.json.code, 'credit_forbidden');
  const legacyForbiddenCredit = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: sessionId, idempotencyKey: 'legacy-credit-forbidden',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 12000 }], credit: { customerId },
  }, auth);
  assert.equal(legacyForbiddenCredit.status, 400);
  assert.equal(legacyForbiddenCredit.json.code, 'credit_forbidden');
  const conflict = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: sessionId, idempotencyKey: 'mixed-conflict',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000, unitPriceMinor: '1200001' }],
    payments: [{ channelCode: 'cash', amount: 12000, amountMinor: '1200000' }],
  }, auth);
  assert.equal(conflict.status, 400);
  assert.equal(conflict.json.code, 'validation');
});

test('sale.create alone is insufficient for credit and due-date override requires its own permission plus reason', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-3');
  insertUser(db, 'cashier_credit_plain', []);
  insertUser(db, 'cashier_credit_full', ['sale.credit_create']);
  const plain = await loginUser(port, auth.cookie, 'cashier_credit_plain');
  const full = await loginUser(port, auth.cookie, 'cashier_credit_full');
  const denied = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'credit-permission-denied'), plain);
  assert.equal(denied.status, 403);
  assert.equal(denied.json.code, 'forbidden');
  const overrideDenied = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'due-override-denied'), credit: { customerId, dueDate: '2099-01-01', dueDateOverrideReason: 'permintaan pelanggan' } }, full);
  assert.equal(overrideDenied.status, 403);
  assert.equal(overrideDenied.json.code, 'forbidden');
});

test('credit API error taxonomy distinguishes customer channel drawer and idempotency failures without sensitive detail', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-4');
  const missing = await call(port, 'POST', '/api/sales', exactSale(sessionId, 'cus_missing', 'err-customer-missing'), auth);
  assert.equal(missing.status, 404);
  assert.equal(missing.json.code, 'customer_not_found');
  const inactiveId = await creditCustomer(port, auth);
  db.prepare("UPDATE customers SET status = 'inactive' WHERE id = ?").run(inactiveId);
  const inactive = await call(port, 'POST', '/api/sales', exactSale(sessionId, inactiveId, 'err-customer-inactive'), auth);
  assert.equal(inactive.status, 409);
  assert.equal(inactive.json.code, 'customer_inactive');
  const disabledId = await creditCustomer(port, auth);
  db.prepare('UPDATE customer_credit_policies SET credit_enabled = 0 WHERE customer_id = ?').run(disabledId);
  const disabled = await call(port, 'POST', '/api/sales', exactSale(sessionId, disabledId, 'err-customer-disabled'), auth);
  assert.equal(disabled.status, 409);
  assert.equal(disabled.json.code, 'customer_credit_disabled');
  const invalidApproval = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, disabledId, 'err-approval-invalid'), credit: { customerId: disabledId, approvalId: 'missing-approval', approvalCode: '000000' } }, auth);
  assert.equal(invalidApproval.status, 409);
  assert.equal(invalidApproval.json.code, 'approval_invalid');
  const heldId = await creditCustomer(port, auth);
  db.prepare("UPDATE customer_credit_policies SET hold_active = 1, hold_reason = 'review dokumen' WHERE customer_id = ?").run(heldId);
  const held = await call(port, 'POST', '/api/sales', exactSale(sessionId, heldId, 'err-policy-blocked'), auth);
  assert.equal(held.status, 409);
  assert.equal(held.json.code, 'policy_blocked');
  const badChannelBody = exactSale(sessionId, customerId, 'err-channel');
  badChannelBody.payments[0].channelCode = 'missing_channel';
  const badChannel = await call(port, 'POST', '/api/sales', badChannelBody, auth);
  assert.equal(badChannel.status, 400);
  assert.equal(badChannel.json.code, 'channel_invalid');
  const noDrawer = await call(port, 'POST', '/api/sales', exactSale(99999, customerId, 'err-drawer'), auth);
  assert.equal(noDrawer.status, 409);
  assert.equal(noDrawer.json.code, 'drawer_missing');
  const first = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'err-idem'), auth);
  assert.equal(first.status, 201);
  const conflict = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'err-idem'), payments: [{ channelCode: 'cash', amountMinor: '600000' }, { channelCode: 'customer_credit', amountMinor: '600000' }] }, auth);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, 'idempotency_conflict');
  for (const response of [missing, inactive, noDrawer, conflict]) {
    assert.doesNotMatch(JSON.stringify(response.json), /sqlite|constraint|stack|secret|verifier/i);
  }
});
