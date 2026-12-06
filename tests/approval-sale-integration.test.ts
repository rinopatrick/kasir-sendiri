import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createDeviceEnrollment } from '../src/identity/device-service.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { postAdjust, postPurchase, type Actor } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const purchaser: Actor = testActor(['inventory.purchase.create'], { id: 'owner' });
const OWNER_PASSWORD = 'owner test password';
const TEST_USER_PASSWORD = 'operational test password';
const OVERRIDE_REASON = 'harga khusus pelanggan lama';

async function fixture() {
  const db = new DatabaseSync(':memory:'); applyMigrations(db); ensureDevSeed(db);
  const server = createServer(db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { db, server, port };
}

function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: any; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...extraHeaders },
    }, (res) => {
      let text = ''; res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : null, headers: res.headers }));
    });
    req.on('error', reject); req.end(payload);
  });
}

async function close(server: import('node:http').Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function authenticate(port: number, db: DatabaseSync): Promise<Record<string, string>> {
  const bootstrap = await call(port, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner',
    displayName: 'Owner',
    password: OWNER_PASSWORD,
    deviceName: 'API test device',
    locationId: 1,
  });
  assert.equal(bootstrap.status, 201);

  const bootstrapActor: ActorContext = {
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
  const enrollment = createDeviceEnrollment(db, bootstrapActor, {
    deviceName: 'API cross-location backoffice',
    deviceType: 'backoffice',
    locationId: null,
  });
  const enrolled = await call(port, 'POST', '/api/auth/enroll-device', { code: enrollment.code });
  assert.equal(enrolled.status, 201);
  const enrolledCookie = enrolled.headers['set-cookie'];
  assert.ok(Array.isArray(enrolledCookie));
  const login = await call(port, 'POST', '/api/auth/login', {
    username: 'owner',
    password: OWNER_PASSWORD,
  }, { cookie: enrolledCookie.map((cookie) => cookie.split(';')[0]).join('; ') });
  assert.equal(login.status, 200);
  const loginCookies = login.headers['set-cookie'];
  assert.ok(Array.isArray(loginCookies));
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 20, unitCost: 8000,
    actor: { id: bootstrapActor.userId, permissions: ['inventory.purchase.create'] },
    actorContext: bootstrapActor,
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const },
    deviceId: bootstrapActor.deviceId, idempotencyKey: 'buy',
  });
  return {
    cookie: loginCookies.map((cookie) => cookie.split(';')[0]).join('; '),
    'x-csrf-token': login.json.csrfToken,
  };
}

const passwordVerifiers = new Map<string, string>();
function cachedPasswordVerifier(password: string): string {
  const cached = passwordVerifiers.get(password);
  if (cached !== undefined) return cached;
  const verifier = hashPassword(password);
  passwordVerifiers.set(password, verifier);
  return verifier;
}

function roleId(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT id FROM auth_roles WHERE key = ?').get(key) as { id: string } | undefined;
  assert.ok(row, `missing role ${key}`);
  return row.id;
}

function insertTestUser(
  db: DatabaseSync,
  input: { id: string; username: string; roleKey?: string; permissions?: string[] },
): void {
  const id = input.id;
  db.prepare(`
    INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_enabled, must_change_password, location_scope_mode, auth_version)
    VALUES (?, ?, ?, 'active', ?, 0, 0, 'all', 1)
  `).run(id, input.username, input.username, cachedPasswordVerifier(TEST_USER_PASSWORD));
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
    .run(id, roleId(db, input.roleKey ?? 'cashier'), id);
  for (const permission of input.permissions ?? []) {
    db.prepare(`
      INSERT INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by)
      VALUES (?, ?, 'allow', 'test fixture explicit capability', ?)
    `).run(id, permission, id);
  }
}

