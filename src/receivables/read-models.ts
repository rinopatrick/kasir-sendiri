import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { moneyMinorFromUnits, serializeExactValue } from '../lib/exact-values.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';

const DAY_MS = 86400000;
const minor=(v:unknown,f:string)=>serializeExactValue(moneyMinorFromUnits(exactSqliteBigInt(v,f)));
const txt=(v:unknown,f:string)=>{if(typeof v!=='string'||v==='')throw new TypeError(f);return v};
const day=(v:string,f:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||isNaN(Date.parse(v+'T00:00:00Z')))throw new TypeError(f);return v};
const rows=(s:ReturnType<DatabaseSync['prepare']>,...p:SQLInputValue[])=>{s.setReadBigInts(true);return s.all(...p) as Array<Record<string,unknown>>};
const one=(db:DatabaseSync,sql:string,...p:SQLInputValue[])=>{const s=db.prepare(sql);s.setReadBigInts(true);return s.get(...p) as Record<string,unknown>|undefined};
const today=()=>new Date().toISOString().slice(0,10);
const overdue=(due:string,asOf:string)=>Math.max(0,Math.floor((Date.parse(asOf+'T00:00:00Z')-Date.parse(due+'T00:00:00Z'))/DAY_MS));
function status(v:unknown):'cancelled'|'paid'|'partial'|'open'{if(v==='cancelled'||v==='paid'||v==='partial'||v==='open')return v;if(v==='void')throw new Error('void receivable status is reserved and must not be generated in V1');throw new TypeError('derived status')}
const nullableText=(v:unknown,f:string)=>v===null||v===undefined?null:txt(v,f);
const nullableNumber=(v:unknown)=>v===null||v===undefined?null:Number(v);

const VALID_RECEIVABLE_LINKAGE_SQL=`(
 rd.source_type='sale' OR (
  rd.source_type='opening_balance'
  AND rd.opening_balance_batch_id IS NOT NULL
  AND rd.opening_balance_line_no IS NOT NULL
  AND EXISTS(
   SELECT 1
   FROM accounting_opening_balance_batches obb
   JOIN accounting_journal_entries je ON je.id=obb.journal_id
   JOIN accounting_opening_balance_lines obl ON obl.batch_id=obb.id AND obl.line_no=rd.opening_balance_line_no
   JOIN accounting_journal_lines jl ON jl.journal_id=je.id AND jl.line_no=obl.line_no
   WHERE obb.id=rd.opening_balance_batch_id
    AND obb.status='posted'
    AND obb.journal_id=rd.journal_id
    AND je.source_type='opening_balance'
    AND je.source_id='opening-balance:'||obb.id
    AND jl.account_code_snapshot='1100'
    AND jl.debit_minor=rd.initial_outstanding_minor
    AND jl.credit_minor=0
    AND jl.counterparty_type='customer'
    AND jl.counterparty_id=rd.customer_id
    AND jl.origin_location_id=rd.origin_location_id
    AND jl.transfer_reference=obl.evidence_ref
    AND obl.debit_minor=rd.initial_outstanding_minor
    AND obl.credit_minor=0
    AND json_extract(obl.dimensions_json,'$.counterpartyType')='customer'
    AND json_extract(obl.dimensions_json,'$.counterpartyId')=rd.customer_id
    AND json_extract(obl.dimensions_json,'$.originLocationId')=rd.origin_location_id
  )
))`;

export interface ReceivableOpenItemsCursor{dueDate:string;invoiceId:string}
export interface ReceivableOpenItemsQuery{customerId?:string;originLocationId?:number;dueBefore?:string;includePaid?:boolean;asOfDate?:string;originLocationIds?:readonly number[];cursor?:ReceivableOpenItemsCursor;limit?:number}
export interface ReceivableOpenItem{invoiceId:string;documentNo:string;customerId:string;customerName:string;documentDate:string;dueDate:string;originalAmountMinor:string|null;originalAmountUnknown:boolean;initialOutstandingMinor:string;outstandingAmountMinor:string;daysOverdue:number;originLocationId:number;sourceType:'sale'|'opening_balance';status:'cancelled'|'paid'|'partial'|'open';lastPaymentDate:string|null;manualHold:{active:boolean;validUntil:string|null}}

