import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';

const PASSWORD='owner test password';
async function fixture(){const db=new DatabaseSync(':memory:');applyMigrations(db);ensureDevSeed(db);const server=createServer(db);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));return{db,server,port:(server.address() as AddressInfo).port}}
function call(port:number,method:string,path:string,body?:unknown,headers:Record<string,string>={}){return new Promise<{status:number,json:any,headers:IncomingHttpHeaders}>((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode??0,json:text?JSON.parse(text):null,headers:res.headers}))});req.on('error',reject);req.end(payload)})}
async function close(server:Server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()))}
function cookies(h:IncomingHttpHeaders){const v=h['set-cookie'];return Array.isArray(v)?v.map(x=>x.split(';')[0]).join('; '):''}
async function ownerAuth(port:number){const boot=await call(port,'POST','/api/auth/bootstrap-owner',{username:'owner',displayName:'Owner',password:PASSWORD,deviceName:'owner device',locationId:1});assert.equal(boot.status,201);return{cookie:cookies(boot.headers),'x-csrf-token':boot.json.csrfToken}}

test('GET /api/fraud/health requires auth and returns exact health contract',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});
 const unauth=await call(port,'GET','/api/fraud/health');assert.equal(unauth.status,401);assert.equal(unauth.json.code,'unauthenticated');
 const auth=await ownerAuth(port);const res=await call(port,'GET','/api/fraud/health',undefined,auth);
 assert.equal(res.status,200,JSON.stringify(res.json));assert.equal(res.json.state,'never_run');assert.equal(res.json.healthy,false);assert.equal(res.json.coverage,null);assert.equal(res.json.staleAfterSeconds,180);
});

function seedClosedVariance(db:DatabaseSync){db.exec(`INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1, 1, 'kasir', 100000, 'dev-1', 'open-1'); UPDATE cash_sessions SET closed_at='2026-01-01T10:00:00.000Z', expected_cash=100000, counted_cash=50000, difference=-50000, closed_by='kasir', close_idempotency_key='close-1' WHERE id=1;`)}
function seedCashVarianceFinding(db:DatabaseSync){seedClosedVariance(db);const policy=validateFraudPolicyRules(defaultFraudPolicyInput(),{validLocationIds:[1,2,3]});const scan=runFraudScan(db,{triggerType:'manual',policy,now:'2026-01-02T00:00:30.000Z'});assert.equal(scan.insertedFindings,1);return Number((db.prepare('SELECT id FROM fraud_findings').get() as {id:number}).id)}

test('GET /api/fraud/findings lists scoped findings with exact strings and stable keyset pagination',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});seedCashVarianceFinding(db);const auth=await ownerAuth(port);
 const unauth=await call(port,'GET','/api/fraud/findings');assert.equal(unauth.status,401);
 const res=await call(port,'GET','/api/fraud/findings?limit=1',undefined,auth);assert.equal(res.status,200,JSON.stringify(res.json));
 assert.equal(res.json.items.length,1);const row=res.json.items[0];assert.equal(row.ruleId,'af01.cash_variance');assert.equal(row.observedValue,'-5000000');assert.equal(row.observedKind,'money_minor');assert.equal(row.thresholdValue,'5000000');assert.equal(typeof row.observedValue,'string');assert.equal(typeof row.thresholdValue,'string');assert.equal(row.scopeLocationId,1);assert.ok(Object.hasOwn(res.json,'nextCursor'));
 const bad=await call(port,'GET','/api/fraud/findings?limit=1.5',undefined,auth);assert.equal(bad.status,400);assert.equal(bad.json.code,'validation');
});

test('GET /api/fraud/findings/:id returns detail sources latestReview and hides unauthorized existence uniformly',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const id=seedCashVarianceFinding(db);const auth=await ownerAuth(port);
 const detail=await call(port,'GET',`/api/fraud/findings/${id}`,undefined,auth);assert.equal(detail.status,200,JSON.stringify(detail.json));assert.equal(detail.json.id,id);assert.equal(detail.json.observedValue,'-5000000');assert.equal(detail.json.latestReview,null);assert.equal(detail.json.sources[0].sourceType,'cash_session');assert.equal(detail.json.redaction.cost,false);assert.equal(detail.json.redaction.audit,false);
 const missing=await call(port,'GET','/api/fraud/findings/999999',undefined,auth);assert.equal(missing.status,404);assert.equal(missing.json.code,'not_found');assert.equal(JSON.stringify(missing.json).includes(String(id)),false);
 const malformed=await call(port,'GET','/api/fraud/findings/abc',undefined,auth);assert.equal(malformed.status,404);assert.equal(malformed.json.code,'not_found');
});

