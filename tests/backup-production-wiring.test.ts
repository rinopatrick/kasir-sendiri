import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { seedIdentityRoles } from '../src/identity/authorization.ts';
import { ownerActor, recoveryKeys, recoveryCustody } from './helpers/backup-protected-fixture.ts';
import { registerBackupPublicKey, activeBackupKey } from '../src/backup/key-management.ts';
import { verifyEd25519Payload } from '../src/backup/signing.ts';
import {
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