export function listOpenReceivableItems(db:DatabaseSync,q:ReceivableOpenItemsQuery={}):ReceivableOpenItem[]{
 const asOf=day(q.asOfDate??today(),'asOfDate'); if(q.dueBefore)day(q.dueBefore,'dueBefore');
 if(q.limit!==undefined&&(!Number.isSafeInteger(q.limit)||q.limit<=0))throw new TypeError('limit must be positive integer');
 if(q.originLocationIds&&q.originLocationIds.length===0)return[];
 const w:string[]=[VALID_RECEIVABLE_LINKAGE_SQL],p:SQLInputValue[]=[];
 if(q.customerId){w.push('rd.customer_id = ?');p.push(txt(q.customerId,'customerId'))}
 if(q.originLocationId!==undefined){w.push('rd.origin_location_id = ?');p.push(q.originLocationId)}
 if(q.originLocationIds){w.push(`rd.origin_location_id IN (${q.originLocationIds.map(()=>'?').join(',')})`);p.push(...q.originLocationIds)}
 if(q.dueBefore){w.push('rd.due_date <= ?');p.push(q.dueBefore)}
 if(q.includePaid!==true)w.push("rod.derived_status IN ('open','partial') AND rod.outstanding_minor > 0");
 if(q.cursor){
  const cursorDueDate=day(q.cursor.dueDate,'cursor.dueDate'),cursorInvoiceId=txt(q.cursor.invoiceId,'cursor.invoiceId');
  w.push('(rd.due_date > ? OR (rd.due_date = ? AND rd.id > ?))');p.push(cursorDueDate,cursorDueDate,cursorInvoiceId);
 }
 const sql=`SELECT rd.id,rd.document_no,rd.customer_id,c.display_name customer_name,rd.document_date,rd.due_date,rd.original_amount_minor,rd.original_amount_unknown,rd.initial_outstanding_minor,rod.outstanding_minor,rod.derived_status,rod.last_payment_at,rd.origin_location_id,rd.source_type,COALESCE(cp.hold_active,0) hold_active,cp.hold_valid_until
 FROM receivable_documents rd JOIN customers c ON c.id=rd.customer_id JOIN receivable_outstanding_projection rod ON rod.receivable_id=rd.id LEFT JOIN customer_credit_policies cp ON cp.customer_id=rd.customer_id
 ${w.length?'WHERE '+w.join(' AND '):''} ORDER BY rd.due_date,rd.id${q.limit===undefined?'':' LIMIT ?'}`;
 if(q.limit!==undefined)p.push(q.limit);
 return rows(db.prepare(sql),...p).map(r=>Object.freeze({
  invoiceId:txt(r.id,'id'),documentNo:txt(r.document_no,'document_no'),customerId:txt(r.customer_id,'customer_id'),customerName:txt(r.customer_name,'customer_name'),documentDate:txt(r.document_date,'document_date'),dueDate:txt(r.due_date,'due_date'),
  originalAmountMinor:r.original_amount_minor===null?null:minor(r.original_amount_minor,'original_amount_minor'),originalAmountUnknown:Number(r.original_amount_unknown)===1,
  initialOutstandingMinor:minor(r.initial_outstanding_minor,'initial_outstanding_minor'),outstandingAmountMinor:minor(r.outstanding_minor,'outstanding_minor'),daysOverdue:overdue(txt(r.due_date,'due_date'),asOf),originLocationId:Number(r.origin_location_id),
  sourceType:txt(r.source_type,'source_type') as ReceivableOpenItem['sourceType'],status:status(r.derived_status),lastPaymentDate:nullableText(r.last_payment_at,'last_payment_at'),
  manualHold:Object.freeze({active:Number(r.hold_active)===1,validUntil:nullableText(r.hold_valid_until,'hold_valid_until')})
 }));
}

export interface CustomerReceivableExposure{customerId:string;outstandingAmountMinor:string;openDocumentCount:number;maxOverdueDays:number;openDocuments:readonly ReceivableOpenItem[];creditState:{creditEnabled:boolean;holdActive:boolean;holdValidUntil:string|null}}
export function getCustomerReceivableExposure(db:DatabaseSync,customerId:string,asOfInput?:string):CustomerReceivableExposure{
 const id=txt(customerId,'customerId'),asOf=day(asOfInput??today(),'asOfDate');
 if(!db.prepare('SELECT id FROM customers WHERE id=?').get(id))throw new Error('customer not found');
 const docs=listOpenReceivableItems(db,{customerId:id,asOfDate:asOf});
 const total=docs.reduce((a,b)=>a+BigInt(b.outstandingAmountMinor),0n);
 const cp=db.prepare('SELECT credit_enabled,hold_active,hold_valid_until FROM customer_credit_policies WHERE customer_id=?').get(id) as Record<string,unknown>|undefined;
 return Object.freeze({customerId:id,outstandingAmountMinor:total.toString(),openDocumentCount:docs.length,maxOverdueDays:docs.reduce((a,b)=>Math.max(a,b.daysOverdue),0),openDocuments:Object.freeze(docs),creditState:Object.freeze({creditEnabled:!cp||Number(cp.credit_enabled)===1,holdActive:!!cp&&Number(cp.hold_active)===1,holdValidUntil:cp?nullableText(cp.hold_valid_until,'hold_valid_until'):null})});
}

