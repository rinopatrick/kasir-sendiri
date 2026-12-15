import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildExactMoneyPreMigrationFixture, createExactMoneyFixtureDatabaseFile } from './helpers/exact-money-pre-migration-fixture.ts';
import { writePassingExactMoneyDrillEvidence } from './helpers/exact-money-drill-evidence.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { generateExactMoneyOperatorEvidence, isExactMoneyProductionGeneratedArtifact, assertExactMoneyProductionEvidenceProvenance, type ExactMoneyOperatorSlice } from '../src/db/exact-money-operator-entrypoint.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { runExactMoneyEm8Migration } from '../src/db/exact-money-credit-policy-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, isExactMoneyEm10RetirementComplete, runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
import { validateExactMoneyExecutionArtifacts } from '../src/db/exact-money-precondition-artifacts.ts';
import { validateExactMoneyCanonicalPreconditions } from '../src/db/exact-money-em8-precondition-artifacts.ts';
import { applicationVersion } from '../src/lib/app-meta.ts';
import { exactMoneyEvidenceSigner, exactMoneyEvidenceSigningFingerprint, registerExactMoneyEvidenceSigningKey } from './helpers/exact-money-signing.ts';
import { writeAuditEvent } from '../src/identity/audit.ts';

const ownerActor = {
  userId: 'em0-owner', username: 'em0-owner', displayName: 'EM0 Fixture Owner', sessionId: 'em0-rehearsal-session',
  deviceId: 'em0-device', deviceType: 'backoffice' as const, locationId: null, roles: ['owner'], isRemote: false,
  authVersion: 1, credentialKind: 'password' as const,
};

class LogicalClock {
  private current: number;
  constructor(start: number) { this.current = start; }
  now(): number { return this.current; }
  monotonicNow(): number { return this.current; }
  advance(milliseconds: number): void { this.current += milliseconds; }
}

