import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const [sourceDb, outputFile] = process.argv.slice(2);
const source = readFileSync('src/receivables/read-models.ts', 'utf8');
const match = source.match(/const VALID_RECEIVABLE_LINKAGE_SQL=`([\s\S]*?)`;/);
if (!match) throw new Error('VALID_RECEIVABLE_LINKAGE_SQL extraction failed');
const valid = match[1];
const sql = `SELECT rd.id,rd.document_no,rd.customer_id,c.display_name customer_name,rd.document_date,rd.due_date,rd.original_amount_minor,rd.original_amount_unknown,rd.initial_outstanding_minor,rod.outstanding_minor,rod.derived_status,rod.last_payment_at,rd.origin_location_id,rd.source_type,COALESCE(cp.hold_active,0) hold_active,cp.hold_valid_until
 FROM receivable_documents rd JOIN customers c ON c.id=rd.customer_id JOIN receivable_outstanding_derived rod ON rod.receivable_id=rd.id LEFT JOIN customer_credit_policies cp ON cp.customer_id=rd.customer_id
 WHERE ${valid} AND rd.origin_location_id IN (?) AND rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0 ORDER BY rd.due_date,rd.id LIMIT ?`;
const db = new DatabaseSync(sourceDb, { readOnly: true });
const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(1,501).map((row) => row.detail);
writeFileSync(outputFile, JSON.stringify({ sql, params:[1,501], plan }, null, 2));
console.log(plan.join('\n'));
db.close();
