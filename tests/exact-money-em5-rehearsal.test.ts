import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { runExactMoneyRehearsalMigration, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION } from '../src/db/exact-money-rehearsal.ts';
import { prepareApplicationRuntime } from '../src/runtime/environment.ts';
import { createExactMoneyRehearsalSnapshot, restoreExactMoneyRehearsalSnapshot } from '../scripts/em5-restore-drill-lib.ts';
import { buildExactMoneyPreMigrationFixture, createExactMoneyFixtureDatabaseFile } from './helpers/exact-money-pre-migration-fixture.ts';

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

async function stopChildProcess(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const wait = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
  await Promise.race([exited, wait(2000)]);
  if (child.exitCode === null) {
    child.kill('SIGKILL');
    await Promise.race([exited, wait(2000)]);
  }
}

test('EM-5 migration runner runs a lane-local TypeScript migration inside the migration transaction', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  applyMigrations(db, SCHEMA_VERSION + 1, {
    typeScriptMigrations: [{
      version: SCHEMA_VERSION + 1,
      label: 'em5-runner-probe',
      apply: (migrationDb) => {
        migrationDb.exec('CREATE TABLE em5_runner_probe(id INTEGER PRIMARY KEY)');
      },
    }],
  });
  assert.equal(userVersion(db), SCHEMA_VERSION + 1);
  assert.equal(tableExists(db, 'em5_runner_probe'), true);
  db.close();
});


function integerValue(db: DatabaseSync, sql: string, ...params: readonly SQLInputValue[]): bigint {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const row = statement.get(...params) as Record<string, unknown> | undefined;
  if (!row) throw new Error('missing integer probe row');
  const value = Object.values(row)[0];
  if (typeof value !== 'bigint') throw new Error('probe did not read sqlite integer as bigint');
  return value;
}

test('EM-5 clean fixture conversion is deterministic and writes exact mutable copies', () => {
  const first = new DatabaseSync(':memory:');
  const second = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(first);
  buildExactMoneyPreMigrationFixture(second);
  const firstReport = runExactMoneyRehearsalMigration(first);
  const secondReport = runExactMoneyRehearsalMigration(second);
  assert.deepEqual(firstReport, secondReport);
  assert.equal(firstReport.status, 'pass');
  assert.equal(firstReport.schemaVersionBefore, SCHEMA_VERSION);
  assert.equal(firstReport.schemaVersionAfter, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);
  assert.equal(userVersion(first), EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);

  assert.equal(integerValue(first, 'SELECT price_minor FROM items WHERE id=1'), 1500000n);
  assert.equal(integerValue(first, 'SELECT opening_float_minor FROM cash_sessions WHERE id=901'), 25000000n);
  assert.equal(integerValue(first, 'SELECT difference_minor FROM cash_sessions WHERE id=901'), -100000n);
  assert.equal(integerValue(first, 'SELECT amount_minor FROM receivable_reminder_outbox_items WHERE id=?', 'em0-outbox-pending'), 12500000n);

  const itemColumn = firstReport.columns.find((column) => column.table === 'items' && column.column === 'price');
  assert.ok(itemColumn);
  assert.equal(itemColumn.scannedCount, 3);
  assert.equal(itemColumn.convertedCount, 3);
  assert.equal(itemColumn.rejectedCount, 0);
  assert.match(itemColumn.exactOutputHash, /^[a-f0-9]{64}$/);
  assert.equal(itemColumn.rows.every((row) => row.proposedOwnerAction === 'none'), true);
  const provenance = firstReport.provenanceInventory.map((entry) => [entry.table, entry.provenanceClass]);
  assert.ok(provenance.some(([table, klass]) => table === 'movements' && klass === 'mixed_exact_target_columns_partially_backfilled'));
  assert.ok(provenance.some(([table, klass]) => table === 'fraud_sale_line_evidence' && klass === 'exact_integer_legacy_derived_capture'));
  assert.ok(provenance.some(([table, klass]) => table === 'sales_return_lines' && klass === 'exact_decimal_text_legacy_derived_evidence'));
  assert.ok(provenance.some(([table, klass]) => table === 'stock_opname_count_observations' && klass === 'born_exact_greenfield'));
  const movementInventory = firstReport.provenanceInventory.find((entry) => entry.table === 'movements');
  assert.equal(movementInventory?.detailCounts.rows, 11);
  assert.equal(movementInventory?.detailCounts.qtyExactRows, 2);
  assert.equal(movementInventory?.detailCounts.qtyExactNullRows, 9);
  assert.equal(movementInventory?.detailCounts.salesReturnInventoryMovementRows, 2);
  assert.equal(movementInventory?.detailCounts.salesReturnInventoryMovementLegacyOnlyRows, 1);
  assert.equal(movementInventory?.detailCounts.salesReturnReversalMovementRows, 1);
  assert.equal(movementInventory?.detailCounts.salesReturnReversalMovementLegacyOnlyRows, 1);
  assert.ok((firstReport.provenanceInventory.find((entry) => entry.table === 'fraud_sale_line_evidence')?.rowCount ?? 0) > 0);
  assert.ok((firstReport.provenanceInventory.find((entry) => entry.table === 'sales_return_lines')?.rowCount ?? 0) > 0);
  assert.ok((firstReport.provenanceInventory.find((entry) => entry.table === 'stock_opname_count_observations')?.rowCount ?? 0) > 0);
  assert.ok((firstReport.provenanceInventory.find((entry) => entry.table === 'inventory_adjustments')?.rowCount ?? 0) > 0);
  assert.ok((firstReport.provenanceInventory.find((entry) => entry.table === 'refund_allocations')?.rowCount ?? 0) > 0);
  assert.ok((firstReport.provenanceInventory.find((entry) => entry.table === 'fraud_policy_versions')?.rowCount ?? 0) > 0);
  first.close();
  second.close();
});

