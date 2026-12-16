import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  assertApprovalDecisionTarget,
  cancelApproval,
  consumeApproval,
  decideApproval,
  requestApproval,
  revokeApproval,
  validateApprovalForConsumption,
} from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { hashPin } from '../src/identity/credentials.ts';
import { loginWithPin, logout, resolveSession } from '../src/identity/session-service.ts';
import { postPurchase, transacted, type Actor, type PostingPolicy } from '../src/posting.ts';
import { buildSalePriceOverrideApprovalInput, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { createCustomer, listCustomers } from '../src/customer-credit/service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

const postingPolicy: PostingPolicy = { allowNegativeStock: false };
const cashierActor: Actor = testActor(['sale.create'], { id: 'adv16-cashier' });
const purchaserActor: Actor = testActor(['inventory.purchase.create'], { id: 'adv16-owner' });

const SALE_PAYLOAD = {
  actionType: 'sale.price_override',
  locationId: 1,
  cashSessionId: 10,
  lines: [{ itemId: 1, qty: '2', unitPrice: '12000', discountPercent: '0' }],
  payments: [{ channelCode: 'cash', bankId: null, amount: '24000' }],
  listPrices: [{ itemId: 1, unitPrice: '15000' }],
  reason: 'harga khusus pelanggan lama',
};

function approvalFixture() {
  const db = openIdentityTestDb();
  const requester = seedIdentityActor(db, {
    userId: 'adv16-requester',
    roleKey: 'cashier',
    deviceType: 'counter',
    locationId: 1,
    sessionId: 'adv16-requester-session',
    deviceId: 'adv16-shared-counter',
  });
  const approver = seedIdentityActor(db, { userId: 'adv16-approver', roleKey: 'owner' });
  return { db, requester, approver };
}

function requestAndApprove(db: DatabaseSync, requester: ActorContext, approver: ActorContext) {
  const requested = requestApproval(db, requester, {
    actionType: 'sale.price_override',
    payload: SALE_PAYLOAD,
    reason: 'adversarial round16 approval probe',
  });
  const decided = decideApproval(db, approver, requested.id, 'approve', 'approval granted for probe');
  assert.ok(decided.code);
  return { requested, code: decided.code };
}

function consumeInput(actor: ActorContext, approvalId: string, code: string) {
  return {
    approvalId,
    code,
    actor,
    actionType: 'sale.price_override',
    payload: SALE_PAYLOAD,
    idempotencyKey: `adv16-consume-${approvalId}`,
  };
}

function approvalRow(db: DatabaseSync, approvalId: string): Record<string, unknown> {
  return db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as Record<string, unknown>;
}

function openSaleDb(): DatabaseSync {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'ADV16-ITEM', 'adversarial item', 12000)");
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 10,
    unitCost: 8000,
    actor: purchaserActor,
    actorContext: postingActorContext(db, purchaserActor),
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'dev',
    idempotencyKey: 'adv16-buy-1',
  });
  return db;
}

type SaleInput = Parameters<typeof postSaleDocument>[1];

function saleInput(db: DatabaseSync, cashSessionId: number, idempotencyKey: string): SaleInput {
  return {
    locationId: 1,
    cashSessionId,
    actor: cashierActor,
    actorContext: postingActorContext(db, cashierActor),
    deviceId: 'dev',
    idempotencyKey,
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 12000 }],
  };
}

function countRows(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { count: number }).count);
}

test('ADV16-TOCTOU-01 PASS: decision preflight cannot be reused after requester cancellation', () => {
  const { db, requester, approver } = approvalFixture();
  try {
    const requested = requestApproval(db, requester, {
      actionType: 'sale.price_override',
      payload: SALE_PAYLOAD,
      reason: 'cancel-after-preflight race probe',
    });
    assert.doesNotThrow(() => assertApprovalDecisionTarget(db, approver, requested.id));
    cancelApproval(db, requester, requested.id);
    assert.throws(() => decideApproval(db, approver, requested.id, 'approve', 'stale decision attempt'), /not pending/i);
    const row = approvalRow(db, requested.id);
    assert.equal(row.status, 'cancelled');
    assert.equal(row.code_hash, null);
  } finally {
    db.close();
  }
});

