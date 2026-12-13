import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateEm8AfterEm7, migrateThroughEm6, migrateThroughEm7, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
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

function dropMigrationEvidenceTriggers(db: DatabaseSync): void {
  db.exec(`
    DROP TRIGGER IF EXISTS exact_money_migration_reports_no_update;
    DROP TRIGGER IF EXISTS exact_money_migration_reports_no_delete;
    DROP TRIGGER IF EXISTS exact_money_migration_column_reports_no_update;
    DROP TRIGGER IF EXISTS exact_money_migration_column_reports_no_delete;
  `);
}

function createMigrationEvidenceTriggers(db: DatabaseSync): void {
  db.exec(`
    CREATE TRIGGER exact_money_migration_reports_no_update BEFORE UPDATE ON exact_money_migration_reports BEGIN
      SELECT RAISE(ABORT, 'exact-money migration reports immutable');
    END;
    CREATE TRIGGER exact_money_migration_reports_no_delete BEFORE DELETE ON exact_money_migration_reports BEGIN
      SELECT RAISE(ABORT, 'exact-money migration reports immutable');
    END;
    CREATE TRIGGER exact_money_migration_column_reports_no_update BEFORE UPDATE ON exact_money_migration_column_reports BEGIN
      SELECT RAISE(ABORT, 'exact-money migration column reports immutable');
    END;
    CREATE TRIGGER exact_money_migration_column_reports_no_delete BEFORE DELETE ON exact_money_migration_column_reports BEGIN
      SELECT RAISE(ABORT, 'exact-money migration column reports immutable');
    END;
  `);
}

function nextVerificationId(db: DatabaseSync): number {
  const row = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM backup_verifications').get() as { max_id: number };
  return Number(row.max_id) + 1;
}

function assertProtectedBackupRejected(db: DatabaseSync, operator: ReturnType<typeof protectedOperator>, pattern: RegExp, message: string): void {
  assert.throws(() => createProtectedBackup(db, operator.owner, {
    backupRoot: operator.backupRoot,
    kind: 'manual',
    appVersion: '0.1.0-test',
    signer: operator.signer,
  }), pattern, message);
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

test('protected backup rejects numeric-only exact-money lane stamps 901 through 905 as not lane verified', (t) => {
  const db = openIdentityTestDb();
  try {
    const operator = protectedOperator(db, t, 'backup-lane-matrix-owner');
    for (const schemaVersion of [901, 902, 903, 904, 905]) {
      db.exec(`PRAGMA user_version = ${schemaVersion}`);
      assertProtectedBackupRejected(db, operator, /schema_number_only/, `stamped schema ${schemaVersion} must not become a backup precondition`);
    }
  } finally {
    db.close();
  }
});


test('protected backup accepts databases that genuinely traverse every exact-money lane state', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    const operator = protectedOperator(db, t, 'backup-genuine-chain-owner');
    const version = () => Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);

    const em6 = migrateThroughEm6(db, 'backup-chain-install', 'backup-chain', nextVerificationId(db));
    assert.equal(version(), 901);
    createAndDrill(db, operator, 901);

    const em7 = migrateThroughEm7(db, 'backup-chain-install', 'backup-chain', nextVerificationId(db), em6.em6ReportHash);
    assert.equal(version(), 902);
    createAndDrill(db, operator, 902);

    const em8 = migrateEm8AfterEm7(db, 'backup-chain-install', 'backup-chain', nextVerificationId(db), em7.em7ReportHash);
    assert.equal(version(), 903);
    createAndDrill(db, operator, 903);

    runExactMoneyEm9CutoverMigration(db, { actor: 'em9-backup-test', process: 'node-test', em8ReportHash: em8.em8ReportHash });
    assert.equal(version(), 904);
    createAndDrill(db, operator, 904);

    const activation = activateEm9(db, 'backup-chain-install', 'backup-chain', nextVerificationId(db), em8.em8ReportHash);
    assert.equal(version(), 904);
    createAndDrill(db, operator, 904);

    runExactMoneyEm10RetirementMigration(db, { actor: 'em10-backup-test', process: 'node-test', em9ActivationReportHash: activation.checksum });
    assert.equal(version(), 905);
    createAndDrill(db, operator, 905);

    retireEm10(db, 'backup-chain-install', 'backup-chain', nextVerificationId(db), activation.checksum);
    assert.equal(version(), 905);
    createAndDrill(db, operator, 905);
  } finally {
    db.close();
  }
});


test('protected backup rejects a real lane chain when column-level migration evidence is incomplete', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm8(db, 'backup-evidence-install', 'backup-evidence', 780000);
    const operator = protectedOperator(db, t, 'backup-evidence-owner');
    dropMigrationEvidenceTriggers(db);
    const removed = db.prepare("DELETE FROM exact_money_migration_column_reports WHERE slice_id='em8' AND table_name='customer_credit_evaluations' AND column_name='proposed_financed_amount_minor'").run();
    assert.equal(removed.changes, 1);
    createMigrationEvidenceTriggers(db);
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'partially deleted EM-8 column evidence must not become a backup precondition');
  } finally {
    db.close();
  }
});


