import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import {
  balanceSheet,
  cashBankPosition,
  cashFlowReport,
  clearingAging,
  generalLedger,
  getJournalDetail,
  incomeStatement,
  inventoryValuationReconciliation,
  listJournalEntries,
  trialBalance,
} from '../src/accounting/read-models.ts';
import { postBusinessDocument } from '../src/accounting/journal-service.ts';
import {
  buildPurchaseJournalLines,
  buildSaleJournalLines,
  buildSettlementJournalLines,
  buildTransferJournalLines,
} from '../src/accounting/posting-rules.ts';
import type { JournalLineInput } from '../src/accounting/types.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';
import type { ActorContext } from '../src/identity/types.ts';

const FIXTURE_BUSINESS_DATE = '2099-01-15';

function fixture(): { db: DatabaseSync; owner: ActorContext; cashier: ActorContext; localAccountant: ActorContext } {
  const db = openIdentityTestDb();
  const owner = seedIdentityActor(db, { userId: 'owner-1', roleKey: 'owner', locationId: null });
  const cashier = seedIdentityActor(db, { userId: 'cashier-1', roleKey: 'cashier', locationId: 1 });
  const localAccountant = seedIdentityActor(db, {
    userId: 'acct-local', roleKey: null, locationId: null, locationScopeMode: 'selected', locationScopes: [1],
  });
  db.prepare("INSERT INTO auth_roles(id, key, name, description, system, active) VALUES ('role-acct-local', 'acct_local', 'Local accounting reader', 'fixture', 0, 1)").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-acct-local', 'accounting.journal.read', 'allow')").run();
  db.prepare("INSERT INTO auth_role_permissions(role_id, permission_key, effect) VALUES ('role-acct-local', 'accounting.reconciliation.read', 'allow')").run();
  db.prepare("INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES ('acct-local', 'role-acct-local', 'owner-1')").run();
  db.prepare("INSERT INTO items(id, sku, name, price) VALUES (11, 'SKU11', 'Item 11', 100000), (12, 'SKU12', 'Item 12', 50000)").run();
  db.prepare("INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key) VALUES (1, 1, 'cashier-1', 0, 'cashier-1-device', 'open-1')").run();
  db.prepare("INSERT INTO banks(id, name, kind) VALUES (1, 'BCA', 'bank')").run();
  return { db, owner, cashier, localAccountant };
}

function postJournal(db: DatabaseSync, actor: ActorContext, key: string, sourceType: string, sourceId: string, lines: JournalLineInput[]) {
  return postBusinessDocument(db, {
    sourceType,
    sourceId,
    sourceEventVersion: 1,
    documentDate: FIXTURE_BUSINESS_DATE,
    idempotencyKey: key,
    actor,
    payload: { fixture: sourceId },
    lines,
  });
}

function postCashSale(db: DatabaseSync, actor: ActorContext) {
  return postJournal(db, actor, 'sale-fixture-1', 'sale', 'sale-1', buildSaleJournalLines({
    locationId: 1,
    cashSessionId: 1,
    taxMode: 'none',
    lines: [{ itemId: 11, sourceLineId: 'sale-line-1', amountMinor: 100000n, discountMinor: 10000n, costMinor: 60000n, taxRateBasisPoints: 0 }],
    tenders: [{ channelCode: 'cash', custody: 'cash_drawer', grossMinor: 100000n, changeMinor: 10000n }],
  }));
}

test('journal list and detail expose exact immutable money strings and reversal metadata', () => {
  const { db, owner } = fixture();
  const posted = postCashSale(db, owner);
  const list = listJournalEntries(db, owner, { from: FIXTURE_BUSINESS_DATE, to: FIXTURE_BUSINESS_DATE, sourceType: 'sale' });
  assert.equal(list.entries.length, 1);
  assert.equal(list.entries[0].journalId, posted.journalId);
  assert.equal(list.entries[0].totalDebitMinor, '160000');
  assert.equal(list.entries[0].totalCreditMinor, '160000');
  assert.deepEqual(list.entries[0].locationIds, [1]);

  const detail = getJournalDetail(db, owner, posted.journalId);
  assert.equal(detail.journalNo, posted.journalNo);
  assert.equal(detail.lines.length, 5);
  assert.equal(detail.lines.every((line) => typeof line.debitMinor === 'string' && typeof line.creditMinor === 'string'), true);
  const cash = detail.lines.find((line) => line.accountCode === '1000');
  assert.equal(cash?.debitMinor, '90000');
  assert.deepEqual(detail.reversals, []);
  assert.deepEqual(detail.corrections, []);
});

