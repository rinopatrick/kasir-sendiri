import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { writeAuditEvent, readAuditEvents, redactAuditPayload, assertAuditWriteAllowedForAction } from '../src/identity/audit.ts';
import type { ActorContext } from '../src/identity/types.ts';

function openDb(): DatabaseSync { const db=new DatabaseSync(':memory:'); applyMigrations(db); db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')"); seedIdentityRoles(db); return db; }
function actor(db:DatabaseSync, key:'owner'|'cashier'='owner'): ActorContext {
 const role=db.prepare('SELECT id FROM auth_roles WHERE key=?').get(key) as {id:string};
 db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES (?,?,?,'active','x','all',1)").run(`u-${key}`,key,key);
 db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run(`u-${key}`,role.id);
 db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES (?,?,?,?, 'active','h')").run(`d-${key}`,key,'backoffice',null);
 db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at) VALUES (?,?,?,?,?,1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')").run(`s-${key}`,`u-${key}`,`d-${key}`,`t-${key}`,`c-${key}`);
 return {userId:`u-${key}`,username:key,displayName:key,sessionId:`s-${key}`,deviceId:`d-${key}`,deviceType:'backoffice',locationId:null,roles:[],isRemote:false,authVersion:1,credentialKind:'password'};
}
function rows(db:DatabaseSync){return db.prepare('SELECT * FROM audit_events ORDER BY id').all() as any[]}

test('write redacts recursively derives actor/system fields hashes canonically and append-only holds',()=>{
 const db=openDb(),a=actor(db); const before={z:1,Password:'plain-password',nested:[{sessionToken:'plain-token'},null],deep:{pinCode:'123456'}};
 const id=writeAuditEvent(db,{actor:a,action:'sale.create',objectType:'sale',objectId:'s1',outcome:'success',before,after:{z:1,Password:'plain-password',nested:[{sessionToken:'plain-token'},null],deep:{pinCode:'123456'}},correlationId:'c1'});
 assert.ok(id>0); const r=rows(db)[0]; assert.equal(r.actor_user_id,a.userId);assert.equal(r.actor_session_id,a.sessionId);assert.equal(r.actor_device_id,a.deviceId);assert.equal(r.is_remote,0);assert.equal(r.network_context_json,null);
 for(const col of ['before_json','after_json']) { assert.ok(r[col].includes('[redacted]')); for(const s of ['plain-password','plain-token','123456']) assert.equal(r[col].includes(s),false); }
 const reversed=writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{b:2,a:1},after:null}); const forward=writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{a:1,b:2}});
 const rs=rows(db); assert.equal(rs[1].actor_user_id,null); assert.equal(rs[1].payload_hash,rs[2].payload_hash); assert.equal(rows(db)[0].payload_hash.length,64);
 assert.throws(()=>db.prepare('UPDATE audit_events SET action=?').run('x'),/immutable/);assert.throws(()=>db.prepare('DELETE FROM audit_events').run(),/immutable/);
 assert.deepEqual(redactAuditPayload({TOKEN:1,items:[{verifier:'x'}],keep:2}),{TOKEN:'[redacted]',items:[{verifier:'[redacted]'}],keep:2});
 assert.ok(reversed>0&&forward>0);
});

test('payload validation bounds hash difference action guard and transaction atomicity',()=>{
 const db=openDb(); const circular:any={};circular.self=circular; assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:circular}),/serial|circular/i);
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{x:1n}}),/serial/i); assert.throws(()=>writeAuditEvent(db,{actor:null,action:'x',outcome:'success'}),/action/i); assert.throws(()=>assertAuditWriteAllowedForAction('audit.read'),/reserved|audit/i); assert.doesNotThrow(()=>assertAuditWriteAllowedForAction('sale.create'));
 db.exec('BEGIN'); writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success'}); db.exec('ROLLBACK'); assert.equal(rows(db).length,0);
 db.exec(`CREATE TRIGGER reject_audit_test BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'audit forced failure'); END`);
 db.exec('BEGIN'); db.prepare("INSERT INTO locations(id,name,code) VALUES (9,'rollback','RB9')").run(); assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success'}),/forced failure/); db.exec('ROLLBACK'); assert.equal(db.prepare('SELECT COUNT(*) c FROM locations WHERE id=9').get()?.c,0); db.exec('DROP TRIGGER reject_audit_test');
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{a:{b:{c:{d:{e:{f:{g:{h:{i:1}}}}}}}}}}),/depth/i);
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:Array(51).fill(1)}),/breadth/i);
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{x:'x'.repeat(501)}}),/string/i);
 const big:Record<string,string>={};for(let i=0;i<20;i++)big['k'+String(i).padStart(2,'0')]='x'.repeat(300);writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:big});const stored=rows(db).at(-1).after_json;assert.ok(stored.includes('truncated'));JSON.parse(stored);
 const a=writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{a:1}});const b=writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{a:2}});writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{a:'1'}});const rr=rows(db);assert.notEqual(rr.at(-3).payload_hash,rr.at(-2).payload_hash);assert.notEqual(rr.at(-3).payload_hash,rr.at(-1).payload_hash,'numeric and string one must hash distinctly');assert.ok(a<b);
});

