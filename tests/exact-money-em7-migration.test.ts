import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { EXACT_MONEY_EM6_SCHEMA_VERSION, runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { EXACT_MONEY_EM7_SCHEMA_VERSION, runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { exactGroupOutputHash } from '../src/db/exact-money-conversion.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const HASHES = {
  semanticSnapshotHash: 'a'.repeat(64),
  maintenanceWindowAttestationHash: 'b'.repeat(64),
  stoppedProcessListHash: 'c'.repeat(64),
  twoProcessWriterRehearsalHash: 'd'.repeat(64),
  continuityProcedureHash: 'e'.repeat(64),
  ownerDowntimeAcceptanceHash: 'f'.repeat(64),
  serialIntegrationLockHash: '0'.repeat(64),
} as const;

function seedPreconditionEvidence(db: DatabaseSync, prefix: 'em6' | 'em7') {
  db.prepare("INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,'em7-install')").run();
  db.prepare(`INSERT INTO backup_inventory(id,installation_id,created_at,created_by_user_id,kind,status,app_version,schema_version,snapshot_path,snapshot_sha256,snapshot_bytes,manifest_json,manifest_path,manifest_sha256,authenticity_status)
    VALUES ('${prefix}-backup','em7-install','2026-01-05T00:00:00.000Z','em0-owner','pre_update','verified','test','19','pre.sqlite','${'1'.repeat(64)}',1,'{}','manifest.json','${'2'.repeat(64)}','verified')`).run();
  db.prepare(`INSERT INTO backup_verifications(id,backup_id,verified_at,actor_user_id,verification_kind,integrity_ok,foreign_key_ok,installation_match,schema_version,semantic_counts_json,result)
    VALUES (${prefix === 'em6' ? 41 : 42},'${prefix}-backup','2026-01-05T00:00:00.000Z','em0-owner','restore_file_drill',1,1,1,19,'{}','pass')`).run();
  return { verifiedBackupId: `${prefix}-backup`, restoreDrillVerificationId: prefix === 'em6' ? 41 : 42, ...HASHES };
}

function migrateThroughEm6(db: DatabaseSync): string {
  runExactMoneyEm6Migration(db, { actor: 'em6-test', process: 'node-test', preconditions: seedPreconditionEvidence(db, 'em6') });
  const row = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string } | undefined;
  assert.ok(row, 'EM-6 report evidence exists');
  return row.report_hash;
}

function em7Options(db: DatabaseSync, em6ReportHash: string, corrections: Array<Record<string, unknown>> = []) {
  const seeded = seedEm7CanonicalExecutionEvidence(db, corrections);
  return { actor: 'em7-test', process: 'node-test', preconditions: { ...seeded.evidence, em6ReportHash }, artifactCleanup: seeded.cleanup, executionEvidence: seeded };
}


interface SpawnedSqliteChild {
  readonly waitForOutput: (needle: string) => Promise<void>;
  readonly done: Promise<{ code: number | null; stdout: string; stderr: string }>;
  readonly kill: () => void;
}

