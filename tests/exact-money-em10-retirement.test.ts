import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations } from '../src/db/schema.ts';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8 } from './helpers/exact-money-chain.ts';
import { EM10_EXTRA_ARTIFACTS, seedCanonicalExecutionEvidence } from './helpers/exact-money-em8-em10-execution-evidence.ts';
import { withMutatedExactMoneyDrillArtifact } from './helpers/exact-money-drill-evidence.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import {
  EXACT_MONEY_EM10_SCHEMA_VERSION,
  ExactMoneyEm10RetirementError,
  executeExactMoneyEm10Retirement,
  executeExactMoneyEm10RetirementInMemoryForNodeTest,
  isExactMoneyEm10RetirementComplete,
  runExactMoneyEm10RetirementMigration,
} from '../src/db/exact-money-em10-retirement.ts';


function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}


function migrateActive(db: DatabaseSync): string {
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'em10-install', 'em10test', 6100);
  return activateEm9(db, 'em10-install', 'em10test', 6103, chain.em8ReportHash).checksum;
}

function retirementEvidence(db: DatabaseSync, em9ActivationReportHash: string) {
  return {
    ...seedCanonicalExecutionEvidence(db, {
      installationId: 'em10-install', schemaVersion: 905, backupId: 'em10-retire-backup', verificationId: 6104,
      actor: 'em10-test', process: 'node-test', extraArtifacts: EM10_EXTRA_ARTIFACTS,
    }).evidence,
    em9ActivationReportHash,
  };
}

function columns(db: DatabaseSync, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name);
}

function objectExists(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE name=?").get(name) !== undefined;
}

function durableTestDb(t: test.TestContext): DatabaseSync {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em10-retirement-test-'));
  const handle = openDurableKasirDatabase(join(dir, 'test.sqlite'));
  t.after(() => {
    try {
      handle.close();
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
    }
  });
  return handle.db;
}


test('EM-10 production execution rejects in-memory handles before any migration validation', () => {
  const db = new DatabaseSync(':memory:');
  try {
    assert.throws(
      () => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test' }),
      /durable execution posture.*in-memory|in-memory.*durable execution posture/i,
    );
  } finally {
    db.close();
  }
});


test('EM-10 production execution rejects non-WAL, non-FULL, and non-process-locked file handles', () => {
  const cases: ReadonlyArray<readonly [string, string, RegExp]> = [
    ['non-wal', 'PRAGMA synchronous=FULL', /durable execution posture.*WAL/i],
    ['non-full', 'PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL', /durable execution posture.*synchronous=FULL/i],
    ['unlocked', 'PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL', /durable execution posture.*process-lock/i],
  ];
  for (const [label, pragmas, expected] of cases) {
    const dir = mkdtempSync(join(tmpdir(), `kasir-em10-posture-${label}-`));
    const db = new DatabaseSync(join(dir, 'fixture.sqlite'));
    try {
      db.exec(pragmas);
      assert.throws(
        () => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test' }),
        expected,
        label,
      );
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
    }
  }
});


test('EM-10 rejects an unrelated raw handle while another handle holds the same database process lock', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em10-posture-owner-'));
  const dbPath = join(dir, 'fixture.sqlite');
  const durable = openDurableKasirDatabase(dbPath);
  const raw = new DatabaseSync(dbPath);
  try {
    raw.exec('PRAGMA synchronous=FULL');
    assert.throws(
      () => executeExactMoneyEm10Retirement(raw, { actor: 'em10-test', process: 'node-test' }),
      /durable execution posture.*process-lock/i,
    );
  } finally {
    raw.close();
    durable.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});


