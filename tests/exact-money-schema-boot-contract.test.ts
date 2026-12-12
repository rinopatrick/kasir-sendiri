import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDurableKasirDatabase } from '../src/db/durability.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
import { prepareApplicationRuntime } from '../src/runtime/environment.ts';

function tempDir(t: test.TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em-boot-contract-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
}

type ChainStage = 'em8' | 'em9-dormant' | 'em9-active' | 'em10-dormant' | 'em10-retired';

function buildChainDatabase(t: test.TestContext, stage: ChainStage): { root: string; databasePath: string } {
  const root = join(tempDir(t), 'data');
  mkdirSync(root, { recursive: true });
  const databasePath = join(root, 'kasir-sendiri.sqlite');
  const handle = openDurableKasirDatabase(databasePath);
  const db = handle.db;
  try {
    buildExactMoneyPreMigrationFixture(db);
    const chain = migrateThroughEm8(db, 'boot-contract-install', 'boot-contract', 7300);
    if (stage === 'em8') return { root, databasePath };
    runExactMoneyEm9CutoverMigration(db, { actor: 'em9-boot-test', process: 'node-test', em8ReportHash: chain.em8ReportHash });
    if (stage === 'em9-dormant') return { root, databasePath };
    const activation = activateEm9(db, 'boot-contract-install', 'boot-contract', 7303, chain.em8ReportHash);
    if (stage === 'em9-active') return { root, databasePath };
    if (stage === 'em10-dormant') {
      runExactMoneyEm10RetirementMigration(db, { actor: 'em10-boot-test', process: 'node-test', em9ActivationReportHash: activation.checksum });
      return { root, databasePath };
    }
    retireEm10(db, 'boot-contract-install', 'boot-contract', 7304, activation.checksum);
    return { root, databasePath };
  } finally {
    handle.close();
  }
}

function boot(root: string) {
  return prepareApplicationRuntime({ env: { KASIR_DATA_ROOT: root }, nodeVersion: 'v26.12.1' });
}

function bootError(root: string): { code?: string; message: string } {
  try {
    boot(root);
  } catch (error) {
    return error as { code?: string; message: string };
  }
  throw new Error('expected runtime boot to fail');
}

test('exact-money intermediate lane schemas are recognized maintenance states, not newer-than-application', (t) => {
  for (const version of [901, 902, 903]) {
    const root = join(tempDir(t), `lane-${version}`);
    mkdirSync(root, { recursive: true });
    const db = new DatabaseSync(join(root, 'kasir-sendiri.sqlite'));
    db.exec(`PRAGMA user_version = ${version}`);
    db.close();
    const error = bootError(root);
    assert.equal(error.code, 'exact_money_lane_incomplete', `schema ${version}`);
    assert.doesNotMatch(error.message, /lebih baru daripada versi aplikasi|newer than migration target/i);
  }
});

test('EM-9 dormant cutover schema is not operational bootable', (t) => {
  const { root } = buildChainDatabase(t, 'em9-dormant');
  const error = bootError(root);
  assert.equal(error.code, 'exact_money_lane_incomplete');
  assert.match(error.message, /EM-9|activation|maintenance|operasional/i);
});

test('active EM-9 exact-authority schema boots without applying base migration target', (t) => {
  const { root } = buildChainDatabase(t, 'em9-active');
  const runtime = boot(root);
  try {
    assert.equal((runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 904);
  } finally {
    runtime.close();
  }
});

test('EM-10 dormant retirement-control schema is not operational bootable', (t) => {
  const { root } = buildChainDatabase(t, 'em10-dormant');
  const error = bootError(root);
  assert.equal(error.code, 'exact_money_lane_incomplete');
  assert.match(error.message, /EM-10|retirement|maintenance|operasional/i);
});

test('retired EM-10 exact-only schema boots as the final exact schema contract', (t) => {
  const { root } = buildChainDatabase(t, 'em10-retired');
  const runtime = boot(root);
  try {
    assert.equal((runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 905);
    const retirement = runtime.db.prepare("SELECT status FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as { status: string };
    assert.equal(retirement.status, 'retired');
  } finally {
    runtime.close();
  }
});

test('EM-10 retirement marker must match immutable retirement evidence', (t) => {
  const { root, databasePath } = buildChainDatabase(t, 'em10-retired');
  const db = new DatabaseSync(databasePath);
  db.prepare("UPDATE exact_money_em10_retirement_state SET retirement_report_hash=? WHERE authority_key='legacy_numeric_compatibility'").run('0'.repeat(64));
  db.close();
  const error = bootError(root);
  assert.equal(error.code, 'schema_version_incoherent');
  assert.match(error.message, /retirement|evidence|report/i);
});


test('maintenance schema access can open recognized lane states without operational activation markers', (t) => {
  for (const stage of ['em8', 'em9-dormant', 'em10-dormant'] as const) {
    const { root } = buildChainDatabase(t, stage);
    const runtime = prepareApplicationRuntime({
      env: { KASIR_DATA_ROOT: root },
      nodeVersion: 'v26.12.1',
      schemaAccess: 'maintenance',
    });
    try {
      const version = (runtime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
      assert.equal([903, 904, 905].includes(version), true);
    } finally {
      runtime.close();
    }
  }
});