function actorOf(r:Record<string,unknown>){return Object.freeze({userId:txt(r.actor_user_id,'actor_user_id'),sessionId:nullableText(r.actor_session_id,'actor_session_id'),deviceId:txt(r.actor_device_id,'actor_device_id'),locationId:nullableNumber(r.actor_location_id)})}
function allocation(r:Record<string,unknown>,withPayment=true){const out:Record<string,unknown>={id:txt(r.id,'allocation id'),lineNo:Number(r.line_no),receivableId:txt(r.receivable_id,'receivable_id'),allocationType:txt(r.allocation_type,'allocation_type'),amountMinor:minor(r.amount_minor,'amount_minor'),originLocationId:Number(r.origin_location_id),journalLineNo:nullableNumber(r.journal_line_no)};if(withPayment)Object.assign(out,{paymentDocumentId:txt(r.payment_document_id,'payment_document_id'),paymentNo:txt(r.payment_no,'payment_no'),paymentDocumentKind:txt(r.document_kind,'document_kind'),receivedAt:txt(r.received_at,'received_at'),createdAt:txt(r.created_at,'created_at')});return Object.freeze(out)}

export interface ReceivableDocumentDetail extends Omit<ReceivableOpenItem,'manualHold'>{saleRef:string|null;openingBalanceBatchId:string|null;openingBalanceLineNo:number|null;journalId:string;actor:{userId:string;sessionId:string|null;deviceId:string;locationId:number|null};dueDateSource:string;approvalId:string|null;policySnapshot:unknown|null;policySnapshotHash:string|null;allocations:readonly Record<string,unknown>[];cancellation:unknown|null}
export function getReceivableDocumentDetail(db:DatabaseSync,idInput:string,o:{includePolicySnapshot?:boolean}={}):ReceivableDocumentDetail{
 const id=txt(idInput,'invoiceId'),r=db.prepare('SELECT * FROM receivable_documents WHERE id=?').get(id) as Record<string,unknown>|undefined;
 const item=listOpenReceivableItems(db,{includePaid:true}).find(x=>x.invoiceId===id); if(!r||!item)throw new Error('receivable document not found');
 const allocs=rows(db.prepare('SELECT pa.*,pd.payment_no,pd.document_kind,pd.received_at FROM receivable_payment_allocations pa JOIN receivable_payment_documents pd ON pd.id=pa.payment_document_id WHERE pa.receivable_id=? ORDER BY pd.received_at,pa.line_no'),id).map(x=>allocation(x,true));
 const cr=one(db,'SELECT * FROM receivable_document_cancellations WHERE receivable_id=?',id);
 const cancellation=!cr?null:Object.freeze({
id:txt(cr.id,'id'),sourceReversalType:txt(cr.source_reversal_type,'source_reversal_type'),sourceReversalId:txt(cr.source_reversal_id,'source_reversal_id'),cancelledAmountMinor:minor(cr.cancelled_amount_minor,'cancelled_amount_minor'),reason:txt(cr.reason,'reason'),approvalId:nullableText(cr.approval_id,'approval_id'),journalId:txt(cr.journal_id,'journal_id'),actorUserId:txt(cr.actor_user_id,'actor_user_id'),actorDeviceId:txt(cr.actor_device_id,'actor_device_id'),createdAt:txt(cr.created_at,'created_at')});
 const {manualHold:_h,...base}=item;
 return Object.freeze({...base,saleRef:nullableText(r.sale_ref,'sale_ref'),openingBalanceBatchId:nullableText(r.opening_balance_batch_id,'opening_balance_batch_id'),openingBalanceLineNo:nullableNumber(r.opening_balance_line_no),journalId:txt(r.journal_id,'journal_id'),actor:actorOf(r),dueDateSource:txt(r.due_date_source,'due_date_source'),approvalId:nullableText(r.approval_id,'approval_id'),policySnapshot:o.includePolicySnapshot===true&&typeof r.policy_snapshot_json==='string'?JSON.parse(r.policy_snapshot_json):null,policySnapshotHash:nullableText(r.policy_snapshot_hash,'policy_snapshot_hash'),allocations:Object.freeze(allocs),cancellation});
}

