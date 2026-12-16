import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { ownerActor, recoveryKeys, recoveryCustody } from './helpers/backup-protected-fixture.ts';
import { registerBackupPublicKey, activeBackupKey } from '../src/backup/key-management.ts';
import { createEd25519Signer, ed25519PublicKeyFingerprint, verifyEd25519Payload } from '../src/backup/signing.ts';
import {
  exportProductionBackupSigningKey,
  loadProductionBackupOperatorDependencies,
  provisionProductionBackupSigningKey,
  type BackupSecretProtector,
} from '../src/backup/production-key-custody.ts';
import { parseBackupCliArgs, runBackupOperatorCli } from '../src/backup/cli.ts';
import { hashPassword } from '../src/identity/credentials.ts';

function testProtector(): BackupSecretProtector {
  return {
    name: 'test-reversible-protector',
    protectSecret(secret: string): string { return Buffer.from(`protected:${secret}`, 'utf8').toString('base64'); },
    unprotectSecret(protectedSecret: string): string {
      const decoded = Buffer.from(protectedSecret, 'base64').toString('utf8');
      assert.ok(decoded.startsWith('protected:'));
      return decoded.slice('protected:'.length);
    },
  };
}

function fixture(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-production-wiring-'));
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  seedIdentityRoles(db);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  return { db, dir, owner: ownerActor(db) };
}

function seedBackupCliOwner(db: DatabaseSync, password: string, deviceSecret: string): void {
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(password));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)")
    .run(createHash('sha256').update(deviceSecret).digest('hex'));
}

test('production signing key provisioning stores only OS-protected key material and reconstructs the active signer', (t) => {
  const { db, dir, owner } = fixture(t);
  const epoch = provisionProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    protector: testProtector(),
  });
  assert.equal(epoch.keyKind, 'signing');
  const metadataPath = join(dir, 'backup-key-custody', 'ed25519-signing-key.json');
  const metadataText = readFileSync(metadataPath, 'utf8');
  assert.equal(/PRIVATE KEY/.test(metadataText), false);
  const active = activeBackupKey(db, 'signing');
  const loaded = loadProductionBackupOperatorDependencies(db, { dataRoot: dir, protector: testProtector() });
  assert.ok(loaded.signer);
  assert.equal(loaded.signer.keyEpochId, active.id);
  assert.equal(loaded.signer.publicKeyFingerprint, active.publicKeyFingerprint);
  const payload = { backupId: 'backup-production-wiring-test' };
  assert.equal(verifyEd25519Payload(payload, loaded.signer.signPayload(payload), active.publicKeyPem), true);
});

test('production signer loading fails closed when custody metadata no longer matches the active signing epoch', (t) => {
  const { db, dir, owner } = fixture(t);
  provisionProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    protector: testProtector(),
  });
  const replacement = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const prior = activeBackupKey(db, 'signing');
  db.prepare("UPDATE backup_key_epochs SET status='retired', retired_at=? WHERE id=?").run(new Date().toISOString(), prior.id);
  registerBackupPublicKey(db, owner, {
    keyKind: 'signing',
    publicKeyPem: replacement.publicKey,
    ownerDecisionRef: 'ADR-0019-BR-G18-ROTATED-OUTSIDE-CUSTODY',
  });
  assert.throws(
    () => loadProductionBackupOperatorDependencies(db, { dataRoot: dir, protector: testProtector() }),
    /active signing key|custody|fingerprint|epoch/i,
  );
});

test('owner recovery key is loaded lazily from the operator-supplied file and must match the registered recovery epoch', (t) => {
  const { db, dir, owner } = fixture(t);
  provisionProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    protector: testProtector(),
  });
  registerBackupPublicKey(db, owner, {
    keyKind: 'recovery',
    publicKeyPem: recoveryKeys.publicKey,
    ownerDecisionRef: 'ADR-0019-BR-G4',
    custodyCopies: recoveryCustody(),
  });
  const keyFile = join(dir, 'owner-recovery-key.pem');
  writeFileSync(keyFile, recoveryKeys.privateKey, { mode: 0o600 });
  let reads = 0;
  const loaded = loadProductionBackupOperatorDependencies(db, {
    dataRoot: dir,
    protector: testProtector(),
    ownerRecoveryKeyFile: keyFile,
    observeRecoveryKeyLoad: () => { reads += 1; },
  });
  assert.equal(loaded.ownerRecoveryPrivateKeyPem, undefined);
  assert.equal(reads, 0);
  assert.equal(loaded.loadOwnerRecoveryPrivateKeyPem?.(), recoveryKeys.privateKey);
  assert.equal(reads, 1);
});

