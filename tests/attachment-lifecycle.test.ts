import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createAttachment, listAttachments, quarantineAttachment, readAttachmentBytes, readAttachmentDetail, reviewAttachment, tombstoneAttachment } from '../src/attachments/service.ts';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';

const pngBytes = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
const png = pngBytes.toString('base64');
function fixture() {
  const db = openIdentityTestDb();
  db.exec(`
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1,1,'cashier-a',0,'dev-a','open-a');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES ('sale-own','sk-own',1,1,100,100,0,'cashier-a','dev-a');
  `);
  const dataRoot = mkdtempSync(join(tmpdir(), 'kasir-attachment-life-'));
  const root = resolveAttachmentRoot({ configuredRoot: dataRoot });
  const cashierA = seedIdentityActor(db, { userId: 'cashier-a', roleKey: 'cashier', locationId: 1, deviceType: 'counter' });
  const cashierB = seedIdentityActor(db, { userId: 'cashier-b', roleKey: 'cashier', locationId: 1, deviceType: 'counter' });
  const owner = seedIdentityActor(db, { userId: 'owner-a', roleKey: 'owner' });
  const input = { idempotencyKey:'up-life', target:{type:'sale_document',id:'sale-own'}, purpose:'transaction_document', fileName:'bukti.png', captureSource:'file_picker', mimeType:'image/png', bytesBase64:png };
  return { db, root, dataRoot, cashierA, cashierB, owner, input };
}
function blobPath(root: ReturnType<typeof resolveAttachmentRoot>, key: string): string { return join(root.rootPath, ...key.split('/')); }
function cleanup(db: {close():void}, dataRoot: string): void { db.close(); rmSync(dataRoot,{recursive:true,force:true}); }

test('read_own is scoped while owner can review tombstone and still inspect tombstoned evidence', () => {
  const f = fixture();
  try {
    const created = createAttachment(f.db, f.cashierA, f.input, f.root);
    assert.equal(readAttachmentDetail(f.db, f.cashierA, created.attachmentId).attachmentId, created.attachmentId);
    assert.throws(() => readAttachmentDetail(f.db, f.cashierB, created.attachmentId), (e:unknown)=>(e as {code?:string}).code==='attachment_not_found');
    assert.deepEqual(listAttachments(f.db, f.cashierB, { objectType:'sale_document', objectId:'sale-own' }).length, 0);
    assert.throws(() => readAttachmentBytes(f.db, f.cashierB, created.attachmentId, f.root), (e:unknown)=>(e as {code?:string}).code==='attachment_not_found');

    assert.throws(() => reviewAttachment(f.db, f.cashierA, created.attachmentId, { idempotencyKey:'self-review', decision:'accepted_as_evidence' }), (e:unknown)=>(e as {code?:string}).code==='permission_denied');
    const reviewed = reviewAttachment(f.db, f.owner, created.attachmentId, { idempotencyKey:'review-1', decision:'needs_replacement', reason:'blur' });
    assert.equal(reviewed.reviewState, 'needs_replacement');
    assert.throws(() => reviewAttachment(f.db, f.owner, created.attachmentId, { idempotencyKey:'review-2', decision:'rejected' }), (e:unknown)=>(e as {code?:string}).code==='validation');
    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM attachment_events WHERE event_type='review_needs_replacement'").get() as {c:number}).c, 1);
    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.review' AND outcome='success'").get() as {c:number}).c, 1);
    assert.equal((f.db.prepare('SELECT total,total_paid FROM sale_documents').get() as {total:number;total_paid:number}).total, 100);
    const second = createAttachment(f.db, f.cashierA, {...f.input,idempotencyKey:'second-review-target',bytesBase64:Buffer.concat([pngBytes,Buffer.from([9])]).toString('base64')}, f.root);
    assert.throws(() => reviewAttachment(f.db, f.owner, second.attachmentId, { idempotencyKey:'review-1', decision:'needs_replacement', reason:'blur' }), (e:unknown)=>(e as {code?:string}).code==='idempotency_conflict');

    assert.throws(() => tombstoneAttachment(f.db, f.cashierA, created.attachmentId, { idempotencyKey:'tb-no', reason:'salah foto' }), (e:unknown)=>(e as {code?:string}).code==='permission_denied');
    const tombstoned = tombstoneAttachment(f.db, f.owner, created.attachmentId, { idempotencyKey:'tb-1', reason:'salah foto' });
    assert.equal(tombstoned.status, 'tombstoned');
    const replay = tombstoneAttachment(f.db, f.owner, created.attachmentId, { idempotencyKey:'tb-1', reason:'salah foto' });
    assert.equal(replay.status, 'tombstoned');
    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM attachment_events WHERE event_type='tombstoned'").get() as {c:number}).c, 1);
    assert.equal(existsSync(blobPath(f.root, created.storageKey)), true);
    assert.deepEqual(readAttachmentBytes(f.db, f.owner, created.attachmentId, f.root), pngBytes);
    assert.throws(() => readAttachmentBytes(f.db, f.cashierA, created.attachmentId, f.root), (e:unknown)=>(e as {code?:string}).code==='attachment_not_found');
  } finally { cleanup(f.db, f.dataRoot); }
});