test('ADV16-TOCTOU-02 PASS: a validated consume is revalidated against revocation and expiry', () => {
  {
    const { db, requester, approver } = approvalFixture();
    try {
      const { requested, code } = requestAndApprove(db, requester, approver);
      const input = consumeInput(requester, requested.id, code);
      validateApprovalForConsumption(db, input);
      revokeApproval(db, approver, requested.id, 'fraud suspicion after validation');
      assert.throws(() => transacted(db, () => consumeApproval(db, input)), /revoked/i);
      const row = approvalRow(db, requested.id);
      assert.equal(row.status, 'revoked');
      assert.equal(row.consumed_at, null);
    } finally {
      db.close();
    }
  }
  {
    const { db, requester, approver } = approvalFixture();
    try {
      const { requested, code } = requestAndApprove(db, requester, approver);
      const input = consumeInput(requester, requested.id, code);
      validateApprovalForConsumption(db, input);
      db.prepare('UPDATE approvals SET expires_at = ?, code_expires_at = ? WHERE id = ?')
        .run('2000-01-01T00:00:00.000Z', '2000-01-01T00:00:00.000Z', requested.id);
      assert.throws(() => transacted(db, () => consumeApproval(db, input)), /expired/i);
      const row = approvalRow(db, requested.id);
      assert.equal(row.consumed_at, null);
    } finally {
      db.close();
    }
  }
});

test('ADV16-SESHIJ-02 PASS: shared-device lock handover revokes the predecessor token and keeps successor session state isolated', () => {
  const db = openIdentityTestDb();
  try {
    const secret = 'c'.repeat(43);
    const secretHash = createHash('sha256').update(secret, 'utf8').digest('hex');
    db.prepare(`
      INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by)
      VALUES ('adv16-real-counter', 'shared counter', 'counter', 1, 'active', ?, NULL)
    `).run(secretHash);
    const cashierRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'cashier'").get() as { id: string };
    for (const [id, username, pin] of [['adv16-pin-a', 'adv16-cashier-a', '123456'], ['adv16-pin-b', 'adv16-cashier-b', '654321']] as const) {
      db.prepare(`
        INSERT INTO auth_users(id, username, display_name, status, password_verifier, pin_verifier, pin_enabled, location_scope_mode, auth_version)
        VALUES (?, ?, ?, 'active', 'password-verifier', ?, 1, 'all', 1)
      `).run(id, username, username, hashPin(pin));
      db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(id, cashierRole.id, id);
    }

    const first = loginWithPin(db, { username: 'adv16-cashier-a', pin: '123456', deviceSecret: secret, isRemote: false });
    assert.equal(resolveSession(db, first.sessionToken, secret).userId, 'adv16-pin-a');
    logout(db, first.sessionId);

    const second = loginWithPin(db, { username: 'adv16-cashier-b', pin: '654321', deviceSecret: secret, isRemote: false });
    assert.throws(() => resolveSession(db, first.sessionToken, secret), /invalid session/i, 'predecessor token must be dead after handover logout');
    assert.throws(() => resolveSession(db, second.sessionToken, 'x'.repeat(43)), /invalid session/i, 'successor token is not portable without the device secret');
    const successor = resolveSession(db, second.sessionToken, secret);
    assert.equal(successor.userId, 'adv16-pin-b');
    assert.equal(successor.deviceId, first.deviceId);
    assert.notEqual(successor.sessionId, first.sessionId);
  } finally {
    db.close();
  }
});