test('EM-5 existing exact movement evidence must agree exactly with legacy companion or fail closed', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare(`INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled)
    VALUES (12,'sale',1,-1.25,1,NULL,NULL,'2026-01-05T00:00:00.000Z','em0-device','em0-exact-conflict',NULL,NULL,NULL,NULL,'exact conflict fixture','em0-owner',-1250001)`).run();
  let failure: unknown;
  try { runExactMoneyRehearsalMigration(db); } catch (error) { failure = error; }
  assert.ok(failure instanceof Error);
  const report = (failure as { report?: any }).report;
  assert.ok(report);
  assert.equal(report.status, 'failed_closed');
  const qtyColumn = report.columns.find((column: any) => column.table === 'movements' && column.column === 'qty');
  const row = qtyColumn.rows.find((entry: any) => entry.rowId === '12');
  assert.equal(row.outcome, 'rejected');
  assert.equal(row.proposedOwnerAction, 'manual_correction_required');
  assert.match(row.rejectionReason, /conflict|agree|exact/i);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(tableExists(db, 'exact_money_rehearsal_movement_staging'), false);
  db.close();
});

test('EM-5 immutable staging and rebuild preserve evidence identity, exact values, nulls, and immutability', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  runExactMoneyRehearsalMigration(db);

  const movement = db.prepare(`SELECT * FROM exact_money_rehearsal_movements_rebuild WHERE idempotency_key='em0-repeating-discount'`).get() as Record<string, unknown>;
  assert.equal(movement.id, 3);
  assert.equal(movement.ref_id, 'em0-sale-1');
  assert.equal(movement.qty_scaled, -1000000);
  assert.equal(movement.unit_price_minor, 1500000);
  assert.equal(movement.discount_percent_scaled, 33333333);
  assert.match(String(movement.source_row_hash), /^[a-f0-9]{64}$/);
  assert.match(String(movement.exact_output_hash), /^[a-f0-9]{64}$/);
  const nullMoney = db.prepare(`SELECT unit_cost_minor,unit_price_minor,discount_percent_scaled FROM exact_money_rehearsal_movements_rebuild WHERE idempotency_key='em0-null-money'`).get() as Record<string, unknown>;
  assert.equal(nullMoney.unit_cost_minor, null);
  assert.equal(nullMoney.unit_price_minor, null);
  assert.equal(nullMoney.discount_percent_scaled, null);
  const reversal = db.prepare(`SELECT qty_scaled,reversal_of,note,actor_id,device_id,created_at FROM exact_money_rehearsal_movements_rebuild WHERE idempotency_key='em0-reversal-row'`).get() as Record<string, unknown>;
  assert.equal(reversal.qty_scaled, 1250000);
  assert.equal(reversal.reversal_of, 2);
  assert.equal(reversal.note, 'reversal fixture');

  const sale = db.prepare(`SELECT * FROM exact_money_rehearsal_sale_documents_rebuild WHERE ref_id='em0-sale-credit'`).get() as Record<string, unknown>;
  assert.equal(sale.total_minor, 7500000);
  assert.equal(sale.total_paid_minor, 2500000);
  assert.equal(sale.change_amount_minor, 0);
  assert.equal(sale.customer_id, null);
  const payment = db.prepare(`SELECT amount_minor,sale_ref,channel_code,idempotency_key FROM exact_money_rehearsal_payment_allocations_rebuild WHERE id=2`).get() as Record<string, unknown>;
  assert.equal(payment.amount_minor, 4000000);
  assert.equal(payment.sale_ref, 'em0-sale-1');
  assert.equal(payment.channel_code, 'qris');

  assert.throws(() => db.prepare(`UPDATE exact_money_rehearsal_movements_rebuild SET qty_scaled=1 WHERE id=3`).run(), /immutable/);
  assert.throws(() => db.prepare(`DELETE FROM exact_money_rehearsal_sale_documents_rebuild WHERE ref_id='em0-sale-1'`).run(), /immutable/);
  db.close();
});

