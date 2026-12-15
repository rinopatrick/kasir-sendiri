import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';

function retiredDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'em10-fraud-install', 'fraud', 7300);
  const activation = activateEm9(db, 'em10-fraud-install', 'fraud', 7303, chain.em8ReportHash);
  retireEm10(db, 'em10-fraud-install', 'fraud', 7304, activation.checksum);
  return db;
}

const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1, 2] });

function insertClosedSessionWithVariance(db: DatabaseSync, input: {
  id: number;
  expectedMinor: number;
  countedMinor: number;
}): void {
  db.prepare(`INSERT INTO cash_sessions(
    id, location_id, cashier_id, opening_float_minor, opened_at, closed_at,
    expected_cash_minor, counted_cash_minor, difference_minor,
    close_note, closed_by, device_id, open_idempotency_key, close_idempotency_key
  ) VALUES (?, 1, 'em10-cashier', 10000000, '2026-01-06T08:00:00.000Z', '2026-01-06T17:00:00.000Z', ?, ?, ?, NULL, 'em10-cashier', 'em10-device', ?, ?)`)
    .run(input.id, input.expectedMinor, input.countedMinor, input.countedMinor - input.expectedMinor, `em10-open-${input.id}`, `em10-close-${input.id}`);
}

test('fraud scanner completes in EM10 retired state and reads exact cash minor units', () => {
  const db = retiredDb();
  insertClosedSessionWithVariance(db, { id: 9901, expectedMinor: 10000000, countedMinor: 5000000 });

  const result = runFraudScan(db, { triggerType: 'manual', policy, now: '2026-01-07T00:00:00.000Z' });

  assert.notEqual(result.coverage, 'unavailable');
  const run = db.prepare('SELECT status, error_summary FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as Record<string, unknown>;
  assert.equal(String(run.status), 'complete');
  const finding = db.prepare("SELECT severity, observed_value, observed_money_minor FROM fraud_findings WHERE dedup_key = 'af01.cash_variance:v1:unanchored-baseline:cash_session:9901'").get() as Record<string, unknown> | undefined;
  assert.ok(finding, 'AF-01 must observe the exact minor-unit cash variance');
  assert.equal(String(finding.severity), 'critical');
  assert.equal(String(finding.observed_value), '-5000000');
  assert.equal(Number(finding.observed_money_minor), 5000000);
  db.close();
});

function insertCustodyRefundFixture(db: DatabaseSync, sessionId: number): void {
  db.prepare(`INSERT INTO accounting_journal_entries(
    id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id,
    payload_hash, actor_user_id, actor_device_id, idempotency_key
  ) VALUES ('em10-journal-custody', 'JRN-EM10-CUSTODY', 'sales_return', 'sales_return:em10-custody-return', 1, '2026-01-06', 'rules-sales-return-v1', 'em10-custody-journal-hash', 'em10-refund-actor', 'em10-device', 'em10-custody-journal-key')`).run();
  db.prepare(`INSERT INTO sales_return_documents(
    id, ref_id, receipt_mode, reference_sale_ref, location_id, cash_session_id, actor_user_id, actor_device_id,
    reason_category, reason_note, refund_total_minor, inventory_cost_total_minor, journal_id, approval_id,
    payload_hash, idempotency_key, created_at
  ) VALUES (
    'em10-custody-return', 'RTN-EM10-CUSTODY', 'unanchored', NULL, 1, ?, 'em10-refund-actor', 'em10-device',
    'other', 'EM10 custody fixture', 3000000, 0, 'em10-journal-custody', NULL,
    'em10-custody-return-hash', 'em10-custody-return-key', '2026-01-06T12:00:00.000Z'
  )`).run(sessionId);
  db.prepare(`INSERT INTO refund_allocations(
    id, return_id, allocation_no, original_payment_allocation_id, channel_code, bank_id, amount_minor,
    custody_snapshot, affects_cash_drawer_snapshot, settlement_kind, cash_session_id, journal_id, idempotency_key, created_at
  ) VALUES (
    'em10-custody-allocation', 'em10-custody-return', 1, NULL, 'cash', NULL, 3000000,
    'cash_drawer', 1, 'drawer_cash_out', ?, 'em10-journal-custody', 'em10-custody-allocation-key', '2026-01-06T12:00:00.000Z'
  )`).run(sessionId);
}

test('refund custody correlation reads exact cash difference minor units in EM10 retired state', () => {
  const db = retiredDb();
  insertClosedSessionWithVariance(db, { id: 9902, expectedMinor: 10000000, countedMinor: 4000000 });
  insertCustodyRefundFixture(db, 9902);

  const result = runFraudScan(db, { triggerType: 'manual', policy, now: '2026-01-07T00:00:00.000Z' });

  const run = db.prepare('SELECT status, error_summary FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as Record<string, unknown>;
  assert.equal(String(run.status), 'complete');
  const finding = db.prepare("SELECT severity, observed_percent_units FROM fraud_findings WHERE dedup_key = 'af07.refund_custody_correlation:v1:unanchored-baseline:cash_session:9902'").get() as Record<string, unknown> | undefined;
  assert.ok(finding, 'AF-07 custody correlation must use the exact minor-unit drawer shortage');
  assert.equal(String(finding.severity), 'critical');
  assert.equal(Number(finding.observed_percent_units), 50000000);
  db.close();
});

test('damaged-no-restock recognizes a positive exact qty_scaled inventory restock in EM10 retired state', () => {
  const db = retiredDb();
  db.prepare(`INSERT INTO accounting_journal_entries(
    id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id,
    payload_hash, actor_user_id, actor_device_id, idempotency_key
  ) VALUES ('em10-journal-restock', 'JRN-EM10-RESTOCK', 'sales_return', 'sales_return:em10-restock-return', 1, '2026-01-06', 'rules-sales-return-v1', 'em10-restock-journal-hash', 'em10-restock-actor', 'em10-device', 'em10-restock-journal-key')`).run();
  db.prepare(`INSERT INTO sales_return_documents(
    id, ref_id, receipt_mode, reference_sale_ref, location_id, cash_session_id, actor_user_id, actor_device_id,
    reason_category, reason_note, refund_total_minor, inventory_cost_total_minor, journal_id, approval_id,
    payload_hash, idempotency_key, created_at
  ) VALUES (
    'em10-restock-return', 'RTN-EM10-RESTOCK', 'unanchored', NULL, 1, NULL, 'em10-restock-actor', 'em10-device',
    'defective', 'EM10 restock fixture', 6000000, 0, 'em10-journal-restock', NULL,
    'em10-restock-return-hash', 'em10-restock-return-key', '2026-01-06T12:00:00.000Z'
  )`).run();
  db.prepare(`INSERT INTO movements(
    id, type, item_id, qty_scaled, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key,
    unit_cost_minor, note, actor_id
  ) VALUES (
    12001, 'adjust', 1, 1000000, NULL, 1, 'RTN-EM10-RESTOCK', '2026-01-06T13:00:00.000Z', 'em10-device', 'em10-restock-movement-key',
    800000, 'documented damaged write-off correction', 'em10-restock-actor'
  )`).run();
  db.prepare(`INSERT INTO sales_return_lines(
    id, return_id, line_no, original_movement_id, item_id, qty_scaled, qty_text, unit_price_text,
    discount_percent_text, unit_cost_text, gross_reversal_minor, discount_reversal_minor, refund_minor,
    cost_reversal_minor, condition, inventory_movement_id, inspection_note
  ) VALUES (
    'em10-restock-line', 'em10-restock-return', 1, NULL, 1, 1000000, '1.000000', '6000.00',
    '0.000000', NULL, 6000000, 0, 6000000,
    0, 'damaged', NULL, 'inspected: not sellable'
  )`).run();

  const result = runFraudScan(db, { triggerType: 'manual', policy, now: '2026-01-07T00:00:00.000Z' });

  const run = db.prepare('SELECT status, error_summary FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as Record<string, unknown>;
  assert.equal(String(run.status), 'complete');
  const falsePositive = db.prepare(`SELECT f.id FROM fraud_findings f
    JOIN fraud_finding_sources s ON s.finding_id = f.id
    WHERE f.rule_id = 'af07.damaged_no_restock' AND s.source_type = 'sales_return_document' AND s.source_id = 'em10-restock-return'`).get() as Record<string, unknown> | undefined;
  assert.equal(falsePositive, undefined, 'a matching positive qty_scaled restock must suppress damaged-no-restock');
  db.close();
});

test('AF-03 values exact adjustment qty_scaled and unit_cost_minor semantics in EM10 retired state', () => {
  const db = retiredDb();
  db.prepare(`INSERT INTO movements(
    id, type, item_id, qty_scaled, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key,
    unit_cost_minor, note, actor_id
  ) VALUES (
    13001, 'adjust', 2, 200000000, NULL, 2, 'EM10-AF03-ADJUST', '2026-01-06T12:00:00.000Z', 'em10-device', 'em10-af03-adjust-key',
    60000, 'AF03 exact valuation fixture', 'em10-af03-actor'
  )`).run();

  const result = runFraudScan(db, { triggerType: 'manual', policy, now: '2026-01-07T00:00:00.000Z' });

  const run = db.prepare('SELECT status, error_summary FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as Record<string, unknown>;
  assert.equal(String(run.status), 'complete');
  const finding = db.prepare("SELECT observed_value, observed_money_minor FROM fraud_findings WHERE dedup_key = 'af03.adjustment_frequency_or_value:v1:unanchored-baseline:em10-af03-actor|2|2|2026-01-06:13001'").get() as Record<string, unknown> | undefined;
  assert.ok(finding, 'AF-03 must value the exact adjustment without legacy qty/unit_cost columns');
  assert.equal(String(finding.observed_value), '12000000');
  assert.equal(Number(finding.observed_money_minor), 12000000);
  db.close();
});

test('AF-06 compares exact reversal quantities and exact cash closure facts in EM10 retired state', () => {
  const db = retiredDb();
  db.exec(`
    INSERT INTO movements(id, type, item_id, qty_scaled, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, note)
      VALUES (13101, 'adjust', 1, -1000000, 1, NULL, 'EM10-AF06-CORRECT', '2026-01-06T08:00:00.000Z', 'em10-device', 'em10-af06-original-key', 'em10-af06-actor', 'correct reversal original');
    INSERT INTO movements(id, type, item_id, qty_scaled, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, reversal_of, note)
      VALUES (13102, 'reversal', 1, 1000000, NULL, 1, 'EM10-AF06-CORRECT', '2026-01-06T09:00:00.000Z', 'em10-device', 'em10-af06-reversal-key', 'em10-af06-actor', 13101, 'correct reversal');
    INSERT INTO movements(id, type, item_id, qty_scaled, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, note)
      VALUES (13201, 'adjust', 1, -2000000, 1, NULL, 'EM10-AF06-MISMATCH', '2026-01-06T10:00:00.000Z', 'em10-device', 'em10-af06-mismatch-original-key', 'em10-af06-actor', 'mismatched reversal original');
    INSERT INTO movements(id, type, item_id, qty_scaled, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, reversal_of, note)
      VALUES (13202, 'reversal', 1, 1000000, NULL, 1, 'EM10-AF06-MISMATCH', '2026-01-06T11:00:00.000Z', 'em10-device', 'em10-af06-mismatch-reversal-key', 'em10-af06-actor', 13201, 'mismatched reversal');
  `);

  const result = runFraudScan(db, { triggerType: 'manual', policy, now: '2026-01-07T00:00:00.000Z' });

  const run = db.prepare('SELECT status, error_summary FROM fraud_scan_runs WHERE id = ?').get(result.scanRunId) as Record<string, unknown>;
  assert.equal(String(run.status), 'complete');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE dedup_key = 'af06.reversal_inverse_mismatch:v1:unanchored-baseline:movement:13102'").get() as { count: number }).count, 0);
  const mismatch = db.prepare("SELECT severity FROM fraud_findings WHERE dedup_key = 'af06.reversal_inverse_mismatch:v1:unanchored-baseline:movement:13202'").get() as Record<string, unknown> | undefined;
  assert.ok(mismatch, 'AF-06 must still detect a true exact-quantity reversal mismatch');
  assert.equal(String(mismatch.severity), 'critical');
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af06.cash_session_closure_inconsistent'").get() as { count: number }).count, 0, 'consistent exact cash closure facts must not become legacy-column false positives');
  db.close();
});
