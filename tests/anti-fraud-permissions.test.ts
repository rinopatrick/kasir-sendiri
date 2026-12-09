import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { INTERNAL_SURFACE_PERMISSIONS, LOCATION_REQUIRED_PERMISSION_KEYS, PERMISSION_DEFINITIONS, PIN_SESSION_ALLOWED_KEYS, ROUTE_PERMISSIONS, validatePermissionRegistry } from '../src/identity/permission-registry.ts';

const PASS='owner test password';
async function fixture(){const db=new DatabaseSync(':memory:');applyMigrations(db);ensureDevSeed(db);const server=createServer(db);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));return{db,server,port:(server.address() as AddressInfo).port}}
function call(port:number,method:string,path:string,body?:unknown,headers:Record<string,string>={}){return new Promise<{status:number,json:any,headers:IncomingHttpHeaders}>((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode??0,json:text?JSON.parse(text):null,headers:res.headers}))});req.on('error',reject);req.end(payload)})}
async function close(server:Server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()))}
const cookies=(h:IncomingHttpHeaders)=>Array.isArray(h['set-cookie'])?h['set-cookie'].map(x=>x.split(';')[0]).join('; '):'';
async function owner(port:number){const boot=await call(port,'POST','/api/auth/bootstrap-owner',{username:'owner',displayName:'Owner',password:PASS,deviceName:'owner device',locationId:1});assert.equal(boot.status,201);return{cookie:cookies(boot.headers),'x-csrf-token':boot.json.csrfToken,userId:boot.json.user.id}}
function seedFindings(db:DatabaseSync){db.prepare(`INSERT INTO fraud_scan_runs(id,policy_version_id,rule_id,rule_version,trigger_type,status,started_at,completed_at,coverage) VALUES(1,NULL,'scan',1,'manual','complete','2026-01-02T00:00:30.000Z','2026-01-02T00:00:30.000Z','complete')`).run();const ins=db.prepare(`INSERT INTO fraud_findings(id,rule_id,rule_version,policy_version_id,severity,coverage,scope_location_id,scope_actor_user_id,scope_device_id,window_start,window_end,observed_value,observed_kind,threshold_value,threshold_kind,first_observed_at,detected_at,dedup_key,generation_id,scan_run_id) VALUES(?,?,?,NULL,?,?,?,?,NULL,?,?,?,?,?,?,?,?,?,?,1)`);
 ins.run(1,'af02.margin_below_cost',1,'critical','complete',1,'kasir','2026-01-01T10:00:00Z','2026-01-01T10:00:00Z','4500000','money_minor','5000000','money_minor','2026-01-01T10:00:00Z','2026-01-02T00:00:30Z','cost1','gen');
 ins.run(2,'af01.cash_variance',1,'critical','complete',2,'kasir','2026-01-01T10:00:00Z','2026-01-01T10:00:00Z','-5000000','money_minor','5000000','money_minor','2026-01-01T10:00:00Z','2026-01-02T00:00:30Z','loc2','gen');
 ins.run(3,'af04.sensitive_change',1,'critical','complete',null,null,'2026-01-01T10:00:00Z','2026-01-01T10:00:00Z','auth.user.manage','text','auth.user.manage','text','2026-01-01T10:00:00Z','2026-01-02T00:00:30Z','global','gen');
 db.prepare(`INSERT INTO fraud_finding_sources(finding_id,source_type,source_id,source_generation,source_role) VALUES(1,'movement','77','gen','primary'),(3,'audit','88','gen','primary')`).run()}