function spawnNodeSqliteChild(script: string, args: readonly string[]): SpawnedSqliteChild {
  const child = spawn(process.execPath, ['--input-type=module', '-e', script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  const waiters: Array<{ needle: string; resolve: () => void; reject: (error: Error) => void; timer: NodeJS.Timeout }> = [];
  const flushWaiters = () => {
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      if (!stdout.includes(waiters[index].needle)) continue;
      clearTimeout(waiters[index].timer);
      waiters[index].resolve();
      waiters.splice(index, 1);
    }
  };
  child.stdout.on('data', (chunk) => { stdout += String(chunk); flushWaiters(); });
  child.stderr.on('data', (chunk) => { stderr += String(chunk); });
  const done = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      for (const waiter of waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`child exited before writing ${waiter.needle}; stdout=${stdout} stderr=${stderr}`));
      }
      resolve({ code, stdout, stderr });
    });
  });
  return {
    waitForOutput: (needle) => {
      if (stdout.includes(needle)) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${needle}; stdout=${stdout} stderr=${stderr}`)), 10_000);
        waiters.push({ needle, resolve, reject, timer });
      });
    },
    done,
    kill: () => { child.kill(); },
  };
}

function spawnEm7UncommittedMovementWriter(dbPath: string, idempotencyKey: string, holdMs: number): SpawnedSqliteChild {
  const script = `
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync(process.argv[1]);
    const idempotencyKey = process.argv[2];
    const holdMs = Number(process.argv[3]);
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('BEGIN IMMEDIATE');
    db.prepare("INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,actor_id,qty_scaled) VALUES ('purchase',1,1,NULL,1,NULL,'2026-01-05T00:00:00.000Z','em0-device',?,'em0-owner',1000000)").run(idempotencyKey);
    console.log('LOCK_HELD');
    setTimeout(() => {
      try {
        db.exec('COMMIT');
        console.log('COMMITTED');
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      } finally {
        db.close();
      }
    }, holdMs);
  `;
  return spawnNodeSqliteChild(script, [dbPath, idempotencyKey, String(holdMs)]);
}

function spawnEm7WriteProbe(dbPath: string, durationMs: number): SpawnedSqliteChild {
  const script = `
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync(process.argv[1]);
    const durationMs = Number(process.argv[2]);
    db.exec('PRAGMA busy_timeout = 0');
    const insert = db.prepare('INSERT INTO em7_write_probe DEFAULT VALUES');
    const intervals = [];
    const counts = { ok: 0, busy: 0, error: 0 };
    let currentOutcome;
    let currentStartedAt;
    console.log('READY');
    const endAt = Date.now() + durationMs;
    while (Date.now() < endAt) {
      const at = Date.now();
      let outcome = 'ok';
      try {
        db.exec('BEGIN IMMEDIATE');
        insert.run();
        db.exec('ROLLBACK');
      } catch (error) {
        try { db.exec('ROLLBACK'); } catch {}
        const message = error instanceof Error ? error.message : String(error);
        outcome = /locked|busy/i.test(message) ? 'busy' : 'error';
      }
      counts[outcome] += 1;
      if (outcome !== currentOutcome) {
        if (currentOutcome !== undefined) intervals.push({ startedAt: currentStartedAt, endedAt: at, outcome: currentOutcome });
        currentOutcome = outcome;
        currentStartedAt = at;
      }
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    if (currentOutcome !== undefined) intervals.push({ startedAt: currentStartedAt, endedAt: Date.now(), outcome: currentOutcome });
    db.close();
    console.log('PROBE_RESULT ' + JSON.stringify({ intervals, counts }));
  `;
  return spawnNodeSqliteChild(script, [dbPath, String(durationMs)]);
}

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function tableSql(db: DatabaseSync, name: string): string {
  const result = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(name) as { sql: string } | undefined;
  assert.ok(result, `table ${name} exists`);
  return result.sql;
}

function row(db: DatabaseSync, sql: string): Record<string, unknown> {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const result = statement.get() as Record<string, unknown> | undefined;
  assert.ok(result, sql);
  return { ...result };
}

test('EM-7 lane-local migration rebuilds immutable evidence with complete exact columns and preserves dependent evidence', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  const journalCountBefore = Number((db.prepare('SELECT COUNT(*) c FROM accounting_journal_entries').get() as { c: number }).c);
  const journalHashesBefore = String((db.prepare('SELECT GROUP_CONCAT(payload_hash) h FROM (SELECT payload_hash FROM accounting_journal_entries ORDER BY id)').get() as { h: string }).h);
  const report = runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash));

  assert.equal(EXACT_MONEY_EM7_SCHEMA_VERSION, 902);
  assert.equal(userVersion(db), EXACT_MONEY_EM7_SCHEMA_VERSION);
  assert.equal(report.status, 'pass');
  assert.equal(report.schemaVersionBefore, EXACT_MONEY_EM6_SCHEMA_VERSION);
  assert.equal(report.schemaVersionAfter, EXACT_MONEY_EM7_SCHEMA_VERSION);
  assert.equal(report.foreignKeyCheckPassed, true);
  assert.equal(report.rejectedRows, 0);
  assert.equal(report.tables.length, 4);
  for (const proof of report.tables) {
    assert.equal(proof.sourceRows, proof.rebuiltRows);
    assert.match(proof.sourceHash, /^[a-f0-9]{64}$/);
    assert.match(proof.stagingHash, /^[a-f0-9]{64}$/);
    assert.match(proof.rebuiltHash, /^[a-f0-9]{64}$/);
  }
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM accounting_journal_entries').get() as { c: number }).c), journalCountBefore);
  assert.equal(String((db.prepare('SELECT GROUP_CONCAT(payload_hash) h FROM (SELECT payload_hash FROM accounting_journal_entries ORDER BY id)').get() as { h: string }).h), journalHashesBefore);

  const movement = row(db, 'SELECT qty_scaled,unit_cost_minor,unit_price_minor,discount_percent_scaled FROM movements WHERE id=3');
  assert.equal(movement.qty_scaled, -1000000n);
  assert.equal(movement.unit_price_minor, 1500000n);
  assert.equal(movement.discount_percent_scaled, 33333333n);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM movements WHERE qty_scaled IS NULL').get() as { c: number }).c), 0);
  assert.match(tableSql(db, 'movements'), /type = 'sale' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL/);
  assert.throws(() => db.prepare(`INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,actor_id,qty_scaled)
    VALUES ('sale',1,-1,NULL,NULL,'bad-shape','dev','bad-shape-key','actor',-1000000)`).run(), /CHECK constraint failed/);

  const stock = row(db, 'SELECT qty_scaled FROM movement_stock_exact WHERE item_id=1 AND location_id=1');
  assert.equal(stock.qty_scaled, 5000000n);
  const transferStock = row(db, 'SELECT qty_scaled FROM movement_stock_exact WHERE item_id=1 AND location_id=2');
  assert.equal(transferStock.qty_scaled, 250000n);

  const cashSale = row(db, "SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM sale_documents WHERE ref_id='em0-sale-1'");
  assert.deepEqual(cashSale, { total_minor: 10000000n, total_tendered_minor: 10000000n, total_financed_minor: 0n, change_minor: 0n });
  const creditLikeSale = row(db, "SELECT total_minor,total_tendered_minor,total_financed_minor,change_minor FROM sale_documents WHERE ref_id='em0-sale-credit'");
  assert.deepEqual(creditLikeSale, { total_minor: 7500000n, total_tendered_minor: 2500000n, total_financed_minor: 5000000n, change_minor: 0n });
  const creditAllocations = db.prepare("SELECT channel_code, amount_minor FROM payment_allocations WHERE sale_ref='em0-sale-credit' ORDER BY id");
  creditAllocations.setReadBigInts(true);
  assert.deepEqual((creditAllocations.all() as Array<Record<string, unknown>>).map((entry) => [entry.channel_code, entry.amount_minor]), [['cash', 2500000n], ['customer_credit', 5000000n]]);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM sale_documents WHERE total_tendered_minor + total_financed_minor - total_minor <> change_minor').get() as { c: number }).c), 0);

  const allocation = row(db, 'SELECT amount_minor FROM payment_allocations WHERE id=2');
  assert.equal(allocation.amount_minor, 4000000n);
  const cashSession = row(db, 'SELECT opening_float_minor,expected_cash_minor,counted_cash_minor,difference_minor FROM cash_sessions WHERE id=901');
  assert.deepEqual(cashSession, { opening_float_minor: 25000000n, expected_cash_minor: 31000000n, counted_cash_minor: 30900000n, difference_minor: -100000n });

  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM fraud_sale_line_evidence f LEFT JOIN movements m ON m.id=f.movement_id WHERE m.id IS NULL').get() as { c: number }).c), 0);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM sales_return_lines l LEFT JOIN movements m ON m.id=l.original_movement_id WHERE m.id IS NULL').get() as { c: number }).c), 0);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM inventory_adjustments a LEFT JOIN movements m ON m.id=a.movement_id WHERE m.id IS NULL').get() as { c: number }).c), 0);
  assert.equal(Number((db.prepare("SELECT COUNT(*) c FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { c: number }).c), 1);
  assert.equal((db.prepare("SELECT payment_channel_policy_hash h FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { h: string }).h, report.paymentChannelPolicyHash);

  assert.throws(() => db.prepare('UPDATE movements SET qty=qty WHERE id=1').run(), /immutable/i);
  assert.throws(() => db.prepare("UPDATE sale_documents SET total=total WHERE ref_id='em0-sale-1'").run(), /immutable/i);
  assert.throws(() => db.prepare('UPDATE payment_allocations SET amount=amount WHERE id=1').run(), /immutable/i);
  assert.throws(() => db.prepare('UPDATE cash_sessions SET opening_float=opening_float WHERE id=901').run(), /immutable/i);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  db.close();
});

test('EM-7 migration is owner-triggered capability only and never runs during ordinary schema startup', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='exact_money_em6_movement_staging'").get(), undefined);
  db.close();
});

test('EM-7 rejects closed cash sessions whose exact expected cash does not reconcile to exact drawer effects and rolls back atomically', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  const stagedStatement = db.prepare('SELECT * FROM exact_money_em6_cash_session_staging WHERE cash_session_id=901');
  stagedStatement.setReadBigInts(true);
  const staged = stagedStatement.get() as Record<string, unknown>;
  const corruptedExpected = (staged.expected_cash_minor as bigint) + 1000000n;
  const corruptedDifference = (staged.difference_minor as bigint) - 1000000n;
  const corruptedHash = exactGroupOutputHash('cash_sessions', '901', [
    { column: 'opening_float', exactOutput: (staged.opening_float_minor as bigint).toString(10) },
    { column: 'expected_cash', exactOutput: corruptedExpected.toString(10) },
    { column: 'counted_cash', exactOutput: (staged.counted_cash_minor as bigint).toString(10) },
    { column: 'difference', exactOutput: corruptedDifference.toString(10) },
  ]);
  db.prepare('UPDATE exact_money_em6_cash_session_staging SET expected_cash_minor=?, difference_minor=?, exact_row_hash=? WHERE cash_session_id=901').run(corruptedExpected, corruptedDifference, corruptedHash);
  const movementCountBefore = Number((db.prepare('SELECT COUNT(*) c FROM movements').get() as { c: number }).c);
  assert.throws(() => runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash)), /cash session exact expected|reconciliation|invariant/i);
  assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM movements').get() as { c: number }).c), movementCountBefore);
  assert.equal(db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='movements_em7_new'").get(), undefined);
  assert.equal(db.prepare("SELECT 1 AS found FROM exact_money_migration_reports WHERE slice_id='em7'").get(), undefined);
  assert.equal(tableSql(db, 'movements').includes('unit_price_minor'), false);
  db.close();
});

test('EM-7 revalidates inside write exclusion when a writer commits before the migration lock is acquired', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em7-toctou-'));
  const dbPath = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(dbPath);
  let artifactCleanup: (() => void) | undefined;
  let writer: SpawnedSqliteChild | undefined;
  try {
    buildExactMoneyPreMigrationFixture(db);
    const em6ReportHash = migrateThroughEm6(db);
    const options = em7Options(db, em6ReportHash);
    artifactCleanup = options.artifactCleanup;
    const movementCountBefore = Number((db.prepare('SELECT COUNT(*) c FROM movements').get() as { c: number }).c);
    const writerKey = 'em7-toctou-uncommitted-writer';
    writer = spawnEm7UncommittedMovementWriter(dbPath, writerKey, 1_000);
    await writer.waitForOutput('LOCK_HELD');

    let migrationError: unknown;
    try {
      runExactMoneyEm7Migration(db, options);
    } catch (error) {
      migrationError = error;
    }
    const writerResult = await writer.done;
    assert.equal(writerResult.code, 0, writerResult.stderr);

    assert.ok(migrationError instanceof Error, 'EM-7 must reject the changed semantic snapshot instead of rebuilding from a stale plan');
    assert.match((migrationError as Error).message, /semantic snapshot|staging coverage|changed semantic/i);
    assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM movements WHERE idempotency_key=?').get(writerKey) as { c: number }).c), 1, 'the committed writer row must not be silently dropped');
    assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM movements').get() as { c: number }).c), movementCountBefore + 1);
    assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
    assert.equal(db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='movements_em7_new'").get(), undefined);
    assert.equal(db.prepare("SELECT 1 AS found FROM exact_money_migration_reports WHERE slice_id='em7'").get(), undefined);
    assert.equal(tableSql(db, 'movements').includes('unit_price_minor'), false);
  } finally {
    writer?.kill();
    artifactCleanup?.();
    db.close();
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // Windows may release SQLite file handles shortly after the child process exit event.
    }
  }
});

test('EM-7 denies a real concurrent database writer while the migration write exclusion is held', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em7-writer-exclusion-'));
  const dbPath = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(dbPath);
  let artifactCleanup: (() => void) | undefined;
  let probe: SpawnedSqliteChild | undefined;
  try {
    buildExactMoneyPreMigrationFixture(db);
    const em6ReportHash = migrateThroughEm6(db);
    db.exec('CREATE TABLE em7_write_probe (id INTEGER PRIMARY KEY)');
    const options = em7Options(db, em6ReportHash);
    artifactCleanup = options.artifactCleanup;
    probe = spawnEm7WriteProbe(dbPath, 700);
    await probe.waitForOutput('READY');

    const migrationStartedAt = Date.now();
    const report = runExactMoneyEm7Migration(db, options);
    const migrationFinishedAt = Date.now();
    const probeResult = await probe.done;
    assert.equal(report.status, 'pass');
    assert.equal(probeResult.code, 0, probeResult.stderr);
    const resultLine = probeResult.stdout.split('\n').find((line) => line.startsWith('PROBE_RESULT '));
    assert.ok(resultLine, `missing probe result in stdout: ${probeResult.stdout}`);
    const evidence = JSON.parse(resultLine.slice('PROBE_RESULT '.length)) as {
      intervals: Array<{ startedAt: number; endedAt: number; outcome: string }>;
      counts: { ok: number; busy: number; error: number };
    };
    assert.equal(evidence.counts.error, 0, JSON.stringify(evidence));
    assert.ok(evidence.counts.ok > 0, 'probe proves the database is writable when the migration lock is not held');
    assert.ok(evidence.counts.busy > 0, 'concurrent writer transactions must be rejected with SQLITE_BUSY/database locked while EM-7 holds its write exclusion');
    const overlapMs = evidence.intervals
      .filter((interval) => interval.outcome === 'busy')
      .reduce((total, interval) => total + Math.max(0, Math.min(interval.endedAt, migrationFinishedAt) - Math.max(interval.startedAt, migrationStartedAt)), 0);
    assert.ok(overlapMs > 0, `no database-level writer denial overlaps the migration window ${migrationStartedAt}..${migrationFinishedAt}: ${JSON.stringify(evidence)}`);
    const finalInterval = evidence.intervals.at(-1);
    assert.equal(finalInterval?.outcome, 'ok', 'writer exclusion is released after the atomic migration instead of deadlocking the database');
    assert.equal(userVersion(db), EXACT_MONEY_EM7_SCHEMA_VERSION);
  } finally {
    probe?.kill();
    artifactCleanup?.();
    db.close();
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // Windows may release SQLite file handles shortly after the child process exit event.
    }
  }
});

test('EM-7 rollback after a post-rebuild lineage invariant failure restores the pre-rebuild schema and rows', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  db.exec('PRAGMA foreign_keys = OFF');
  db.prepare(`INSERT INTO fraud_sale_line_evidence(movement_id,sale_ref,item_id,qty_units,list_unit_price_minor,unit_price_minor,discount_percent_units,unit_cost_minor,evidence_schema_version,created_at)
    VALUES (999999,'em0-sale-1',1,1000000,1500000,1500000,0,900000,1,'2026-01-05T00:00:00.000Z')`).run();
  db.exec('PRAGMA foreign_keys = ON');
  const movementCountBefore = Number((db.prepare('SELECT COUNT(*) c FROM movements').get() as { c: number }).c);
  assert.throws(() => runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash)), /invariant|foreign key|lineage/i);
  assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM movements').get() as { c: number }).c), movementCountBefore);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM fraud_sale_line_evidence WHERE movement_id=999999').get() as { c: number }).c), 1);
  assert.equal(tableSql(db, 'movements').includes('unit_price_minor'), false);
  db.close();
});

test('EM-7 cash-session trigger protects exact opening evidence during the single close transition', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash));

  assert.throws(() => db.prepare(`UPDATE cash_sessions SET
      closed_at='2026-01-05T18:00:00.000Z', expected_cash=110000, counted_cash=110000, difference=0, closed_by='em0-owner', close_idempotency_key='em7-close-902',
      expected_cash_minor=11000000, counted_cash_minor=11000000, difference_minor=0, opening_float_minor=opening_float_minor+1
    WHERE id=902`).run(), /cash session closed rows immutable/i);

  assert.throws(() => db.prepare(`UPDATE cash_sessions SET
      closed_at='2026-01-05T18:00:00.000Z', expected_cash=110000, counted_cash=110000, difference=0, closed_by='em0-owner', close_idempotency_key='em7-close-902-legacy-only'
    WHERE id=902`).run(), /cash session closed rows immutable/i);

  db.prepare(`UPDATE cash_sessions SET
      closed_at='2026-01-05T18:00:00.000Z', expected_cash=110000, counted_cash=110000, difference=0, closed_by='em0-owner', close_idempotency_key='em7-close-902',
      expected_cash_minor=11000000, counted_cash_minor=11000000, difference_minor=0
    WHERE id=902`).run();
  const closed = row(db, 'SELECT closed_at,expected_cash_minor,counted_cash_minor,difference_minor FROM cash_sessions WHERE id=902');
  assert.equal(closed.closed_at, '2026-01-05T18:00:00.000Z');
  assert.equal(closed.expected_cash_minor, 11000000n);
  db.close();
});

test('EM-7 refuses destructive DDL without explicit fresh backup evidence or with a mismatched EM-6 hash lock', () => {
  const withoutEvidence = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(withoutEvidence);
  const em6Hash = migrateThroughEm6(withoutEvidence);
  assert.throws(() => runExactMoneyEm7Migration(withoutEvidence, { actor: 'em7-test', process: 'node-test' }), /precondition evidence is required/i);
  assert.equal(userVersion(withoutEvidence), EXACT_MONEY_EM6_SCHEMA_VERSION);
  withoutEvidence.close();

  const mismatched = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(mismatched);
  migrateThroughEm6(mismatched);
  const options = em7Options(mismatched, '9'.repeat(64));
  assert.throws(() => runExactMoneyEm7Migration(mismatched, options), /report hash does not match|EM-6 report hash/i);
  assert.equal(userVersion(mismatched), EXACT_MONEY_EM6_SCHEMA_VERSION);
  assert.equal(tableSql(mismatched, 'payment_allocations').includes('amount_minor'), false);
  mismatched.close();
  assert.match(em6Hash, /^[a-f0-9]{64}$/);
});

test('EM-7 reconciles monetary tender and financing allocations separately, not merely by total allocation sum', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.exec('DROP TRIGGER payment_allocations_no_update');
  db.prepare('UPDATE payment_allocations SET amount=20000 WHERE id=3').run();
  db.prepare('UPDATE payment_allocations SET amount=55000 WHERE id=4').run();
  const em6ReportHash = migrateThroughEm6(db);
  assert.throws(() => runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash)), /monetary tender|financing|payment allocations/i);
  assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  db.close();
});

test('EM-7 rejects backup evidence outside the approved execution window instead of accepting hash-shaped attestation', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  const options = em7Options(db, em6ReportHash);
  const staleBackupCreatedAt = new Date(Date.parse(options.executionEvidence.executionWindow.startedAt) - 10 * 60_000).toISOString();
  db.prepare("UPDATE backup_inventory SET created_at=? WHERE id='em7-backup'").run(staleBackupCreatedAt);
  try {
    assert.throws(() => runExactMoneyEm7Migration(db, options), /fresh|execution window|backup/i);
    assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  } finally {
    options.artifactCleanup();
    db.close();
  }
});

test('EM-7 preserves exact split provenance instead of presenting derived inference as observed fact', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  const report = runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash));
  assert.equal(report.status, 'pass');
  const rows = db.prepare("SELECT ref_id, split_provenance, split_provenance_evidence_hash FROM sale_documents ORDER BY ref_id").all() as Array<Record<string, unknown>>;
  assert.equal(rows.length, 4);
  assert.ok(rows.every((entry) => entry.split_provenance === 'legacy_reconciled_inference' && entry.split_provenance_evidence_hash === null));
  assert.ok(rows.some((entry) => entry.ref_id === 'em0-sale-credit'));
  const columnReports = db.prepare(`SELECT column_name,target_column,converted_count,already_exact_count,owner_corrected_count
    FROM exact_money_migration_column_reports WHERE slice_id='em7' AND table_name='sale_documents' ORDER BY column_name`).all() as Array<Record<string, unknown>>;
  const tendered = columnReports.find((entry) => entry.target_column === 'total_tendered_minor');
  const financed = columnReports.find((entry) => entry.target_column === 'total_financed_minor');
  const compatibilityPaid = columnReports.find((entry) => entry.target_column === 'total_paid_minor');
  assert.ok(tendered && financed && compatibilityPaid, 'split and compatibility conversion report rows exist');
  assert.equal(tendered.converted_count, 4);
  assert.equal(tendered.already_exact_count, 0);
  assert.equal(tendered.owner_corrected_count, 0);
  assert.equal(financed.converted_count, 4);
  db.close();
});

test('EM-7 requires explicit owner decision evidence when v14 exact split facts conflict with legacy projection', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,total_tendered_minor,total_financed_minor,change_minor)
    VALUES ('em0-sale-conflict','em0-sale-conflict-key',1,902,100000,100000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z',9999900,100,0)`).run();
  const em6ReportHash = migrateThroughEm6(db);
  assert.throws(() => runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash)), /owner decision|owner_corrected/i);
  assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  db.close();
});

