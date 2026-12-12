import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';

const source = readFileSync('src/receivables/read-models.ts', 'utf8');
const match = /const VALID_RECEIVABLE_LINKAGE_SQL=`([\s\S]*?)`;/.exec(source);
if (!match) throw new Error('VALID_RECEIVABLE_LINKAGE_SQL not found');
const linkage = match[1];
const select = `SELECT rd.id,rd.document_no,rd.customer_id,c.display_name customer_name,rd.document_date,rd.due_date,rd.original_amount_minor,rd.original_amount_unknown,rd.initial_outstanding_minor,rod.outstanding_minor,rod.derived_status,rod.last_payment_at,rd.origin_location_id,rd.source_type,COALESCE(cp.hold_active,0) hold_active,cp.hold_valid_until
 FROM receivable_documents rd JOIN customers c ON c.id=rd.customer_id JOIN receivable_outstanding_derived rod ON rod.receivable_id=rd.id LEFT JOIN customer_credit_policies cp ON cp.customer_id=rd.customer_id`;
const firstPage = `${select}
 WHERE ${linkage} AND rd.origin_location_id = ? AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0 ORDER BY rd.due_date,rd.id LIMIT ?`;
const cursorPage = `${select}
 WHERE ${linkage} AND rd.origin_location_id = ? AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0 AND (rd.due_date > ? OR (rd.due_date = ? AND rd.id > ?)) ORDER BY rd.due_date,rd.id LIMIT ?`;
const reminderDigest = `SELECT invoice_id, customer_id, customer_name, location_id, document_date, due_date,
 original_amount_minor, original_amount_unknown, outstanding_amount_minor, status
 FROM receivable_reminder_open_items
 WHERE location_id IN (?) AND outstanding_amount_minor > 0 AND status IN ('open','partial')`;

function explain(db: DatabaseSync, label: string, sql: string, params: readonly (string | number)[]): void {
  console.log(`\n## ${label}`);
  const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as Array<{ id: number; parent: number; notused: number; detail: string }>;
  for (const row of rows) console.log(`${row.id}|${row.parent}|${row.notused}|${row.detail}`);
}

const db = new DatabaseSync(':memory:');
applyMigrations(db);
console.log('## BEFORE index receivable_documents_origin_due_id_idx');
explain(db, 'open-items first page', firstPage, [1, 501]);
explain(db, 'open-items cursor page', cursorPage, [1, '2026-12-12', '2026-12-12', 'bench-inv-000500', 501]);
explain(db, 'reminder digest scoped open-only', reminderDigest, [1]);
db.exec('CREATE INDEX receivable_documents_origin_due_id_idx ON receivable_documents(origin_location_id, due_date, id)');
console.log('\n## AFTER index receivable_documents_origin_due_id_idx');
explain(db, 'open-items first page', firstPage, [1, 501]);
explain(db, 'open-items cursor page', cursorPage, [1, '2026-12-12', '2026-12-12', 'bench-inv-000500', 501]);
explain(db, 'reminder digest scoped open-only', reminderDigest, [1]);
db.close();
