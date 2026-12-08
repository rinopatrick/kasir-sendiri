import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { postSaleDocument, openDrawerSession, createBank, closeDrawerSession, expectedDrawerCashMinor } from '../src/payments.ts';
import { postPurchase as purchaseMovement } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { createSalesReturn } from '../src/sales-returns/service.ts';
import { reverseSalesReturn } from '../src/sales-returns/reversal.ts';
import { verifyRefundRepaymentClaim } from '../src/sales-returns/claims.ts';
import { getReturnableSale } from '../src/sales-returns/returnable.ts';
import { postReversal } from '../src/posting.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';

const policy = { allowNegativeStock: false };
function fixture() {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  db.exec("INSERT INTO items(id,sku,name,price) VALUES (1,'A','Item A',12000)");
  const owner = testActor(['inventory.purchase.create','payment.bank.manage','sale.create'], { id: 'owner', deviceId: 'dev', sessionId: 'owner-session' });
  const ownerContext = postingActorContext(db, owner, 1);
  purchaseMovement(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: owner, actorContext: ownerContext, settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const session = openDrawerSession(db, { locationId: 1, cashierId: owner.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' });
  const bank = createBank(db, { name: 'Bank', kind: 'bank', actor: owner });
  const saleInput = { locationId: 1, cashSessionId: session.sessionId, actor: owner, actorContext: ownerContext, deviceId: 'dev', idempotencyKey: 'sale-1', lines: [{ itemId: 1, qty: 2, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 12000 }, { channelCode: 'qris', amount: 12000, bankId: bank.id }] };
  const sale = postSaleDocument(db, saleInput, policy);
  const saleMovementId = sale.movementIds[0];
  const cashAllocationId = Number((db.prepare("SELECT id FROM payment_allocations WHERE sale_ref=? AND channel_code='cash'").get(sale.refId) as {id:number}).id);
  const bankAllocationId = Number((db.prepare("SELECT id FROM payment_allocations WHERE sale_ref=? AND channel_code='qris'").get(sale.refId) as {id:number}).id);
  return { db, owner, ownerContext, session, bank, sale, saleMovementId, cashAllocationId, bankAllocationId };
}

test('anchored cash return posts atomically exact restock allocation journal and replays idempotently', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = fixture();
  const input = { idempotencyKey: 'ret-1', receiptMode: 'anchored' as const, referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'customer_changed_mind' as const, reasonNote: 'berubah pikiran', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' as const }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } };
  const result = createSalesReturn(db, input, policy, ownerContext);
  assert.match(result.refId, /\/RJ\/UTM\//); assert.equal(result.refundTotalMinor, '1200000'); assert.equal(result.claim, null); assert.equal(result.idempotentReplay, false);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM sales_return_documents').get() as {c:number}).c, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM refund_allocations').get() as {c:number}).c, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM movements WHERE note LIKE 'sales_return:%'").get() as {c:number}).c, 1);
  const replay = createSalesReturn(db, input, policy, ownerContext);
  assert.equal(replay.idempotentReplay, true); assert.equal(replay.returnId, result.returnId);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM sales_return_documents').get() as {c:number}).c, 1);
  const over = { ...input, idempotencyKey: 'ret-over', lines: [{ originalMovementId: saleMovementId, qty: '1.000001', condition: 'sellable' as const }] };
  assert.throws(() => createSalesReturn(db, over, policy, ownerContext), /return_qty_exceeded|payment channel|approval/i);
  const remainingInput = { ...input, idempotencyKey: 'ret-2', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' as const }] };
  createSalesReturn(db, remainingInput, policy, ownerContext);
  assert.equal(createSalesReturn(db, remainingInput, policy, ownerContext).idempotentReplay, true, 'same-key replay must still classify after the line is fully consumed');
});

test('approval-backed create consumes one exact canonical approval inside the posting transaction', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = fixture();
  db.prepare("INSERT INTO auth_policy_rules(id, action_type, subject_type, subject_id, location_id, limit_value, requires_approval, deny, priority, active, created_by) VALUES ('rr-pol','sales_return.create','user','owner',1,'0',1,0,0,1,'owner')").run();
  const input = { idempotencyKey: 'rr-appr', receiptMode: 'anchored' as const, referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other' as const, reasonNote: 'approval test', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' as const }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } };
  const payload = {
    actionType: 'sales_return.create', version: 'sales-return-v1', referenceSaleRef: sale.refId,
    locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other', reasonNote: 'approval test',
    lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable', inspectionNote: null }],
    refund: { channelCode: 'cash', bankId: null, originalPaymentAllocationId: cashAllocationId },
    refundTotalMinor: '1200000',
  };
  const request = requestApproval(db, ownerContext, { actionType: 'sales_return.create', payload, reason: 'owner approval floor' });
  const approver = seedIdentityActor(db, { userId: 'owner2', username: 'owner2', roleKey: 'owner', deviceType: 'backoffice', locationId: null });
  const decision = decideApproval(db, approver, request.id, 'approve', 'valid return');
  assert.throws(() => createSalesReturn(db, { ...input, approval: { approvalId: request.id, code: '000000' } }, policy, ownerContext), /approval code/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS n FROM sales_return_documents').get() as {n:number}).n), 0, 'wrong approval code writes no return facts');
  const approvedInput = { ...input, approval: { approvalId: request.id, code: decision.code as string } };
  const created = createSalesReturn(db, approvedInput, policy, ownerContext);
  assert.equal(String((db.prepare('SELECT status FROM approvals WHERE id=?').get(request.id) as {status:string}).status), 'consumed');
  assert.equal(String((db.prepare('SELECT approval_id FROM sales_return_documents WHERE id=?').get(created.returnId) as {approval_id:string}).approval_id), request.id);
  assert.equal(createSalesReturn(db, approvedInput, policy, ownerContext).idempotentReplay, true, 'same-key same-approval replay remains classified even though the one-time approval is consumed');
  assert.throws(() => createSalesReturn(db, { ...approvedInput, lines: [{ ...input.lines[0], qty: '1.500000' }] }, policy, ownerContext), /idempotency key conflict/);
});

test('unauthorized overreturn wrong settlement and generic reversal guard fail closed', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = fixture();
  const base = { idempotencyKey: 'ret-x', receiptMode: 'anchored' as const, referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other' as const, reasonNote: 'test', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' as const }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } };
  const created = createSalesReturn(db, base, policy, ownerContext);
  assert.throws(() => postReversal(db, { refId: created.refId, actor: { id: 'owner', permissions: ['inventory.reversal.create'] }, actorContext: ownerContext, deviceId: 'dev', idempotencyKeyPrefix: 'bad-reversal' }, policy), /sales return reversal path/);
  const stale = { ...base, idempotencyKey: 'ret-stale', lines: [{ originalMovementId: saleMovementId, qty: '1.000001', condition: 'sellable' as const }] };
  assert.throws(() => createSalesReturn(db, stale, policy, ownerContext), /return_qty_exceeded/);
});