async function loginTestUser(port: number, ownerAuth: Record<string, string>, username: string): Promise<Record<string, string>> {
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

function countSaleDocuments(db: DatabaseSync): number {
  return (db.prepare('SELECT COUNT(*) AS count FROM sale_documents').get() as { count: number }).count;
}

function approvalStatus(db: DatabaseSync, approvalId: string): string {
  const row = db.prepare('SELECT status FROM approvals WHERE id = ?').get(approvalId) as { status: string } | undefined;
  assert.ok(row, `approval ${approvalId} missing`);
  return row.status;
}

function approvalRow(db: DatabaseSync, approvalId: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as Record<string, unknown> | undefined;
  assert.ok(row, `approval ${approvalId} missing`);
  return row;
}

interface FixtureContext {
  db: DatabaseSync;
  port: number;
  ownerAuth: Record<string, string>;
  cashierAuth: Record<string, string>;
  cashSessionId: number;
}

async function approvalFixture(t: test.TestContext): Promise<FixtureContext & { server: import('node:http').Server }> {
  const { db, server, port } = await fixture();
  t.after(async () => { await close(server); });
  const ownerAuth = await authenticate(port, db);
  insertTestUser(db, { id: 'usr_approval_cashier', username: 'approval-cashier' });
  const cashierAuth = await loginTestUser(port, ownerAuth, 'approval-cashier');
  const opened = await call(port, 'POST', '/api/drawer/open', { locationId: 1, openingFloat: 100000, idempotencyKey: `open-${crypto.randomUUID()}` }, cashierAuth);
  assert.equal(opened.status, 201);
  return { db, server, port, ownerAuth, cashierAuth, cashSessionId: opened.json.sessionId };
}

function priceOverrideSale(context: FixtureContext, idempotencyKey: string): Record<string, unknown> {
  return {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey,
    lines: [{ itemId: 1, qty: 2, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 22000 }],
    overrideReason: OVERRIDE_REASON,
  };
}

function approvalRequestForSale(sale: Record<string, unknown>): Record<string, unknown> {
  return {
    actionType: 'sale.price_override',
    reason: sale.overrideReason,
    payload: {
      locationId: sale.locationId,
      cashSessionId: sale.cashSessionId,
      lines: sale.lines,
      payments: sale.payments,
    },
  };
}

async function createAndApproveSaleOverride(
  port: number,
  context: FixtureContext,
  sale: Record<string, unknown>,
): Promise<{ id: string; code: string }> {
  const requested = await call(port, 'POST', '/api/approvals', approvalRequestForSale(sale), context.cashierAuth);
  assert.equal(requested.status, 201, `approval request failed: ${JSON.stringify(requested.json)}`);
  const approvalId = requested.json.approval.id;
  const decided = await call(port, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve',
    reason: 'pelanggan langganan',
    password: OWNER_PASSWORD,
  }, context.ownerAuth);
  assert.equal(decided.status, 200, `approval decision failed: ${JSON.stringify(decided.json)}`);
  assert.match(decided.json.code, /^\d{6}$/);
  return { id: approvalId, code: decided.json.code };
}

// ---------------------------------------------------------------------------
// Plan Step 1 contract tests
// ---------------------------------------------------------------------------

test('price override without capability creates no sale and can become approval request', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-no-capability');
  const denied = await call(context.port, 'POST', '/api/sales', sale, context.cashierAuth);
  assert.equal(denied.status, 403);
  assert.equal(countSaleDocuments(context.db), 0);

  // The structured error carries the approval request draft the cashier can submit.
  assert.equal(denied.json.code, 'APPROVAL_REQUIRED');
  assert.equal(typeof denied.json.error, 'string');
  assert.equal(denied.json.approvalRequest.actionType, 'sale.price_override');
  assert.equal(denied.json.approvalRequest.reason, OVERRIDE_REASON);
  assert.deepEqual(denied.json.approvalRequest.payload.locationId, 1);
  assert.deepEqual(denied.json.approvalRequest.payload.cashSessionId, context.cashSessionId);
  assert.deepEqual(denied.json.approvalRequest.payload.lines, sale.lines);
  assert.deepEqual(denied.json.approvalRequest.payload.payments, sale.payments);

  // The initial denial fact is preserved in audit even though an approval may follow.
  const denials = context.db.prepare(`
    SELECT * FROM audit_events WHERE action = 'authorization.denied' AND object_id = '/api/sales'
  `).all() as Array<Record<string, unknown>>;
  assert.equal(denials.length, 1);
  assert.equal(JSON.parse(String(denials[0].after_json)).permission, 'sale.price_override');

  const approval = await call(context.port, 'POST', '/api/approvals', approvalRequestForSale(sale), context.cashierAuth);
  assert.equal(approval.status, 201);
  assert.equal(approval.json.approval.status, 'pending');
  assert.equal(approval.json.approval.actionType, 'sale.price_override');
  assert.equal('code' in approval.json.approval, false);
  // The request must not have mutated any business document.
  assert.equal(countSaleDocuments(context.db), 0);
});

test('approved one-time code allows exact sale once and does not change cashier permission', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-approved-once');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);

  const first = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(first.status, 201, `approved sale failed: ${JSON.stringify(first.json)}`);
  assert.equal(countSaleDocuments(context.db), 1);
  assert.equal(approvalStatus(context.db, approval.id), 'consumed');

  const second = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    idempotencyKey: 'different-sale',
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(second.status, 409);
  assert.equal(countSaleDocuments(context.db), 1);

  // The approval exception is transaction-bound: the cashier still cannot override directly.
  const directOverride = await call(context.port, 'POST', '/api/sales', priceOverrideSale(context, 'override-after-approval'), context.cashierAuth);
  assert.equal(directOverride.status, 403);
  assert.equal(countSaleDocuments(context.db), 1);
});

test('changed cart invalidates approval and failed sale leaves approval unconsumed', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-changed-cart');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);

  const changedSale = {
    ...sale,
    lines: [{ itemId: 1, qty: 3, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 33000 }],
    approval: { approvalId: approval.id, code: approval.code },
  };
  const changed = await call(context.port, 'POST', '/api/sales', changedSale, context.cashierAuth);
  assert.equal(changed.status, 409);
  assert.equal(changed.json.error, 'approval payload mismatch');
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved');
});

// ---------------------------------------------------------------------------
// Extended contract tests
// ---------------------------------------------------------------------------

