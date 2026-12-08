import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createAttachment, reviewAttachment, tombstoneAttachment } from '../src/attachments/service.ts';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';
import { duplicateBlobUsage, missingPaymentEvidence, unreviewedEvidence } from '../src/attachments/reporting.ts';
import { postSettlementEvidence } from '../src/accounting/custody.ts';

const pngBytes = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
const png = pngBytes.toString('base64');
const EXACT_HUGE_MINOR = '9007199254740993';

function fixture() {
  const db = openIdentityTestDb();
  const cashier = seedIdentityActor(db, { userId:'cashier-a', roleKey:'cashier', locationId:1, deviceType:'counter', deviceId:'dev-a' });
  const owner = seedIdentityActor(db, { userId:'owner-a', roleKey:'owner' });
  db.exec(`
    INSERT INTO banks(id, name, kind, active) VALUES (1, 'Bank Utama', 'bank', 1);
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,'cashier-a',0,'dev-a','open-boundary');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at) VALUES
      ('sale-boundary-a','sk-boundary-a',1,1,123.45,123.45,0,'cashier-a','dev-a','2026-01-02T10:00:00.000Z'),
      ('sale-boundary-b','sk-boundary-b',1,1,90071992547409.92,90071992547409.92,0,'cashier-a','dev-a','2026-01-02T10:01:00.000Z'),
      ('sale-boundary-c','sk-boundary-c',1,1,200,200,0,'cashier-a','dev-a','2026-01-02T10:02:00.000Z');
    INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES
      (21,'sale-boundary-a','qris',1,123.45,'pa-boundary-a','2026-01-02T10:00:01.000Z'),
      (22,'sale-boundary-b','qris',1,90071992547409.92,'pa-boundary-b','2026-01-02T10:01:01.000Z'),
      (23,'sale-boundary-c','transfer_debit',1,200,'pa-boundary-c','2026-01-02T10:02:01.000Z');
    INSERT INTO fraud_sale_payment_evidence(allocation_id,sale_ref,channel_code,bank_id,amount_minor,posted_requires_bank,posted_affects_cash_drawer,evidence_schema_version) VALUES
      (21,'sale-boundary-a','qris',1,12345,1,0,1),
      (22,'sale-boundary-b','qris',1,${EXACT_HUGE_MINOR},1,0,1),
      (23,'sale-boundary-c','transfer_debit',1,20000,1,0,1);
  `);
  postSettlementEvidence(db, owner, {
    evidenceRef:'settlement-baseline-1', channelCode:'qris', bankId:1, locationId:1,
    grossMinor:100000n, feeMinor:2500n, netMinor:97500n,
    settledAt:'2026-01-03T10:00:00.000Z', source:'manual_evidence', idempotencyKey:'settlement-baseline-1',
  });
  const dataRoot = mkdtempSync(join(tmpdir(),'kasir-attachment-boundary-'));
  const root = resolveAttachmentRoot({ configuredRoot:dataRoot });
  function input(targetId:string,key:string,body=png) {
    return { idempotencyKey:key, target:{type:'payment_allocation',id:targetId}, purpose:'payment_evidence', fileName:'bukti.jpg', captureSource:'mobile_camera', mimeType:'image/png', bytesBase64:body, normalization:{reencoded:true,exifStripped:true} };
  }
  return { db, cashier, owner, dataRoot, root, input };
}

function cleanup(db:{close():void},dataRoot:string){ db.close(); rmSync(dataRoot,{recursive:true,force:true}); }

function canonical(value:unknown):unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'bigint') return value.toString(10);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)]));
  }
  return value;
}

function tableHash(db:ReturnType<typeof openIdentityTestDb>,table:string):{count:number;sha256:string} {
  const statement = db.prepare(`SELECT * FROM ${table} ORDER BY rowid`);
  statement.setReadBigInts(true);
  const rows = statement.all() as unknown as Array<Record<string,unknown>>;
  return { count:rows.length, sha256:createHash('sha256').update(JSON.stringify(canonical(rows))).digest('hex') };
}

function financialSnapshot(db:ReturnType<typeof openIdentityTestDb>) {
  return Object.fromEntries([
    'sale_documents','payment_allocations',
    'accounting_journal_entries','accounting_journal_lines','accounting_channel_custody_versions','accounting_settlement_evidence',
    'fraud_sale_payment_evidence','fraud_scan_runs','fraud_findings','fraud_finding_sources','fraud_finding_reviews',
  ].map((table)=>[table,tableHash(db,table)]));
}

