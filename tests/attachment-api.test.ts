import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const png=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]).toString('base64');
async function fixture(){const dataRoot=mkdtempSync(join(tmpdir(),'kasir-attachment-api-'));process.env.KASIR_DATA_ROOT=dataRoot;const db=new DatabaseSync(':memory:');applyMigrations(db);ensureDevSeed(db);const server=createServer(db);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));return{db,server,dataRoot,port:(server.address() as AddressInfo).port}}
function call(port:number,method:string,path:string,body?:unknown,headers:Record<string,string>={}){return new Promise<{status:number;json:any;text:string;body:Buffer;headers:Record<string,unknown>}>((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},res=>{const chunks:Buffer[]=[];res.on('data',c=>chunks.push(Buffer.from(c)));res.on('end',()=>{const text=Buffer.concat(chunks).toString('utf8');let json=null;try{json=JSON.parse(text)}catch{}resolve({status:res.statusCode??0,json,text,body:Buffer.concat(chunks),headers:res.headers as Record<string,unknown>})})});req.on('error',reject);req.end(payload)})}
async function close(server:Server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()))}
function cookies(headers:Record<string,unknown>){const v=headers['set-cookie'];return Array.isArray(v)?v.map(x=>String(x).split(';')[0]).join('; '):''}
async function ownerAuth(port:number){const boot=await call(port,'POST','/api/auth/bootstrap-owner',{username:'owner',displayName:'Owner',password:'owner test password',deviceName:'owner device',locationId:1});assert.equal(boot.status,201);return{actor:boot.json,cookie:cookies(boot.headers),'x-csrf-token':boot.json.csrfToken}}
function sale(db:DatabaseSync,userId:string,deviceId:string){db.prepare('INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,?,0,?,\'open-api\')').run(userId,deviceId);db.prepare('INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES (\'sale-api\',\'sale-key\',1,1,100,100,0,?,?)').run(userId,deviceId)}
function upload(key='api-up-1',target='sale-api'){return{idempotencyKey:key,target:{type:'sale_document',id:target},purpose:'transaction_document',fileName:'bukti.png',captureSource:'file_picker',mimeType:'image/png',bytesBase64:png}}

test('attachment API enforces auth csrf exact validation create read bytes lifecycle and security headers',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  assert.equal((await call(port,'POST','/api/attachments',upload())).status,401);
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  assert.equal((await call(port,'POST','/api/attachments',upload(),{cookie:auth.cookie})).status,403);
  const created=await call(port,'POST','/api/attachments',upload(),auth);
  assert.equal(created.status,201);assert.equal(created.json.status,'active');assert.equal(created.json.links.length,1);
  const id=created.json.attachmentId;
  const detail=await call(port,'GET',`/api/attachments/${id}`,undefined,auth);assert.equal(detail.status,200);assert.equal(detail.json.attachmentId,id);
  const auditRows=db.prepare("SELECT before_json,after_json,network_context_json FROM audit_events WHERE action LIKE 'attachment.%'").all() as Array<Record<string,string|null>>;
  assert.equal(auditRows.some(row=>Object.values(row).some(value=>typeof value==='string'&&(value.includes('bukti.png')||value.includes(png)))),false);
  const bytes=await call(port,'GET',`/api/attachments/${id}/bytes`,undefined,auth);
  assert.equal(bytes.status,200);assert.equal(bytes.headers['content-type'],'image/png');assert.equal(bytes.headers['x-content-type-options'],'nosniff');assert.equal(bytes.headers['content-security-policy'],"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; sandbox");assert.equal(bytes.headers['referrer-policy'],'no-referrer');assert.equal(bytes.headers['cross-origin-resource-policy'],'same-origin');assert.equal(bytes.headers['permissions-policy'],'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()');assert.equal(bytes.headers['cache-control'],'private, no-store');
  assert.deepEqual(bytes.body,Buffer.from(png,'base64'));
  const missing=await call(port,'POST','/api/attachments',{...upload('missing-target'),target:{type:'sale_document',id:'missing'}},auth);
  assert.equal(missing.status,400);assert.equal(missing.json.code,'invalid_attachment_target');
  const unknown=await call(port,'POST','/api/attachments',{...upload('unknown-field'),unexpected:true},auth);
  assert.equal(unknown.status,400);assert.equal(unknown.json.code,'invalid_request');
  const spoof=await call(port,'POST','/api/attachments',{...upload('spoof'),bytesBase64:Buffer.from('<script>').toString('base64')},auth);
  assert.equal(spoof.status,400);assert.equal(spoof.json.code,'unsupported_file_type');
  const reviewed=await call(port,'POST',`/api/attachments/${id}/review`,{idempotencyKey:'review-api',decision:'accepted_as_evidence'},auth);
  assert.equal(reviewed.status,200);assert.equal(reviewed.json.reviewState,'accepted_as_evidence');
  const tombstoned=await call(port,'POST',`/api/attachments/${id}/tombstone`,{idempotencyKey:'tb-api',reason:'salah foto'},auth);
  assert.equal(tombstoned.status,200);assert.equal(tombstoned.json.status,'tombstoned');
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});

