import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  activatePreparedContinuityMode,
  completeContinuitySmokeTest,
  continuityActivationReleaseBlocker,
  continuityOperationPrefix,
  recordContinuityReplayMerge,
} from '../../src/backup/continuity.ts';
import { createLocalBackup, prepareRestoreIncarnation, releaseContinuityMarker, runRestoreFileDrill } from '../../src/backup/service.ts';
import { applyMigrations } from '../../src/db/schema.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import { appendContinuityOperationJournal, continuitySaleSemanticHash, continuitySaleSemanticSnapshot } from '../../src/backup/continuity-replay.ts';
import { writeAuditEvent } from '../../src/identity/audit.ts';
import { createBank, postSaleDocument } from '../../src/payments.ts';

function seedActor(db: DatabaseSync, userId: string, roleKey: 'owner' | 'cashier'): ActorContext {
  const role = db.prepare('SELECT id FROM auth_roles WHERE key=?').get(roleKey) as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES (?,?,?,'active','test-verifier','all',1)").run(userId, userId, `Test ${userId}`);
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run(userId, role.id, userId);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by) VALUES (?,?,?,NULL,'active',?,?)").run(`${userId}-device`, `${userId} device`, 'backoffice', `secret-${userId}`, userId);
  db.prepare("INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at) VALUES (?,?,?,?,?,1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')").run(`${userId}-session`, userId, `${userId}-device`, `token-${userId}`, `csrf-${userId}`);
  return { userId, username: userId, displayName: `Test ${userId}`, sessionId: `${userId}-session`, deviceId: `${userId}-device`, deviceType: 'backoffice', locationId: null, roles: [roleKey], isRemote: false, authVersion: 1, credentialKind: 'password' };
}

function saleInput(idempotencyKey: string, cashier: ActorContext, note?: string) {
  return {
    locationId: 1,
    cashSessionId: 1,
    actor: { id: cashier.userId, permissions: ['sale.create'], sessionId: cashier.sessionId, deviceId: cashier.deviceId },
    actorContext: cashier,
    deviceId: cashier.deviceId,
    idempotencyKey,
    lines: [{ itemId: 1, qty: 1, unitPrice: 10000 }],
    payments: [{ channelCode: 'cash', amount: 10000 }],
    ...(note === undefined ? {} : { note }),
  };
}

