import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createAttachment, readAttachmentBytes, reviewAttachment, tombstoneAttachment } from '../src/attachments/service.ts';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';
import { duplicateBlobUsage, integrityExceptions, missingPaymentEvidence, unreviewedEvidence } from '../src/attachments/reporting.ts';

const pngBytes = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
const png = pngBytes.toString('base64');
function bytes(tag:number){return Buffer.concat([pngBytes,Buffer.from([tag])]).toString('base64')}
function fixture(){
 const db=openIdentityTestDb();
 db.exec(`
  INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES
   (1,1,'cashier-a',0,'dev-a','open-a'),(2,1,'cashier-a',0,'dev-b','open-b'),(3,2,'cashier-a',0,'dev-c','open-c');
  INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at) VALUES
   ('sale-missing','sk-missing',1,1,123.45,123.45,0,'cashier-a','dev-a','2026-01-01T10:00:00.000Z'),
   ('sale-dup-a','sk-dup-a',1,1,200,200,0,'cashier-a','dev-a','2026-01-01T10:01:00.000Z'),
   ('sale-dup-b','sk-dup-b',1,1,300,300,0,'cashier-a','dev-a','2026-01-01T10:02:00.000Z'),
   ('sale-tomb','sk-tomb',1,1,400,400,0,'cashier-a','dev-a','2026-01-01T10:03:00.000Z'),
   ('sale-loc2','sk-loc2',2,3,500,500,0,'cashier-a','dev-c','2026-01-01T10:04:00.000Z');
  INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES
   (21,'sale-missing','qris',NULL,123.45,'pa-missing','2026-01-01T10:00:01.000Z'),
   (22,'sale-missing','cash',NULL,50,'pa-cash','2026-01-01T10:00:02.000Z'),
   (31,'sale-dup-a','qris',NULL,200,'pa-dup-a','2026-01-01T10:01:01.000Z'),
   (32,'sale-dup-b','transfer_debit',NULL,300,'pa-dup-b','2026-01-01T10:02:01.000Z'),
   (41,'sale-tomb','qris',NULL,400,'pa-tomb','2026-01-01T10:03:01.000Z'),
   (51,'sale-loc2','qris',NULL,500,'pa-loc2','2026-01-01T10:04:01.000Z');
 `);
 const dataRoot=mkdtempSync(join(tmpdir(),'kasir-attachment-report-'));
 const root=resolveAttachmentRoot({configuredRoot:dataRoot});
 const cashier=seedIdentityActor(db,{userId:'cashier-a',roleKey:'cashier',locationId:1,deviceType:'counter',deviceId:'dev-a'});
 const owner=seedIdentityActor(db,{userId:'owner-a',roleKey:'owner'});
 function input(targetId:string,key:string,body=png,type:'payment_allocation'|'sale_document'='payment_allocation'){
  return{idempotencyKey:key,target:{type,id:targetId},purpose:type==='payment_allocation'?'payment_evidence':'transaction_document',fileName:'qris.jpg',captureSource:'mobile_camera',mimeType:'image/png',bytesBase64:body,normalization:{reencoded:true,exifStripped:true}};
 }
 return{db,dataRoot,root,cashier,owner,input};
}
function cleanup(db:{close():void},dataRoot:string){db.close();rmSync(dataRoot,{recursive:true,force:true})}

