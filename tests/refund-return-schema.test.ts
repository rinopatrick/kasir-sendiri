import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { MIGRATION_0017 } from '../src/db/refund-return-migration.ts';

function openDb(version?: number): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, version);
  return db;
}
function seed(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'Utama', 'UTM');
    INSERT INTO items(id, sku, name, price) VALUES (11, 'SKU-1', 'Item One', 10000);
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (7, 1, 'user-1', 0, 'device-1', 'open-1');
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('1/JL/UTM/1226', 'sale-key', 1, 7, 20000, 20000, 0, 'user-1', 'device-1');
    INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES ('journal-sale','JRN-SALE','sale','sale:x',1,'2026-12-01','rules-sale-v1','h','user-1','device-1','jk-sale'),
           ('journal-return','JRN-RET','sales_return','sales_return:x',1,'2026-12-01','rules-sales-return-v1','h','user-1','device-1','jk-ret'),
           ('journal-rv','JRN-RV','sales_return','sales_return:x',2,'2026-12-01','rules-sales-return-v1','h','user-1','device-1','jk-rv');
    INSERT INTO movements(id, type, item_id, qty, from_loc, ref_id, device_id, idempotency_key, actor_id, unit_price, unit_cost, discount_percent)
    VALUES (101, 'sale', 11, -2, 1, '1/JL/UTM/1226', 'device-1', 'sale-line-1', 'user-1', 10000, 4000, 0);
    INSERT INTO movements(id, type, item_id, qty, to_loc, ref_id, device_id, idempotency_key, actor_id, unit_cost, note)
    VALUES (102, 'adjust', 11, 1, 1, '1/RJ/UTM/1226', 'device-1', 'restock-1', 'user-1', 4000, 'sales_return:defective');
    INSERT INTO sales_return_documents(id, ref_id, receipt_mode, reference_sale_ref, location_id, cash_session_id, actor_user_id, actor_device_id, reason_category, reason_note, refund_total_minor, inventory_cost_total_minor, journal_id, payload_hash, idempotency_key)
    VALUES ('srt_1', '1/RJ/UTM/1226', 'anchored', '1/JL/UTM/1226', 1, 7, 'user-1', 'device-1', 'defective', 'rusak', 10000, 4000, 'journal-return', 'ph', 'return-key');
  `);
}

test('schema v17 lane-local creates refund return foundation without new REAL numeric columns', () => {
  assert.equal(SCHEMA_VERSION, 17);
  assert.ok(!/\bREAL\b/i.test(MIGRATION_0017));
  const db = openDb();
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 17);
  for (const table of ['sales_return_documents','sales_return_lines','refund_allocations','refund_repayment_claims','sales_return_reversals','document_ref_sequences']) {
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), `${table} missing`);
  }
  assert.deepEqual({ ...(db.prepare("SELECT code,name,type,normal_balance FROM accounting_accounts WHERE code='2300'").get() as Record<string, unknown>) }, {
    code: '2300', name: 'Utang Refund Pelanggan', type: 'liability', normal_balance: 'credit',
  });
  const slots = db.prepare("SELECT slot, required_dimensions_json FROM accounting_posting_rule_lines WHERE rule_set_id IN ('rules-sales-return-v1','rules-sales-return-clearing-v1') ORDER BY rule_set_id, slot").all() as Array<{slot:string;required_dimensions_json:string}>;
  assert.ok(slots.some((row) => row.slot === 'refund.payable' && row.required_dimensions_json.includes('paymentChannelCode')));
  assert.ok(slots.some((row) => row.slot === 'inventory.asset' && row.required_dimensions_json.includes('sourceLineId')));
  db.close();
});

test('return line anchor equality condition shape and allocation uniqueness are enforced', () => {
  const db = openDb();
  seed(db);
  db.prepare(`INSERT INTO sales_return_lines(id,return_id,line_no,original_movement_id,item_id,qty_scaled,qty_text,unit_price_text,discount_percent_text,unit_cost_text,gross_reversal_minor,discount_reversal_minor,refund_minor,cost_reversal_minor,condition,inventory_movement_id)
    VALUES ('srl_1','srt_1',1,101,11,1000000,'1.000000','10000','0.000000','4000',10000,0,10000,4000,'sellable',102)`).run();
  assert.throws(() => db.prepare(`INSERT INTO sales_return_lines(id,return_id,line_no,original_movement_id,item_id,qty_scaled,qty_text,unit_price_text,discount_percent_text,gross_reversal_minor,discount_reversal_minor,refund_minor,cost_reversal_minor,condition,inventory_movement_id)
    VALUES ('srl_bad','srt_1',2,101,11,1000000,'1.000000','10000','0.000000',10000,0,9999,0,'damaged',NULL)`).run(), /CHECK|constraint/i);
  db.prepare(`INSERT INTO refund_allocations(id,return_id,allocation_no,channel_code,amount_minor,custody_snapshot,affects_cash_drawer_snapshot,settlement_kind,cash_session_id,idempotency_key)
    VALUES ('rfa_1','srt_1',1,'cash',10000,'cash_drawer',1,'drawer_cash_out',7,'alloc-key')`).run();
  assert.throws(() => db.prepare(`INSERT INTO refund_allocations(id,return_id,allocation_no,channel_code,amount_minor,custody_snapshot,affects_cash_drawer_snapshot,settlement_kind,cash_session_id,idempotency_key)
    VALUES ('rfa_2','srt_1',2,'cash',1,'cash_drawer',1,'drawer_cash_out',7,'alloc-key-2')`).run(), /UNIQUE/i);
  db.close();
});

test('immutable facts claim lifecycle and reversal uniqueness are enforced', () => {
  const db = openDb();
  seed(db);
  db.prepare(`INSERT INTO refund_allocations(id,return_id,allocation_no,channel_code,amount_minor,custody_snapshot,affects_cash_drawer_snapshot,settlement_kind,cash_session_id,idempotency_key)
    VALUES ('rfa_1','srt_1',1,'cash',10000,'cash_drawer',1,'drawer_cash_out',7,'alloc-key')`).run();
  assert.throws(() => db.exec('UPDATE refund_allocations SET amount_minor=1'), /immutable/i);
  assert.throws(() => db.exec('DELETE FROM sales_return_documents'), /immutable/i);
  assert.throws(() => db.prepare("INSERT INTO refund_repayment_claims(id,refund_allocation_id,return_id,amount_minor,status) VALUES ('rfc_bad','rfa_1','srt_1',10000,'verified')").run(), /CHECK|verification/i);
  db.prepare("INSERT INTO refund_repayment_claims(id,refund_allocation_id,return_id,amount_minor,status) VALUES ('rfc_1','rfa_1','srt_1',10000,'unverified')").run();
  assert.throws(() => db.exec("UPDATE refund_repayment_claims SET status='verified' WHERE id='rfc_1'"), /invalid claim status transition|verification facts incomplete|CHECK/i);
  assert.throws(() => db.exec("UPDATE refund_repayment_claims SET status='cancelled', cancelled_by_user_id='user-1', cancelled_at='2026-12-01T00:00:00.000Z' WHERE id='rfc_1'"), /invalid claim status transition|CHECK/i, 'cancellation without reason is incomplete');
  db.prepare(`INSERT INTO sales_return_reversals(id,return_id,ref_id,actor_user_id,actor_device_id,location_id,cash_session_id,reason,journal_id,payload_hash,idempotency_key)
    VALUES ('srr_1','srt_1','1/RV/UTM/1226','user-1','device-1',1,7,'salah','journal-rv','ph','rv-key')`).run();
  assert.throws(() => db.prepare(`INSERT INTO sales_return_reversals(id,return_id,ref_id,actor_user_id,actor_device_id,location_id,reason,journal_id,payload_hash,idempotency_key)
    VALUES ('srr_2','srt_1','2/RV/UTM/1226','user-1','device-1',1,'salah','journal-rv','ph2','rv-key-2')`).run(), /UNIQUE/i);
  db.close();
});

test('semantic collisions fail migration closed and sequence table is RJ/RV only', () => {
  const collision = openDb(15);
  collision.exec("INSERT INTO accounting_accounts(code,name,type,normal_balance) VALUES ('2300','Unrelated','asset','debit')");
  assert.throws(() => applyMigrations(collision, 17), /2300.*collision/i);
  assert.equal((collision.prepare('PRAGMA user_version').get() as {user_version:number}).user_version, 15);
  collision.close();

  const db = openDb();
  seed(db);
  db.prepare("INSERT INTO document_ref_sequences(document_type,location_id,period,next_seq) VALUES ('RJ',1,'1226',1)").run();
  assert.throws(() => db.prepare("INSERT INTO document_ref_sequences(document_type,location_id,period,next_seq) VALUES ('RJ',1,'1226',2)").run(), /UNIQUE/i);
  assert.throws(() => db.prepare("INSERT INTO document_ref_sequences(document_type,location_id,period,next_seq) VALUES ('JL',2,'1226',1)").run(), /CHECK/i);
  db.close();
});
