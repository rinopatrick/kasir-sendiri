import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { migrateThroughEm8 } from './helpers/exact-money-chain.ts';
import { runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { seedIdentityActor } from './helpers/identity-actor-context.ts';
import { catalogInput, recoveryKeys, registerProtectedKeys, signingKeys } from './helpers/backup-protected-fixture.ts';
import { configureBackupCatalog } from '../src/backup/catalog.ts';
import { createEd25519Signer } from '../src/backup/signing.ts';
import { createProtectedBackup } from '../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../src/backup/restore-drill.ts';
import { parseBackupManifestV2 } from '../src/backup/manifest.ts';

function tempDir(t: test.TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-backup-lane-schema-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

test('protected backup verify and restore drill are lane-schema aware at EM-9 cutover schema 904', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'backup-lane-install', 'backup-lane', 7400);
    runExactMoneyEm9CutoverMigration(db, { actor: 'em9-backup-test', process: 'node-test', em8ReportHash: chain.em8ReportHash });
    assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 904);

    const owner = seedIdentityActor(db, { userId: 'backup-lane-owner', roleKey: 'owner' });
    const dir = tempDir(t);
    const backupRoot = join(dir, 'backup');
    const catalogPath = join(dir, 'catalog', 'backup-catalog.jsonl');
    mkdirSync(join(dir, 'catalog'), { recursive: true });
    const { signingEpoch } = registerProtectedKeys(db, owner);
    configureBackupCatalog(db, owner, catalogInput(catalogPath));
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });

    const backup = createProtectedBackup(db, owner, {
      backupRoot,
      kind: 'manual',
      appVersion: '0.1.0-test',
      signer,
    });
    assert.equal(backup.schemaVersion, 904);
    assert.equal(parseBackupManifestV2(backup.manifestJson).schemaVersion, 904);

    const drill = runProtectedRestoreDrill(db, owner, backup.id, {
      scratchRoot: join(dir, 'scratch'),
      appVersion: '0.1.0-test',
      catalogPath,
      signer,
      ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
      runNegativeTamperCase: true,
    });
    assert.equal(drill.schemaCompatibilityResult, 'pass');
    assert.equal(drill.status, 'pass', drill.failureReason ?? 'protected drill failed');
    const verification = db.prepare("SELECT schema_version FROM backup_verifications WHERE backup_id=? AND verification_kind='restore_file_drill' ORDER BY id DESC LIMIT 1").get(backup.id) as { schema_version: number };
    assert.equal(verification.schema_version, 904);
  } finally {
    db.close();
  }
});