test('journal visibility hides cross-location entries from actors lacking the full line scope', () => {
  const { db, owner, localAccountant } = fixture();
  const transfer = postJournal(db, owner, 'transfer-fixture-1', 'transfer', 'transfer-1', buildTransferJournalLines({
    itemId: 11,
    amountMinor: 5000n,
    originLocationId: 1,
    destinationLocationId: 2,
    transferReference: 'TR-1',
  }));
  assert.equal(listJournalEntries(db, owner, {}).entries.some((entry) => entry.journalId === transfer.journalId), true);
  assert.equal(listJournalEntries(db, localAccountant, {}).entries.some((entry) => entry.journalId === transfer.journalId), false);
  assert.throws(() => getJournalDetail(db, localAccountant, transfer.journalId), /access denied/i);
  assert.equal(listJournalEntries(db, localAccountant, { locationId: 1 }).entries.length, 0);
});

test('trial balance and general ledger calculate normal-balance exact minor strings', () => {
  const { db, owner } = fixture();
  postCashSale(db, owner);
  const trial = trialBalance(db, owner, { from: FIXTURE_BUSINESS_DATE, to: FIXTURE_BUSINESS_DATE, locationId: 1 });
  const cash = trial.rows.find((row) => row.accountCode === '1000');
  const revenue = trial.rows.find((row) => row.accountCode === '4000');
  const inventory = trial.rows.find((row) => row.accountCode === '1200');
  assert.equal(cash?.balanceMinor, '90000');
  assert.equal(revenue?.balanceMinor, '100000');
  assert.equal(inventory?.balanceMinor, '-60000');
  assert.equal(trial.totals.debitMinor, '160000');
  assert.equal(trial.totals.creditMinor, '160000');

  const ledger = generalLedger(db, owner, { accountId: cash!.accountId, from: FIXTURE_BUSINESS_DATE, to: FIXTURE_BUSINESS_DATE, locationId: 1 });
  assert.equal(ledger.account.code, '1000');
  assert.equal(ledger.openingBalanceMinor, '0');
  assert.equal(ledger.rows.length, 1);
  assert.equal(ledger.rows[0].runningBalanceMinor, '90000');
  assert.equal(ledger.closingBalanceMinor, '90000');
});

test('income statement balance sheet cash flow and cash position derive coherent financial statements', () => {
  const { db, owner } = fixture();
  postCashSale(db, owner);
  const income = incomeStatement(db, owner, { from: FIXTURE_BUSINESS_DATE, to: FIXTURE_BUSINESS_DATE, locationId: 1 });
  assert.equal(income.totals.grossRevenueMinor, '100000');
  assert.equal(income.totals.contraRevenueMinor, '10000');
  assert.equal(income.totals.expenseMinor, '60000');
  assert.equal(income.totals.netIncomeMinor, '30000');

  const sheet = balanceSheet(db, owner, { to: FIXTURE_BUSINESS_DATE, locationId: 1 });
  assert.equal(sheet.totals.assetMinor, '30000');
  assert.equal(sheet.totals.liabilityMinor, '0');
  assert.equal(sheet.totals.equityBeforeEarningsMinor, '0');
  assert.equal(sheet.totals.currentEarningsMinor, '30000');
  assert.equal(sheet.totals.balanced, true);

  const flow = cashFlowReport(db, owner, { from: FIXTURE_BUSINESS_DATE, to: FIXTURE_BUSINESS_DATE, locationId: 1 });
  assert.equal(flow.totals.openingCashMinor, '0');
  assert.equal(flow.totals.netCashMovementMinor, '90000');
  assert.equal(flow.totals.closingCashMinor, '90000');
  assert.equal(flow.rows.find((row) => row.sourceType === 'sale')?.netMinor, '90000');

  const position = cashBankPosition(db, owner, { locationId: 1 });
  assert.equal(position.rows.find((row) => row.accountCode === '1000')?.balanceMinor, '90000');
  assert.equal(position.totals.balanceMinor, '90000');
});