test('EM-10 explicit in-memory test path rejects file handles and is unavailable outside node:test', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em10-test-path-'));
  const fileDb = new DatabaseSync(join(dir, 'fixture.sqlite'));
  try {
    assert.throws(
      () => executeExactMoneyEm10RetirementInMemoryForNodeTest(fileDb, { actor: 'em10-test', process: 'node-test' }),
      /only accepts in-memory handles/i,
    );
  } finally {
    fileDb.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }

  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { DatabaseSync } from 'node:sqlite';
    import { executeExactMoneyEm10RetirementInMemoryForNodeTest } from './src/db/exact-money-em10-retirement.ts';
    try {
      executeExactMoneyEm10RetirementInMemoryForNodeTest(new DatabaseSync(':memory:'), { actor: 'production-probe', process: 'production-probe' });
      console.error('unexpectedly entered test-only path');
      process.exitCode = 2;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log('PROBE ' + message);
      process.exitCode = /outside node:test/.test(message) ? 0 : 3;
    }
  `], { cwd: process.cwd(), env, encoding: 'utf8' });
  assert.equal(child.status, 0, `stdout=${child.stdout} stderr=${child.stderr}`);
  assert.match(child.stdout, /outside node:test/);
});


test('EM-10 migration is explicit v905 dormant capability and retirement requires owner/P5 evidence', (t) => {
  const ordinary = new DatabaseSync(':memory:');
  applyMigrations(ordinary);
  assert.equal(objectExists(ordinary, 'exact_money_em10_retirement_state'), false);
  assert.notEqual(userVersion(ordinary), EXACT_MONEY_EM10_SCHEMA_VERSION);
  ordinary.close();
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  assert.equal(EXACT_MONEY_EM10_SCHEMA_VERSION, 905);
  assert.equal(userVersion(db), 905);
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  assert.throws(() => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test' }), /precondition evidence/i);
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
});

test('EM-10 refuses destructive execution without a cryptographically bound drill evidence bundle', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = retirementEvidence(db, em9ActivationReportHash);
  const { drillEvidenceBundle: _omitted, ...artifactsWithoutDrillBundle } = evidence.artifacts as Record<string, unknown>;
  assert.throws(() => executeExactMoneyEm10Retirement(db, {
    actor: 'em10-test',
    process: 'node-test',
    preconditions: { ...evidence, artifacts: artifactsWithoutDrillBundle } as never,
  }), /drillEvidenceBundle|drill evidence bundle/i);
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  assert.ok(columns(db, 'movements').includes('qty'));
});


test('EM-10 refuses blocked, stale, tampered, or wrongly bound drill evidence', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = retirementEvidence(db, em9ActivationReportHash);
  const cases: ReadonlyArray<readonly [string, 'continuity' | 'powerLoss', (artifact: Record<string, unknown>) => void, RegExp]> = [
    ['continuity-blocked', 'continuity', (artifact) => {
      artifact.status = 'blocked_gap';
      (artifact.evidence as Record<string, unknown>).counterSalesWithMarkerProductionEnforcement = 'not_proven_no_activation_path';
      (artifact.evidence as Record<string, unknown>).sensitiveAdminBlockedByContinuity = 'not_proven_no_activation_path';
    }, /continuity drill artifact status is blocked_gap rather than pass/i],
    ['wrong-installation', 'continuity', (artifact) => { (artifact.migrationBinding as Record<string, unknown>).installationId = 'other-installation'; }, /installation-bound/i],
    ['wrong-schema', 'continuity', (artifact) => { (artifact.migrationBinding as Record<string, unknown>).schemaVersion = 904; }, /schema\/app-bound/i],
    ['wrong-app', 'continuity', (artifact) => { (artifact.migrationBinding as Record<string, unknown>).appVersion = 'other-app'; }, /schema\/app-bound/i],
    ['wrong-backup', 'continuity', (artifact) => { (artifact.migrationBinding as Record<string, unknown>).backupId = 'other-backup'; }, /backup-bound/i],
    ['wrong-window', 'continuity', (artifact) => { (artifact.migrationBinding as Record<string, unknown>).executionWindow = { id: 'other-window', startedAt: evidence.executionWindow.startedAt, endsAt: evidence.executionWindow.endsAt }; }, /executionWindow|execution window/i],
    ['stale-generated', 'continuity', (artifact) => { artifact.generatedAt = new Date(Date.parse(evidence.executionWindow.startedAt) - 1).toISOString(); }, /outside the approved execution window/i],
    ['unproven-em10-crash-kill', 'powerLoss', (artifact) => {
      ((artifact.evidence as Record<string, unknown>).em10RetirementCrash as { crashPoints: Array<{ forcedTermination: Record<string, unknown> }> }).crashPoints[0].forcedTermination.childProcessDeath = false;
    }, /forced child death|external termination/i],
    ['pre-restore-drill-generated', 'continuity', (artifact) => {
      const verification = db.prepare('SELECT verified_at FROM backup_verifications WHERE id=?').get(evidence.restoreDrillVerificationId) as { verified_at: string };
      artifact.generatedAt = new Date(Date.parse(verification.verified_at) - 1).toISOString();
    }, /before the verified restore drill freshness point/i],
  ];
  for (const [label, drillField, mutate, expected] of cases) {
    const invalid = withMutatedExactMoneyDrillArtifact(evidence, drillField, label, mutate);
    assert.throws(
      () => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test', preconditions: { ...invalid, em9ActivationReportHash } }),
      expected,
      label,
    );
    assert.equal(isExactMoneyEm10RetirementComplete(db), false, label);
    assert.ok(columns(db, 'movements').includes('qty'), label);
  }
  const bundlePath = evidence.artifacts.drillEvidenceBundle.path;
  const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as { body: { drills: { continuity: { path: string } } } };
  const continuityPath = bundle.body.drills.continuity.path;
  const continuity = JSON.parse(readFileSync(continuityPath, 'utf8')) as Record<string, unknown>;
  continuity.tampered = true;
  writeFileSync(continuityPath, `${JSON.stringify(continuity, null, 2)}\n`, 'utf8');
  assert.throws(
    () => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test', preconditions: { ...evidence, em9ActivationReportHash } }),
    /byte hash does not match the bundle index/i,
    'nested drill artifact tampering without resealing must fail closed',
  );
});


test('EM-10 retirement removes legacy numeric storage/projections/staging and preserves exact evidence atomically', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const before = {
    movement: db.prepare('SELECT qty_scaled, unit_cost_minor, unit_price_minor, discount_percent_scaled FROM movements ORDER BY id LIMIT 1').get() as Record<string, unknown>,
    sale: db.prepare('SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor,split_provenance,split_provenance_evidence_hash FROM sale_documents ORDER BY ref_id LIMIT 1').get() as Record<string, unknown>,
    payment: db.prepare('SELECT amount_minor FROM payment_allocations ORDER BY id LIMIT 1').get() as Record<string, unknown>,
  };
  const report = executeExactMoneyEm10Retirement(db, {
    actor: 'em10-test',
    process: 'node-test',
    preconditions: retirementEvidence(db, em9ActivationReportHash),
  });
  assert.equal(report.status, 'pass');
  assert.equal(isExactMoneyEm10RetirementComplete(db), true);
  assert.equal(userVersion(db), 905);
  assert.ok(!columns(db, 'items').includes('price'));
  for (const legacy of ['qty','unit_cost','unit_price','discount_percent']) assert.ok(!columns(db, 'movements').includes(legacy));
  for (const legacy of ['total','total_paid','change_amount']) assert.ok(!columns(db, 'sale_documents').includes(legacy));
  assert.ok(!columns(db, 'payment_allocations').includes('amount'));
  for (const legacy of ['opening_float','expected_cash','counted_cash','difference']) assert.ok(!columns(db, 'cash_sessions').includes(legacy));
  assert.ok(!columns(db, 'receivable_reminder_outbox_items').includes('amount'));
  assert.ok(!objectExists(db, 'movement_stock'), 'legacy REAL movement projection must be retired');
  assert.ok(objectExists(db, 'movement_stock_exact'), 'exact stock projection must remain');
  assert.ok(!columns(db, 'receivable_reminder_open_items').includes('original_amount'));
  assert.ok(!columns(db, 'receivable_reminder_open_items').includes('outstanding_amount'));
  for (const staging of ['exact_money_em6_movement_staging','exact_money_em6_sale_document_staging','exact_money_em6_payment_allocation_staging','exact_money_em6_cash_session_staging']) assert.ok(!objectExists(db, staging));
  assert.deepEqual(db.prepare('SELECT qty_scaled, unit_cost_minor, unit_price_minor, discount_percent_scaled FROM movements ORDER BY id LIMIT 1').get(), before.movement);
  assert.deepEqual(db.prepare('SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor,split_provenance,split_provenance_evidence_hash FROM sale_documents ORDER BY ref_id LIMIT 1').get(), before.sale);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM sale_documents WHERE split_provenance IS NULL").get() as { c: number }).c), 0);
  assert.deepEqual(db.prepare('SELECT amount_minor FROM payment_allocations ORDER BY id LIMIT 1').get(), before.payment);
  const insertProvenanceProbe = (provenance: string, evidenceHash: string | null) => db.prepare(`INSERT INTO sale_documents(
      ref_id,idempotency_key,location_id,cash_session_id,total_minor,total_tendered_minor,total_financed_minor,change_minor,actor_id,device_id,created_at,customer_id,split_provenance,split_provenance_evidence_hash
    ) SELECT ?,?,location_id,cash_session_id,total_minor,total_tendered_minor,total_financed_minor,change_minor,actor_id,device_id,created_at,customer_id,?,? FROM sale_documents LIMIT 1`)
    .run(`em10-provenance-${provenance}-${evidenceHash === null ? 'null' : 'hash'}`, `em10-provenance-key-${provenance}-${evidenceHash === null ? 'null' : 'hash'}`, provenance, evidenceHash);
  assert.throws(() => insertProvenanceProbe('owner_corrected', null), /CHECK|provenance/i);
  assert.throws(() => insertProvenanceProbe('existing_v14_exact', '6'.repeat(64)), /CHECK|provenance/i);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  const durable = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em10'").get() as { report_hash: string };
  assert.equal(durable.report_hash, report.checksum);
  assert.throws(() => db.prepare("UPDATE movements SET note='forbidden' WHERE id=(SELECT id FROM movements LIMIT 1)").run(), /immutable/i);
});

test('EM-10 revalidates retirement preconditions inside write exclusion when a writer commits before BEGIN IMMEDIATE', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = retirementEvidence(db, em9ActivationReportHash);
  let injectedWriterCommit = false;
  const dbPathRow = db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get() as { file: string };
  const originalExec = db.exec.bind(db);
  Object.defineProperty(db, 'exec', {
    configurable: true,
    writable: true,
    value: (sql: string) => {
      if (!injectedWriterCommit && sql.trim().toUpperCase() === 'BEGIN IMMEDIATE') {
        injectedWriterCommit = true;
        const writer = new DatabaseSync(dbPathRow.file);
        try {
          writer.exec('BEGIN IMMEDIATE');
          writer.prepare("UPDATE items SET name='em10 writer committed before retirement epoch' WHERE id=1").run();
          writer.exec('COMMIT');
        } finally {
          writer.close();
        }
      }
      return originalExec(sql);
    },
  });

  let retirementError: unknown;
  try {
    executeExactMoneyEm10Retirement(db, {
      actor: 'em10-test', process: 'node-test', preconditions: evidence,
    });
  } catch (error) {
    retirementError = error;
  }
  assert.equal(injectedWriterCommit, true, 'race harness must commit the writer before the retirement write epoch is acquired');
  assert.ok(retirementError instanceof ExactMoneyEm10RetirementError, 'retirement must fail closed when the write-exclusion epoch observes a changed semantic snapshot');
  assert.match((retirementError as Error).message, /semantic snapshot|live pre-rebuild database/i);
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
  assert.ok(columns(db, 'movements').includes('qty'));
  assert.ok(objectExists(db, 'movement_stock'));
  assert.equal((db.prepare('SELECT name FROM items WHERE id=1').get() as { name: string }).name, 'em10 writer committed before retirement epoch');
});


test('EM-10 restores foreign key enforcement when write epoch acquisition fails', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = retirementEvidence(db, em9ActivationReportHash);
  const dbPath = (db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get() as { file: string }).file;
  const blocker = new DatabaseSync(dbPath);
  try {
    blocker.exec('BEGIN IMMEDIATE');
    db.exec('PRAGMA busy_timeout=0');
    assert.throws(
      () => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test', preconditions: evidence }),
      /locked|busy/i,
    );
    assert.equal(Number((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys), 1);
  } finally {
    if (blocker.isTransaction) blocker.exec('ROLLBACK');
    blocker.close();
  }
});


test('EM-10 refuses destructive cleanup on wrong activation hash before mutating schema', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  const evidence = { ...retirementEvidence(db, em9ActivationReportHash), em9ActivationReportHash: '9'.repeat(64) };
  assert.throws(() => executeExactMoneyEm10Retirement(db, { actor: 'em10-test', process: 'node-test', preconditions: evidence }), /EM-9 activation report/i);
  assert.ok(columns(db, 'movements').includes('qty'));
  assert.ok(objectExists(db, 'movement_stock'));
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
});

test('EM-10 fails closed when any moneyish REAL affinity remains outside controlled retirement scope', (t) => {
  const db = durableTestDb(t);
  const em9ActivationReportHash = migrateActive(db);
  runExactMoneyEm10RetirementMigration(db, { actor: 'em10-test', process: 'node-test', em9ActivationReportHash });
  db.exec('CREATE TABLE em10_uncleansed_probe(amount REAL)');
  assert.throws(() => executeExactMoneyEm10Retirement(db, {
    actor: 'em10-test',
    process: 'node-test',
    preconditions: retirementEvidence(db, em9ActivationReportHash),
  }), /REAL affinity/i);
  assert.ok(columns(db, 'movements').includes('qty'));
  assert.ok(objectExists(db, 'movement_stock'));
  assert.equal(isExactMoneyEm10RetirementComplete(db), false);
});
