import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { createServer } from '../src/server/http.ts';
import { deriveCsrfToken, DEVICE_COOKIE, SESSION_COOKIE } from '../src/server/router.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { insertExactInventoryMovement } from '../src/opname/stock.ts';
import { decideApproval, requestApproval } from '../src/identity/approvals.ts';
import type { ActorContext } from '../src/identity/types.ts';
import { opnameErrorCopy, opnameErrorState } from '../src/client/screens/opname-model.ts';

function sha(value:string){return createHash('sha256').update(value,'utf8').digest('hex')}
async function fixture(){
 const db=openIdentityTestDb();
 db.exec("INSERT INTO items(id,sku,name,price,unit) VALUES (1,'SKU-1','Item One',1000,'pcs'),(2,'SKU-2','Item Two',2000,'pcs')");
 const server=createServer(db);
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 return{db,server,port:(server.address() as AddressInfo).port};
}
async function close(server:import('node:http').Server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()))}
function call(port:number,method:string,path:string,body?:unknown,headers:Record<string,string>={}):Promise<{status:number;json:any}>{
 return new Promise((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode??0,json:text?JSON.parse(text):null}))});req.on('error',reject);req.end(payload)});
}
function authFor(db:DatabaseSync,actor:ActorContext){
 const token=`tok-${actor.sessionId}`,secret=`sec-${actor.deviceId}`;
 db.prepare('UPDATE auth_sessions SET token_hash=? WHERE id=?').run(sha(token),actor.sessionId);
 db.prepare('UPDATE auth_devices SET secret_hash=? WHERE id=?').run(sha(secret),actor.deviceId);
 return{cookie:`${SESSION_COOKIE}=${token}; ${DEVICE_COOKIE}=${secret}`,'x-csrf-token':deriveCsrfToken(token)};
}
function rolePermission(db:DatabaseSync,userId:string,permission:string){
 db.prepare("INSERT INTO auth_user_permission_overrides(user_id,permission_key,effect,reason,created_by) VALUES (?,?,'allow','test',?)").run(userId,permission,userId);
}
function stock(db:DatabaseSync,actor:ActorContext){
 insertExactInventoryMovement(db,{type:'purchase',itemId:1,qtyExact:'10',fromLocationId:null,toLocationId:1,unitCostMinor:'100',refId:'seed',idempotencyKey:'seed',actor});
}
async function activateAndCount(port:number,auth:Record<string,string>){
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'create-1'},auth);
 assert.equal(created.status,201);const s=created.json;
 const active=await call(port,'POST',`/api/opname/sessions/${s.sessionId}/activate`,{expectedSessionVersion:s.version},auth);
 assert.equal(active.status,200);
 const count=await call(port,'POST',`/api/opname/sessions/${s.sessionId}/counts`,{lineId:active.json.lines[0].id,countedQty:'10.000001',note:'physical',idempotencyKey:'count-1',expectedSessionVersion:active.json.version},auth);
 assert.equal(count.status,201);
 return{sessionId:s.sessionId,lineId:active.json.lines[0].id,version:active.json.version,count:count.json};
}