test('protected backup rejects tampered EM-6 report content even when valid-hex evidence triggers are restored', (t) => {
  const mutations = [
    ['report hash', (db: DatabaseSync) => {
      db.prepare("UPDATE exact_money_migration_reports SET report_hash=? WHERE slice_id='em6'").run('0'.repeat(64));
    }],
    ['report row count', (db: DatabaseSync) => {
      db.prepare("UPDATE exact_money_migration_reports SET row_count=row_count+1 WHERE slice_id='em6'").run();
    }],
    ['column arithmetic count', (db: DatabaseSync) => {
      db.prepare("UPDATE exact_money_migration_column_reports SET scanned_count=scanned_count+1 WHERE slice_id='em6' AND table_name='items' AND column_name='price'").run();
    }],
    ['column target hash', (db: DatabaseSync) => {
      db.prepare("UPDATE exact_money_migration_column_reports SET target_hash=? WHERE slice_id='em6' AND table_name='items' AND column_name='price'").run('f'.repeat(64));
    }],
    ['negative column count with balanced arithmetic', (db: DatabaseSync) => {
      db.prepare("UPDATE exact_money_migration_column_reports SET converted_count=-1, scanned_count=scanned_count-1 WHERE slice_id='em6' AND table_name='items' AND column_name='price'").run();
    }],
    ['non-integer column count with balanced arithmetic', (db: DatabaseSync) => {
      db.prepare("UPDATE exact_money_migration_column_reports SET converted_count=0.5, scanned_count=scanned_count-0.5 WHERE slice_id='em6' AND table_name='items' AND column_name='price'").run();
    }],
  ] as const;

  for (const [label, mutate] of mutations) {
    const db = new DatabaseSync(':memory:');
    try {
      buildExactMoneyPreMigrationFixture(db);
      migrateThroughEm6(db, `backup-tamper-${label}`, 'backup-tamper', 786000);
      const operator = protectedOperator(db, t, `backup-tamper-owner-${label.replaceAll(' ', '-')}`);
      dropMigrationEvidenceTriggers(db);
      mutate(db);
      createMigrationEvidenceTriggers(db);
      assertProtectedBackupRejected(db, operator, /not_lane_verified/, `tampered EM-6 ${label} must not become a backup precondition`);
    } finally {
      db.close();
    }
  }
});

test('EM-6 migration report and column evidence rows are immutable once committed', () => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm6(db, 'backup-immutable-install', 'backup-immutable', 786500);
    assert.throws(() => db.prepare("UPDATE exact_money_migration_reports SET row_count=row_count+1 WHERE slice_id='em6'").run(), /immutable/i);
    assert.throws(() => db.prepare("DELETE FROM exact_money_migration_reports WHERE slice_id='em6'").run(), /immutable/i);
    assert.throws(() => db.prepare("UPDATE exact_money_migration_column_reports SET target_hash=? WHERE slice_id='em6' AND table_name='items' AND column_name='price'").run('f'.repeat(64)), /immutable/i);
    assert.throws(() => db.prepare("DELETE FROM exact_money_migration_column_reports WHERE slice_id='em6' AND table_name='items' AND column_name='price'").run(), /immutable/i);
  } finally {
    db.close();
  }
});

test('protected backup rejects inert triggers that merely reuse immutable evidence trigger names', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm6(db, 'backup-inert-trigger-install', 'backup-inert-trigger', 786700);
    const operator = protectedOperator(db, t, 'backup-inert-trigger-owner');
    dropMigrationEvidenceTriggers(db);
    db.exec(`
      CREATE TRIGGER exact_money_migration_reports_no_update BEFORE UPDATE ON exact_money_migration_reports BEGIN SELECT 1; END;
      CREATE TRIGGER exact_money_migration_reports_no_delete BEFORE DELETE ON exact_money_migration_reports BEGIN SELECT 1; END;
      CREATE TRIGGER exact_money_migration_column_reports_no_update BEFORE UPDATE ON exact_money_migration_column_reports BEGIN SELECT 1; END;
      CREATE TRIGGER exact_money_migration_column_reports_no_delete BEFORE DELETE ON exact_money_migration_column_reports BEGIN SELECT 1; END;
    `);
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'inert triggers must not satisfy the immutable evidence contract');
  } finally {
    db.close();
  }
});

