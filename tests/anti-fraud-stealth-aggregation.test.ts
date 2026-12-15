import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
import { defaultFraudPolicyInput, validateFraudPolicyRules } from '../src/fraud/policy.ts';
import { runFraudScan } from '../src/fraud/scanner.ts';

// AF-08 replay contract: the 18 audit stealth scenarios are attributed through
// fraud_finding_sources while a noisy normal month emits zero AF-08 findings.
// Residual evasions, by design/noise constraint: mixed-sign cash variances can
// cancel below the signed cumulative threshold; reversal delays randomized by
// more than two minutes and adjustment times randomized by more than five
// minutes break the coherence evidence; fewer than three clustered refund or
// reversal days escape the distributed count floor; discounts below the 80%-of-
// warning gaming band and manual overrides randomized in both percent and time
// escape threshold-gaming detection. Upward price overrides remain a separate
// residual blind spot because they are price increases, not reductions. AF-08
// derives thresholds from existing AF-01/02/03 policy keys; because policy.ts is
// outside this lane, AF-08 itself has no location-level enablement override.

const SCAN_NOW = '2026-01-31T23:00:00.000Z';
const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });

type Row = Record<string, unknown>;

function iso(day: number, hour = 12, minute = 0): string {
  return `2026-01-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;
}
function addMinutes(at: string, minutes: number): string {
  return new Date(Date.parse(at) + minutes * 60000).toISOString();
}

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  db.exec(`
    INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
    INSERT INTO items(id, sku, name, price) VALUES
      (1, 'SKU1', 'item satu', 20000), (2, 'SKU2', 'item dua', 20000),
      (3, 'SKU3', 'item tiga', 20000), (4, 'SKU4', 'item empat', 20000),
      (5, 'SKU5', 'item lima', 20000), (6, 'SKU6', 'item mahal', 100000),
      (7, 'SKU7', 'item override', 100000), (8, 'SKU8', 'item void', 40000);
  `);
  return db;
}

interface SaleSeed {
  actor: string;
  day: number;
  hour: number;
  minute?: number;
  itemId: number;
  listMajor?: number;
  unitMajor?: number;
  discountPercent?: number;
  sessionId?: number;
  prefix?: string;
}
interface SaleRecord {
  ref: string;
  movementId: number;
  at: string;
  actor: string;
}

let saleNumber = 0;
function addSession(db: DatabaseSync, input: { actor: string; day: number; shift?: 'morning' | 'evening'; varianceMajor?: number }): number {
  const shift = input.shift ?? 'evening';
  const opened = iso(input.day, shift === 'morning' ? 7 : 15);
  const closed = iso(input.day, shift === 'morning' ? 13 : 22);
  const variance = input.varianceMajor ?? 0;
  const existing = db.prepare('SELECT id FROM cash_sessions WHERE cashier_id = ? AND opened_at = ?').get(input.actor, opened) as { id: number } | undefined;
  if (existing) return Number(existing.id);
  const result = db.prepare(`INSERT INTO cash_sessions(location_id, cashier_id, opening_float, opened_at, closed_at, expected_cash, counted_cash, difference, close_note, closed_by, device_id, open_idempotency_key, close_idempotency_key)
    VALUES (1, ?, 100000, ?, ?, 100000, ?, ?, NULL, ?, ?, ?, ?)`)
    .run(input.actor, opened, closed, 100000 + variance, variance, input.actor, `dev-${input.actor}`, `open-${input.actor}-${input.day}-${shift}-${variance}`, `close-${input.actor}-${input.day}-${shift}-${variance}`);
  return Number(result.lastInsertRowid);
}

function addSale(db: DatabaseSync, input: SaleSeed): SaleRecord {
  saleNumber += 1;
  const ref = `${input.prefix ?? 'S'}-STEALTH-${saleNumber}`;
  const at = iso(input.day, input.hour, input.minute ?? 0);
  const sessionId = input.sessionId ?? addSession(db, { actor: input.actor, day: input.day, shift: input.hour < 14 ? 'morning' : 'evening' });
  const listMajor = input.listMajor ?? 20000;
  const unitMajor = input.unitMajor ?? listMajor;
  const discountPercent = input.discountPercent ?? 0;
  const total = Math.round(unitMajor * (100 - discountPercent) / 100);
  db.prepare(`INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id, created_at)
    VALUES (?, ?, 1, ?, ?, ?, 0, ?, ?, ?)`)
    .run(ref, `${ref}:idem`, sessionId, total, total, input.actor, `dev-${input.actor}`, at);
  const movement = db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_price, discount_percent, unit_cost)
    VALUES ('sale', ?, -1, 1, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(input.itemId, ref, at, `dev-${input.actor}`, `${ref}:movement`, input.actor, unitMajor, discountPercent, Math.round(listMajor * 0.4));
  const movementId = Number(movement.lastInsertRowid);
  db.prepare(`INSERT INTO fraud_sale_line_evidence(movement_id, sale_ref, item_id, qty_units, list_unit_price_minor, unit_price_minor, discount_percent_units, unit_cost_minor, evidence_schema_version)
    VALUES (?, ?, ?, 1000000, ?, ?, ?, ?, 1)`)
    .run(movementId, ref, input.itemId, listMajor * 100, unitMajor * 100, Math.round(discountPercent * 1000000), Math.round(listMajor * 0.4) * 100);
  db.prepare(`INSERT INTO payment_allocations(sale_ref, channel_code, amount, idempotency_key, created_at)
    VALUES (?, 'cash', ?, ?, ?)`).run(ref, total, `${ref}:payment`, at);
  return { ref, movementId, at, actor: input.actor };
}

function addReversal(db: DatabaseSync, sale: SaleRecord, input: { at: string; actor: string; note?: string }): number {
  const result = db.prepare(`INSERT INTO movements(type, item_id, qty, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_price, discount_percent, unit_cost, reversal_of, note)
    SELECT 'reversal', item_id, 1, 1, ref_id, ?, device_id, ?, ?, unit_price, discount_percent, unit_cost, id, ? FROM movements WHERE id = ?`)
    .run(input.at, `rev-${sale.movementId}-${input.at}`, input.actor, input.note ?? 'reversal', sale.movementId);
  return Number(result.lastInsertRowid);
}

function addAdjustment(db: DatabaseSync, input: { actor: string; day: number; hour: number; minute?: number; itemId: number; qty: number; costMajor: number; note?: string }): number {
  const at = iso(input.day, input.hour, input.minute ?? 0);
  const result = db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, note)
    VALUES ('adjust', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(input.itemId, input.qty, input.qty < 0 ? 1 : null, input.qty > 0 ? 1 : null, `ADJ-STEALTH-${input.actor}-${input.day}-${input.hour}-${input.minute ?? 0}`, at, `dev-${input.actor}`, `adj-${input.actor}-${input.day}-${input.hour}-${input.minute ?? 0}-${input.itemId}`, input.actor, input.costMajor, input.note ?? 'adjustment');
  return Number(result.lastInsertRowid);
}

let returnNumber = 0;
function addReturn(db: DatabaseSync, input: { actor: string; day: number; amountMajor: number; receiptMode?: 'anchored' | 'unanchored'; condition?: 'sellable' | 'damaged' }): string {
  returnNumber += 1;
  const returnId = `srt_stealth_${returnNumber}`;
  const returnRef = `RJ-STEALTH-${returnNumber}`;
  const journalId = `journal-stealth-${returnNumber}`;
  const at = iso(input.day, 19, 30);
  const sessionId = addSession(db, { actor: input.actor, day: input.day });
  const amountMinor = input.amountMajor * 100;
  const condition = input.condition ?? 'sellable';
  db.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key)
    VALUES (?, ?, 'sales_return', ?, 1, ?, 'rules-sales-return-v1', ?, ?, ?, ?)`)
    .run(journalId, `JRN-STEALTH-${returnNumber}`, `sales_return:${returnId}`, iso(input.day).slice(0, 10), `hash-${returnNumber}`, input.actor, `dev-${input.actor}`, `journal-key-${returnNumber}`);
  db.prepare(`INSERT INTO sales_return_documents(id, ref_id, receipt_mode, reference_sale_ref, location_id, cash_session_id, actor_user_id, actor_device_id, reason_category, reason_note, refund_total_minor, inventory_cost_total_minor, journal_id, payload_hash, idempotency_key, created_at)
    VALUES (?, ?, ?, NULL, 1, ?, ?, ?, 'other', 'stealth fixture', ?, ?, ?, ?, ?, ?)`)
    .run(returnId, returnRef, input.receiptMode ?? 'unanchored', sessionId, input.actor, `dev-${input.actor}`, amountMinor, condition === 'sellable' ? 8000 : 0, journalId, `payload-${returnNumber}`, `return-key-${returnNumber}`, at);
  let inventoryMovementId: number | null = null;
  if (condition === 'sellable') inventoryMovementId = addAdjustment(db, { actor: input.actor, day: input.day, hour: 19, minute: 30, itemId: 1, qty: 1, costMajor: 8000, note: 'sales_return:other' });
  db.prepare(`INSERT INTO sales_return_lines(id, return_id, line_no, original_movement_id, item_id, qty_scaled, qty_text, unit_price_text, discount_percent_text, unit_cost_text, gross_reversal_minor, discount_reversal_minor, refund_minor, cost_reversal_minor, condition, inventory_movement_id, inspection_note)
    VALUES (?, ?, 1, NULL, 1, 1000000, '1.000000', ?, '0.000000', '8000.00', ?, 0, ?, ?, ?, ?, ?)`)
    .run(`srl_stealth_${returnNumber}`, returnId, String(input.amountMajor), amountMinor, amountMinor, condition === 'sellable' ? 8000 : 0, condition, inventoryMovementId, condition === 'damaged' ? 'inspected' : null);
  db.prepare(`INSERT INTO refund_allocations(id, return_id, allocation_no, channel_code, amount_minor, custody_snapshot, affects_cash_drawer_snapshot, settlement_kind, cash_session_id, journal_id, idempotency_key, created_at)
    VALUES (?, ?, 1, 'cash', ?, 'cash_drawer', 1, 'drawer_cash_out', ?, ?, ?, ?)`)
    .run(`rfa_stealth_${returnNumber}`, returnId, amountMinor, sessionId, journalId, `allocation-key-${returnNumber}`, at);
  db.prepare(`INSERT INTO audit_events(occurred_at, actor_user_id, actor_device_id, location_id, is_remote, action, object_type, object_id, outcome)
    VALUES (?, ?, ?, 1, 0, 'sales_return.posted', 'sales_return_document', ?, 'success')`)
    .run(at, input.actor, `dev-${input.actor}`, returnId);
  return returnId;
}

