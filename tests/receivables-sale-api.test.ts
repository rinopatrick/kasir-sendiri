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
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { resolveCustomerCreditDueDateForPosting } from '../src/customer-credit/service.ts';
import { canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createPostingRuleSet } from '../src/accounting/coa.ts';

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
    lines: [{ itemId: 1, qtyExact: '1', unitPriceMinor: '1200000' }],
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
  for (const permission of ['sale.create', 'bootstrap.read', ...permissions]) db.prepare('INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES (?, ?, ?)').run(`role_${id}`, permission, 'allow');
}
function approvedCreditApproval(db: DatabaseSync, actor: ActorContext, sessionId: number, customerId: string, key: string, mutateAmount = false) {
  const lines = [{ itemId: 1, qty: '1', unitPriceMinor: '1200000' }];
  const payments = [{ channelCode: 'cash', amountMinor: '700000' }, { channelCode: 'customer_credit', amountMinor: '500000' }];
  const transactionDate = new Date().toISOString().slice(0, 10);
  const dueResolution = resolveCustomerCreditDueDateForPosting(db, customerId, transactionDate);
  const cartHash = canonicalPayloadHash({ locationId: 1, cashSessionId: sessionId, lines, payments });
  const sourceDocumentHash = canonicalPayloadHash({ cartHash, customerId, financedAmountMinor: '500000', locationId: 1, cashSessionId: sessionId });
  const payload = {
    actionType: 'sale.credit_create', version: 'sale-credit-v1', customerId, transactionDate,
    dueDate: dueResolution.dueDate, dueDateSource: dueResolution.dueDateSource,
    saleDueMinor: '1200000', totalTenderedMinor: '700000', financedAmountMinor: mutateAmount ? '499999' : '500000', changeMinor: '0',
    sourceDocumentHash, locationId: 1, deviceId: actor.deviceId, cashierUserId: actor.userId,
  };
  const approval = requestApproval(db, actor, { actionType: 'sale.credit_create', payload, reason: 'approval credit api test' });
  const approver = seedIdentityActor(db, { userId: `approver-${key}`, roleKey: 'owner', locationId: 1 });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'approved for http credit test');
  return { approvalId: approval.id, approvalCode: decision.code! };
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
    lines: [{ itemId: 1, qtyExact: '1', unitPriceMinor: '1200000' }], payments: [{ channelCode: 'cash', amountMinor: '1200000' }], credit: { customerId },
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
  const legacyCredit = await call(port, 'POST', '/api/sales', {
    locationId: 1, cashSessionId: sessionId, idempotencyKey: 'legacy-credit-rejected',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'customer_credit', amount: 12000 }],
    credit: { customerId },
  }, auth);
  assert.equal(legacyCredit.status, 400);
  assert.equal(legacyCredit.json.code, 'validation');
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
  assert.equal(disabled.json.approvalRequired, true);
  assert.equal(disabled.json.approvalRequest.actionType, 'sale.credit_create');
  assert.equal(disabled.json.approvalRequest.payload.customerId, disabledId);
  const invalidApproval = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, disabledId, 'err-approval-invalid'), credit: { customerId: disabledId, approvalId: 'missing-approval', approvalCode: '000000' } }, auth);
  assert.equal(invalidApproval.status, 409);
  assert.equal(invalidApproval.json.code, 'approval_invalid');
  const heldId = await creditCustomer(port, auth);
  db.prepare("UPDATE customer_credit_policies SET credit_enabled = 0, hold_active = 1, hold_reason = 'review dokumen' WHERE customer_id = ?").run(heldId);
  const held = await call(port, 'POST', '/api/sales', exactSale(sessionId, heldId, 'err-policy-blocked'), auth);
  assert.equal(held.status, 409);
  assert.equal(held.json.code, 'policy_blocked');
  assert.equal(held.json.approvalRequired, false);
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
  const replay = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'err-idem'), auth);
  assert.equal(replay.status, 201);
  assert.equal(replay.json.refId, first.json.refId);
  assert.equal(replay.json.receivableDocumentId, first.json.receivableDocumentId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM receivable_documents WHERE sale_ref = ?').get(first.json.refId) as { count: number }).count, 1);
  const conflict = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'err-idem'), payments: [{ channelCode: 'cash', amountMinor: '600000' }, { channelCode: 'customer_credit', amountMinor: '600000' }] }, auth);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, 'idempotency_conflict');
  for (const response of [missing, inactive, noDrawer, conflict]) {
    assert.doesNotMatch(JSON.stringify(response.json), /sqlite|constraint|stack|secret|verifier/i);
  }
});