test('clock rollback detection precedes business event atomically without rewriting rows',()=>{
 const db=openDb(); db.prepare("INSERT INTO audit_events(occurred_at,action,outcome) VALUES (?,'seed.event','success')").run(new Date(Date.now()+10000).toISOString()); const before=rows(db)[0].occurred_at;
 const id=writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success'}); const rs=rows(db); assert.equal(rs.length,3);assert.equal(rs[1].action,'security.clock_rollback_detected');assert.equal(rs[1].outcome,'error');assert.equal(rs[2].id,id);assert.equal(rs[0].occurred_at,before);assert.ok(rs[1].after_json.includes('skew'));
});

test('read authorizes filters self-audits once redacts legacy rows and hides invalid json',()=>{
 const db=openDb(),owner=actor(db),cashier=actor(db,'cashier'); const secret='super-secret-value';
 writeAuditEvent(db,{actor:owner,action:'sale.create',objectType:'sale',objectId:'1',outcome:'success',after:{note:'ok'},correlationId:secret});
 writeAuditEvent(db,{actor:owner,action:'sale.void',objectType:'sale',objectId:'2',outcome:'denied',reason:'no'});
 db.prepare("INSERT INTO audit_events(occurred_at,action,outcome,before_json,after_json) VALUES ('2020-01-01T00:00:00.000Z','legacy.event','success',?,?)").run('not-json',JSON.stringify({token:secret}));
 assert.throws(()=>readAuditEvents(db,cashier,{}),/audit\.read/);assert.equal(rows(db).filter(r=>r.action==='audit.read').length,0);
 const out=readAuditEvents(db,owner,{actionPrefix:'sale.',outcome:'success',actorUserId:owner.userId,objectType:'sale',objectId:'1',occurredFrom:'2000-01-01',occurredTo:'2999-01-01',limit:1}); assert.equal(out.length,1);assert.equal(out[0].action,'sale.create');assert.equal(out[0].objectId,'1');
 assert.equal(rows(db).filter(r=>r.action==='audit.read').length,1); assert.equal(out.some(r=>r.action==='audit.read'),false);
 const legacy=readAuditEvents(db,owner,{action:'legacy.event'}); assert.equal(legacy[0].beforeJson,null);assert.equal(legacy[0].afterJson?.includes(secret),false);assert.ok(legacy[0].afterJson?.includes('[redacted]'));
 assert.equal(readAuditEvents(db,owner,{limit:999}).length<=200,true);assert.equal(readAuditEvents(db,owner,{actionPrefix:'sale%'}).length,0);assert.throws(()=>readAuditEvents(db,owner,{action:'x',actionPrefix:'x'}),/both|filter/i);assert.throws(()=>readAuditEvents(db,owner,{occurredFrom:'bad'}),/date/i);
 for(const row of legacy) assert.equal(JSON.stringify(row).includes(secret),false); assert.equal(rows(db).at(-1).after_json.includes(secret),false);
});

test('read rejects inside caller transaction before query and writes no self-audit',()=>{
 const db=openDb(),owner=actor(db);
 writeAuditEvent(db,{actor:owner,action:'sale.create',outcome:'success'});
 db.exec('BEGIN');
 assert.throws(()=>readAuditEvents(db,owner,{}),/separate transaction/);
 db.exec('ROLLBACK');
 assert.equal(rows(db).filter(r=>r.action==='audit.read').length,0,'rejected read must not write audit.read inside caller transaction');
 const out=readAuditEvents(db,owner,{});
 assert.ok(out.length>=1,'outside-transaction read must still work');
 assert.equal(rows(db).filter(r=>r.action==='audit.read').length,1);
});