test('opname HTTP lifecycle uses exact strings and reaches approval-required posting checkpoint',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const auth=authFor(db,owner);stock(db,owner);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'create-1'},auth);
 assert.equal(created.status,201);assert.equal(created.json.status,'draft');assert.equal(typeof created.json.lines[0].id,'string');
 const replay=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'create-1'},auth);
 assert.equal(replay.status,200);assert.equal(replay.json.sessionId,created.json.sessionId);
 const conflict=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[2],idempotencyKey:'create-1'},auth);
 assert.equal(conflict.status,409);assert.equal(conflict.json.code,'idempotency_key_conflict');
 const active=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:1},auth);
 assert.equal(active.status,200);assert.equal(active.json.status,'counting');assert.equal(active.json.version,2);
 const stale=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:99},auth);
 assert.equal(stale.status,409);assert.equal(stale.json.code,'opname_stale_version');
 assert.equal(opnameErrorState({code:stale.json.code}),'conflict');
 assert.equal(opnameErrorCopy({code:stale.json.code},()=> 'fallback'),'Versi sesi berubah. Muat ulang sesi sebelum melanjutkan.');
 const count=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:active.json.lines[0].id,countedQty:'10',note:'physical',idempotencyKey:'count-1',expectedSessionVersion:2},auth);
 assert.equal(count.status,201);assert.equal(count.json.countedQty,'10');assert.equal(count.json.bookQty,'10');assert.equal(typeof count.json.unitCostMinor,'string');
 const countReplay=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:active.json.lines[0].id,countedQty:'10',note:'physical',idempotencyKey:'count-1',expectedSessionVersion:2},auth);
 assert.equal(countReplay.status,200);assert.equal(countReplay.json.observationId,count.json.observationId);
 const submitted=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/submit-review`,{expectedSessionVersion:2},auth);
 assert.equal(submitted.status,200);assert.equal(submitted.json.status,'in_review');
 const decision=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${active.json.lines[0].id}/decision`,{decision:'accept',expectedSessionVersion:3},auth);
 assert.equal(decision.status,200);assert.equal(decision.json.lines[0].state,'accepted');
 const approved=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/approve-review`,{expectedSessionVersion:4},auth);
 assert.equal(approved.status,200);assert.equal(approved.json.status,'approved');assert.equal(typeof approved.json.reviewPayloadHash,'string');
 const post=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:5,idempotencyKey:'post-1',reason:'posting hasil opname'},auth);
 assert.equal(post.status,409);assert.equal(post.json.code,'approval_required');assert.equal(post.json.approvalRequired,true);assert.equal(post.json.approvalRequest.actionType,'inventory.opname.post');assert.equal(typeof post.json.approvalRequest.payload.totalAbsoluteVarianceMinor,'string');
 await close(server);db.close();
});

test('opname API enforces validation permission csrf pin remote and non-enumerating scope',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const auth=authFor(db,owner);stock(db,owner);
 const malformed=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'x',photo:'data:image/png;base64,x'},auth);
 assert.equal(malformed.status,400);assert.equal(malformed.json.code,'invalid_request');
 const noCsrf=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'x'},{cookie:auth.cookie});
 assert.equal(noCsrf.status,403);assert.equal(noCsrf.json.code,'invalid_csrf');
 const unauthenticated=await call(port,'GET','/api/opname/sessions?locationId=1');
 assert.equal(unauthenticated.status,401);
 const cashier=seedIdentityActor(db,{userId:'cashier',roleKey:'cashier',locationId:1});const cashierAuth=authFor(db,cashier);
 const denied=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'cashier'},cashierAuth);
 assert.equal(denied.status,403);assert.equal(denied.json.code,'forbidden');
 const pin=seedIdentityActor(db,{userId:'pin-owner',roleKey:'owner',locationId:1,credentialKind:'pin'});const pinAuth=authFor(db,pin);
 const pinDenied=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'pin'},pinAuth);
 assert.equal(pinDenied.status,403);
 const remote=seedIdentityActor(db,{userId:'remote-owner',roleKey:'admin',locationId:1,isRemote:true});const remoteAuth=authFor(db,remote);
 const remoteDenied=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'remote'},remoteAuth);
 assert.equal(remoteDenied.status,403);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'scope-target'},auth);assert.equal(created.status,201);
 const cross=seedIdentityActor(db,{userId:'cross',roleKey:'owner',locationId:2,locationScopeMode:'selected',locationScopes:[2]});const crossAuth=authFor(db,cross);
 const detail=await call(port,'GET',`/api/opname/sessions/${created.json.sessionId}`,undefined,crossAuth);
 assert.equal(detail.status,404);assert.equal(detail.json.code,'not_found');
 const backoffice=seedIdentityActor(db,{userId:'backoffice-owner',roleKey:'owner',locationId:null});const backofficeAuth=authFor(db,backoffice);
 const backofficeDetail=await call(port,'GET',`/api/opname/sessions/${created.json.sessionId}`,undefined,backofficeAuth);
 assert.equal(backofficeDetail.status,200);assert.equal(backofficeDetail.json.sessionId,created.json.sessionId);
 const badQty=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:'opl_x',countedQty:'1.1234567',idempotencyKey:'badq',expectedSessionVersion:1},auth);
 assert.equal(badQty.status,400);assert.equal(badQty.json.code,'opname_count_scale_invalid');
 await close(server);db.close();
});


test('opname role matrix keeps read exact while action permissions do not imply session read',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const auth=authFor(db,owner);stock(db,owner);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1,2],idempotencyKey:'matrix-create'},auth);assert.equal(created.status,201);
 const active=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:1},auth);assert.equal(active.status,200);
 const[line1,line2]=active.json.lines;
 const makeAuth=(userId:string,permissions:readonly string[])=>{const actor=seedIdentityActor(db,{userId,roleKey:null,locationId:1});for(const permission of permissions)rolePermission(db,actor.userId,permission);return authFor(db,actor)};
 const readOnly=makeAuth('matrix-read',['inventory.opname.read']);
 const countOnly=makeAuth('matrix-count',['inventory.opname.count']);
 const reviewOnly=makeAuth('matrix-review',['inventory.opname.review']);
 const postOnly=makeAuth('matrix-post',['inventory.opname.post']);
 const countReview=makeAuth('matrix-count-review',['inventory.opname.count','inventory.opname.review']);
 for(const[label,actorAuth,expected]of[['read-only',readOnly,200],['count-only',countOnly,403],['review-only',reviewOnly,403],['post-only',postOnly,403],['count+review',countReview,403]]as const){
  const list=await call(port,'GET','/api/opname/sessions?locationId=1',undefined,actorAuth);
  const detail=await call(port,'GET',`/api/opname/sessions/${created.json.sessionId}`,undefined,actorAuth);
  assert.equal(list.status,expected,`${label} list`);assert.equal(detail.status,expected,`${label} detail`);
  if(expected===200){assert.equal(detail.json.sessionId,created.json.sessionId)}else{assert.equal(list.json.code,'forbidden');assert.equal(detail.json.code,'forbidden')}
 }
 const readCount=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:line1.id,countedQty:'10',idempotencyKey:'matrix-read-count',expectedSessionVersion:2},readOnly);
 assert.equal(readCount.status,403);assert.equal(readCount.json.code,'forbidden');
 const count1=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:line1.id,countedQty:'10',idempotencyKey:'matrix-count-1',expectedSessionVersion:2},countOnly);
 assert.equal(count1.status,201,JSON.stringify(count1.json));
 const reviewCount=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:line2.id,countedQty:'0',idempotencyKey:'matrix-review-count',expectedSessionVersion:2},reviewOnly);
 assert.equal(reviewCount.status,403);assert.equal(reviewCount.json.code,'forbidden');
 const count2=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:line2.id,countedQty:'0',idempotencyKey:'matrix-count-2',expectedSessionVersion:2},countReview);
 assert.equal(count2.status,201,JSON.stringify(count2.json));
 const submitted=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/submit-review`,{expectedSessionVersion:2},countReview);
 assert.equal(submitted.status,200,JSON.stringify(submitted.json));assert.equal(submitted.json.version,3);
 const countDecision=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${line1.id}/decision`,{decision:'accept',expectedSessionVersion:3},countOnly);
 assert.equal(countDecision.status,403);assert.equal(countDecision.json.code,'forbidden');
 const reviewDecision=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${line1.id}/decision`,{decision:'accept',expectedSessionVersion:3},reviewOnly);
 assert.equal(reviewDecision.status,200,JSON.stringify(reviewDecision.json));assert.equal(reviewDecision.json.version,4);
 const comboDecision=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${line2.id}/decision`,{decision:'accept',expectedSessionVersion:4},countReview);
 assert.equal(comboDecision.status,200,JSON.stringify(comboDecision.json));assert.equal(comboDecision.json.version,5);
 const approved=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/approve-review`,{expectedSessionVersion:5},reviewOnly);
 assert.equal(approved.status,200,JSON.stringify(approved.json));assert.equal(approved.json.version,6);
 const countPost=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:6,idempotencyKey:'matrix-count-post',reason:'posting tanpa hak'},countOnly);
 assert.equal(countPost.status,403);assert.equal(countPost.json.code,'forbidden');
 const postAttempt=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:6,idempotencyKey:'matrix-post',reason:'posting sesuai hak'},postOnly);
 assert.equal(postAttempt.status,409,JSON.stringify(postAttempt.json));assert.equal(postAttempt.json.code,'approval_required');
 await close(server);db.close();
});

