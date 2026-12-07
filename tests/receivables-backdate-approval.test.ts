import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { postBusinessDocument } from '../src/accounting/journal-service.ts';
import { buildAdjustmentJournalLines } from '../src/accounting/posting-rules.ts';
import { buildReceivablePaymentJournalLines } from '../src/receivables/payment-journal.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { openDrawerSession } from '../src/payments.ts';
import { postReceivablePayment, receivablePaymentBackdateApprovalPayload, type PostReceivablePaymentInput } from '../src/receivables/receivable-service.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

function seedInvoice(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO customers(id,code,display_name,customer_type_id,customer_tier_id,source,created_by_user_id) VALUES('customer-1','C1','Customer','ctype-individual','ctier-umum','admin','user-counter');
    INSERT INTO accounting_counterparties(id,type,display_name,active,created_by) VALUES('customer-1','customer','Customer',1,'user-counter');
    INSERT INTO items(id,sku,name,price) VALUES(11,'SKU11','Item',1000);
    INSERT INTO accounting_journal_entries(id,journal_no,source_type,source_id,source_event_version,document_date,posting_rule_set_id,payload_hash,actor_user_id,actor_device_id,idempotency_key) VALUES('j-inv','J-INV','test','inv',1,'2026-01-05','rules-sale-v2','hash','user-counter','dev-counter','ik-inv');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES('sale-inv','sale-key-inv',1,1,0,0,0,'user-counter','dev-counter');
    INSERT INTO receivable_documents(id,document_no,customer_id,source_type,sale_ref,document_date,due_date,original_amount_minor,initial_outstanding_minor,origin_location_id,due_date_source,journal_id,actor_user_id,actor_device_id,idempotency_key) VALUES('inv-1','AR-1','customer-1','sale','sale-inv','2026-01-01','2099-01-01',1000000,1000000,1,'customer','j-inv','user-counter','dev-counter','recv-key-inv');
  `);
}
function fixture() {
  const db = openIdentityTestDb();
  const actor = seedIdentityActor(db, { userId: 'user-counter', roleKey: 'owner', deviceType: 'counter', locationId: 1, deviceId: 'dev-counter', sessionId: 'ses-counter' });
  const drawer = openDrawerSession(db, { locationId: 1, cashierId: actor.userId, openingFloat: 0, deviceId: actor.deviceId, idempotencyKey: `open-${Math.random()}` });
  seedInvoice(db);
  return { db, actor, drawer };
}
function paymentInput(drawerSessionId: number, key: string, overrides: Partial<PostReceivablePaymentInput> = {}): PostReceivablePaymentInput {
  return {
    customerId: 'customer-1', collectionContext: 'counter', locationId: 1, deviceId: 'dev-counter', cashSessionId: drawerSessionId,
    receivedAt: '2000-01-01', tenders: [{ channelCode: 'cash', grossMinor: 100000n, changeMinor: 0n }], allocations: [{ receivableId: 'inv-1', amountMinor: 100000n }], idempotencyKey: key, ...overrides,
  };
}
function policy(db: DatabaseSync, metric: 'backdate_days' | 'amount_minor', limit: string): void {
  db.prepare("INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by) VALUES(?,?, 'global',NULL,NULL,?, 'gt',?,1,0,0,1,'seed')").run(`rule-${metric}`, 'piutang.payment.backdate', metric, limit);
}
function approveBackdate(db: DatabaseSync, actor: ActorContext, input: PostReceivablePaymentInput, approverId = 'user-approver') {
  const payload = receivablePaymentBackdateApprovalPayload(input, actor.userId);
  const approval = requestApproval(db, actor, { actionType: 'piutang.payment.backdate', payload, reason: 'backdated collection verified' });
  const approver = seedIdentityActor(db, { userId: approverId, roleKey: 'owner', deviceType: 'backoffice', locationId: 1, deviceId: `dev-${approverId}`, sessionId: `ses-${approverId}` });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'verified');
  return { approval, code: decision.code!, payload };
}
function countPayments(db: DatabaseSync): number {
  return Number((db.prepare('SELECT COUNT(*) AS count FROM receivable_payment_documents').get() as { count: number }).count);
}

test('backdate approval rejects changed payment payload and consumes exactly once', () => {
  const { db, actor, drawer } = fixture();
  policy(db, 'backdate_days', '0');
  const input = paymentInput(drawer.sessionId, 'backdate-approved');
  const approved = approveBackdate(db, actor, input);
  const changed = paymentInput(drawer.sessionId, 'backdate-changed', {
    tenders: [{ channelCode: 'cash', grossMinor: 90000n, changeMinor: 0n }], allocations: [{ receivableId: 'inv-1', amountMinor: 90000n }], approvalId: approved.approval.id, approvalCode: approved.code,
  });
  assert.throws(() => postReceivablePayment(db, changed, actor), /approval payload mismatch/);
  assert.equal(countPayments(db), 0);

  const posted = postReceivablePayment(db, { ...input, approvalId: approved.approval.id, approvalCode: approved.code }, actor);
  assert.equal(posted.replay, false);
  assert.equal(countPayments(db), 1);
  const row = db.prepare('SELECT approval_id FROM receivable_payment_documents WHERE id = ?').get(posted.paymentId) as { approval_id: string };
  assert.equal(row.approval_id, approved.approval.id);
  const replayWithoutSecret = postReceivablePayment(db, { ...input, approvalId: approved.approval.id, approvalCode: '000000' }, actor);
  assert.equal(replayWithoutSecret.replay, true);
  assert.equal(replayWithoutSecret.paymentId, posted.paymentId);
  assert.throws(() => postReceivablePayment(db, input, actor), /idempotency key conflict/);

  assert.throws(() => postReceivablePayment(db, paymentInput(drawer.sessionId, 'backdate-reused', { approvalId: approved.approval.id, approvalCode: approved.code }), actor), /approval already consumed/);
  assert.equal(countPayments(db), 1);
});

test('approval consumption is bound to requester user session and device', () => {
  const { db, actor, drawer } = fixture();
  policy(db, 'backdate_days', '0');
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES('user-other','user-other','Other','active','x','all',1)").run();
  db.prepare("INSERT INTO auth_user_roles(user_id,role_id,assigned_by) SELECT 'user-other',id,'user-other' FROM auth_roles WHERE key='owner'").run();
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,is_remote,credential_kind,expires_at,idle_expires_at) VALUES('ses-other','user-other','dev-counter','token','csrf',1,0,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:30:00.000Z')").run();
  const other = { ...actor, userId: 'user-other', username: 'user-other', displayName: 'Other', sessionId: 'ses-other' };
  const input = paymentInput(drawer.sessionId, 'backdate-wrong-actor');
  const payloadForOther = receivablePaymentBackdateApprovalPayload(input, other.userId);
  const approval = requestApproval(db, actor, { actionType: 'piutang.payment.backdate', payload: payloadForOther, reason: 'binding probe' });
  const approver = seedIdentityActor(db, { userId: 'user-binding-approver', roleKey: 'owner', deviceType: 'backoffice', locationId: 1, deviceId: 'dev-binding-approver', sessionId: 'ses-binding-approver' });
  const decision = decideApproval(db, approver, approval.id, 'approve', 'verified');
  assert.throws(() => postReceivablePayment(db, { ...input, approvalId: approval.id, approvalCode: decision.code! }, other), /approval actor binding mismatch/);
  assert.equal(countPayments(db), 0);
});

test('amount threshold policy can require backdate approval without a hardcoded amount', () => {
  const { db, actor, drawer } = fixture();
  policy(db, 'amount_minor', '50000');
  const input = paymentInput(drawer.sessionId, 'backdate-amount-policy');
  assert.throws(() => postReceivablePayment(db, input, actor), /approval required/);
  const approved = approveBackdate(db, actor, input, 'user-amount-approver');
  const posted = postReceivablePayment(db, { ...input, approvalId: approved.approval.id, approvalCode: approved.code }, actor);
  const snapshot = JSON.parse(String((db.prepare('SELECT payment_policy_snapshot_json FROM receivable_payment_documents WHERE id=?').get(posted.paymentId) as { payment_policy_snapshot_json: string }).payment_policy_snapshot_json));
  assert.equal(snapshot.backdatePolicy.ruleId, 'rule-amount_minor');
  assert.equal(snapshot.backdatePolicy.maxBackdateDays, null);
});

test('narrow accounting backdate guard rejects other sources and receivable payloads without evidence', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: 1 });
  db.prepare("INSERT INTO items(id, sku, name, price) VALUES (11, 'SKU11', 'Item 11', 1000)").run();
  const lines = buildAdjustmentJournalLines({ itemId: 11, locationId: 1, amountMinor: 1000n, direction: 'negative', sourceLineId: 'adj-1' });
  const base = { sourceId: 'doc-1', sourceEventVersion: 1, documentDate: '2000-01-01', actor: owner, lines };
  assert.throws(() => postBusinessDocument(db, { ...base, sourceType: 'adjustment', idempotencyKey: 'guard-other', payload: { backdateEvidence: { validated: true, inputHash: 'x'.repeat(64) } } }), /backdat/i);
  const receivableLines = buildReceivablePaymentJournalLines({
    locationId: 1, cashSessionId: 1,
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 1000n, changeMinor: 0n }],
    allocations: [{ receivableId: 'inv-1', amountMinor: 1000n, counterpartyType: 'customer', counterpartyId: 'customer-1', originLocationId: 1 }],
  }).lines;
  const receivableBase = { ...base, lines: [...receivableLines], sourceType: 'receivable_payment' as const };
  assert.throws(() => postBusinessDocument(db, { ...receivableBase, idempotencyKey: 'guard-no-evidence', payload: { document: 'doc-1' } }), /backdat/i);
  assert.throws(() => postBusinessDocument(db, { ...receivableBase, idempotencyKey: 'guard-forged-evidence', payload: { operationPayload: { forged: true }, backdateEvidence: { validated: true, decision: 'allow', ruleId: null, approvalId: null, backdateDays: 1, inputHash: '0'.repeat(64) } } }), /backdat|evidence/i);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM accounting_journal_entries').get() as { count: number }).count, 0);
});