class WallRegressionClock {
  private wallNow: number;
  private monotonic: number;
  private readonly regressionMilliseconds: number;
  constructor(start: number, regressionMilliseconds: number) {
    this.wallNow = start;
    this.monotonic = start;
    this.regressionMilliseconds = regressionMilliseconds;
  }
  now(): number { return this.wallNow; }
  monotonicNow(): number { return this.monotonic; }
  advance(milliseconds: number): void {
    this.monotonic += milliseconds;
    this.wallNow += milliseconds - this.regressionMilliseconds;
  }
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
    registerExactMoneyEvidenceSigningKey(db);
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

function schemaVersionOf(dbPath: string): number {
  const db = new DatabaseSync(dbPath);
  try {
    return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  } finally {
    db.close();
  }
}

function em10EvidencePlaceholderHashes(): Record<string, string> {
  return Object.fromEntries(Array.from({ length: 25 }, (_, index) => [`artifact${String(index).padStart(2, '0')}`, String((index % 9) + 1).repeat(64)]));
}

function withProductionDatabase<T>(dbPath: string, work: (db: DatabaseSync) => T): T {
  const handle = openDurableKasirDatabase(dbPath);
  try {
    return work(handle.db);
  } finally {
    handle.close();
  }
}

function generateControlBoundaryEvidence(dbPath: string, dir: string, slice: ExactMoneyOperatorSlice) {
  const executionWindow = windowNow(`control-boundary-${slice}-window`);
  return generateExactMoneyOperatorEvidence({
    dbPath,
    slice,
    artifactRoot: join(dir, `artifacts-${slice}`),
    backupRoot: join(dir, `backups-${slice}`),
    scratchRoot: join(dir, `scratch-${slice}`),
    actor: ownerActor,
    process: 'exact-money-operator-cli',
    executionWindow,
    ownerApproval: { approvedBy: ownerActor.userId, decisionRef: `owner-control-boundary-${slice}` },
    evidenceSigner: exactMoneyEvidenceSigner(),
    clock: new LogicalClock(Date.now() - 10 * 60_000),
    drillArtifacts: slice === 'em9' || slice === 'em10' ? (binding) => drillPaths(join(dir, `drill-seed-${slice}`), {
      installationId: binding.installationId,
      schemaVersion: binding.schemaVersion,
      backupId: binding.backupId,
      executionWindow,
    }) : undefined,
  });
}

function prepareEm9ControlSeed(dir: string): { dbPath: string; artifactRoot: string; em8ReportHash: string } {
  const dbPath = join(dir, 'production.sqlite');
  createOperatorFixtureDatabaseFile(dbPath);
  const em6Evidence = generateControlBoundaryEvidence(dbPath, dir, 'em6');
  const em6ReportHash = withProductionDatabase(dbPath, (db) => runExactMoneyEm6Migration(db, {
    actor: ownerActor.userId,
    process: 'exact-money-production-migration-cli',
    preconditions: em6Evidence.evidence,
  }).checksum);
  const em7Evidence = generateControlBoundaryEvidence(dbPath, dir, 'em7');
  const em7ReportHash = withProductionDatabase(dbPath, (db) => runExactMoneyEm7Migration(db, {
    actor: ownerActor.userId,
    process: 'exact-money-production-migration-cli',
    preconditions: { ...em7Evidence.evidence, em6ReportHash },
  }).checksum);
  const em8Evidence = generateControlBoundaryEvidence(dbPath, dir, 'em8');
  const hash = (letter: string) => letter.repeat(64);
  const em8ReportHash = withProductionDatabase(dbPath, (db) => runExactMoneyEm8Migration(db, {
    actor: ownerActor.userId,
    process: 'exact-money-production-migration-cli',
    preconditions: { ...em8Evidence.evidence, em7ReportHash },
    policyMappings: [
      { ruleId: 'em0-auth-rule-approval', legacyText: '1000000', legacyInterpretation: 'digit preservation scale-2 sen', exactMinorValue: '1000000', actor: 'owner-certifier', evidenceHash: hash('8'), approvalReference: 'owner-d4-1' },
      { ruleId: 'em0-auth-rule-deny', legacyText: '5000000', legacyInterpretation: 'manual whole-rupiah to scale-2 mapping', exactMinorValue: '500000000', actor: 'owner-certifier', evidenceHash: hash('9'), approvalReference: 'owner-d4-2' },
    ],
    approvalTransitions: [{ approvalId: 'em0-approval-pending', disposition: 'expire' as const, certificationHash: hash('a') }],
  }).checksum);
  assert.equal(schemaVersionOf(dbPath), 903);
  return { dbPath, artifactRoot: dirname(em8Evidence.evidence.artifacts.semanticSnapshot.path), em8ReportHash };
}

function copyControlFixture(seed: { dbPath: string; artifactRoot: string }, caseDir: string): { dbPath: string; artifactRoot: string } {
  mkdirSync(caseDir, { recursive: true });
  const dbPath = join(caseDir, 'production.sqlite');
  const artifactRoot = join(caseDir, 'artifacts');
  copyFileSync(seed.dbPath, dbPath);
  cpSync(seed.artifactRoot, artifactRoot, { recursive: true });
  return { dbPath, artifactRoot };
}

function runProductionMigrationCli(input: {
  step: 'em9-control-ddl' | 'em10-control-ddl';
  dbPath: string;
  predecessorHash: string;
  artifactRoot?: string;
  actorUserId?: string;
}) {
  const runnerPath = join(process.cwd(), 'src', 'db', 'exact-money-production-migration.ts');
  const args = [runnerPath, '--step', input.step, '--db', input.dbPath, '--predecessor-hash', input.predecessorHash];
  if (input.artifactRoot !== undefined) args.push('--artifact-root', input.artifactRoot);
  if (input.actorUserId !== undefined) args.push('--actor-user-id', input.actorUserId);
  args.push('--trusted-evidence-signing-key-fingerprint', exactMoneyEvidenceSigningFingerprint);
  return spawnSync(process.execPath, args, { encoding: 'utf8' });
}

function addActiveCashier(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    const role = db.prepare("SELECT id FROM auth_roles WHERE key='cashier'").get() as { id: string } | undefined;
    assert.ok(role, 'fixture must include cashier role');
    db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
      VALUES ('em0-cashier','em0-cashier','EM0 Fixture Cashier','active','fixture-verifier','all',1)`).run();
    db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run('em0-cashier', role.id, ownerActor.userId);
    db.prepare(`INSERT INTO auth_devices(id,name,type,location_id,status,secret_hash,enrolled_by)
      VALUES ('em0-cashier-device','EM0 cashier device','counter',NULL,'active','fixture-secret',?)`).run(ownerActor.userId);
    db.prepare(`INSERT INTO auth_sessions(id,user_id,device_id,token_hash,csrf_hash,auth_version,credential_kind,expires_at,idle_expires_at)
      VALUES ('em0-cashier-session','em0-cashier','em0-cashier-device','em0-cashier-token','em0-cashier-csrf',1,'password','2099-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z')`).run();
  } finally {
    db.close();
  }
}

function rewriteSerialLockActor(artifactRoot: string, actor: string): void {
  const path = join(artifactRoot, 'serial_integration_lock.json');
  const artifact = JSON.parse(readFileSync(path, 'utf8')) as { body?: { migrationActor?: unknown } };
  artifact.body!.migrationActor = actor;
  writeFileSync(path, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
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
      process: 'exact-money-operator-cli',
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
        process: 'exact-money-production-migration-cli',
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

test('production generator measures idle observation monotonically when wall clock regresses', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-clock-regression-'));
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
      process: 'exact-money-operator-cli',
      executionWindow: windowNow('clock-regression-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-clock-regression' },
      clock: new WallRegressionClock(Date.now() - 10 * 60_000, 6_000),
    });
    const stopped = JSON.parse(readFileSync(result.evidence.artifacts.stoppedProcessList.path, 'utf8')) as {
      body: { firstObservedAt: string; finalObservedAt: string; idleObservationSeconds: number };
    };
    const wallObservationSeconds = Math.floor((Date.parse(stopped.body.finalObservedAt) - Date.parse(stopped.body.firstObservedAt)) / 1000);
    assert.equal(wallObservationSeconds, 114);
    assert.equal(stopped.body.idleObservationSeconds, 120);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('production generator fails closed when monotonic idle observation is short', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-operator-short-monotonic-'));
  const dbPath = join(dir, 'production.sqlite');
  try {
    createOperatorFixtureDatabaseFile(dbPath);
    const start = Date.now() - 10 * 60_000;
    const clock = {
      wallNow: start,
      monotonic: start,
      now(): number { return this.wallNow; },
      monotonicNow(): number { return this.monotonic; },
      advance(milliseconds: number): void {
        this.wallNow += milliseconds;
        this.monotonic += milliseconds - 1_000;
      },
    };
    assert.throws(() => generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em6',
      artifactRoot: join(dir, 'artifacts-em6'),
      backupRoot: join(dir, 'backups'),
      scratchRoot: join(dir, 'scratch'),
      actor: ownerActor,
      process: 'exact-money-operator-cli',
      executionWindow: windowNow('short-monotonic-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-short-monotonic' },
      clock,
    }), /monotonic 120-second interval/);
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
      process: 'exact-money-operator-cli',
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
      process: 'exact-money-operator-cli',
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
    {
      const setup = new DatabaseSync(dbPath);
      try {
        const insertCustomer = setup.prepare(`INSERT INTO customers(id,code,display_name,customer_type_id,customer_tier_id,source,created_by_user_id)
          VALUES (?,?,?,?,?,'admin','em0-owner')`);
        const insertPolicy = setup.prepare(`INSERT INTO customer_credit_policies(customer_id,credit_enabled,default_due_days,max_outstanding_amount_mode,max_outstanding_amount_minor,max_outstanding_action,updated_by_user_id)
          VALUES (?,1,14,'value',?,'warn','em0-owner')`);
        for (let index = 1; index <= 119; index += 1) {
          const customerId = `CUST-EM8-SCALE-${String(index).padStart(3, '0')}`;
          insertCustomer.run(customerId, customerId, `EM8 scale customer ${index}`, 'ctype-individual', 'ctier-umum');
          insertPolicy.run(customerId, `${50000000 + index}`);
        }
      } finally {
        setup.close();
      }
    }

    const em6Evidence = generate('em6');
    const em6ReportHash = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em6Evidence.evidence.artifacts);
      runExactMoneyEm6Migration(db, {
        actor: ownerActor.userId, process: 'exact-money-production-migration-cli', preconditions: em6Evidence.evidence,
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string }).report_hash);
    });

    const em7Evidence = generate('em7');
    const em7ReportHash = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em7Evidence.evidence.artifacts);
      runExactMoneyEm7Migration(db, {
        actor: ownerActor.userId,
        process: 'exact-money-production-migration-cli',
        preconditions: { ...em7Evidence.evidence, em6ReportHash },
      });
      return String((db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string }).report_hash);
    });

    const em8Evidence = generate('em8');
    const pendingExport = JSON.parse(readFileSync(em8Evidence.evidence.artifacts.pendingApprovalsExport.path, 'utf8')) as { body: { rows?: unknown; rowDigest?: { rowCount: number; checksum: string; canonicalBytes: number } } };
    assert.equal(pendingExport.body.rows, undefined, 'scale-safe export evidence must not materialize the table into the artifact');
    assert.equal(pendingExport.body.rowDigest?.rowCount, 1);
    assert.match(pendingExport.body.rowDigest?.checksum ?? '', /^[a-f0-9]{64}$/);
    assert.ok((pendingExport.body.rowDigest?.canonicalBytes ?? 0) > 0);
    const creditReview = JSON.parse(readFileSync(em8Evidence.evidence.artifacts.customerCreditExportReview.path, 'utf8')) as { body: { rows?: unknown; rowDigest?: { rowCount: number; checksum: string } } };
    assert.equal(creditReview.body.rows, undefined, '120 credit-policy rows must be committed by digest, not embedded as an unbounded array');
    assert.equal(creditReview.body.rowDigest?.rowCount, 120);
    assert.match(creditReview.body.rowDigest?.checksum ?? '', /^[a-f0-9]{64}$/);
    const em8ReportHash = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em8Evidence.evidence.artifacts);
      runExactMoneyEm8Migration(db, {
        actor: ownerActor.userId,
        process: 'exact-money-production-migration-cli',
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
      runExactMoneyEm9CutoverMigration(db, { actor: 'em9-production', process: 'exact-money-production-migration-cli', em8ReportHash });
    });
    const em9Evidence = generate('em9');
    const em9Activation = withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em9Evidence.evidence.artifacts);
      return activateExactMoneyAuthority(db, {
      actor: ownerActor.userId,
      process: 'exact-money-production-migration-cli',
      preconditions: { ...em9Evidence.evidence, em8ReportHash },
      });
    });

    withDb((db) => {
      runExactMoneyEm10RetirementMigration(db, { actor: 'em10-production', process: 'exact-money-production-migration-cli', em9ActivationReportHash: em9Activation.checksum });
      writeAuditEvent(db, {
        actor: ownerActor,
        action: 'exact-money.operator_evidence.generate',
        objectType: 'exact_money_operator_evidence',
        objectId: 'long-audit-archive-regression',
        outcome: 'success',
        after: { artifactHashes: em10EvidencePlaceholderHashes(), operatorNote: `archive regression ${'x'.repeat(300)}` },
      });
    });
    const em10Evidence = generate('em10');
    const auditArchive = JSON.parse(readFileSync(em10Evidence.evidence.artifacts.auditExportArchive.path, 'utf8')) as { body: { rows?: unknown; rowDigest?: { rowCount: number; checksum: string; maxRowBytes: number } } };
    assert.equal(auditArchive.body.rows, undefined, 'audit archive must remain scale-safe and must not embed audit rows wholesale');
    assert.ok((auditArchive.body.rowDigest?.rowCount ?? 0) >= 5);
    assert.match(auditArchive.body.rowDigest?.checksum ?? '', /^[a-f0-9]{64}$/);
    assert.ok((auditArchive.body.rowDigest?.maxRowBytes ?? 0) > 2_048);
    withDb((db) => {
      assertExactMoneyProductionEvidenceProvenance(em10Evidence.evidence.artifacts);
      executeExactMoneyEm10Retirement(db, {
        actor: ownerActor.userId,
        process: 'exact-money-production-migration-cli',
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
      process: 'exact-money-operator-cli',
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
      process: 'exact-money-operator-cli',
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
      process: 'exact-money-operator-cli',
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
      process: 'exact-money-operator-cli',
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
      process: 'exact-money-operator-cli',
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
      process: 'exact-money-operator-cli',
      executionWindow: windowNow('em6-production-window'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r7-03-em6' },
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    });
    const db = new DatabaseSync(dbPath);
    try {
      runExactMoneyEm6Migration(db, {
        actor: ownerActor.userId,
        process: 'exact-money-production-migration-cli',
        preconditions: result.evidence,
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
      '--trusted-evidence-signing-key-fingerprint', exactMoneyEvidenceSigningFingerprint,
    ], { encoding: 'utf8' });
    const evidence = generateExactMoneyOperatorEvidence({
      dbPath,
      slice: 'em6',
      artifactRoot: join(dir, 'artifacts-em6'),
      backupRoot: join(dir, 'backups-em6'),
      scratchRoot: join(dir, 'scratch-em6'),
      actor: ownerActor,
      process: 'exact-money-operator-cli',
      executionWindow: windowNow('production-entrypoint-em6'),
      ownerApproval: { approvedBy: 'em0-owner', decisionRef: 'owner-r8-03-entrypoint' },
      evidenceSigner: exactMoneyEvidenceSigner(),
      clock: new LogicalClock(Date.now() - 10 * 60_000),
    });
    const version = () => {
      const db = new DatabaseSync(dbPath);
      try { return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version); }
      finally { db.close(); }
    };
    assert.equal(version(), 24);

    const semanticPath = evidence.evidence.artifacts.semanticSnapshot.path;
    const originalBytes = readFileSync(semanticPath, 'utf8');
    assert.match(String((JSON.parse(originalBytes) as { generator?: { boundary?: unknown } }).generator?.boundary), /anti-test-helper.*not anti-forgery|not anti-forgery.*anti-test-helper/i);
    const stripped = JSON.parse(originalBytes) as Record<string, unknown>;
    delete stripped.generator;
    writeFileSync(semanticPath, `${JSON.stringify(stripped, null, 2)}\n`, 'utf8');
    const rejected = runRunner();
    assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
    assert.match(rejected.stderr, /production generator provenance/i);
    assert.equal(version(), 24, 'rejected evidence must stop before any migration DDL');

    writeFileSync(semanticPath, originalBytes, 'utf8');
    const accepted = runRunner();
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
    assert.match(accepted.stdout, /"step": "em6-migrate"/);
    assert.equal(version(), 901);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged EM-9 control DDL fails closed without the production evidence boundary', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-control-ddl-em9-boundary-'));
  try {
    const seed = prepareEm9ControlSeed(join(dir, 'seed'));

    const missingArtifact = copyControlFixture(seed, join(dir, 'missing-artifact'));
    const missingArtifactResult = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: missingArtifact.dbPath,
      predecessorHash: seed.em8ReportHash,
      actorUserId: 'not-an-owner',
    });
    assert.notEqual(missingArtifactResult.status, 0, missingArtifactResult.stdout + missingArtifactResult.stderr);
    assert.match(missingArtifactResult.stderr, /--artifact-root/i);
    assert.equal(schemaVersionOf(missingArtifact.dbPath), 903, 'missing artifact root must stop before EM-9 control DDL');

    const forged = copyControlFixture(seed, join(dir, 'forged-provenance'));
    const semanticPath = join(forged.artifactRoot, 'semantic_snapshot.json');
    const semantic = JSON.parse(readFileSync(semanticPath, 'utf8')) as Record<string, unknown>;
    delete semantic.generator;
    writeFileSync(semanticPath, `${JSON.stringify(semantic, null, 2)}\n`, 'utf8');
    const forgedResult = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: forged.dbPath,
      artifactRoot: forged.artifactRoot,
      predecessorHash: seed.em8ReportHash,
      actorUserId: ownerActor.userId,
    });
    assert.notEqual(forgedResult.status, 0, forgedResult.stdout + forgedResult.stderr);
    assert.match(forgedResult.stderr, /production generator provenance/i);
    assert.equal(schemaVersionOf(forged.dbPath), 903, 'missing provenance must stop before EM-9 control DDL');

    const wrongAppVersion = copyControlFixture(seed, join(dir, 'wrong-app-version'));
    const wrongAppSemanticPath = join(wrongAppVersion.artifactRoot, 'semantic_snapshot.json');
    const wrongAppSemantic = JSON.parse(readFileSync(wrongAppSemanticPath, 'utf8')) as Record<string, unknown>;
    wrongAppSemantic.appVersion = '0.0.0-forged';
    writeFileSync(wrongAppSemanticPath, `${JSON.stringify(wrongAppSemantic, null, 2)}\n`, 'utf8');
    const wrongAppResult = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: wrongAppVersion.dbPath,
      artifactRoot: wrongAppVersion.artifactRoot,
      predecessorHash: seed.em8ReportHash,
      actorUserId: ownerActor.userId,
    });
    assert.notEqual(wrongAppResult.status, 0, wrongAppResult.stdout + wrongAppResult.stderr);
    assert.match(wrongAppResult.stderr, /schema\/app-bound/i);
    assert.equal(schemaVersionOf(wrongAppVersion.dbPath), 903, 'an artifact from the wrong app version must stop before EM-9 control DDL');

    const substituted = copyControlFixture(seed, join(dir, 'substituted-predecessor-evidence'));
    const ownerAcceptancePath = join(substituted.artifactRoot, 'owner_downtime_acceptance.json');
    const ownerAcceptance = JSON.parse(readFileSync(ownerAcceptancePath, 'utf8')) as { body?: Record<string, unknown> };
    ownerAcceptance.body!.decisionRef = 'substituted-after-predecessor-validation';
    writeFileSync(ownerAcceptancePath, `${JSON.stringify(ownerAcceptance, null, 2)}\n`, 'utf8');
    const substitutedResult = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: seed.dbPath,
      artifactRoot: substituted.artifactRoot,
      predecessorHash: seed.em8ReportHash,
      actorUserId: ownerActor.userId,
    });
    assert.notEqual(substitutedResult.status, 0, substitutedResult.stdout + substitutedResult.stderr);
    assert.match(substitutedResult.stderr, /predecessor evidence|committed|report|trust anchor|trusted manifest/i);
    assert.equal(schemaVersionOf(seed.dbPath), 903, 'substituted predecessor evidence must stop before EM-9 control DDL');

    const mismatchedActor = copyControlFixture(seed, join(dir, 'mismatched-actor'));
    const mismatchedResult = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: mismatchedActor.dbPath,
      artifactRoot: mismatchedActor.artifactRoot,
      predecessorHash: seed.em8ReportHash,
      actorUserId: 'not-an-owner',
    });
    assert.notEqual(mismatchedResult.status, 0, mismatchedResult.stdout + mismatchedResult.stderr);
    assert.match(mismatchedResult.stderr, /actor|owner/i);
    assert.equal(schemaVersionOf(mismatchedActor.dbPath), 903, 'a non-artifact actor must stop before EM-9 control DDL');

    const nonOwner = copyControlFixture(seed, join(dir, 'artifact-bound-nonowner'));
    addActiveCashier(nonOwner.dbPath);
    rewriteSerialLockActor(nonOwner.artifactRoot, 'em0-cashier');
    const nonOwnerResult = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: nonOwner.dbPath,
      artifactRoot: nonOwner.artifactRoot,
      predecessorHash: seed.em8ReportHash,
      actorUserId: 'em0-cashier',
    });
    assert.notEqual(nonOwnerResult.status, 0, nonOwnerResult.stdout + nonOwnerResult.stderr);
    assert.match(nonOwnerResult.stderr, /active owner/i);
    assert.equal(schemaVersionOf(nonOwner.dbPath), 903, 'an active non-owner must stop before EM-9 control DDL');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged control DDL accepts owner-bound predecessor evidence and rejects the wrong artifact package', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-control-ddl-positive-'));
  try {
    const seed = prepareEm9ControlSeed(join(dir, 'seed'));
    const acceptedEm9 = runProductionMigrationCli({
      step: 'em9-control-ddl',
      dbPath: seed.dbPath,
      artifactRoot: seed.artifactRoot,
      predecessorHash: seed.em8ReportHash,
      actorUserId: ownerActor.userId,
    });
    assert.equal(acceptedEm9.status, 0, acceptedEm9.stdout + acceptedEm9.stderr);
    assert.match(acceptedEm9.stdout, /"controlState": "em9-dormant-created"/);
    assert.equal(schemaVersionOf(seed.dbPath), 904);

    const em9EvidenceDir = join(dir, 'em9-evidence');
    const em9Evidence = generateControlBoundaryEvidence(seed.dbPath, em9EvidenceDir, 'em9');
    const em9ActivationReportHash = withProductionDatabase(seed.dbPath, (db) => activateExactMoneyAuthority(db, {
      actor: ownerActor.userId,
      process: 'exact-money-production-migration-cli',
      preconditions: { ...em9Evidence.evidence, em8ReportHash: seed.em8ReportHash },
    }).checksum);
    const em10Seed = {
      dbPath: seed.dbPath,
      artifactRoot: dirname(em9Evidence.evidence.artifacts.semanticSnapshot.path),
    };
    assert.equal(schemaVersionOf(em10Seed.dbPath), 904);

    const missingArtifact = copyControlFixture(em10Seed, join(dir, 'em10-missing-artifact'));
    const missingArtifactResult = runProductionMigrationCli({
      step: 'em10-control-ddl',
      dbPath: missingArtifact.dbPath,
      predecessorHash: em9ActivationReportHash,
      actorUserId: 'not-an-owner',
    });
    assert.notEqual(missingArtifactResult.status, 0, missingArtifactResult.stdout + missingArtifactResult.stderr);
    assert.match(missingArtifactResult.stderr, /--artifact-root/i);
    assert.equal(schemaVersionOf(missingArtifact.dbPath), 904, 'missing artifact root must stop before EM-10 control DDL');

    const wrongPackageDir = join(dir, 'em10-wrong-package');
    mkdirSync(wrongPackageDir, { recursive: true });
    const wrongPackageArtifacts = join(wrongPackageDir, 'artifacts');
    cpSync(seed.artifactRoot, wrongPackageArtifacts, { recursive: true });
    const wrongPackageResult = runProductionMigrationCli({
      step: 'em10-control-ddl',
      dbPath: em10Seed.dbPath,
      artifactRoot: wrongPackageArtifacts,
      predecessorHash: em9ActivationReportHash,
      actorUserId: ownerActor.userId,
    });
    assert.notEqual(wrongPackageResult.status, 0, wrongPackageResult.stdout + wrongPackageResult.stderr);
    assert.match(wrongPackageResult.stderr, /EM-9 activation evidence|artifact package|schema 904/i);
    assert.equal(schemaVersionOf(em10Seed.dbPath), 904, 'the wrong predecessor artifact package must stop before EM-10 control DDL');

    const acceptedEm10 = runProductionMigrationCli({
      step: 'em10-control-ddl',
      dbPath: em10Seed.dbPath,
      artifactRoot: em10Seed.artifactRoot,
      predecessorHash: em9ActivationReportHash,
      actorUserId: ownerActor.userId,
    });
    assert.equal(acceptedEm10.status, 0, acceptedEm10.stdout + acceptedEm10.stderr);
    assert.match(acceptedEm10.stdout, /"controlState": "em10-dormant-created"/);
    assert.equal(schemaVersionOf(em10Seed.dbPath), 905);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 100, retryDelay: 50 });
  }
});

test('packaged production migration usage documents the two-CLI evidence workflow', () => {
  const runnerPath = join(process.cwd(), 'src', 'db', 'exact-money-production-migration.ts');
  const result = spawnSync(process.execPath, [runnerPath], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /exact-money-operator-entrypoint\.ts[\s\S]*artifact|artifact[\s\S]*exact-money-operator-entrypoint\.ts/i);
  assert.match(result.stderr, /em9-control-ddl[\s\S]*EM-8 artifact/i);
  assert.match(result.stderr, /em10-control-ddl[\s\S]*EM-9 activation artifact/i);
  assert.match(result.stderr, /--actor-user-id[\s\S]*artifact-bound migration actor[\s\S]*active owner/i);
  assert.match(result.stderr, /distinct --artifact-root/i);
  assert.match(result.stderr, /owner actor plus installation plus execution window[\s\S]*operator evidence CLI[\s\S]*stop/i);
});
