import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createAttachment, reviewAttachment, tombstoneAttachment } from '../src/attachments/service.ts';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';
import { readFraudDigest } from '../src/fraud/digest.ts';
import { readNonCashClaimReport } from '../src/fraud/noncash-report.ts';

const pngBytes = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
const png = pngBytes.toString('base64');

function fixture(){
  const db=openIdentityTestDb();
  const cashier=seedIdentityActor(db,{userId:'cashier-af',roleKey:'cashier',locationId:1,deviceType:'counter',deviceId:'dev-af'});
  const owner=seedIdentityActor(db,{userId:'owner-af',roleKey:'owner',locationId:1});
  db.prepare("INSERT INTO auth_user_permission_overrides(user_id,permission_key,effect,reason,created_by) VALUES (?,'fraud.read','allow','AF-05 boundary test','owner-af')").run(owner.userId);
  db.exec(`
    INSERT INTO banks(id,name,kind,active) VALUES (1,'Bank Utama','bank',1);
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,'cashier-af',0,'dev-af','open-af-boundary');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at) VALUES
      ('sale-af-boundary','sk-af-boundary',1,1,123.45,123.45,0,'cashier-af','dev-af','2026-01-02T10:00:00.000Z');
    INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES
      (41,'sale-af-boundary','qris',1,123.45,'pa-af-boundary','2026-01-02T10:00:01.000Z');
    INSERT INTO fraud_sale_payment_evidence(allocation_id,sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer,evidence_schema_version) VALUES
      (41,'sale-af-boundary','qris',1,12345,1,0,1);
  `);
  const dataRoot=mkdtempSync(join(tmpdir(),'kasir-attachment-af-boundary-'));
  const root=resolveAttachmentRoot({configuredRoot:dataRoot});
  const input={idempotencyKey:'af-upload',target:{type:'payment_allocation',id:'41'},purpose:'payment_evidence',fileName:'qris.jpg',captureSource:'mobile_camera',mimeType:'image/png',bytesBase64:png,normalization:{reencoded:true,exifStripped:true}};
  return{db,cashier,owner,dataRoot,root,input};
}
function cleanup(db:{close():void},dataRoot:string){db.close();rmSync(dataRoot,{recursive:true,force:true})}
function fraudSnapshot(db:ReturnType<typeof openIdentityTestDb>){
  const tables=['fraud_sale_payment_evidence','fraud_scan_runs','fraud_findings','fraud_finding_sources','fraud_finding_reviews'];
  return Object.fromEntries(tables.map((table)=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
}
function reports(db:ReturnType<typeof openIdentityTestDb>,owner:ReturnType<typeof seedIdentityActor>){
  return {
    digest:readFraudDigest(db,{date:'2026-01-02'}),
    nonCash:readNonCashClaimReport(db,{actorContext:owner,from:'2026-01-02',to:'2026-01-02',locationId:1}),
  };
}

test('accepted attachment evidence never reinterprets AF-05 unverified external claim semantics or mutates fraud facts',()=>{
  const f=fixture();
  try{
    const beforeFacts=fraudSnapshot(f.db);
    const beforeReports=reports(f.db,f.owner);
    assert.equal(beforeReports.digest.nonCashClaims.state,'unverified_external_claim');
    assert.equal(beforeReports.digest.nonCashClaims.rowCount,1);
    assert.equal(beforeReports.digest.nonCashClaims.amountMinor,'12345');
    assert.equal(beforeReports.nonCash.rows.length,1);
    assert.equal(beforeReports.nonCash.rows[0].claimState,'unverified_external_claim');
    assert.equal(beforeReports.nonCash.rows[0].amountMinor,'12345');
    assert.equal('settlementStatus' in beforeReports.nonCash.rows[0],false);
    assert.equal('attachmentId' in beforeReports.nonCash.rows[0],false);
    assert.equal('evidenceStatus' in beforeReports.nonCash.rows[0],false);

    const created=createAttachment(f.db,f.cashier,f.input,f.root);
    assert.deepEqual(fraudSnapshot(f.db),beforeFacts);
    assert.deepEqual(reports(f.db,f.owner),beforeReports);

    const reviewed=reviewAttachment(f.db,f.owner,created.attachmentId,{idempotencyKey:'af-review',decision:'accepted_as_evidence'});
    assert.equal(reviewed.reviewState,'accepted_as_evidence');
    assert.deepEqual(fraudSnapshot(f.db),beforeFacts);
    assert.deepEqual(reports(f.db,f.owner),beforeReports);

    tombstoneAttachment(f.db,f.owner,created.attachmentId,{idempotencyKey:'af-tombstone',reason:'salah foto'});
    assert.deepEqual(fraudSnapshot(f.db),beforeFacts);
    assert.deepEqual(reports(f.db,f.owner),beforeReports);

    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM fraud_findings WHERE rule_id='af05.noncash_claim_report'").get() as {c:number}).c,0);
    assert.equal((f.db.prepare('SELECT COUNT(*) AS c FROM fraud_scan_runs').get() as {c:number}).c,0);
  }finally{cleanup(f.db,f.dataRoot)}
});
