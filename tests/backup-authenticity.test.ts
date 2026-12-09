import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import {
  catalogInput,
  cleanupRoot,
  closeProtectedFixture,
  createProtectedFixture,
  ownerActor,
  recoveryKeys,
  replacementSigningKeys,
  signingKeys,
  tempRoot,
} from './helpers/backup-protected-fixture.ts';
import { retireBackupPublicKey, rotateBackupPublicKey } from '../src/backup/key-management.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../src/backup/protected-service.ts';
import { prepareRestoreIncarnation, runRestoreFileDrill } from '../src/backup/service.ts';

function authenticityStatus(db: DatabaseSync, backupId: string): string {
  return String((db.prepare('SELECT authenticity_status FROM backup_inventory WHERE id=?').get(backupId) as { authenticity_status: string }).authenticity_status);
}
function verificationRows(db: DatabaseSync, backupId: string) {
  return db.prepare('SELECT verification_kind,result,payload_hash_match,manifest_hash_match,signature_valid,catalog_anchor_valid,artifact_scan_result,reason FROM backup_protected_verifications WHERE backup_id=? ORDER BY verified_at,id')
    .all(backupId) as Array<Record<string, unknown>>;
}
function auditSecretText(db: DatabaseSync): string {
  return String((db.prepare("SELECT coalesce(group_concat(coalesce(reason,'') || coalesce(after_json,'') || coalesce(before_json,''), '\n'), '') AS text FROM audit_events").get() as { text: string }).text);
}
function flipFirstByte(path: string): void {
  const bytes = readFileSync(path);
  bytes[0] = (bytes[0] ?? 0) ^ 1;
  writeFileSync(path, bytes);
}
function appendSpace(path: string): void {
  writeFileSync(path, `${readFileSync(path, 'utf8')} `, 'utf8');
}

