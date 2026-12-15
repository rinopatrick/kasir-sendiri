import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postAdjust, postPurchase, postReversal, postSale, postTransfer, type Actor, type PostingPolicy } from '../src/posting.ts';
import { openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { createSalesReturn } from '../src/sales-returns/service.ts';
import { reverseSalesReturn } from '../src/sales-returns/reversal.ts';
import { getReturnableSale } from '../src/sales-returns/returnable.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { activateOpnameSession, approveOpnameReview, createOpnameSession, submitOpnameCount, submitOpnameReview } from '../src/opname/session-service.ts';
import { postOpnameSession } from '../src/opname/posting-service.ts';
import { insertExactInventoryMovement } from '../src/opname/stock.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';

const policy: PostingPolicy = { allowNegativeStock: false };
const SCALE = 1_000_000n;

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'),(2,'cabang','CBG')");
  db.exec("INSERT INTO items(id,sku,name,price) VALUES (1,'AUDIT-1','audit item',12000)");
  return db;
}

function actors(db: DatabaseSync): { owner: Actor; ownerContext: ActorContext; seller: Actor; sellerContext: ActorContext } {
  const owner = testActor(['inventory.purchase.create', 'inventory.transfer.create', 'sale.create'], { id: 'audit-owner', deviceId: 'audit-dev', sessionId: 'audit-owner-session' });
  const seller = testActor(['sale.create'], { id: 'audit-cashier', deviceId: 'audit-dev', sessionId: 'audit-cashier-session' });
  return { owner, ownerContext: postingActorContext(db, owner, 1), seller, sellerContext: postingActorContext(db, seller, 1) };
}

function bigintValue(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error(`expected sqlite integer, got ${String(value)}`);
}

function exactStock(db: DatabaseSync, itemId: number, locationId: number): bigint {
  const statement = db.prepare('SELECT qty_scaled FROM movement_stock_exact WHERE item_id = ? AND location_id = ?');
  statement.setReadBigInts(true);
  const row = statement.get(itemId, locationId) as { qty_scaled: bigint | number | null } | undefined;
  return row?.qty_scaled == null ? 0n : bigintValue(row.qty_scaled);
}

function independentLedgerTotals(db: DatabaseSync): Map<string, bigint> {
  const statement = db.prepare('SELECT id, qty_scaled, from_loc, to_loc FROM movements ORDER BY id');
  statement.setReadBigInts(true);
  const rows = statement.all() as Array<{ qty_scaled: bigint | number | null; from_loc: number | null; to_loc: number | null }>;
  const totals = new Map<string, bigint>();
  for (const row of rows) {
    assert.notEqual(row.qty_scaled, null, 'audit-generated movement must carry exact qty_scaled evidence');
    const qty = bigintValue(row.qty_scaled);
    const locationId = qty < 0n ? row.from_loc : row.to_loc;
    assert.notEqual(locationId, null, 'signed movement must expose its affected location');
    const key = locationId as number;
    totals.set(String(key), (totals.get(String(key)) ?? 0n) + qty);
  }
  return totals;
}