test('list is location scoped and blind detail redacts book variance cost and current stock',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const auth=authFor(db,owner);stock(db,owner);
 const{sessionId}=await activateAndCount(port,auth);
 const counter=seedIdentityActor(db,{userId:'counter',roleKey:'cashier',locationId:1});for(const p of ['inventory.opname.read','inventory.opname.count'])rolePermission(db,counter.userId,p);const counterAuth=authFor(db,counter);
 const detail=await call(port,'GET',`/api/opname/sessions/${sessionId}`,undefined,counterAuth);
 assert.equal(detail.status,200);const line=detail.json.lines[0];
 assert.equal(line.countedQty,'10.000001');assert.equal('bookQty' in line,false);assert.equal('varianceQty' in line,false);assert.equal('unitCostMinor' in line,false);assert.equal('currentStock' in line,false);assert.equal('totalAbsoluteVarianceMinor' in detail.json,false);
 const ownerDetail=await call(port,'GET',`/api/opname/sessions/${sessionId}`,undefined,auth);
 assert.equal(ownerDetail.json.lines[0].bookQty,'10');assert.equal(ownerDetail.json.lines[0].varianceQty,'0.000001');assert.equal(typeof ownerDetail.json.lines[0].currentStock,'string');
 const list=await call(port,'GET','/api/opname/sessions?locationId=1&status=counting&limit=10',undefined,auth);
 assert.equal(list.status,200);assert.equal(list.json.sessions.length,1);assert.equal(list.json.sessions[0].sessionId,sessionId);
 const crossList=await call(port,'GET','/api/opname/sessions?locationId=2',undefined,auth);
 assert.equal(crossList.status,403);
 await close(server);db.close();
});