test('wrong approval code rejects without sale creation and counts a wrong attempt without consuming', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-wrong-code');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  const wrongCode = approval.code === '000000' ? '000001' : '000000';

  const attempt = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: wrongCode },
  }, context.cashierAuth);
  assert.equal(attempt.status, 409);
  assert.equal(attempt.json.error, 'invalid approval code');
  assert.equal(countSaleDocuments(context.db), 0);

  const row = approvalRow(context.db, approval.id);
  assert.equal(row.status, 'approved');
  assert.equal(Number(row.wrong_attempts), 1);
  assert.equal(row.consumed_at, null);

  // The correct code still works afterwards within the attempt budget.
  const retry = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(retry.status, 201);
  assert.equal(countSaleDocuments(context.db), 1);
  assert.equal(approvalStatus(context.db, approval.id), 'consumed');
});

test('list price change after approval invalidates consume and leaves approval approved', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-price-drift');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);

  context.db.prepare('UPDATE items SET price = 12500 WHERE id = 1').run();
  const attempt = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(attempt.status, 409);
  assert.equal(attempt.json.error, 'approval payload mismatch');
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved');
});

test('business failure after valid preflight leaves approval approved and exact retry succeeds', async (t) => {
  const context = await approvalFixture(t);
  // Drain stock below the sale quantity after approval: the exact retry becomes
  // possible only after restocking, and the approval must survive the failure.
  const sale = priceOverrideSale(context, 'override-retry-exact');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  // Drain stock below the sale quantity through a real adjustment movement:
  // movement_stock is a view, so only a posted movement can reduce it.
  const drainActor = testActor(['inventory.adjust.create'], { id: 'owner' });
  postAdjust(context.db, {
    itemId: 1, locationId: 1, qty: -19, actor: drainActor,
    actorContext: postingActorContext(context.db, drainActor),
    deviceId: 'test', idempotencyKey: 'drain-for-retry-test', note: 'test stock drain',
  }, { allowNegativeStock: false });

  sale.idempotencyKey = `sale-${approval.code}-rolled-back-business-key`;
  const failed = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(failed.status, 400);
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved');
  const approvalFlowAuditWhileActive = JSON.stringify(context.db.prepare(`
    SELECT * FROM audit_events
    WHERE action IN ('approval.consume_validated', 'approval.consumed', 'approval.consume_denied', 'sale.price_override.approval_used')
  `).all());
  assert.equal(approvalFlowAuditWhileActive.includes(approval.code), false, 'a still-active approval code must never persist in approval-flow audit through consume or posting correlations');

  postPurchase(context.db, { itemId: 1, locationId: 1, qty: 5, unitCost: 8000, actor: purchaser,
    actorContext: postingActorContext(context.db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'test', idempotencyKey: 'restock' });
  const retry = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(retry.status, 201, `exact retry failed: ${JSON.stringify(retry.json)}`);
  assert.equal(countSaleDocuments(context.db), 1);
  assert.equal(approvalStatus(context.db, approval.id), 'consumed');
});

test('exact replay of a committed approved sale returns the cached result without re-consuming', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-exact-replay');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  const body = { ...sale, approval: { approvalId: approval.id, code: approval.code } };

  const first = await call(context.port, 'POST', '/api/sales', body, context.cashierAuth);
  assert.equal(first.status, 201);
  const replay = await call(context.port, 'POST', '/api/sales', body, context.cashierAuth);
  assert.equal(replay.status, 201);
  assert.equal(replay.json.refId, first.json.refId);
  assert.equal(countSaleDocuments(context.db), 1);
  assert.equal(approvalStatus(context.db, approval.id), 'consumed');
});

test('approved sale writes atomic consume and approval-use audit rows linked to the sale', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-audit-linkage');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  const posted = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(posted.status, 201);

  const consumeRows = context.db.prepare(`
    SELECT * FROM audit_events WHERE action = 'approval.consumed' AND approval_id = ?
  `).all(approval.id) as Array<Record<string, unknown>>;
  assert.equal(consumeRows.length, 1);

  const useRows = context.db.prepare(`
    SELECT * FROM audit_events WHERE action = 'sale.price_override.approval_used' AND approval_id = ?
  `).all(approval.id) as Array<Record<string, unknown>>;
  assert.equal(useRows.length, 1);
  assert.equal(useRows[0].object_type, 'sale_document');
  assert.equal(useRows[0].object_id, posted.json.refId);
  assert.equal(useRows[0].outcome, 'success');

  const journal = context.db.prepare(`
    SELECT approval_id AS approvalId FROM accounting_journal_entries
    WHERE source_type = 'sale' AND source_id = ?
  `).get(`sale:${posted.json.refId}`) as { approvalId: string | null } | undefined;
  assert.equal(journal?.approvalId, approval.id);
});