test('credit approval errors distinguish mismatch and expiry while a valid approval posts exactly once', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth, actor } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  db.prepare('UPDATE customer_credit_policies SET credit_enabled = 0 WHERE customer_id = ?').run(customerId);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-approval');

  const valid = approvedCreditApproval(db, actor, sessionId, customerId, 'valid');
  const approvedSale = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'approval-valid-sale'), credit: { customerId, ...valid } }, auth);
  assert.equal(approvedSale.status, 201, JSON.stringify(approvedSale.json));
  assert.equal(approvedSale.json.totalFinancedMinor, '500000');

  const mismatch = approvedCreditApproval(db, actor, sessionId, customerId, 'mismatch', true);
  const mismatched = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'approval-mismatch-sale'), credit: { customerId, ...mismatch } }, auth);
  assert.equal(mismatched.status, 409);
  assert.equal(mismatched.json.code, 'approval_mismatch');

  const expired = approvedCreditApproval(db, actor, sessionId, customerId, 'expired');
  const past = new Date(Date.now() - 1000).toISOString();
  db.prepare('UPDATE approvals SET expires_at = ?, code_expires_at = ? WHERE id = ?').run(past, past, expired.approvalId);
  const expiredResponse = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'approval-expired-sale'), credit: { customerId, ...expired } }, auth);
  assert.equal(expiredResponse.status, 409);
  assert.equal(expiredResponse.json.code, 'approval_expired');
});

test('credit due date override posts with permission and invalid dates map distinctly', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-due');
  insertUser(db, 'cashier_credit_due_full', ['sale.credit_create', 'sale.credit_due_date.override']);
  const dueUser = await loginUser(port, auth.cookie, 'cashier_credit_due_full');

  const missingReason = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'due-missing-reason'), credit: { customerId, dueDate: '2099-01-01' } }, dueUser);
  assert.equal(missingReason.status, 400);
  assert.equal(missingReason.json.code, 'validation');

  const overridden = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, 'due-override-success'), credit: { customerId, dueDate: '2099-01-01', dueDateOverrideReason: 'termin khusus disetujui owner' } }, dueUser);
  assert.equal(overridden.status, 201, JSON.stringify(overridden.json));
  const invoice = db.prepare('SELECT due_date, due_date_source FROM receivable_documents WHERE id = ?').get(overridden.json.receivableDocumentId) as Record<string, string>;
  assert.equal(invoice.due_date, '2099-01-01');
  assert.equal(invoice.due_date_source, 'transaction_override');

  for (const [key, dueDate] of [['due-invalid-shape', 'not-a-date'], ['due-invalid-past', '2000-01-01'], ['due-invalid-calendar', '2026-02-30']] as const) {
    const invalid = await call(port, 'POST', '/api/sales', { ...exactSale(sessionId, customerId, key), credit: { customerId, dueDate, dueDateOverrideReason: 'uji validasi tanggal' } }, auth);
    assert.equal(invalid.status, 400, `${key}: ${JSON.stringify(invalid.json)}`);
    assert.equal(invalid.json.code, 'due_date_invalid');
  }
});

test('credit policy warning is explicit in response and overridable limit block carries exact approval context', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-policy');
  db.prepare("UPDATE customer_credit_policies SET max_outstanding_amount_mode = 'value', max_outstanding_amount_minor = '400000', max_outstanding_action = 'warn' WHERE customer_id = ?").run(customerId);

  const warned = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'policy-warn-sale'), auth);
  assert.equal(warned.status, 201, JSON.stringify(warned.json));
  assert.equal(warned.json.policyDecision, 'warned');
  assert.match(warned.json.policySnapshotHash, /^[0-9a-f]{64}$/);

  db.prepare("UPDATE customer_credit_policies SET max_outstanding_action = 'block' WHERE customer_id = ?").run(customerId);
  const blocked = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'policy-block-sale'), auth);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.code, 'policy_blocked');
  assert.equal(blocked.json.approvalRequired, true);
  assert.equal(blocked.json.approvalRequest.actionType, 'sale.credit_create');
  assert.equal(blocked.json.approvalRequest.payload.customerId, customerId);
  assert.equal(blocked.json.approvalRequest.payload.financedAmountMinor, '500000');
  assert.match(blocked.json.approvalRequest.payload.sourceDocumentHash, /^[0-9a-f]{64}$/);
});

