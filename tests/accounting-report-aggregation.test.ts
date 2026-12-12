import test from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import {
  buildIncomeStatementAggregateQuery,
  buildTrialBalanceAggregateQuery,
  incomeStatement,
  trialBalance,
} from '../src/accounting/read-models.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import { reportAggregationMigrationV23Step } from '../src/db/report-aggregation-migration.ts';

function insertAccount(db: DatabaseSync, code: string, name: string, type: 'revenue' | 'income', normalBalance: 'credit'): void {
  db.prepare('INSERT INTO accounting_accounts(code, name, type, normal_balance) VALUES (?, ?, ?, ?)')
    .run(code, name, type, normalBalance);
}

function insertJournal(
  db: DatabaseSync,
  key: string,
  documentDate: string,
  lines: ReadonlyArray<readonly [accountCode: string, debitMinor: bigint, creditMinor: bigint]>,
): void {
  db.prepare(`
    INSERT INTO accounting_journal_entries(
      id, journal_no, source_type, source_id, source_event_version, document_date, posted_at,
      posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, actor_location_id, is_remote, idempotency_key
    ) VALUES (?, ?, 'sale', ?, 1, ?, ?, 'rules-sale-v1', ?, 'report-owner', 'report-device', 1, 0, ?)
  `).run(`jrn_report_${key}`, `JRN/REPORT/${key}`, `sale-${key}`, documentDate, `${documentDate}T00:00:00.000Z`, `hash-${key}`, `key-${key}`);
  const lineInsert = db.prepare(`
    INSERT INTO accounting_journal_lines(
      journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot,
      normal_balance_snapshot, debit_minor, credit_minor, location_id
    ) VALUES (?, ?, ?, 'test.slot', ?, ?, ?, ?, ?, 1)
  `);
  for (const [index, [accountCode, debitMinor, creditMinor]] of lines.entries()) {
    const account = db.prepare('SELECT id, code, name, normal_balance FROM accounting_accounts WHERE code = ?').get(accountCode) as
      { id: number; code: string; name: string; normal_balance: string } | undefined;
    if (account === undefined) throw new Error(`missing fixture account ${accountCode}`);
    lineInsert.run(`jrn_report_${key}`, index + 1, account.id, account.code, account.name, account.normal_balance, debitMinor, creditMinor);
  }
}

function seedReportFixture(db: DatabaseSync): void {
  insertAccount(db, '4001', 'Penjualan Lain', 'revenue', 'credit');
  insertAccount(db, '6000', 'Pendapatan Lain-lain', 'income', 'credit');
  insertJournal(db, 'sale-early', '2026-01-02', [
    ['1000', 700n, 0n],
    ['4001', 0n, 700n],
  ]);
  insertJournal(db, 'sale-later', '2026-01-04', [
    ['1000', 500n, 0n],
    ['4000', 0n, 500n],
  ]);
  insertJournal(db, 'discount', '2026-01-05', [
    ['4100', 100n, 0n],
    ['1000', 0n, 100n],
  ]);
  insertJournal(db, 'expense', '2026-01-06', [
    ['5000', 250n, 0n],
    ['1000', 0n, 250n],
  ]);
  insertJournal(db, 'other-income', '2026-01-07', [
    ['1000', 50n, 0n],
    ['6000', 0n, 50n],
  ]);
}

test('trial balance treats asOf as an inclusive upper-bound alias for to', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'report-owner', roleKey: 'owner', locationId: null });
  seedReportFixture(db);

  const report = trialBalance(db, owner, { asOf: '2026-01-03', locationId: 1 } as Parameters<typeof trialBalance>[2]);

  assert.equal(report.filter.to, '2026-01-03');
  assert.equal(report.rows.find((row) => row.accountCode === '1000')?.balanceMinor, '700');
  assert.equal(report.rows.find((row) => row.accountCode === '4001')?.balanceMinor, '700');
  assert.equal(report.rows.find((row) => row.accountCode === '4000')?.balanceMinor, '0');
  assert.equal(report.totals.debitMinor, '700');
  assert.equal(report.totals.creditMinor, '700');
});

test('trial balance documents to and asOf as one non-conflicting upper-bound contract', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'report-owner', roleKey: 'owner', locationId: null });
  seedReportFixture(db);

  const byTo = trialBalance(db, owner, { to: '2026-01-03', locationId: 1 });
  const byAsOf = trialBalance(db, owner, { asOf: '2026-01-03', locationId: 1 } as Parameters<typeof trialBalance>[2]);
  assert.deepEqual(byAsOf.rows, byTo.rows);
  assert.deepEqual(byAsOf.totals, byTo.totals);
  assert.throws(
    () => trialBalance(db, owner, { asOf: '2026-01-03', to: '2026-01-04', locationId: 1 } as Parameters<typeof trialBalance>[2]),
    /asOf and to conflict/,
  );
});