test('clearing aging keeps unsettled provider custody amount and clears settled part', () => {
  const { db, owner } = fixture();
  postJournal(db, owner, 'sale-clearing-1', 'sale', 'sale-clearing-1', buildSaleJournalLines({
    locationId: 1,
    taxMode: 'none',
    lines: [{ itemId: 11, sourceLineId: 'qris-line', amountMinor: 50000n, discountMinor: 0n, costMinor: 0n, taxRateBasisPoints: 0 }],
    tenders: [{ channelCode: 'qris', custody: 'provider_custody', grossMinor: 50000n, changeMinor: 0n, bankId: 1 }],
  }));
  postJournal(db, owner, 'settlement-1', 'settlement', 'settlement-evidence-1', buildSettlementJournalLines({
    grossMinor: 30000n,
    feeMinor: 1000n,
    netMinor: 29000n,
    channelCode: 'qris',
    bankId: 1,
    locationId: 1,
    settlementReference: 'settlement-evidence-1',
  }));
  const aging = clearingAging(db, owner, { asOf: FIXTURE_BUSINESS_DATE });
  const row = aging.rows.find((entry) => entry.channelCode === 'qris' && entry.locationId === 1);
  assert.equal(row?.balanceMinor, '20000');
  assert.equal(aging.totals.balanceMinor, '20000');
});

