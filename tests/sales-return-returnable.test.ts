import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { createBank, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { seedIdentityActor, openIdentityTestDb } from './helpers/identity-actor-context.ts';
import { getReturnableSale } from '../src/sales-returns/returnable.ts';
import { createSalesReturn } from '../src/sales-returns/service.ts';
import { reverseSalesReturn } from '../src/sales-returns/reversal.ts';

const policy = { allowNegativeStock: false };
function saleFixture(qty = 2.5) {
  const db = new DatabaseSync(':memory:'); applyMigrations(db);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'),(2,'cabang','CBG')");
  db.exec("INSERT INTO items(id,sku,name,price) VALUES (1,'A','Item A',12000)");
  const owner = testActor(['inventory.purchase.create','payment.bank.manage','sale.create'], { id: 'owner', deviceId: 'dev', sessionId: 'owner-session' });
  const ownerContext = postingActorContext(db, owner, 1);
  postPurchase(db, { itemId: 1, locationId: 1, qty: 10, unitCost: 8000, actor: owner, actorContext: ownerContext, settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'dev', idempotencyKey: 'buy-1' });
  const session = openDrawerSession(db, { locationId: 1, cashierId: owner.id, openingFloat: 100000, deviceId: 'dev', idempotencyKey: 'open-1' });
  createBank(db, { name: 'Bank', kind: 'bank', actor: owner });
  const sale = postSaleDocument(db, { locationId: 1, cashSessionId: session.sessionId, actor: owner, actorContext: ownerContext, deviceId: 'dev', idempotencyKey: 'sale-1', lines: [{ itemId: 1, qty, unitPrice: 12000 }], payments: [{ channelCode: 'cash', amount: 12000 * qty }] }, policy);
  return { db, owner, ownerContext, session, sale, saleMovementId: sale.movementIds[0], cashAllocationId: Number((db.prepare("SELECT id FROM payment_allocations WHERE sale_ref=? AND channel_code='cash'").get(sale.refId) as {id:number}).id) };
}

test('returnable read model exposes exact fixed-scale quantities and redacts cost without changing eligibility truth', () => {
  const { db, ownerContext, sale, saleMovementId } = saleFixture();
  const ownerRead = getReturnableSale(db, { referenceSaleRef: sale.refId }, ownerContext);
  assert.equal(ownerRead.sale.eligibility.status, 'eligible');
  assert.equal(ownerRead.lines[0].originalMovementId, saleMovementId);
  assert.equal(ownerRead.lines[0].originalQtyText, '2.500000');
  assert.equal(ownerRead.lines[0].remainingQty, '2.500000');
  assert.equal(ownerRead.lines[0].unitPriceText, '12000.00');
  assert.equal(ownerRead.lines[0].discountPercentText, '0.000000');
  assert.equal(ownerRead.lines[0].unitCostText, '8000');

  const cashier = seedIdentityActor(db, { userId: 'cashier-read', roleKey: 'cashier', deviceType: 'counter', locationId: 1 });
  const cashierRead = getReturnableSale(db, { referenceSaleRef: sale.refId }, cashier);
  assert.equal(cashierRead.lines[0].unitCostText, null);
  assert.equal(cashierRead.lines[0].eligibility.status, 'eligible');
});

test('remaining quantity derives only from original movement and active immutable returns, with reversal restoring availability', () => {
  const { db, ownerContext, session, sale, saleMovementId, cashAllocationId } = saleFixture();
  const created = createSalesReturn(db, { idempotencyKey: 'rr-1', receiptMode: 'anchored', referenceSaleRef: sale.refId, locationId: 1, cashSessionId: session.sessionId, reasonCategory: 'other', reasonNote: 'test', lines: [{ originalMovementId: saleMovementId, qty: '1.250000', condition: 'sellable' }], refund: { channelCode: 'cash', originalPaymentAllocationId: cashAllocationId } }, policy, ownerContext);
  let read = getReturnableSale(db, { referenceSaleRef: sale.refId }, ownerContext);
  assert.equal(read.lines[0].returnedQty, '1.250000'); assert.equal(read.lines[0].remainingQty, '1.250000');
  reverseSalesReturn(db, created.returnId, { idempotencyKey: 'rr-rv', reason: 'salah' }, policy, ownerContext);
  read = getReturnableSale(db, { referenceSaleRef: sale.refId }, ownerContext);
  assert.equal(read.lines[0].returnedQty, '0.000000'); assert.equal(read.lines[0].remainingQty, '2.500000');
});

test('tax evidence financed evidence and cross-location reads fail closed without enumeration', () => {
  const { db, ownerContext, sale } = saleFixture(1);
  const journal = db.prepare("SELECT id FROM accounting_journal_entries WHERE source_type='sale' AND source_id=?").get(`sale:${sale.refId}`) as { id: string };
  const tax = db.prepare("SELECT id FROM accounting_accounts WHERE code='2100'").get() as { id: number };
  const maxLine = db.prepare('SELECT COALESCE(MAX(line_no),0) AS lineNo FROM accounting_journal_lines WHERE journal_id=?').get(journal.id) as { lineNo: number };
  db.prepare("INSERT INTO accounting_journal_lines(journal_id,line_no,account_id,account_slot_snapshot,account_code_snapshot,account_name_snapshot,normal_balance_snapshot,credit_minor,location_id,tax_rule) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(journal.id, maxLine.lineNo + 1, tax.id, 'sale.tax', '2100', 'PPN Keluaran', 'credit', 1, 1, 'inclusive');
  assert.equal(getReturnableSale(db, { referenceSaleRef: sale.refId }, ownerContext).sale.eligibility.reasons.includes('unsupported_taxed_sale'), true);
  assert.throws(() => getReturnableSale(db, { referenceSaleRef: sale.refId }, seedIdentityActor(db, { userId: 'branch-user', roleKey: 'cashier', deviceType: 'counter', locationId: 2, locationScopeMode: 'selected', locationScopes: [2] })), /sale not found/);
  assert.throws(() => getReturnableSale(db, { referenceSaleRef: '999/JL/UTM/1226' }, ownerContext), /sale not found/);
});