test('GET /api/fraud/digest validates date and returns permission-filtered exact digest',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});seedCashVarianceFinding(db);const auth=await ownerAuth(port);
 const bad=await call(port,'GET','/api/fraud/digest?date=01/02/2026',undefined,auth);assert.equal(bad.status,400);assert.equal(bad.json.code,'validation');
 const missing=await call(port,'GET','/api/fraud/digest',undefined,auth);assert.equal(missing.status,400);
 const res=await call(port,'GET','/api/fraud/digest?date=2026-01-01',undefined,auth);assert.equal(res.status,200,JSON.stringify(res.json));assert.equal(res.json.completeness,'complete');assert.equal(res.json.totals.critical,1);assert.equal(res.json.byRule['af01.cash_variance'],1);assert.equal(res.json.findings[0].detectedAt,'2026-01-02T00:00:30.000Z');assert.equal(typeof res.json.nonCashClaims.amountMinor,'string');
});

test('POST /api/fraud/findings/:id/reviews appends reviewed lifecycle without mutating financial facts and rejects CSRF/validation/CAS',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const id=seedCashVarianceFinding(db);const auth=await ownerAuth(port);
 const body={expectedPreviousReviewId:null,disposition:'acknowledged',reason:'owner mulai investigasi'};
 const noCsrf=await call(port,'POST',`/api/fraud/findings/${id}/reviews`,body,{cookie:auth.cookie});assert.equal(noCsrf.status,403);
 const unknown=await call(port,'POST',`/api/fraud/findings/${id}/reviews`,{...body,extra:true},auth);assert.equal(unknown.status,400);assert.equal(unknown.json.code,'validation');
 const float=await call(port,'POST',`/api/fraud/findings/${id}/reviews`,{...body,expectedPreviousReviewId:1.5},auth);assert.equal(float.status,400);
 const before={sales:(db.prepare('SELECT COUNT(*) AS c FROM sale_documents').get() as {c:number}).c,cash:(db.prepare('SELECT COUNT(*) AS c FROM cash_sessions').get() as {c:number}).c,findings:(db.prepare('SELECT COUNT(*) AS c FROM fraud_findings').get() as {c:number}).c};
 const res=await call(port,'POST',`/api/fraud/findings/${id}/reviews`,body,auth);assert.equal(res.status,201,JSON.stringify(res.json));assert.equal(res.json.findingId,id);assert.equal(res.json.previousReviewId,null);
 assert.deepEqual({sales:(db.prepare('SELECT COUNT(*) AS c FROM sale_documents').get() as {c:number}).c,cash:(db.prepare('SELECT COUNT(*) AS c FROM cash_sessions').get() as {c:number}).c,findings:(db.prepare('SELECT COUNT(*) AS c FROM fraud_findings').get() as {c:number}).c},before);
 const stale=await call(port,'POST',`/api/fraud/findings/${id}/reviews`,body,auth);assert.equal(stale.status,409);assert.equal(stale.json.code,'conflict');
 const missing=await call(port,'POST','/api/fraud/findings/999999/reviews',body,auth);assert.equal(missing.status,404);
 const detail=await call(port,'GET',`/api/fraud/findings/${id}`,undefined,auth);assert.equal(detail.json.latestReview.disposition,'acknowledged');assert.equal(detail.json.latestReview.reason,'owner mulai investigasi');
});


test('POST /api/fraud/scans validates strict body enforces CSRF rate limit and stays read-only over financial facts',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});seedClosedVariance(db);const auth=await ownerAuth(port);
 const noCsrf=await call(port,'POST','/api/fraud/scans',{}, {cookie:auth.cookie});assert.equal(noCsrf.status,403);
 const unknown=await call(port,'POST','/api/fraud/scans',{unexpected:true},auth);assert.equal(unknown.status,400);
 const incomplete=await call(port,'POST','/api/fraud/scans',{from:'2026-01-01'},auth);assert.equal(incomplete.status,400);
 const before={sales:(db.prepare('SELECT COUNT(*) AS c FROM sale_documents').get() as {c:number}).c,cash:(db.prepare('SELECT COUNT(*) AS c FROM cash_sessions').get() as {c:number}).c,movements:(db.prepare('SELECT COUNT(*) AS c FROM movements').get() as {c:number}).c};
 const res=await call(port,'POST','/api/fraud/scans',{},auth);assert.equal(res.status,201,JSON.stringify(res.json));assert.equal(res.json.insertedFindings,1);assert.equal(res.json.coverage,'complete');
 assert.deepEqual({sales:(db.prepare('SELECT COUNT(*) AS c FROM sale_documents').get() as {c:number}).c,cash:(db.prepare('SELECT COUNT(*) AS c FROM cash_sessions').get() as {c:number}).c,movements:(db.prepare('SELECT COUNT(*) AS c FROM movements').get() as {c:number}).c},before);
 const limited=await call(port,'POST','/api/fraud/scans',{},auth);assert.equal(limited.status,429);assert.equal(limited.json.code,'rate_limited');
});