function seedNormalMonth(db: DatabaseSync): { sales: SaleRecord[] } {
  const sales: SaleRecord[] = [];
  for (let day = 1; day <= 30; day += 1) {
    for (const [shift, actor] of [['morning', 'adi'], ['evening', 'budi']] as const) {
      const varianceMajor = actor === 'adi' && day === 4 ? 3000 : actor === 'adi' && day === 17 ? 2500 : actor === 'budi' && day === 9 ? -4500 : 0;
      const sessionId = addSession(db, { actor, day, shift, varianceMajor });
      for (let index = 0; index < 3; index += 1) {
        sales.push(addSale(db, {
          actor, day, hour: shift === 'morning' ? 8 + index : 15 + index, itemId: ((day + index) % 5) + 1,
          discountPercent: index === 0 && day % 4 === 0 ? 5 : 0, sessionId,
        }));
      }
    }
  }
  const adiSales = sales.filter((sale) => sale.actor === 'adi');
  const reversalNoise = [
    { sale: adiSales.find((sale) => sale.at.startsWith('2026-01-15T08')), delay: 24 },
    { sale: adiSales.find((sale) => sale.at.startsWith('2026-01-19T08')), delay: 6 },
    { sale: adiSales.find((sale) => sale.at.startsWith('2026-01-19T09')), delay: 29 },
    { sale: adiSales.find((sale) => sale.at.startsWith('2026-01-22T08')), delay: 20 },
    { sale: adiSales.find((sale) => sale.at.startsWith('2026-01-22T09')), delay: 44 },
  ];
  for (const row of reversalNoise) if (row.sale) addReversal(db, row.sale, { at: addMinutes(row.sale.at, row.delay), actor: 'adi', note: 'normal operational correction' });
  addAdjustment(db, { actor: 'budi', day: 8, hour: 14, minute: 38, itemId: 2, qty: -1, costMajor: 68000, note: 'normal stock correction' });
  addAdjustment(db, { actor: 'budi', day: 11, hour: 14, minute: 16, itemId: 3, qty: -1, costMajor: 29000, note: 'normal stock correction' });
  addReturn(db, { actor: 'adi', day: 5, amountMajor: 12000, receiptMode: 'unanchored' });
  addReturn(db, { actor: 'budi', day: 24, amountMajor: 10000, receiptMode: 'unanchored', condition: 'damaged' });
  return { sales };
}

