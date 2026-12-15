import { Buffer } from 'node:buffer';
import type { DatabaseSync } from 'node:sqlite';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { parseMoneyMinorString } from '../lib/exact-values.ts';
import { getCustomerReceivableExposure, getReceivableDocumentDetail, getReceivablePaymentDetail, listOpenReceivableItems } from '../receivables/read-models.ts';
import { postReceivablePayment, reverseReceivablePayment, receivablePaymentBackdateApprovalPayload, receivablePaymentReversalApprovalPayload, type PostReceivablePaymentInput, type ReverseReceivablePaymentInput } from '../receivables/receivable-service.ts';
import { ApiError, type RouteContext, type RouteDefinition, type RouteLocationSelector } from './router.ts';
import { csvDownload, receivableAgingCsvRows } from './report-csv.ts';
import { assertNoDuplicateQueryKeys } from './query-validation.ts';

function actor(c:RouteContext):ActorContext{if(!c.actor)throw new ApiError(401,'unauthenticated','authentication required');return c.actor}
function q(c:RouteContext){const params=new URL(c.request.url??'/','http://localhost').searchParams;assertNoDuplicateQueryKeys(params);return params}
function handle<T>(work:()=>T):T{try{return work()}catch(e){if(e instanceof ApiError)throw e;if(e instanceof Error){if(e.message==='customer not found')throw new ApiError(404,'not_found','customer not found');if(e.message==='receivable document not found'||e.message==='receivable payment not found')throw new ApiError(404,'not_found',e.message);throw new ApiError(400,'validation',e.message.length<160?e.message:'invalid request')}throw e}}
function num(v:string|null):number|undefined{if(v===null)return undefined;if(!/^\d+$/.test(v))throw new TypeError('originLocationId must be positive integer');return Number(v)}
const OPEN_ITEMS_PAGE_LIMIT=500;
function openItemsLimit(v:string|null):number{if(v===null)return OPEN_ITEMS_PAGE_LIMIT;if(!/^\d+$/.test(v)||Number(v)<=0)throw new TypeError('limit must be positive integer');return Math.min(Number(v),OPEN_ITEMS_PAGE_LIMIT)}
function encodeOpenItemsCursor(item:{dueDate:string;invoiceId:string}):string{return Buffer.from(JSON.stringify({dueDate:item.dueDate,invoiceId:item.invoiceId}),'utf8').toString('base64url')}
function decodeOpenItemsCursor(raw:string):{dueDate:string;invoiceId:string}{
 let value:unknown;try{value=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'))}catch{throw new TypeError('cursor must be a valid open-items cursor')}
 if(typeof value!=='object'||value===null||Array.isArray(value))throw new TypeError('cursor must be a valid open-items cursor');
 const cursor=value as Record<string,unknown>;
 if(Object.keys(cursor).length!==2||typeof cursor.dueDate!=='string'||typeof cursor.invoiceId!=='string'||cursor.invoiceId.trim()==='')throw new TypeError('cursor must be a valid open-items cursor');
 return{dueDate:cursor.dueDate,invoiceId:cursor.invoiceId};
}
function scopedLocations(db:DatabaseSync,a:ActorContext,explicit?:number):number[]{if(explicit!==undefined)return[explicit];const ids=(db.prepare('SELECT id FROM locations WHERE id<>0 ORDER BY id').all() as Array<{id:number}>).map(x=>Number(x.id));if(a.locationId!==null)return canAccessLocation(db,a,a.locationId)?[a.locationId]:[];return ids.filter(id=>canAccessLocation(db,a,id))}
function canReadPolicy(db:DatabaseSync,a:ActorContext,locationId:number|null){return requireCapability(db,a,'customer.credit_policy.write',{locationId}).allowed}
function route(method:RouteDefinition['method'],path:string,handler:RouteDefinition['handler'],location?:RouteLocationSelector):RouteDefinition{return{method,path,permission:'piutang.read',auth:'required',csrf:false,handler,...(location?{location}:{})}}


function paymentBody(body:unknown):PostReceivablePaymentInput{
 if(typeof body!=='object'||body===null||Array.isArray(body))throw new TypeError('request body must be an object');
 const b=body as Record<string,unknown>,allowed=new Set(['customerId','collectionContext','locationId','deviceId','cashSessionId','receivedAt','tenders','allocations','overpaymentOutcome','settlementReference','reason','approvalId','approvalCode','idempotencyKey']);
 for(const k of Object.keys(b))if(!allowed.has(k))throw new TypeError(`request body contains unknown key ${k}`);
 const text=(k:string,required=true)=>{const v=b[k];if((v===undefined||v===null)&&!required)return undefined;if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${k} must be non-empty string`);return v};
 const numOrNull=(k:string)=>{const v=b[k];if(v===undefined||v===null)return null;if(!Number.isSafeInteger(v)||(v as number)<=0)throw new TypeError(`${k} must be positive integer`);return v as number};
 const money=(v:unknown,label:string)=>{if(typeof v!=='string')throw new TypeError(`${label} must be decimal minor string`);return parseMoneyMinorString(v).units};
 if(!Array.isArray(b.tenders)||b.tenders.length===0)throw new TypeError('tenders must be non-empty array');
 if(!Array.isArray(b.allocations)||b.allocations.length===0)throw new TypeError('allocations must be non-empty array');
 const tenders=b.tenders.map((x,i)=>{
  if(typeof x!=='object'||x===null||Array.isArray(x))throw new TypeError(`tenders[${i}] must be object`);const t=x as Record<string,unknown>;
  for(const k of Object.keys(t))if(!['channelCode','grossMinor','changeMinor','bankId','settlementReference'].includes(k))throw new TypeError(`tenders[${i}] contains unknown key ${k}`);
  if(typeof t.channelCode!=='string'||t.channelCode.trim()==='')throw new TypeError(`tenders[${i}].channelCode must be non-empty string`);
  const bankId=t.bankId===undefined||t.bankId===null?undefined:(Number.isSafeInteger(t.bankId)&&(t.bankId as number)>0?t.bankId as number:undefined);
  if(t.bankId!==undefined&&t.bankId!==null&&bankId===undefined)throw new TypeError(`tenders[${i}].bankId must be positive integer`);
  const ref=t.settlementReference;if(ref!==undefined&&ref!==null&&typeof ref!=='string')throw new TypeError(`tenders[${i}].settlementReference must be string or null`);
  return{channelCode:t.channelCode,grossMinor:money(t.grossMinor,`tenders[${i}].grossMinor`),changeMinor:t.changeMinor===undefined?0n:money(t.changeMinor,`tenders[${i}].changeMinor`),...(bankId===undefined?{}:{bankId}),settlementReference:ref===undefined?null:ref as string|null};
 });
 const allocations=b.allocations.map((x,i)=>{
  if(typeof x!=='object'||x===null||Array.isArray(x))throw new TypeError(`allocations[${i}] must be object`);const a=x as Record<string,unknown>;
  for(const k of Object.keys(a))if(!['receivableId','amountMinor'].includes(k))throw new TypeError(`allocations[${i}] contains unknown key ${k}`);
  if(typeof a.receivableId!=='string'||a.receivableId.trim()==='')throw new TypeError(`allocations[${i}].receivableId must be non-empty string`);
  return{receivableId:a.receivableId,amountMinor:money(a.amountMinor,`allocations[${i}].amountMinor`)};
 });
 const collectionContext=text('collectionContext');if(collectionContext!=='counter'&&collectionContext!=='backoffice')throw new TypeError('collectionContext invalid');
 const locationId=b.locationId;if(!Number.isSafeInteger(locationId)||(locationId as number)<=0)throw new TypeError('locationId must be positive integer');
 const outcome=b.overpaymentOutcome;if(outcome!==undefined&&outcome!==null&&!['none','cash_change','rejected','deposit'].includes(String(outcome)))throw new TypeError('overpaymentOutcome invalid');
 for(const k of ['settlementReference','reason','approvalId','approvalCode','receivedAt']){const v=b[k];if(v!==undefined&&v!==null&&typeof v!=='string')throw new TypeError(`${k} must be string or null`)}
 return{customerId:text('customerId')!,collectionContext:collectionContext as 'counter'|'backoffice',locationId:locationId as number,deviceId:text('deviceId')!,cashSessionId:numOrNull('cashSessionId'),...(b.receivedAt===undefined||b.receivedAt===null?{}:{receivedAt:b.receivedAt as string}),tenders,allocations,...(outcome===undefined||outcome===null?{}:{overpaymentOutcome:outcome as never}),settlementReference:b.settlementReference===undefined?null:b.settlementReference as string|null,reason:b.reason===undefined?null:b.reason as string|null,approvalId:b.approvalId===undefined?null:b.approvalId as string|null,approvalCode:b.approvalCode===undefined?null:b.approvalCode as string|null,idempotencyKey:text('idempotencyKey')!};
}
function paymentApiError(error:unknown,input?:PostReceivablePaymentInput,actorContext?:ActorContext):never{
 if(!(error instanceof Error))throw error;const m=error.message;
 if(m==='access denied'||m.includes('location scope mismatch'))throw new ApiError(403,'forbidden','access denied');
 if(m==='approval required'){
  const details=input!==undefined&&actorContext!==undefined?{approvalRequest:{actionType:'piutang.payment.backdate',reason:input.reason??'backdated receivable payment',payload:receivablePaymentBackdateApprovalPayload(input,actorContext.userId)}}:{};
  throw new ApiError(409,'approval_required','approval required by policy for backdated payment',details);
 }
 if(m==='backdate policy blocked')throw new ApiError(409,'policy_blocked','backdate policy blocked');
 if(m==='idempotency key conflict')throw new ApiError(409,'conflict','idempotency key conflict');
 if(m==='approval evidence incomplete')throw new ApiError(400,'validation',m);
 if(m.includes('payment channel not found')||m.includes('credit receivable channel'))throw new ApiError(400,'channel_invalid',m);
 if(m.includes('settlement bank')||m.includes('drawer/custody metadata conflict'))throw new ApiError(400,'custody_invalid',m);
 if(m.includes('settlement reference required'))throw new ApiError(400,'settlement_reference_required','settlement reference required for backoffice non-cash tender');
 if(m.includes('bank_direct forbidden'))throw new ApiError(400,'bank_direct_unverified_forbidden','bank_direct is forbidden for an unverified backoffice payment');
 if(m.includes('drawer session')||m.includes('drawer channel'))throw new ApiError(409,'drawer_invalid',m);
 if(m.includes('not found'))throw new ApiError(404,'not_found',m);
 if(m.startsWith('approval')||m.includes('approval '))throw new ApiError(409,'approval_invalid',m);
 throw new ApiError(400,'validation',m.length<180?m:'invalid request');
}
function handlePostPayment(c:RouteContext){
 const a=actor(c);let input:PostReceivablePaymentInput|undefined;
 try{
  input=paymentBody(c.body);
  const result=postReceivablePayment(c.db,input,a);
  return{status:result.replay?200:201,body:result};
 }catch(error){
  writeAuditEvent(c.db,{actor:a,action:'receivable.payment_denied',objectType:'receivable_payment',...(input?.approvalId?{approvalId:input.approvalId}:{}),...(input?.idempotencyKey?{correlationId:input.idempotencyKey}:{}),networkContext:c.networkContext,outcome:error instanceof Error&&(error.message==='access denied'||error.message==='approval required'||error.message==='backdate policy blocked')?'denied':'error',reason:error instanceof Error?error.message.slice(0,180):'unknown error',after:{idempotencyKey:input?.idempotencyKey??null,collectionContext:input?.collectionContext??null,locationId:input?.locationId??null}});
  paymentApiError(error,input,a);
 }
}
function reversalBody(body:unknown):ReverseReceivablePaymentInput{
 if(typeof body!=='object'||body===null||Array.isArray(body))throw new TypeError('request body must be an object');
 const b=body as Record<string,unknown>,allowed=new Set(['reason','mirrorOriginalTenders','collectionContext','locationId','deviceId','cashSessionId','approvalId','approvalCode','idempotencyKey']);
 for(const k of Object.keys(b))if(!allowed.has(k))throw new TypeError(`request body contains unknown key ${k}`);
 const text=(k:string)=>{const v=b[k];if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${k} must be non-empty string`);return v};
 const numOrNull=(k:string)=>{const v=b[k];if(v===undefined||v===null)return null;if(!Number.isSafeInteger(v)||(v as number)<=0)throw new TypeError(`${k} must be positive integer`);return v as number};
 const locationId=b.locationId;if(!Number.isSafeInteger(locationId)||(locationId as number)<=0)throw new TypeError('locationId must be positive integer');
 const collectionContext=text('collectionContext');if(collectionContext!=='counter'&&collectionContext!=='backoffice')throw new TypeError('collectionContext invalid');
 for(const k of ['approvalId','approvalCode']){const v=b[k];if(v!==undefined&&v!==null&&typeof v!=='string')throw new TypeError(`${k} must be string or null`)}
 return{reason:text('reason'),mirrorOriginalTenders:b.mirrorOriginalTenders as true,collectionContext:collectionContext as 'counter'|'backoffice',locationId:locationId as number,deviceId:text('deviceId'),cashSessionId:numOrNull('cashSessionId'),approvalId:b.approvalId===undefined?null:b.approvalId as string|null,approvalCode:b.approvalCode===undefined?null:b.approvalCode as string|null,idempotencyKey:text('idempotencyKey')};
}
function reversalApiError(error:unknown,c:RouteContext,input?:ReverseReceivablePaymentInput,actorContext?:ActorContext):never{
 if(!(error instanceof Error))throw error;const m=error.message;
 if(m==='access denied'||m.includes('location scope mismatch'))throw new ApiError(403,'forbidden','access denied');
 if(m==='approval required'){
  const details=input!==undefined&&actorContext!==undefined?{approvalRequest:{actionType:'piutang.payment.reverse',reason:input.reason,payload:receivablePaymentReversalApprovalPayload(c.db,c.params.id!,input,actorContext.userId)}}:{};
  throw new ApiError(409,'approval_required','approval required by policy for payment reversal',details);
 }
 if(m==='reversal policy blocked')throw new ApiError(409,'policy_blocked','reversal policy blocked');
 if(m==='idempotency key conflict')throw new ApiError(409,'conflict','idempotency key conflict');
 if(m==='receivable payment already reversed')throw new ApiError(409,'already_reversed','receivable payment already reversed');
 if(m==='reversal target must be an original payment')throw new ApiError(409,'invalid_state',m);
 if(m==='approval evidence incomplete')throw new ApiError(400,'validation',m);
 if(m.includes('drawer session')||m.includes('drawer channel'))throw new ApiError(409,'drawer_invalid',m);
 if(m.includes('not found'))throw new ApiError(404,'not_found',m);
 if(m.startsWith('approval')||m.includes('approval '))throw new ApiError(409,'approval_invalid',m);
 throw new ApiError(400,'validation',m.length<180?m:'invalid request');
}
function handleReversePayment(c:RouteContext){
 const a=actor(c);let input:ReverseReceivablePaymentInput|undefined;
 try{
  input=reversalBody(c.body);
  const result=reverseReceivablePayment(c.db,c.params.id!,input,a);
  return{status:result.replay?200:201,body:result};
 }catch(error){
  writeAuditEvent(c.db,{actor:a,action:'receivable.payment_reversal_denied',objectType:'receivable_payment',objectId:c.params.id??null,...(input?.approvalId?{approvalId:input.approvalId}:{}),...(input?.idempotencyKey?{correlationId:input.idempotencyKey}:{}),networkContext:c.networkContext,outcome:error instanceof Error&&(error.message==='access denied'||error.message==='approval required'||error.message==='reversal policy blocked')?'denied':'error',reason:error instanceof Error?error.message.slice(0,180):'unknown error',after:{targetPaymentId:c.params.id??null,idempotencyKey:input?.idempotencyKey??null,collectionContext:input?.collectionContext??null,locationId:input?.locationId??null}});
  reversalApiError(error,c,input,a);
 }
}