test('EM-5 rebuild evidence preserves source foreign keys indexes and translated movement shape invariants', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  runExactMoneyRehearsalMigration(db);
  const movementFks = db.prepare("SELECT * FROM pragma_foreign_key_list('exact_money_rehearsal_movements_rebuild')").all() as Array<{ table: string }>;
  for (const target of ['items', 'locations', 'exact_money_rehearsal_movements_rebuild']) {
    assert.ok(movementFks.some((fk) => fk.table === target), `movement rebuild fk ${target}`);
  }
  const saleFks = db.prepare("SELECT * FROM pragma_foreign_key_list('exact_money_rehearsal_sale_documents_rebuild')").all() as Array<{ table: string }>;
  for (const target of ['locations', 'cash_sessions', 'customers']) {
    assert.ok(saleFks.some((fk) => fk.table === target), `sale rebuild fk ${target}`);
  }
  const paymentFks = db.prepare("SELECT * FROM pragma_foreign_key_list('exact_money_rehearsal_payment_allocations_rebuild')").all() as Array<{ table: string }>;
  for (const target of ['exact_money_rehearsal_sale_documents_rebuild', 'payment_channels', 'banks']) {
    assert.ok(paymentFks.some((fk) => fk.table === target), `payment rebuild fk ${target}`);
  }
  for (const index of ['exact_money_rehearsal_movements_item_location_idx', 'exact_money_rehearsal_movements_ref_idx', 'exact_money_rehearsal_movements_one_reversal_idx', 'exact_money_rehearsal_payment_sale_idx']) {
    assert.ok(db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='index' AND name=?").get(index), index);
  }
  assert.throws(() => db.prepare(`INSERT INTO exact_money_rehearsal_movements_rebuild(
    id,type,item_id,qty_scaled,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost_minor,unit_price_minor,discount_percent_scaled,reversal_of,note,actor_id,source_row_hash,exact_output_hash
  ) VALUES (99,'sale',1,1000000,NULL,NULL,NULL,'2026-01-05T00:00:00.000Z','em0-device','em0-invalid-shape',NULL,NULL,NULL,NULL,NULL,'em0-owner','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')`).run(), /CHECK/i);
  db.close();
});