function aggregationFindings(db: DatabaseSync): Row[] {
  return db.prepare("SELECT * FROM fraud_findings WHERE rule_id LIKE 'af08.%' ORDER BY id").all() as Row[];
}

test('aggregation rules stay silent on the replicated normal operating month', () => {
  const db = openDb();
  seedNormalMonth(db);
  const result = runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal(result.coverage, 'complete');
  assert.deepEqual(aggregationFindings(db), []);
});

test('cumulative divergence catches small drawer shortages spaced eight days apart', () => {
  const db = openDb();
  seedNormalMonth(db);
  for (const day of [8, 9, 10]) addSession(db, { actor: 'dina', day, varianceMajor: -4000 });
  const sessions = [13, 21, 29].map((day) => addSession(db, { actor: 'dina', day, varianceMajor: -4000 }));
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db).filter((row) => row.rule_id === 'af08.cumulative_divergence');
  assert.ok(findings.length > 0, 'expected cumulative divergence finding');
  const sources = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  for (const sessionId of sessions) {
    assert.ok(sources.some((row) => row.source_type === 'cash_session' && Number(row.source_id) === sessionId), `cash session ${sessionId} not attributed`);
  }
});

test('threshold gaming catches repeated eight-percent discounts spread across days', () => {
  const db = openDb();
  seedNormalMonth(db);
  const sales = [24, 25, 26, 27].map((day) => addSale(db, {
    actor: 'dina', day, hour: 19, minute: 10, itemId: 6, listMajor: 100000, unitMajor: 100000, discountPercent: 8, prefix: 'F-DISC',
  }));
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db).filter((row) => row.rule_id === 'af08.threshold_gaming_cluster');
  assert.ok(findings.length > 0, 'expected threshold gaming finding');
  const sources = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  for (const sale of sales) {
    assert.ok(sources.some((row) => row.source_type === 'sale_document' && row.source_id === sale.ref), `${sale.ref} not attributed`);
  }
});

