import test from 'node:test';
import assert from 'node:assert/strict';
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
