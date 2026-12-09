import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openIdentityTestDb, seedIdentityActor } from './identity-actor-context.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { createEd25519Signer, type BackupSigner } from '../../src/backup/signing.ts';
import { createProtectedBackup } from '../../src/backup/protected-service.ts';
import type { BackupRecord } from '../../src/backup/service.ts';
import type { ActorContext } from '../../src/identity/types.ts';

export const recoveryKeys = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
export const signingKeys = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
export const replacementSigningKeys = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

export function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'kasir-protected-'));
}
export function cleanupRoot(path: string): void {
  rmSync(path, { recursive: true, force: true });
}
export function ownerActor(db: DatabaseSync): ActorContext {
  return seedIdentityActor(db, { userId: 'owner-user', roleKey: 'owner' });
}
export function recoveryCustody() {
  return [
    {
      copyLabel: 'owner-safe-usb-a',
      storageClass: 'offline_usb' as const,
      custodianLabel: 'owner',
      separationAssertion: 'Stored in owner home safe, physically separated from shop backup media.',
    },
    {
      copyLabel: 'shop-lockbox-usb-b',
      storageClass: 'offline_usb' as const,
      custodianLabel: 'shop-lockbox',
      separationAssertion: 'Stored in shop lockbox, physically separated from owner home recovery copy.',
    },
  ];
}
export function registerProtectedKeys(db: DatabaseSync, owner: ActorContext) {
  const recoveryEpoch = registerBackupPublicKey(db, owner, {
    keyKind: 'recovery',
    publicKeyPem: recoveryKeys.publicKey,
    ownerDecisionRef: 'ADR-0019-BR-G4',
    custodyCopies: recoveryCustody(),
  });
  const signingEpoch = registerBackupPublicKey(db, owner, {
    keyKind: 'signing',
    publicKeyPem: signingKeys.publicKey,
    ownerDecisionRef: 'ADR-0019-BR-G18',
  });
  return { recoveryEpoch, signingEpoch };
}
export function catalogInput(catalogPath: string) {
  return {
    catalogPath,
    ownerControlled: true,
    writeProtected: true,
    offsiteOrSeparated: true,
    ownerDecisionRef: 'ADR-0019-BR-G18',
    ownerApproval: true as const,
  };
}

export interface ProtectedFixture {
  db: DatabaseSync;
  owner: ActorContext;
  dir: string;
  backupRoot: string;
  catalogPath: string;
  backup: BackupRecord;
  signer: BackupSigner;
  packagePath: string;
  signaturePath: string;
  signingEpochId: string;
}

export function createProtectedFixture(): ProtectedFixture {
  const db = openIdentityTestDb();
  const owner = ownerActor(db);
  const dir = tempRoot();
  const backupRoot = join(dir, 'backup');
  const catalogDir = join(dir, 'catalog');
  mkdirSync(backupRoot, { recursive: true });
  mkdirSync(catalogDir, { recursive: true });
  const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
  const { signingEpoch } = registerProtectedKeys(db, owner);
  configureBackupCatalog(db, owner, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  const backup = createProtectedBackup(db, owner, {
    backupRoot,
    kind: 'manual',
    appVersion: '0.1.0-test',
    signer,
  });
  return {
    db,
    owner,
    dir,
    backupRoot,
    catalogPath,
    backup,
    signer,
    packagePath: join(backupRoot, backup.installationId, `${backup.id}.ksbrpkg`),
    signaturePath: join(backupRoot, backup.installationId, `${backup.id}.sig`),
    signingEpochId: signingEpoch.id,
  };
}

export function closeProtectedFixture(fixture: Pick<ProtectedFixture, 'db' | 'dir'>): void {
  fixture.db.close();
  cleanupRoot(fixture.dir);
}