test('continuity mode enforces marked counter sales, sensitive-admin blocking, and owner release on a real database file', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-continuity-runtime-'));
  const dbPath = join(dir, 'continuity.sqlite');
  const db = new DatabaseSync(dbPath);
  t.after(() => {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  applyMigrations(db);
  seedIdentityRoles(db);
  db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run('continuity-runtime-installation');
  db.exec(`
    INSERT INTO locations(id,name,code) VALUES (1,'continuity test','CNT');
    INSERT INTO items(id,sku,name,price,barcode,unit) VALUES (1,'CNT-1','continuity item',10000,'cnt-1','pcs');
    INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,'cashier',100000,'cashier-device','open-cashier-1');
    INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,actor_id)
      VALUES ('purchase',1,10,NULL,1,NULL,'owner-device','initial-purchase',5000,'owner');
  `);
  const owner = seedActor(db, 'owner', 'owner');
  const cashier = seedActor(db, 'cashier', 'cashier');

  const backup = createLocalBackup(db, owner, { backupRoot: join(dir, 'backup'), kind: 'drill', appVersion: 'test-app' });
  assert.equal(runRestoreFileDrill(db, owner, backup.id, { scratchRoot: join(dir, 'scratch'), appVersion: 'test-app' }).result, 'pass');
  const prepared = prepareRestoreIncarnation(db, owner, {
    backupId: backup.id,
    incidentId: 'incident-real-file-1',
    ownerRiskAcceptance: { reason: 'owner accepts unverified continuity drill backup', witness: 'owner' },
  });
  const continuity = activatePreparedContinuityMode(db, owner, { incarnationId: prepared.id, incidentId: 'incident-real-file-1' });
  assert.match(continuity.incarnationId, /^[0-9a-f-]{36}$/);
  assert.equal(continuity.mode, 'fail_closed');
  assert.equal(continuity.incarnationId, prepared.id);

  assert.throws(() => postSaleDocument(db, saleInput('ordinary-sale-1', cashier), { allowNegativeStock: false }), /continuity/i);

  completeContinuitySmokeTest(db, owner, continuity.incarnationId, {
    integrityCheck: 'ok', foreignKeyViolations: 0, semanticSmokePassed: true, operator: 'owner',
  });

  assert.throws(() => postSaleDocument(db, saleInput('ordinary-sale-2', cashier), { allowNegativeStock: false }), /continuity marker/i);
  assert.throws(() => createBank(db, { name: 'Sensitive bank', actor: { id: owner.userId, permissions: ['payment.bank.manage'], sessionId: owner.sessionId, deviceId: owner.deviceId } }), /continuity/i);

  const prefix = continuityOperationPrefix(continuity.incarnationId);
  const markedKey = `${prefix}sale:000001`;
  const journalPath = join(dir, 'operations.journal.jsonl');
  const input = saleInput(markedKey, cashier, `continuity marker ${continuity.incarnationId}`);
  appendContinuityOperationJournal(journalPath, 'intent', { operationId: 'sale-000001', kind: 'sale', idempotencyKey: markedKey, input });
  const posted = postSaleDocument(db, input, { allowNegativeStock: false });
  appendContinuityOperationJournal(journalPath, 'commit', {
    operationId: 'sale-000001',
    kind: 'sale',
    idempotencyKey: markedKey,
    saleRef: posted.refId,
    continuitySemanticHash: continuitySaleSemanticHash(db, posted.refId, markedKey),
  });
  assert.ok(posted.refId.length > 0);
  const stored = db.prepare('SELECT idempotency_key AS key FROM sale_documents WHERE ref_id=?').get(posted.refId) as { key: string };
  assert.equal(stored.key, markedKey);

  releaseContinuityMarker(db, owner, continuity.incarnationId, 'restore_gate');
  releaseContinuityMarker(db, owner, continuity.incarnationId, 'security_reconciliation');
  releaseContinuityMarker(db, owner, continuity.incarnationId, 'replay_suppression');
  assert.throws(() => releaseContinuityMarker(db, owner, continuity.incarnationId, 'activation'), /replay|merge|continuity/i);

  writeAuditEvent(db, {
    actor: owner,
    action: 'backup.continuity_replay_merge',
    objectType: 'restore_incarnation',
    objectId: continuity.incarnationId,
    outcome: 'success',
    after: {
      operationCount: 1,
      semanticEqualityHash: 'a'.repeat(64),
      replayedSaleRefs: [posted.refId],
      proofHash: 'b'.repeat(64),
    },
  });
  assert.match(
    String(continuityActivationReleaseBlocker(db, continuity.incarnationId)),
    /proof|journal|semantic/i,
    'an attestation-only replay audit must not satisfy activation release',
  );

  assert.throws(
    () => recordContinuityReplayMerge(db, owner, { incarnationId: continuity.incarnationId, journalPath: join(dir, 'missing.journal.jsonl') }),
    /journal/i,
    'replay merge recording must verify a real journal instead of accepting attestation',
  );
  const proof = recordContinuityReplayMerge(db, owner, {
    incarnationId: continuity.incarnationId,
    journalPath,
  });
  assert.equal(proof.kind, 'continuity_replay_merge_proof');
  assert.equal(proof.operationCount, 1);
  assert.deepEqual(proof.replayedSaleRefs, [posted.refId]);
  assert.equal(proof.semanticEquality, true);
  assert.equal(proof.doubleCountingPrevented, true);
  const semanticSnapshot = continuitySaleSemanticSnapshot(db, posted.refId, markedKey);
  assert.equal((semanticSnapshot.movements as Array<Record<string, unknown>>)[0].note, input.note);
  const journalBytes = readFileSync(journalPath);
  writeFileSync(journalPath, `${journalBytes.toString('utf8')}tampered
`);
  assert.match(
    String(continuityActivationReleaseBlocker(db, continuity.incarnationId)),
    /journal|proof|state/i,
    'activation release must revalidate the journal instead of trusting the audit row',
  );
  writeFileSync(journalPath, journalBytes);
  assert.equal(continuityActivationReleaseBlocker(db, continuity.incarnationId), null);
  releaseContinuityMarker(db, owner, continuity.incarnationId, 'activation');

  const activation = db.prepare("SELECT state,released_by_user_id AS releasedBy FROM continuity_markers WHERE incarnation_id=? AND marker_type='activation'").get(continuity.incarnationId) as { state: string; releasedBy: string };
  assert.equal(activation.state, 'released');
  assert.equal(activation.releasedBy, owner.userId);
  const bank = createBank(db, { name: 'Post release bank', actor: { id: owner.userId, permissions: ['payment.bank.manage'], sessionId: owner.sessionId, deviceId: owner.deviceId } });
  assert.ok(bank.id > 0);
});
