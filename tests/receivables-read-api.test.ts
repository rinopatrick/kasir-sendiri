import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { applyMigrations } from '../src/db/schema.ts';
import { createServer } from '../src/server/http.ts';
import { ensureDevSeed } from '../src/server/seed.ts';
import { hashPassword } from '../src/identity/credentials.ts';
import { DEVICE_COOKIE } from '../src/server/router.ts';

const PASS='owner test password';
async function fixture(){const db=new DatabaseSync(':memory:');applyMigrations(db);ensureDevSeed(db);const server=createServer(db);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));return{db,server,port:(server.address() as AddressInfo).port}}
function call(port:number,method:string,path:string,body?:unknown,headers:Record<string,string>={}){return new Promise<{status:number;json:any;headers:IncomingHttpHeaders}>((resolve,reject)=>{const payload=body===undefined?'':JSON.stringify(body);const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode??0,json:text?JSON.parse(text):null,headers:res.headers}))});req.on('error',reject);req.end(payload)})}
async function close(server:Server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()))}
const cookies=(h:IncomingHttpHeaders)=>Array.isArray(h['set-cookie'])?h['set-cookie'].map(x=>x.split(';')[0]).join('; '):'';
async function owner(port:number){const boot=await call(port,'POST','/api/auth/bootstrap-owner',{username:'owner',displayName:'Owner',password:PASS,deviceName:'owner device',locationId:1});assert.equal(boot.status,201);return{cookie:cookies(boot.headers),'x-csrf-token':boot.json.csrfToken,userId:boot.json.user.id}}
function seedFact(db:DatabaseSync,userId:string){db.exec(`INSERT OR IGNORE INTO locations(id,name,code) VALUES (2,'Cabang','CBG');INSERT INTO customers(id,code,display_name,customer_type_id,customer_tier_id,source,created_by_user_id) VALUES ('c1','C1','Customer One','ctype-individual','ctier-umum','admin','${userId}');INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (91,1,'${userId}',0,'dev-seed','open91');INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES ('sale1','sk1',1,91,0,0,0,'${userId}','dev-seed'),('sale2','sk2',2,91,0,0,0,'${userId}','dev-seed');`);
 for(const id of ['ji1','ji2','jp1'])db.prepare(`INSERT INTO accounting_journal_entries(id,journal_no,source_type,source_id,source_event_version,document_date,posting_rule_set_id,payload_hash,actor_user_id,actor_device_id,idempotency_key) VALUES (?,?,'test',?,1,'2026-01-05','rules-sale-v2','hash',?,'dev-seed',?)`).run(id,'J'+id,id,userId,'ik'+id);
 db.exec(`INSERT INTO receivable_documents(id,document_no,customer_id,source_type,sale_ref,document_date,due_date,original_amount_minor,initial_outstanding_minor,origin_location_id,due_date_source,policy_snapshot_json,policy_snapshot_hash,journal_id,actor_user_id,actor_device_id,actor_location_id,idempotency_key) VALUES ('inv1','AR-1','c1','sale','sale1','2026-01-01','2026-01-11',10000,10000,1,'customer','{"x":1}','hashp','ji1','${userId}','dev-seed',1,'ikinv1'),('inv2','AR-2','c1','sale','sale2','2026-01-01','2026-01-11',5000,5000,2,'customer',NULL,NULL,'ji2','${userId}','dev-seed',2,'ikinv2');INSERT INTO receivable_payment_documents(id,payment_no,customer_id,document_kind,collection_context,received_at,location_id,device_id,cash_session_id,overpayment_outcome,payment_policy_snapshot_json,total_tendered_minor,cash_change_minor,total_allocated_minor,journal_id,actor_user_id,actor_device_id,actor_location_id,idempotency_key) VALUES ('pay1','PTG-1','c1','payment','counter','2026-01-05T10:00:00Z',1,'dev-seed',91,'none','{"p":1}',4000,0,4000,'jp1','${userId}','dev-seed',1,'ikpay1');INSERT INTO receivable_payment_tenders(id,payment_document_id,line_no,channel_code,custody,gross_minor,change_minor,idempotency_key) VALUES ('ten1','pay1',1,'cash','cash_drawer',4000,0,'ikten1');INSERT INTO receivable_payment_allocations(id,payment_document_id,line_no,receivable_id,allocation_type,amount_minor,origin_location_id,idempotency_key) VALUES ('al1','pay1',1,'inv1','payment',4000,1,'ikal1')`)}