test('backup CLI accepts a recovery key file path but still rejects plaintext recovery key arguments', () => {
  const parsed = parseBackupCliArgs(['drill', '--username', 'owner', '--backup-id', 'b', '--recovery-key-file', 'E:\owner-key.pem']);
  assert.equal(parsed.ownerRecoveryKeyFile, 'E:\owner-key.pem');
  assert.throws(
    () => parseBackupCliArgs(['drill', '--username', 'owner', '--backup-id', 'b', '--recovery-key', 'PRIVATE KEY MATERIAL']),
    /secret/i,
  );
});

test('backup CLI exposes owner key/catalog provisioning commands without accepting secret material as arguments', () => {
  assert.equal(parseBackupCliArgs(['provision-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-0019-BR-G18']).command, 'provision-signing-key');
  assert.equal(parseBackupCliArgs(['register-recovery-key', '--username', 'owner', '--owner-decision-ref', 'ADR-0019-BR-G4', '--recovery-public-key-file', 'E:\recovery-public.pem', '--custody-attestation-file', 'E:\custody.json']).command, 'register-recovery-key');
  assert.equal(parseBackupCliArgs(['configure-catalog', '--username', 'owner', '--owner-decision-ref', 'ADR-0019-BR-G18', '--catalog-path', 'E:\catalog\backup-catalog.jsonl']).command, 'configure-catalog');
  assert.throws(() => parseBackupCliArgs(['provision-signing-key', '--username', 'owner']), /owner-decision-ref/);
  assert.throws(() => parseBackupCliArgs(['register-recovery-key', '--username', 'owner', '--owner-decision-ref', 'x']), /recovery-public-key-file|custody-attestation-file/);
  assert.throws(() => parseBackupCliArgs(['configure-catalog', '--username', 'owner', '--owner-decision-ref', 'x']), /catalog-path/);
});

test('authenticated owner CLI provisions the production signing key without exposing private material', (t) => {
  const { db, dir } = fixture(t);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  const password = 'owner production wiring password';
  const deviceSecret = 'production wiring device secret';
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(password));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)")
    .run(createHash('sha256').update(deviceSecret).digest('hex'));
  const parsed = parseBackupCliArgs(['provision-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-0019-BR-G18']);
  parsed.productionDataRoot = dir;
  const result = runBackupOperatorCli(db, parsed, {
    KASIR_BACKUP_OPERATOR_PASSWORD: password,
    KASIR_BACKUP_DEVICE_SECRET: deviceSecret,
  }, { secretProtector: testProtector() }) as any;
  assert.equal(result.signingKeyEpoch.keyKind, 'signing');
  assert.equal(JSON.stringify(result).includes('PRIVATE KEY'), false);
  const metadataText = readFileSync(join(dir, 'backup-key-custody', 'ed25519-signing-key.json'), 'utf8');
  assert.equal(metadataText.includes('PRIVATE KEY'), false);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind='signing' AND status='active'").get() as { count: number }).count, 1);
});

test('production signing key export writes an owner-confirmed plaintext key file with audit and sign verify roundtrip', (t) => {
  const { db, dir, owner } = fixture(t);
  const epoch = provisionProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    protector: testProtector(),
  });
  const outputFile = join(dir, 'owner-held-signing-key.pem');
  const exported = exportProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    outputFile,
    confirmPublicKeyFingerprint: epoch.publicKeyFingerprint,
    ownerDecisionRef: 'ADR-0019-BK01-EXPORT',
    protector: testProtector(),
  });

  assert.equal(exported.keyEpochId, epoch.id);
  assert.equal(exported.publicKeyFingerprint, epoch.publicKeyFingerprint);
  assert.equal(exported.signVerifyRoundtrip, true);
  const plaintext = readFileSync(outputFile, 'utf8');
  assert.match(plaintext, /BEGIN PRIVATE KEY/);
  const signer = createEd25519Signer({ privateKeyPem: plaintext, keyEpochId: epoch.id });
  const payload = { purpose: 'bk01-export-roundtrip', keyEpochId: epoch.id };
  assert.equal(verifyEd25519Payload(payload, signer.signPayload(payload), epoch.publicKeyPem), true);
  if (process.platform !== 'win32') assert.equal(statSync(outputFile).mode & 0o077, 0);

  const audit = db.prepare("SELECT object_id,outcome,after_json FROM audit_events WHERE action='backup.signing_key_exported' ORDER BY id DESC LIMIT 1").get() as { object_id: string; outcome: string; after_json: string } | undefined;
  assert.equal(audit?.object_id, epoch.id);
  assert.equal(audit?.outcome, 'success');
  assert.ok(audit?.after_json.includes(epoch.publicKeyFingerprint));
  assert.equal(audit?.after_json.includes(plaintext), false);
});

