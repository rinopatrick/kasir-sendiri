import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { OpnameDomainError } from '../src/opname/primitives.ts';
import { insertExactInventoryMovement } from '../src/opname/stock.ts';
import {
  activateOpnameSession,
  addOpnameLines,
  approveOpnameReview,
  cancelOpnameSession,
  createOpnameSession,
  getOpnameSession,
  submitOpnameCount,
  submitOpnameReview,
} from '../src/opname/session-service.ts';
import { postOpnameSession } from '../src/opname/posting-service.ts';

function fixture(): { db: DatabaseSync; owner: ActorContext; reviewer: ActorContext; cashier: ActorContext } {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'SKU-1', 'Item One', 1000, 'pcs'), (2, 'SKU-2', 'Item Two', 2000, 'pcs')");
  return {
    db,
    owner: seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 }),
    reviewer: seedIdentityActor(db, { userId: 'owner-2', roleKey: 'owner', locationId: 1 }),
    cashier: seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 }),
  };
}

function seedStock(db: DatabaseSync, actor: ActorContext, qty = '10'): void {
  insertExactInventoryMovement(db, {
    type: 'purchase',
    itemId: 1,
    qtyExact: qty,
    fromLocationId: null,
    toLocationId: 1,
    unitCostMinor: '100',
    refId: 'seed-purchase-1',
    idempotencyKey: `seed-purchase-${qty}`,
    actor,
  });
}

function opnameError(fn: () => unknown): OpnameDomainError {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof OpnameDomainError, `expected OpnameDomainError, got ${String(error)}`);
    return error;
  }
  throw new Error('expected function to throw');
}

function countingSession(db: DatabaseSync, owner: ActorContext): ReturnType<typeof createOpnameSession> {
  const created = createOpnameSession(db, owner, { locationId: 1, countMode: 'blind', itemIds: [1], idempotencyKey: `create-${crypto.randomUUID()}` });
  return activateOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: created.version });
}

test('session lifecycle is atomic permissioned versioned and non-enumerating', () => {
  const { db, owner, cashier } = fixture();
  const input = { locationId: 1, countMode: 'blind' as const, itemIds: [1, 2], idempotencyKey: 'create-session-1' };
  const created = createOpnameSession(db, owner, input);
  assert.equal(created.status, 'draft');
  assert.equal(created.version, 1);
  assert.match(created.documentNo, /^OPN\/\d{8}\/UTM\/000001\/[0-9a-f]{16}$/);
  assert.deepEqual(created.lines.map((line) => line.itemId), [1, 2]);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM audit_events WHERE action = ?').get('inventory.opname.session_created') as { count: number }).count, 1);

  const replay = createOpnameSession(db, owner, { ...input, itemIds: [2, 1].sort() });
  assert.equal(replay.sessionId, created.sessionId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM stock_opname_sessions').get() as { count: number }).count, 1);
  const conflict = opnameError(() => createOpnameSession(db, owner, { ...input, itemIds: [1] }));
  assert.equal(conflict.code, 'idempotency_key_conflict');

  assert.equal(opnameError(() => createOpnameSession(db, cashier, { locationId: 1, countMode: 'blind', itemIds: [1], idempotencyKey: 'cashier-create' })).code, 'access_denied');
  assert.equal(opnameError(() => createOpnameSession(db, owner, { locationId: 1, countMode: 'blind', itemIds: [1], idempotencyKey: 'second-active' })).code, 'opname_active_session_conflict');

  const added = addOpnameLines(db, owner, { sessionId: created.sessionId, expectedSessionVersion: 1, itemIds: [] });
  assert.equal(added.version, 1, 'empty add is a no-op replayable transition');
  assert.equal(opnameError(() => addOpnameLines(db, owner, { sessionId: created.sessionId, expectedSessionVersion: 99, itemIds: [] })).code, 'opname_stale_version');
  const active = activateOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: 1 });
  assert.equal(active.status, 'counting');
  assert.equal(active.version, 2);
  assert.equal(opnameError(() => activateOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: 2 })).code, 'opname_invalid_state');

  const cross = seedIdentityActor(db, { userId: 'cross-owner', roleKey: 'owner', locationId: 2, locationScopeMode: 'selected', locationScopes: [2] });
  assert.equal(opnameError(() => getOpnameSession(db, cross, created.sessionId)).code, 'session_not_found', 'cross-location detail reads must be non-enumerating');
  const cancelled = cancelOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: 2, reason: 'dibatalkan sebelum hitung' });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements WHERE type = ?').get('adjust') as { count: number }).count, 0);
  db.close();
});