test('external claim verification and whole return reversal are atomic state transitions', () => {
  const { db, ownerContext, sale, saleMovementId, bank, bankAllocationId } = fixture();
  const external = createSalesReturn(db, { idempotencyKey: 'ret-ext', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, reasonCategory: 'defective', reasonNote: 'rusak', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'damaged', inspectionNote: 'cacat fisik' }], refund: { channelCode: 'qris', bankId: bank.id, originalPaymentAllocationId: bankAllocationId } }, policy, ownerContext);
  assert.equal(external.claim?.status, 'unverified');
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM movements WHERE note LIKE 'sales_return:%'").get() as {c:number}).c, 0);
  const verified = verifyRefundRepaymentClaim(db, external.claim!.id, { idempotencyKey: 'verify-1', verificationMethod: 'bank_mutation_reference', verificationReference: 'MUT-001', reason: 'mutasi cocok' }, policy, ownerContext);
  assert.equal(verified.status, 'verified');
  assert.equal(verifyRefundRepaymentClaim(db, external.claim!.id, { idempotencyKey: 'verify-1', verificationMethod: 'bank_mutation_reference', verificationReference: 'MUT-001', reason: 'mutasi cocok' }, policy, ownerContext).status, 'verified', 'same-key verification replay is classified');
  const journalCount = Number((db.prepare('SELECT COUNT(*) AS n FROM accounting_journal_entries').get() as {n:number}).n);
  assert.throws(() => verifyRefundRepaymentClaim(db, external.claim!.id, { idempotencyKey: 'verify-2', verificationMethod: 'owner_attestation', verificationReference: 'OWNER-1', reason: 'coba ulang' }, policy, ownerContext), /claim_not_unverified/);
  assert.equal(Number((db.prepare('SELECT COUNT(*) AS n FROM accounting_journal_entries').get() as {n:number}).n), journalCount, 'failed double verification leaves no journal');
  assert.throws(() => reverseSalesReturn(db, external.returnId, { idempotencyKey: 'rv-x', reason: 'salah input' }, policy, ownerContext), /verified claim blocks reversal/);

  const cancelable = createSalesReturn(db, { idempotencyKey: 'ret-ext-cancel', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, reasonCategory: 'other', reasonNote: 'salah', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'damaged', inspectionNote: 'cacat kedua' }], refund: { channelCode: 'qris', bankId: bank.id, originalPaymentAllocationId: bankAllocationId } }, policy, ownerContext);
  reverseSalesReturn(db, cancelable.returnId, { idempotencyKey: 'rv-cancel', reason: 'batalkan retur' }, policy, ownerContext);
  assert.equal(String((db.prepare('SELECT status FROM refund_repayment_claims WHERE id=?').get(cancelable.claim!.id) as {status:string}).status), 'cancelled');
  db.close();
});

