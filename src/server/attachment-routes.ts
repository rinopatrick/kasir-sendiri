import { canAccessLocation } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { resolveAttachmentTarget } from '../attachments/object-registry.ts';
import { createAttachment, listAttachments, quarantineAttachment, readAttachmentBytes, readAttachmentDetail, reviewAttachment, tombstoneAttachment } from '../attachments/service.ts';
import { resolveAttachmentRoot, type AttachmentStorageRoot } from '../attachments/storage.ts';
import { AttachmentError } from '../attachments/types.ts';
import { ApiError, type RouteContext, type RouteDefinition } from './router.ts';

const CREATE_BODY_CAP = 4*1024*1024;
function actor(c:RouteContext):ActorContext{if(c.actor===null)throw new ApiError(401,'unauthenticated','authentication required');return c.actor}
function storage():AttachmentStorageRoot{return resolveAttachmentRoot({configuredRoot:process.env.KASIR_DATA_ROOT})}
function mapError(error:unknown):never{
 if(error instanceof AttachmentError){
  if(error.code==='validation'||error.code==='invalid_base64')throw new ApiError(400,'invalid_request','invalid request');
  if(error.code==='invalid_attachment_target')throw new ApiError(400,'invalid_attachment_target','invalid attachment target');
  if(error.code==='unsupported_media_type'||error.code==='mime_mismatch'||error.code==='empty_attachment')throw new ApiError(400,'unsupported_file_type','unsupported file type');
  if(error.code==='attachment_too_large')throw new ApiError(413,'attachment_file_too_large','attachment file too large');
  if(error.code==='attachment_target_quota_exceeded')throw new ApiError(409,'attachment_limit_exceeded','attachment limit exceeded');
  if(error.code==='attachment_storage_quota_exceeded')throw new ApiError(507,'attachment_storage_quota_exceeded','attachment storage quota exceeded');
  if(error.code==='attachment_not_found')throw new ApiError(404,'attachment_not_found','attachment not found');
  if(error.code==='attachment_blob_unavailable'||error.code==='attachment_quarantined')throw new ApiError(410,'attachment_blob_unavailable','attachment bytes unavailable');
  if(error.code==='idempotency_conflict'||error.code==='conflict'||error.code==='attachment_storage_conflict')throw new ApiError(409,'conflict','resource conflict');
  if(error.code==='permission_denied')throw new ApiError(403,'forbidden','access denied');
 }
 throw error;
}
function handle<T>(work:()=>T):T{try{return work()}catch(e){mapError(e)}}
function publicCreate<T extends{storageKey:string}>(value:T):Omit<T,'storageKey'>{const{storageKey:_,...rest}=value;return rest}
function createRateLimiter():(c:RouteContext,key:string)=>void{
 const buckets=new Map<string,{windowStartedAt:number;persistedBaseline:number;count:number}>();
 return(c,key)=>{
  const existing=c.db.prepare('SELECT 1 AS found FROM attachments WHERE upload_idempotency_key=? UNION SELECT 1 AS found FROM attachment_events WHERE event_idempotency_key=?').get(key,`${key}:deduplicated`);
  if(existing!==undefined)return;
  const now=Date.now();
  const userId=actor(c).userId;
  const windowStartedAt=Math.floor(now/60_000)*60_000;
  const prior=buckets.get(userId);
  let bucket=prior!==undefined&&prior.windowStartedAt===windowStartedAt?prior:undefined;
  if(bucket===undefined){
    const persistedBaseline=Number((c.db.prepare('SELECT COUNT(*) AS count FROM attachments WHERE uploaded_by=? AND uploaded_at>=?').get(userId,new Date(windowStartedAt).toISOString()) as {count:number}).count);
    bucket={windowStartedAt,persistedBaseline,count:0};
  }
  if(bucket.persistedBaseline+bucket.count>=20)throw new ApiError(429,'attachment_rate_limited','attachment create rate limit exceeded');
  bucket.count+=1;buckets.set(userId,bucket);
 };
}
function byteHeaders(id:string,mime:string):Record<string,string>{
 const ext=mime==='image/jpeg'?'jpg':mime==='image/webp'?'webp':'png';
 return{'content-type':mime,'x-content-type-options':'nosniff','content-disposition':`inline; filename="attachment-${id}.${ext}"`,'cache-control':'private, no-store','content-security-policy':'sandbox'};
}
function keyOf(body:unknown):string|null{if(typeof body==='object'&&body!==null&&!Array.isArray(body)){const key=(body as Record<string,unknown>).idempotencyKey;return typeof key==='string'?key:null}return null}

