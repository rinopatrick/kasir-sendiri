import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildExactMoneyPreMigrationFixture, createExactMoneyFixtureDatabaseFile } from './helpers/exact-money-pre-migration-fixture.ts';
import { writePassingExactMoneyDrillEvidence } from './helpers/exact-money-drill-evidence.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { generateExactMoneyOperatorEvidence, isExactMoneyProductionGeneratedArtifact } from '../src/db/exact-money-operator-entrypoint.ts';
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
      const testGenerated = seedEm7CanonicalExecutionEvidence(db, [], result.installationId, 'em7-test', 'node-test', 'test-helper-backup', 987, 901);
      try {
        assert.equal(isExactMoneyProductionGeneratedArtifact(testGenerated.evidence.artifacts.semanticSnapshot.path), false);
      } finally {
        testGenerated.cleanup();
      }
      assert.match(String((semantic.generator as Record<string, unknown>).boundary), /precondition consumer must enforce/i);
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
    const db = new DatabaseSync(dbPath);
    try {
      return work(db);
    } finally {
      db.close();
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
      runExactMoneyEm6Migration(db, {
        actor: 'em6-production', process: 'exact-money-operator-entrypoint-test', preconditions: em6Evidence.em6Preconditions as never,
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string }).report_hash);
    });

    const em7Evidence = generate('em7');
    const em7ReportHash = withDb((db) => {
      runExactMoneyEm7Migration(db, {
        actor: ownerActor.userId,
        process: 'exact-money-operator-entrypoint-test',
        preconditions: { ...em7Evidence.evidence, em6ReportHash },
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string }).report_hash);
    });

    const em8Evidence = generate('em8');
    const em8ReportHash = withDb((db) => {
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
    const em9Activation = withDb((db) => activateExactMoneyAuthority(db, {
      actor: ownerActor.userId,
      process: 'exact-money-operator-entrypoint-test',
      preconditions: { ...em9Evidence.evidence, em8ReportHash },
    }));

    withDb((db) => {
      runExactMoneyEm10RetirementMigration(db, { actor: 'em10-production', process: 'exact-money-operator-entrypoint-test', em9ActivationReportHash: em9Activation.checksum });
    });
    const em10Evidence = generate('em10');
    withDb((db) => {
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