test('threshold gaming catches repeated small manual price overrides across days', () => {
  const db = openDb();
  seedNormalMonth(db);
  const sales = [25, 28].map((day) => addSale(db, {
    actor: 'dina', day, hour: 19, minute: 35, itemId: 7, listMajor: 100000, unitMajor: 95000, discountPercent: 0, prefix: 'F-OVR',
  }));
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db).filter((row) => row.rule_id === 'af08.threshold_gaming_cluster'
    && String(row.observed_value) === '2');
  assert.ok(findings.length > 0, 'expected manual override gaming finding');
  const sources = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  for (const sale of sales) {
    assert.ok(sources.some((row) => row.source_type === 'sale_document' && row.source_id === sale.ref), `${sale.ref} not attributed`);
  }
});

test('distributed pattern catches voids spread across days with consistent delayed timing', () => {
  const db = openDb();
  seedNormalMonth(db);
  const scenarios: Array<{ sale: SaleRecord; reversalId: number }> = [];
  const earlier = addSale(db, { actor: 'dina', day: 12, hour: 18, minute: 0, itemId: 8, listMajor: 40000, prefix: 'F-VOID-EARLY' });
  addReversal(db, earlier, { at: addMinutes(earlier.at, 90), actor: 'dina', note: 'older operational correction' });
  for (const [day, index] of [[15, 0], [16, 0], [16, 1]] as const) {
    const sale = addSale(db, { actor: 'dina', day, hour: 20, minute: index * 35, itemId: 8, listMajor: 40000, prefix: 'F-VOID' });
    const reversalId = addReversal(db, sale, { at: addMinutes(sale.at, 20), actor: 'dina', note: 'stealth void' });
    scenarios.push({ sale, reversalId });
  }
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db).filter((row) => row.rule_id === 'af08.distributed_pattern');
  assert.ok(findings.length > 0, 'expected distributed reversal finding');
  const sources = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  for (const scenario of scenarios) {
    assert.ok(sources.some((row) => row.source_type === 'movement' && Number(row.source_id) === scenario.reversalId), `reversal ${scenario.reversalId} not attributed`);
  }
});

