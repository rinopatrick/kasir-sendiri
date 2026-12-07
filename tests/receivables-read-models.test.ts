import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { getCustomerReceivableExposure, getReceivableDocumentDetail, getReceivablePaymentDetail, listOpenReceivableItems } from '../src/receivables/read-models.ts';

function db() { const d = new DatabaseSync(':memory:'); applyMigrations(d); return d; }
function fixture() {
  const d = db();
  d.exec(`
    INSERT INTO locations(id,name,code) VALUES (1,'Utama','UTM'),(2,'Cabang','CBG');
    INSERT INTO auth_users(id,username,display_name,status,password_verifier) VALUES ('u1','owner','Owner','active','v');
    INSERT INTO customers(id,code,display_name,customer_type_id,customer_tier_id,source,created_by_user_id) VALUES ('c1','C1','Customer One','ctype-individual','ctier-umum','admin','u1');
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,'u1',0,'dev1','open1');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES
      ('sale1','sk1',1,1,0,0,0,'u1','dev1'),('sale2','sk2',2,1,0,0,0,'u1','dev1'),('sale3','sk3',1,1,0,0,0,'u1','dev1');
  `);
  for (const id of ['ji1','ji2','ji3','jp1','jr1','jc1']) d.prepare(`INSERT INTO accounting_journal_entries(id,journal_no,source_type,source_id,source_event_version,document_date,posting_rule_set_id,payload_hash,actor_user_id,actor_device_id,idempotency_key) VALUES (?,?,'test',?,1,'2026-01-05','rules-sale-v2','hash','u1','dev1',?)`).run(id,`J${id}`,id,`ik${id}`);
  d.exec(`
    INSERT INTO receivable_documents(id,document_no,customer_id,source_type,sale_ref,document_date,due_date,original_amount_minor,initial_outstanding_minor,origin_location_id,due_date_source,policy_snapshot_json,policy_snapshot_hash,journal_id,actor_user_id,actor_device_id,actor_location_id,idempotency_key) VALUES
      ('inv1','AR-1','c1','sale','sale1','2026-01-01','2026-01-11',10000,10000,1,'customer','{"limit":"x"}','hashp','ji1','u1','dev1',1,'ikinv1'),
      ('inv2','AR-2','c1','sale','sale2','2026-01-01','2026-01-11',5000,5000,2,'customer',NULL,NULL,'ji2','u1','dev1',2,'ikinv2'),
      ('inv3','AR-3','c1','sale','sale3','2026-01-01','2026-01-21',2000,2000,1,'customer',NULL,NULL,'ji3','u1','dev1',1,'ikinv3');
    INSERT INTO receivable_payment_documents(id,payment_no,customer_id,document_kind,collection_context,received_at,recorded_at,location_id,device_id,cash_session_id,overpayment_outcome,payment_policy_snapshot_json,total_tendered_minor,cash_change_minor,total_allocated_minor,settlement_reference,journal_id,actor_user_id,actor_device_id,actor_location_id,idempotency_key)
      VALUES ('pay1','PTG-1','c1','payment','counter','2026-01-05T10:00:00Z','2026-01-05T10:01:00Z',1,'dev1',1,'none','{"payment":true}',6000,0,6000,'settle-1','jp1','u1','dev1',1,'ikpay1');
    INSERT INTO receivable_payment_tenders(id,payment_document_id,line_no,channel_code,custody,gross_minor,change_minor,settlement_reference,idempotency_key) VALUES ('ten1','pay1',1,'cash','cash_drawer',6000,0,'settle-1','ikten1');
    INSERT INTO receivable_payment_allocations(id,payment_document_id,line_no,receivable_id,allocation_type,amount_minor,origin_location_id,journal_line_no,idempotency_key) VALUES
      ('al1','pay1',1,'inv1','payment',4000,1,1,'ikal1'),('al2','pay1',2,'inv3','payment',2000,1,2,'ikal2');
    INSERT INTO receivable_payment_documents(id,payment_no,customer_id,document_kind,reversal_of_payment_id,collection_context,received_at,location_id,device_id,overpayment_outcome,total_tendered_minor,cash_change_minor,total_allocated_minor,reason,journal_id,actor_user_id,actor_device_id,idempotency_key)
      VALUES ('rev1','PTG-R1','c1','reversal','pay1','counter','2026-01-06T10:00:00Z',1,'dev1','none',1000,0,1000,'wrong key','jr1','u1','dev1','ikrev1');
    INSERT INTO receivable_payment_allocations(id,payment_document_id,line_no,receivable_id,allocation_type,amount_minor,origin_location_id,idempotency_key) VALUES ('alr1','rev1',1,'inv1','reversal',1000,1,'ikalr1');
    INSERT INTO receivable_document_cancellations(id,receivable_id,source_reversal_type,source_reversal_id,cancelled_amount_minor,reason,journal_id,actor_user_id,actor_device_id,idempotency_key)
      VALUES ('can1','inv2','sale_reversal','sr1',5000,'sale cancelled','jc1','u1','dev1','ikcan1');
  `);
  return d;
}