test('fraud policy endpoints create immutable preview versions with strict validation CSRF and exact rule strings',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const auth=await ownerAuth(port);
 const empty=await call(port,'GET','/api/fraud/policy',undefined,auth);assert.equal(empty.status,200,JSON.stringify(empty.json));assert.equal(empty.json.active,null);assert.deepEqual(empty.json.versions,[]);
 const input=defaultFraudPolicyInput();input.rules['af01.cash_variance'].warningMoney='20000';const body={input,reason:'owner preview tuning'};
 const noCsrf=await call(port,'POST','/api/fraud/policy-versions',body,{cookie:auth.cookie});assert.equal(noCsrf.status,403);
 const unknown=await call(port,'POST','/api/fraud/policy-versions',{...body,extra:true},auth);assert.equal(unknown.status,400);
 const float=await call(port,'POST','/api/fraud/policy-versions',{input:{...input,rules:{...input.rules,'af01.cash_variance':{...input.rules['af01.cash_variance'],warningMoney:20000}}},reason:'x'},auth);assert.equal(float.status,400);
 const res=await call(port,'POST','/api/fraud/policy-versions',body,auth);assert.equal(res.status,201,JSON.stringify(res.json));assert.equal(res.json.status,'preview');assert.match(res.json.rulesHash,/^[0-9a-f]{64}$/);
 const policy=await call(port,'GET','/api/fraud/policy',undefined,auth);assert.equal(policy.status,200);assert.equal(policy.json.versions.length,1);assert.equal(policy.json.versions[0].status,'preview');assert.equal(policy.json.versions[0].rules['af01.cash_variance'].warningMoney,'2000000');assert.equal(typeof policy.json.versions[0].rules['af01.cash_variance'].warningMoney,'string');assert.equal(policy.json.active,null);
});

test('fraud read endpoints reject unknown query keys instead of silently ignoring them',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});seedCashVarianceFinding(db);const auth=await ownerAuth(port);
 for(const path of['/api/fraud/findings?unexpected=1','/api/fraud/digest?date=2026-01-01&unexpected=1']){const res=await call(port,'GET',path,undefined,auth);assert.equal(res.status,400,`${path}: ${JSON.stringify(res.json)}`);assert.equal(res.json.code,'validation')}
});

test('GET /api/fraud/findings keyset pagination remains stable when detected timestamps tie',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const baseId=seedCashVarianceFinding(db);const auth=await ownerAuth(port);
 const src=db.prepare('SELECT * FROM fraud_findings WHERE id=?').get(baseId) as Record<string,unknown>;const cols=Object.keys(src).filter(k=>k!=='id');const insert=db.prepare(`INSERT INTO fraud_findings (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`);const copyIds:number[]=[];
 for(const suffix of['tie-a','tie-b']){const values=cols.map(k=>k==='dedup_key'?`${String(src.dedup_key)}:${suffix}`:src[k]);const result=insert.run(...values as never[]);copyIds.unshift(Number(result.lastInsertRowid))}
 const first=await call(port,'GET','/api/fraud/findings?limit=2',undefined,auth);assert.equal(first.status,200,JSON.stringify(first.json));assert.deepEqual(first.json.items.map((x:{id:number})=>x.id),copyIds);assert.equal(typeof first.json.nextCursor,'string');
 const second=await call(port,'GET',`/api/fraud/findings?limit=2&cursor=${encodeURIComponent(first.json.nextCursor)}`,undefined,auth);assert.equal(second.status,200,JSON.stringify(second.json));assert.deepEqual(second.json.items.map((x:{id:number})=>x.id),[baseId]);assert.equal(second.json.nextCursor,null);
 const seen=[...first.json.items,...second.json.items].map((x:{id:number})=>x.id);assert.equal(new Set(seen).size,seen.length);
});
