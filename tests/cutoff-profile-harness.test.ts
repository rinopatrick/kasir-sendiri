import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createCutoffProfileFixtureDatabase, CUTOFF_DAYS, CUTOFF_REFERENCE_NOW } from './helpers/cutoff-profile-fixture.ts';
import { evaluatePathPreflight, profileDatabaseFile } from '../ops/cutoff-profile-2026-12/profile.ts';

function fixtureFile() {
  const dir = mkdtempSync(join(tmpdir(), 'cutoff-profile-test-'));
  const dbPath = join(dir, 'fixture.sqlite');
  createCutoffProfileFixtureDatabase(dbPath);
  return { dir, dbPath };
}

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

test('path preflight uses the conservative 240-character migration probe threshold', () => {
  const short = evaluatePathPreflight('C:\\short\\kasir.sqlite', { scratchRoot: 'C:\\ops' });
  assert.equal(short.overallStatus, 'pass');
  assert.equal(short.input.status, 'pass');
  assert.ok(short.continuityProbe);
  assert.equal(short.continuityProbe.status, 'pass');

  const longInput = `C:\\${'very-long-directory\\'.repeat(15)}kasir.sqlite`;
  const long = evaluatePathPreflight(longInput);
  assert.equal(long.input.length >= 240, true);
  assert.equal(long.input.status, 'fail');
  assert.equal(long.overallStatus, 'fail');
});