test('open items derive exact amounts status days overdue source location and last payment date', () => {
  const d = fixture();
  const rows = listOpenReceivableItems(d, { asOfDate: '2026-01-21', includePaid: true });
  assert.equal(rows.length, 3);
  const inv1 = rows.find((row) => row.invoiceId === 'inv1')!;
  assert.equal(inv1.documentNo, 'AR-1');
  assert.equal(inv1.originalAmountMinor, '10000');
  assert.equal(inv1.initialOutstandingMinor, '10000');
  assert.equal(inv1.outstandingAmountMinor, '7000');
  assert.equal(inv1.daysOverdue, 10);
  assert.equal(inv1.originLocationId, 1);
  assert.equal(inv1.sourceType, 'sale');
  assert.equal(inv1.status, 'partial');
  assert.equal(inv1.lastPaymentDate, '2026-01-05T10:00:00Z');
  assert.equal(typeof inv1.outstandingAmountMinor, 'string');
  assert.equal(rows.find((row) => row.invoiceId === 'inv2')!.status, 'cancelled');
  assert.equal(rows.find((row) => row.invoiceId === 'inv3')!.status, 'paid');
  assert(!rows.some((row) => (row.status as string) === 'void'));
  const openOnly = listOpenReceivableItems(d, { asOfDate: '2026-01-21' });
  assert.deepEqual(openOnly.map((row) => row.invoiceId), ['inv1']);
  assert.equal(openOnly[0].customerName, 'Customer One');
  assert.equal(openOnly[0].manualHold.active, false);
  d.close();
});

test('global exposure aggregates all origin locations exactly', () => {
  const d = fixture();
  const exposure = getCustomerReceivableExposure(d, 'c1', '2026-01-21');
  assert.equal(exposure.customerId, 'c1');
  assert.equal(exposure.outstandingAmountMinor, '7000');
  assert.equal(exposure.openDocumentCount, 1);
  assert.equal(exposure.maxOverdueDays, 10);
  assert.equal(exposure.openDocuments.length, 1);
  assert.equal(exposure.openDocuments[0].originLocationId, 1);
  assert.equal(exposure.creditState.creditEnabled, true);
  assert.equal(exposure.creditState.holdActive, false);
  d.close();
});

test('invoice and payment details expose immutable facts links actors and permission-gated policy snapshots', () => {
  const d = fixture();
  const invoice = getReceivableDocumentDetail(d, 'inv1', { includePolicySnapshot: true });
  assert.equal(invoice.saleRef, 'sale1');
  assert.equal(invoice.journalId, 'ji1');
  assert.equal(invoice.actor.userId, 'u1');
  assert.equal(invoice.actor.deviceId, 'dev1');
  assert.equal(invoice.actor.locationId, 1);
  assert.equal(invoice.allocations.length, 2);
  assert.equal(invoice.allocations[0].amountMinor, '4000');
  assert.equal(invoice.allocations[1].allocationType, 'reversal');
  assert.equal(invoice.cancellation, null);
  assert.deepEqual(invoice.policySnapshot, { limit: 'x' });
  const redacted = getReceivableDocumentDetail(d, 'inv1', { includePolicySnapshot: false });
  assert.equal(redacted.policySnapshot, null);
  assert.equal(redacted.policySnapshotHash, 'hashp');
  const payment = getReceivablePaymentDetail(d, 'pay1', { includePolicySnapshot: true });
  assert.equal(payment.paymentNo, 'PTG-1');
  assert.equal(payment.totalTenderedMinor, '6000');
  assert.equal(payment.totalAllocatedMinor, '6000');
  assert.equal(payment.tenders[0].grossMinor, '6000');
  assert.equal(payment.allocations.length, 2);
  assert.equal(payment.reversal?.id, 'rev1');
  assert.equal(payment.reversal?.reason, 'wrong key');
  assert.equal(payment.journalId, 'jp1');
  assert.equal(payment.collectionContext, 'counter');
  assert.equal(payment.cashSessionId, 1);
  d.close();
});