test('production signing key export refuses a wrong explicit fingerprint confirmation without writing plaintext', (t) => {
  const { db, dir, owner } = fixture(t);
  provisionProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    protector: testProtector(),
  });
  const outputFile = join(dir, 'wrong-confirmation-signing-key.pem');
  assert.throws(() => exportProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    outputFile,
    confirmPublicKeyFingerprint: '0'.repeat(64),
    ownerDecisionRef: 'ADR-0019-BK01-EXPORT',
    protector: testProtector(),
  }), /confirmation|fingerprint/i);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.signing_key_exported' AND outcome='success'").get() as { count: number }).count, 0);
  assert.throws(() => readFileSync(outputFile, 'utf8'), /ENOENT/);
});

test('authenticated owner CLI exports the production signing key only after explicit fingerprint confirmation', (t) => {
  const { db, dir } = fixture(t);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  const password = 'owner production export password';
  const deviceSecret = 'production export device secret';
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(password));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)")
    .run(createHash('sha256').update(deviceSecret).digest('hex'));
  const owner = { userId: 'u-owner', username: 'owner', displayName: 'Owner', sessionId: 'cli-export-session', deviceId: 'd-owner', deviceType: 'backoffice' as const, locationId: null, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' as const };
  const epoch = provisionProductionBackupSigningKey(db, owner, {
    dataRoot: dir,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    protector: testProtector(),
  });
  const outputFile = join(dir, 'cli-owner-held-signing-key.pem');
  const parsed = parseBackupCliArgs([
    'export-signing-key',
    '--username', 'owner',
    '--owner-decision-ref', 'ADR-0019-BK01-EXPORT',
    '--signing-key-output-file', outputFile,
    '--confirm-fingerprint', epoch.publicKeyFingerprint,
  ]);
  parsed.productionDataRoot = dir;
  const result = runBackupOperatorCli(db, parsed, {
    KASIR_BACKUP_OPERATOR_PASSWORD: password,
    KASIR_BACKUP_DEVICE_SECRET: deviceSecret,
  }, { secretProtector: testProtector() }) as any;

  assert.equal(result.signingKeyExport.keyEpochId, epoch.id);
  assert.equal(result.signingKeyExport.signVerifyRoundtrip, true);
  assert.equal(JSON.stringify(result).includes('PRIVATE KEY'), false);
  assert.match(readFileSync(outputFile, 'utf8'), /BEGIN PRIVATE KEY/);
  assert.throws(() => parseBackupCliArgs(['export-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-0019-BK01-EXPORT']), /signing-key-output-file|confirm-fingerprint/);
});

test('authenticated owner CLI registers an externally generated Ed25519 signing public key as the active epoch', (t) => {
  const { db, dir } = fixture(t);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  const password = 'owner signing registration password';
  const deviceSecret = 'signing registration device secret';
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(password));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)")
    .run(createHash('sha256').update(deviceSecret).digest('hex'));
  const external = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const publicKeyFile = join(dir, 'owner-external-ed25519-public.pem');
  writeFileSync(publicKeyFile, external.publicKey, 'utf8');
  const parsed = parseBackupCliArgs([
    'register-signing-key',
    '--username', 'owner',
    '--owner-decision-ref', 'ADR-0019-BK01-EXTERNAL-SIGNING',
    '--signing-public-key-file', publicKeyFile,
  ]);
  const result = runBackupOperatorCli(db, parsed, {
    KASIR_BACKUP_OPERATOR_PASSWORD: password,
    KASIR_BACKUP_DEVICE_SECRET: deviceSecret,
  }, {}) as any;

  const expectedFingerprint = ed25519PublicKeyFingerprint(external.publicKey);
  assert.equal(result.signingKeyEpoch.keyKind, 'signing');
  assert.equal(result.signingKeyEpoch.status, 'active');
  assert.equal(result.signingKeyEpoch.publicKeyFingerprint, expectedFingerprint);
  const active = activeBackupKey(db, 'signing');
  assert.equal(active.id, result.signingKeyEpoch.id);
  assert.equal(active.publicKeyPem, external.publicKey);
  const audit = db.prepare("SELECT object_id,outcome,after_json FROM audit_events WHERE action='backup.key_registered' ORDER BY id DESC LIMIT 1").get() as { object_id: string; outcome: string; after_json: string } | undefined;
  assert.equal(audit?.object_id, active.id);
  assert.equal(audit?.outcome, 'success');
  assert.ok(audit?.after_json.includes(expectedFingerprint));
  assert.ok(audit?.after_json.includes('ADR-0019-BK01-EXTERNAL-SIGNING'));
  assert.equal(JSON.stringify(result).includes('PRIVATE KEY'), false);
  assert.throws(() => parseBackupCliArgs(['register-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-0019-BK01-EXTERNAL-SIGNING']), /signing-public-key-file/);
});