test('attachment create route gets 4 MiB cap while normal routes retain 1 MiB and create rate limit is enforced',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  const overAttachment=await call(port,'POST','/api/attachments',{...upload('over'),padding:'x'.repeat(4*1024*1024)},auth);
  assert.equal(overAttachment.status,413);assert.equal(overAttachment.json.code,'attachment_file_too_large');
  const overNormal=await call(port,'POST','/api/banks',{name:'x'.repeat(1024*1024),kind:'bank'},auth);
  assert.equal(overNormal.status,413);
  for(let i=0;i<4;i+=1){db.prepare('INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES (?,?,1,1,100,100,0,?,?)').run(`sale-rate-${i}`,`sale-rate-key-${i}`,auth.actor.user.id,auth.actor.device.id)}
  for(let i=0;i<20;i+=1){const bytes=Buffer.concat([Buffer.from(png,'base64'),Buffer.from([i])]).toString('base64');const result=await call(port,'POST','/api/attachments',{...upload(`rate-${i}`,`sale-rate-${i%4}`),bytesBase64:bytes},auth);assert.equal(result.status,201)}
  const limited=await call(port,'POST','/api/attachments',{...upload('rate-21','sale-rate-0'),bytesBase64:Buffer.concat([Buffer.from(png,'base64'),Buffer.from([99])]).toString('base64')},auth);
  assert.equal(limited.status,429);assert.equal(limited.json.code,'attachment_rate_limited');
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});


test('attachment create abuse guard counts non-replay create operations even when deduplicated',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  assert.equal((await call(port,'POST','/api/attachments',upload('abuse-seed'),auth)).status,201);
  for(let i=0;i<19;i+=1){const replayShape=await call(port,'POST','/api/attachments',upload(`abuse-dedupe-${i}`),auth);assert.equal(replayShape.status,201);assert.equal(replayShape.json.deduplicated,true)}
  const limited=await call(port,'POST','/api/attachments',upload('abuse-21'),auth);
  assert.equal(limited.status,429);assert.equal(limited.json.code,'attachment_rate_limited');
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});


test('attachment create maps full installation storage quota to 507 without blocking sale authority',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  mkdirSync(join(dataRoot,'attachments','objects'),{recursive:true});
  const fill=join(dataRoot,'attachments','objects','quota-fill');
  writeFileSync(fill,'');
  truncateSync(fill,5*1024*1024*1024);
  const response=await call(port,'POST','/api/attachments',upload('quota-full'),auth);
  assert.equal(response.status,507);assert.equal(response.json.code,'attachment_storage_quota_exceeded');
  assert.equal((db.prepare('SELECT total,total_paid FROM sale_documents').get() as {total:number;total_paid:number}).total,100);
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});


test('attachment list writes metadata audit and byte reads do not duplicate metadata audit',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  const created=await call(port,'POST','/api/attachments',upload('audit-shape'),auth);assert.equal(created.status,201);
  const id=created.json.attachmentId;
  const beforeList=(db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.read_metadata'").get() as {c:number}).c;
  const listed=await call(port,'GET','/api/attachments?objectType=sale_document&objectId=sale-api',undefined,auth);assert.equal(listed.status,200);
  const listAudit=db.prepare("SELECT object_id,after_json FROM audit_events WHERE action='attachment.read_metadata' ORDER BY id DESC LIMIT 1").get() as {object_id:string|null;after_json:string}|undefined;
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.read_metadata'").get() as {c:number}).c,beforeList+1);
  assert.equal(listAudit?.object_id,null);assert.match(listAudit?.after_json??'',/filterHash/);assert.equal((listAudit?.after_json??'').includes('sale-api'),false);
  const beforeMetadata=(db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.read_metadata'").get() as {c:number}).c;
  const beforeBytes=(db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.bytes_read' AND outcome='success'").get() as {c:number}).c;
  const bytes=await call(port,'GET',`/api/attachments/${id}/bytes`,undefined,auth);assert.equal(bytes.status,200);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.read_metadata'").get() as {c:number}).c,beforeMetadata);
  assert.equal((db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.bytes_read' AND outcome='success'").get() as {c:number}).c,beforeBytes+1);
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});


test('attachment create abuse guard is rolling across minute boundaries',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 const realNow=Date.now;
 try{
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  const minute=Math.floor(realNow()/60_000)*60_000;
  Date.now=()=>minute+30_000;
  assert.equal((await call(port,'POST','/api/attachments',upload('rolling-seed'),auth)).status,201);
  for(let i=0;i<19;i+=1){const result=await call(port,'POST','/api/attachments',upload(`rolling-dedupe-${i}`),auth);assert.equal(result.status,201);assert.equal(result.json.deduplicated,true)}
  Date.now=()=>minute+61_000;
  const limited=await call(port,'POST','/api/attachments',upload('rolling-21'),auth);
  assert.equal(limited.status,429);assert.equal(limited.json.code,'attachment_rate_limited');
 }finally{Date.now=realNow;await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});
