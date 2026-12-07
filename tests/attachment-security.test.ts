import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';

const png=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]).toString('base64');
async function fixture(){
 const dataRoot=mkdtempSync(join(tmpdir(),'kasir-attachment-security-'));process.env.KASIR_DATA_ROOT=dataRoot;
 const db=new DatabaseSync(':memory:');applyMigrations(db);ensureDevSeed(db);
 const server=createServer(db);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 return{db,server,dataRoot,port:(server.address() as AddressInfo).port};
}
function call(port:number,method:string,path:string,body?:unknown,headers:Record<string,string>={}){return new Promise<{status:number;json:any;headers:Record<string,unknown>}>((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},res=>{const chunks:Buffer[]=[];res.on('data',c=>chunks.push(Buffer.from(c)));res.on('end',()=>{const text=Buffer.concat(chunks).toString('utf8');let json=null;try{json=JSON.parse(text)}catch{}resolve({status:res.statusCode??0,json,headers:res.headers as Record<string,unknown>})})});req.on('error',reject);req.end(payload)})}
function chunked(port:number,path:string,chunks:Buffer[]){return new Promise<{status:number;json:any}>((resolve,reject)=>{const req=request({host:'127.0.0.1',port,path,method:'POST',headers:{'content-type':'application/json','transfer-encoding':'chunked'}},res=>{const parts:Buffer[]=[];res.on('data',c=>parts.push(Buffer.from(c)));res.on('end',()=>{let json=null;try{json=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{}resolve({status:res.statusCode??0,json})})});req.on('error',reject);for(const chunk of chunks)req.write(chunk);req.end()})}
async function close(server:Server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()))}
function cookies(headers:Record<string,unknown>){const v=headers['set-cookie'];return Array.isArray(v)?v.map(x=>String(x).split(';')[0]).join('; '):''}
async function ownerAuth(port:number){const boot=await call(port,'POST','/api/auth/bootstrap-owner',{username:'owner',displayName:'Owner',password:'owner test password',deviceName:'owner device',locationId:1});assert.equal(boot.status,201);return{actor:boot.json,cookie:cookies(boot.headers),'x-csrf-token':boot.json.csrfToken}}
function sale(db:DatabaseSync,userId:string,deviceId:string){db.prepare('INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,?,0,?,\'open-security\')').run(userId,deviceId);db.prepare('INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES (\'sale-security\',\'sale-security-key\',1,1,100,100,0,?,?)').run(userId,deviceId)}
function upload(key='security-up'){return{idempotencyKey:key,target:{type:'sale_document',id:'sale-security'},purpose:'transaction_document',fileName:'bukti.png',captureSource:'file_picker',mimeType:'image/png',bytesBase64:png}}

test('unknown reserved target types fail closed with the uniform target error',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  const auth=await ownerAuth(port);sale(db,auth.actor.user.id,auth.actor.device.id);
  for(const type of ['journal_entry','payment','customer','sale_document_future']){
   const response=await call(port,'POST','/api/attachments',{...upload(`bad-type-${type}`),target:{type,id:'sale-security'}},auth);
   assert.equal(response.status,400);assert.equal(response.json.code,'invalid_attachment_target');
  }
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});

test('chunked over-cap attachment bodies are rejected before authentication and multipart mutation is refused',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  const head=Buffer.from(JSON.stringify({idempotencyKey:'chunked',target:{type:'sale_document',id:'x'},purpose:'transaction_document',fileName:'x.png',captureSource:'file_picker',bytesBase64:png,padding:''}));

  const filler=Buffer.alloc(4*1024*1024,120);
  const response=await chunked(port,'/api/attachments',[head,filler]);
  assert.equal(response.status,413);assert.equal(response.json.code,'attachment_file_too_large');
  const multipart=await call(port,'POST','/api/attachments',upload('multipart'),{'content-type':'multipart/form-data; boundary=x'});
  assert.equal(multipart.status,415);assert.equal(multipart.json.code,'unsupported_media_type');
  const crossSite=await call(port,'POST','/api/attachments',upload('cross-site'),{'sec-fetch-site':'cross-site'});
  assert.equal(crossSite.status,403);assert.equal(crossSite.json.code,'cross_site_request');
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});

test('attachment delete patch unlink and static object routes are absent',async()=>{
 const{db,server,dataRoot,port}=await fixture();
 try{
  for(const method of ['DELETE','PATCH']){
   const response=await call(port,method,'/api/attachments/att_x',{},undefined);
   assert.equal(response.status,404);
  }
  for(const path of ['/attachments/objects/x','/api/attachments/objects/x','/api/attachments/att_x/unlink']){
   const response=await call(port,'GET',path,undefined,{});
   assert.equal(response.status,404);
  }
 }finally{await close(server);db.close();rmSync(dataRoot,{recursive:true,force:true});delete process.env.KASIR_DATA_ROOT}
});