test('ADV16-SESHIJ-01 PASS: lock-handover users on one shared device cannot reuse another user validation proof', () => {
  const { db, requester, approver } = approvalFixture();
  try {
    const handoverUserId = 'adv16-handover-user';
    const handoverSessionId = 'adv16-handover-session';
    db.prepare(`
      INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version)
      VALUES (?, ?, ?, 'active', 'test-verifier', 'all', 1)
    `).run(handoverUserId, handoverUserId, 'Handover User');
    const cashierRole = db.prepare("SELECT id FROM auth_roles WHERE key = 'cashier'").get() as { id: string };
    db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)')
      .run(handoverUserId, cashierRole.id, handoverUserId);
    db.prepare(`
      INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at)
      VALUES (?, ?, ?, ?, ?, 1, 0, 'pin', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')
    `).run(handoverSessionId, handoverUserId, requester.deviceId, `token-${handoverSessionId}`, `csrf-${handoverSessionId}`);
    const handoverActor: ActorContext = {
      ...requester,
      userId: handoverUserId,
      username: handoverUserId,
      displayName: 'Handover User',
      sessionId: handoverSessionId,
      credentialKind: 'pin',
    };

    const { requested, code } = requestAndApprove(db, requester, approver);
    validateApprovalForConsumption(db, consumeInput(requester, requested.id, code));
    assert.throws(
      () => transacted(db, () => consumeApproval(db, consumeInput(handoverActor, requested.id, code))),
      /validation missing/i,
    );
    assert.equal(approvalRow(db, requested.id).status, 'approved');

    const consumed = transacted(db, () => consumeApproval(db, consumeInput(requester, requested.id, code)));
    assert.equal(consumed.status, 'consumed');
    assert.equal(approvalRow(db, requested.id).consumed_by, requester.userId);
  } finally {
    db.close();
  }
});

test('ADV16-NEG-01 PASS: negative quantity and negative nominal sale inputs are rejected atomically', () => {
  const db = openSaleDb();
  try {
    const session = openDrawerSession(db, {
      locationId: 1,
      cashierId: cashierActor.id,
      openingFloat: 100000,
      deviceId: 'dev',
      idempotencyKey: 'adv16-open-negative',
    });
    const cases: Array<[string, (input: SaleInput) => void, RegExp]> = [
      ['negative qty', (input) => { input.lines[0]!.qty = -1; }, /qty.*positive/i],
      ['zero qty', (input) => { input.lines[0]!.qty = 0; }, /qty.*positive/i],
      ['negative unit price', (input) => { input.lines[0]!.unitPrice = -1; }, /unitPrice.*zero or positive/i],
      ['negative payment amount', (input) => { input.payments[0]!.amount = -1; }, /amount.*positive/i],
      ['negative discount', (input) => { input.lines[0]!.discountPercent = -1; }, /discountPercent.*zero or positive/i],
      ['over-100 percent discount', (input) => {
        input.lines[0]!.discountPercent = 101;
        input.payments[0]!.amount = 12000;
      }, /financed amount exceeds sale due|discount percent|constraint/i],
    ];
    for (const [name, mutate, error] of cases) {
      const input = saleInput(db, session.sessionId, `adv16-negative-${name}`);
      mutate(input);
      assert.throws(() => postSaleDocument(db, input, postingPolicy), error, name);
    }
    assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM sale_documents'), 0);
    assert.equal(countRows(db, 'SELECT COUNT(*) AS count FROM payment_allocations'), 0);
    assert.equal(countRows(db, "SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'"), 0);
  } finally {
    db.close();
  }
});

test('ADV16-NEG-02 FAIL: approval intake accepts over-100 percent discounts whose effective line nominal is negative', () => {
  const db = openSaleDb();
  try {
    const result = buildSalePriceOverrideApprovalInput(db, {
      locationId: 1,
      cashSessionId: 1,
      lines: [{ itemId: 1, qty: 1, qtyExact: '1', unitPrice: 12000, unitPriceMinor: '1200000', discountPercent: 101, discountPercentExact: '101' }],
      payments: [{ channelCode: 'cash', amount: 1, amountMinor: '100' }],
    }, 'negative-effective nominal approval probe');
    const payloadLines = result.payload.lines as Array<Record<string, unknown>>;
    const summaryLines = result.summary.lines as Array<Record<string, unknown>>;
    assert.equal(payloadLines[0]?.discountPercent, '101');
    assert.equal(summaryLines[0]?.discountPercent, 101);
    const requester = seedIdentityActor(db, {
      userId: 'adv16-negative-approval-cashier',
      roleKey: 'cashier',
      deviceType: 'counter',
      locationId: 1,
    });
    const requested = requestApproval(db, requester, {
      actionType: 'sale.price_override',
      payload: result.payload,
      reason: 'negative-effective nominal approval probe',
    });
    assert.equal(approvalRow(db, requested.id).status, 'pending', 'the invalid negative-effective nominal reaches the approval queue');
  } finally {
    db.close();
  }
});