test('payload hash commits to the single normalized representation actually stored',()=>{
 const db=openDb();
 let nextValue=1;
 const evil:Record<string,unknown>={};
 Object.defineProperty(evil,'v',{enumerable:true,configurable:true,get:()=>nextValue++});
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:evil});
 const stored=rows(db).at(-1);
 const storedValue=JSON.parse(stored.after_json).v as number;
 assert.equal(nextValue,storedValue+1,'mutable getter must be read exactly once across storage and hashing');
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{v:storedValue}});
 const reference=rows(db).at(-1);
 assert.equal(stored.payload_hash,reference.payload_hash,'hash must commit to the value actually stored, not a second read');
});

test('non-plain objects are rejected and own __proto__ keys survive normalization and redaction',()=>{
 const db=openDb();
 class Payload{ x=1; }
 for(const bad of [{when:new Date(0)},{m:new Map()},new Payload(),new Date(0),new Map()]) {
   assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:bad}),/plain/i);
 }
 for(const bad of [new Date(0),new Map(),new Payload(),{when:new Date(0)}]) {
   assert.throws(()=>redactAuditPayload(bad),/plain/i);
 }
 const nullProto=Object.create(null) as Record<string,unknown>; nullProto.ok=1;
 assert.doesNotThrow(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:nullProto}));
 assert.doesNotThrow(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{arr:[1,2,{nested:true}]}}));
 const withProto=JSON.parse('{"__proto__":{"tokenValue":"abc","keep":1},"safe":2}');
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:withProto});
 const parsed=JSON.parse(rows(db).at(-1).after_json);
 assert.ok(Object.prototype.hasOwnProperty.call(parsed,'__proto__'),'stored json must preserve enumerable own __proto__ key');
 assert.deepEqual(parsed.__proto__,{tokenValue:'[redacted]',keep:1});
 assert.equal(parsed.safe,2);
 const redacted=redactAuditPayload(JSON.parse('{"__proto__":{"secretKey":"x"},"a":1}')) as any;
 assert.ok(Object.prototype.hasOwnProperty.call(redacted,'__proto__'),'redaction must preserve enumerable own __proto__ key');
 assert.deepEqual(redacted.__proto__,{secretKey:'[redacted]'});
 assert.equal(({} as any).secretKey,undefined,'no prototype pollution');
 assert.equal(({} as any).tokenValue,undefined,'no prototype pollution');
});

test('undefined filter fields behave as absent and malformed filter roots fail before query',()=>{
 const db=openDb(),owner=actor(db);
 writeAuditEvent(db,{actor:owner,action:'sale.create',outcome:'success'});
 const out=readAuditEvents(db,owner,{action:undefined,limit:undefined});
 assert.ok(out.length>=1,'explicitly undefined filter fields must behave as absent');
 const selfAudit=rows(db).filter(r=>r.action==='audit.read').at(-1);
 assert.ok(selfAudit,'successful read must write self-audit');
 const meta=JSON.parse(selfAudit.after_json);
 assert.equal('action' in meta.filter,false,'undefined filter fields must be omitted from self-audit metadata');
 assert.equal('limit' in meta.filter,false);
 for(const bad of [null,[],'x',5]) {
   assert.throws(()=>readAuditEvents(db,owner,bad as any),/filter/i);
 }
 assert.equal(rows(db).filter(r=>r.action==='audit.read').length,1,'malformed filters must fail before query and write nothing');
});

