import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { seedReceivableReminderItems } from './receivable-reminder-fixtures.ts';
import { canonicalJson } from '../../src/lib/canonical-json.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../../src/fraud/policy.ts';

const NOW = '2026-01-05T00:00:00.000Z';

function insertOwner(db: DatabaseSync): void {
  seedIdentityRoles(db);
  db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
    VALUES ('em0-owner','em0-owner','EM0 Fixture Owner','active','fixture-verifier','all',1)`).run();
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as {id:string};
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run('em0-owner', role.id, 'em0-owner');
  db.prepare(`INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by)
    VALUES ('em0-device','EM0 fixture device','backoffice',NULL,'active','fixture-secret','em0-owner')`).run();
  db.prepare(`INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at)
    VALUES ('em0-rehearsal-session','em0-owner','em0-device','em0-token','em0-csrf',1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')`).run();
}

function insertJournal(db: DatabaseSync, id: string, sourceId: string): void {
  db.prepare(`INSERT INTO accounting_journal_entries(
    id,journal_no,source_type,source_id,source_event_version,document_date,posting_rule_set_id,payload_hash,actor_user_id,actor_device_id,idempotency_key
  ) VALUES (?,?,?,?,1,'2026-01-05','rules-sale-v2',?,?,?,?)`).run(
    id, `JRN-EM0-${id}`, 'em0_fixture', sourceId, `hash-${id}`, 'em0-owner', 'em0-device', `journal-key-${id}`,
  );
}

function insertMovement(db: DatabaseSync, row: {
  id:number;type:string;qty:number;fromLoc:number|null;toLoc:number|null;key:string;cost?:number|null;price?:number|null;discount?:number|null;reversalOf?:number|null;note?:string;qtyScaled?:number|null;costMinor?:number|null;
}): void {
  db.prepare(`INSERT INTO movements(
    id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    row.id,row.type,1,row.qty,row.fromLoc,row.toLoc,'em0-sale-1',NOW,'em0-device',row.key,
    row.cost ?? null,row.price ?? null,row.discount ?? null,row.reversalOf ?? null,row.note ?? null,'em0-owner',row.qtyScaled ?? null,row.costMinor ?? null,
  );
}

function insertCoreLegacyRows(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'),(2,'cabang','CBG');
    INSERT INTO items(id,sku,name,price,barcode,unit) VALUES
      (1,'EM0-A','Fixture integer rupiah item',15000,'em0-a','pcs'),
      (2,'EM0-B','Fixture fractional stock item',27500,'em0-b','kg'),
      (3,'EM0-C','Fixture null cost item',40000,'em0-c','pcs');
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,opened_at,closed_at,expected_cash,counted_cash,difference,close_note,closed_by,device_id,open_idempotency_key,close_idempotency_key)
      VALUES (901,1,'em0-owner',250000,'2026-01-05T08:00:00.000Z','2026-01-05T17:00:00.000Z',310000,309000,-1000,'closed fixture','em0-owner','em0-device','em0-open-901','em0-close-901');
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key)
      VALUES (902,1,'em0-owner',100000,'em0-device','em0-open-902');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at)
      VALUES ('em0-sale-1','em0-sale-key-1',1,901,100000,100000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z'),
             ('em0-sale-credit','em0-sale-key-credit',1,902,75000,25000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z');
    INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES
      (1,'em0-sale-1','cash',NULL,60000,'em0-pay-cash','2026-01-05T00:00:00.000Z'),
      (2,'em0-sale-1','qris',NULL,40000,'em0-pay-qris','2026-01-05T00:00:00.000Z'),
      (3,'em0-sale-credit','cash',NULL,25000,'em0-pay-credit-part','2026-01-05T00:00:00.000Z'),
      (4,'em0-sale-credit','customer_credit',NULL,50000,'em0-pay-credit-financed','2026-01-05T00:00:00.000Z');
  `);
  insertMovement(db,{id:1,type:'purchase',qty:2.5,fromLoc:null,toLoc:1,key:'em0-fractional-purchase',cost:9000});
  insertMovement(db,{id:2,type:'sale',qty:-1.25,fromLoc:1,toLoc:null,key:'em0-fractional-sale',price:15000});
  insertMovement(db,{id:3,type:'sale',qty:-1,fromLoc:1,toLoc:null,key:'em0-repeating-discount',price:15000,discount:33.333333});
  insertMovement(db,{id:4,type:'adjust',qty:-0.5,fromLoc:1,toLoc:null,key:'em0-negative-adjustment',note:'negative adjustment'});
  insertMovement(db,{id:5,type:'purchase',qty:1,fromLoc:null,toLoc:1,key:'em0-null-money',cost:null,price:null});
  insertMovement(db,{id:6,type:'reversal',qty:1.25,fromLoc:null,toLoc:1,key:'em0-reversal-row',reversalOf:2,note:'reversal fixture'});
  insertMovement(db,{id:7,type:'transfer',qty:0.25,fromLoc:1,toLoc:2,key:'em0-fractional-transfer'});
}