test('ADV16-UNICODE-01 MIXED: customer Unicode survives round-trip, but control/bidi text and ASCII-only search semantics remain exposed', () => {
  const db = openIdentityTestDb();
  try {
    const actor = seedIdentityActor(db, { userId: 'adv16-admin', roleKey: 'admin', locationId: 1 });
    const unicodeName = 'Élodie 山田 🧾';
    const unicodeCustomer = createCustomer(db, actor, { displayName: unicodeName, source: 'admin' });
    assert.equal(unicodeCustomer.displayName, unicodeName, 'valid Unicode must round-trip byte-for-byte');

    const dangerousName = `\u0000zero\u200bwidth\u202ebidi`;
    const dangerous = createCustomer(db, actor, { displayName: dangerousName, source: 'admin' });
    assert.equal(dangerous.displayName, dangerousName, 'probe baseline: dangerous controls are currently preserved rather than rejected');

    const foldedSearch = listCustomers(db, actor, { q: 'élodie' });
    assert.equal(foldedSearch.some((customer) => customer.id === unicodeCustomer.id), false,
      'probe baseline: SQLite NOCASE does not fold non-ASCII Unicode case');
    const exactCaseSearch = listCustomers(db, actor, { q: 'Élodie' });
    assert.equal(exactCaseSearch.some((customer) => customer.id === unicodeCustomer.id), true);
  } finally {
    db.close();
  }
});

test('ADV16-UNICODE-02 PASS: fullwidth lookalike customer names are canonicalized into duplicate warnings', () => {
  const db = openIdentityTestDb();
  try {
    const actor = seedIdentityActor(db, { userId: 'adv16-admin', roleKey: 'admin', locationId: 1 });
    createCustomer(db, actor, { displayName: 'Owner Office', source: 'admin' });
    const lookalike = createCustomer(db, actor, { displayName: 'Ｏｗｎｅｒ　Ｏｆｆｉｃｅ', source: 'admin' });
    assert.ok((lookalike.duplicateWarnings ?? []).some((warning) => warning.reasons.includes('similar_name')));
  } finally {
    db.close();
  }
});

test('ADV16-LONG-01 MIXED: customer length boundaries are enforced, while product name storage has no schema input boundary', () => {
  const db = openIdentityTestDb();
  try {
    const actor = seedIdentityActor(db, { userId: 'adv16-admin', roleKey: 'admin', locationId: 1 });
    const accepted = createCustomer(db, actor, { displayName: 'a'.repeat(300), source: 'admin', notes: 'n'.repeat(500) });
    assert.equal(accepted.displayName.length, 300);
    assert.equal(accepted.notes?.length, 500);
    assert.throws(() => createCustomer(db, actor, { displayName: 'a'.repeat(301), source: 'admin' }), /exceeds maximum length/i);
    assert.throws(() => createCustomer(db, actor, { displayName: 'bounded', notes: 'n'.repeat(1001), source: 'admin' }), /exceeds maximum length/i);
    assert.throws(() => createCustomer(db, actor, { displayName: 'audit-boundary victim', notes: 'n'.repeat(501), source: 'admin' }), /audit payload string exceeds maximum length/i,
      'probe baseline: validator admits 501-1000 character notes that the audit writer cannot persist');
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM customers WHERE display_name = 'audit-boundary victim'").get() as { count: number }).count, 0,
      'the failed audit write rolls back the otherwise valid customer insert');

    const hostileProductName = `${'x'.repeat(10000)}\u0000\u202e`;
    db.prepare('INSERT INTO items(id, sku, name, price) VALUES (?, ?, ?, ?)')
      .run(99, `ADV16-${'S'.repeat(10000)}`, hostileProductName, 1);
    const stored = db.prepare('SELECT sku, name FROM items WHERE id = 99').get() as { sku: string; name: string };
    assert.equal(stored.name, hostileProductName, 'probe baseline: item schema stores unbounded/control product names byte-for-byte');
    assert.equal(stored.sku.length > 10000, true, 'probe baseline: item schema stores extremely long SKU text');
  } finally {
    db.close();
  }
});