test('every sensitive key family redacts recursively case-insensitively and no plaintext reaches rows or self-audit',()=>{
 const db=openDb(),owner=actor(db);
 const material='plaintext-secret-material-x9';
 const payload={
  PASSWORD:material,pinCode:material,Token:material,topSecret:material,SessionId:material,csrfToken:material,authCode:material,VERIFIER:material,
  nested:[{password:material,inner:{PIN:material}}],keep:'visible'
 };
 writeAuditEvent(db,{actor:owner,action:'sale.create',outcome:'success',before:payload,after:payload});
 const raw=rows(db).at(-1);
 for(const col of ['before_json','after_json']) {
  assert.equal(raw[col].includes(material),false,`${col} must not contain plaintext secret material`);
  for(const key of ['PASSWORD','pinCode','Token','topSecret','SessionId','csrfToken','authCode','VERIFIER','password','PIN']) {
    assert.ok(raw[col].includes(`"${key}"`),`sensitive key ${key} itself remains visible`);
  }
  assert.ok(raw[col].includes('[redacted]'));
  assert.ok(raw[col].includes('visible'),'non-sensitive values survive');
 }
 const out=readAuditEvents(db,owner,{});
 assert.ok(out.length>=1);
 for(const row of out) assert.equal(JSON.stringify(row).includes(material),false,'returned rows must not contain plaintext secret material');
 for(const r of rows(db).filter(r=>r.action==='audit.read')) {
  assert.equal(String(r.before_json).includes(material),false,'self-audit before_json must not contain plaintext secret material');
  assert.equal(String(r.after_json).includes(material),false,'self-audit metadata must not contain plaintext secret material');
 }
});

test('actor location session and remote context derive into audit row and read model',()=>{
 const db=openDb(),owner=actor(db);
 const located={...owner,locationId:1};
 const remote={...owner,isRemote:true};
 writeAuditEvent(db,{actor:located,action:'sale.create',outcome:'success'});
 writeAuditEvent(db,{actor:remote,action:'sale.void',outcome:'success'});
 writeAuditEvent(db,{actor:null,action:'system.boot',outcome:'success'});
 const rs=rows(db);
 assert.equal(rs[0].location_id,1,'actor locationId must be derived into the audit row');
 assert.equal(rs[0].is_remote,0);
 assert.equal(rs[1].is_remote,1);
 assert.equal(rs[2].actor_session_id,null);
 assert.equal(rs[2].is_remote,null);
 const out=readAuditEvents(db,owner,{actionPrefix:'sale.'});
 assert.equal(out.length,2);
 const createRow=out.find(r=>r.action==='sale.create');
 assert.equal(createRow?.actorSessionId,owner.sessionId);
 assert.equal(createRow?.isRemote,false);
 assert.equal(createRow?.locationId,1);
 const voidRow=out.find(r=>r.action==='sale.void');
 assert.equal(voidRow?.isRemote,true);
 assert.equal(voidRow?.actorSessionId,owner.sessionId);
 const sys=readAuditEvents(db,owner,{action:'system.boot'});
 assert.equal(sys[0].actorSessionId,null,'system events expose null session in read model');
 assert.equal(sys[0].isRemote,null,'system events expose null remote context in read model');
});

test('LIKE prefixes escape percent underscore and backslash literally',()=>{
 const db=openDb(),owner=actor(db);
 const ts='2020-01-01T00:00:00.000Z';
 for(const action of ['sale_a','saleXa','sale\\a','sale%a']) {
   db.prepare('INSERT INTO audit_events(occurred_at,action,outcome) VALUES (?,?,?)').run(ts,action,'success');
 }
 const underscore=readAuditEvents(db,owner,{actionPrefix:'sale_'});
 assert.deepEqual(underscore.map(r=>r.action),['sale_a'],'underscore in prefix must be literal, not a wildcard');
 const backslash=readAuditEvents(db,owner,{actionPrefix:'sale\\'});
 assert.deepEqual(backslash.map(r=>r.action),['sale\\a'],'backslash in prefix must be literal, not an escape');
 const percent=readAuditEvents(db,owner,{actionPrefix:'sale%'});
 assert.deepEqual(percent.map(r=>r.action),['sale%a'],'percent in prefix must be literal, not a wildcard');
});

test('clock rollback detection and business event roll back together when business insertion fails',()=>{
 const db=openDb();
 db.prepare("INSERT INTO audit_events(occurred_at,action,outcome) VALUES (?,'seed.event','success')").run(new Date(Date.now()+10000).toISOString());
 db.exec("CREATE TRIGGER reject_business_audit BEFORE INSERT ON audit_events WHEN NEW.action='sale.create' BEGIN SELECT RAISE(ABORT,'forced business failure'); END");
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success'}),/forced business failure/);
 assert.equal(rows(db).length,1,'no partial detection or business row may survive rollback');
 assert.equal(rows(db).filter(r=>r.action==='security.clock_rollback_detected').length,0,'detection row must roll back atomically with the failed business event');
 assert.equal(rows(db)[0].action,'seed.event');
});

