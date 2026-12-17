import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../../src/db/schema.ts';

export const CUTOFF_REFERENCE_NOW = '2026-01-06T00:00:00.000Z';

export const CUTOFF_DAYS = [
  { key: 'd000', timestamp: '2026-01-05T10:00:00.000Z', date: '2026-01-05' },
  { key: 'd010', timestamp: '2025-12-26T10:00:00.000Z', date: '2025-12-26' },
  { key: 'd020', timestamp: '2025-12-16T10:00:00.000Z', date: '2025-12-16' },
  { key: 'd040', timestamp: '2025-11-26T10:00:00.000Z', date: '2025-11-26' },
  { key: 'd070', timestamp: '2025-10-27T10:00:00.000Z', date: '2025-10-27' },
  { key: 'd100', timestamp: '2025-09-27T10:00:00.000Z', date: '2025-09-27' },
] as const;

function insertJournal(db: DatabaseSync, id: string, saleRef: string, date: string, postedAt: string): void {
  db.prepare(`INSERT INTO accounting_journal_entries(
    id,journal_no,source_type,source_id,source_event_version,document_date,posted_at,
    posting_rule_set_id,payload_hash,actor_user_id,actor_device_id,idempotency_key
  ) VALUES (?,?,?,?,1,?,?,'rules-sale-v2',?,?,?,?)`).run(
    id, `JRN-CUTOFF-${id}`, 'sale', saleRef, date, postedAt, `hash-${id}`, 'user-cutoff', 'device-cutoff', `journal-key-${id}`,
  );
}