function insertReminderOutbox(db: DatabaseSync): void {
  db.prepare(`INSERT INTO receivable_reminder_recipients(id,user_id,channel,display_name,created_by)
    VALUES ('em0-recipient','em0-owner','in_app','EM0 Recipient','em0-owner')`).run();
  db.prepare(`INSERT INTO receivable_reminder_deliveries(id,recipient_id,channel,business_date,status,summary_json,message_hash)
    VALUES ('em0-delivery','em0-recipient','in_app','2026-01-05','sent','{}','em0-delivery-hash')`).run();
  const statuses = ['pending','sent','failed','cancelled','skipped_paid','skipped_cancelled'] as const;
  for (const [index,status] of statuses.entries()) {
    const deliveryId = 'em0-delivery';
    db.prepare(`INSERT INTO receivable_reminder_outbox_items(
      id,delivery_id,location_id,invoice_id,bucket,business_date,recipient_id,channel,amount,status,error
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      `em0-outbox-${status}`,deliveryId,1,`INV-EM0-${status}`,'overdue','2026-01-05','em0-recipient','in_app',125000,status,status === 'failed' ? 'fixture failure' : null,
    );
  }
}

function insertCreditAndPolicyEvidence(db: DatabaseSync): void {
  db.prepare(`INSERT INTO customer_credit_policies(customer_id,credit_enabled,default_due_days,max_outstanding_amount_mode,max_outstanding_amount_minor,max_outstanding_action,updated_by_user_id)
    VALUES ('CUST-EM0-OPEN',1,14,'value','50000000','warn','em0-owner')`).run();
  const hash = (letter: string) => letter.repeat(64);
  db.prepare(`INSERT INTO customer_credit_evaluations(
    id,customer_id,decision,proposed_financed_amount_minor,transaction_date,due_date,projected_outstanding_amount_minor,
    projected_open_document_count,current_max_overdue_days,input_hash,policy_hash,source_document_hash,input_json,output_json,actor_user_id,actor_device_id,actor_location_id
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    'em0-credit-eval','CUST-EM0-OPEN','warned','12500000','2026-01-05','2026-01-19','25000000',2,3,
    hash('a'),hash('b'),hash('c'),'{"fixture":true}','{"decision":"warned"}','em0-owner','em0-device',1,
  );
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('em0-auth-rule-approval','sale.discount','role',NULL,1,'amount_minor','gt','1000000',1,0,10,1,'em0-owner')`).run();
  db.prepare(`INSERT INTO auth_policy_rules(id,action_type,subject_type,subject_id,location_id,metric,operator,limit_value,requires_approval,deny,priority,active,created_by)
    VALUES ('em0-auth-rule-deny','cash_drawer.adjust','global',NULL,NULL,'amount_minor','gt','5000000',0,1,20,1,'em0-owner')`).run();
  const payload = '{"fixture":"em0"}';
  db.prepare(`INSERT INTO approvals(id,action_type,status,payload_version,payload_hash,payload_snapshot_json,payload_summary_json,requester_user_id,requester_session_id,requester_device_id,requester_location_id,request_reason,expires_at)
    VALUES ('em0-approval-pending','sale.discount','pending',1,?,?,?, 'em0-owner','em0-session','em0-device',1,'pending fixture','2099-01-01T00:00:00.000Z')`).run(hash('d'),payload,payload);
  db.prepare(`INSERT INTO approvals(id,action_type,status,payload_version,payload_hash,payload_snapshot_json,payload_summary_json,requester_user_id,requester_session_id,requester_device_id,requester_location_id,request_reason,expires_at,approver_user_id,decided_at,consumed_at,consumed_by,consumed_session_id,consume_idempotency_key)
    VALUES ('em0-approval-consumed','sale.discount','consumed',1,?,?,?, 'em0-owner','em0-session','em0-device',1,'consumed fixture','2099-01-01T00:00:00.000Z','em0-owner',?, ?, 'em0-owner','em0-session','em0-consume-key')`).run(hash('e'),payload,payload,NOW,'2026-01-05T00:00:00.000Z');
}

function insertExactProvenanceEvidence(db: DatabaseSync): void {
  insertMovement(db,{id:8,type:'adjust',qty:1,fromLoc:null,toLoc:1,key:'em0-return-inventory-exact',cost:9000,qtyScaled:1000000,costMinor:900000,note:'sales_return:other'});
  insertMovement(db,{id:9,type:'adjust',qty:1,fromLoc:null,toLoc:1,key:'em0-inventory-adjustment-exact',cost:9000,qtyScaled:1000000,costMinor:900000,note:'inventory adjustment fixture'});
  insertMovement(db,{id:10,type:'adjust',qty:0.5,fromLoc:null,toLoc:1,key:'em0-return-inventory-legacy-only',cost:9000,note:'sales_return:legacy'});
  insertMovement(db,{id:11,type:'reversal',qty:0.5,fromLoc:null,toLoc:1,key:'em0-return-reversal-legacy-only',cost:9000,reversalOf:10,note:'sales_return_reversal:legacy'});

  db.prepare(`INSERT INTO stock_opname_sessions(
    id,document_no,location_id,status,count_mode,version,initial_movement_highwater_id,cancelled_at,cancelled_by_user_id,cancel_reason,created_by_user_id,created_by_device_id,created_at,updated_at
  ) VALUES ('em0-opname-session','OPN-EM0-20260105-0001',1,'cancelled','blind',1,7,?,'em0-owner','fixture complete','em0-owner','em0-device',?,?)`).run(NOW,NOW,NOW);
  db.prepare(`INSERT INTO stock_opname_lines(id,session_id,item_id,line_no,state,version,unit_snapshot,created_at,updated_at)
    VALUES ('em0-opname-line','em0-opname-session',1,1,'excluded',1,'pcs',?,?)`).run(NOW,NOW);
  db.prepare(`INSERT INTO stock_opname_count_observations(
    id,line_id,attempt_no,counted_qty_scaled,book_qty_scaled,movement_highwater_id,valuation_unit_cost_minor,valuation_state,actor_user_id,actor_device_id,actor_session_id,counted_at,note,idempotency_key,payload_hash,created_at
  ) VALUES ('em0-opname-observation','em0-opname-line',1,1000000,1000000,7,900000,'valued','em0-owner','em0-device','em0-rehearsal-session',?,'fixture observation','em0-opname-observation-key','em0-opname-observation-hash',?)`).run(NOW,NOW);

  insertJournal(db,'em0-journal-adjustment','em0-adjustment-1');
  db.prepare(`INSERT INTO inventory_adjustments(
    id,document_no,source_kind,opname_line_id,item_id,location_id,qty_scaled,unit_cost_minor,amount_minor,reason_code,note,movement_id,journal_id,journal_state,approval_id,actor_user_id,actor_device_id,actor_session_id,created_at,idempotency_key,payload_hash
  ) VALUES ('em0-inventory-adjustment','ADJ-EM0-20260105-0001','manual',NULL,1,1,1000000,900000,900000,'koreksi_admin','fixture adjustment',9,'em0-journal-adjustment','posted',NULL,'em0-owner','em0-device','em0-rehearsal-session',?,'em0-adjustment-key','em0-adjustment-hash')`).run(NOW);

  insertJournal(db,'em0-journal-return','em0-return-1');
  db.prepare(`INSERT INTO sales_return_documents(
    id,ref_id,receipt_mode,reference_sale_ref,location_id,cash_session_id,actor_user_id,actor_device_id,reason_category,reason_note,refund_total_minor,inventory_cost_total_minor,journal_id,approval_id,payload_hash,idempotency_key,created_at
  ) VALUES ('em0-return-doc','RTN-EM0-0001','anchored','em0-sale-1',1,902,'em0-owner','em0-device','other','fixture return',1500000,900000,'em0-journal-return',NULL,'em0-return-hash','em0-return-key',?)`).run(NOW);
  db.prepare(`INSERT INTO sales_return_lines(
    id,return_id,line_no,original_movement_id,item_id,qty_scaled,qty_text,unit_price_text,discount_percent_text,unit_cost_text,gross_reversal_minor,discount_reversal_minor,refund_minor,cost_reversal_minor,condition,inventory_movement_id,inspection_note
  ) VALUES ('em0-return-line','em0-return-doc',1,2,1,1000000,'1','15000','0','9000',1500000,0,1500000,900000,'sellable',8,NULL)`).run();
  db.prepare(`INSERT INTO refund_allocations(
    id,return_id,allocation_no,original_payment_allocation_id,channel_code,bank_id,amount_minor,custody_snapshot,affects_cash_drawer_snapshot,settlement_kind,cash_session_id,journal_id,idempotency_key,created_at
  ) VALUES ('em0-refund-allocation','em0-return-doc',1,1,'cash',NULL,1500000,'cash_drawer',1,'drawer_cash_out',902,'em0-journal-return','em0-refund-allocation-key',?)`).run(NOW);

  db.prepare(`INSERT INTO fraud_sale_line_evidence(
    movement_id,sale_ref,item_id,qty_units,list_unit_price_minor,unit_price_minor,discount_percent_units,unit_cost_minor,evidence_schema_version,created_at
  ) VALUES (2,'em0-sale-1',1,1250000,1500000,1500000,0,900000,1,?)`).run(NOW);
  db.prepare(`INSERT INTO fraud_sale_payment_evidence(
    allocation_id,sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer,evidence_schema_version,created_at
  ) VALUES (1,'em0-sale-1','cash',NULL,6000000,0,1,1,?)`).run(NOW);
  const fraudPolicy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });
  db.prepare(`INSERT INTO fraud_policy_versions(version,status,effective_at,author_user_id,reason,rules_json,rules_hash,owner_decision_ref,created_at)
    VALUES (1,'preview',?,?,'fixture policy',?,?,'em0-owner-decision',?)`).run(NOW,'em0-owner',canonicalJson(fraudPolicy.canonicalRulesJson),fraudPolicy.rulesHash,NOW);
}

export function buildExactMoneyPreMigrationFixture(db: DatabaseSync): void {
  applyMigrations(db, SCHEMA_VERSION);
  db.exec('BEGIN IMMEDIATE');
  try {
    insertCoreLegacyRows(db);
    insertOwner(db);
    insertJournal(db,'em0-journal-sale','em0-sale-1');
    seedReceivableReminderItems(db,[
      {invoiceId:'INV-EM0-OPEN',customerId:'CUST-EM0-OPEN',customerName:'EM0 Open Customer',locationId:1,documentDate:'2026-01-01',dueDate:'2026-01-08',originalAmountMinor:'12500000',status:'open'},
      {invoiceId:'INV-EM0-PAID',customerId:'CUST-EM0-PAID',customerName:'EM0 Paid Customer',locationId:1,documentDate:'2026-01-01',dueDate:'2026-01-08',originalAmountMinor:'8000000',status:'paid'},
    ]);
    insertReminderOutbox(db);
    insertCreditAndPolicyEvidence(db);
    insertExactProvenanceEvidence(db);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function buildExactMoneyDirtyFloatNoiseFixture(db: DatabaseSync): void {
  buildExactMoneyPreMigrationFixture(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    insertMovement(db,{id:101,type:'sale',qty:-0.30000000000000004,fromLoc:1,toLoc:null,key:'em0-dirty-float',price:10000.000000000002,discount:33.300000000000004,note:'dirty float-noise negative fixture'});
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createExactMoneyFixtureDatabaseFile(path: string, dirty = false): void {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    if (dirty) buildExactMoneyDirtyFloatNoiseFixture(db);
    else buildExactMoneyPreMigrationFixture(db);
  } finally {
    db.close();
  }
}