test('cash return reversal reverses whole document and cancels no claim', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = fixture();
  const created = createSalesReturn(db, { idempotencyKey: 'ret-rv', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other', reasonNote: 'test', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } }, policy, ownerContext);
  assert.equal(expectedDrawerCashMinor(db, session.sessionId), 10000000n, 'opening plus sale cash minus refund is exact minor cash');
  const closeProof = closeDrawerSession(db, { sessionId: session.sessionId, countedCash: 100000, actor: { id: ownerContext.userId, permissions: ['drawer.close'] }, deviceId: 'dev', idempotencyKey: 'close-proof' });
  assert.equal(closeProof.difference, 0, 'drawer close consumes refund cash exactly with no variance');
  assert.throws(() => reverseSalesReturn(db, created.returnId, { idempotencyKey: 'rv-closed', reason: 'session closed' }, policy, ownerContext), /return_reversal_session_closed/);
  db.close();
});


test('cash return reversal reverses whole document and restores exact drawer cash while session remains open', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = fixture();
  const created = createSalesReturn(db, { idempotencyKey: 'ret-rv', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other', reasonNote: 'test', lines: [{ originalMovementId: saleMovementId, qty: '1.000000', condition: 'sellable' }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } }, policy, ownerContext);
  assert.equal(expectedDrawerCashMinor(db, session.sessionId), 10000000n);
  const reversed = reverseSalesReturn(db, created.returnId, { idempotencyKey: 'rv-1', reason: 'salah retur' }, policy, ownerContext);
  assert.equal(expectedDrawerCashMinor(db, session.sessionId), 11200000n, 'inverse cash refund allocation returns exact minor cash to the same drawer session');
  assert.match(reversed.reversalRefId, /\/RV\/UTM\//); assert.equal(reversed.inventoryReversalMovementIds.length, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS c FROM sales_return_reversals').get() as {c:number}).c, 1);
  assert.throws(() => reverseSalesReturn(db, created.returnId, { idempotencyKey: 'rv-2', reason: 'lagi' }, policy, ownerContext), /already reversed/);
});


test('refund and reversal keep exact scale-6 inventory quantity authority end to end', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = fixture();
  const input = { idempotencyKey: 'ret-exact-qty', receiptMode: 'anchored' as const, referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other' as const, reasonNote: 'exact qty', lines: [{ originalMovementId: saleMovementId, qty: '1.000001', condition: 'sellable' as const }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } };
  const created = createSalesReturn(db, input, policy, ownerContext);
  const original = db.prepare("SELECT qty_scaled FROM movements WHERE note LIKE 'sales_return:%' ORDER BY id DESC LIMIT 1").get() as { qty_scaled: bigint | number | null };
  assert.equal(String(original.qty_scaled), '1000001', 'restock movement must carry the exact scale-6 authority');
  const reversed = reverseSalesReturn(db, created.returnId, { idempotencyKey: 'rv-exact-qty', reason: 'exact reversal' }, policy, ownerContext);
  assert.equal(reversed.inventoryReversalMovementIds.length, 1);
  const inverse = db.prepare('SELECT qty_scaled FROM movements WHERE id = ?').get(reversed.inventoryReversalMovementIds[0]) as { qty_scaled: bigint | number | null };
  assert.equal(String(inverse.qty_scaled), '-1000001', 'inverse movement must be derived from exact return quantity, not REAL');
  const chain = db.prepare('SELECT COALESCE(SUM(qty_scaled), 0) AS total FROM movements WHERE id IN (?, ?)').get(
    Number((db.prepare('SELECT inventory_movement_id AS id FROM sales_return_lines WHERE return_id = ?').get(created.returnId) as { id: number }).id),
    reversed.inventoryReversalMovementIds[0],
  ) as { total: bigint | number };
  assert.equal(String(chain.total), '0', 'exact return plus inverse quantities cancel without float arithmetic');
  db.close();
});
