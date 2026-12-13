import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildExactMoneyPreMigrationFixture, createExactMoneyFixtureDatabaseFile } from './helpers/exact-money-pre-migration-fixture.ts';
import { writePassingExactMoneyDrillEvidence } from './helpers/exact-money-drill-evidence.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { generateExactMoneyOperatorEvidence, isExactMoneyProductionGeneratedArtifact, assertExactMoneyProductionEvidenceProvenance } from '../src/db/exact-money-operator-entrypoint.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration } from '../src/db/exact-money-credit-policy-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, isExactMoneyEm10RetirementComplete, runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
import { validateExactMoneyExecutionArtifacts } from '../src/db/exact-money-precondition-artifacts.ts';
import { validateExactMoneyCanonicalPreconditions } from '../src/db/exact-money-em8-precondition-artifacts.ts';
import { applicationVersion } from '../src/lib/app-meta.ts';

const ownerActor = {
  userId: 'em0-owner', username: 'em0-owner', displayName: 'EM0 Fixture Owner', sessionId: 'em0-rehearsal-session',
  deviceId: 'em0-device', deviceType: 'backoffice' as const, locationId: null, roles: ['owner'], isRemote: false,
  authVersion: 1, credentialKind: 'password' as const,
};

class LogicalClock {
  private current: number;
  constructor(start: number) { this.current = start; }
  now(): number { return this.current; }
  advance(milliseconds: number): void { this.current += milliseconds; }
}

function windowNow(id: string) {
  const now = Date.now();
  return { id, startedAt: new Date(now - 15 * 60_000).toISOString(), endsAt: new Date(now + 3 * 60 * 60_000).toISOString() };
}

function createOperatorFixtureDatabaseFile(path: string, options: { wal?: boolean } = {}) {
  createExactMoneyFixtureDatabaseFile(path);
  const db = new DatabaseSync(path);
  try {
    db.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run('operator-test-installation');
    if (options.wal) db.exec('PRAGMA journal_mode=WAL');
  } finally {
    db.close();
  }
}

function drillPaths(root: string, binding: { installationId: string; schemaVersion: number; backupId: string; executionWindow: ReturnType<typeof windowNow> }) {
  mkdirSync(root, { recursive: true });
  return writePassingExactMoneyDrillEvidence(root, {
    installationId: binding.installationId,
    schemaVersion: binding.schemaVersion,
    appVersion: applicationVersion(),
    backupId: binding.backupId,
    executionWindow: binding.executionWindow,
  }, new Date().toISOString()).drillPaths;
}