test('EM-5 dirty-noise fixture fails closed with actionable row evidence and rolls back all rehearsal mutation', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  db.prepare(`INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id)
    VALUES (101,'sale',1,-0.30000000000000004,1,NULL,NULL,'2026-01-05T00:00:00.000Z','em0-device','em0-dirty-float',NULL,10000.000000000002,33.300000000000004,NULL,'dirty noise','em0-owner')`).run();
  let failure: unknown;
  try { runExactMoneyRehearsalMigration(db); } catch (error) { failure = error; }
  assert.ok(failure instanceof Error);
  const report = (failure as { report?: any }).report;
  assert.ok(report);
  assert.equal(report.status, 'failed_closed');
  assert.equal(report.schemaVersionAfter, SCHEMA_VERSION);
  const rejected = report.columns.flatMap((column: any) => column.rows.map((row: any) => ({ column, row }))).filter(({ row }: any) => row.outcome === 'rejected');
  assert.ok(rejected.length >= 3);
  assert.equal(rejected.every(({ row }: any) => row.scaleViolation), true);
  assert.equal(rejected.every(({ row }: any) => row.proposedOwnerAction === 'manual_correction_required'), true);
  assert.ok(rejected.some(({ row }: any) => row.unconvertibleValue === '-0.30000000000000004'));
  assert.ok(rejected.some(({ row }: any) => row.shortestRoundTripEvidence === '10000.000000000002'));
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(tableExists(db, 'exact_money_rehearsal_movement_staging'), false);
  assert.equal(db.prepare("SELECT 1 FROM pragma_table_info('items') WHERE name='price_minor'").get(), undefined);
  db.close();
});

test('EM-5 migration preserves mutable-table invariants after privileged conversion writes', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const triggerSql = () => db.prepare("SELECT name,tbl_name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('items','cash_sessions','receivable_reminder_outbox_items') ORDER BY name").all();
  const beforeTriggers = triggerSql();
  runExactMoneyRehearsalMigration(db);
  assert.deepEqual(triggerSql(), beforeTriggers);
  assert.throws(() => db.prepare('UPDATE cash_sessions SET counted_cash=499001 WHERE id=901').run(), /cash session closed rows immutable/);
  assert.throws(() => db.prepare('DELETE FROM cash_sessions WHERE id=901').run(), /closed cash sessions immutable/);
  db.close();
});

test('EM-5 lane-local TypeScript migration failure rolls back schema and user_version atomically', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.throws(() => applyMigrations(db, SCHEMA_VERSION + 1, {
    typeScriptMigrations: [{
      version: SCHEMA_VERSION + 1,
      label: 'em5-rollback-probe',
      apply: (migrationDb) => {
        migrationDb.exec('CREATE TABLE em5_rollback_probe(id INTEGER PRIMARY KEY)');
        throw new Error('probe failure');
      },
    }],
  }), /probe failure/);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  assert.equal(tableExists(db, 'em5_rollback_probe'), false);
  db.close();
});