function assertLedgerReconciles(db: DatabaseSync, expected: Record<number, bigint>): void {
  const independent = independentLedgerTotals(db);
  for (const [locationText, qty] of independent) assert.equal(exactStock(db, 1, Number(locationText)), qty, 'current exact qty must equal opening zero plus signed ledger sum');
  for (const [locationId, qty] of Object.entries(expected)) assert.equal(exactStock(db, 1, Number(locationId)), qty, 'worked-example stock quantity mismatch');
  const projection = db.prepare('SELECT location_id, qty FROM stock_balance_projection WHERE item_id = 1 ORDER BY location_id').all() as Array<{ location_id: number; qty: number }>;
  assert.deepEqual(projection.map((row) => [row.location_id, Math.round(row.qty * Number(SCALE))]), Object.entries(expected).map(([location, qty]) => [Number(location), Number(qty)]).sort((a, b) => a[0] - b[0]), 'ordinary small-unit projection must agree with exact ledger');
  assert.throws(() => db.prepare('UPDATE movements SET qty_scaled = 0').run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM movements').run(), /immutable/i);
}

function purchase(db: DatabaseSync, owner: Actor, ownerContext: ActorContext, qty: number, key: string): void {
  postPurchase(db, {
    itemId: 1, locationId: 1, qty, unitCost: 8000, actor: owner, actorContext: ownerContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'audit-dev', idempotencyKey: key,
    exactInput: { qty: String(qty), unitCostMinor: '800000' },
  });
}

test('IA-1 ledger: purchase sale and transfer reconcile exactly to current stock and immutable evidence', () => {
  const db = openDb();
  const { owner, ownerContext, seller } = actors(db);
  purchase(db, owner, ownerContext, 10, 'ia1-purchase');
  postTransfer(db, {
    itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 2, actor: owner, actorContext: ownerContext,
    deviceId: 'audit-dev', idempotencyKey: 'ia1-transfer', exactInput: { qty: '2' },
  }, policy);
  postSale(db, {
    itemId: 1, locationId: 1, qty: 1.5, unitPrice: 12000, actor: seller, deviceId: 'audit-dev', idempotencyKey: 'ia1-sale', refId: 'ia1-sale-ref',
    exactInput: { qty: '1.5', unitPriceMinor: '1200000' },
  }, policy);
  assertLedgerReconciles(db, { 1: 6_500_000n, 2: 2_000_000n });
  db.close();
});

test('IA-2 oversell: exact sale and transfer overavailability fail closed without partial movement and replay does not duplicate transfer', () => {
  const db = openDb();
  const { owner, ownerContext, seller } = actors(db);
  purchase(db, owner, ownerContext, 1, 'ia2-purchase');
  const movementCount = () => Number((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count);
  const beforeSale = movementCount();
  assert.throws(() => postSale(db, {
    itemId: 1, locationId: 1, qty: 1.000001, unitPrice: 12000, actor: seller, deviceId: 'audit-dev', idempotencyKey: 'ia2-oversale', refId: 'ia2-oversale-ref',
    exactInput: { qty: '1.000001', unitPriceMinor: '1200000' },
  }, policy), /insufficient stock/);
  assert.equal(movementCount(), beforeSale);
  const beforeTransfer = movementCount();
  assert.throws(() => postTransfer(db, {
    itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 1.000001, actor: owner, actorContext: ownerContext,
    deviceId: 'audit-dev', idempotencyKey: 'ia2-overtransfer', exactInput: { qty: '1.000001' },
  }, policy), /insufficient stock/);
  assert.equal(movementCount(), beforeTransfer);
  const transferInput = {
    itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 0.5, actor: owner, actorContext: ownerContext,
    deviceId: 'audit-dev', idempotencyKey: 'ia2-transfer', exactInput: { qty: '0.5' },
  };
  const first = postTransfer(db, transferInput, policy);
  const replay = postTransfer(db, transferInput, policy);
  assert.deepEqual(replay, first);
  const transferRowCount = db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'transfer'").get() as { count: number };
  assert.equal(transferRowCount.count, 2);
  assertLedgerReconciles(db, { 1: 500_000n, 2: 500_000n });
  db.close();
});

function opnameFixture(): { db: DatabaseSync; owner: ActorContext; reviewer: ActorContext } {
  const db = openIdentityTestDb();
  db.exec
("INSERT INTO items(id, sku, name, price, unit) VALUES (1, 'IA-OP', 'opname audit item', 1000, 'pcs')");
  const owner = seedIdentityActor(db, { userId: 'ia-op-owner', roleKey: 'owner', locationId: 1 });
  const reviewer = seedIdentityActor(db, { userId: 'ia-op-reviewer', roleKey: 'owner', locationId: 1 });
  insertExactInventoryMovement(db, { type: 'purchase', itemId: 1, qtyExact: '10', fromLocationId: null, toLocationId: 1, unitCostMinor: '100', refId: 'ia-op-seed', idempotencyKey: 'ia-op-seed', actor: owner });
  return { db, owner, reviewer };
}

test('IA-3 opname: micro-unit variance posts exact adjustment with approval document journal reason and immutable audit trail', () => {
  const { db, owner, reviewer } = opnameFixture();
  const created = createOpnameSession(db, owner, { locationId: 1, countMode: 'blind', itemIds: [1], idempotencyKey: 'ia3-create' });
  const session = activateOpnameSession(db, owner, { sessionId: created.sessionId, expectedSessionVersion: created.version });
  const line = session.lines[0];
  submitOpnameCount(db, owner, { sessionId: session.sessionId, lineId: line.id, countedQty: '9.000001', idempotencyKey: 'ia3-count', expectedSessionVersion: session.version });
  const reviewed = submitOpnameReview(db, reviewer, { sessionId: session.sessionId, expectedSessionVersion: session.version, decisions: [{ lineId: line.id, action: 'accept', reasonCode: 'selisih_opname' }] });
  approveOpnameReview(db, reviewer, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version });
  let approvalRequired: unknown;
  try {
    postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'ia3-post', reason: 'audit opname posting' });
  } catch (error) { approvalRequired = error; }
  assert.equal((approvalRequired as { code?: string }).code, 'approval_required');
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM inventory_adjustments').get() as { count: number }).count), 0, 'unapproved opname must not write off stock');
  const approvalPayload = (approvalRequired as { details?: { approvalPayload?: Record<string, unknown> } }).details?.approvalPayload;
  assert.ok(approvalPayload);
  const request = requestApproval(db, owner, { actionType: 'inventory.opname.post', payload: approvalPayload, reason: 'audit opname approval' });
  const decision = decideApproval(db, reviewer, request.id, 'approve', 'setuju audit');
  const posted = postOpnameSession(db, owner, { sessionId: session.sessionId, expectedSessionVersion: reviewed.version + 1, idempotencyKey: 'ia3-post', reason: 'audit opname posting', approval: { approvalId: request.id, code: decision.code ?? '' } });
  assert.equal(posted.adjustments.length, 1);
  const adjustment = db.prepare('SELECT * FROM inventory_adjustments WHERE id = ?').get(posted.adjustments[0].adjustmentId) as Record<string, unknown>;
  assert.equal(bigintValue(adjustment.qty_scaled), -999_999n);
  assert.equal(String(adjustment.reason_code), 'selisih_opname');
  assert.equal(String(adjustment.approval_id), request.id);
  assert.equal(Number(adjustment.movement_id), posted.adjustments[0].movementId);
  assert.equal(String(adjustment.journal_id), posted.adjustments[0].journalId);
  const movement = db.prepare('SELECT qty_scaled, unit_cost_minor, from_loc, to_loc, note FROM movements WHERE id = ?').get(posted.adjustments[0].movementId) as Record<string, unknown>;
  assert.equal(bigintValue(movement.qty_scaled), -999_999n);
  assert.equal(bigintValue(movement.unit_cost_minor), 100n);
  assert.equal(Number(movement.from_loc), 1);
  assert.equal(movement.to_loc, null);
  assert.equal(exactStock(db, 1, 1), 9_000_001n);
  assert.throws(() => db.prepare('UPDATE inventory_adjustments SET qty_scaled = 0 WHERE id = ?').run(posted.adjustments[0].adjustmentId), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM inventory_adjustments WHERE id = ?').run(posted.adjustments[0].adjustmentId), /immutable/i);
  db.close();
});

