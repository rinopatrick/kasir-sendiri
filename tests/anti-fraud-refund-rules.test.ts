import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';

const SCAN_NOW = '2026-01-31T23:00:00.000Z';
const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });

type Row = Record<string, unknown>;

function iso(day: number, hour = 12): string {
  return `2026-01-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`;
}

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO items(id, sku, name, price) VALUES
      (1, 'SKU1', 'item satu', 20000),
      (2, 'SKU2', 'item dua', 20000),
      (3, 'SKU3', 'item tiga', 20000),
      (4, 'SKU4', 'item empat', 20000),
      (5, 'SKU5', 'item lima', 20000);
  `);
  return db;
}

function seedOperations(db: DatabaseSync): void {
  const saleStatement = db.prepare(`INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id, created_at)
    VALUES (?, ?, 1, ?, ?, ?, 0, ?, ?, ?)`);
  const movementStatement = db.prepare(`INSERT INTO movements(id, type, item_id, qty, from_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_price, discount_percent, unit_cost)
    VALUES (?, 'sale', ?, -1, 1, ?, ?, ?, ?, ?, 20000, 0, 8000)`);
  const evidenceStatement = db.prepare(`INSERT INTO fraud_sale_line_evidence(movement_id, sale_ref, item_id, qty_units, list_unit_price_minor, unit_price_minor, discount_percent_units, unit_cost_minor, evidence_schema_version)
    VALUES (?, ?, ?, 1000000, 2000000, 2000000, 0, 800000, 1)`);
  const paymentStatement = db.prepare(`INSERT INTO payment_allocations(id, sale_ref, channel_code, amount, idempotency_key, created_at)
    VALUES (?, ?, 'cash', ?, ?, ?)`);
  const sessionStatement = db.prepare(`INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, opened_at, closed_at, expected_cash, counted_cash, difference, close_note, closed_by, device_id, open_idempotency_key, close_idempotency_key)
    VALUES (?, 1, ?, 100000, ?, ?, 100000, 100000, 0, NULL, ?, ?, ?, ?)`);

  let saleNumber = 0;
  for (let day = 1; day <= 30; day += 1) {
    for (const [shift, actor] of [[0, 'adi'], [1, 'budi']] as const) {
      const sessionId = day * 2 + shift;
      const opened = iso(day, shift === 0 ? 7 : 14);
      const closed = iso(day, shift === 0 ? 13 : 21);
      sessionStatement.run(sessionId, actor, opened, closed, actor, `dev-${actor}`, `open-${sessionId}`, `close-${sessionId}`);
      for (let index = 0; index < 3; index += 1) {
        saleNumber += 1;
        const saleRef = `SALE-${saleNumber}`;
        const saleAt = iso(day, shift === 0 ? 8 + index : 15 + index);
        saleStatement.run(saleRef, `sale-key-${saleNumber}`, sessionId, 20000, 20000, actor, `dev-${actor}`, saleAt);
        movementStatement.run(saleNumber, (saleNumber % 5) + 1, saleRef, saleAt, `dev-${actor}`, `sale-move-${saleNumber}`, actor);
        evidenceStatement.run(saleNumber, saleRef, (saleNumber % 5) + 1);
        paymentStatement.run(saleNumber, saleRef, 20000, `payment-key-${saleNumber}`, saleAt);
      }
    }
  }
}

function firstAnchoredSale(db: DatabaseSync, actor: string): { movementId: number; saleRef: string; itemId: number } {
  const row = (db.prepare(`SELECT m.id AS movementId, m.ref_id AS saleRef, m.item_id AS itemId
    FROM movements m JOIN sale_documents s ON s.ref_id = m.ref_id
    WHERE m.type = 'sale' AND s.actor_id = ? ORDER BY m.id LIMIT 1`).get(actor) ?? db.prepare(`SELECT m.id AS movementId, m.ref_id AS saleRef, m.item_id AS itemId
    FROM movements m WHERE m.type = 'sale' ORDER BY m.id LIMIT 1`).get()) as Row;
  return { movementId: Number(row.movementId), saleRef: String(row.saleRef), itemId: Number(row.itemId) };
}

function sessionForActorDay(db: DatabaseSync, actor: string, day: number, varianceMajor = 0): number {
  const existing = db.prepare('SELECT id FROM cash_sessions WHERE cashier_id = ? AND opened_at LIKE ? ORDER BY id LIMIT 1')
    .get(actor, `2026-01-${String(day).padStart(2, '0')}%`) as { id: number } | undefined;
  if (existing) return Number(existing.id);
  const id = 900 + day;
  db.prepare(`INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, opened_at, closed_at, expected_cash, counted_cash, difference, close_note, closed_by, device_id, open_idempotency_key, close_idempotency_key)
    VALUES (?, 1, ?, 100000, ?, ?, 100000, ?, ?, NULL, ?, ?, ?, ?)`)
    .run(id, actor, iso(day, 7), iso(day, 21), 100000 + varianceMajor, varianceMajor, actor, `dev-${actor}`, `open-${id}`, `close-${id}`);
  return id;
}

let returnNumber = 0;
function addReturn(db: DatabaseSync, input: {
  actor: string;
  day: number;
  amountMajor: number;
  receiptMode?: 'anchored' | 'unanchored';
  condition?: 'sellable' | 'damaged';
  settlement?: 'cash' | 'external';
  sessionVarianceMajor?: number;
  reason?: 'customer_changed_mind' | 'defective' | 'wrong_item' | 'pricing_error' | 'expired' | 'other';
  verifiedExternal?: boolean;
}): { returnId: string; allocationId: string; claimId: string | null; sessionId: number | null } {
  returnNumber += 1;
  const suffix = String(returnNumber);
  const returnId = `srt_test_${suffix}`;
  const allocationId = `rfa_test_${suffix}`;
  const claimId = input.settlement === 'external' ? `rfc_test_${suffix}` : null;
  const receiptMode = input.receiptMode ?? 'anchored';
  const condition = input.condition ?? 'sellable';
  const settlement = input.settlement ?? 'cash';
  const amountMinor = input.amountMajor * 100;
  const at = iso(input.day, 12);
  const actor = input.actor;
  const sessionId = settlement === 'cash' ? sessionForActorDay(db, actor, input.day, input.sessionVarianceMajor ?? 0) : null;
  const anchor = receiptMode === 'anchored' ? firstAnchoredSale(db, actor) : null;
  const journalId = `journal-return-test-${suffix}`;

  db.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'sales_return', ?, 1, ?, 'rules-sales-return-v1', ?, ?, ?, ?)`)
    .run(journalId, `JRN-TEST-${suffix}`, `sales_return:${returnId}`, iso(input.day).slice(0, 10), `hash-${suffix}`, actor, `dev-${actor}`, `journal-key-${suffix}`);

  db.prepare(`INSERT INTO sales_return_documents(id, ref_id, receipt_mode, reference_sale_ref, location_id, cash_session_id, actor_user_id, actor_device_id, reason_category, reason_note, refund_total_minor, inventory_cost_total_minor, journal_id, payload_hash, idempotency_key, created_at)
    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(returnId, `RJ-TEST-${suffix}`, receiptMode, anchor?.saleRef ?? null, sessionId, actor, `dev-${actor}`, input.reason ?? (condition === 'damaged' ? 'defective' : 'customer_changed_mind'), 'sandbox fixture', amountMinor, condition === 'sellable' ? 80000 : 0, journalId, `payload-${suffix}`, `return-key-${suffix}`, at);

  let inventoryMovementId: number | null = null;
  if (condition === 'sellable') {
    inventoryMovementId = 10000 + returnNumber;
    db.prepare(`INSERT INTO movements(id, type, item_id, qty, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, note)
      VALUES (?, 'adjust', ?, 1, 1, ?, ?, ?, ?, ?, 8000, ?)`)
      .run(inventoryMovementId, anchor?.itemId ?? 1, `RJ-TEST-${suffix}`, at, `dev-${actor}`, `restock-key-${suffix}`, actor, 'sales_return restock');
  }

  db.prepare(`INSERT INTO sales_return_lines(id, return_id, line_no, original_movement_id, item_id, qty_scaled, qty_text, unit_price_text, discount_percent_text, unit_cost_text, gross_reversal_minor, discount_reversal_minor, refund_minor, cost_reversal_minor, condition, inventory_movement_id, inspection_note)
    VALUES (?, ?, 1, ?, ?, 1000000, '1.000000', ?, '0.000000', ?, ?, 0, ?, ?, ?, ?, ?)`)
    .run(`srl_test_${suffix}`, returnId, anchor?.movementId ?? null, anchor?.itemId ?? 1, String(input.amountMajor), condition === 'sellable' ? '8000' : null, amountMinor, amountMinor, condition === 'sellable' ? 80000 : 0, condition, inventoryMovementId, condition === 'damaged' ? 'inspected: not sellable' : null);

  db.prepare(`INSERT INTO refund_allocations(id, return_id, allocation_no, channel_code, amount_minor, custody_snapshot, affects_cash_drawer_snapshot, settlement_kind, cash_session_id, journal_id, idempotency_key, created_at)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(allocationId, returnId, settlement === 'cash' ? 'cash' : 'qris', amountMinor, settlement === 'cash' ? 'cash_drawer' : 'provider_custody', settlement === 'cash' ? 1 : 0, settlement === 'cash' ? 'drawer_cash_out' : 'external_repayment_claim', sessionId, journalId, `allocation-key-${suffix}`, at);

  if (claimId !== null) {
    if (input.verifiedExternal) {
      db.prepare(`INSERT INTO refund_repayment_claims(id, refund_allocation_id, return_id, amount_minor, status, verification_method, verification_reference, verification_reason, verified_by_user_id, verified_at, verification_journal_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'verified', 'provider_export_reference', ?, 'provider export matched', 'owner', ?, ?, ?, ?)`)
        .run(claimId, allocationId, returnId, amountMinor, `provider-${suffix}`, iso(input.day, 18), journalId, at, iso(input.day, 18));
    } else {
      db.prepare('INSERT INTO refund_repayment_claims(id, refund_allocation_id, return_id, amount_minor, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(claimId, allocationId, returnId, amountMinor, 'unverified', at, at);
    }
  }
  return { returnId, allocationId, claimId, sessionId };
}

function seedNormalReturns(db: DatabaseSync): void {
  const cases = [
    { actor: 'adi', day: 2, amountMajor: 12000 },
    { actor: 'budi', day: 5, amountMajor: 15000 },
    { actor: 'adi', day: 11, amountMajor: 18000, condition: 'damaged' as const },
    { actor: 'budi', day: 14, amountMajor: 10000, settlement: 'external' as const, verifiedExternal: true },
    { actor: 'adi', day: 20, amountMajor: 20000 },
    { actor: 'budi', day: 23, amountMajor: 15000 },
    { actor: 'adi', day: 27, amountMajor: 8000 },
    { actor: 'budi', day: 29, amountMajor: 12000, condition: 'damaged' as const },
  ];
  for (const input of cases) addReturn(db, input);
}

function refundRuleFindings(db: DatabaseSync): Row[] {
  return db.prepare("SELECT * FROM fraud_findings WHERE rule_id LIKE 'af07.%' ORDER BY id").all() as Row[];
}

test('refund rules stay silent on the replicated normal operating month', () => {
  const db = openDb();
  seedOperations(db);
  seedNormalReturns(db);
  const result = runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal(result.coverage, 'complete');
  assert.deepEqual(refundRuleFindings(db), []);
});

test('refund rules recall injected refund abuse and include reviewer context', () => {
  const db = openDb();
  seedOperations(db);
  seedNormalReturns(db);

  const injected: string[] = [];
  const fake = addReturn(db, { actor: 'dina', day: 8, amountMajor: 150000, reason: 'other', sessionVarianceMajor: -80000 });
  assert.ok(fake.sessionId !== null);
  injected.push(fake.returnId);

  const damaged = addReturn(db, { actor: 'dina', day: 9, amountMajor: 80000, condition: 'damaged', reason: 'defective' });
  injected.push(damaged.returnId);

  for (const day of [10, 11, 12, 13]) {
    injected.push(addReturn(db, { actor: 'dina', day, amountMajor: 25000, receiptMode: 'unanchored', condition: 'damaged', reason: 'other' }).returnId);
  }

  const external = addReturn(db, { actor: 'dina', day: 15, amountMajor: 300000, settlement: 'external', reason: 'wrong_item' });
  injected.push(external.returnId);
  assert.equal(injected.length, 7);

  const result = runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal(result.coverage, 'complete');
  const findings = refundRuleFindings(db);
  const ruleIds = new Set(findings.map((row) => String(row.rule_id)));
  for (const expected of [
    'af07.refund_frequency',
    'af07.refund_value_share',
    'af07.damaged_no_restock',
    'af07.unverified_external_refund',
    'af07.refund_custody_correlation',
  ]) assert.ok(ruleIds.has(expected), `${expected} missing`);

  const covered = new Set<string>();
  for (const finding of findings) {
    const sources = db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[];
    for (const source of sources) {
      if (String(source.source_type) === 'sales_return_document' && injected.includes(String(source.source_id))) covered.add(String(source.source_id));
      if (String(source.source_type) === 'refund_repayment_claim' && String(source.source_id) === external.claimId) covered.add(external.returnId);
    }
  }
  assert.equal(covered.size, 7, `expected all injected refund instances covered, covered ${covered.size}/7`);

  const audits = db.prepare("SELECT after_json FROM audit_events WHERE action = 'fraud.finding.created'").all() as Array<{ after_json: string }>;
  const payloads = audits.map((row) => JSON.parse(row.after_json) as { context?: Record<string, unknown>; ruleId?: string });
  const frequency = payloads.find((row) => row.ruleId === 'af07.refund_frequency');
  assert.ok(frequency?.context);
  assert.match(String(frequency.context.reasonCategories), /other|defective/);
  assert.equal(typeof frequency.context.totalRefundMinor, 'string');
});

test('refund frequency is peer-relative so a store-wide legitimate return week does not alert', () => {
  const db = openDb();
  seedOperations(db);
  for (const actor of ['adi', 'budi']) {
    for (const day of [8, 9, 10]) addReturn(db, { actor, day, amountMajor: 5000 });
  }
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.refund_frequency'").get() as { count: number }).count, 0);
});

test('damaged-no-restock cross-check suppresses a documented matching inventory restock', () => {
  const restockedDb = openDb();
  seedOperations(restockedDb);
  const legitimate = addReturn(restockedDb, { actor: 'dina', day: 8, amountMajor: 80000, condition: 'damaged', reason: 'defective' });
  const document = restockedDb.prepare('SELECT ref_id FROM sales_return_documents WHERE id = ?').get(legitimate.returnId) as { ref_id: string };
  const line = restockedDb.prepare('SELECT item_id FROM sales_return_lines WHERE return_id = ?').get(legitimate.returnId) as { item_id: number };
  restockedDb.prepare(`INSERT INTO movements(id, type, item_id, qty, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, note)
    VALUES (20001, 'adjust', ?, 1, 1, ?, ?, 'dev-dina', 'manual-restock-20001', 'dina', 8000, 'documented damaged write-off correction')`)
    .run(Number(line.item_id), document.ref_id, iso(8, 13));
  runFraudScan(restockedDb, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal((restockedDb.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.damaged_no_restock'").get() as { count: number }).count, 0);

  const controlDb = openDb();
  seedOperations(controlDb);
  addReturn(controlDb, { actor: 'dina', day: 8, amountMajor: 80000, condition: 'damaged', reason: 'defective' });
  runFraudScan(controlDb, { triggerType: 'historical', policy, now: SCAN_NOW });
  const control = controlDb.prepare("SELECT severity FROM fraud_findings WHERE rule_id = 'af07.damaged_no_restock'").get() as { severity: string } | undefined;
  assert.equal(control?.severity, 'critical');
});

test('unverified external refund waits for the verification window even when value is high', () => {
  const db = openDb();
  seedOperations(db);
  addReturn(db, { actor: 'dina', day: 30, amountMajor: 300000, settlement: 'external', reason: 'wrong_item' });
  runFraudScan(db, { triggerType: 'historical', policy, now: '2026-01-31T12:00:00.000Z' });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.unverified_external_refund'").get() as { count: number }).count, 0);
});

test('frequency escalation is immutable but noise-bounded inside one window', () => {
  const db = openDb();
  seedOperations(db);
  for (const day of [8, 9, 10]) addReturn(db, { actor: 'dina', day, amountMajor: 5000 });
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.refund_frequency'").get() as { count: number }).count, 1);

  addReturn(db, { actor: 'dina', day: 11, amountMajor: 5000 });
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM fraud_findings WHERE rule_id = 'af07.refund_frequency'").get() as { count: number }).count, 1, 'same-severity count refresh must not duplicate reviewer noise');

  addReturn(db, { actor: 'dina', day: 12, amountMajor: 5000 });
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const rows = db.prepare("SELECT severity, observed_value FROM fraud_findings WHERE rule_id = 'af07.refund_frequency' ORDER BY id").all() as Row[];
  assert.equal(rows.length, 2, 'critical escalation needs a new immutable finding');
  assert.equal(String(rows[1]?.severity), 'critical');
  assert.equal(String(rows[1]?.observed_value), '5');
});