test('EM-5 lane-local TypeScript migration steps must be explicit, contiguous, and beyond current schema', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  assert.throws(() => applyMigrations(db, SCHEMA_VERSION + 1, { typeScriptMigrations: [] }), /exactly 1 TypeScript migration/);
  assert.throws(() => applyMigrations(db, SCHEMA_VERSION + 2, {
    typeScriptMigrations: [
      { version: SCHEMA_VERSION + 1, label: 'first', apply: () => undefined },
    ],
  }), new RegExp(`target version ${SCHEMA_VERSION + 2} requires exactly 2 TypeScript migration`));
  assert.throws(() => applyMigrations(db, SCHEMA_VERSION + 2, {
    typeScriptMigrations: [
      { version: SCHEMA_VERSION + 1, label: 'first', apply: () => undefined },
      { version: SCHEMA_VERSION + 3, label: 'gap', apply: () => undefined },
    ],
  }), /contiguous/);
  assert.throws(() => applyMigrations(db, SCHEMA_VERSION, {
    typeScriptMigrations: [{ version: SCHEMA_VERSION, label: 'builtin-overlap', apply: () => undefined }],
  }), /require a lane-local target beyond the current schema version/);
  assert.equal(userVersion(db), SCHEMA_VERSION);
  db.close();
});