test('read ordering wildcard literal prefixes default and clamped limits are exact',()=>{
 const db=openDb(),owner=actor(db);
 db.prepare("INSERT INTO audit_events(occurred_at,action,outcome) VALUES ('2020-01-01T00:00:00.000Z','sale%literal','success')").run();
 const literal=readAuditEvents(db,owner,{actionPrefix:'sale%'});assert.equal(literal.length,1);assert.equal(literal[0].action,'sale%literal');
 for(let i=0;i<205;i++)db.prepare('INSERT INTO audit_events(occurred_at,action,outcome) VALUES (?,?,?)').run(new Date(Date.UTC(2021,0,1)+i*1000).toISOString(),'bulk.event','success');
 const page=readAuditEvents(db,owner,{action:'bulk.event'});assert.equal(page.length,50);assert.equal(readAuditEvents(db,owner,{action:'bulk.event',limit:999}).length,200);
 for(let i=1;i<page.length;i++)assert.ok(Date.parse(page[i-1].occurredAt)>Date.parse(page[i].occurredAt)||(page[i-1].occurredAt===page[i].occurredAt&&page[i-1].id>page[i].id));assert.throws(()=>readAuditEvents(db,owner,{limit:'50' as any}),/limit/);assert.throws(()=>readAuditEvents(db,owner,{action:''}),/action/);
});

test('authorization and cookie keys redact recursively case-insensitively in stored json and redact helper',()=>{
 const db=openDb();
 const bearer='Bearer live-bearer-token-xyzzy';
 const cookieValue='sessionid=abc123cookiestring';
 const payload={headers:{Authorization:bearer,Cookie:cookieValue,'x-custom':'ok'},nested:[{authorization:bearer},{COOKIE:cookieValue},{'Set-Cookie':cookieValue}],keep:'visible'};
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:payload,after:payload});
 const raw=rows(db).at(-1);
 for(const col of ['before_json','after_json']){
  for(const sensitive of [bearer,cookieValue,'abc123cookiestring']) assert.equal(raw[col].includes(sensitive),false,`${col} must not contain captured header values`);
  assert.ok(raw[col].includes('[redacted]'));
  assert.ok(raw[col].includes('visible'),'non-sensitive values survive');
 }
 const parsed=JSON.parse(raw.after_json);
 assert.equal(parsed.headers.Authorization,'[redacted]');
 assert.equal(parsed.headers.Cookie,'[redacted]');
 assert.equal(parsed.headers['x-custom'],'ok');
 assert.equal(parsed.nested[0].authorization,'[redacted]');
 assert.equal(parsed.nested[1].COOKIE,'[redacted]');
 assert.equal(parsed.nested[2]['Set-Cookie'],'[redacted]');
 assert.deepEqual(redactAuditPayload({Authorization:'bearer-x',jar:{cookie:'c=1'},keep:1}),{Authorization:'[redacted]',jar:{cookie:'[redacted]'},keep:1});
});

test('arrays with overridden instance or subclass map are still normalized and redacted intrinsically',()=>{
 const db=openDb();
 const secret='array-map-bypass-secret';
 const patched=[{token:secret},2];
 (patched as any).map=function map(){ return Array.prototype.slice.call(this); };
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{items:patched}});
 const stored=JSON.parse(rows(db).at(-1).after_json);
 assert.deepEqual(stored,{items:[{token:'[redacted]'},2]},'instance-overridden map must not bypass normalization or redaction');
 class EvilArray extends Array<unknown> {
  map(...args:any[]):any{ return Array.prototype.slice.call(this); }
 }
 const evil=new EvilArray();
 evil.push({password:secret},5);
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{items:evil}});
 const stored2=JSON.parse(rows(db).at(-1).after_json);
 assert.deepEqual(stored2,{items:[{password:'[redacted]'},5]},'subclass-overridden map must not bypass normalization or redaction');
 for(const r of rows(db)) assert.equal(String(r.after_json).includes(secret),false,'overridden map must never leak plaintext into stored rows');
 assert.deepEqual(redactAuditPayload(patched),[{token:'[redacted]'},2],'exported redaction must not invoke user-controlled map');
});