async function scopedLogin(db:DatabaseSync,port:number,ownerAuth:Record<string,string>,keys:string[]){db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,pin_enabled,must_change_password,location_scope_mode,auth_version) VALUES ('scoped','scoped','Scoped','active',?,0,0,'selected',1)`).run(hashPassword(PASS));db.prepare(`INSERT INTO auth_roles(id,key,name,description,system,active) VALUES ('role_scoped','role_scoped','scoped','test',0,1)`).run();db.prepare(`INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES ('scoped','role_scoped','scoped')`).run();for(const p of keys)db.prepare('INSERT INTO auth_role_permissions(role_id,permission_key,effect) VALUES (?,?,?)').run('role_scoped',p,'allow');db.prepare('INSERT INTO auth_user_location_scopes(user_id,location_id) VALUES (?,?)').run('scoped',1);const device=ownerAuth.cookie.split(';').map((x:string)=>x.trim()).find((x:string)=>x.startsWith(DEVICE_COOKIE+'='));const login=await call(port,'POST','/api/auth/login',{username:'scoped',password:PASS},{cookie:device!});assert.equal(login.status,200,JSON.stringify(login.json));return{cookie:cookies(login.headers),'x-csrf-token':login.json.csrfToken}}

test('fraud permission registry exact keys routes PIN exclusion remote restriction and internal surfaces',()=>{
 assert.doesNotThrow(()=>validatePermissionRegistry());const defs=new Map(PERMISSION_DEFINITIONS.map(x=>[x.key,x]));
 for(const key of['fraud.read','fraud.review','fraud.policy.manage']){assert.equal(defs.get(key)?.status,'active');assert.equal(PIN_SESSION_ALLOWED_KEYS.includes(key),false,`${key} must be denied to PIN sessions`)}
 assert.equal(defs.get('fraud.read')?.remoteRestricted,false);assert.equal(defs.get('fraud.review')?.remoteRestricted,true);assert.equal(defs.get('fraud.policy.manage')?.remoteRestricted,true);assert.ok(LOCATION_REQUIRED_PERMISSION_KEYS.includes('fraud.read'));assert.ok(LOCATION_REQUIRED_PERMISSION_KEYS.includes('fraud.review'));
 for(const[method,path,permission]of[['GET','/api/fraud/findings','fraud.read'],['GET','/api/fraud/findings/:id','fraud.read'],['GET','/api/fraud/digest','fraud.read'],['GET','/api/fraud/health','fraud.read'],['POST','/api/fraud/scans','fraud.read'],['POST','/api/fraud/findings/:id/reviews','fraud.review'],['GET','/api/fraud/policy','fraud.policy.manage'],['POST','/api/fraud/policy-versions','fraud.policy.manage']]as const)assert.ok(ROUTE_PERMISSIONS.some(r=>r.method===method&&r.path===path&&r.permission===permission),`${method} ${path}`);
 for(const surface of['read-model:fraud.source-redaction','domain:fraud.review','domain:fraud.policy.manage','process:fraud.scanner'])assert.ok(INTERNAL_SURFACE_PERMISSIONS.some(x=>x.surface===surface),surface);
});

test('default-deny users cannot use any fraud endpoint even with valid session and CSRF',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const own=await owner(port);seedFindings(db);const scoped=await scopedLogin(db,port,own,['bootstrap.read']);
 for(const[method,path,body]of[['GET','/api/fraud/health',undefined],['GET','/api/fraud/findings',undefined],['GET','/api/fraud/findings/1',undefined],['GET','/api/fraud/digest?date=2026-01-01',undefined],['POST','/api/fraud/scans',{}],['POST','/api/fraud/findings/1/reviews',{expectedPreviousReviewId:null,disposition:'acknowledged',reason:'x'}],['GET','/api/fraud/policy',undefined],['POST','/api/fraud/policy-versions',{input:{},reason:'x'}]]as const){const res=await call(port,method,path,body,scoped);assert.equal(res.status,403,`${method} ${path}: ${JSON.stringify(res.json)}`);assert.equal(res.json.code,'forbidden')}
});

test('scoped fraud reader sees only authorized location and cost/audit evidence is redacted non-enumerating',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const own=await owner(port);seedFindings(db);const scoped=await scopedLogin(db,port,own,['bootstrap.read','fraud.read']);
 const list=await call(port,'GET','/api/fraud/findings',undefined,scoped);assert.equal(list.status,200,JSON.stringify(list.json));assert.deepEqual(list.json.items.map((x:any)=>x.id),[1]);assert.equal(JSON.stringify(list.json).includes('loc2'),false);assert.equal(JSON.stringify(list.json).includes('sensitive_change'),false);
 const local=await call(port,'GET','/api/fraud/findings/1',undefined,scoped);assert.equal(local.status,200,JSON.stringify(local.json));assert.equal(local.json.observedValue,'redacted');assert.equal(local.json.thresholdValue,'redacted');assert.equal(local.json.redaction.cost,true);assert.equal(local.json.sources[0].redacted,true);assert.equal(local.json.sources[0].sourceId,null);
 for(const id of[2,3,999]){const res=await call(port,'GET',`/api/fraud/findings/${id}`,undefined,scoped);assert.equal(res.status,404);assert.equal(res.json.code,'not_found')}
 const digest=await call(port,'GET','/api/fraud/digest?date=2026-01-01',undefined,scoped);assert.equal(digest.status,200);assert.equal(digest.json.totals.findings,1,'digest must count only the authorized local finding');assert.deepEqual(Object.keys(digest.json.byRule),['af02.margin_below_cost']);
});

test('unbound all-location owner can read global security findings with audit permission while scoped actors cannot',async t=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const auth=await owner(port);seedFindings(db);
 db.exec("UPDATE auth_devices SET location_id=NULL,type='owner_remote'");
 const list=await call(port,'GET','/api/fraud/findings',undefined,auth);if(list.status!==200)console.log('denial',db.prepare("SELECT action,reason,after_json FROM audit_events WHERE action LIKE '%denied%' OR action LIKE '%reject%' ORDER BY id DESC LIMIT 3").all(),db.prepare('SELECT type,location_id,status FROM auth_devices').all());assert.equal(list.status,200,JSON.stringify(list.json));assert.deepEqual(list.json.items.map((x:any)=>x.id),[3,2,1]);
 const global=await call(port,'GET','/api/fraud/findings/3',undefined,auth);assert.equal(global.status,200,JSON.stringify(global.json));assert.equal(global.json.scopeLocationId,null);assert.equal(global.json.sources[0].redacted,false);
});