test('approval-flow audit rows persist no caller-key correlation material even when keys embed the code', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-correlation-absence-seed');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  // Embed the correct approval code in the operational sale key: the exact
  // caller behavior that turned fingerprinted audit correlations into 1e6
  // brute-force oracles. Posting audits join through the sale ref and approval
  // id already, so no key-derived correlation may persist in any write path.
  sale.idempotencyKey = `sale-${approval.code}-embedded-key`;
  const posted = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(posted.status, 201, `embedded-key sale failed: ${JSON.stringify(posted.json)}`);
  assert.equal(approvalStatus(context.db, approval.id), 'consumed');

  const flowRows = context.db.prepare(`
    SELECT * FROM audit_events
    WHERE action IN ('approval.consume_validated', 'approval.consumed', 'approval.consume_denied', 'sale.price_override.approval_used', 'inventory.negative_stock.override')
  `).all() as Array<Record<string, unknown>>;
  assert.ok(flowRows.some((row) => row.action === 'approval.consumed'), 'consume audit row must exist');
  assert.ok(flowRows.some((row) => row.action === 'sale.price_override.approval_used'), 'approval-used audit row must exist');
  for (const row of flowRows) {
    assert.equal(row.correlation_id, null, `${row.action} must not persist correlation material derived from caller-controlled keys`);
  }
  const serializedFlow = JSON.stringify(flowRows);
  assert.equal(serializedFlow.includes(approval.code), false, 'no approval-flow audit row may contain the code, active or consumed');
  assert.equal(serializedFlow.includes('dempotencyKey'), false, 'no approval-flow audit payload may carry key-derived facts');
});

test('approved below-cost attempts consume floor probe budget per rolled-back attempt', async (t) => {
  const context = await approvalFixture(t);
  // Item cost is 8000: a 7000 override is below the moving-average floor. Even
  // owner-approved, the floor binds everyone, so every attempt fails business
  // validation and rolls back. The rollback still discloses the accept/reject
  // floor bit through the distinguishable error pair, and approval backing is
  // not a payment for the bit: a colluding approver could mint approvals
  // forever. Only a COMMITTED sale pays for floor bits, so every rolled-back
  // attempt consumes one probe-budget unit — after four, the cashier is
  // uniformly blocked pre-floor even with a valid approval.
  const belowCostSale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'override-below-cost',
    lines: [{ itemId: 1, qty: 1, unitPrice: 7000 }],
    payments: [{ channelCode: 'cash', amount: 7000 }],
    overrideReason: OVERRIDE_REASON,
  };
  const approval = await createAndApproveSaleOverride(context.port, context, belowCostSale);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await call(context.port, 'POST', '/api/sales', {
      ...belowCostSale,
      idempotencyKey: `override-below-cost-${attempt}`,
      approval: { approvalId: approval.id, code: approval.code },
    }, context.cashierAuth);
    assert.equal(result.status, 400, `attempt ${attempt} must fail floor validation, not probe blocking: ${JSON.stringify(result.json)}`);
    assert.notEqual(result.json.error, 'price override validation limited for this item');
  }
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved', 'rolled-back attempts must never consume the approval');

  // Four charged probes exhaust the actor+item budget: the fifth attempt of
  // the exact same approved cart is blocked before the floor is evaluated.
  const blocked = await call(context.port, 'POST', '/api/sales', {
    ...belowCostSale,
    idempotencyKey: 'override-below-cost-blocked',
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(blocked.status, 400);
  assert.equal(blocked.json.error, 'price override validation limited for this item', 'exhausted budget must block approval-backed overrides pre-floor');
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved');
});

test('rollback-poisoned approval-backed sales consume probe budget for floor-passing lines', async (t) => {
  const context = await approvalFixture(t);
  // The collusion vector from the review: the probe line passes the floor at
  // 11000 (cost 8000), then a poisoned trailing line rolls the document back
  // on insufficient stock. The cashier observes the accept bit through the
  // distinguishable failure while no sale ever commits, and a colluding
  // approver can mint approvals indefinitely — so approval backing must not
  // exempt the probe from budget. Four poisoned attempts exhaust the budget;
  // the fifth is blocked before the floor is even evaluated.
  const poisonedSale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    lines: [
      { itemId: 1, qty: 1, unitPrice: 11000 },
      { itemId: 1, qty: 100, unitPrice: 12000 },
    ],
    payments: [{ channelCode: 'cash', amount: 2000000 }],
    overrideReason: OVERRIDE_REASON,
  };
  const approval = await createAndApproveSaleOverride(context.port, context, {
    ...poisonedSale,
    idempotencyKey: 'poisoned-approval-seed',
  });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await call(context.port, 'POST', '/api/sales', {
      ...poisonedSale,
      idempotencyKey: `poisoned-approval-probe-${attempt}`,
      approval: { approvalId: approval.id, code: approval.code },
    }, context.cashierAuth);
    assert.equal(result.status, 400, `poisoned attempt ${attempt} must fail on the poisoned line: ${JSON.stringify(result.json)}`);
    assert.equal(result.json.error, 'insufficient stock', 'the probe line passes the floor, so the poisoned-line failure is what surfaces');
  }
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved', 'rolled-back attempts must never consume the approval');

  const blocked = await call(context.port, 'POST', '/api/sales', {
    ...poisonedSale,
    idempotencyKey: 'poisoned-approval-probe-blocked',
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(blocked.status, 400);
  assert.equal(blocked.json.error, 'price override validation limited for this item', 'four rolled-back approval-backed probes must exhaust the shared budget');
  assert.equal(countSaleDocuments(context.db), 0);
});

