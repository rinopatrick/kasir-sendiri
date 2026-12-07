import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createAttachment, quarantineAttachment, readAttachmentBytes, reviewAttachment, tombstoneAttachment } from '../src/attachments/service.ts';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';

const pngBytes = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]);
const png = pngBytes.toString('base64');
function fixture() {
  const db = openIdentityTestDb();
  db.exec(`
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1,1,'cashier-a',0,'dev-a','open-a');
    INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES ('sale-own','sk-own',1,1,100,100,0,'cashier-a','dev-a');
  `);
  const dataRoot = mkdtempSync(join(tmpdir(), 'kasir-attachment-integrity-'));
  const root = resolveAttachmentRoot({ configuredRoot: dataRoot });
  const cashierA = seedIdentityActor(db, { userId: 'cashier-a', roleKey: 'cashier', locationId: 1, deviceType: 'counter' });
  const owner = seedIdentityActor(db, { userId: 'owner-a', roleKey: 'owner' });
  const input = { idempotencyKey:'up-life', target:{type:'sale_document',id:'sale-own'}, purpose:'transaction_document', fileName:'bukti.png', captureSource:'file_picker', mimeType:'image/png', bytesBase64:png };
  return { db, root, dataRoot, cashierA, owner, input };
}
function blobPath(root: ReturnType<typeof resolveAttachmentRoot>, key: string): string { return join(root.rootPath, ...key.split('/')); }
function cleanup(db: {close():void}, dataRoot: string): void { db.close(); rmSync(dataRoot,{recursive:true,force:true}); }

test('quarantine hides evidence forever and missing or corrupted bytes write one typed integrity event', () => {
  const f = fixture();
  try {
    const quarantinedSeed = createAttachment(f.db, f.cashierA, f.input, f.root);
    const moved = quarantineAttachment(f.db, f.owner, quarantinedSeed.attachmentId, { idempotencyKey:'q-1', reason:'suspect' }, f.root);
    assert.equal(moved.status, 'quarantined');
    assert.equal(existsSync(blobPath(f.root, quarantinedSeed.storageKey)), false);
    const quarantineFiles = readdirSync(f.root.quarantinePath).flatMap((year)=>readdirSync(join(f.root.quarantinePath,year)).flatMap((month)=>readdirSync(join(f.root.quarantinePath,year,month))));
    assert.equal(quarantineFiles.length, 1);
    const quarantinedAuditBefore=(f.db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.bytes_read' AND object_id=? AND outcome='denied'").get(quarantinedSeed.attachmentId) as {c:number}).c;
    assert.throws(() => readAttachmentBytes(f.db, f.owner, quarantinedSeed.attachmentId, f.root), (e:unknown)=>(e as {code?:string}).code==='attachment_quarantined');
    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.bytes_read' AND object_id=? AND outcome='denied'").get(quarantinedSeed.attachmentId) as {c:number}).c,quarantinedAuditBefore+1);
    assert.throws(() => reviewAttachment(f.db, f.owner, quarantinedSeed.attachmentId, { idempotencyKey:'rq', decision:'accepted_as_evidence' }), (e:unknown)=>(e as {code?:string}).code==='attachment_quarantined');
    assert.throws(() => tombstoneAttachment(f.db, f.owner, quarantinedSeed.attachmentId, { idempotencyKey:'tq', reason:'late' }), (e:unknown)=>(e as {code?:string}).code==='attachment_quarantined');

    const missing = createAttachment(f.db, f.cashierA, {...f.input,idempotencyKey:'up-missing',bytesBase64:Buffer.concat([pngBytes,Buffer.from([4])]).toString('base64')}, f.root);
    unlinkSync(blobPath(f.root, missing.storageKey));
    assert.throws(() => readAttachmentBytes(f.db, f.owner, missing.attachmentId, f.root), (e:unknown)=>(e as {code?:string}).code==='attachment_blob_unavailable' && (e as {details?:{reason?:string}}).details?.reason==='missing');
    assert.throws(() => readAttachmentBytes(f.db, f.owner, missing.attachmentId, f.root), (e:unknown)=>(e as {code?:string}).code==='attachment_blob_unavailable');
    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM attachment_events WHERE event_type='integrity_missing' AND attachment_id=?").get(missing.attachmentId) as {c:number}).c, 1);

    const corrupt = createAttachment(f.db, f.cashierA, {...f.input,idempotencyKey:'up-corrupt',bytesBase64:Buffer.concat([pngBytes,Buffer.from([5])]).toString('base64')}, f.root);
    writeFileSync(blobPath(f.root, corrupt.storageKey), Buffer.concat([pngBytes,Buffer.from([6])]));
    assert.throws(() => readAttachmentBytes(f.db, f.owner, corrupt.attachmentId, f.root), (e:unknown)=>(e as {code?:string}).code==='attachment_blob_unavailable' && (e as {details?:{reason?:string}}).details?.reason==='hash_mismatch');
    assert.equal((f.db.prepare("SELECT COUNT(*) AS c FROM attachment_events WHERE event_type='integrity_mismatch' AND attachment_id=?").get(corrupt.attachmentId) as {c:number}).c, 1);
  } finally { cleanup(f.db, f.dataRoot); }
});