const createPaymentLocation:RouteLocationSelector=({body})=>{if(typeof body==='object'&&body!==null&&!Array.isArray(body)){const v=(body as Record<string,unknown>).locationId;if(Number.isSafeInteger(v))return v as number}return undefined};

const documentLocation:RouteLocationSelector=({db,params})=>{const r=db.prepare('SELECT origin_location_id FROM receivable_documents WHERE id=?').get(params.id) as {origin_location_id:number}|undefined;return r?Number(r.origin_location_id):undefined};
const paymentLocations:RouteLocationSelector=({db,params})=>{const locations=new Set<number>();const p=db.prepare('SELECT location_id FROM receivable_payment_documents WHERE id=?').get(params.id) as {location_id:number}|undefined;if(p)locations.add(Number(p.location_id));for(const r of db.prepare('SELECT DISTINCT origin_location_id FROM receivable_payment_allocations WHERE payment_document_id=?').all(params.id) as Array<{origin_location_id:number}>)locations.add(Number(r.origin_location_id));return[...locations]};
const openItemsLocation:RouteLocationSelector=({request})=>{const params=new URL(request.url??'/','http://localhost').searchParams;assertNoDuplicateQueryKeys(params,['originLocationId']);const raw=params.get('originLocationId');return raw===null?undefined:num(raw)};