test('protected backup rejects conditional triggers that do not unconditionally protect evidence', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm6(db, 'backup-conditional-trigger-install', 'backup-conditional-trigger', 786650);
    const operator = protectedOperator(db, t, 'backup-conditional-trigger-owner');
    dropMigrationEvidenceTriggers(db);
    db.exec(`
      CREATE TRIGGER exact_money_migration_reports_no_update BEFORE UPDATE ON exact_money_migration_reports WHEN NEW.slice_id <> 'em6' BEGIN
        SELECT RAISE(ABORT, 'exact-money migration reports immutable');
      END;
      CREATE TRIGGER exact_money_migration_reports_no_delete BEFORE DELETE ON exact_money_migration_reports BEGIN
        SELECT RAISE(ABORT, 'exact-money migration reports immutable');
      END;
      CREATE TRIGGER exact_money_migration_column_reports_no_update BEFORE UPDATE ON exact_money_migration_column_reports BEGIN
        SELECT RAISE(ABORT, 'exact-money migration column reports immutable');
      END;
      CREATE TRIGGER exact_money_migration_column_reports_no_delete BEFORE DELETE ON exact_money_migration_column_reports BEGIN
        SELECT RAISE(ABORT, 'exact-money migration column reports immutable');
      END;
    `);
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'conditional evidence triggers must not satisfy the immutable evidence contract');
  } finally {
    db.close();
  }
});

test('protected backup rejects a genuine lane prefix that is numerically stamped into a future lane', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm8(db, 'backup-forward-install', 'backup-forward', 781000);
    const operator = protectedOperator(db, t, 'backup-forward-owner');
    db.exec('PRAGMA user_version = 904');
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'EM-8 evidence stamped as 904 must not satisfy the EM-9 backup lane');
  } finally {
    db.close();
  }
});

test('protected backup rejects an active cutover marker that is not chained to its immutable report', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'backup-marker-install', 'backup-marker', 782000);
    const activation = activateEm9(db, 'backup-marker-install', 'backup-marker', 782003, chain.em8ReportHash);
    assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 904);
    const operator = protectedOperator(db, t, 'backup-marker-owner');
    const changed = db.prepare('UPDATE exact_money_cutover_states SET activation_report_hash=? WHERE authority_key=?').run('0'.repeat(64), 'operational_exact_money');
    assert.equal(changed.changes, 1);
    assert.notEqual(activation.checksum, '0'.repeat(64));
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'a cutover marker disconnected from its immutable report must not become a backup precondition');
  } finally {
    db.close();
  }
});


test('protected backup rejects a dual-write lane when the exact stock projection is missing', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm8(db, 'backup-shape-install', 'backup-shape', 783000);
    const operator = protectedOperator(db, t, 'backup-shape-owner');
    db.exec('DROP VIEW movement_stock_exact');
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'a dual-write lane missing its exact projection must not become a backup precondition');
  } finally {
    db.close();
  }
});


test('protected backup rejects an EM-7 report missing its payment-channel policy hash', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    migrateThroughEm8(db, 'backup-policy-install', 'backup-policy', 784000);
    const operator = protectedOperator(db, t, 'backup-policy-owner');
    dropMigrationEvidenceTriggers(db);
    const changed = db.prepare("UPDATE exact_money_migration_reports SET payment_channel_policy_hash=NULL WHERE slice_id='em7'").run();
    assert.equal(changed.changes, 1);
    createMigrationEvidenceTriggers(db);
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'EM-7 report without payment-channel policy evidence must not become a backup precondition');
  } finally {
    db.close();
  }
});


test('protected backup classifies malformed lane evidence tables instead of throwing raw sqlite errors', (t) => {
  const db = openIdentityTestDb();
  try {
    const operator = protectedOperator(db, t, 'backup-malformed-owner');
    db.exec('CREATE TABLE exact_money_migration_reports(slice_id TEXT PRIMARY KEY)');
    db.exec('PRAGMA user_version = 901');
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'malformed lane evidence must be classified rather than trusted or crashing backup validation');
  } finally {
    db.close();
  }
});


test('protected backup rejects extra immutable activation reports outside the authority marker chain', (t) => {
  const db = new DatabaseSync(':memory:');
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'backup-extra-report-install', 'backup-extra-report', 785000);
    activateEm9(db, 'backup-extra-report-install', 'backup-extra-report', 785003, chain.em8ReportHash);
    const operator = protectedOperator(db, t, 'backup-extra-report-owner');
    db.prepare(`INSERT INTO exact_money_em9_activation_reports(report_hash,em8_report_hash,writer_matrix_hash,precondition_evidence_hash,actor,process)
      SELECT ?, em8_report_hash, writer_matrix_hash, precondition_evidence_hash, actor, process FROM exact_money_em9_activation_reports LIMIT 1`).run('f'.repeat(64));
    assertProtectedBackupRejected(db, operator, /not_lane_verified/, 'extra activation evidence outside the marker chain must not be accepted as coherent lane state');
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