test('EM-5 rehearsal script migrates only database copies and writes deterministic report artifact outside the database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-script-'));
  try {
    const source = join(dir, 'source.sqlite');
    createExactMoneyFixtureDatabaseFile(source);
    const workCopy = join(dir, 'work-copy.sqlite');
    const preCopy = join(dir, 'pre-copy.sqlite');
    const reportPath = join(dir, 'em5-report.json');
    execFileSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', source, '--pre-copy', preCopy, '--work-copy', workCopy, '--report', reportPath], { stdio: 'pipe' });
    const secondReportPath = join(dir, 'em5-report-second.json');
    execFileSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', source, '--pre-copy', join(dir, 'pre-copy-second.sqlite'), '--work-copy', join(dir, 'work-copy-second.sqlite'), '--report', secondReportPath], { stdio: 'pipe' });
    const artifact = JSON.parse(readFileSync(reportPath, 'utf8')) as any;
    const secondArtifact = JSON.parse(readFileSync(secondReportPath, 'utf8')) as any;
    assert.deepEqual(secondArtifact.migrationReport, artifact.migrationReport);
    assert.equal(artifact.migrationReport.status, 'pass');
    assert.equal(artifact.copyOnly, true);
    assert.equal(artifact.productionMutation, false);
    assert.match(artifact.preCopy.sha256, /^[a-f0-9]{64}$/);
    assert.equal(artifact.migrationReport.checksum.length, 64);
    const sourceDb = new DatabaseSync(source);
    assert.equal(userVersion(sourceDb), SCHEMA_VERSION);
    assert.equal(tableExists(sourceDb, 'exact_money_rehearsal_movement_staging'), false);
    sourceDb.close();
    const workDb = new DatabaseSync(workCopy);
    assert.equal(userVersion(workDb), EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);
    assert.equal(tableExists(workDb, 'exact_money_rehearsal_movement_staging'), true);
    workDb.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('EM-5 rehearsal script writes fail-closed dirty cleansing artifact without migrating the work copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-script-dirty-'));
  try {
    const source = join(dir, 'source.sqlite');
    createExactMoneyFixtureDatabaseFile(source, true);
    const workCopy = join(dir, 'work-copy.sqlite');
    const preCopy = join(dir, 'pre-copy.sqlite');
    const reportPath = join(dir, 'dirty-report.json');
    const result = spawnSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', source, '--pre-copy', preCopy, '--work-copy', workCopy, '--report', reportPath], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(reportPath), true);
    const artifact = JSON.parse(readFileSync(reportPath, 'utf8')) as any;
    assert.equal(artifact.migrationReport.status, 'failed_closed');
    assert.equal(artifact.failure.code, 'exact_money_rehearsal_failed_closed');
    const rejected = artifact.migrationReport.columns.flatMap((column: any) => column.rows).filter((row: any) => row.outcome === 'rejected');
    assert.ok(rejected.length >= 3);
    assert.equal(rejected.every((row: any) => row.proposedOwnerAction === 'manual_correction_required'), true);
    const workDb = new DatabaseSync(workCopy);
    assert.equal(userVersion(workDb), SCHEMA_VERSION);
    assert.equal(tableExists(workDb, 'exact_money_rehearsal_movement_staging'), false);
    workDb.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('EM-5 rehearsal script refuses a missing or non-current source without creating or migrating it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-script-missing-'));
  try {
    const missing = join(dir, 'missing.sqlite');
    const result = spawnSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', missing, '--pre-copy', join(dir, 'pre.sqlite'), '--work-copy', join(dir, 'work.sqlite'), '--report', join(dir, 'report.json')], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(missing), false);
    assert.equal(existsSync(join(dir, 'pre.sqlite')), false);
    assert.equal(existsSync(join(dir, 'work.sqlite')), false);

    const stale = join(dir, 'stale.sqlite');
    const staleDb = new DatabaseSync(stale);
    staleDb.close();
    const staleResult = spawnSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', stale, '--pre-copy', join(dir, 'stale-pre.sqlite'), '--work-copy', join(dir, 'stale-work.sqlite'), '--report', join(dir, 'stale-report.json')], { encoding: 'utf8' });
    assert.notEqual(staleResult.status, 0);
    assert.match(staleResult.stderr, /schema|current|version/i);
    assert.equal(existsSync(join(dir, 'stale-pre.sqlite')), false);
    assert.equal(existsSync(join(dir, 'stale-work.sqlite')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('EM-5 rehearsal script never overwrites an existing work-copy path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-script-no-overwrite-'));
  try {
    const source = join(dir, 'source.sqlite');
    createExactMoneyFixtureDatabaseFile(source);
    const workCopy = join(dir, 'work-copy.sqlite');
    writeFileSync(workCopy, 'sentinel-not-a-database');
    const result = spawnSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', source, '--pre-copy', join(dir, 'pre.sqlite'), '--work-copy', workCopy, '--report', join(dir, 'report.json')], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.equal(readFileSync(workCopy, 'utf8'), 'sentinel-not-a-database');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('EM-5 two-process startup and reminder scheduler are blocked fail-closed while another writer holds the database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-process-lock-'));
  let holder: ReturnType<typeof spawn> | undefined;
  try {
    const dbPath = join(dir, 'fixture.sqlite');
    createExactMoneyFixtureDatabaseFile(dbPath);
    const probeSource = `import { prepareApplicationRuntime } from './src/runtime/environment.ts';
const runtime = prepareApplicationRuntime({ env: process.env, lockTimeoutMs: 200 });
console.log('runtime-ready');
if (process.env.EM5_HOLD === '1') setInterval(() => undefined, 1000);
else runtime.close();`;
    holder = spawn(process.execPath, ['--input-type=module', '-e', probeSource], {
      cwd: process.cwd(),
      env: { ...process.env, KASIR_DB: dbPath, EM5_HOLD: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('first runtime did not become ready')), 15_000);
      holder!.stdout!.on('data', (chunk) => {
        if (String(chunk).includes('runtime-ready')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      holder!.once('exit', (code) => reject(new Error(`first runtime exited early: ${String(code)}`)));
    });

    const second = spawnSync(process.execPath, ['--input-type=module', '-e', probeSource], {
      cwd: process.cwd(),
      env: { ...process.env, KASIR_DB: dbPath, EM5_HOLD: '0' },
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert.notEqual(second.status, 0);
    assert.match(second.stderr, /database_process_locked/);

    const scheduler = spawnSync(process.execPath, ['src/receivable-reminders/cli.ts', '--daily', '--db', dbPath], {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert.notEqual(scheduler.status, 0);
    assert.match(scheduler.stderr, /Sudah ada proses KasirSendiri|database_process_locked/);
  } finally {
    if (holder) await stopChildProcess(holder);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});


test('EM-5 restore drills restore pre-migration backup into v19 app and post-migration backup into lane-local v20 rehearsal app', () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-restore-'));
  try {
    const source = join(dir, 'source.sqlite');
    createExactMoneyFixtureDatabaseFile(source);
    const preSnapshot = createExactMoneyRehearsalSnapshot(source, join(dir, 'pre-migration-backup.sqlite'));
    assert.equal(preSnapshot.schemaVersion, SCHEMA_VERSION);

    const preRestore = join(dir, 'pre-restore.sqlite');
    const preVerification = restoreExactMoneyRehearsalSnapshot(preSnapshot, preRestore, SCHEMA_VERSION);
    assert.equal(preVerification.result, 'pass');
    const preRuntime = prepareApplicationRuntime({ env: { KASIR_DB: preRestore }, lockTimeoutMs: 200 });
    assert.equal((preRuntime.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, SCHEMA_VERSION);
    preRuntime.close();

    const preCopy = join(dir, 'pre-copy.sqlite');
    const workCopy = join(dir, 'post-migration.sqlite');
    const migrationReport = join(dir, 'migration-report.json');
    execFileSync(process.execPath, ['scripts/em5-rehearse-migration.ts', '--db', source, '--pre-copy', preCopy, '--work-copy', workCopy, '--report', migrationReport], { stdio: 'pipe' });
    const postSnapshot = createExactMoneyRehearsalSnapshot(workCopy, join(dir, 'post-migration-backup.sqlite'));
    assert.equal(postSnapshot.schemaVersion, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);

    const postRestore = join(dir, 'post-restore.sqlite');
    const postVerification = restoreExactMoneyRehearsalSnapshot(postSnapshot, postRestore, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION);
    assert.equal(postVerification.result, 'pass');
    const counts = postVerification.rehearsalCounts!;
    assert.equal(counts.movements, 11);
    assert.equal(counts.movementStaging, 11);
    assert.equal(counts.movementRebuild, 11);
    assert.ok(counts.saleDocuments >= 2);
    assert.equal(counts.saleStaging, counts.saleDocuments);
    assert.equal(counts.saleRebuild, counts.saleDocuments);
    assert.equal(counts.paymentAllocations, 4);
    assert.equal(counts.paymentStaging, 4);
    assert.equal(counts.paymentRebuild, 4);
    assert.throws(() => prepareApplicationRuntime({ env: { KASIR_DB: postRestore }, lockTimeoutMs: 200 }), /schema_newer_than_application|newer than migration target/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('EM-5 restore drill never overwrites an existing restore path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'em5-restore-no-overwrite-'));
  try {
    const source = join(dir, 'source.sqlite');
    createExactMoneyFixtureDatabaseFile(source);
    const snapshot = createExactMoneyRehearsalSnapshot(source, join(dir, 'snapshot.sqlite'));
    const restorePath = join(dir, 'restore.sqlite');
    writeFileSync(restorePath, 'sentinel-not-a-database');
    assert.throws(() => restoreExactMoneyRehearsalSnapshot(snapshot, restorePath, SCHEMA_VERSION));
    assert.equal(readFileSync(restorePath, 'utf8'), 'sentinel-not-a-database');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('EM-5 lane-local runner can advance an existing lane database with only missing TypeScript steps', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  applyMigrations(db, SCHEMA_VERSION + 1, {
    typeScriptMigrations: [{
      version: SCHEMA_VERSION + 1,
      label: 'lane-v20',
      apply: (migrationDb) => migrationDb.exec('CREATE TABLE em5_lane_v20(id INTEGER PRIMARY KEY)'),
    }],
  });
  applyMigrations(db, SCHEMA_VERSION + 2, {
    typeScriptMigrations: [{
      version: SCHEMA_VERSION + 2,
      label: 'lane-v21',
      apply: (migrationDb) => migrationDb.exec('CREATE TABLE em5_lane_v21(id INTEGER PRIMARY KEY)'),
    }],
  });
  assert.equal(userVersion(db), SCHEMA_VERSION + 2);
  assert.equal(tableExists(db, 'em5_lane_v20'), true);
  assert.equal(tableExists(db, 'em5_lane_v21'), true);
  db.close();
});
