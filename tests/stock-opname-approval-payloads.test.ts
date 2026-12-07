import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { requestApproval } from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function actor(): { db: DatabaseSync; owner: ActorContext } {
  const db = openIdentityTestDb();
  return { db, owner: seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 }) };
}

function validOpnamePayload(): Record<string, unknown> {
  return {
    actionType: 'inventory.opname.post',
    sessionId: 'ops_123',
    documentNo: 'OPN/20260101/UTM/000001/0123456789abcdef',
    locationId: 1,
    sessionVersion: 3,
    reviewPayloadHash: 'a'.repeat(64),
    lineCount: 2,
    nonZeroAdjustmentCount: 1,
    totalAbsoluteVarianceMinor: '2500',
    reason: 'review opname gudang utama',
  };
}

function validAdjustmentCreatePayload(): Record<string, unknown> {
  return {
    actionType: 'inventory.adjustment.create',
    itemId: 1,
    locationId: 1,
    qtyExact: '-2.5',
    unitCostMinor: '125000',
    amountMinor: '312500',
    reasonCode: 'selisih_opname',
    note: 'selisih hitung fisik',
  };
}

function validAdjustmentReversePayload(): Record<string, unknown> {
  return {
    actionType: 'inventory.adjustment.reverse',
    adjustmentId: 'adj_123',
    documentNo: 'ADJ/20260101/UTM/000001/0123456789abcdef',
    movementId: 10,
    qtyExact: '2.5',
    unitCostMinor: '125000',
    amountMinor: '312500',
    reasonCode: 'koreksi_admin',
    note: 'membalik adjustment salah input',
  };
}

function request(db: DatabaseSync, owner: ActorContext, actionType: string, payload: Record<string, unknown>): void {
  requestApproval(db, owner, { actionType, payload, reason: 'uji approval' });
}

test('canonical validators accept exact opname and adjustment approval payloads', () => {
  const { db, owner } = actor();
  request(db, owner, 'inventory.opname.post', validOpnamePayload());
  request(db, owner, 'inventory.adjustment.create', validAdjustmentCreatePayload());
  request(db, owner, 'inventory.adjustment.reverse', validAdjustmentReversePayload());
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM approvals').get() as { count: number }).count, 3);
  db.close();
});

test('opname approval validator rejects unknown missing malformed and mutated exact fields', () => {
  const { db, owner } = actor();
  const cases: Array<[string, (payload: Record<string, unknown>) => void]> = [
    ['unknown key', (payload) => { payload.extra = true; }],
    ['missing hash', (payload) => { delete payload.reviewPayloadHash; }],
    ['wrong action', (payload) => { payload.actionType = 'inventory.adjustment.create'; }],
    ['malformed hash', (payload) => { payload.reviewPayloadHash = 'not-a-hash'; }],
    ['negative amount', (payload) => { payload.totalAbsoluteVarianceMinor = '-1'; }],
    ['raw numeric money', (payload) => { payload.totalAbsoluteVarianceMinor = 2500; }],
    ['wrong version type', (payload) => { payload.sessionVersion = '4'; }],
  ];
  for (const [label, mutate] of cases) {
    const payload = validOpnamePayload();
    mutate(payload);
    assert.throws(() => request(db, owner, 'inventory.opname.post', payload), TypeError, label);
  }
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM approvals').get() as { count: number }).count, 0);
  db.close();
});

test('adjustment validators reject malformed exact quantity money reason and note fields', () => {
  const { db, owner } = actor();
  const createCases: Array<(payload: Record<string, unknown>) => void> = [
    (payload) => { payload.qtyExact = '0'; },
    (payload) => { payload.qtyExact = '-0.0'; },
    (payload) => { payload.qtyExact = '1.0000001'; },
    (payload) => { payload.qtyExact = 2.5; },
    (payload) => { payload.amountMinor = '-1'; },
    (payload) => { payload.reasonCode = 'tidak_dikenal'; },
    (payload) => { payload.note = '   '; },
  ];
  for (const mutate of createCases) {
    const payload = validAdjustmentCreatePayload();
    mutate(payload);
    assert.throws(() => request(db, owner, 'inventory.adjustment.create', payload), TypeError);
  }
  const reverse = validAdjustmentReversePayload();
  reverse.movementId = 0;
  assert.throws(() => request(db, owner, 'inventory.adjustment.reverse', reverse), TypeError);
  db.close();
});