test('posting HTTP consumes exact approval atomically and replay does not duplicate effects',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const reviewer=seedIdentityActor(db,{userId:'reviewer',roleKey:'owner',locationId:1});const auth=authFor(db,owner);const reviewerAuth=authFor(db,reviewer);stock(db,owner);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'post-flow-create'},auth);assert.equal(created.status,201);
 const active=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:1},auth);assert.equal(active.status,200);
 const count=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:active.json.lines[0].id,countedQty:'9.5',idempotencyKey:'post-flow-count',expectedSessionVersion:2},auth);assert.equal(count.status,201);
 const submitted=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/submit-review`,{expectedSessionVersion:2},auth);assert.equal(submitted.status,200);
 const decision=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${active.json.lines[0].id}/decision`,{decision:'accept',expectedSessionVersion:3},reviewerAuth);assert.equal(decision.status,200);
 const approved=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/approve-review`,{expectedSessionVersion:4},reviewerAuth);assert.equal(approved.status,200);
 const required=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:5,idempotencyKey:'post-flow-post',reason:'posting hasil opname'},auth);
 assert.equal(required.status,409);assert.equal(required.json.code,'approval_required');assert.equal(required.json.approvalRequest.payload.totalAbsoluteVarianceMinor,'50');
 const mismatchedPayload={...required.json.approvalRequest.payload,totalAbsoluteVarianceMinor:'51'};
 const mismatchedRequest=requestApproval(db,owner,{actionType:'inventory.opname.post',payload:mismatchedPayload,reason:'posting hasil opname'});
 const mismatchedDecision=decideApproval(db,reviewer,mismatchedRequest.id,'approve','setuju payload salah');
 const mismatch=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:5,idempotencyKey:'post-flow-post',reason:'posting hasil opname',approval:{approvalId:mismatchedRequest.id,code:mismatchedDecision.code}},auth);
 assert.equal(mismatch.status,409);assert.equal(mismatch.json.code,'approval_payload_mismatch');
 assert.equal((db.prepare('SELECT status FROM stock_opname_sessions WHERE id=?').get(created.json.sessionId) as {status:string}).status,'approved');
 assert.equal((db.prepare('SELECT consumed_at FROM approvals WHERE id=?').get(mismatchedRequest.id) as {consumed_at:string|null}).consumed_at,null);
 const request=requestApproval(db,owner,{actionType:'inventory.opname.post',payload:required.json.approvalRequest.payload,reason:'posting hasil opname'});
 const approvalDecision=decideApproval(db,reviewer,request.id,'approve','setuju posting');
 const body={expectedSessionVersion:5,idempotencyKey:'post-flow-post',reason:'posting hasil opname',approval:{approvalId:request.id,code:approvalDecision.code}};
 const posted=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,body,auth);
 assert.equal(posted.status,201);assert.equal(posted.json.status,'posted');assert.equal(posted.json.adjustments.length,1);assert.equal(posted.json.adjustments[0].varianceQty,'-0.5');assert.equal(posted.json.adjustments[0].amountMinor,'50');assert.equal(typeof posted.json.adjustments[0].journalId,'string');
 const replay=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:5,idempotencyKey:'post-flow-post',reason:'posting hasil opname'},auth);
 assert.equal(replay.status,200);assert.deepEqual(replay.json,posted.json);
 assert.equal((db.prepare('SELECT COUNT(*) AS count FROM inventory_adjustments').get() as {count:number}).count,1);
 const conflict=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:5,idempotencyKey:'post-flow-post',reason:'payload berbeda'},auth);
 assert.equal(conflict.status,409);assert.equal(conflict.json.code,'idempotency_key_conflict');
 await close(server);db.close();
});


test('visible opname detail still requires stock read for book quantity and cost read for values',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const auth=authFor(db,owner);stock(db,owner);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'visible',itemIds:[1],idempotencyKey:'visible-create'},auth);assert.equal(created.status,201);
 const active=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:1},auth);assert.equal(active.status,200);
 const count=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:active.json.lines[0].id,countedQty:'10',idempotencyKey:'visible-count',expectedSessionVersion:2},auth);assert.equal(count.status,201);
 const reviewer=seedIdentityActor(db,{userId:'visible-reviewer',roleKey:null,locationId:1});for(const p of ['inventory.opname.read','inventory.opname.review'])rolePermission(db,reviewer.userId,p);const reviewerAuth=authFor(db,reviewer);
 const detail=await call(port,'GET',`/api/opname/sessions/${created.json.sessionId}`,undefined,reviewerAuth);
 assert.equal(detail.status,200);const line=detail.json.lines[0];
 assert.equal(line.countedQty,'10');assert.equal('bookQty' in line,false);assert.equal('currentStock' in line,false);assert.equal('varianceQty' in line,false);assert.equal('unitCostMinor' in line,false);assert.equal('totalAbsoluteVarianceMinor' in detail.json,false);
 await close(server);db.close();
});


test('add-lines recount review and cancel routes preserve versioned lifecycle semantics',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const reviewer=seedIdentityActor(db,{userId:'reviewer2',roleKey:'owner',locationId:1});const auth=authFor(db,owner);const reviewerAuth=authFor(db,reviewer);stock(db,owner);
 db.prepare("INSERT INTO movements(type,item_id,qty,from_loc,to_loc,device_id,idempotency_key,actor_id,qty_scaled,unit_cost_minor) VALUES ('purchase',2,10,NULL,1,?,?,?,10000000,100)").run(owner.deviceId,'seed2',owner.userId);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'lines-create'},auth);assert.equal(created.status,201);
 const added=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines`,{itemIds:[2],expectedSessionVersion:1},auth);
 assert.equal(added.status,200);assert.equal(added.json.lines.length,2);assert.equal(added.json.version,2);
 const duplicate=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines`,{itemIds:[1,2],expectedSessionVersion:2},auth);
 assert.equal(duplicate.status,409);assert.equal(duplicate.json.code,'opname_duplicate_item');
 const active=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:2},auth);assert.equal(active.status,200);assert.equal(active.json.version,3);
 const firstLine=active.json.lines[0],secondLine=active.json.lines[1];
 for(const[line,key]of[[firstLine,'lines-count-1'],[secondLine,'lines-count-2']]as const){const count=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:line.id,countedQty:'10',idempotencyKey:key,expectedSessionVersion:3},auth);assert.equal(count.status,201)}
 const submitted=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/submit-review`,{expectedSessionVersion:3},auth);assert.equal(submitted.status,200);assert.equal(submitted.json.version,4);
 const recount=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${firstLine.id}/recount`,{reason:'hitung ulang rak',expectedSessionVersion:4},reviewerAuth);
 assert.equal(recount.status,200);assert.equal(recount.json.status,'counting');assert.equal(recount.json.lines[0].state,'recount_requested');assert.equal(recount.json.version,5);
 const recountCount=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/counts`,{lineId:firstLine.id,countedQty:'10',idempotencyKey:'lines-count-1b',expectedSessionVersion:5},auth);assert.equal(recountCount.status,201);
 const resubmitted=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/submit-review`,{expectedSessionVersion:5},auth);assert.equal(resubmitted.status,200);assert.equal(resubmitted.json.version,6);
 for(const[index,line]of[firstLine,secondLine].entries()){const decision=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/lines/${line.id}/decision`,{decision:'accept',expectedSessionVersion:6+index},reviewerAuth);assert.equal(decision.status,200)}
 const approved=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/approve-review`,{expectedSessionVersion:8},reviewerAuth);assert.equal(approved.status,200);
 const cancelledApproved=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/cancel`,{reason:'batal sebelum posting',expectedSessionVersion:9},auth);
 assert.equal(cancelledApproved.status,200);assert.equal(cancelledApproved.json.status,'cancelled');
 const postCancelled=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/post`,{expectedSessionVersion:10,idempotencyKey:'post-cancelled',reason:'mustahil'},auth);
 assert.equal(postCancelled.status,409);assert.equal(postCancelled.json.code,'opname_invalid_state');
 await close(server);db.close();
});

test('cancel route closes a draft session and freezes it against further mutation',async()=>{
 const{db,server,port}=await fixture();const owner=seedIdentityActor(db,{userId:'owner',roleKey:'owner',locationId:1});const auth=authFor(db,owner);
 const created=await call(port,'POST','/api/opname/sessions',{locationId:1,countMode:'blind',itemIds:[1],idempotencyKey:'cancel-create'},auth);assert.equal(created.status,201);
 const missingReason=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/cancel`,{expectedSessionVersion:1},auth);assert.equal(missingReason.status,400);
 const cancelled=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/cancel`,{reason:'salah ruang lingkup',expectedSessionVersion:1},auth);
 assert.equal(cancelled.status,200);assert.equal(cancelled.json.status,'cancelled');
 const mutate=await call(port,'POST',`/api/opname/sessions/${created.json.sessionId}/activate`,{expectedSessionVersion:2},auth);
 assert.equal(mutate.status,409);assert.equal(mutate.json.code,'opname_invalid_state');
 await close(server);db.close();
});