test('count entry pins exact book quantity highwater valuation actor evidence and idempotency', () => {
  const { db, owner } = fixture();
  seedStock(db, owner);
  const session = countingSession(db, owner);
  const line = session.lines[0];
  const countInput = { sessionId: session.sessionId, lineId: line.id, countedQty: '9.5', note: 'hitung fisik', idempotencyKey: 'count-1', expectedSessionVersion: session.version };
  const counted = submitOpnameCount(db, owner, countInput);
  assert.equal(counted.countedQty, '9.5');
  assert.equal(counted.bookQty, '10');
  assert.equal(counted.movementHighwaterId, 1);
  assert.equal(counted.valuationState, 'valued');
  assert.equal(counted.unitCostMinor, '100');
  assert.equal(counted.attemptNo, 1);

  const replay = submitOpnameCount(db, owner, countInput);
  assert.equal(replay.observationId, counted.observationId);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM stock_opname_count_observations').get() as { count: number }).count, 1);
  assert.equal(opnameError(() => submitOpnameCount(db, owner, { ...countInput, countedQty: '9' })).code, 'idempotency_key_conflict');
  assert.equal(opnameError(() => submitOpnameCount(db, owner, { ...countInput, idempotencyKey: 'count-bad', countedQty: '-1' })).code, 'invalid_count_quantity');
  assert.equal(opnameError(() => submitOpnameCount(db, owner, { ...countInput, idempotencyKey: 'count-stale', expectedSessionVersion: 99 })).code, 'opname_stale_version');
  assert.throws(() => db.prepare('UPDATE stock_opname_count_observations SET counted_qty_scaled = 1 WHERE id = ?').run(counted.observationId), /immutable/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM audit_events WHERE action = ?').get('inventory.opname.count_submitted') as { count: number }).count, 1);
  db.close();
});

test('review requires all lines counted and separate reviewer for nonzero variance', () => {
  const { db, owner, reviewer } = fixture();
  seedStock(db, owner);
  const session = countingSession(db, owner);
  const line = session.lines[0];
  assert.equal(opnameError(() => submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  })).code, 'opname_uncounted_lines');

  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line.id, countedQty: '9.5', idempotencyKey: 'count-review-1', expectedSessionVersion: session.version });
  assert.equal(opnameError(() => submitOpnameReview(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  })).code, 'access_denied', 'same counter cannot accept nonzero variance');

  const reviewed = submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  });
  assert.equal(reviewed.status, 'in_review');
  assert.equal(reviewed.lines[0].state, 'accepted');
  assert.equal(reviewed.lines[0].varianceQty, '-0.5');
  assert.equal(reviewed.lines[0].varianceAmountMinor, '50');
  assert.match(reviewed.reviewPayloadHash ?? '', /^[0-9a-f]{64}$/);
  const approved = approveOpnameReview(db, reviewer, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version });
  assert.equal(approved.status, 'approved');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements WHERE type = ?').get('adjust') as { count: number }).count, 0, 'operational approval must not move stock');
  db.close();
});

test('approval-backed posting is atomic exact journalled idempotent and cannot double post', () => {
  const { db, owner, reviewer } = fixture();
  seedStock(db, owner);
  const session = countingSession(db, owner);
  const line = session.lines[0];
  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line.id, countedQty: '9.5', idempotencyKey: 'count-post-1', expectedSessionVersion: session.version });
  const reviewed = submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  });
  approveOpnameReview(db, reviewer, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version });

  const unapproved = opnameError(() => postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'post-1', reason: 'posting hasil opname' }));
  assert.equal(unapproved.code, 'approval_required');
  const approvalPayload = unapproved.details?.approvalPayload as Record<string, unknown>;
  assert.equal(approvalPayload.actionType, 'inventory.opname.post');
  assert.equal(approvalPayload.totalAbsoluteVarianceMinor, '50');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM inventory_adjustments').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = ?').get('opname:v1:post:post-1') as { count: number }).count, 0);

  const request = requestApproval(db, owner, { actionType: 'inventory.opname.post', payload: approvalPayload, reason: 'posting opname' });
  const decision = decideApproval(db, reviewer, request.id, 'approve', 'setuju posting');
  const posted = postOpnameSession(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: reviewed.version + 1,
    idempotencyKey: 'post-1',
    reason: 'posting hasil opname',
    approval: { approvalId: request.id, code: decision.code ?? '' },
  });
  assert.equal(posted.status, 'posted');
  assert.equal(posted.adjustments.length, 1);
  assert.equal(posted.adjustments[0].varianceQty, '-0.5');
  assert.equal(posted.adjustments[0].amountMinor, '50');
  assert.match(posted.adjustments[0].documentNo, /^ADJ\/\d{8}\/UTM\/000001\/[0-9a-f]{16}$/);
  assert.ok(posted.adjustments[0].journalId);

  const movement = db.prepare('SELECT * FROM movements WHERE id = ?').get(posted.adjustments[0].movementId) as Record<string, unknown>;
  assert.equal(movement.type, 'adjust');
  assert.equal(Number(movement.qty_scaled), -500000);
  assert.equal(Number(movement.unit_cost_minor), 100);
  assert.equal(movement.from_loc, 1);
  assert.equal(movement.to_loc, null);
  const journalLines = db.prepare('SELECT account_slot_snapshot, debit_minor, credit_minor FROM accounting_journal_lines WHERE journal_id = ? ORDER BY line_no').all(posted.adjustments[0].journalId) as Array<Record<string, unknown>>;
  assert.deepEqual(journalLines.map((line) => [line.account_slot_snapshot, String(line.debit_minor), String(line.credit_minor)]), [
    ['inventory.adjustment', '50', '0'],
    ['inventory.asset', '0', '50'],
  ]);
  assert.equal((db.prepare('SELECT status FROM stock_opname_sessions WHERE id = ?').get(session.sessionId) as { status: string }).status, 'posted');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action = 'inventory.opname.posted'").get() as { count: number }).count, 1);

  const replay = postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'post-1', reason: 'posting hasil opname' });
  assert.deepEqual(replay, posted);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM inventory_adjustments').get() as { count: number }).count, 1);
  assert.equal(opnameError(() => postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'post-double', reason: 'posting ulang' })).code, 'opname_invalid_state');
  db.close();
});

