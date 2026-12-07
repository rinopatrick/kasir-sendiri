import type { DatabaseSync } from 'node:sqlite';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { getCustomerReceivableExposure, getReceivableDocumentDetail, getReceivablePaymentDetail, listOpenReceivableItems } from '../receivables/read-models.ts';
import { ApiError, type RouteContext, type RouteDefinition, type RouteLocationSelector } from './router.ts';

function actor(c:RouteContext):ActorContext{if(!c.actor)throw new ApiError(401,'unauthenticated','authentication required');return c.actor}
function q(c:RouteContext){return new URL(c.request.url??'/','http://localhost').searchParams}
function handle<T>(work:()=>T):T{try{return work()}catch(e){if(e instanceof ApiError)throw e;if(e instanceof Error){if(e.message==='customer not found')throw new ApiError(404,'not_found','customer not found');if(e.message==='receivable document not found'||e.message==='receivable payment not found')throw new ApiError(404,'not_found',e.message);throw new ApiError(400,'validation',e.message.length<160?e.message:'invalid request')}throw e}}
function num(v:string|null):number|undefined{if(v===null)return undefined;if(!/^\d+$/.test(v))throw new TypeError('originLocationId must be positive integer');return Number(v)}
function scopedLocations(db:DatabaseSync,a:ActorContext,explicit?:number):number[]{if(explicit!==undefined)return[explicit];const ids=(db.prepare('SELECT id FROM locations WHERE id<>0 ORDER BY id').all() as Array<{id:number}>).map(x=>Number(x.id));if(a.locationId!==null)return canAccessLocation(db,a,a.locationId)?[a.locationId]:[];return ids.filter(id=>canAccessLocation(db,a,id))}
function canReadPolicy(db:DatabaseSync,a:ActorContext,locationId:number|null){return requireCapability(db,a,'customer.credit_policy.write',{locationId}).allowed}
function route(method:RouteDefinition['method'],path:string,handler:RouteDefinition['handler'],location?:RouteLocationSelector):RouteDefinition{return{method,path,permission:'piutang.read',auth:'required',csrf:false,handler,...(location?{location}:{})}}

const documentLocation:RouteLocationSelector=({db,params})=>{const r=db.prepare('SELECT origin_location_id FROM receivable_documents WHERE id=?').get(params.id) as {origin_location_id:number}|undefined;return r?Number(r.origin_location_id):undefined};
const paymentLocations:RouteLocationSelector=({db,params})=>{const locations=new Set<number>();const p=db.prepare('SELECT location_id FROM receivable_payment_documents WHERE id=?').get(params.id) as {location_id:number}|undefined;if(p)locations.add(Number(p.location_id));for(const r of db.prepare('SELECT DISTINCT origin_location_id FROM receivable_payment_allocations WHERE payment_document_id=?').all(params.id) as Array<{origin_location_id:number}>)locations.add(Number(r.origin_location_id));return[...locations]};
const openItemsLocation:RouteLocationSelector=({request})=>{const raw=new URL(request.url??'/','http://localhost').searchParams.get('originLocationId');return raw===null?undefined:num(raw)};

export function receivablesRoutes():RouteDefinition[]{
 return[
  route('GET','/api/piutang/open-items',c=>handle(()=>{
   const a=actor(c),query=q(c),explicit=num(query.get('originLocationId'));
   const locations=scopedLocations(c.db,a,explicit);
   const items=listOpenReceivableItems(c.db,{
    ...(query.get('customerId')?{customerId:query.get('customerId')!}:{}),...(explicit!==undefined?{originLocationId:explicit}:{}),...(query.get('dueBefore')?{dueBefore:query.get('dueBefore')!}:{}),
    includePaid:query.get('includePaid')==='true',...(query.get('asOfDate')?{asOfDate:query.get('asOfDate')!}:{}),originLocationIds:locations
   });
   return{items,asOfDate:query.get('asOfDate')??new Date().toISOString().slice(0,10)};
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