test('authenticity verification passes only with valid signature and catalog anchor then writes immutable evidence', () => {
  const fixture = createProtectedFixture();
  try {
    const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    assert.equal(result.result, 'pass');
    assert.equal(result.verificationKind, 'catalog_anchor');
    assert.equal(result.payloadHashMatch, true);
    assert.equal(result.manifestHashMatch, true);
    assert.equal(result.signatureValid, true);
    assert.equal(result.catalogAnchorValid, true);
    assert.equal(result.artifactScanResult, null);
    assert.equal(result.reason, null);
    assert.equal(authenticityStatus(fixture.db, fixture.backup.id), 'verified');

    const rows = verificationRows(fixture.db, fixture.backup.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].verification_kind, 'catalog_anchor');
    assert.equal(rows[0].result, 'pass');
    assert.throws(() => fixture.db.prepare('UPDATE backup_protected_verifications SET result=? WHERE backup_id=?').run('fail', fixture.backup.id), /immutable/i);
    assert.throws(() => fixture.db.prepare('DELETE FROM backup_protected_verifications WHERE backup_id=?').run(fixture.backup.id), /immutable/i);
    assert.equal((fixture.db.prepare('SELECT status FROM backup_catalog_anchors WHERE backup_id=?').get(fixture.backup.id) as { status: string }).status, 'verified');
    assert.ok(!auditSecretText(fixture.db).includes(signingKeys.privateKey));
    assert.ok(!auditSecretText(fixture.db).includes(recoveryKeys.privateKey));
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('manifest payload signature and catalog tampering fail verification and mark authenticity failed', () => {
  for (const target of ['manifest', 'payload', 'signature', 'catalog'] as const) {
    const fixture = createProtectedFixture();
    try {
      if (target === 'manifest') appendSpace(fixture.backup.manifestPath);
      if (target === 'payload') flipFirstByte(fixture.packagePath);
      if (target === 'signature') appendSpace(fixture.signaturePath);
      if (target === 'catalog') appendSpace(fixture.catalogPath);
      const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
      assert.equal(result.result, 'fail', target);
      assert.equal(authenticityStatus(fixture.db, fixture.backup.id), 'failed', target);
      const rows = verificationRows(fixture.db, fixture.backup.id);
      assert.equal(rows.length, 1, target);
      assert.equal(rows[0].result, 'fail', target);
      assert.ok(String(rows[0].reason).length > 0, target);
    } finally {
      closeProtectedFixture(fixture);
    }
  }
});

test('manifest v2 never enters legacy plaintext drill or restore preparation even with forged legacy evidence', () => {
  const fixture = createProtectedFixture();
  try {
    const scratchRoot = join(fixture.dir, 'scratch');
    mkdirSync(scratchRoot, { recursive: true });
    assert.throws(() => runRestoreFileDrill(fixture.db, fixture.owner, fixture.backup.id, {
      scratchRoot,
      appVersion: '0.1.0-test',
    }), /protected manifest v2|protected restore drill/i);
    const drillRows = fixture.db.prepare(`SELECT result,reason FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill'`).all(fixture.backup.id) as Array<Record<string, unknown>>;
    assert.equal(drillRows.length, 1);
    assert.equal(drillRows[0].result, 'fail');
    assert.match(String(drillRows[0].reason), /protected manifest v2/i);

    fixture.db.prepare(`INSERT INTO backup_verifications(backup_id,verified_at,verification_kind,result)
      VALUES (?,?, 'restore_file_drill', 'pass')`).run(fixture.backup.id, new Date().toISOString());
    assert.throws(() => prepareRestoreIncarnation(fixture.db, fixture.owner, {
      backupId: fixture.backup.id,
      incidentId: 'incident-protected-v2',
      ownerRiskAcceptance: { reason: 'owner-written incident-specific acceptance for test', witness: 'owner' },
    }), /protected manifest v2|protected restore drill|authenticity/i);
    assert.equal((fixture.db.prepare('SELECT COUNT(*) AS count FROM restore_incarnations WHERE backup_id=?').get(fixture.backup.id) as { count: number }).count, 0);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('payload tamper keeps restore preparation refused even with owner-written risk acceptance after failed authenticity', () => {
  const fixture = createProtectedFixture();
  try {
    flipFirstByte(fixture.packagePath);
    assert.equal(verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer }).result, 'fail');
    fixture.db.prepare(`INSERT INTO backup_verifications(backup_id,verified_at,verification_kind,result)
      VALUES (?,?, 'restore_file_drill', 'pass')`).run(fixture.backup.id, new Date().toISOString());
    assert.throws(() => prepareRestoreIncarnation(fixture.db, fixture.owner, {
      backupId: fixture.backup.id,
      incidentId: 'incident-tamper-1',
      ownerRiskAcceptance: { reason: 'owner-written incident-specific acceptance for test', witness: 'owner' },
    }), /authenticity|failed/i);
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('a prior protected authenticity failure is terminal unless the separate owner risk path records a decision', () => {
  const fixture = createProtectedFixture();
  try {
    flipFirstByte(fixture.packagePath);
    assert.equal(verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer }).result, 'fail');
    assert.equal(authenticityStatus(fixture.db, fixture.backup.id), 'failed');
    flipFirstByte(fixture.packagePath);
    const second = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    assert.equal(second.result, 'fail');
    assert.match(String(second.reason), /prior authenticity failure|cannot be overridden/i);
    assert.equal(authenticityStatus(fixture.db, fixture.backup.id), 'failed');
    const rows = verificationRows(fixture.db, fixture.backup.id);
    assert.equal(rows.length, 2);
    assert.equal(rows[1].result, 'fail');
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('catalog configuration is owner-only and every posture flag plus literal owner approval is mandatory', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    const owner = ownerActor(db);
    const cashier = seedIdentityActor(db, { userId: 'cashier-user', roleKey: 'cashier' });
    const catalogPath = join(dir, 'catalog.jsonl');
    assert.throws(() => configureBackupCatalog(db, cashier, catalogInput(catalogPath)), /owner-only|owner/i);
    for (const input of [
      { ...catalogInput(catalogPath), ownerControlled: false },
      { ...catalogInput(catalogPath), writeProtected: false },
      { ...catalogInput(catalogPath), offsiteOrSeparated: false },
      { ...catalogInput(catalogPath), ownerApproval: false as never },
    ]) {
      assert.throws(() => configureBackupCatalog(db, owner, input), /posture|owner|write-protected|separated|approval/i);
    }
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_catalog_configs').get() as { count: number }).count, 0);
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});

test('untrusted unapproved or inactive catalog path is blocked before signature verification', () => {
  const fixture = createProtectedFixture();
  try {
    const otherPath = join(fixture.dir, 'other-catalog.jsonl');
    fixture.db.prepare(`INSERT INTO backup_catalog_configs(
      id,catalog_path,owner_controlled,write_protected,offsite_or_separated,active,owner_approved,owner_decision_ref,created_at,created_by_user_id
    ) VALUES ('partial-catalog', ?, 1, 1, 1, 0, 0, 'direct-insert', ?, 'owner-user')`).run(otherPath, new Date().toISOString());
    const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: otherPath, signer: fixture.signer });
    assert.equal(result.result, 'blocked');
    assert.equal(result.catalogAnchorValid, false);
    assert.equal(result.signatureValid, null);
    assert.equal(authenticityStatus(fixture.db, fixture.backup.id), 'unverified');
    assert.equal(verificationRows(fixture.db, fixture.backup.id)[0].result, 'blocked');
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('missing anchor and catalog rollback fail closed rather than trusting an older valid line', () => {
  const missing = createProtectedFixture();
  try {
    rmSync(missing.catalogPath, { force: true });
    const result = verifyProtectedBackupAuthenticity(missing.db, missing.owner, missing.backup.id, { catalogPath: missing.catalogPath, signer: missing.signer });
    assert.equal(result.result, 'fail');
    assert.equal(result.catalogAnchorValid, false);
    assert.equal(authenticityStatus(missing.db, missing.backup.id), 'failed');
  } finally {
    closeProtectedFixture(missing);
  }

  const first = createProtectedFixture();
  try {
    const beforeSecond = readFileSync(first.catalogPath, 'utf8');
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: first.signingEpochId });
    const second = createProtectedBackup(first.db, first.owner, {
      backupRoot: first.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
    });
    assert.ok(readFileSync(first.catalogPath, 'utf8').split('\n').filter(Boolean).length >= 2);
    writeFileSync(first.catalogPath, beforeSecond, 'utf8');
    const rollback = verifyProtectedBackupAuthenticity(first.db, first.owner, second.id, { catalogPath: first.catalogPath, signer: first.signer });
    assert.equal(rollback.result, 'fail');
    assert.equal(rollback.catalogAnchorValid, false);
  } finally {
    closeProtectedFixture(first);
  }
});

test('malformed signature encoding compromised signing key and retired-key rotation posture are fail-closed', () => {
  const malformed = createProtectedFixture();
  try {
    writeFileSync(malformed.signaturePath, '!!!!', 'utf8');
    const result = verifyProtectedBackupAuthenticity(malformed.db, malformed.owner, malformed.backup.id, { catalogPath: malformed.catalogPath, signer: malformed.signer });
    assert.equal(result.result, 'fail');
    assert.equal(result.signatureValid, false);
  } finally {
    closeProtectedFixture(malformed);
  }

  const missingSignature = createProtectedFixture();
  try {
    rmSync(missingSignature.signaturePath, { force: true });
    const result = verifyProtectedBackupAuthenticity(missingSignature.db, missingSignature.owner, missingSignature.backup.id, { catalogPath: missingSignature.catalogPath, signer: missingSignature.signer });
    assert.equal(result.result, 'fail');
    assert.equal(result.signatureValid, false);
  } finally {
    closeProtectedFixture(missingSignature);
  }

  const compromised = createProtectedFixture();
  try {
    retireBackupPublicKey(compromised.db, compromised.owner, {
      keyEpochId: compromised.signingEpochId,
      outcome: 'compromised',
      reason: 'Signing private key custody may have been exposed outside owner control.',
      ownerDecisionRef: 'ADR-0019-BR-G18-COMPROMISE-TEST',
    });
    const result = verifyProtectedBackupAuthenticity(compromised.db, compromised.owner, compromised.backup.id, { catalogPath: compromised.catalogPath, signer: compromised.signer });
    assert.equal(result.result, 'fail');
    assert.equal(result.signatureValid, false);
  } finally {
    closeProtectedFixture(compromised);
  }

  const rotated = createProtectedFixture();
  try {
    const rotation = rotateBackupPublicKey(rotated.db, rotated.owner, {
      keyKind: 'signing',
      newPublicKeyPem: replacementSigningKeys.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G18-ROTATE-TEST',
      retirementReason: 'Scheduled signing key rotation with old public metadata retained.',
    });
    assert.equal(rotation.retired.id, rotated.signingEpochId);
    const rotatedSigner = createEd25519Signer({ privateKeyPem: replacementSigningKeys.privateKey, keyEpochId: rotation.active.id });
    assert.equal(verifyProtectedBackupAuthenticity(rotated.db, rotated.owner, rotated.backup.id, { catalogPath: rotated.catalogPath, signer: rotatedSigner }).result, 'pass');
    const oldSigner = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: rotated.signingEpochId });
    assert.throws(() => createProtectedBackup(rotated.db, rotated.owner, {
      backupRoot: rotated.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: oldSigner,
    }), /active|epoch|signing/i);
  } finally {
    closeProtectedFixture(rotated);
  }
});

test('catalog configuration rejects symlink or junction path escape instead of trusting redirected media', () => {
  const db = openIdentityTestDb();
  const dir = tempRoot();
  try {
    const owner = ownerActor(db);
    const realDir = join(dir, 'real-catalog');
    const link = join(dir, 'linked-catalog');
    mkdirSync(realDir, { recursive: true });
    symlinkSync(realDir, link, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => configureBackupCatalog(db, owner, catalogInput(join(link, 'catalog.jsonl'))), /symlink|junction|escape|canonical/i);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM backup_catalog_configs').get() as { count: number }).count, 0);
  } finally {
    db.close();
    cleanupRoot(dir);
  }
});

test('catalog continuity chain makes rollback tail a global failure even for an older backup whose line remains', () => {
  const fixture = createProtectedFixture();
  try {
    const afterFirstCatalog = readFileSync(fixture.catalogPath, 'utf8');
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: fixture.signingEpochId });
    const second = createProtectedBackup(fixture.db, fixture.owner, {
      backupRoot: fixture.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
    });
    assert.notEqual(second.id, fixture.backup.id);
    assert.ok(readFileSync(fixture.catalogPath, 'utf8').split('\n').filter(Boolean).length >= 2);

    writeFileSync(fixture.catalogPath, afterFirstCatalog, 'utf8');
    const rollback = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    assert.equal(rollback.result, 'fail');
    assert.equal(rollback.catalogAnchorValid, false);
    assert.match(String(rollback.reason), /continuity|rollback|catalog head|sequence/i);
    assert.equal(authenticityStatus(fixture.db, fixture.backup.id), 'failed');
  } finally {
    closeProtectedFixture(fixture);
  }
});

test('passing authenticity verification appends a signed verification anchor to the continuity chain', () => {
  const fixture = createProtectedFixture();
  try {
    const beforeLines = readFileSync(fixture.catalogPath, 'utf8').trim().split('\n');
    const result = verifyProtectedBackupAuthenticity(fixture.db, fixture.owner, fixture.backup.id, { catalogPath: fixture.catalogPath, signer: fixture.signer });
    assert.equal(result.result, 'pass');
    const afterLines = readFileSync(fixture.catalogPath, 'utf8').trim().split('\n');
    assert.equal(afterLines.length, beforeLines.length + 1);
    const verificationAnchor = JSON.parse(afterLines[afterLines.length - 1]) as Record<string, unknown>;
    assert.equal(verificationAnchor.anchorKind, 'verification');
    assert.equal(verificationAnchor.backupId, fixture.backup.id);
    assert.equal(typeof verificationAnchor.catalogSequence, 'number');
    assert.equal(typeof verificationAnchor.backupSequence, 'number');
    assert.match(String(verificationAnchor.previousAnchorSha256), /^[0-9a-f]{64}$/);
    const mirrored = fixture.db.prepare(`SELECT COUNT(*) AS count FROM backup_catalog_anchors
      WHERE backup_id=? AND anchor_kind='verification' AND catalog_path=?`).get(fixture.backup.id, fixture.catalogPath) as { count: number };
    assert.equal(mirrored.count, 1);
  } finally {
    closeProtectedFixture(fixture);
  }
});