test('cutoff profile reports deterministic stream histograms, open-state tails, cutoff estimates, and read-only access', () => {
  const fixture = fixtureFile();
  try {
    const beforeHash = sha256File(fixture.dbPath);
    const report = profileDatabaseFile(fixture.dbPath, { referenceNow: CUTOFF_REFERENCE_NOW });
    assert.equal(sha256File(fixture.dbPath), beforeHash);

    assert.equal(report.schemaVersion, 1);
    assert.equal(report.reference.now, CUTOFF_REFERENCE_NOW);
    assert.deepEqual(report.reference.cutoffDays, [14, 30, 62, 90]);
    assert.equal(report.pathPreflight.overallStatus, 'pass');

    assert.equal(report.streams.sales.totalRows, 6);
    assert.equal(report.streams.movements.totalRows, 6);
    assert.equal(report.streams.paymentAllocations.totalRows, 6);
    assert.equal(report.streams.journalEntries.totalRows, 6);
    assert.equal(report.streams.journalLines.totalRows, 6);
    assert.equal(report.streams.attachments.totalRows, 6);
    assert.equal(report.streams.attachmentLinks.totalRows, 6);
    assert.equal(report.streams.auditEvents.totalRows, 6);
    assert.equal(report.streams.receivableDocuments.totalRows, 4);
    assert.equal(report.streams.receivablePaymentDocuments.totalRows, 2);
    assert.equal(report.streams.receivablePaymentAllocations.totalRows, 2);
    assert.equal(report.streams.cashSessions.totalRows, 4);
    assert.equal(report.streams.stockOpnameSessions.totalRows, 4);

    assert.deepEqual(report.salesDailyHistogram, [...CUTOFF_DAYS].sort((left, right) => left.date.localeCompare(right.date)).map((day) => ({ date: day.date, count: 1 })));
    assert.deepEqual(report.streams.sales.monthly, [
      { month: '2025-09', count: 1 },
      { month: '2025-10', count: 1 },
      { month: '2025-11', count: 1 },
      { month: '2025-12', count: 2 },
      { month: '2026-01', count: 1 },
    ]);

    assert.equal(report.openReceivables.totalOpenOrPartial, 4);
    assert.deepEqual(report.openReceivables.byStatus, { open: 2, partial: 2 });
    assert.deepEqual(report.openReceivables.ageBuckets.map((bucket) => [bucket.key, bucket.open, bucket.partial]), [
      ['0-7', 1, 0],
      ['8-14', 0, 0],
      ['15-30', 1, 0],
      ['31-62', 0, 1],
      ['63-90', 0, 0],
      ['91+', 0, 1],
    ]);
    assert.equal(report.openReceivables.oldestDocumentDate, '2025-09-28');

    assert.equal(report.activeOperationalTail.cashSessions.activeCount, 3);
    assert.equal(report.activeOperationalTail.cashSessions.oldestOpenedAt, '2025-09-27T08:00:00.000Z');
    assert.deepEqual(report.activeOperationalTail.cashSessions.ageBuckets.map((bucket) => [bucket.key, bucket.count]), [
      ['0-7', 1], ['8-14', 0], ['15-30', 1], ['31-62', 0], ['63-90', 0], ['91+', 1],
    ]);
    assert.equal(report.activeOperationalTail.stockOpnameSessions.activeCount, 3);
    assert.deepEqual(report.activeOperationalTail.stockOpnameSessions.byStatus, { draft: 1, counting: 1, in_review: 1 });

    const byAge = new Map(report.cutoffEstimates.map((estimate) => [estimate.ageDays, estimate]));
    for (const ageDays of [14, 30, 62, 90]) {
      const estimate = byAge.get(ageDays);
      assert.ok(estimate, `missing cutoff estimate ${ageDays}`);
      assert.equal(estimate.rowsByStream.receivableDocuments.estimatedSelectedRows, 4);
      assert.equal(estimate.rowsByStream.cashSessions.estimatedSelectedRows >= 2, true);
      assert.equal(estimate.rowsByStream.stockOpnameSessions.estimatedSelectedRows >= 2, true);
    }
    assert.equal(byAge.get(14)?.rowsByStream.sales.timeRows, 2);
    assert.equal(byAge.get(30)?.rowsByStream.sales.timeRows, 3);
    assert.equal(byAge.get(62)?.rowsByStream.sales.timeRows, 4);
    assert.equal(byAge.get(90)?.rowsByStream.sales.timeRows, 5);
    assert.equal(byAge.get(14)?.rowsByStream.sales.referenceClosureRows, 3);
    assert.equal(byAge.get(14)?.rowsByStream.sales.estimatedSelectedRows, 5);
    assert.equal(byAge.get(30)?.rowsByStream.sales.estimatedSelectedRows, 5);
    assert.equal(byAge.get(62)?.rowsByStream.sales.estimatedSelectedRows, 5);
    assert.equal(byAge.get(90)?.rowsByStream.sales.estimatedSelectedRows, 6);
    assert.equal(byAge.get(14)?.rowsByStream.paymentAllocations.estimatedSelectedRows, 5);
    assert.equal(byAge.get(14)?.rowsByStream.movements.estimatedSelectedRows, 5);
    assert.equal(byAge.get(14)?.rowsByStream.journalEntries.estimatedSelectedRows, 5);
    assert.equal(byAge.get(14)?.rowsByStream.journalLines.estimatedSelectedRows, 5);
    assert.equal(byAge.get(14)?.rowsByStream.attachments.estimatedSelectedRows, 5);
    assert.equal(byAge.get(14)?.rowsByStream.auditEvents.estimatedSelectedRows, 5);
    assert.equal(
      byAge.get(14)?.totals.estimatedSelectedRows,
      (byAge.get(14)?.totals.timeRows ?? 0) + (byAge.get(14)?.totals.referenceClosureRows ?? 0),
    );
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test('reference clock derives from the newest business timestamp when not supplied', () => {
  const fixture = fixtureFile();
  try {
    const report = profileDatabaseFile(fixture.dbPath);
    assert.equal(report.reference.now, CUTOFF_REFERENCE_NOW);
    assert.equal(report.reference.source, 'maxObservedBusinessTimestampNextUtcMidnight');
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});

test('CLI accepts a SQLite path and emits the same machine-readable JSON report without mutating it', () => {
  const fixture = fixtureFile();
  try {
    const beforeHash = sha256File(fixture.dbPath);
    const run = spawnSync(process.execPath, [
      'ops/cutoff-profile-2026-12/run.ts',
      fixture.dbPath,
      '--reference-now',
      CUTOFF_REFERENCE_NOW,
    ], { cwd: process.cwd(), encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const report = JSON.parse(run.stdout) as { reference?: { now?: string }; streams?: { sales?: { totalRows?: number } } };
    assert.equal(report.reference?.now, CUTOFF_REFERENCE_NOW);
    assert.equal(report.streams?.sales?.totalRows, 6);
    assert.equal(sha256File(fixture.dbPath), beforeHash);
  } finally {
    rmSync(fixture.dir, { recursive: true, force: true });
  }
});