test('payment evidence reports expose missing non-cash operational exceptions duplicate usage unreviewed metadata and integrity exceptions without filenames',()=>{
 const f=fixture();
 try{
  const dupA=createAttachment(f.db,f.cashier,f.input('31','up-dup-a'),f.root);
  const dupB=createAttachment(f.db,f.cashier,f.input('32','up-dup-b'),f.root);
  const tomb=createAttachment(f.db,f.cashier,f.input('41','up-tomb',bytes(4)),f.root);
  tombstoneAttachment(f.db,f.owner,tomb.attachmentId,{idempotencyKey:'tb-report',reason:'foto terlalu sensitif'});
  const integrity=createAttachment(f.db,f.cashier,f.input('31','up-integrity',bytes(5)),f.root);
  reviewAttachment(f.db,f.owner,integrity.attachmentId,{idempotencyKey:'rv-integrity',decision:'accepted_as_evidence'});
  rmSync(join(f.root.rootPath,...integrity.storageKey.split('/')),{force:true});
  assert.throws(()=>readAttachmentBytes(f.db,f.owner,integrity.attachmentId,f.root),(e:unknown)=>(e as {code?:string}).code==='attachment_blob_unavailable');

  const missing=missingPaymentEvidence(f.db,{locationIds:[1]});
  assert.deepEqual(missing.map((row)=>row.allocationId),['21','41']);
  assert.equal(missing[0].saleRef,'sale-missing');
  assert.equal(missing[0].channelCode,'qris');
  assert.equal(missing[0].channelName,'QRIS');
  assert.equal(missing[0].amountMinor,null);
  assert.equal(missing[0].amountUnknown,true);
  assert.equal(missing[0].actorUserId,'cashier-a');
  assert.equal(missing[0].deviceId,'dev-a');
  assert.equal(missing[0].locationId,1);
  assert.equal(JSON.stringify(missing).includes('qris.jpg'),false);

  const duplicates=duplicateBlobUsage(f.db,{locationIds:[1]});
  assert.equal(duplicates.length,1);
  assert.equal(duplicates[0].sha256,dupA.sha256);
  assert.equal(duplicates[0].targetCount,2);
  assert.deepEqual(duplicates[0].attachments.map((row)=>row.attachmentId).sort(),[dupA.attachmentId,dupB.attachmentId].sort());
  assert.equal(duplicates[0].attachments.every((row)=>row.duplicateAcrossTargets),true);
  assert.equal(JSON.stringify(duplicates).includes('qris.jpg'),false);

  const queue=unreviewedEvidence(f.db,{locationIds:[1]});
  assert.deepEqual(queue.map((row)=>row.attachmentId).sort(),[dupA.attachmentId,dupB.attachmentId].sort());
  assert.equal(queue[0].reviewState,'unreviewed');
  assert.equal(queue[0].uploadedBy,'cashier-a');
  assert.equal(queue[0].uploadedDeviceId,'dev-a');
  assert.equal(queue[0].target.saleRef,'sale-dup-a');
  assert.equal(queue[0].target.amountMinor,null);
  assert.equal(queue[0].target.amountUnknown,true);
  assert.equal(queue[0].duplicateAcrossTargets,true);
  assert.equal('originalFilename' in queue[0],false);

  const exceptions=integrityExceptions(f.db,{locationIds:[1]});
  assert.equal(exceptions.length,1);
  assert.equal(exceptions[0].attachmentId,integrity.attachmentId);
  assert.equal(exceptions[0].eventType,'integrity_missing');
  assert.equal(exceptions[0].integrityReason,'missing');
  assert.equal(exceptions[0].sha256,integrity.sha256);
  assert.equal(exceptions[0].target?.allocationId,'31');
  assert.equal(exceptions[0].target?.amountMinor,null);
  assert.equal(exceptions[0].target?.amountUnknown,true);
  assert.equal(exceptions[0].target?.legacyAmountDisplay,'200.0');
  assert.equal(JSON.stringify(exceptions).includes('qris.jpg'),false);

  assert.deepEqual(missingPaymentEvidence(f.db,{locationIds:[2]}).map((row)=>row.allocationId),['51']);
  assert.deepEqual(missingPaymentEvidence(f.db,{locationIds:[]}),[]);
 }finally{cleanup(f.db,f.dataRoot)}
});


test('legacy imprecise payment amounts stay unknown while exact evidence remains authoritative',()=>{
 const f=fixture();
 try{
  f.db.exec(`
   INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at) VALUES
    ('sale-legacy-edge','sk-legacy-edge',1,1,123.456789,123.456789,0,'cashier-a','dev-a','2026-01-01T10:05:00.000Z'),
    ('sale-exact-edge','sk-exact-edge',1,1,200,200,0,'cashier-a','dev-a','2026-01-01T10:06:00.000Z');
   INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES
    (61,'sale-legacy-edge','qris',NULL,123.456789,'pa-legacy-edge','2026-01-01T10:05:01.000Z'),
    (62,'sale-exact-edge','qris',NULL,200,'pa-exact-edge','2026-01-01T10:06:01.000Z');
   INSERT INTO fraud_sale_payment_evidence(allocation_id,sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer,evidence_schema_version) VALUES
    (62,'sale-exact-edge','qris',NULL,20000,0,0,1);
  `);
  const rows=missingPaymentEvidence(f.db,{locationIds:[1]});
  const legacy=rows.find((row)=>row.allocationId==='61');
  assert.ok(legacy);
  assert.equal(legacy.amountMinor,null);
  assert.equal(legacy.amountUnknown,true);
  assert.equal(legacy.legacyAmountDisplay,'123.456789');
  const exact=rows.find((row)=>row.allocationId==='62');
  assert.ok(exact);
  assert.equal(exact.amountMinor,'20000');
  assert.equal(exact.amountUnknown,false);
 }finally{cleanup(f.db,f.dataRoot)}
});
