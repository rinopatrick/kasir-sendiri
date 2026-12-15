import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryValuationReconciliation } from '../src/accounting/read-models.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { OpnameDomainError } from '../src/opname/primitives.ts';
import { postOpnameSession } from '../src/opname/posting-service.ts';
import {
  activateOpnameSession,
  approveOpnameReview,
  createOpnameSession,
  submitOpnameCount,
  submitOpnameReview,
} from '../src/opname/session-service.ts';
import { postPurchase, type Actor } from '../src/posting.ts';
import {
  openIdentityTestDb,
  seedIdentityActor,
} from './helpers/identity-actor-context.ts';

test('minimal repro: opname adjustment cost keeps movement and journal valuation reconciled', () => {
  const db = openIdentityTestDb();
  db.exec(
    "INSERT INTO items(id, sku, name, price) VALUES (1, 'OPN-VAL', 'opname valuation', 1000)",
  );
  const owner = seedIdentityActor(db, {
    userId: 'opname-val-owner',
    roleKey: 'owner',
    locationId: 1,
    deviceId: 'dev-owner',
  });
  const reviewer = seedIdentityActor(db, {
    userId: 'opname-val-reviewer',
    roleKey: 'owner',
    locationId: 1,
    deviceId: 'dev-reviewer',
  });
  const purchaser: Actor = {
    id: owner.userId,
    permissions: ['inventory.purchase.create'],
    sessionId: owner.sessionId,
    deviceId: owner.deviceId,
  };
  postPurchase(db, {
    itemId: 1,
    locationId: 1,
    qty: 10,
    unitCost: 1,
    exactInput: { qty: '10', unitCostMinor: '100' },
    actor: purchaser,
    actorContext: owner,
    settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: owner.deviceId,
    idempotencyKey: 'opname-valuation-purchase',
    refId: 'OPN-VAL-PURCHASE',
  });
  const created = createOpnameSession(db, owner, {
    locationId: 1,
    countMode: 'blind',
    itemIds: [1],
    idempotencyKey: 'opname-valuation-create',
  });
  const active = activateOpnameSession(db, owner, {
    sessionId: created.sessionId,
    expectedSessionVersion: created.version,
  });
  const line = active.lines[0];
  submitOpnameCount(db, owner, {
    sessionId: active.sessionId,
    lineId: line.id,
    countedQty: '9.5',
    idempotencyKey: 'opname-valuation-count',
    expectedSessionVersion: active.version,
  });
  const reviewed = submitOpnameReview(db, reviewer, {
    sessionId: active.sessionId,
    expectedSessionVersion: active.version,
    decisions: [{ lineId: line.id, action: 'accept' }],
  });
  const approved = approveOpnameReview(db, reviewer, {
    sessionId: active.sessionId,
    expectedSessionVersion: reviewed.version,
  });
  let payload: Record<string, unknown> | undefined;
  try {
    postOpnameSession(db, owner, {
      sessionId: active.sessionId,
      expectedSessionVersion: approved.version,
      idempotencyKey: 'opname-valuation-post',
      reason: 'valuation repro',
    });
  } catch (error) {
    if (
      error instanceof OpnameDomainError &&
      error.code === 'approval_required'
    )
      payload = error.details?.approvalPayload as Record<string, unknown>;
    else throw error;
  }
  assert.ok(payload);
  const approval = requestApproval(db, owner, {
    actionType: 'inventory.opname.post',
    payload,
    reason: 'valuation repro',
  });
  const decision = decideApproval(
    db,
    reviewer,
    approval.id,
    'approve',
    'approve valuation repro',
  );
  const posted = postOpnameSession(db, owner, {
    sessionId: active.sessionId,
    expectedSessionVersion: approved.version,
    idempotencyKey: 'opname-valuation-post',
    reason: 'valuation repro',
    approval: { approvalId: approval.id, code: decision.code ?? '' },
  });

  const adjustment = db
    .prepare(
      'SELECT qty, unit_cost, qty_scaled, unit_cost_minor FROM movements WHERE id = ?',
    )
    .get(posted.adjustments[0].movementId) as Record<string, unknown>;
  assert.equal(Number(adjustment.unit_cost_minor), 100);
  assert.equal(
    adjustment.unit_cost,
    1,
    'minor-unit exact cost must be converted to legacy major-unit compatibility cost',
  );
  const reconciliation = inventoryValuationReconciliation(db, owner, {
    itemId: 1,
    locationId: 1,
  });
  assert.deepEqual(
    reconciliation.rows.map((row) => [row.status, row.differenceMinor]),
    [['matched', '0']],
  );
  db.close();
});