test('read filter properties are snapshotted once so mutable getters stay consistent everywhere',()=>{
 const db=openDb(),owner=actor(db);
 writeAuditEvent(db,{actor:owner,action:'sale.create',outcome:'success'});
 writeAuditEvent(db,{actor:owner,action:'sale.void',outcome:'success'});
 let reads=0;
 const filter:any={};
 Object.defineProperty(filter,'action',{enumerable:true,configurable:true,get:()=>{reads+=1;return reads===1?'sale.create':'sale.void';}});
 const out=readAuditEvents(db,owner,filter);
 assert.equal(reads,1,'filter.action getter must be read exactly once');
 assert.ok(out.length>=1,'snapshotted first-read value must drive the query');
 for(const r of out) assert.equal(r.action,'sale.create','query must use the snapshotted first-read value');
 const selfAudit=rows(db).filter(r=>r.action==='audit.read').at(-1);
 assert.ok(selfAudit,'successful read must write self-audit');
 const meta=JSON.parse(selfAudit.after_json);
 assert.equal(meta.filter.action,'sale.create','self-audit summary must match the value actually queried');
});

test('shared-reference DAG expansion is bounded by node and key-byte budgets instead of hanging',()=>{
 const db=openDb();
 // Amplify within per-node depth/breadth limits: 4 levels of 20 keys all referencing one shared child.
 // Expansion multiplies to ~168k visited nodes from a tiny input; a budget must cut this off fast.
 let node:any={leaf:'x'};
 for(let level=0;level<4;level++){
  const parent:any={};
  for(let k=0;k<20;k++)parent['k'+String(k).padStart(2,'0')]=node;
  node=parent;
 }
 const startedAt=Date.now();
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:node}),/node|key byte/i);
 assert.ok(Date.now()-startedAt<10000,'budgeted failure must return quickly rather than hanging');
 const shared={v:1};
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{a:shared,b:shared,c:[shared]}});
 const parsed=JSON.parse(rows(db).at(-1).after_json);
 assert.deepEqual(parsed,{a:{v:1},b:{v:1},c:[{v:1}]},'moderate sharing within budget must still write normally');
 const circular:any={};circular.self=circular;
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:circular}),/circular/i,'circular detection must keep working');
});

test('payload hash recomputes from the exact stored before and after json including truncated payloads',()=>{
 const db=openDb();
 const hash=(before:string|null,after:string|null)=>createHash('sha256').update(`${before??''}\n${after??''}`,'utf8').digest('hex');
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{a:1,nested:{b:'x'}},after:{c:2}});
 let stored=rows(db).at(-1);
 assert.equal(stored.payload_hash,hash(stored.before_json,stored.after_json),'hash must recompute from the stored row json');
 const big:Record<string,string>={};
 for(let i=0;i<20;i++)big['k'+String(i).padStart(2,'0')]='x'.repeat(300);
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:big});
 stored=rows(db).at(-1);
 assert.ok(stored.after_json.includes('truncated'),'oversized payload must store the truncation summary');
 assert.equal(stored.payload_hash,hash(stored.before_json,stored.after_json),'hash must recompute for truncated payloads');
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{q:1}});
 stored=rows(db).at(-1);
 assert.equal(stored.payload_hash,hash(stored.before_json,stored.after_json),'before-only hash must recompute with empty after side');
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success'});
 stored=rows(db).at(-1);
 assert.equal(stored.payload_hash,null,'payload-less events keep null hash');
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{b:2,a:1}});
 const reversed=rows(db).at(-1);
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',before:{a:1,b:2}});
 const forward=rows(db).at(-1);
 assert.equal(reversed.payload_hash,forward.payload_hash,'key-order-insensitive payloads must still hash identically');
 assert.equal(reversed.before_json,forward.before_json,'stored json must be canonical for key order');
});

test('exported redactAuditPayload rejects circular input with a clean error instead of stack overflow',()=>{
 const circular:any={a:1};circular.self=circular;
 let caught:any;
 try{redactAuditPayload(circular);}catch(error){caught=error;}
 assert.ok(caught,'circular input must throw');
 assert.equal(caught instanceof RangeError,false,'must not be a stack overflow RangeError');
 assert.match(String(caught.message),/circular/i);
 const nested:any={arr:[]};nested.arr.push(nested);
 assert.throws(()=>redactAuditPayload(nested),/circular/i,'cycles through arrays must also be rejected');
 assert.deepEqual(redactAuditPayload({token:'x',keep:[1,{pin:'2'}]}),{token:'[redacted]',keep:[1,{pin:'[redacted]'}]},'acyclic input still redacts normally');
});