test('authenticated owner CLI rotates and retires signing epochs while preserving historical verification metadata', (t) => {
  const { db, dir } = fixture(t);
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM')");
  const password = 'owner signing rotation password';
  const deviceSecret = 'signing rotation device secret';
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
  db.prepare("INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version) VALUES ('u-owner','owner','Owner','active',?,'all',1)").run(hashPassword(password));
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id) VALUES (?,?)').run('u-owner', role.id);
  db.prepare("INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash) VALUES ('d-owner','owner console','backoffice',NULL,'active',?)")
    .run(createHash('sha256').update(deviceSecret).digest('hex'));
  const env = { KASIR_BACKUP_OPERATOR_PASSWORD: password, KASIR_BACKUP_DEVICE_SECRET: deviceSecret };
  const first = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const second = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const firstPublicFile = join(dir, 'first-signing-public.pem');
  const secondPublicFile = join(dir, 'second-signing-public.pem');
  writeFileSync(firstPublicFile, first.publicKey, 'utf8');
  writeFileSync(secondPublicFile, second.publicKey, 'utf8');

  const registered = runBackupOperatorCli(db, parseBackupCliArgs([
    'register-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-BK01-REGISTER-1', '--signing-public-key-file', firstPublicFile,
  ]), env, {}) as any;
  const historicalPayload = { evidenceKind: 'bk01-historical-evidence', backupId: 'backup-before-rotation' };
  const historicalSignature = createEd25519Signer({ privateKeyPem: first.privateKey, keyEpochId: registered.signingKeyEpoch.id }).signPayload(historicalPayload);

  const rotated = runBackupOperatorCli(db, parseBackupCliArgs([
    'rotate-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-BK01-ROTATE-1', '--signing-public-key-file', secondPublicFile, '--reason', 'Scheduled signing key rotation.',
  ]), env, {}) as any;
  assert.equal(rotated.signingKeyRotation.retired.id, registered.signingKeyEpoch.id);
  assert.equal(rotated.signingKeyRotation.retired.status, 'retired');
  assert.equal(rotated.signingKeyRotation.active.status, 'active');
  const historicalRow = db.prepare('SELECT public_key_pem,public_key_fingerprint,status FROM backup_key_epochs WHERE id=?').get(registered.signingKeyEpoch.id) as { public_key_pem: string; public_key_fingerprint: string; status: string };
  assert.equal(historicalRow.status, 'retired');
  assert.equal(verifyEd25519Payload(historicalPayload, historicalSignature, historicalRow.public_key_pem), true);
  assert.equal(historicalRow.public_key_fingerprint, ed25519PublicKeyFingerprint(first.publicKey));

  const retired = runBackupOperatorCli(db, parseBackupCliArgs([
    'retire-signing-key', '--username', 'owner', '--owner-decision-ref', 'ADR-BK01-COMPROMISE-1', '--key-epoch-id', rotated.signingKeyRotation.active.id, '--outcome', 'compromised', '--reason', 'Signing private key custody may have been exposed outside owner control.',
  ]), env, {}) as any;
  assert.equal(retired.retiredSigningKeyEpoch.status, 'compromised');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind='signing' AND status='active'").get() as { count: number }).count, 0);
  const replacementRow = db.prepare('SELECT public_key_pem,public_key_fingerprint,status,compromise_reason FROM backup_key_epochs WHERE id=?').get(rotated.signingKeyRotation.active.id) as { public_key_pem: string; public_key_fingerprint: string; status: string; compromise_reason: string };
  assert.equal(replacementRow.public_key_pem, second.publicKey);
  assert.equal(replacementRow.public_key_fingerprint, ed25519PublicKeyFingerprint(second.publicKey));
  assert.match(replacementRow.compromise_reason, /exposed/);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.key_registered'").get() as { count: number }).count, 2);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE action='backup.key_retired'").get() as { count: number }).count, 2);
  assert.throws(() => parseBackupCliArgs(['rotate-signing-key', '--username', 'owner', '--owner-decision-ref', 'x', '--signing-public-key-file', secondPublicFile]), /--reason/);
  assert.throws(() => parseBackupCliArgs(['retire-signing-key', '--username', 'owner', '--owner-decision-ref', 'x', '--key-epoch-id', 'missing', '--outcome', 'retired']), /--reason/);
});