test('committed approval-backed sales never consume floor probe budget', async (t) => {
  const context = await approvalFixture(t);
  // The exemption is exactly commit-shaped: a committed approved sale is a
  // real audited stock-moving document and pays for every floor bit in it.
  // Five committed override sales far exceed the four-probe budget, so had any
  // of them been charged the fifth could never post — the probe block engages
  // pre-floor even for approval-backed exact sales.
  for (let round = 0; round < 4; round += 1) {
    const sale = {
      locationId: 1,
      cashSessionId: context.cashSessionId,
      idempotencyKey: `committed-approved-${round}`,
      lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
      payments: [{ channelCode: 'cash', amount: 11000 }],
      overrideReason: OVERRIDE_REASON,
    };
    const approval = await createAndApproveSaleOverride(context.port, context, sale);
    const result = await call(context.port, 'POST', '/api/sales', {
      ...sale,
      approval: { approvalId: approval.id, code: approval.code },
    }, context.cashierAuth);
    assert.equal(result.status, 201, `committed approved sale ${round} must post: ${JSON.stringify(result.json)}`);
  }
  assert.equal(countSaleDocuments(context.db), 4);

  const fifthSale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'committed-approved-final',
    lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 11000 }],
    overrideReason: OVERRIDE_REASON,
  };
  const fifthApproval = await createAndApproveSaleOverride(context.port, context, fifthSale);
  const fifth = await call(context.port, 'POST', '/api/sales', {
    ...fifthSale,
    approval: { approvalId: fifthApproval.id, code: fifthApproval.code },
  }, context.cashierAuth);
  assert.equal(fifth.status, 201, `committed sales must never consume probe budget: ${JSON.stringify(fifth.json)}`);
  assert.notEqual(fifth.json.error, 'price override validation limited for this item');
  assert.equal(countSaleDocuments(context.db), 5);
});

test('approval decision requires password reauthentication and issues the code exactly once', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-decision-reauth');
  const requested = await call(context.port, 'POST', '/api/approvals', approvalRequestForSale(sale), context.cashierAuth);
  assert.equal(requested.status, 201);
  const approvalId = requested.json.approval.id;

  const noReauth = await call(context.port, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve',
    reason: 'ok',
  }, context.ownerAuth);
  assert.equal(noReauth.status, 400, 'missing password is input-shape invalid before reauthentication semantics');

  const wrongPassword = await call(context.port, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve',
    reason: 'ok',
    password: 'definitely wrong password',
  }, context.ownerAuth);
  assert.equal(wrongPassword.status, 403);
  assert.equal(approvalStatus(context.db, approvalId), 'pending');

  const decided = await call(context.port, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve',
    reason: 'ok',
    password: OWNER_PASSWORD,
  }, context.ownerAuth);
  assert.equal(decided.status, 200);
  assert.match(decided.json.code, /^\d{6}$/);
  assert.equal(decided.json.approval.status, 'approved');
  assert.equal(approvalStatus(context.db, approvalId), 'approved');
});

test('approval decision is denied for users without the granular decide permission', async (t) => {
  const context = await approvalFixture(t);
  insertTestUser(context.db, { id: 'usr_admin_no_decide', username: 'admin-no-decide', roleKey: 'admin' });
  const adminAuth = await loginTestUser(context.port, context.ownerAuth, 'admin-no-decide');

  const sale = priceOverrideSale(context, 'override-decide-denied');
  const requested = await call(context.port, 'POST', '/api/approvals', approvalRequestForSale(sale), context.cashierAuth);
  assert.equal(requested.status, 201);
  const approvalId = requested.json.approval.id;

  const denied = await call(context.port, 'POST', `/api/approvals/${approvalId}/decision`, {
    decision: 'approve',
    reason: 'ok',
    password: TEST_USER_PASSWORD,
  }, adminAuth);
  assert.equal(denied.status, 403);
  assert.equal(approvalStatus(context.db, approvalId), 'pending');
});

test('approval request validation rejects non-override carts and malformed payloads', async (t) => {
  const context = await approvalFixture(t);
  const listPriceRequest = {
    actionType: 'sale.price_override',
    reason: OVERRIDE_REASON,
    payload: {
      locationId: 1,
      cashSessionId: context.cashSessionId,
      lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
      payments: [{ channelCode: 'cash', amount: 12000 }],
    },
  };
  const noOverride = await call(context.port, 'POST', '/api/approvals', listPriceRequest, context.cashierAuth);
  assert.equal(noOverride.status, 400);

  const malformed = await call(context.port, 'POST', '/api/approvals', {
    actionType: 'sale.price_override',
    reason: OVERRIDE_REASON,
    payload: { locationId: 1 },
  }, context.cashierAuth);
  assert.equal(malformed.status, 400);

  const unsupportedAction = await call(context.port, 'POST', '/api/approvals', {
    actionType: 'inventory.adjust',
    reason: OVERRIDE_REASON,
    payload: {},
  }, context.cashierAuth);
  assert.equal(unsupportedAction.status, 400);
});

