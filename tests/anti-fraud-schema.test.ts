import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, SCHEMA_VERSION } from '../src/db/schema.ts';
import { applyFraudMigration, MIGRATION_0018 } from '../src/db/fraud-migration.ts';
import { insertReviewAuditEvent } from './helpers/fraud-review-audit-fixture.ts';

function openDb(targetVersion?: number): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db, targetVersion);
  return db;
}

function tableInfo(db: DatabaseSync, table: string): Array<Record<string, unknown>> {
  return db.prepare(`PRAGMA table_info(${table})`).all() as Array<Record<string, unknown>>;
}

function objectNames(db: DatabaseSync, type: 'table' | 'trigger' | 'index'): Set<string> {
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = ? AND name NOT LIKE 'sqlite_%'").all(type) as Array<{ name: string }>;
  return new Set(rows.map((row) => row.name));
}

function seedBaseFacts(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO items(id, sku, name, price) VALUES (1, 'SKU1', 'item satu', 12000);
    INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
      VALUES (1, 1, 'kasir', 100000, 'dev-1', 'open-1');
    INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id)
      VALUES ('SALE-1', 'sale-key-1', 1, 1, 12000, 12000, 0, 'kasir', 'dev-1');
    INSERT INTO movements(id, type, item_id, qty, from_loc, ref_id, device_id, idempotency_key, actor_id, unit_price, discount_percent)
      VALUES (1, 'sale', 1, -1, 1, 'SALE-1', 'dev-1', 'movement-1', 'kasir', 12000, 0);
    INSERT INTO payment_allocations(id, sale_ref, channel_code, bank_id, amount, idempotency_key)
      VALUES (1, 'SALE-1', 'cash', NULL, 12000, 'pay-1');
  `);
}

function insertSaleLineEvidence(db: DatabaseSync, overrides: Record<string, unknown> = {}): void {
  const values = {
    movement_id: 1,
    sale_ref: 'SALE-1',
    item_id: 1,
    qty_units: 1000000,
    list_unit_price_minor: 1200000,
    unit_price_minor: 1200000,
    discount_percent_units: 0,
    unit_cost_minor: null,
    ...overrides,
  };
  db.prepare(`INSERT INTO fraud_sale_line_evidence(
    movement_id, sale_ref, item_id, qty_units, list_unit_price_minor, unit_price_minor,
    discount_percent_units, unit_cost_minor, evidence_schema_version
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`).run(
    values.movement_id as number,
    values.sale_ref as string,
    values.item_id as number,
    values.qty_units as number,
    values.list_unit_price_minor as number,
    values.unit_price_minor as number,
    values.discount_percent_units as number,
    values.unit_cost_minor as number | null,
  );
}

test('schema v18 creates all anti-fraud foundation objects without new REAL exact columns', () => {
  const db = openDb();
  assert.equal(SCHEMA_VERSION, 25);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 25);

  const tables = objectNames(db, 'table');
  for (const table of [
    'fraud_policy_versions',
    'fraud_policy_active',
    'fraud_sale_line_evidence',
    'fraud_sale_payment_evidence',
    'fraud_scan_runs',
    'fraud_checkpoints',
    'fraud_findings',
    'fraud_finding_sources',
    'fraud_finding_reviews',
    'fraud_finding_reviews_quarantine',
  ]) assert.ok(tables.has(table), `missing table ${table}`);

  const triggers = objectNames(db, 'trigger');
  for (const trigger of [
    'fraud_sale_line_evidence_no_update',
    'fraud_sale_line_evidence_no_delete',
    'fraud_sale_payment_evidence_no_update',
    'fraud_sale_payment_evidence_no_delete',
    'fraud_policy_versions_no_content_update',
    'fraud_policy_versions_no_delete',
    'fraud_findings_no_update',
    'fraud_findings_no_delete',
    'fraud_finding_sources_no_update',
    'fraud_finding_sources_no_delete',
    'fraud_finding_reviews_no_update',
    'fraud_finding_reviews_no_delete',
    'fraud_finding_reviews_lineage_insert',
    'fraud_finding_reviews_quarantine_no_update',
    'fraud_finding_reviews_quarantine_no_delete',
    'fraud_policy_active_lineage_insert',
    'fraud_policy_active_lineage_update',
    'fraud_policy_versions_lineage_immutable',
    'fraud_scan_runs_no_completed_rewrite',
    'fraud_checkpoints_no_regress',
    'cash_sessions_closed_immutable',
    'cash_sessions_closed_no_delete',
  ]) assert.ok(triggers.has(trigger), `missing trigger ${trigger}`);

  const indexes = objectNames(db, 'index');
  for (const index of [
    'fraud_findings_detected_idx',
    'fraud_findings_severity_detected_idx',
    'fraud_findings_rule_scope_detected_idx',
    'fraud_finding_sources_source_idx',
    'fraud_finding_reviews_finding_idx',
    'fraud_scan_runs_status_started_idx',
    'fraud_checkpoints_rule_version_generation_idx',
  ]) assert.ok(indexes.has(index), `missing index ${index}`);

  for (const table of [...tables].filter((name) => name.startsWith('fraud_'))) {
    const realColumns = tableInfo(db, table).filter((column) => String(column.type).toUpperCase() === 'REAL');
    assert.deepEqual(realColumns, [], `${table} must not store exact values as REAL`);
  }
});

test('fraud evidence constraints reject negative or out-of-range exact values', () => {
  const db = openDb();
  seedBaseFacts(db);
  assert.throws(() => insertSaleLineEvidence(db, { qty_units: 0 }), /CHECK|constraint/i);
  assert.throws(() => insertSaleLineEvidence(db, { qty_units: -1 }), /CHECK|constraint/i);
  assert.throws(() => insertSaleLineEvidence(db, { list_unit_price_minor: -1 }), /CHECK|constraint/i);
  assert.throws(() => insertSaleLineEvidence(db, { unit_price_minor: -1 }), /CHECK|constraint/i);
  assert.throws(() => insertSaleLineEvidence(db, { discount_percent_units: -1 }), /CHECK|constraint/i);
  assert.throws(() => insertSaleLineEvidence(db, { discount_percent_units: 100000001 }), /CHECK|constraint/i);
  insertSaleLineEvidence(db);
  assert.throws(() => db.prepare(`INSERT INTO fraud_sale_payment_evidence(
    allocation_id, sale_ref, channel_code, bank_id, amount_minor, posted_requires_bank,
    posted_affects_cash_drawer, evidence_schema_version
  ) VALUES (1, 'SALE-1', 'cash', NULL, -1, 0, 1, 1)`).run(), /CHECK|constraint/i);
});

test('fraud evidence, findings, sources, reviews, and policy content are immutable', () => {
  const db = openDb();
  seedBaseFacts(db);
  insertSaleLineEvidence(db);
  db.prepare(`INSERT INTO fraud_sale_payment_evidence(
    allocation_id, sale_ref, channel_code, bank_id, amount_minor, posted_requires_bank,
    posted_affects_cash_drawer, evidence_schema_version
  ) VALUES (1, 'SALE-1', 'cash', NULL, 1200000, 0, 1, 1)`).run();
  assert.throws(() => db.prepare('UPDATE fraud_sale_line_evidence SET qty_units = 2 WHERE movement_id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM fraud_sale_line_evidence WHERE movement_id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('UPDATE fraud_sale_payment_evidence SET amount_minor = 1 WHERE allocation_id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM fraud_sale_payment_evidence WHERE allocation_id = 1').run(), /immutable/i);

  db.prepare(`INSERT INTO fraud_policy_versions(
    version, status, effective_at, author_user_id, reason, rules_json, rules_hash, owner_decision_ref
  ) VALUES (1, 'preview', '2026-01-01T00:00:00.000Z', 'owner', 'initial', '{}', '${'a'.repeat(64)}', 'AF-G1')`).run();
  assert.throws(() => db.prepare("UPDATE fraud_policy_versions SET rules_json = '{\"x\":1}' WHERE version = 1").run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM fraud_policy_versions WHERE version = 1').run(), /immutable/i);

  db.prepare(`INSERT INTO fraud_scan_runs(
    id, policy_version_id, rule_id, rule_version, trigger_type, status, started_at, coverage, generation_id
  ) VALUES (1, NULL, 'af01.cash_variance', 1, 'manual', 'running', '2026-01-01T00:00:00.000Z', 'complete', 'unanchored-baseline')`).run();
  db.prepare(`INSERT INTO fraud_findings(
    id, rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id,
    window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind,
    first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
  ) VALUES (
    1, 'af01.cash_variance', 1, NULL, 'critical', 'complete', 1, 'kasir',
    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z', '5000000', 'money_minor', '5000000', 'money_minor',
    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z', 'dedup-1', 'unanchored-baseline', 1
  )`).run();
  db.prepare(`INSERT INTO fraud_finding_sources(finding_id, source_type, source_id, source_generation, source_role)
    VALUES (1, 'cash_session', '1', 'unanchored-baseline', 'primary')`).run();
  const reviewAuditId = insertReviewAuditEvent(db, { findingId: 1, disposition: 'acknowledged', previousReviewId: null, reviewerUserId: 'owner', reviewerSessionId: 'session-1', reviewerDeviceId: 'device-1' });
  db.prepare(`INSERT INTO fraud_finding_reviews(
    id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id,
    reviewer_device_id, reviewed_at, audit_event_id
  ) VALUES (1, 1, NULL, 'acknowledged', 'dilihat owner', 'owner', 'session-1', 'device-1', '2026-01-01T00:00:02.000Z', ?)`).run(reviewAuditId);

  assert.throws(() => db.prepare('UPDATE fraud_findings SET severity = \'warning\' WHERE id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM fraud_findings WHERE id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('UPDATE fraud_finding_sources SET source_id = \'2\' WHERE finding_id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM fraud_finding_sources WHERE finding_id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('UPDATE fraud_finding_reviews SET reason = \'ubah\' WHERE id = 1').run(), /immutable/i);
  assert.throws(() => db.prepare('DELETE FROM fraud_finding_reviews WHERE id = 1').run(), /immutable/i);
});

test('finding dedup and review reason constraints reject invalid rows', () => {
  const db = openDb();
  db.prepare(`INSERT INTO fraud_scan_runs(
    id, policy_version_id, rule_id, rule_version, trigger_type, status, started_at, coverage, generation_id
  ) VALUES (1, NULL, 'rule', 1, 'manual', 'running', '2026-01-01T00:00:00.000Z', 'complete', 'unanchored-baseline')`).run();
  const insertFinding = db.prepare(`INSERT INTO fraud_findings(
    id, rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id,
    window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind,
    first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
  ) VALUES (?, 'rule', 1, NULL, 'warning', 'complete', NULL, NULL,
    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z', '1', 'count', '1', 'count',
    '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z', 'same-key', 'unanchored-baseline', 1)`);
  insertFinding.run(1);
  assert.throws(() => insertFinding.run(2), /UNIQUE|constraint/i);
  const checkAuditId = insertReviewAuditEvent(db, { findingId: 1, disposition: 'acknowledged', previousReviewId: null, reviewerUserId: 'owner' });
  assert.throws(() => db.prepare(`INSERT INTO fraud_finding_reviews(
    id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewed_at, audit_event_id
  ) VALUES (1, 1, NULL, 'acknowledged', '', 'owner', '2026-01-01T00:00:02.000Z', ?)`).run(checkAuditId), /CHECK|constraint/i);
  assert.throws(() => db.prepare(`INSERT INTO fraud_finding_reviews(
    id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewed_at, audit_event_id
  ) VALUES (1, 1, NULL, 'acknowledged', ?, 'owner', '2026-01-01T00:00:02.000Z', ?)`).run('x'.repeat(501), checkAuditId), /CHECK|constraint/i);
});

test('policy active is singleton, scan completed cannot rewrite, checkpoints cannot regress', () => {
  const db = openDb();
  db.prepare(`INSERT INTO fraud_policy_versions(
    id, version, status, effective_at, author_user_id, reason, rules_json, rules_hash
  ) VALUES (1, 1, 'preview', '2026-01-01T00:00:00.000Z', 'owner', 'initial', '{}', '${'b'.repeat(64)}')`).run();
  const activationAuditId = Number(db.prepare(`INSERT INTO audit_events(
    occurred_at, actor_user_id, action, object_type, object_id, outcome, after_json
  ) VALUES ('2026-01-01T00:00:00.000Z', 'owner', 'fraud.policy.change', 'fraud_policy_version', '1', 'success', '{"activePolicyVersionId":1,"policyVersion":1}')`).run().lastInsertRowid);
  db.prepare('UPDATE fraud_policy_versions SET status = ?, activation_audit_id = ? WHERE id = 1').run('active', activationAuditId);
  db.prepare(`INSERT INTO fraud_policy_active(id, policy_version_id, activated_at, activated_by_user_id, activation_audit_id)
    VALUES (1, 1, '2026-01-01T00:00:00.000Z', 'owner', ?)`).run(activationAuditId);
  assert.throws(() => db.prepare(`INSERT INTO fraud_policy_active(id, policy_version_id, activated_at, activated_by_user_id, activation_audit_id)
    VALUES (2, 1, '2026-01-01T00:00:00.000Z', 'owner', ?)`).run(activationAuditId), /CHECK|constraint/i);

  db.prepare(`INSERT INTO fraud_scan_runs(
    id, policy_version_id, rule_id, rule_version, trigger_type, status, started_at, coverage, generation_id
  ) VALUES (1, 1, 'rule', 1, 'manual', 'running', '2026-01-01T00:00:00.000Z', 'complete', 'unanchored-baseline')`).run();
  db.prepare("UPDATE fraud_scan_runs SET status = 'complete', completed_at = '2026-01-01T00:00:01.000Z' WHERE id = 1").run();
  assert.throws(() => db.prepare("UPDATE fraud_scan_runs SET status = 'failed', error_summary = 'rewrite' WHERE id = 1").run(), /immutable|completed/i);

  db.prepare(`INSERT INTO fraud_checkpoints(
    checkpoint_key, rule_id, rule_version, generation_id, audit_highwater_id, movement_highwater_id,
    payment_allocation_highwater_id, cash_session_highwater_id, last_successful_scan_run_id, updated_at
  ) VALUES ('core', 'rule', 1, 'unanchored-baseline', 10, 20, 30, 40, 1, '2026-01-01T00:00:01.000Z')`).run();
  assert.throws(() => db.prepare('UPDATE fraud_checkpoints SET movement_highwater_id = 19 WHERE checkpoint_key = \'core\'').run(), /regress/i);
  assert.doesNotThrow(() => db.prepare('UPDATE fraud_checkpoints SET movement_highwater_id = 20, audit_highwater_id = 11 WHERE checkpoint_key = \'core\'').run());
});

test('closed cash session protection permits one open-to-close transition then rejects mutation', () => {
  const db = openDb();
  seedBaseFacts(db);
  assert.throws(() => db.prepare('UPDATE cash_sessions SET opening_float = 100001 WHERE id = 1').run(), /closed-session|immutable|transition/i);
  db.prepare('UPDATE cash_sessions SET closed_at = ?, expected_cash = ?, counted_cash = ?, difference = ?, close_note = ?, closed_by = ?, close_idempotency_key = ? WHERE id = 1')
    .run('2026-01-01T10:00:00.000Z', 100000, 99000, -1000, null, 'kasir', 'close-1');
  assert.throws(() => db.prepare('UPDATE cash_sessions SET counted_cash = 100000 WHERE id = 1').run(), /closed|immutable/i);
  assert.throws(() => db.prepare('DELETE FROM cash_sessions WHERE id = 1').run(), /closed|immutable/i);
});

test('fraud migration failure rolls back atomically without advancing user_version', () => {
  const db = openDb(15);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 15);
  assert.throws(() => applyFraudMigration(db, `${MIGRATION_0018}\nCREATE TABLE broken_sql (`), /syntax|incomplete|SQL/i);
  assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 15);
  assert.equal(objectNames(db, 'table').has('fraud_policy_versions'), false);
  db.close();
});