test('cumulative divergence catches small shrinkage adjustments distributed across days', () => {
  const db = openDb();
  seedNormalMonth(db);
  addAdjustment(db, { actor: 'dina', day: 14, hour: 18, minute: 10, itemId: 2, qty: -1, costMajor: 20000, note: 'older inventory correction' });
  addAdjustment(db, { actor: 'dina', day: 15, hour: 18, minute: 45, itemId: 3, qty: -1, costMajor: 20000, note: 'older inventory correction' });
  const movements = [
    addAdjustment(db, { actor: 'dina', day: 17, hour: 19, itemId: 4, qty: -1, costMajor: 70000, note: 'stealth small adjustment' }),
    addAdjustment(db, { actor: 'dina', day: 18, hour: 19, itemId: 5, qty: -1, costMajor: 15000, note: 'stealth small adjustment' }),
  ];
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db).filter((row) => row.rule_id === 'af08.cumulative_divergence' && row.observed_kind === 'money_minor');
  assert.ok(findings.length > 0, 'expected cumulative inventory divergence finding');
  const sources = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  for (const movementId of movements) {
    assert.ok(sources.some((row) => row.source_type === 'movement' && Number(row.source_id) === movementId), `adjustment ${movementId} not attributed`);
  }
});

test('distributed pattern catches small no-reference cash refunds across a rolling multi-day window', () => {
  const db = openDb();
  seedNormalMonth(db);
  const returns = [20, 21, 22, 23].map((day) => addReturn(db, {
    actor: 'dina', day, amountMajor: 25000, receiptMode: 'unanchored', condition: day % 2 === 0 ? 'sellable' : 'damaged',
  }));
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db).filter((row) => row.rule_id === 'af08.distributed_pattern');
  assert.ok(findings.length > 0, 'expected distributed refund finding');
  const sources = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  for (const returnId of returns) {
    assert.ok(sources.some((row) => row.source_type === 'sales_return_document' && row.source_id === returnId), `${returnId} not attributed`);
    const audit = db.prepare("SELECT id FROM audit_events WHERE object_type = 'sales_return_document' AND object_id = ?").get(returnId) as Row;
    assert.ok(sources.some((row) => row.source_type === 'audit_event' && Number(row.source_id) === Number(audit.id)), `${returnId} audit event not attributed`);
  }
});

