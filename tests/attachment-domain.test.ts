import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { createAttachment, reviewAttachment } from '../src/attachments/service.ts';
import { resolveAttachmentRoot } from '../src/attachments/storage.ts';

const png = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]).toString('base64');

function fixture() {
  const db = openIdentityTestDb();
  db.exec(`
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
    VALUES (1, 1, 'cashier-a', 0, 'dev-a', 'open-a'),(2, 1, 'cashier-b', 0, 'dev-b', 'open-b'),(3, 2, 'cashier-a', 0, 'dev-c', 'open-c');
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
    VALUES ('sale-own','sk-own',1,1,100,100,0,'cashier-a','dev-a'),('sale-other','sk-other',1,2,100,100,0,'cashier-b','dev-b'),('sale-remote','sk-remote',2,3,100,100,0,'cashier-a','dev-c');
    INSERT INTO payment_allocations(id, sale_ref, channel_code, bank_id, amount, idempotency_key)
    VALUES (11, 'sale-own', 'qris', NULL, 100, 'pa-own'),(12, 'sale-other', 'qris', NULL, 100, 'pa-other');
  `);
  const dataRoot = mkdtempSync(join(tmpdir(), 'kasir-attachment-domain-'));
  const root = resolveAttachmentRoot({ configuredRoot: dataRoot });
  const cashierA = seedIdentityActor(db, { userId: 'cashier-a', roleKey: 'cashier', locationId: 1, deviceType: 'counter' });
  return { db, root, dataRoot, cashierA };
}

function input(targetId = 'sale-own', key = 'upload-1', bytes = png, type: 'sale_document' | 'payment_allocation' = 'sale_document', purpose = 'transaction_document') {
  return {
    idempotencyKey: key,
    target: { type, id: targetId },
    purpose,
    fileName: 'qris.jpg',
    captureSource: 'mobile_camera',
    mimeType: type === 'sale_document' ? 'image/png' : 'image/png',
    bytesBase64: bytes,
    normalization: { reencoded: true, exifStripped: true, maxDimensionPx: 1600, quality: 0.82 },
  };
}

test('create attachment atomically links exactly once validates ownership and supports replay and dedupe', () => {
  const { db, root, dataRoot, cashierA } = fixture();
  try {
    const created = createAttachment(db, cashierA, input(), root);
    assert.equal(created.status, 'active');
    assert.equal(created.reviewState, 'unreviewed');
    assert.equal(created.deduplicated, false);
    assert.equal(created.links.length, 1);
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM attachment_links WHERE attachment_id=?').get(created.attachmentId) as {c:number}).c, 1);
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM attachment_events WHERE attachment_id=?').get(created.attachmentId) as {c:number}).c, 2);
    assert.equal((db.prepare("SELECT COUNT(*) AS c FROM audit_events WHERE action='attachment.create' AND object_id=?").get(created.attachmentId) as {c:number}).c, 1);
    assert.equal(existsSync(join(root.rootPath, ...created.storageKey.split('/'))), true);

    const replay = createAttachment(db, cashierA, input(), root);
    assert.equal(replay.attachmentId, created.attachmentId);
    assert.equal(replay.deduplicated, false);
    assert.throws(() => createAttachment(db, cashierA, input('sale-own', 'upload-1', Buffer.concat([Buffer.from(png,'base64'),Buffer.from([9])]).toString('base64')), root), (e: unknown) => (e as {code?:string}).code === 'idempotency_conflict');

    const deduped = createAttachment(db, cashierA, input('sale-own', 'upload-2'), root);
    assert.equal(deduped.attachmentId, created.attachmentId);
    assert.equal(deduped.deduplicated, true);
    assert.equal((db.prepare("SELECT COUNT(*) AS c FROM attachment_events WHERE event_type='deduplicated' AND attachment_id=?").get(created.attachmentId) as {c:number}).c, 1);
    const dedupeReplay = createAttachment(db, cashierA, input('sale-own', 'upload-2'), root);
    assert.equal(dedupeReplay.attachmentId, created.attachmentId);
    assert.equal((db.prepare("SELECT COUNT(*) AS c FROM attachment_events WHERE event_type='deduplicated' AND attachment_id=?").get(created.attachmentId) as {c:number}).c, 1);
    assert.throws(() => createAttachment(db, cashierA, input('sale-own', 'upload-2', Buffer.concat([Buffer.from(png,'base64'),Buffer.from([8])]).toString('base64')), root), (e: unknown) => (e as {code?:string}).code === 'idempotency_conflict');

    const paymentCopy = createAttachment(db, cashierA, input('11', 'upload-3', png, 'payment_allocation', 'payment_evidence'), root);
    assert.equal(paymentCopy.duplicateAcrossTargets, true);

    for (const target of ['sale-other', 'sale-remote', 'missing']) {
      assert.throws(() => createAttachment(db, cashierA, input(target, `other-${target}`), root), (e: unknown) => (e as {code?:string}).code === 'invalid_attachment_target');
    }
    assert.throws(() => createAttachment(db, cashierA, { ...input('sale-own', 'bad-field'), unexpected: true }, root), (e: unknown) => (e as {code?:string}).code === 'validation');
  } finally {
    db.close();
    rmSync(dataRoot, { recursive: true, force: true });
  }
});

test('per-target active attachment cap fails closed at five', () => {
  const { db, root, dataRoot, cashierA } = fixture();
  try {
    for (let index = 0; index < 5; index += 1) {
      const bytes = Buffer.concat([Buffer.from(png, 'base64'), Buffer.from([index])]).toString('base64');
      createAttachment(db, cashierA, input('sale-own', `cap-${index}`, bytes), root);
    }
    assert.throws(() => createAttachment(db, cashierA, input('sale-own', 'cap-6', Buffer.concat([Buffer.from(png,'base64'),Buffer.from([99])]).toString('base64')), root), (e: unknown) => (e as {code?:string}).code === 'attachment_target_quota_exceeded');
  } finally {
    db.close();
    rmSync(dataRoot, { recursive: true, force: true });
  }
});

test('PIN sessions keep create/read_own ceiling but cannot review sensitive lifecycle', () => {
  const { db, root, dataRoot, cashierA } = fixture();
  try {
    const pinOwner = seedIdentityActor(db, { userId: 'owner-pin', roleKey: 'owner', locationId: 1, deviceType: 'counter', credentialKind: 'pin' });
    db.prepare("INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id) VALUES ('sale-pin','sale-pin-key',1,1,100,100,0,'owner-pin','owner-pin-device')").run();
    const created = createAttachment(db, pinOwner, input('sale-pin', 'pin-create'), root);
    assert.equal(created.status, 'active');
    assert.throws(() => reviewAttachment(db, pinOwner, created.attachmentId, { idempotencyKey: 'pin-review', decision: 'accepted_as_evidence' }), (e: unknown) => (e as {code?:string}).code === 'permission_denied');
    assert.equal(createAttachment(db, cashierA, input('sale-own', 'cashier-pin-baseline', Buffer.concat([Buffer.from(png,'base64'),Buffer.from([7])]).toString('base64')), root).status, 'active');
  } finally {
    db.close();
    rmSync(dataRoot, { recursive: true, force: true });
  }
});