test('EM-7 applies canonical owner-corrected split evidence with explicit provenance binding', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,total_tendered_minor,total_financed_minor,change_minor)
    VALUES ('em0-sale-conflict','em0-sale-conflict-key',1,902,100000,100000,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z',9999900,100,0)`).run();
  db.prepare("INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES (5,'em0-sale-conflict','cash',NULL,100000,'em0-pay-conflict','2026-01-05T00:00:00.000Z')").run();
  const em6ReportHash = migrateThroughEm6(db);
  const report = runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash, [{
    saleRef: 'em0-sale-conflict', totalTenderedMinor: '10000000', totalFinancedMinor: '0', changeMinor: '0',
    reason: 'owner reviewed v14 projection conflict and retained the reconciled canonical tender facts', approvedBy: 'em0-owner',
  }]));
  assert.equal(report.status, 'pass');
  const corrected = row(db, "SELECT split_provenance, split_provenance_evidence_hash FROM sale_documents WHERE ref_id='em0-sale-conflict'");
  assert.equal(corrected.split_provenance, 'owner_corrected');
  assert.match(String(corrected.split_provenance_evidence_hash), /^[a-f0-9]{64}$/);
  db.close();
});

test('EM-7 derives financing reconciliation from payment-channel metadata rather than the customer_credit literal', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare(`INSERT INTO payment_channels(code,name,requires_bank,affects_cash_drawer,active,sort_order,creates_receivable,usable_for_receivable_payment,usable_for_credit_sale,combination_policy_json)
    VALUES ('store_credit','Store credit',0,0,1,98,1,0,1,'{"role":"financing","monetary":false}')`).run();
  db.prepare(`INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at)
    VALUES ('em0-sale-store-credit','em0-sale-store-credit-key',1,902,10000,0,0,'em0-owner','em0-device','2026-01-05T00:00:00.000Z')`).run();
  db.prepare("INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES (6,'em0-sale-store-credit','store_credit',NULL,10000,'em0-pay-store-credit','2026-01-05T00:00:00.000Z')").run();
  const em6ReportHash = migrateThroughEm6(db);
  const report = runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash));
  assert.equal(report.status, 'pass');
  const sale = row(db, "SELECT total_tendered_minor,total_financed_minor FROM sale_documents WHERE ref_id='em0-sale-store-credit'");
  assert.deepEqual(sale, { total_tendered_minor: 0n, total_financed_minor: 1000000n });
  db.close();
});