type LocationInput=Parameters<NonNullable<RouteDefinition['location']>>[0];
function gateLocation(db:LocationInput['db'],actor:ActorContext):number|null{
 if(actor.locationId!==null)return actor.locationId;
 const row=db.prepare('SELECT id FROM locations WHERE id<>0 ORDER BY id LIMIT 1').get() as {id:number}|undefined;
 return row===undefined?null:Number(row.id);
}
function createLocation({db,body,actor}:LocationInput):number|null|undefined{
 try{const target=(body as Record<string,unknown>).target as Record<string,unknown>;const resolved=resolveAttachmentTarget(db,target.type,target.id);return canAccessLocation(db,actor,resolved.locationId)?resolved.locationId:gateLocation(db,actor)}catch{return gateLocation(db,actor)}
}
function attachmentLocation({db,params,actor}:LocationInput):number|null|undefined{
 const row=db.prepare('SELECT location_id FROM attachments WHERE id=?').get(params.id) as {location_id:number}|undefined;
 return row===undefined?gateLocation(db,actor):(canAccessLocation(db,actor,Number(row.location_id))?Number(row.location_id):gateLocation(db,actor));
}
function listLocation({db,actor}:LocationInput):number|null|undefined{return gateLocation(db,actor)}

export function attachmentRoutes():RouteDefinition[]{const rateLimitCreate=createRateLimiter();return[
 {method:'POST',path:'/api/attachments',permission:'attachment.create',auth:'required',csrf:true,maxBodyBytes:CREATE_BODY_CAP,bodyTooLargeCode:'attachment_file_too_large',location:createLocation,handler:c=>handle(()=>{const key=keyOf(c.body);if(key!==null)rateLimitCreate(c,key);return{status:201,body:publicCreate(createAttachment(c.db,actor(c),c.body,storage()))}})},
 {method:'GET',path:'/api/attachments',permission:'attachment.read_own',alternativePermissions:['attachment.read'],auth:'required',csrf:false,location:listLocation,handler:c=>handle(()=>{const q=new URL(c.request.url??'/','http://localhost').searchParams;return{items:listAttachments(c.db,actor(c),{...(q.get('objectType')?{objectType:q.get('objectType')!}:{}),...(q.get('objectId')?{objectId:q.get('objectId')!}:{}),...(q.get('purpose')?{purpose:q.get('purpose')!}:{})})}})},
 {method:'GET',path:'/api/attachments/:id',permission:'attachment.read_own',alternativePermissions:['attachment.read'],auth:'required',csrf:false,location:attachmentLocation,handler:c=>handle(()=>readAttachmentDetail(c.db,actor(c),c.params.id!))},
 {method:'GET',path:'/api/attachments/:id/bytes',permission:'attachment.read_own',alternativePermissions:['attachment.read'],auth:'required',csrf:false,location:attachmentLocation,handler:c=>handle(()=>{const bytes=readAttachmentBytes(c.db,actor(c),c.params.id!,storage());const row=c.db.prepare('SELECT mime_type FROM attachments WHERE id=?').get(c.params.id!) as {mime_type:string};return{binaryBody:bytes,headers:byteHeaders(c.params.id!,row.mime_type)}})},
 {method:'POST',path:'/api/attachments/:id/review',permission:'attachment.review',auth:'required',csrf:true,location:attachmentLocation,handler:c=>handle(()=>reviewAttachment(c.db,actor(c),c.params.id!,c.body))},
 {method:'POST',path:'/api/attachments/:id/tombstone',permission:'attachment.tombstone',auth:'required',csrf:true,location:attachmentLocation,handler:c=>handle(()=>tombstoneAttachment(c.db,actor(c),c.params.id!,c.body))},
 {method:'POST',path:'/api/attachments/:id/quarantine',permission:'attachment.quarantine',auth:'required',csrf:true,location:attachmentLocation,handler:c=>handle(()=>quarantineAttachment(c.db,actor(c),c.params.id!,c.body))},
]}
