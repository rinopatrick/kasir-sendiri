import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { createProtectedBackup } from '../../src/backup/protected-service.ts';
import { createEd25519Signer } from '../../src/backup/signing.ts';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { ensureDevSeed } from '../../src/server/seed.ts';

export function makeKeys() {
  const pub = { type: 'spki', format: 'pem' };
  const priv = { type: 'pkcs8', format: 'pem' };
  return {
    recovery: generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: pub, privateKeyEncoding: priv }),
    signing: generateKeyPairSync('ed25519', { publicKeyEncoding: pub, privateKeyEncoding: priv }),
    otherRecovery: generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: pub, privateKeyEncoding: priv }),
  };
}

export function setupProtectedFixture(root, options = {}) {
  const sourceDbPath = join(root, 'source.sqlite');
  mkdirSync(dirname(sourceDbPath), { recursive: true });
  const db = new DatabaseSync(sourceDbPath);
  applyMigrations(db);
  seedIdentityRoles(db);
  ensureDevSeed(db);
  db.prepare('INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,?)').run(randomUUID());
  const password = `negative-validation-${randomUUID()}`;
  const bootstrapped = bootstrapOwner(db, { username: 'negative-owner', displayName: 'Negative Owner', password, deviceName: 'negative validation device', locationId: 1 });
  const owner = { userId: bootstrapped.userId, username: 'negative-owner', displayName: 'Negative Owner', sessionId: bootstrapped.session.sessionId, deviceId: bootstrapped.deviceId, deviceType: 'backoffice', locationId: 1, roles: ['owner'], isRemote: false, authVersion: 1, credentialKind: 'password' };
  if (options.paddingBytes > 0) {
    db.exec('CREATE TABLE IF NOT EXISTS negative_padding(id INTEGER PRIMARY KEY, bytes BLOB NOT NULL)');
    db.prepare('INSERT INTO negative_padding(bytes) VALUES (randomblob(?))').run(options.paddingBytes);
  }
  const keys = makeKeys();
  registerBackupPublicKey(db, owner, {
    keyKind: 'recovery', publicKeyPem: keys.recovery.publicKey, ownerDecisionRef: 'ADR-0019-BR-G4',
    custodyCopies: [
      { copyLabel: 'negative-owner-copy', storageClass: 'offline_usb', custodianLabel: 'owner', separationAssertion: 'Validation copy is separate from shop media.' },
      { copyLabel: 'negative-lockbox-copy', storageClass: 'offline_usb', custodianLabel: 'lockbox', separationAssertion: 'Validation second copy is separate from owner copy.' },
    ],
  });
  const signingEpoch = registerBackupPublicKey(db, owner, { keyKind: 'signing', publicKeyPem: keys.signing.publicKey, ownerDecisionRef: 'ADR-0019-BR-G18' });
  const catalogPath = join(root, 'catalog', 'backup-catalog.jsonl');
  mkdirSync(dirname(catalogPath), { recursive: true });
  configureBackupCatalog(db, owner, { catalogPath, ownerControlled: true, writeProtected: true, offsiteOrSeparated: true, ownerDecisionRef: 'ADR-0019-BR-G18', ownerApproval: true });
  const signer = createEd25519Signer({ privateKeyPem: keys.signing.privateKey, keyEpochId: signingEpoch.id });
  const backupRoot = join(root, 'protected-backup');
  const backup = createProtectedBackup(db, owner, { backupRoot, kind: 'manual', appVersion: '0.1.0-negative-audit', signer });
  const protection = db.prepare('SELECT payload_path,plaintext_bytes,plaintext_sha256 FROM backup_payload_protection WHERE backup_id=?').get(backup.id);
  return { db, owner, keys, signer, catalogPath, backupRoot, backup, protection, sourceDbPath, cleanup() { try { db.close(); } catch {} rmSync(root, { recursive: true, force: true }); } };
}