test('EM-7 fails closed when payment-channel combination policy conflicts with financing metadata', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare("UPDATE payment_channels SET combination_policy_json='{\"role\":\"financing\",\"monetary\":true}' WHERE code='customer_credit'").run();
  const em6ReportHash = migrateThroughEm6(db);
  assert.throws(() => runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash)), /metadata conflicts|combination policy/i);
  assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  db.close();
});

test('EM-7 close invariant rejects exact cash arithmetic that does not satisfy counted minus expected equals difference', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  const report = runExactMoneyEm7Migration(db, em7Options(db, em6ReportHash));
  assert.equal(report.status, 'pass');
  assert.throws(() => db.prepare(`UPDATE cash_sessions SET
    closed_at='2026-01-05T18:00:00.000Z', expected_cash=100000, counted_cash=100000, difference=5000,
    close_note='invalid arithmetic', closed_by='em0-owner', close_idempotency_key='em0-close-902-invalid',
    expected_cash_minor=10000000, counted_cash_minor=10000000, difference_minor=500000
    WHERE id=902`).run(), /CHECK constraint|cash session exact|arithmetic/i);
  db.close();
});

test('EM-7 rejects a canonical precondition artifact whose bytes do not match the supplied hash', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const em6ReportHash = migrateThroughEm6(db);
  const options = em7Options(db, em6ReportHash);
  appendFileSync(options.executionEvidence.evidence.artifacts.semanticSnapshot.path, ' ');
  try {
    assert.throws(() => runExactMoneyEm7Migration(db, options), /byte hash|artifact/i);
    assert.equal(userVersion(db), EXACT_MONEY_EM6_SCHEMA_VERSION);
  } finally {
    options.artifactCleanup();
    db.close();
  }
});