function noExactNumbers(value:unknown,path='root'){if(Array.isArray(value))value.forEach((v,i)=>noExactNumbers(v,`${path}[${i}]`));else if(value&&typeof value==='object')for(const[k,v]of Object.entries(value)){if(/Minor$/.test(k)&&v!==null)assert.equal(typeof v,'string',`${path}.${k}`);noExactNumbers(v,`${path}.${k}`)}}

test('GET piutang read endpoints return exact open items global exposure invoice and payment detail',async(t)=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const auth=await owner(port);seedFact(db,auth.userId);
 const open=await call(port,'GET','/api/piutang/open-items?includePaid=true&asOfDate=2026-01-21',undefined,auth);assert.equal(open.status,200,JSON.stringify(open.json));assert.equal(open.json.items.length,1);assert.equal(open.json.items[0].outstandingAmountMinor,'6000');assert.equal(open.json.items[0].daysOverdue,10);assert.equal(open.json.items[0].lastPaymentDate,'2026-01-05T10:00:00Z');noExactNumbers(open.json);
 const exposure=await call(port,'GET','/api/piutang/customers/c1/exposure?asOfDate=2026-01-21',undefined,auth);assert.equal(exposure.status,200);assert.equal(exposure.json.outstandingAmountMinor,'11000');assert.equal(exposure.json.openDocumentCount,2);assert.equal(exposure.json.maxOverdueDays,10);noExactNumbers(exposure.json);
 const doc=await call(port,'GET','/api/piutang/documents/inv1',undefined,auth);assert.equal(doc.status,200);assert.equal(doc.json.saleRef,'sale1');assert.equal(doc.json.journalId,'ji1');assert.equal(doc.json.actor.deviceId,'dev-seed');assert.deepEqual(doc.json.policySnapshot,{x:1});assert.equal(doc.json.allocations[0].amountMinor,'4000');noExactNumbers(doc.json);
 const pay=await call(port,'GET','/api/piutang/payments/pay1',undefined,auth);assert.equal(pay.status,200);assert.equal(pay.json.totalTenderedMinor,'4000');assert.equal(pay.json.tenders[0].grossMinor,'4000');assert.equal(pay.json.journalId,'jp1');assert.equal(pay.json.cashSessionId,91);noExactNumbers(pay.json);
});

test('cross-location actor without valid scope cannot read invoice payment or scoped open items',async(t)=>{
 const{db,server,port}=await fixture();t.after(async()=>{await close(server);db.close()});const auth=await owner(port);seedFact(db,auth.userId);
 db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,pin_enabled,must_change_password,location_scope_mode,auth_version) VALUES ('scoped','scoped','Scoped','active',?,0,0,'selected',1)`).run(hashPassword(PASS));
 db.prepare(`INSERT INTO auth_roles(id,key,name,description,system,active) VALUES ('role_scoped','role_scoped','scoped','test',0,1)`).run();
 db.prepare(`INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES ('scoped','role_scoped','scoped')`).run();
 for(const p of ['bootstrap.read','piutang.read'])db.prepare('INSERT INTO auth_role_permissions(role_id,permission_key,effect) VALUES (?,?,?)').run('role_scoped',p,'allow');
 db.prepare('INSERT INTO auth_user_location_scopes(user_id,location_id) VALUES (?,?)').run('scoped',1);
 const device=auth.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith(DEVICE_COOKIE+'='));
 const login=await call(port,'POST','/api/auth/login',{username:'scoped',password:PASS},{cookie:device!});assert.equal(login.status,200,JSON.stringify(login.json));const scoped={cookie:cookies(login.headers),'x-csrf-token':login.json.csrfToken};
 const local=await call(port,'GET','/api/piutang/open-items?includePaid=true&asOfDate=2026-01-21',undefined,scoped);assert.equal(local.status,200);assert.deepEqual(local.json.items.map((x:any)=>x.invoiceId),['inv1']);
 const other=await call(port,'GET','/api/piutang/open-items?originLocationId=2',undefined,scoped);assert.equal(other.status,403);
 const doc=await call(port,'GET','/api/piutang/documents/inv2',undefined,scoped);assert.equal(doc.status,403);assert.equal(doc.json.code,'forbidden');
 const pay=await call(port,'GET','/api/piutang/payments/pay1',undefined,scoped);assert.equal(pay.status,200);
 const noPermission=await call(port,'GET','/api/piutang/documents/inv1',undefined,{cookie:device!});assert.equal(noPermission.status,401);
});