test('IA-4 transfer: instant paired rows conserve global stock exactly; rejection leaves no in-transit or partial residue', () => {
  const db = openDb();
  const { owner, ownerContext } = actors(db);
  purchase(db, owner, ownerContext, 1, 'ia4-purchase');
  const result = postTransfer(db, {
    itemId: 1, fromLocationId: 1, toLocationId: 2, qty: 0.000001, actor: owner, actorContext: ownerContext,
    deviceId: 'audit-dev', idempotencyKey: 'ia4-transfer', exactInput: { qty: '0.000001' },
  }, policy);
  const rows = db.prepare('SELECT qty_scaled, from_loc, to_loc FROM movements WHERE id IN (?,?) ORDER BY qty_scaled').all(result.movementIds[0], result.movementIds[1]) as Array<Record<string, unknown>>;
  assert.equal(rows.length, 2);
  assert.equal(bigintValue(rows[0].qty_scaled), -1n);
  assert.equal(bigintValue(rows[1].qty_scaled), 1n);
  assert.equal(bigintValue(rows[0].qty_scaled) + bigintValue(rows[1].qty_scaled), 0n, 'transfer pair cannot create or destroy units');
  assert.equal(exactStock(db, 1, 1), 999_999n);
  assert.equal(exactStock(db, 1, 2), 1n);
  const countBefore = Number((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count);
  assert.throws(() => postTransfer(db, {
    itemId: 1, fromLocationId: 2, toLocationId: 1, qty: 0.000002, actor: owner, actorContext: ownerContext,
    deviceId: 'audit-dev', idempotencyKey: 'ia4-short', exactInput: { qty: '0.000002' },
  }, policy), /insufficient stock/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS count FROM movements').get() as { count: number }).count), countBefore, 'failed transfer leaves neither outbound nor inbound half');
  assert.equal(exactStock(db, 1, 2), 1n);
  db.close();
});

test('IA-5 refund reversal: sellable return restocks exact micro-unit and whole reversal removes exactly that restock without leakage', () => {
  const db = openDb();
  const { owner, ownerContext } = actors(db);
  purchase(db, owner, ownerContext, 10, 'ia5-purchase');
  const drawer = openDrawerSession(db, { locationId: 1, cashierId: owner.id, openingFloat: 100000, deviceId: 'audit-dev', idempotencyKey: 'ia5-drawer' });
  const sale = postSaleDocument(db, {
    locationId: 1, cashSessionId: drawer.sessionId, actor: owner, actorContext: ownerContext, deviceId: 'audit-dev', idempotencyKey: 'ia5-sale',
    lines: [{ itemId: 1, qty: 1, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 12000 }],
    exactInput: { lines: [{ itemId: 1, qty: '1', unitPriceMinor: '1200000', discountPercent: '0' }], payments: [{ channelCode: 'cash', amountMinor: '1200000' }] },
  }, policy);
  const saleMovementId = sale.movementIds[0];
  const cashAllocationId = Number((db.prepare("SELECT id FROM payment_allocations WHERE sale_ref = ? AND channel_code = 'cash'").get(sale.refId) as { id: number }).id);
  const afterSale = exactStock(db, 1, 1);
  const returned = createSalesReturn(db, {
    idempotencyKey: 'ia5-return', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, cashSessionId: drawer.sessionId,
    reasonCategory: 'customer_changed_mind', reasonNote: 'audit exact restock',
    lines: [{ originalMovementId: saleMovementId, qty: '0.000001', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  }, policy, ownerContext);
  const restock = db.prepare("SELECT qty_scaled, to_loc FROM movements WHERE note LIKE 'sales_return:%'").get() as Record<string, unknown>;
  assert.equal(bigintValue(restock.qty_scaled), 1n);
  assert.equal(Number(restock.to_loc), 1);
  assert.equal(exactStock(db, 1, 1), afterSale + 1n, 'returned micro-unit must be restocked exactly');
  assert.throws(() => createSalesReturn(db, {
    idempotencyKey: 'ia5-overreturn', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, cashSessionId: drawer.sessionId,
    reasonCategory: 'customer_changed_mind', reasonNote: 'overreturn probe',
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId },
  }, policy, ownerContext), /return_qty_exceeded/, '0.000001 already returned plus 1.000000 exceeds original 1');
  const reversal = reverseSalesReturn(db, returned.returnId, { idempotencyKey: 'ia5-return-reversal', reason: 'audit reversal' }, policy, ownerContext);
  assert.equal(reversal.inventoryReversalMovementIds.length, 1);
  const reversalMovement = db.prepare('SELECT qty_scaled, from_loc, reversal_of FROM movements WHERE id = ?').get(reversal.inventoryReversalMovementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(reversalMovement.qty_scaled), -1n);
  assert.equal(Number(reversalMovement.from_loc), 1);
  assert.equal(exactStock(db, 1, 1), afterSale, 'return reversal must remove exactly the earlier restock, no more and no less');
  db.close();
});

test('IA-5B void reversal: reversing an exact sale restores exactly the sold micro-unit and cannot double-restore', () => {
  const db = openDb();
  const { owner, ownerContext, seller } = actors(db);
  purchase(db, owner, ownerContext, 1, 'ia5b-purchase');
  postSale(db, {
    itemId: 1, locationId: 1, qty: 0.000001, unitPrice: 12000, actor: seller, deviceId: 'audit-dev', idempotencyKey: 'ia5b-sale', refId: 'ia5b-sale-ref',
    exactInput: { qty: '0.000001', unitPriceMinor: '1200000' },
  }, policy);
  assert.equal(exactStock(db, 1, 1), 999_999n);
  const reverser = testActor(['inventory.reversal.create'], { id: 'ia5b-reverser', deviceId: 'audit-dev', sessionId: 'ia5b-reverser-session' });
  const reverserContext = postingActorContext(db, reverser, 1);
  const reversal = postReversal(db, {
    refId: 'ia5b-sale-ref', actor: reverser, actorContext: reverserContext, deviceId: 'audit-dev', idempotencyKeyPrefix: 'ia5b-void', note: 'audit void sale',
  }, policy);
  assert.equal(reversal.movementIds.length, 1);
  const reversalMovement = db.prepare('SELECT qty_scaled, to_loc, reversal_of FROM movements WHERE id = ?').get(reversal.movementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(reversalMovement.qty_scaled), 1n);
  assert.equal(Number(reversalMovement.to_loc), 1);
  assert.equal(exactStock(db, 1, 1), 1_000_000n, 'void reversal must restore exactly the sold micro-unit');
  const replay = postReversal(db, {
    refId: 'ia5b-sale-ref', actor: reverser, actorContext: reverserContext, deviceId: 'audit-dev', idempotencyKeyPrefix: 'ia5b-void', note: 'audit void sale',
  }, policy);
  assert.deepEqual(replay, reversal);
  assert.throws(() => postReversal(db, {
    refId: 'ia5b-sale-ref', actor: reverser, actorContext: reverserContext, deviceId: 'audit-dev', idempotencyKeyPrefix: 'ia5b-void-second', note: 'double restore probe',
  }, policy), /already reversed/);
  assert.equal(Number((db.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'reversal'").get() as { count: number }).count), 1, 'same-key replay or second-key duplicate must not restore stock twice');
  assert.equal(exactStock(db, 1, 1), 1_000_000n);
  db.close();
});

test('IA-6 exact-money retirement probe: opname and refund inventory paths use EM10 exact columns', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'inventory-audit-em10', 'inventory-audit', 8100);
  const activation = activateEm9(db, 'inventory-audit-em10', 'inventory-audit', 8103, chain.em8ReportHash);
  retireEm10(db, 'inventory-audit-em10', 'inventory-audit', 8104, activation.checksum);
  const actor: ActorContext = {
    userId: 'em0-owner', username: 'em0-owner', displayName: 'EM0 Fixture Owner', sessionId: 'em0-rehearsal-session', deviceId: 'em0-device',
    deviceType: 'backoffice', locationId: null, roles: [], isRemote: false, authVersion: 1, credentialKind: 'password',
  };
  const movementId = insertExactInventoryMovement(db, {
    type: 'adjust', itemId: 1, qtyExact: '-0.000001', fromLocationId: 1, toLocationId: null, unitCostMinor: '100', refId: 'em10-opname-adjust', idempotencyKey: 'em10-opname-adjust', actor,
  });
  const movement = db.prepare('SELECT qty_scaled, unit_cost_minor FROM movements WHERE id = ?').get(movementId) as Record<string, unknown>;
  assert.equal(bigintValue(movement.qty_scaled), -1n, 'opname adjustment must write exact scale-6 quantity evidence');
  assert.equal(bigintValue(movement.unit_cost_minor), 100n, 'opname adjustment must write exact minor-unit cost evidence');
  db.prepare("INSERT OR REPLACE INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES ('em0-owner', 'sales_return.read', 'allow', 'EM10 audit probe', 'em0-owner')").run();
  const readModel = getReturnableSale(db, { referenceSaleRef: 'em0-sale-1' }, actor);
  assert.equal(readModel.sale.totalMinor, '10000000');
  assert.equal(readModel.sale.totalPaidMinor, '10000000');
  assert.equal(readModel.sale.changeMinor, '0');
  assert.deepEqual(readModel.sale.payments.map((payment) => payment.amountMinor), ['6000000', '4000000']);
  assert.deepEqual(readModel.lines.map((line) => line.originalQtyText), ['1.250000', '1.000000']);

  for (const permission of ['sales_return.create', 'sales_return.reverse', 'sales_return.refund.cash']) {
    db.prepare("INSERT OR REPLACE INTO auth_user_permission_overrides(user_id, permission_key, effect, reason, created_by) VALUES (?, ?, 'allow', 'EM10 audit probe', 'em0-owner')").run('em0-owner', permission);
  }
  const postingActor: Actor = { id: 'em0-owner', permissions: ['inventory.purchase.create', 'sale.create'], deviceId: 'em0-device', sessionId: 'em0-rehearsal-session' };
  postPurchase(db, {
    itemId: 1, locationId: 1, qty: 0.01, unitCost: 9000, actor: postingActor, actorContext: actor,
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'em0-device', idempotencyKey: 'em10-purchase',
    exactInput: { qty: '0.010000', unitCostMinor: '900000' },
  });
  postingActor.permissions.push('inventory.adjust.create');
  assert.throws(() => postAdjust(db, {
    itemId: 1, locationId: 1, qty: 0.001, unitCost: 9000, actor: postingActor, actorContext: actor,
    deviceId: 'em0-device', idempotencyKey: 'em10-adjust-conflict', note: 'conflicting exact probe',
    exactInput: { qty: '0.002000', unitCostMinor: '900000' },
  }, policy), /legacy and exact adjust inputs conflict/, 'exact adjustment input must be authoritative, not decorative');
  const adjustment = postAdjust(db, {
    itemId: 1, locationId: 1, qty: 0.001, unitCost: 9000, actor: postingActor, actorContext: actor,
    deviceId: 'em0-device', idempotencyKey: 'em10-adjust-positive', note: 'exact adjustment probe',
    exactInput: { qty: '0.001000', unitCostMinor: '900000' },
  }, policy);
  const adjustmentRow = db.prepare('SELECT qty_scaled, unit_cost_minor FROM movements WHERE id = ?').get(adjustment.movementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(adjustmentRow.qty_scaled), 1000n);
  assert.equal(bigintValue(adjustmentRow.unit_cost_minor), 900000n);
  const negativeAdjustment = postAdjust(db, {
    itemId: 1, locationId: 1, qty: -0.001, actor: postingActor, actorContext: actor,
    deviceId: 'em0-device', idempotencyKey: 'em10-adjust-negative', note: 'exact negative adjustment probe',
    exactInput: { qty: '-0.001000' },
  }, policy);
  const negativeRow = db.prepare('SELECT qty_scaled, unit_cost_minor FROM movements WHERE id = ?').get(negativeAdjustment.movementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(negativeRow.qty_scaled), -1000n);
  assert.equal(bigintValue(negativeRow.unit_cost_minor), 900000n);

  const sale = postSaleDocument(db, {
    locationId: 1, cashSessionId: 902, actor: postingActor, actorContext: actor, deviceId: 'em0-device', idempotencyKey: 'em10-sale',
    lines: [{ itemId: 1, qty: 0.001, unitPrice: 15000 }], payments: [{ channelCode: 'cash', amount: 15 }],
    exactInput: { lines: [{ itemId: 1, qty: '0.001000', unitPriceMinor: '1500000', discountPercent: '0' }], payments: [{ channelCode: 'cash', amountMinor: '1500' }] },
  }, policy);
  const returned = createSalesReturn(db, {
    idempotencyKey: 'em10-return', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, cashSessionId: 902,
    reasonCategory: 'customer_changed_mind', reasonNote: 'EM10 exact return probe',
    lines: [{ originalMovementId: sale.movementIds[0], qty: '0.001000', condition: 'sellable' }],
    refund: { channelCode: 'cash', originalPaymentAllocationId: sale.paymentAllocationIds[0] },
  }, policy, actor);
  assert.equal(returned.refundTotalMinor, '1500');
  const restock = db.prepare("SELECT qty_scaled, unit_cost_minor, to_loc FROM movements WHERE ref_id = ? AND type = 'adjust'").get(returned.refId) as Record<string, unknown>;
  assert.equal(bigintValue(restock.qty_scaled), 1000n, 'EM10 return restock must write exact scale-6 quantity');
  assert.equal(bigintValue(restock.unit_cost_minor), 900000n, 'EM10 return restock must write exact minor-unit cost');
  assert.equal(Number(restock.to_loc), 1);
  const reversal = reverseSalesReturn(db, returned.returnId, { idempotencyKey: 'em10-return-reversal', reason: 'EM10 reversal probe' }, policy, actor);
  assert.equal(reversal.inventoryReversalMovementIds.length, 1);
  const inverse = db.prepare('SELECT qty_scaled, unit_cost_minor, from_loc FROM movements WHERE id = ?').get(reversal.inventoryReversalMovementIds[0]) as Record<string, unknown>;
  assert.equal(bigintValue(inverse.qty_scaled), -1000n, 'EM10 return reversal must remove exactly the restocked quantity');
  assert.equal(bigintValue(inverse.unit_cost_minor), 900000n, 'EM10 return reversal must preserve exact minor-unit cost');
  assert.equal(Number(inverse.from_loc), 1);
  db.close();
});


interface RaceChildResult { code: number | null; stdout: string; stderr: string }
function runRaceChild(dbPath: string, worker: number, actorContextJson: string, cashSessionId: number): Promise<RaceChildResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['tests/helpers/inventory-oversell-race-child.ts', dbPath, String(worker), actorContextJson, String(cashSessionId)], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('IA-2R oversell race re-verification at HEAD: two real processes cannot both buy the last unit', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kasir-inventory-oversell-'));
  const dbPath = path.join(directory, 'shared.db');
  const setup = new DatabaseSync(dbPath);
  applyMigrations(setup);
  setup.exec("INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM')");
  setup.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'MP-LAST', 'last unit item', 1000)");
  const owner = testActor(['inventory.purchase.create'], { id: 'race-owner', deviceId: 'race-dev', sessionId: 'race-owner-session' });
  const ownerContext = postingActorContext(setup, owner, 1);
  postPurchase(setup, {
    itemId: 1, locationId: 1, qty: 1, unitCost: 500, actor: owner, actorContext: ownerContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'race-dev', idempotencyKey: 'race-initial-purchase',
    exactInput: { qty: '1', unitCostMinor: '50000' },
  });
  const cashierOne = testActor(['sale.create'], { id: 'race-cashier-1', deviceId: 'race-dev-1', sessionId: 'race-cashier-session-1' });
  const cashierTwo = testActor(['sale.create'], { id: 'race-cashier-2', deviceId: 'race-dev-2', sessionId: 'race-cashier-session-2' });
  const cashierOneContext = postingActorContext(setup, cashierOne, 1);
  const cashierTwoContext = postingActorContext(setup, cashierTwo, 1);
  const drawerOne = openDrawerSession(setup, { locationId: 1, cashierId: cashierOne.id, openingFloat: 0, deviceId: cashierOne.deviceId ?? 'race-dev-1', idempotencyKey: 'race-drawer-open-1' });
  const drawerTwo = openDrawerSession(setup, { locationId: 1, cashierId: cashierTwo.id, openingFloat: 0, deviceId: cashierTwo.deviceId ?? 'race-dev-2', idempotencyKey: 'race-drawer-open-2' });
  setup.close();
  const [first, second] = await Promise.all([
    runRaceChild(dbPath, 1, JSON.stringify(cashierOneContext), drawerOne.sessionId),
    runRaceChild(dbPath, 2, JSON.stringify(cashierTwoContext), drawerTwo.sessionId),
  ]);
  const results = [first, second];
  const successes = results.filter((result) => result.code === 0);
  const failures = results.filter((result) => result.code !== 0);
  assert.equal(successes.length, 1, `expected exactly one winning sale; stdout=${first.stdout}|${second.stdout} stderr=${first.stderr}|${second.stderr}`);
  assert.equal(failures.length, 1);
  assert.match(failures[0].stderr, /insufficient stock|cost unknown/, 'losing process must fail closed; error-order details are audit evidence, not a success condition');
  const verify = new DatabaseSync(dbPath, { readOnly: true });
  const saleCount = verify.prepare("SELECT COUNT(*) AS count FROM movements WHERE type = 'sale'").get() as { count: number };
  assert.equal(saleCount.count, 1, 'exactly one sale movement may commit for one physical unit');
  assert.equal(exactStock(verify, 1, 1), 0n, 'final exact stock is zero, never negative');
  verify.close();
  rmSync(directory, { recursive: true, force: true });
});