test('read filter strings over 500 chars reject with validation error while 500 chars are accepted',()=>{
 const db=openDb(),owner=actor(db);
 writeAuditEvent(db,{actor:owner,action:'sale.create',outcome:'success'});
 const over='a'.repeat(501);
 for(const key of ['action','actionPrefix','actorUserId','objectType','objectId'] as const){
  assert.throws(()=>readAuditEvents(db,owner,{[key]:over} as any),/audit filter/i,`${key} over 500 chars must reject with a filter validation error, not a post-query self-audit failure`);
 }
 assert.throws(()=>readAuditEvents(db,owner,{occurredFrom:'x'.repeat(501)} as any),/audit filter|date/i,'occurredFrom over 500 chars must reject');
 const ok=readAuditEvents(db,owner,{action:'a'.repeat(500)});
 assert.equal(ok.length,0,'exactly 500 chars is accepted and simply matches nothing');
 const selfAudit=rows(db).filter(r=>r.action==='audit.read').at(-1);
 assert.ok(selfAudit,'accepted boundary-length filter must still write its self-audit');
 const meta=JSON.parse(selfAudit.after_json);
 assert.equal(meta.filter.action,'a'.repeat(500),'boundary-length filter survives self-audit normalization');
});

test('array copy length is snapshotted so mid-copy growth cannot extend normalization or redaction',()=>{
 const db=openDb();
 const growing:unknown[]=[];
 Object.defineProperty(growing,'0',{enumerable:true,configurable:true,get:()=>{
  for(let i=0;i<1000;i++)growing.push(1);
  return 7;
 }});
 writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{items:growing}});
 assert.equal(growing.length,1001,'test setup must prove the element getter extended the array');
 const stored=JSON.parse(rows(db).at(-1).after_json);
 assert.equal(stored.items.length,1,'normalization must iterate only the length snapshotted before element access');
 assert.equal(stored.items[0],7);
 const redactionGrowing:unknown[]=[];
 Object.defineProperty(redactionGrowing,'0',{enumerable:true,configurable:true,get:()=>{
  for(let i=0;i<1000;i++)redactionGrowing.push(1);
  return {token:'array-redaction-secret'};
 }});
 const redacted=redactAuditPayload(redactionGrowing) as unknown[];
 assert.equal(redactionGrowing.length,1001,'test setup must prove the redaction element getter extended the array');
 assert.equal(redacted.length,1,'redaction must iterate only the length snapshotted before element access');
 assert.deepEqual(redacted[0],{token:'[redacted]'});
});

test('node budget counts scalar leaves so thousands of tiny values fail quickly',()=>{
 const db=openDb();
 const wide=Array.from({length:50},()=>Array.from({length:50},()=>Array.from({length:5},()=>1)));
 const startedAt=Date.now();
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:wide}),/node/i);
 assert.ok(Date.now()-startedAt<10000,'scalar-leaf budget failure must return quickly rather than serializing an amplified payload');
});

test('object key length and cumulative key bytes are bounded before serialization',()=>{
 const db=openDb();
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{['k'.repeat(257)]:1}}),/key/i,'a single key over 256 chars must reject');
 const manyLongKeys:Record<string,number>={};
 for(let i=0;i<50;i++)manyLongKeys[`${'k'.repeat(100)}${String(i).padStart(2,'0')}`]=1;
 assert.throws(()=>writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:manyLongKeys}),/key byte/i,'cumulative key bytes must reject even when each key is individually valid');
});

test('exported redactAuditPayload enforces depth bound on direct acyclic input',()=>{
 let deep:unknown=1;
 for(let i=0;i<10;i++)deep={next:deep};
 let caught:any;
 try{redactAuditPayload(deep);}catch(error){caught=error;}
 assert.ok(caught,'deep acyclic input must throw');
 assert.equal(caught instanceof RangeError,false,'depth failure must be a clean validation error, not stack overflow');
 assert.match(String(caught.message),/depth/i);
 assert.doesNotThrow(()=>redactAuditPayload({a:[{b:{c:1}}]}),'shallow acyclic input still redacts normally');
});

