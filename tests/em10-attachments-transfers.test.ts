import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { paymentEvidenceReport } from '../src/attachments/reporting.ts';
import { listTransfers } from '../src/transfers.ts';
import { postPurchase, postTransfer } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';

function retiredDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'em10-attachments-transfers', 'lane', 7300);
  const activation = activateEm9(db, 'em10-attachments-transfers', 'lane', 7303, chain.em8ReportHash);
  retireEm10(db, 'em10-attachments-transfers', 'lane', 7304, activation.checksum);
  return db;
}

function seedPaymentEvidenceRows(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO sale_documents(
      ref_id,idempotency_key,location_id,cash_session_id,
      total_minor,total_tendered_minor,total_financed_minor,change_minor,
      actor_id,device_id,created_at
    ) VALUES (
      'em10-evidence-sale','em10-evidence-sale-key',1,902,
      1234500,1234500,0,0,
      'em0-owner','em0-device','2026-01-05T12:00:00.000Z'
    );
    INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount_minor,idempotency_key,created_at) VALUES
      (9101,'em10-evidence-sale','qris',NULL,1234500,'em10-pa-missing','2026-01-05T12:00:01.000Z'),
      (9102,'em10-evidence-sale','qris',NULL,0,'em10-pa-zero','2026-01-05T12:00:02.000Z'),
      (9103,'em10-evidence-sale','cash',NULL,1000,'em10-pa-cash','2026-01-05T12:00:03.000Z'),
      (9104,'em10-evidence-sale','qris',NULL,50000,'em10-pa-evidence-a','2026-01-05T12:00:04.000Z'),
      (9105,'em10-evidence-sale','qris',NULL,70000,'em10-pa-evidence-b','2026-01-05T12:00:05.000Z');
  `);
  const sha = 'a'.repeat(64);
  db.prepare(`INSERT INTO attachment_blobs(
    sha256,byte_size,mime_type,storage_key,state,first_seen_at,first_uploaded_by,first_uploaded_session_id,first_uploaded_device_id,first_uploaded_location_id
  ) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
    sha, 13, 'image/png', 'em10/reporting-evidence.png', 'active', '2026-01-05T12:01:00.000Z', 'em0-owner', 'em0-rehearsal-session', 'em0-device', 1,
  );
  const insertAttachment = db.prepare(`INSERT INTO attachments(
    id,blob_sha256,original_filename,mime_type,byte_size,capture_source,normalization_json,status,review_state,
    uploaded_at,uploaded_by,uploaded_session_id,uploaded_device_id,location_id,upload_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const id of ['att-em10-a', 'att-em10-b']) {
    insertAttachment.run(
      id, sha, 'secret-original-name.png', 'image/png', 13, 'mobile_camera', '{}', 'active', 'unreviewed',
      '2026-01-05T12:01:00.000Z', 'em0-owner', 'em0-rehearsal-session', 'em0-device', 1, `${id}-upload`,
    );
  }
  const insertLink = db.prepare(`INSERT INTO attachment_links(
    attachment_id,object_type,object_id,purpose,linked_at,linked_by,linked_session_id,linked_device_id,link_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?)`);
  insertLink.run('att-em10-a', 'payment_allocation', '9104', 'payment_evidence', '2026-01-05T12:01:01.000Z', 'em0-owner', 'em0-rehearsal-session', 'em0-device', 'att-em10-a-link');
  insertLink.run('att-em10-b', 'payment_allocation', '9105', 'payment_evidence', '2026-01-05T12:01:02.000Z', 'em0-owner', 'em0-rehearsal-session', 'em0-device', 'att-em10-b-link');
  db.prepare(`INSERT INTO attachment_events(
    occurred_at,attachment_id,event_type,actor_user_id,actor_session_id,actor_device_id,location_id,payload_json,event_idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    '2026-01-05T12:02:00.000Z', 'att-em10-a', 'integrity_missing', 'em0-owner', 'em0-rehearsal-session', 'em0-device', 1,
    '{"integrityReason":"missing"}', 'att-em10-integrity-event',
  );
}

test('EM10 payment evidence reports and transfer history read exact retired columns', () => {
  const db = retiredDb();
  try {
    seedPaymentEvidenceRows(db);

    const report = paymentEvidenceReport(db, { locationIds: [1] });
    const missingIds = report.missingPaymentEvidence.map((row) => row.allocationId);
    assert.ok(missingIds.includes('9101'), 'positive non-cash allocation without evidence is missing');
    assert.ok(!missingIds.includes('9102'), 'zero allocation is not a positive payment allocation');
    assert.ok(!missingIds.includes('9103'), 'cash allocation is outside the non-cash evidence queue');
    assert.ok(!missingIds.includes('9104'), 'allocation with active evidence is not missing');
    assert.ok(!missingIds.includes('9105'), 'second allocation with active evidence is not missing');
    const missing = report.missingPaymentEvidence.find((row) => row.allocationId === '9101');
    assert.equal(missing?.amountMinor, '1234500');
    assert.equal(missing?.amountUnknown, false);
    assert.equal(missing?.legacyAmountDisplay, null);

    const queueRow = report.unreviewedEvidence.find((row) => row.attachmentId === 'att-em10-a');
    assert.equal(queueRow?.target.amountMinor, '50000');
    assert.equal(queueRow?.target.amountUnknown, false);
    assert.equal(queueRow?.target.legacyAmountDisplay, null);
    const duplicate = report.duplicateBlobUsage.find((group) => group.sha256 === 'a'.repeat(64));
    assert.equal(duplicate?.targetCount, 2);
    assert.deepEqual(duplicate?.attachments.map((row) => row.attachmentId).sort(), ['att-em10-a', 'att-em10-b']);
    assert.equal(duplicate?.attachments.find((row) => row.attachmentId === 'att-em10-b')?.target.amountMinor, '70000');
    const exception = report.integrityExceptions.find((row) => row.attachmentId === 'att-em10-a');
    assert.equal(exception?.target?.amountMinor, '50000');
    assert.equal(exception?.target?.amountUnknown, false);
    assert.equal(exception?.target?.legacyAmountDisplay, null);
    assert.equal(JSON.stringify(report).includes('secret-original-name.png'), false);

    const actor = testActor(['inventory.purchase.create', 'inventory.transfer.create'], { id: 'em10-transfer-owner' });
    const actorContext = postingActorContext(db, actor, 2);
    postPurchase(db, {
      itemId: 2, locationId: 2, qty: 1.5, unitCost: 100.25, actor,
      actorContext, settlement: { kind: 'paid_now', channelCode: 'cash' },
      deviceId: actorContext.deviceId, idempotencyKey: 'em10-lane-purchase',
      exactInput: { qty: '1.5', unitCostMinor: '10025' },
    });
    postTransfer(db, {
      itemId: 2, fromLocationId: 2, toLocationId: 1, qty: 0.25, actor,
      actorContext, deviceId: actorContext.deviceId, idempotencyKey: 'em10-lane-transfer', refId: 'em10-lane-transfer',
      exactInput: { qty: '0.25' },
    }, { allowNegativeStock: false });
    const transfer = listTransfers(db).find((row) => row.refId === 'em10-lane-transfer');
    assert.equal(transfer?.qty, 0.25);
    assert.equal(transfer?.qtyScaledUnits, -250000n);
    assert.equal(transfer?.fromLoc, 2);
    assert.equal(transfer?.toLoc, 1);
  } finally {
    db.close();
  }
});