test('upload review tombstone lifecycle leaves sale payment journal custody settlement and fraud facts byte-for-byte unchanged',()=>{
  const f=fixture();
  try{
    const before=financialSnapshot(f.db);
    assert.equal((f.db.prepare('SELECT COUNT(*) AS c FROM accounting_journal_entries').get() as {c:number}).c > 0,true);
    assert.equal((f.db.prepare('SELECT COUNT(*) AS c FROM accounting_channel_custody_versions').get() as {c:number}).c > 0,true);
    assert.equal((f.db.prepare('SELECT COUNT(*) AS c FROM accounting_settlement_evidence').get() as {c:number}).c,1);

    const created=createAttachment(f.db,f.cashier,f.input('21','boundary-upload'),f.root);
    assert.deepEqual(financialSnapshot(f.db),before);
    const reviewed=reviewAttachment(f.db,f.owner,created.attachmentId,{idempotencyKey:'boundary-review',decision:'accepted_as_evidence'});
    assert.equal(reviewed.reviewState,'accepted_as_evidence');
    assert.deepEqual(financialSnapshot(f.db),before);
    tombstoneAttachment(f.db,f.owner,created.attachmentId,{idempotencyKey:'boundary-tombstone',reason:'foto terlalu sensitif'});
    assert.deepEqual(financialSnapshot(f.db),before);

    const settlementRows=f.db.prepare('SELECT evidence_ref, payload_hash FROM accounting_settlement_evidence').all() as Array<Record<string,unknown>>;
    assert.equal(JSON.stringify(settlementRows).includes(created.attachmentId),false);
    const journalRows=f.db.prepare('SELECT source_type, source_id, memo, reason FROM accounting_journal_entries').all() as Array<Record<string,unknown>>;
    assert.equal(JSON.stringify(journalRows).includes(created.attachmentId),false);
  }finally{cleanup(f.db,f.dataRoot)}
});

test('operational missing evidence uses authoritative exact minor strings and exposes no fraud verdict or settlement status',()=>{
  const f=fixture();
  try{
    const rows=missingPaymentEvidence(f.db,{locationIds:[1]});
    assert.deepEqual(rows.map((row)=>row.allocationId),['21','22','23']);
    assert.equal(rows[0].amountMinor,'12345');
    assert.equal(rows[1].amountMinor,EXACT_HUGE_MINOR);
    for(const row of rows){
      assert.equal(row.amountUnknown,false);
      assert.match(row.amountMinor ?? '',/^\d+$/);
      assert.deepEqual(Object.keys(row).sort(),['actorUserId','allocationId','amountMinor','amountUnknown','channelCode','channelName','deviceId','legacyAmountDisplay','locationId','saleCreatedAt','saleRef'].sort());
      assert.equal('fraudVerdict' in row,false);
      assert.equal('settlementStatus' in row,false);
      assert.equal('clearingState' in row,false);
    }
  }finally{cleanup(f.db,f.dataRoot)}
});

test('duplicate blob usage is a non-blocking investigation signal and target amounts remain exact strings',()=>{
  const f=fixture();
  try{
    const before=financialSnapshot(f.db);
    const first=createAttachment(f.db,f.cashier,f.input('22','dup-boundary-a'),f.root);
    const second=createAttachment(f.db,f.cashier,f.input('23','dup-boundary-b'),f.root);
    assert.equal(first.status,'active');
    assert.equal(second.status,'active');
    assert.deepEqual(financialSnapshot(f.db),before);

    const groups=duplicateBlobUsage(f.db,{locationIds:[1]});
    assert.equal(groups.length,1);
    assert.equal(groups[0].targetCount,2);
    assert.deepEqual(groups[0].attachments.map((row)=>row.attachmentId).sort(),[first.attachmentId,second.attachmentId].sort());
    assert.equal(groups[0].attachments.every((row)=>row.status==='active'),true);
    assert.equal(groups[0].attachments.every((row)=>row.duplicateAcrossTargets),true);
    assert.equal(JSON.stringify(groups).includes('blocked'),false);
    assert.equal('fraudVerdict' in groups[0],false);

    const queue=unreviewedEvidence(f.db,{locationIds:[1]});
    const huge=queue.find((row)=>row.attachmentId===first.attachmentId);
    assert.equal(huge?.target.amountMinor,EXACT_HUGE_MINOR);
    assert.match(huge?.target.amountMinor ?? '',/^\d+$/);
  }finally{cleanup(f.db,f.dataRoot)}
});