export function createCutoffProfileFixtureDatabase(path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    applyMigrations(db, SCHEMA_VERSION);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'),(2,'cabang','CBG'),(3,'gudang','GDG');
        INSERT INTO items(id,sku,name,price,barcode,unit) VALUES (1,'CUTOFF-A','cutoff fixture item',1000,'cutoff-a','pcs');
        INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
          VALUES ('user-cutoff','user-cutoff','Cutoff Fixture User','active','fixture-verifier','all',1);
        INSERT INTO customers(id,code,display_name,customer_type_id,customer_tier_id,source,created_by_user_id)
          VALUES ('cust-cutoff','cust-cutoff','Cutoff Customer','ctype-individual','ctier-umum','admin','user-cutoff');
      `);

      db.prepare(`INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,opened_at,closed_at,expected_cash,counted_cash,difference,device_id,open_idempotency_key,close_idempotency_key)
        VALUES (100,1,'user-cutoff',0,'2025-09-27T08:00:00.000Z','2026-01-05T18:00:00.000Z',0,0,0,'device-closed','open-100','close-100')`).run();
      const openSessions = [
        [101, 1, 'device-open-1', '2026-01-05T08:00:00.000Z'],
        [102, 2, 'device-open-2', '2025-12-16T08:00:00.000Z'],
        [103, 3, 'device-open-3', '2025-09-27T08:00:00.000Z'],
      ] as const;
      for (const [id, locationId, deviceId, openedAt] of openSessions) {
        db.prepare(`INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,opened_at,device_id,open_idempotency_key)
          VALUES (?,?,'user-cutoff',0,?,?,?)`).run(id, locationId, openedAt, deviceId, `open-${id}`);
      }

      const clearingAccount = db.prepare("SELECT id FROM accounting_accounts WHERE code='1020'").get() as { id: number };
      CUTOFF_DAYS.forEach((day, index) => {
        const saleRef = `sale-${day.key}`;
        const journalId = `jrn-${day.key}`;
        db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at)
          VALUES (?,?,1,100,1000,1000,0,'user-cutoff','device-cutoff',?)`).run(saleRef, `sale-key-${day.key}`, day.timestamp);
        db.prepare(`INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at)
          VALUES (?,?,'cash',NULL,1000,?,?)`).run(index + 1, saleRef, `pay-key-${day.key}`, day.timestamp);
        db.prepare(`INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_price,actor_id)
          VALUES (?,'sale',1,-1,1,NULL,?,?,'device-cutoff',?,1000,'user-cutoff')`).run(index + 1, saleRef, day.timestamp, `movement-key-${day.key}`);
        insertJournal(db, journalId, saleRef, day.date, day.timestamp);
        db.prepare(`INSERT INTO accounting_journal_lines(
          journal_id,line_no,account_id,account_slot_snapshot,account_code_snapshot,account_name_snapshot,normal_balance_snapshot,debit_minor,credit_minor,location_id,payment_channel_code
        ) VALUES (?,1,?,'sale.asset.clearing','1020','Clearing Channel Settlement','debit',1000,0,1,'cash')`).run(journalId, clearingAccount.id);
        const sha256 = String(index + 1).padStart(64, '0');
        db.prepare(`INSERT INTO attachment_blobs(sha256,byte_size,mime_type,storage_key,state,first_seen_at,first_uploaded_by)
          VALUES (?,10,'text/plain',?,'active',?,'user-cutoff')`).run(sha256, `blob-${day.key}`, day.timestamp);
        db.prepare(`INSERT INTO attachments(id,blob_sha256,original_filename,mime_type,byte_size,capture_source,normalization_json,status,uploaded_at,uploaded_by,location_id,upload_idempotency_key)
          VALUES (?,?,?,'text/plain',10,'unknown','{}','active',?,'user-cutoff',1,?)`).run(`att-${day.key}`, sha256, `${day.key}.txt`, day.timestamp, `upload-${day.key}`);
        db.prepare(`INSERT INTO attachment_links(attachment_id,object_type,object_id,purpose,linked_at,linked_by,link_idempotency_key)
          VALUES (?,?,?,?,?,'user-cutoff',?)`).run(`att-${day.key}`, 'sale', saleRef, 'evidence', day.timestamp, `link-${day.key}`);
        db.prepare(`INSERT INTO audit_events(occurred_at,actor_user_id,actor_device_id,location_id,action,object_type,object_id,outcome)
          VALUES (?,'user-cutoff','device-cutoff',1,'sale.create','sale',?,'success')`).run(day.timestamp, saleRef);
      });

      const receivables = [
        { id: 'rcv-open-005', saleRef: 'sale-d000', documentDate: '2026-01-01', partial: false, receivedAt: null },
        { id: 'rcv-open-020', saleRef: 'sale-d020', documentDate: '2025-12-17', partial: false, receivedAt: null },
        { id: 'rcv-partial-045', saleRef: 'sale-d040', documentDate: '2025-11-22', partial: true, receivedAt: '2025-11-23T10:00:00.000Z' },
        { id: 'rcv-partial-100', saleRef: 'sale-d100', documentDate: '2025-09-28', partial: true, receivedAt: '2025-09-29T10:00:00.000Z' },
      ] as const;
      for (const row of receivables) {
        const journalId = `jrn-${row.saleRef.slice(5)}`;
        db.prepare(`INSERT INTO receivable_documents(
          id,document_no,customer_id,source_type,sale_ref,document_date,due_date,original_amount_minor,original_amount_unknown,
          initial_outstanding_minor,origin_location_id,due_date_source,journal_id,actor_user_id,actor_device_id,idempotency_key,created_at
        ) VALUES (?,?,'cust-cutoff','sale',?,?,?,5000,0,5000,1,'customer',?,'user-cutoff','device-cutoff',?,?)`).run(
          row.id, row.id, row.saleRef, row.documentDate, row.documentDate, journalId, `receivable-key-${row.id}`, `${row.documentDate}T00:00:00.000Z`,
        );
        if (row.partial && row.receivedAt !== null) {
          const paymentId = `payment-${row.id}`;
          db.prepare(`INSERT INTO receivable_payment_documents(
            id,payment_no,customer_id,document_kind,collection_context,received_at,location_id,device_id,overpayment_outcome,
            total_tendered_minor,cash_change_minor,total_allocated_minor,journal_id,actor_user_id,actor_device_id,idempotency_key,created_at
          ) VALUES (?,?,'cust-cutoff','payment','counter',?,1,'device-cutoff','none',2000,0,2000,?,'user-cutoff','device-cutoff',?,?)`).run(
            paymentId, paymentId, row.receivedAt, journalId, `payment-key-${row.id}`, row.receivedAt,
          );
          db.prepare(`INSERT INTO receivable_payment_allocations(id,payment_document_id,line_no,receivable_id,allocation_type,amount_minor,origin_location_id,idempotency_key,created_at)
            VALUES (?,?,1,?,'payment',2000,1,?,?)`).run(`allocation-${row.id}`, paymentId, row.id, `allocation-key-${row.id}`, row.receivedAt);
        }
      }

      const opnames = [
        ['op-active-1', 1, 'draft', '2026-01-04T09:00:00.000Z'],
        ['op-active-2', 2, 'counting', '2025-11-22T09:00:00.000Z'],
        ['op-active-3', 3, 'in_review', '2025-09-08T09:00:00.000Z'],
        ['op-posted-old', 1, 'posted', '2025-10-27T09:00:00.000Z'],
      ] as const;
      for (const [id, locationId, status, createdAt] of opnames) {
        db.prepare(`INSERT INTO stock_opname_sessions(id,document_no,location_id,status,count_mode,version,initial_movement_highwater_id,created_by_user_id,created_by_device_id,created_at,updated_at)
          VALUES (?,?,?,?,'blind',1,0,'user-cutoff','device-cutoff',?,?)`).run(id, `OPN-${id}`, locationId, status, createdAt, createdAt);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}