test('income statement returns exact known aggregates ordered by account code inside each section', () => {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'report-owner', roleKey: 'owner', locationId: null });
  seedReportFixture(db);

  const report = incomeStatement(db, owner, { from: '2026-01-01', to: '2026-01-31', locationId: 1 });

  assert.deepEqual(report.sections.revenue.map((row) => [row.accountCode, row.amountMinor]), [
    ['4000', '500'],
    ['4001', '700'],
  ]);
  assert.deepEqual(report.sections.contraRevenue.map((row) => [row.accountCode, row.amountMinor]), [['4100', '100']]);
  assert.deepEqual(report.sections.expense.map((row) => [row.accountCode, row.amountMinor]), [['5000', '250']]);
  assert.deepEqual(report.sections.income.map((row) => [row.accountCode, row.amountMinor]), [['6000', '50']]);
  assert.equal(report.totals.grossRevenueMinor, '1200');
  assert.equal(report.totals.contraRevenueMinor, '100');
  assert.equal(report.totals.netRevenueMinor, '1100');
  assert.equal(report.totals.otherIncomeMinor, '50');
  assert.equal(report.totals.expenseMinor, '250');
  assert.equal(report.totals.netIncomeMinor, '900');
});

function explainPlan(db: DatabaseSync, query: { sql: string; params: readonly unknown[] }): string {
  return (db.prepare(`EXPLAIN QUERY PLAN ${query.sql}`).all(...query.params as never[]) as Array<{ detail: string }>)
    .map((row) => row.detail)
    .join('\n');
}

test('report aggregation queries aggregate in SQL and keep raw journal-line ordering out of the plan', () => {
  const db = openIdentityTestDb();
  const trialQuery = buildTrialBalanceAggregateQuery({ locationId: null, to: '2026-01-31' });
  const incomeQuery = buildIncomeStatementAggregateQuery({ locationId: null, from: '2026-01-01', to: '2026-01-31' });

  for (const query of [trialQuery, incomeQuery]) {
    assert.match(query.sql, /SUM\(l\.debit_minor\)/);
    assert.match(query.sql, /SUM\(l\.credit_minor\)/);
    assert.doesNotMatch(query.sql, /ORDER BY e\.document_date|ORDER BY e\.posted_at|l\.line_no/);
  }
  assert.match(trialQuery.sql, /GROUP BY l\.account_id/);
  assert.match(incomeQuery.sql, /GROUP BY a\.id/);

  const trialPlan = explainPlan(db, trialQuery);
  const incomePlan = explainPlan(db, incomeQuery);
  assert.match(trialPlan, /SCAN l USING INDEX accounting_journal_lines_account_idx/);
  assert.match(incomePlan, /SCAN a\nSEARCH l USING INDEX accounting_journal_lines_account_idx/);
  assert.doesNotMatch(trialPlan, /USE TEMP B-TREE FOR ORDER BY/);
  assert.doesNotMatch(incomePlan, /USE TEMP B-TREE FOR ORDER BY/);
  assert.doesNotMatch(incomePlan, /USE TEMP B-TREE FOR GROUP BY/);
});

test('v23 migration creates the measured location-account covering index for scoped reports', () => {
  const db = openIdentityTestDb();
  assert.equal(reportAggregationMigrationV23Step.version, 23);
  // v23 index is applied through the production migration chain in openIdentityTestDb; direct step application would duplicate it.

  const index = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'accounting_journal_lines_location_account_cover_idx'").get() as { name: string } | undefined;
  assert.equal(index?.name, 'accounting_journal_lines_location_account_cover_idx');
  const columns = (db.prepare('PRAGMA index_info(accounting_journal_lines_location_account_cover_idx)').all() as Array<{ name: string }>).map((row) => row.name);
  assert.deepEqual(columns, ['location_id', 'account_id', 'journal_id', 'debit_minor', 'credit_minor']);

  const scopedTrialPlan = explainPlan(db, buildTrialBalanceAggregateQuery({ locationId: 1, to: '2026-01-31' }));
  const scopedIncomePlan = explainPlan(db, buildIncomeStatementAggregateQuery({ locationId: 1, from: '2026-01-01', to: '2026-01-31' }));
  assert.match(scopedTrialPlan, /SEARCH l USING COVERING INDEX accounting_journal_lines_location_account_cover_idx/);
  assert.match(scopedIncomePlan, /SEARCH l USING COVERING INDEX accounting_journal_lines_location_account_cover_idx/);
});