test('authenticated owner CLI rotates and retires recovery epochs with mandatory separated custody evidence', (t) => {
  const { db, dir } = fixture(t);
  const password = 'owner recovery rotation password';
  const deviceSecret = 'recovery rotation device secret';
  seedBackupCliOwner(db, password, deviceSecret);
  const env = { KASIR_BACKUP_OPERATOR_PASSWORD: password, KASIR_BACKUP_DEVICE_SECRET: deviceSecret };
  const firstPublicFile = join(dir, 'first-recovery-public.pem');
  const replacement = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const replacementPublicFile = join(dir, 'replacement-recovery-public.pem');
  writeFileSync(firstPublicFile, recoveryKeys.publicKey, 'utf8');
  writeFileSync(replacementPublicFile, replacement.publicKey, 'utf8');
  const firstCustodyFile = join(dir, 'first-recovery-custody.json');
  const replacementCustodyFile = join(dir, 'replacement-recovery-custody.json');
  writeFileSync(firstCustodyFile, JSON.stringify(recoveryCustody()), 'utf8');
  writeFileSync(replacementCustodyFile, JSON.stringify([
    { copyLabel: 'owner-safe-usb-c', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.' },
    { copyLabel: 'offsite-paper-d', storageClass: 'paper_backup', custodianLabel: 'owner-family', separationAssertion: 'Stored as a paper backup in an independent offsite location controlled by owner family.' },
  ]), 'utf8');

  const registered = runBackupOperatorCli(db, parseBackupCliArgs([
    'register-recovery-key', '--username', 'owner', '--owner-decision-ref', 'ADR-BK01-RECOVERY-REGISTER', '--recovery-public-key-file', firstPublicFile, '--custody-attestation-file', firstCustodyFile,
  ]), env, {}) as any;
  const rotated = runBackupOperatorCli(db, parseBackupCliArgs([
    'rotate-recovery-key', '--username', 'owner', '--owner-decision-ref', 'ADR-BK01-RECOVERY-ROTATE', '--recovery-public-key-file', replacementPublicFile, '--custody-attestation-file', replacementCustodyFile, '--reason', 'A recovery copy was lost and the key custody margin is being restored.',
  ]), env, {}) as any;
  assert.equal(rotated.recoveryKeyRotation.retired.id, registered.recoveryKeyEpoch.id);
  assert.equal(rotated.recoveryKeyRotation.retired.status, 'retired');
  assert.equal(rotated.recoveryKeyRotation.active.status, 'active');
  const custodyCount = db.prepare('SELECT COUNT(*) AS count FROM backup_key_custody_attestations WHERE key_epoch_id=?').get(rotated.recoveryKeyRotation.active.id) as { count: number };
  assert.equal(custodyCount.count, 2);

  const compromised = runBackupOperatorCli(db, parseBackupCliArgs([
    'retire-recovery-key', '--username', 'owner', '--owner-decision-ref', 'ADR-BK01-RECOVERY-COMPROMISE', '--key-epoch-id', rotated.recoveryKeyRotation.active.id, '--outcome', 'compromised', '--reason', 'Recovery private key custody may have been exposed outside owner control.',
  ]), env, {}) as any;
  assert.equal(compromised.retiredRecoveryKeyEpoch.status, 'compromised');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM backup_key_epochs WHERE key_kind='recovery' AND status='active'").get() as { count: number }).count, 0);
  assert.throws(() => parseBackupCliArgs(['rotate-recovery-key', '--username', 'owner', '--owner-decision-ref', 'x', '--recovery-public-key-file', replacementPublicFile, '--custody-attestation-file', replacementCustodyFile]), /--reason/);
});