test('replay of the eighteen audit stealth patterns is recalled by aggregation rules', () => {
  const db = openDb();
  seedNormalMonth(db);
  const scenarios: Array<{ id: string; sources: Array<{ type: string; id: string | number }> }> = [];

  for (const [index, day] of [13, 21, 29].entries()) {
    const sessionId = addSession(db, { actor: 'dina', day, varianceMajor: -4000 });
    scenarios.push({ id: `skim-stealth-weekly-${index + 1}`, sources: [{ type: 'cash_session', id: sessionId }] });
  }

  for (const [day, index] of [[15, 0], [16, 0], [16, 1]] as const) {
    const sale = addSale(db, { actor: 'dina', day, hour: 20, minute: index * 35, itemId: 8, listMajor: 40000, prefix: 'F-VOID' });
    const reversalId = addReversal(db, sale, { at: addMinutes(sale.at, 20), actor: 'dina', note: 'stealth void' });
    scenarios.push({ id: `void-stealth-${day}-${index + 1}`, sources: [{ type: 'movement', id: reversalId }, { type: 'sale_document', id: sale.ref }] });
  }

  for (const [day, itemId, costMajor] of [[17, 4, 70000], [18, 5, 15000]] as const) {
    const movementId = addAdjustment(db, { actor: 'dina', day, hour: 19, itemId, qty: -1, costMajor, note: 'stealth small adjustment' });
    scenarios.push({ id: `adjust-stealth-small-${day}`, sources: [{ type: 'movement', id: movementId }] });
  }

  for (const day of [20, 21, 22, 23]) {
    const returnId = addReturn(db, { actor: 'dina', day, amountMajor: 25000, receiptMode: 'unanchored', condition: day % 2 === 0 ? 'sellable' : 'damaged' });
    scenarios.push({ id: `refund-unanchored-small-${day}`, sources: [{ type: 'sales_return_document', id: returnId }] });
  }

  for (const day of [24, 25, 26, 27]) {
    const sale = addSale(db, { actor: 'dina', day, hour: 19, minute: 10, itemId: 6, listMajor: 100000, unitMajor: 100000, discountPercent: 8, prefix: 'F-DISC' });
    scenarios.push({ id: `discount-stealth-weekly-${day}`, sources: [{ type: 'sale_document', id: sale.ref }, { type: 'sale_line', id: sale.movementId }] });
  }

  for (const day of [25, 28]) {
    const sale = addSale(db, { actor: 'dina', day, hour: 19, minute: 35, itemId: 7, listMajor: 100000, unitMajor: 95000, discountPercent: 0, prefix: 'F-OVR' });
    scenarios.push({ id: `override-small-stealth-${day}`, sources: [{ type: 'sale_document', id: sale.ref }, { type: 'sale_line', id: sale.movementId }] });
  }

  assert.equal(scenarios.length, 18);
  runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  const findings = aggregationFindings(db);
  const sourceRows = findings.flatMap((finding) => (db.prepare('SELECT source_type, source_id FROM fraud_finding_sources WHERE finding_id = ?').all(Number(finding.id)) as Row[]));
  const covered = scenarios.filter((scenario) => scenario.sources.some((wanted) => sourceRows.some((row) => row.source_type === wanted.type && String(row.source_id) === String(wanted.id))));
  assert.deepEqual(scenarios.filter((scenario) => !covered.includes(scenario)).map((scenario) => scenario.id), []);
  assert.equal(covered.length, 18);
  const ruleIds = new Set(findings.map((row) => String(row.rule_id)));
  for (const ruleId of ['af08.cumulative_divergence', 'af08.threshold_gaming_cluster', 'af08.distributed_pattern']) {
    assert.ok(ruleIds.has(ruleId), `${ruleId} missing`);
  }
  const beforeRerun = aggregationFindings(db).length;
  const rerun = runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal(aggregationFindings(db).length, beforeRerun);
  assert.ok(rerun.duplicateFindings >= beforeRerun);
});

test('unrepresentable legacy adjustment quantity does not fail the scan', () => {
  const db = openDb();
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, ref_id, created_at, device_id, idempotency_key, actor_id, unit_cost, note)
    VALUES ('adjust', 1, -0.1234567, 1, 'ADJ-BAD-QTY', '2026-01-10T10:00:00.000Z', 'dev-adi', 'adj-bad-qty', 'adi', 1000, 'bad legacy quantity')`).run();
  const result = runFraudScan(db, { triggerType: 'historical', policy, now: SCAN_NOW });
  assert.equal(result.coverage, 'complete');
});