test('production operator generator performs observations and emits canonical evidence accepted by EM-7 core validator', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-entrypoint-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath, { wal: true });
    {
      const setup = new DatabaseSync(dbPath);
      setup.exec('PRAGMA user_version=901');
      setup.close();
    }
    const executionWindow = windowNow('em7-production-window');
    const result = generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em7',
      artifactRoot: join(dir, 'artifacts-em7'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow,
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-em7' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    });
    const db = new DatabaseSync(dbPath);
    try {
      const backup = db.prepare('SELECT created_at FROM backup_inventory WHERE id=?').get(result.evidence.verifiedBackupId) as { created_at: string };
      const drill = db.prepare('SELECT verified_at FROM backup_verifications WHERE id=? AND backup_id=?').get(result.evidence.restoreDrillVerificationId, result.evidence.verifiedBackupId) as { verified_at: string };
      const validated = validateExactMoneyExecutionArtifacts(db, {
        actor: ownerActor.userId,
        process: 'exact-money-operator-entrypoint-test',
        installationId: result.installationId,
        schemaVersion: 901,
        appVersion: applicationVersion(),
        backupId: result.evidence.verifiedBackupId,
        backupCreatedAt: backup.created_at,
        restoreDrillVerificationId: result.evidence.restoreDrillVerificationId,
        drillVerifiedAt: drill.verified_at,
        executionWindow,
        artifacts: result.evidence.artifacts,
        em6ReportHash: '0'.repeat(64),
      });
      assert.match(validated.preconditionEvidenceHash, /^[a-f0-9]{64}$/);
      const semantic = JSON.parse(readFileSync(result.evidence.artifacts.semanticSnapshot.path, 'utf8')) as Record<string, unknown>;
      assert.equal((semantic.generator as Record<string, unknown>).id, 'exact-money-operator-entrypoint');
      assert.equal((semantic.generator as Record<string, unknown>).production, true);
      assert.equal(isExactMoneyProductionGeneratedArtifact(result.evidence.artifacts.semanticSnapshot.path), true);
      assertExactMoneyProductionEvidenceProvenance(result.evidence.artifacts);
      const testGenerated = seedEm7CanonicalExecutionEvidence(db, [], result.installationId, 'em7-test', 'node-test', 'test-helper-backup', 987, 901);
      try {
        assert.equal(isExactMoneyProductionGeneratedArtifact(testGenerated.evidence.artifacts.semanticSnapshot.path), false);
      } finally {
        testGenerated.cleanup();
      }
      assert.match(String((semantic.generator as Record<string, unknown>).boundary), /release gate MUST call assertExactMoneyProductionEvidenceProvenance/i);
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production generator fails closed when another SQLite writer holds the database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-writer-gate-'));
  const dbPath = join(dir, 'production.sqlite');
  const writer = new DatabaseSync(dbPath);
  try {
    buildExactMoneyPreMigrationFixture(writer);
    writer.prepare('INSERT INTO installation_identity(id,installation_id) VALUES (1,?)').run('operator-test-installation');
    writer.exec('PRAGMA user_version=901');
    writer.exec('BEGIN IMMEDIATE');
    assert.throws(() => generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em7',
      artifactRoot: join(dir, 'artifacts'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('busy-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-busy' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    }), /writer|busy|lock/i);
  } finally {
    if (writer.isTransaction) writer.exec('ROLLBACK');
    writer.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('file-backed production evidence drives EM-7 through EM-10 validators and migration consumers unmodified', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-canonical-'));
  const dbPath = join(dir, 'production.sqlite');
  const H = (hex: string) => hex.repeat(64 / hex.length);
  const withDb = <T>(work: (db: DatabaseSync) => T): T => {
    const handle = openDurableKasirDatabase(dbPath);
    try {
      return work(handle.db);
    } finally {
      handle.close();
    }
  };
  const generate = (slice: 'em6' | 'em7' | 'em8' | 'em9' | 'em10') => {
    const executionWindow = windowNow(`${slice}-production-window`);
    return generateExactMoneyOperatorEvidence({
      dbPath,
      slice,
      artifactRoot: join(dir, `artifacts-${slice}`),
      backupRoot: join(dir, `backups-${slice}`),
      scratchRoot: join(dir, `scratch-${slice}`),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow,
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: `owner-r7-03-${slice}` },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
      drillArtifacts: slice === 'em9' || slice === 'em10' ? (binding) => drillPaths(join(dir, `drill-seed-${slice}`), {
        installationId: binding.installationId,
        schemaVersion: binding.schemaVersion,
        backupId: binding.backupId,
        executionWindow,
      }) : undefined,
    });
  };
  try {
    createOperatorFixtureDatabaseFile(dbPath);

    const em6Evidence = generate('em6');
    const em6ReportHash = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em6Evidence.evidence.artifacts);
      runExactMoneyEm6Migration(db, {
        actor: 'em6-production', process: 'exact-money-operator-entrypoint-test', preconditions: em6Evidence.em6Preconditions as never,
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string }).report_hash);
    });

    const em7Evidence = generate('em7');
    const em7ReportHash = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em7Evidence.evidence.artifacts);
      runExactMoneyEm7Migration(db, {
        actor: ownerActor.userId,
        process: 'exact-money-operator-entrypoint-test',
        preconditions: { ...em7Evidence.evidence, em6ReportHash },
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string }).report_hash);
    });

    const em8Evidence = generate('em8');
    const pendingExport = JSON.parse(readFileSync(em8Evidence.evidence.artifacts.pendingApprovalsExport.path, 'utf8')) as { body: { rows: Array<{ status?: string }> } };
    assert.equal(pendingExport.body.rows.length > 0, true);
    assert.equal(pendingExport.body.rows.every((row) => row.status === 'pending'), true);
    const em8ReportHash = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em8Evidence.evidence.artifacts);
      runExactMoneyEm8Migration(db, {
        actor: ownerActor.userId,
        process: 'exact-money-operator-entrypoint-test',
        preconditions: { ...em8Evidence.evidence, em7ReportHash },
        policyMappings: [
          { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: H('8'), approvalReference: 'owner-d4-1' },
          { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: H('9'), approvalReference: 'owner-d4-2' },
        ],
        approvalTransitions: [{ approvalId: 'em0-approval-pending', disposition: 'expire' as const, certificationHash: H('aa') }],
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em8'").get() as { report_hash: string }).report_hash);
    });

    withDb((db) => {
      runExactMoneyEm9CutoverMigration(db, { actor: 'em9-production', process: 'exact-money-operator-entrypoint-test', em8ReportHash });
    });
    const em9Evidence = generate('em9');
    const em9Activation = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em9Evidence.evidence.artifacts);
      return activateExactMoneyAuthority(db, {
      actor: ownerActor.userId,
      process: 'exact-money-operator-entrypoint-test',
      preconditions: { ...em9Evidence.evidence, em8ReportHash },
      });
    });

    withDb((db) => {
      runExactMoneyEm10RetirementMigration(db, { actor: 'em10-production', process: 'exact-money-operator-entrypoint-test', em9ActivationReportHash: em9Activation.checksum });
    });
    const em10Evidence = generate('em10');
    withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em10Evidence.evidence.artifacts);
      executeExactMoneyEm10Retirement(db, {
        actor: ownerActor.userId,
        process: 'exact-money-operator-entrypoint-test',
        preconditions: { ...em10Evidence.evidence, em9ActivationReportHash: em9Activation.checksum },
      });
      assert.equal(isExactMoneyEm10RetirementComplete(db), true);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production generator requires the migration actor to be an active owner', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-nonowner-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    {
      const setup = new DatabaseSync(dbPath);
      const role = setup.prepare("SELECT id FROM auth_roles WHERE key='cashier'").get() as { id: string } | undefined;
      if (role) {
        setup.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
          VALUES ('em0-cashier','em0-cashier','EM0 Fixture Cashier','active','fixture-verifier','all',1)`).run();
        setup.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run('em0-cashier', role.id, 'em0-owner');
        setup.prepare(`INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by)
          VALUES ('em0-cashier-device','EM0 cashier device','counter',NULL,'active','fixture-secret','em0-owner')`).run();
        setup.prepare(`INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at)
          VALUES ('em0-cashier-session','em0-cashier','em0-cashier-device','em0-cashier-token','em0-cashier-csrf',1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')`).run();
      }
      setup.close();
    }
    const cashierActor = { ...ownerActor, userId: 'em0-cashier', username: 'em0-cashier', displayName: 'EM0 Fixture Cashier', sessionId: 'em0-cashier-session', deviceId: 'em0-cashier-device', deviceType: 'counter' as const, roles: ['cashier'] };
    assert.throws(() => generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em6',
      artifactRoot: join(dir, 'artifacts'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: cashierActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('nonowner-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-nonowner' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    }), /owner/i);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production provenance gate rejects byte-valid artifacts without generator provenance', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-provenance-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    {
      const setup = new DatabaseSync(dbPath);
      setup.exec('PRAGMA user_version=901');
      setup.close();
    }
    const result = generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em7',
      artifactRoot: join(dir, 'artifacts'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('provenance-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-provenance' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    });
    const forgedPath = join(dir, 'forged-semantic.json');
    const parsed = JSON.parse(readFileSync(result.evidence.artifacts.semanticSnapshot.path, 'utf8')) as Record<string, unknown>;
    delete parsed.generator;
    writeFileSync(forgedPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
    const forgedArtifacts = { ...result.evidence.artifacts, semanticSnapshot: { path: forgedPath, sha256: result.evidence.artifacts.semanticSnapshot.sha256 } };
    assert.equal(isExactMoneyProductionGeneratedArtifact(forgedPath), false);
    assert.throws(() => assertExactMoneyProductionEvidenceProvenance(forgedArtifacts), /production generator provenance/i);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production drill command receives post-backup binding and produces EM-9 evidence', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-drill-command-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    {
      const setup = new DatabaseSync(dbPath);
      setup.exec('PRAGMA user_version=904');
      setup.close();
    }
    const commandPath = join(dir, 'drill-producer.mjs');
    const helperUrl = pathToFileURL(join(process.cwd(), 'tests/helpers/exact-money-drill-evidence.ts')).href;
    writeFileSync(commandPath, `import { mkdirSync } from 'node:fs';\nimport { writePassingExactMoneyDrillEvidence } from ${JSON.stringify(helperUrl)};\nconst args=process.argv.slice(2);const value=(key)=>args[args.indexOf(key)+1];const root=value('--artifact-root');mkdirSync(root,{recursive:true});writePassingExactMoneyDrillEvidence(root,{installationId:value('--installation-id'),schemaVersion:Number(value('--schema-version')),appVersion:value('--app-version'),backupId:value('--backup-id'),executionWindow:{id:value('--window-id'),startedAt:value('--window-started-at'),endsAt:value('--window-ends-at')}},new Date().toISOString());\n`, 'utf8');
    const result = generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em9',
      artifactRoot: join(dir, 'artifacts'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('drill-command-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-drill-command' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
      drillCommand: commandPath,
    });
    assertExactMoneyProductionEvidenceProvenance(result.evidence.artifacts);
    const drillReference = result.evidence.artifacts.drillEvidenceBundle;
    assert.ok(drillReference);
    assert.equal(existsSync(drillReference.path), true);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production generator fails closed instead of manufacturing installation identity', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-no-installation-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createExactMoneyFixtureDatabaseFile(dbPath);
    assert.throws(() => generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em6',
      artifactRoot: join(dir, 'artifacts'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('missing-installation-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-missing-installation' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    }), /installation identity/i);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production generator removes uncommitted artifact files when drill evidence validation fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-drill-failure-'));
  const dbPath = join(dir, 'production.sqlite');
  const artifactRoot = join(dir, 'artifacts');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    {
      const setup = new DatabaseSync(dbPath);
      setup.exec('PRAGMA user_version=904');
      setup.close();
    }
    assert.throws(() => generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em9',
      artifactRoot,
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('missing-drill-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-missing-drill' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
      drillArtifacts: {
        restore: join(dir, 'missing-restore.json'),
        powerLoss: join(dir, 'missing-power.json'),
        continuity: join(dir, 'missing-continuity.json'),
        rollback: join(dir, 'missing-rollback.json'),
      },
    }), /drill|artifact|read/i);
    assert.equal(existsSync(join(artifactRoot, 'semantic_snapshot.json')), false);
    assert.equal(existsSync(join(artifactRoot, 'maintenance_window_attestation.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('EM-6 migration accepts operator-generated production precondition hashes on a real database file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-em6-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    const result = generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em6',
      artifactRoot: join(dir, 'artifacts-em6'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('em6-production-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-em6' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    });
    const db = new DatabaseSync(dbPath);
    try {
      runExactMoneyEm6Migration(db, {
        actor: 'em6-production',
        process: 'exact-money-operator-entrypoint-test',
        preconditions: result.em6Preconditions as never,
      });
      assert.equal(Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version), 901);
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});


test('packaged production migration entrypoint enforces provenance before executing EM-6', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-production-migration-entrypoint-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    const runnerPath = join(process.cwd(), 'src', 'db', 'exact-money-production-migration.ts');
    const runRunner = () => spawnSync(process.execPath, [
      runnerPath,
      '--step', 'em6-migrate',
      '--db', dbPath,
      '--artifact-root', join(dir, 'artifacts-em6'),
    ], { encoding: 'utf8' });
    const evidence = generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em6',
      artifactRoot: join(dir, 'artifacts-em6'),
      backupRoot: join(dir, 'backups-em6'),
      scratchRoot: join(dir, 'scratch-em6'),
      actor: ownerActor,
      process: 'exact-money-operator-entrypoint-test',
      executionWindow: windowNow('production-entrypoint-em6'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r8-03-entrypoint' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    });
    const version = () => {
      const db = new DatabaseSync(dbPath);
      try { return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version); }
      finally { db.close(); }
    };
    assert.equal(version(), 23);

    const semanticPath = evidence.evidence.artifacts.semanticSnapshot.path;
    const originalBytes = readFileSync(semanticPath, 'utf8');
    assert.match(String((JSON.parse(originalBytes) as { generator?: { boundary?: unknown } }).generator?.boundary), /anti-test-helper.*not anti-forgery|not anti-forgery.*anti-test-helper/i);
    const stripped = JSON.parse(originalBytes) as Record<string, unknown>;
    delete stripped.generator;
    writeFileSync(semanticPath, `${JSON.stringify(stripped, null, 2)}\n`, 'utf8');
    const rejected = runRunner();
    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /production generator provenance/i);
    assert.equal(version(), 23, 'rejected evidence must stop before any migration DDL');

    writeFileSync(semanticPath, originalBytes, 'utf8');
    const accepted = runRunner();
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
    assert.match(accepted.stdout, /"step": "em6-migrate"/);
    assert.equal(version(), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});