test('approval request response carries server-computed decision context with list price delta', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-request-context');
  const requested = await call(context.port, 'POST', '/api/approvals', approvalRequestForSale(sale), context.cashierAuth);
  assert.equal(requested.status, 201);
  const approval = requested.json.approval;
  assert.equal(approval.payloadSnapshot.actionType, 'sale.price_override');
  assert.deepEqual(approval.payloadSnapshot.listPrices, [{ itemId: 1, unitPrice: '12000' }]);
  assert.deepEqual(approval.payloadSnapshot.lines, [{ itemId: 1, qty: '2', unitPrice: '11000', discountPercent: '0' }]);
  assert.equal(approval.payloadSnapshot.reason, OVERRIDE_REASON);
  // Server-derived summary exposes the delta for the approver without trusting client computation.
  const summaryLines = approval.payloadSummary.lines as Array<Record<string, unknown>>;
  assert.ok(Array.isArray(summaryLines));
  assert.equal(summaryLines[0].listUnitPrice, 12000);
  assert.equal(summaryLines[0].requestedUnitPrice, 11000);
});

// ---------------------------------------------------------------------------
// Approval policy overlay tests
// ---------------------------------------------------------------------------

function insertGlobalPriceOverridePolicy(
  db: DatabaseSync,
  input: { id: string; limitValue: string; requiresApproval: boolean; deny: boolean },
): void {
  db.prepare(`
    INSERT INTO auth_policy_rules(
      id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value,
      requires_approval, deny, priority, active, created_by
    ) VALUES (?, 'sale.price_override', 'global', NULL, NULL, 'amount_minor', 'gt', ?, ?, ?, 0, 1, 'test fixture')
  `).run(input.id, input.limitValue, input.requiresApproval ? 1 : 0, input.deny ? 1 : 0);
}

async function capableOverrideAuth(
  port: number,
  context: FixtureContext & { ownerAuth: Record<string, string> },
  db: DatabaseSync,
  id: string,
): Promise<Record<string, string>> {
  insertTestUser(db, { id, username: id, permissions: ['sale.price_override'] });
  return loginTestUser(port, context.ownerAuth, id);
}

test('require-approval policy gates even capable override users and an approval satisfies it', async (t) => {
  const context = await approvalFixture(t);
  const capableAuth = await capableOverrideAuth(context.port, context, context.db, 'usr_capable_overrider');
  // Threshold 500 minor units: the fixture sale concedes 2 x (12000 - 11000) = 2000.
  insertGlobalPriceOverridePolicy(context.db, { id: 'pol_test_require', limitValue: '500', requiresApproval: true, deny: false });

  const sale = priceOverrideSale(context, 'override-policy-gated');
  const withoutApproval = await call(context.port, 'POST', '/api/sales', sale, capableAuth);
  assert.equal(withoutApproval.status, 403);
  assert.equal(withoutApproval.json.code, 'APPROVAL_REQUIRED', 'capable user under require-approval policy must still need the approval object');
  assert.equal(withoutApproval.json.approvalRequest.actionType, 'sale.price_override');
  assert.equal(countSaleDocuments(context.db), 0);

  // The denial fact is preserved even though the user holds the boolean capability.
  const denials = context.db.prepare(`
    SELECT * FROM audit_events WHERE action = 'authorization.denied' AND object_id = '/api/sales'
  `).all() as Array<Record<string, unknown>>;
  assert.equal(denials.length, 1);

  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  const withApproval = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, capableAuth);
  assert.equal(withApproval.status, 201, `approved sale must satisfy the require-approval policy: ${JSON.stringify(withApproval.json)}`);
  assert.equal(countSaleDocuments(context.db), 1);
});

test('small discount within policy threshold posts without approval for capable users', async (t) => {
  const context = await approvalFixture(t);
  const capableAuth = await capableOverrideAuth(context.port, context, context.db, 'usr_threshold_overrider');
  insertGlobalPriceOverridePolicy(context.db, { id: 'pol_test_threshold', limitValue: '500', requiresApproval: true, deny: false });

  // qty 1 x (12000 - 11900) = 100 minor units conceded, below the 500 threshold.
  const sale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'override-within-threshold',
    lines: [{ itemId: 1, qty: 1, unitPrice: 11900 }],
    payments: [{ channelCode: 'cash', amount: 11900 }],
  };
  const result = await call(context.port, 'POST', '/api/sales', sale, capableAuth);
  assert.equal(result.status, 201, `within-threshold override must post without approval: ${JSON.stringify(result.json)}`);
  assert.equal(countSaleDocuments(context.db), 1);
});

test('deny policy rejects the override even with a valid approval and never consumes it', async (t) => {
  const context = await approvalFixture(t);
  const capableAuth = await capableOverrideAuth(context.port, context, context.db, 'usr_denied_overrider');
  insertGlobalPriceOverridePolicy(context.db, { id: 'pol_test_deny', limitValue: '500', requiresApproval: false, deny: true });

  const sale = priceOverrideSale(context, 'override-policy-denied');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  const attempt = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, capableAuth);
  // A hard deny rule is not an approval-overridable exception: no draft, no consume.
  assert.equal(attempt.status, 403);
  assert.notEqual(attempt.json.code, 'APPROVAL_REQUIRED');
  assert.equal(attempt.json.approvalRequest, undefined);
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved');
});