function daysAgo(days: number): string {
  const date = new Date(`${FIXTURE_BUSINESS_DATE}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function insertClearingFixture(db: DatabaseSync, owner: ActorContext, key: string, documentDate: string, debitMinor: number, creditMinor: number): void {
  const ruleSet = db.prepare('SELECT id FROM accounting_posting_rule_sets ORDER BY created_at LIMIT 1').get() as { id: string };
  const accountId = (code: string) => Number((db.prepare('SELECT id FROM accounting_accounts WHERE code = ?').get(code) as { id: number }).id);
  db.prepare(`INSERT INTO accounting_journal_entries(
    id, journal_no, source_type, source_id, source_event_version, document_date, posted_at, posting_rule_set_id,
    payload_hash, actor_user_id, actor_device_id, actor_location_id, is_remote, idempotency_key
  ) VALUES (?, ?, 'clearing_fixture', ?, 1, ?, ?, ?, ?, ?, ?, NULL, 0, ?)`).run(
    `jrn-${key}`, `JRN-FIX-${key}`, key, documentDate, `${documentDate}T12:00:00.000Z`, ruleSet.id,
    `hash-${key}`, owner.userId, owner.deviceId, key,
  );
  const insertLine = db.prepare(`INSERT INTO accounting_journal_lines(
    journal_id, line_no, account_id, account_slot_snapshot, account_code_snapshot, account_name_snapshot, normal_balance_snapshot,
    debit_minor, credit_minor, location_id, payment_channel_code, bank_id
  ) VALUES (?, ?, ?, 'fixture', ?, ?, ?, ?, ?, 1, 'qris', 1)`);
  insertLine.run(`jrn-${key}`, 1, accountId('1020'), '1020', 'Clearing provider', 'debit', debitMinor, creditMinor);
  if (debitMinor > 0) insertLine.run(`jrn-${key}`, 2, accountId('4000'), '4000', 'Pendapatan', 'credit', 0, debitMinor);
  if (creditMinor > 0) insertLine.run(`jrn-${key}`, 2, accountId('1010'), '1010', 'Bank', 'debit', creditMinor, 0);
}

test('clearing aging allocates settlements FIFO before determining oldest unpaid debit', () => {
  const { db, owner } = fixture();
  const twentyDaysAgo = daysAgo(20);
  const fiveDaysAgo = daysAgo(5);
  insertClearingFixture(db, owner, 'old-lot', twentyDaysAgo, 20000, 0);
  insertClearingFixture(db, owner, 'new-lot', fiveDaysAgo, 30000, 0);
  insertClearingFixture(db, owner, 'partial-settlement', daysAgo(1), 0, 20000);
  const aging = clearingAging(db, owner, { asOf: FIXTURE_BUSINESS_DATE });
  const row = aging.rows.find((entry) => entry.channelCode === 'qris' && entry.locationId === 1);
  assert.equal(row?.balanceMinor, '30000');
  assert.equal(row?.oldestDebitDate, fiveDaysAgo);
  assert.equal(row?.ageDays, 5);
});

test('inventory valuation uses company-wide moving average cost and reconciles journal item-location balances', () => {
  const { db, owner } = fixture();
  db.prepare("INSERT INTO movements(type, item_id, qty, to_loc, ref_id, device_id, idempotency_key, unit_cost, actor_id) VALUES ('purchase', 11, 2, 1, 'BL-1', 'dev', 'mv-buy-1', 100, 'owner-1')").run();
  db.prepare("INSERT INTO movements(type, item_id, qty, to_loc, ref_id, device_id, idempotency_key, unit_cost, actor_id) VALUES ('purchase', 11, 1, 2, 'BL-1', 'dev', 'mv-buy-2', 130, 'owner-1')").run();
  postJournal(db, owner, 'purchase-journal-1', 'purchase', 'purchase-1', buildPurchaseJournalLines({
    locationId: 1,
    items: [{ itemId: 11, amountMinor: 20000n, sourceLineId: 'mv-buy-1' }],
    allocations: [{ kind: 'cash', amountMinor: 20000n }],
  }));
  postJournal(db, owner, 'purchase-journal-2', 'purchase', 'purchase-2', buildPurchaseJournalLines({
    locationId: 2,
    items: [{ itemId: 11, amountMinor: 13000n, sourceLineId: 'mv-buy-2' }],
    allocations: [{ kind: 'cash', amountMinor: 13000n }],
  }));
  const report = inventoryValuationReconciliation(db, owner, {});
  const first = report.rows.find((row) => row.itemId === 11 && row.locationId === 1);
  const second = report.rows.find((row) => row.itemId === 11 && row.locationId === 2);
  assert.equal(first?.quantity, '2');
  assert.equal(first?.companyAverageCostMinor, '11000');
  assert.equal(first?.movingAverageValuationMinor, '22000');
  assert.equal(first?.movementValuationMinor, '20000');
  assert.equal(first?.journalBalanceMinor, '20000');
  assert.equal(first?.differenceMinor, '0');
  assert.equal(first?.status, 'matched');
  assert.equal(second?.movingAverageValuationMinor, '11000');
  assert.equal(second?.movementValuationMinor, '13000');
  assert.equal(second?.differenceMinor, '0');
  assert.equal(second?.status, 'matched');
});

test('inventory cost values are permission-gated while quantities remain visible to accounting readers', () => {
  const { db, owner, localAccountant } = fixture();
  db.prepare("INSERT INTO movements(type, item_id, qty, to_loc, ref_id, device_id, idempotency_key, unit_cost, actor_id) VALUES ('purchase', 11, 2, 1, 'BL-1', 'dev', 'mv-cost-gate', 100, 'owner-1')").run();
  const hidden = inventoryValuationReconciliation(db, localAccountant, { locationId: 1 });
  assert.equal(hidden.rows[0].quantity, '2');
  assert.equal(hidden.rows[0].companyAverageCostMinor, null);
  assert.equal(hidden.rows[0].movementValuationMinor, null);
  assert.equal(hidden.rows[0].journalBalanceMinor, null);
  const visible = inventoryValuationReconciliation(db, owner, { locationId: 1 });
  assert.equal(visible.rows[0].movementValuationMinor, '20000');
});