test('credit financing validates customer consistency settlement evidence and supports split or full financing', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const otherCustomerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-financing');

  const split = await call(port, 'POST', '/api/sales', {
    ...exactSale(sessionId, customerId, 'split-financing-sale'),
    payments: [
      { channelCode: 'cash', amountMinor: '700000' },
      { channelCode: 'customer_credit', amountMinor: '250000', customerId },
      { channelCode: 'customer_credit', amountMinor: '250000', customerId },
    ],
  }, auth);
  assert.equal(split.status, 201, JSON.stringify(split.json));
  assert.equal(split.json.totalFinancedMinor, '500000');
  const invoiceCount = db.prepare('SELECT COUNT(*) AS count FROM receivable_documents WHERE sale_ref = ?').get(split.json.refId) as { count: number };
  assert.equal(invoiceCount.count, 1);

  const multiCustomer = await call(port, 'POST', '/api/sales', {
    ...exactSale(sessionId, customerId, 'multi-customer-financing'),
    payments: [
      { channelCode: 'cash', amountMinor: '600000' },
      { channelCode: 'customer_credit', amountMinor: '300000', customerId },
      { channelCode: 'customer_credit', amountMinor: '300000', customerId: otherCustomerId },
    ],
  }, auth);
  assert.equal(multiCustomer.status, 400);
  assert.equal(multiCustomer.json.code, 'validation');
  assert.match(multiCustomer.json.error, /cross-customer financing/);

  const malformedPaymentCustomer = await call(port, 'POST', '/api/sales', {
    ...exactSale(sessionId, customerId, 'malformed-payment-customer'),
    payments: [
      { channelCode: 'cash', amountMinor: '700000' },
      { channelCode: 'customer_credit', amountMinor: '500000', customerId: 42 },
    ],
  }, auth);
  assert.equal(malformedPaymentCustomer.status, 400);
  assert.equal(malformedPaymentCustomer.json.code, 'validation');

  const missingSettlement = await call(port, 'POST', '/api/sales', {
    ...exactSale(sessionId, customerId, 'missing-settlement-sale'),
    payments: [{ channelCode: 'qris', amountMinor: '700000' }, { channelCode: 'customer_credit', amountMinor: '500000' }],
  }, auth);
  assert.equal(missingSettlement.status, 400);
  assert.equal(missingSettlement.json.code, 'settlement_missing');

  const fullCredit = await call(port, 'POST', '/api/sales', {
    ...exactSale(sessionId, customerId, 'full-credit-sale'),
    payments: [{ channelCode: 'customer_credit', amountMinor: '1200000' }],
  }, auth);
  assert.equal(fullCredit.status, 201, JSON.stringify(fullCredit.json));
  assert.equal(fullCredit.json.totalTenderedMinor, '0');
  assert.equal(fullCredit.json.totalFinancedMinor, '1200000');
  assert.equal(fullCredit.json.changeMinor, '0');
});

test('missing receivable accounting mapping maps distinctly and rolls back all sale facts', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth, actor } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-unmapped');
  createPostingRuleSet(db, actor, {
    sourceType: 'sale',
    reason: 'fixture mapping piutang sengaja hilang',
    lines: [
      { slot: 'sale.asset.cash', accountCode: '1000', requiredDimensions: ['locationId', 'cashSessionId'] },
      { slot: 'sale.asset.bank', accountCode: '1010', requiredDimensions: ['locationId', 'bankId'] },
      { slot: 'sale.asset.clearing', accountCode: '1020', requiredDimensions: ['locationId', 'paymentChannelCode'] },
      { slot: 'sale.discount', accountCode: '4100', requiredDimensions: ['locationId'] },
      { slot: 'sale.revenue', accountCode: '4000', requiredDimensions: ['locationId'] },
      { slot: 'sale.tax', accountCode: '2100', requiredDimensions: ['locationId', 'taxRule'] },
      { slot: 'sale.cogs', accountCode: '5000', requiredDimensions: ['itemId', 'locationId', 'sourceLineId'] },
      { slot: 'inventory.asset', accountCode: '1200', requiredDimensions: ['itemId', 'locationId', 'sourceLineId'] },
    ],
  });

  const unmapped = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'unmapped-ar-sale'), auth);
  assert.equal(unmapped.status, 409);
  assert.equal(unmapped.json.code, 'accounting_mapping_missing');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM sale_documents WHERE idempotency_key = ?').get('unmapped-ar-sale') as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM receivable_documents WHERE idempotency_key = ?').get('unmapped-ar-sale:receivable') as { count: number }).count, 0);
});

test('credit due date lineage falls back from customer to tier to global at the HTTP boundary', async (t) => {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); db.close(); });
  const { auth } = await ownerAuth(port, db);
  const customerId = await creditCustomer(port, auth);
  const sessionId = await openDrawer(port, auth, 'credit-api-open-lineage');
  const customer = db.prepare('SELECT customer_tier_id AS tierId FROM customers WHERE id = ?').get(customerId) as { tierId: string };
  db.prepare('UPDATE customer_credit_policies SET default_due_days = NULL WHERE customer_id = ?').run(customerId);
  db.prepare('UPDATE customer_credit_tier_policies SET default_due_days = 30 WHERE tier_id = ?').run(customer.tierId);

  const tierSale = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'lineage-tier-sale'), auth);
  assert.equal(tierSale.status, 201, JSON.stringify(tierSale.json));
  assert.equal((db.prepare('SELECT due_date_source FROM receivable_documents WHERE id = ?').get(tierSale.json.receivableDocumentId) as { due_date_source: string }).due_date_source, 'tier');

  db.prepare('UPDATE customer_credit_tier_policies SET default_due_days = NULL WHERE tier_id = ?').run(customer.tierId);
  const globalSale = await call(port, 'POST', '/api/sales', exactSale(sessionId, customerId, 'lineage-global-sale'), auth);
  assert.equal(globalSale.status, 201, JSON.stringify(globalSale.json));
  assert.equal((db.prepare('SELECT due_date_source FROM receivable_documents WHERE id = ?').get(globalSale.json.receivableDocumentId) as { due_date_source: string }).due_date_source, 'global');
});