test('price increases on other lines do not offset discount magnitude in policy threshold evaluation', async (t) => {
  const context = await approvalFixture(t);
  const capableAuth = await capableOverrideAuth(context.port, context, context.db, 'usr_netting_overrider');
  postPurchase(context.db, { itemId: 2, locationId: 1, qty: 10, unitCost: 3500, actor: purchaser,
    actorContext: postingActorContext(context.db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'test', idempotencyKey: 'buy-item2-netting' });
  insertGlobalPriceOverridePolicy(context.db, { id: 'pol_test_netting', limitValue: '500', requiresApproval: true, deny: false });

  // Line 1 concedes 2 x (12000 - 11000) = 2000 versus list; line 2 is a price
  // INCREASE of 2 x (6500 - 5500) = 2000. True discount semantics evaluate the
  // per-line discount magnitude (2000, above the 500 threshold): the increase
  // is never a concession and must not net the discount away. A netted-total
  // evaluation would compute zero and let the cart post without approval.
  const sale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'override-netting-evasion',
    lines: [
      { itemId: 1, qty: 2, unitPrice: 11000 },
      { itemId: 2, qty: 2, unitPrice: 6500 },
    ],
    payments: [{ channelCode: 'cash', amount: 35000 }],
    overrideReason: OVERRIDE_REASON,
  };
  const withoutApproval = await call(context.port, 'POST', '/api/sales', sale, capableAuth);
  assert.equal(withoutApproval.status, 403, `increase-masked discount must still require approval: ${JSON.stringify(withoutApproval.json)}`);
  assert.equal(withoutApproval.json.code, 'APPROVAL_REQUIRED');
  assert.equal(countSaleDocuments(context.db), 0);

  // Control: the same cart posts once the exact approval exception is consumed.
  const approval = await createAndApproveSaleOverride(context.port, context, sale);
  const withApproval = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, capableAuth);
  assert.equal(withApproval.status, 201, `approved masked-discount cart must post: ${JSON.stringify(withApproval.json)}`);
  assert.equal(countSaleDocuments(context.db), 1);
});

test('policy threshold evaluation is integer-exact at decimal rounding boundaries', async (t) => {
  const context = await approvalFixture(t);
  const capableAuth = await capableOverrideAuth(context.port, context, context.db, 'usr_exact_overrider');
  // Drag the moving-average cost floor below the effective price so the floor
  // never interferes: (20 x 8000 + 40 x 1000) / 60 = 3333.33 < 7999.2.
  postPurchase(context.db, { itemId: 1, locationId: 1, qty: 40, unitCost: 1000, actor: purchaser,
    actorContext: postingActorContext(context.db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'test', idempotencyKey: 'buy-item1-exactness' });
  context.db.prepare('UPDATE items SET price = 9999 WHERE id = 1').run();
  insertGlobalPriceOverridePolicy(context.db, { id: 'pol_test_exactness', limitValue: '4999', requiresApproval: true, deny: false });

  // qty 2.5 x (9999 - 9999 x 0.8) = 4999.5 exactly in decimal arithmetic, which
  // rounds half-up to 5000 and exceeds the 4999 threshold. Binary floating
  // point computes 4999.499999999998 instead, so a float-rounded evaluation
  // would report 4999 and wave the cart through without approval.
  const sale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'override-exact-rounding',
    lines: [{ itemId: 1, qty: 2.5, unitPrice: 9999, discountPercent: 20 }],
    payments: [{ channelCode: 'cash', amount: 20000 }],
  };
  const result = await call(context.port, 'POST', '/api/sales', sale, capableAuth);
  assert.equal(result.status, 403, `exact decimal rounding must gate the boundary discount: ${JSON.stringify(result.json)}`);
  assert.equal(result.json.code, 'APPROVAL_REQUIRED');
  assert.equal(countSaleDocuments(context.db), 0);
});

test('policy threshold boundary control: exact amount equal to threshold does not require approval', async (t) => {
  const context = await approvalFixture(t);
  const capableAuth = await capableOverrideAuth(context.port, context, context.db, 'usr_exact_control');
  postPurchase(context.db, { itemId: 1, locationId: 1, qty: 40, unitCost: 1000, actor: purchaser,
    actorContext: postingActorContext(context.db, purchaser),
    settlement: { kind: 'paid_now' as const, channelCode: 'cash' as const }, deviceId: 'test', idempotencyKey: 'buy-item1-control' });
  context.db.prepare('UPDATE items SET price = 9999 WHERE id = 1').run();
  // Threshold exactly 5000: the exact-rounded amount is 5000, and the gt
  // operator means 5000 is not above 5000, so no approval is required.
  insertGlobalPriceOverridePolicy(context.db, { id: 'pol_test_exact_control', limitValue: '5000', requiresApproval: true, deny: false });

  const sale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'override-exact-control',
    lines: [{ itemId: 1, qty: 2.5, unitPrice: 9999, discountPercent: 20 }],
    payments: [{ channelCode: 'cash', amount: 20000 }],
  };
  const result = await call(context.port, 'POST', '/api/sales', sale, capableAuth);
  assert.equal(result.status, 201, `amount exactly at threshold must post without approval: ${JSON.stringify(result.json)}`);
  assert.equal(countSaleDocuments(context.db), 1);
});