test('standalone adjustment and reversal posting fail closed while opname session is active', async () => {
  const { postAdjust, postReversal } = await import('../src/posting.ts');
  const { db, owner } = fixture();
  seedStock(db, owner);
  const session = countingSession(db, owner);
  const legacyActor = { id: owner.userId, permissions: ['inventory.adjust.create', 'inventory.reversal.create'], sessionId: owner.sessionId, deviceId: owner.deviceId };
  const before = (db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count;
  assert.throws(() => postAdjust(db, {
    itemId: 1,
    locationId: 1,
    qty: 1,
    unitCost: 100,
    actor: legacyActor,
    actorContext: owner,
    deviceId: owner.deviceId,
    idempotencyKey: 'manual-adjust-conflict',
    note: 'manual correction during opname',
  }, { allowNegativeStock: false }), /opname_active_session_conflict/);
  assert.throws(() => postReversal(db, {
    refId: 'seed-purchase-1',
    actor: legacyActor,
    actorContext: owner,
    deviceId: owner.deviceId,
    idempotencyKeyPrefix: 'manual-reversal-conflict',
    note: 'reversal during opname',
  }, { allowNegativeStock: false }), /opname_active_session_conflict/);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count, before);
  cancelOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: session.version, reason: 'batalkan untuk koreksi manual' });
  assert.doesNotThrow(() => postAdjust(db, {
    itemId: 1,
    locationId: 1,
    qty: 1,
    unitCost: 100,
    actor: legacyActor,
    actorContext: owner,
    deviceId: owner.deviceId,
    idempotencyKey: 'manual-adjust-after-cancel',
    note: 'manual correction after cancellation',
  }, { allowNegativeStock: false }));
  db.close();
});

test('posting failure after an earlier line rolls back every movement adjustment journal approval consume and session update', () => {
  const { db, owner, reviewer } = fixture();
  seedStock(db, owner, '10');
  insertExactInventoryMovement(db, {
    type: 'purchase', itemId: 2, qtyExact: '1', fromLocationId: null, toLocationId: 1,
    unitCostMinor: '100', refId: 'seed-purchase-2', idempotencyKey: 'seed-purchase-item2', actor: owner,
  });
  const created = createOpnameSession(db, owner, { locationId: 1, countMode: 'blind', itemIds: [1, 2], idempotencyKey: 'create-atomic-post' });
  const session = activateOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: created.version });
  const [line1, line2] = session.lines;
  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line1.id, countedQty: '9', idempotencyKey: 'count-atomic-1', expectedSessionVersion: session.version });
  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line2.id, countedQty: '0', idempotencyKey: 'count-atomic-2', expectedSessionVersion: session.version });

  // A normal sale after the count is allowed evidence. It also makes the pinned
  // item-2 variance impossible to post without negative stock, forcing failure
  // after item 1 has already been processed inside the posting transaction.
  db.prepare(`
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, device_id, idempotency_key, actor_id, qty_scaled)
    VALUES ('sale', 2, -1, 1, NULL, ?, 'interim-sale-atomic', ?, -1000000)
  `).run(owner.deviceId, owner.userId);

  const reviewed = submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line1.id, action: 'accept' }, { lineId: line2.id, action: 'accept' }],
  });
  approveOpnameReview(db, reviewer, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version });
  const required = opnameError(() => postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'post-atomic', reason: 'posting hasil opname' }));
  const approvalPayload = required.details?.approvalPayload as Record<string, unknown>;
  const request = requestApproval(db, owner, { actionType: 'inventory.opname.post', payload: approvalPayload, reason: 'posting opname atomic' });
  const decision = decideApproval(db, reviewer, request.id, 'approve', 'setuju uji atomic');
  const failure = opnameError(() => postOpnameSession(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: reviewed.version + 1,
    idempotencyKey: 'post-atomic',
    reason: 'posting hasil opname',
    approval: { approvalId: request.id, code: decision.code ?? '' },
  }));
  assert.equal(failure.code, 'opname_movement_conflict');

  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM inventory_adjustments').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'adjust'").get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'adjustment'").get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT status FROM approvals WHERE id = ?').get(request.id) as { status: string }).status, 'approved');
  const persisted = db.prepare('SELECT status, version FROM stock_opname_sessions WHERE id = ?').get(session.sessionId) as { status: string; version: number };
  assert.equal(persisted.status, 'approved');
  assert.equal(Number(persisted.version), reviewed.version + 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = ?').get('opname:v1:post:post-atomic') as { count: number }).count, 0);
  db.close();
});