export interface ReceivablePaymentDetail{id:string;paymentNo:string;customerId:string;documentKind:'payment'|'reversal';reversalOfPaymentId:string|null;collectionContext:'counter'|'backoffice';receivedAt:string;recordedAt:string;locationId:number;deviceId:string;cashSessionId:number|null;overpaymentOutcome:string;totalTenderedMinor:string;cashChangeMinor:string;totalAllocatedMinor:string;settlementReference:string|null;reason:string|null;approvalId:string|null;journalId:string;actor:{userId:string;sessionId:string|null;deviceId:string;locationId:number|null};policySnapshot:unknown|null;policySnapshotHash:string|null;tenders:readonly Record<string,unknown>[];allocations:readonly Record<string,unknown>[];reversal:{id:string;paymentNo:string;reason:string|null;journalId:string}|null}
export function getReceivablePaymentDetail(db:DatabaseSync,idInput:string,o:{includePolicySnapshot?:boolean}={}):ReceivablePaymentDetail{
 const id=txt(idInput,'paymentId'),r=one(db,'SELECT * FROM receivable_payment_documents WHERE id=?',id);
 if(!r)throw new Error('receivable payment not found');
 const tenders=rows(db.prepare('SELECT * FROM receivable_payment_tenders WHERE payment_document_id=? ORDER BY line_no'),id).map(t=>Object.freeze({
  id:txt(t.id,'tender id'),lineNo:Number(t.line_no),channelCode:txt(t.channel_code,'channel_code'),custody:txt(t.custody,'custody'),bankId:nullableNumber(t.bank_id),grossMinor:minor(t.gross_minor,'gross_minor'),changeMinor:minor(t.change_minor,'change_minor'),settlementBankId:nullableNumber(t.settlement_bank_id),settlementReference:nullableText(t.settlement_reference,'settlement_reference'),settlementStatus:txt(t.settlement_status,'settlement_status')
 }));
 const allocs=rows(db.prepare('SELECT * FROM receivable_payment_allocations WHERE payment_document_id=? ORDER BY line_no'),id).map(x=>allocation(x,false));
 const rr=db.prepare("SELECT id,payment_no,reason,journal_id FROM receivable_payment_documents WHERE reversal_of_payment_id=? AND document_kind='reversal'").get(id) as Record<string,unknown>|undefined;
 return Object.freeze({
  id,paymentNo:txt(r.payment_no,'payment_no'),customerId:txt(r.customer_id,'customer_id'),documentKind:txt(r.document_kind,'document_kind') as 'payment'|'reversal',reversalOfPaymentId:nullableText(r.reversal_of_payment_id,'reversal_of_payment_id'),collectionContext:txt(r.collection_context,'collection_context') as 'counter'|'backoffice',
  receivedAt:txt(r.received_at,'received_at'),recordedAt:txt(r.recorded_at,'recorded_at'),locationId:Number(r.location_id),deviceId:txt(r.device_id,'device_id'),cashSessionId:nullableNumber(r.cash_session_id),overpaymentOutcome:txt(r.overpayment_outcome,'overpayment_outcome'),
  totalTenderedMinor:minor(r.total_tendered_minor,'total_tendered_minor'),cashChangeMinor:minor(r.cash_change_minor,'cash_change_minor'),totalAllocatedMinor:minor(r.total_allocated_minor,'total_allocated_minor'),settlementReference:nullableText(r.settlement_reference,'settlement_reference'),reason:nullableText(r.reason,'reason'),approvalId:nullableText(r.approval_id,'approval_id'),journalId:txt(r.journal_id,'journal_id'),actor:actorOf(r),
  policySnapshot:o.includePolicySnapshot===true&&typeof r.payment_policy_snapshot_json==='string'?JSON.parse(r.payment_policy_snapshot_json):null,policySnapshotHash:nullableText(r.payment_policy_snapshot_hash,'payment_policy_snapshot_hash'),tenders:Object.freeze(tenders),allocations:Object.freeze(allocs),
  reversal:!rr?null:Object.freeze({id:txt(rr.id,'id'),paymentNo:txt(rr.payment_no,'payment_no'),reason:nullableText(rr.reason,'reason'),journalId:txt(rr.journal_id,'journal_id')})
 });
}