// ---------------------------------------------------------------------------
// Consume-time in-transaction revalidation (drift fault injection)
// ---------------------------------------------------------------------------
//
// The plan requires consume to revalidate the exact payload hash against
// CURRENT item prices and the CURRENT policy inside the posting transaction.
// Execution is synchronous on one connection, so the drift window between
// preflight and the posting transaction cannot interleave naturally in tests:
// these tests inject the drift with sqlite triggers firing on the preflight
// validation-marker write, which commits after payload construction/policy
// evaluation but before the posting transaction begins — exactly the
// cross-connection drift the in-transaction revalidation exists to catch.

test('item price drift between consume preflight and posting invalidates the sale inside the transaction', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-preflight-price-drift');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);

  // Fault injection: the moment the consume preflight writes its validation
  // marker, a concurrent-price-change simulation bumps the item list price.
  // The preflight payload/hash/policy were all computed against price 12000.
  context.db.exec(`
    CREATE TRIGGER inject_price_drift
    AFTER UPDATE ON approvals
    WHEN NEW.consume_idempotency_key LIKE 'approval-validation:v1%'
    BEGIN
      UPDATE items SET price = 12500 WHERE id = 1;
    END
  `);
  t.after(() => { context.db.exec('DROP TRIGGER IF EXISTS inject_price_drift'); });

  const attempt = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(attempt.status, 409, `drifted price must invalidate the consume inside the transaction: ${JSON.stringify(attempt.json)}`);
  assert.equal(attempt.json.error, 'approval payload mismatch');
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved', 'drift rejection must not consume the approval');
});

test('policy hardened between consume preflight and posting binds inside the transaction', async (t) => {
  const context = await approvalFixture(t);
  const sale = priceOverrideSale(context, 'override-preflight-policy-drift');
  const approval = await createAndApproveSaleOverride(context.port, context, sale);

  // Fault injection: a hard-deny policy rule appears in the same preflight
  // window. The overlay evaluated before the preflight saw no rules; the
  // consume-time revalidation inside the transaction must evaluate the
  // current policy and refuse to post even behind a valid approval.
  context.db.exec(`
    CREATE TRIGGER inject_policy_drift
    AFTER UPDATE ON approvals
    WHEN NEW.consume_idempotency_key LIKE 'approval-validation:v1%'
    BEGIN
      INSERT INTO auth_policy_rules(
        id, action_type, subject_type, subject_id, location_id, metric, operator, limit_value,
        requires_approval, deny, priority, active, created_by
      ) VALUES (
        'pol_injected_drift', 'sale.price_override', 'global', NULL, NULL, 'amount_minor', 'gt', '500',
        0, 1, 0, 1, 'drift injection'
      );
    END
  `);
  t.after(() => { context.db.exec('DROP TRIGGER IF EXISTS inject_policy_drift'); });

  const attempt = await call(context.port, 'POST', '/api/sales', {
    ...sale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);
  assert.equal(attempt.status, 403, `hardened policy must bind inside the transaction: ${JSON.stringify(attempt.json)}`);
  assert.equal(attempt.json.code, 'policy_denied');
  assert.equal(countSaleDocuments(context.db), 0);
  assert.equal(approvalStatus(context.db, approval.id), 'approved', 'policy rejection must not consume the approval');
});

test('sale idempotency conflict is classified before approval preflight so the approval is untouched', async (t) => {
  const context = await approvalFixture(t);
  const committedListPriceSale = {
    locationId: 1,
    cashSessionId: context.cashSessionId,
    idempotencyKey: 'conflict-before-approval-preflight',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  };
  const committed = await call(context.port, 'POST', '/api/sales', committedListPriceSale, context.cashierAuth);
  assert.equal(committed.status, 201, `list-price seed sale failed: ${JSON.stringify(committed.json)}`);

  const overrideSale = {
    ...committedListPriceSale,
    lines: [{ itemId: 1, qty: 1, unitPrice: 11000 }],
    payments: [{ channelCode: 'cash', amount: 11000 }],
    overrideReason: OVERRIDE_REASON,
  };
  const approval = await createAndApproveSaleOverride(context.port, context, overrideSale);
  const before = approvalRow(context.db, approval.id);
  const conflict = await call(context.port, 'POST', '/api/sales', {
    ...overrideSale,
    approval: { approvalId: approval.id, code: approval.code },
  }, context.cashierAuth);

  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.error, 'idempotency key conflict');
  const after = approvalRow(context.db, approval.id);
  assert.equal(after.status, 'approved');
  assert.equal(Number(after.wrong_attempts), Number(before.wrong_attempts));
  const validations = context.db.prepare(`
    SELECT COUNT(*) AS count FROM audit_events
    WHERE action = 'approval.consume_validated' AND approval_id = ?
  `).get(approval.id) as { count: number };
  assert.equal(Number(validations.count), 0, 'conflicting replay keys must fail before validation artifacts or audit side effects');
});
