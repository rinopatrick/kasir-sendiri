import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { catalogInput, recoveryKeys, registerProtectedKeys, signingKeys } from './helpers/backup-protected-fixture.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer, type BackupSigner } from '../src/backup/signing.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../src/backup/restore-drill.ts';
import { parseBackupManifestV2 } from '../src/backup/manifest.ts';
import type { ActorContext } from '../src/identity/types.ts';

function tempDir(t: test.TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-backup-lane-schema-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

function protectedOperator(db: DatabaseSync, t: test.TestContext, userId: string): {
  owner: ActorContext;
  backupRoot: string;
  catalogPath: string;
  scratchRoot: string;
  signer: BackupSigner;
} {
  const owner = seedIdentityActor(db, { userId, roleKey: 'owner' });
  const dir = tempDir(t);
  const backupRoot = join(dir, 'backup');
  const scratchRoot = join(dir, 'scratch');
  const catalogPath = join(dir, 'catalog', 'backup-catalog.jsonl');
  mkdirSync(join(dir, 'catalog'), { recursive: true });
  const { signingEpoch } = registerProtectedKeys(db, owner);
  configureBackupCatalog(db, owner, catalogInput(catalogPath));
  const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });
  return { owner, backupRoot, catalogPath, scratchRoot, signer };
}

function createAndDrill(db: DatabaseSync, operator: ReturnType<typeof protectedOperator>, expectedSchemaVersion: number): void {
  const backup = createProtectedBackup(db, operator.owner, {
    backupRoot: operator.backupRoot,
    kind: 'manual',
    appVersion: '0.1.0-test',
    signer: operator.signer,
  });
  assert.equal(backup.schemaVersion, expectedSchemaVersion);
  assert.equal(parseBackupManifestV2(backup.manifestJson).schemaVersion, expectedSchemaVersion);

  const drill = runProtectedRestoreDrill(db, operator.owner, backup.id, {
    scratchRoot: operator.scratchRoot,
    appVersion: '0.1.0-test',
    catalogPath: operator.catalogPath,
    signer: operator.signer,
    ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
    runNegativeTamperCase: true,
  });
  assert.equal(drill.schemaCompatibilityResult, 'pass');
  assert.equal(drill.status, 'pass', drill.failureReason ?? 'protected drill failed');
  const verification = db.prepare("SELECT schema_version FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' ORDER BY id DESC LIMIT 1").get(backup.id) as { schema_version: number };
  assert.equal(verification.schema_version, expectedSchemaVersion);
}

test('protected backup verify and restore drill are lane-schema aware at EM-9 cutover schema 904', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'backup-lane-install', 'backup-lane', 7400);
    runExactMoneyEm9CutoverMigration(db, { actor: 'em9-backup-test', process: 'node-test', em8ReportHash: chain.em8ReportHash });
    assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 904);
    createAndDrill(db, protectedOperator(db, t, 'backup-lane-owner'), 904);
  } finally {
    db.close();
  }
});

test('protected backup verify and restore drill preserve every exact-money lane schema number 901 through 905', (t) => {
  const db = openIdentityTestDb();
  try {
    const operator = protectedOperator(db, t, 'backup-lane-matrix-owner');
    for (const schemaVersion of [901, 902, 903, 904, 905]) {
      db.exec(`PRAGMA user_version = ${schemaVersion}`);
      createAndDrill(db, operator, schemaVersion);
    }
  } finally {
    db.close();
  }
});

test('protected backup refuses unsupported schema numbers instead of mislabeling them as lane aware', (t) => {
  const db = openIdentityTestDb();
  try {
    const operator = protectedOperator(db, t, 'backup-unsupported-owner');
    db.exec('PRAGMA user_version = 906');
    assert.throws(() => createProtectedBackup(db, operator.owner, {
      backupRoot: operator.backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer: operator.signer,
    }), /unsupported|schema/i);
  } finally {
    db.close();
  }
});

test('protected backup verify and restore drill are lane-schema aware at final retired EM-10 schema 905', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'backup-final-install', 'backup-final', 7600);
    const activation = activateEm9(db, 'backup-final-install', 'backup-final', 7603, chain.em8ReportHash);
    retireEm10(db, 'backup-final-install', 'backup-final', 7604, activation.checksum);
    assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 905);
    createAndDrill(db, protectedOperator(db, t, 'backup-final-owner'), 905);
  } finally {
    db.close();
  }
});