export function receivablesRoutes():RouteDefinition[]{
 return[
  {method:'POST',path:'/api/piutang/payments',permission:'piutang.payment.create',auth:'required',csrf:true,location:createPaymentLocation,handler:handlePostPayment},
  {method:'POST',path:'/api/piutang/payments/:id/reverse',permission:'piutang.payment.reverse',auth:'required',csrf:true,location:paymentLocations,handler:handleReversePayment},
  route('GET','/api/piutang/open-items',c=>handle(()=>{
   const a=actor(c),query=q(c),explicit=num(query.get('originLocationId'));
   const locations=scopedLocations(c.db,a,explicit),limit=openItemsLimit(query.get('limit'));
   const cursor=query.get('cursor')===null?null:decodeOpenItemsCursor(query.get('cursor')!);
   const rows=listOpenReceivableItems(c.db,{
    ...(query.get('customerId')?{customerId:query.get('customerId')!}:{}),...(explicit!==undefined?{originLocationId:explicit}:{}),...(query.get('dueBefore')?{dueBefore:query.get('dueBefore')!}:{}),
    includePaid:query.get('includePaid')==='true',...(query.get('asOfDate')?{asOfDate:query.get('asOfDate')!}:{}),originLocationIds:locations,...(cursor===null?{}:{cursor}),limit:limit+1
   });
   const items=rows.slice(0,limit),nextCursor=rows.length>limit&&items.length>0?encodeOpenItemsCursor(items[items.length-1]):null;
   return{items,nextCursor,asOfDate:query.get('asOfDate')??new Date().toISOString().slice(0,10)};
  }),openItemsLocation),
  route('GET','/api/piutang/open-items/export',c=>handle(()=>{
   const a=actor(c),query=q(c),explicit=num(query.get('originLocationId'));
   const locations=scopedLocations(c.db,a,explicit);
   const rows=listOpenReceivableItems(c.db,{
    ...(query.get('customerId')?{customerId:query.get('customerId')!}:{}),...(explicit!==undefined?{originLocationId:explicit}:{}),...(query.get('dueBefore')?{dueBefore:query.get('dueBefore')!}:{}),
    includePaid:query.get('includePaid')==='true',...(query.get('asOfDate')?{asOfDate:query.get('asOfDate')!}:{}),originLocationIds:locations
   });
   const asOfDate=query.get('asOfDate')??new Date().toISOString().slice(0,10);
   return csvDownload(`piutang-aging-${asOfDate}.csv`,receivableAgingCsvRows(rows));
  }),openItemsLocation),
  route('GET','/api/piutang/customers/:customerId/exposure',c=>handle(()=>{
   const query=q(c);return getCustomerReceivableExposure(c.db,c.params.customerId!,query.get('asOfDate')??undefined)
  })),
  route('GET','/api/piutang/documents/:id',c=>handle(()=>{
   const row=c.db.prepare('SELECT origin_location_id FROM receivable_documents WHERE id=?').get(c.params.id) as {origin_location_id:number}|undefined;
   return getReceivableDocumentDetail(c.db,c.params.id!,{includePolicySnapshot:row!==undefined&&canReadPolicy(c.db,actor(c),Number(row.origin_location_id))})
  }),documentLocation),
  route('GET','/api/piutang/payments/:id',c=>handle(()=>{
   const row=c.db.prepare('SELECT location_id FROM receivable_payment_documents WHERE id=?').get(c.params.id) as {location_id:number}|undefined;
   return getReceivablePaymentDetail(c.db,c.params.id!,{includePolicySnapshot:row!==undefined&&canReadPolicy(c.db,actor(c),Number(row.location_id))})
  }),paymentLocations),
 ];
}