test('zero variance still requires universal approval and posts evidence without adjustment movement or journal', () => {
  const { db, owner, reviewer } = fixture();
  seedStock(db, owner, '10');
  const session = countingSession(db, owner);
  const line = session.lines[0];
  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line.id, countedQty: '10', idempotencyKey: 'count-zero', expectedSessionVersion: session.version });
  const reviewed = submitOpnameReview(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  });
  approveOpnameReview(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version });
  const required = opnameError(() => postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'post-zero', reason: 'posting variance nol' }));
  assert.equal(required.code, 'approval_required');
  assert.equal((required.details?.approvalPayload as Record<string, unknown>).totalAbsoluteVarianceMinor, '0');
  const request = requestApproval(db, owner, { actionType: 'inventory.opname.post', payload: required.details?.approvalPayload as Record<string, unknown>, reason: 'posting zero opname' });
  const decision = decideApproval(db, reviewer, request.id, 'approve', 'setuju zero variance');
  const posted = postOpnameSession(db, owner, {
    sessionId: session.sessionId,
    expectedSessionVersion: reviewed.version + 1,
    idempotencyKey: 'post-zero',
    reason: 'posting variance nol',
    approval: { approvalId: request.id, code: decision.code ?? '' },
  });
  assert.equal(posted.adjustments.length, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM inventory_adjustments').get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'adjust'").get() as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM accounting_journal_entries WHERE source_type = 'adjustment'").get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT state FROM stock_opname_lines WHERE id = ?').get(line.id) as { state: string }).state, 'posted');
  db.close();
});

test('legacy non-exact movement evidence makes count submission fail closed without partial writes', () => {
  const { db, owner } = fixture();
  db.prepare(`
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, device_id, idempotency_key, actor_id)
    VALUES ('purchase', 1, 10, NULL, 1, ?, 'legacy-unexact-purchase', ?)
  `).run(owner.deviceId, owner.userId);
  const session = countingSession(db, owner);
  const line = session.lines[0];
  const failure = opnameError(() => submitOpnameCount(db, owner, {
    sessionId: session.sessionId,
    lineId: line.id,
    countedQty: '10',
    idempotencyKey: 'count-legacy-gap',
    expectedSessionVersion: session.version,
  }));
  assert.equal(failure.code, 'opname_exact_movement_unavailable');
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM stock_opname_count_observations').get() as { count: number }).count, 0);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM posting_requests WHERE idempotency_key = ?').get('opname:v1:count:count-legacy-gap') as { count: number }).count, 0);
  db.close();
});

test('unexpected adjust movement after count highwater is explicit conflict evidence failure', () => {
  const { db, owner, reviewer } = fixture();
  seedStock(db, owner);
  const session = countingSession(db, owner);
  const line = session.lines[0];
  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line.id, countedQty: '9.5', idempotencyKey: 'count-conflict-scan', expectedSessionVersion: session.version });
  db.prepare(`
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, device_id, idempotency_key, actor_id, qty_scaled, unit_cost_minor)
    VALUES ('adjust', 1, -1, 1, NULL, ?, 'unexpected-adjust-conflict', ?, -1000000, 100)
  `).run(owner.deviceId, owner.userId);
  const failure = opnameError(() => submitOpnameReview(db, reviewer, {
    sessionId: session.sessionId,
    expectedSessionVersion: session.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  }));
  assert.equal(failure.code, 'opname_movement_conflict');
  assert.equal((db.prepare('SELECT state FROM stock_opname_lines WHERE id = ?').get(line.id) as { state: string }).state, 'counted');
  assert.equal((db.prepare('SELECT status FROM stock_opname_sessions WHERE id = ?').get(session.sessionId) as { status: string }).status, 'counting');
  db.close();
});