test('exotic array lengths and throwing element access fail with clean errors',()=>{
 const db=openDb();
 const fractionalLength=new Proxy([] as unknown[],{get(target,key,receiver){
  if(key==='length')return 3.5;
  return Reflect.get(target,key,receiver);
 }});
 let lengthError:any;
 try{writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{items:fractionalLength}});}catch(error){lengthError=error;}
 assert.ok(lengthError,'non-integer proxy array length must throw');
 assert.equal(lengthError instanceof RangeError,false,'exotic length must not surface as a raw RangeError');
 assert.match(String(lengthError.message),/array length/i);
 const throwing:unknown[]=[];
 Object.defineProperty(throwing,'0',{enumerable:true,configurable:true,get:()=>{throw 'element getter boom';}});
 let accessError:any;
 try{writeAuditEvent(db,{actor:null,action:'sale.create',outcome:'success',after:{items:throwing}});}catch(error){accessError=error;}
 assert.ok(accessError instanceof Error,'throwing element access must be converted to an Error');
 assert.match(String(accessError.message),/array element access/i);
});

test('non-secret security facts survive redaction while actual secret material never does',()=>{
 const db=openDb(),a=actor(db);
 const facts={
  mustChangePassword:true,passwordReset:true,passwordChanged:false,sessionsRevoked:true,
  pinEnabled:true,pinChanged:false,pinCleared:false,'pin.enabled':false,'pin.length':4,
  'password.minLength':20,'session.counter.idleMinutes':30,'session.counter.absoluteMinutes':720,
  'session.remoteAdmin.idleMinutes':15,'session.remoteAdmin.absoluteMinutes':480,
  'approval.codeLength':6,'approval.codeExpiryMinutes':10,sessionRevocationReason:'device-revoked',
 };
 assert.deepEqual(redactAuditPayload(facts),facts,'boolean count duration and reason security facts must survive redaction');
 const secretMaterial='plaintext-credential-material-x7';
 const secrets={
  password:secretMaterial,temporaryPassword:secretMaterial,pin:'654321',sessionToken:secretMaterial,
  csrfToken:secretMaterial,token:secretMaterial,secret:secretMaterial,verifier:secretMaterial,
  authorization:secretMaterial,cookie:secretMaterial,code:'482910',enrollmentCode:'482910',
  passwordVerifier:secretMaterial,deviceSecret:secretMaterial,pinVerifier:secretMaterial,
 };
 const redactedSecrets=redactAuditPayload(secrets) as Record<string,unknown>;
 for(const key of Object.keys(secrets)) assert.equal(redactedSecrets[key],'[redacted]',`secret material key ${key} must redact`);
 writeAuditEvent(db,{actor:a,action:'auth.secret.reset',objectType:'auth_user',objectId:'u-x',outcome:'success',
  before:{mustChangePassword:false,pinEnabled:false},
  after:{...facts,temporaryPassword:secretMaterial,nested:{sessionToken:secretMaterial}}});
 const row=rows(db).at(-1);
 for(const col of ['before_json','after_json']){
  assert.equal(String(row[col]).includes(secretMaterial),false,`${col} must never store secret material`);
  assert.equal(String(row[col]).includes('654321'),false,`${col} must never store PIN material`);
 }
 const afterParsed=JSON.parse(String(row.after_json));
 assert.equal(afterParsed.mustChangePassword,true,'mustChangePassword fact must survive write-time normalization');
 assert.equal(afterParsed.passwordReset,true,'passwordReset fact must survive write-time normalization');
 assert.equal(afterParsed.sessionsRevoked,true,'sessionsRevoked fact must survive write-time normalization');
 assert.equal(afterParsed.sessionRevocationReason,'device-revoked','session revocation reason fact must survive');
 assert.equal(afterParsed['password.minLength'],20,'password policy config fact must survive');
 assert.equal(afterParsed['session.counter.idleMinutes'],30,'session timeout config fact must survive');
 assert.equal(afterParsed['approval.codeLength'],6,'approval code length config fact must survive');
 assert.equal(afterParsed.temporaryPassword,'[redacted]','temporary password material must redact at write time');
 assert.equal(afterParsed.nested.sessionToken,'[redacted]','nested session token material must redact at write time');
 const beforeParsed=JSON.parse(String(row.before_json));
 assert.equal(beforeParsed.mustChangePassword,false,'false boolean facts must survive redaction too');
 assert.equal(beforeParsed.pinEnabled,false);
 const out=readAuditEvents(db,a,{action:'auth.secret.reset'});
 assert.equal(JSON.stringify(out).includes(secretMaterial),false,'read model must never expose secret material');
 assert.ok(JSON.stringify(out).includes('device-revoked'),'read model must keep non-secret revocation facts');
});
