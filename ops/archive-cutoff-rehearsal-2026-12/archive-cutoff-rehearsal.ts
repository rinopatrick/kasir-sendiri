import { createHash } from 'node:crypto';
import { copyFileSync, closeSync, existsSync, mkdirSync, openSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';

export type CutoffWindowKey = '14d' | '1m' | '3m';

export interface CutoffWindowSpec {
  key: CutoffWindowKey;
  label: string;
  unit: 'calendar_days' | 'calendar_months';
  amount: number;
}

export const CUTOFF_WINDOWS: readonly CutoffWindowSpec[] = Object.freeze([
  Object.freeze({ key: '14d' as const, label: '14 calendar days', unit: 'calendar_days' as const, amount: 14 }),
  Object.freeze({ key: '1m' as const, label: '1 calendar month', unit: 'calendar_months' as const, amount: 1 }),
  Object.freeze({ key: '3m' as const, label: '3 calendar months', unit: 'calendar_months' as const, amount: 3 }),
]);

const DAY_MS = 86_400_000;

function utcDate(isoTimestamp: string): Date {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) throw new Error(`invalid ISO timestamp: ${isoTimestamp}`);
  return new Date(ms);
}

function iso(date: Date): string {
  return date.toISOString();
}

export function referenceNowCeiling(latestBusinessIso: string): string {
  const ms = utcDate(latestBusinessIso).getTime();
  return iso(new Date(Math.floor(ms / DAY_MS) * DAY_MS + DAY_MS));
}

function subtractCalendarMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const targetMonthIndex = year * 12 + month - months;
  const targetYear = Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxTargetDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, maxTargetDay);
  return new Date(Date.UTC(
    targetYear,
    targetMonth,
    targetDay,
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ));
}

export function cutoffBoundaryForWindow(referenceNow: string, key: CutoffWindowKey): string {
  const spec = windowSpec(key);
  const reference = utcDate(referenceNow);
  if (spec.unit === 'calendar_days') return iso(new Date(reference.getTime() - spec.amount * DAY_MS));
  return iso(subtractCalendarMonths(reference, spec.amount));
}

export function windowSpec(key: CutoffWindowKey): CutoffWindowSpec {
  const spec = CUTOFF_WINDOWS.find((row) => row.key === key);
  if (spec === undefined) throw new Error(`unknown cutoff window: ${key}`);
  return spec;
}

function bigintValue(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`${label} is not a safe integer: ${value}`);
    return BigInt(value);
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  throw new Error(`${label} is not integer evidence: ${String(value)}`);
}

function nullableBigintText(value: unknown, label: string): string {
  if (value === null || value === undefined) return '0';
  return bigintValue(value, label).toString();
}

function scalarNumber(db: DatabaseSync, sql: string, ...params: unknown[]): number {
  const row = db.prepare(sql).get(...params as never[]) as { value: number | bigint } | undefined;
  return Number(row?.value ?? 0);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return scalarNumber(db, "SELECT COUNT(*) AS value FROM sqlite_master WHERE type IN ('table','view') AND name = ?", table) > 0;
}

function quoteIdentifier(identifier: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(identifier)) throw new Error(`unsafe sqlite identifier: ${identifier}`);
  return `"${identifier}"`;
}

interface QuantityAggregateRow {
  location_id: number | bigint | null;
  qty_scaled?: unknown;
  qtyScaled?: unknown;
}

interface CostAggregateRow {
  costed_qty_units?: unknown;
  cost_sum_minor_qty_units?: unknown;
  costedQtyUnits?: unknown;
  costSumMinorQtyUnits?: unknown;
}

export interface CostEvidence {
  costedQtyUnits: string;
  costSumMinorQtyUnits: string;
}

export interface ItemInvariantDetail {
  itemId: number;
  quantityBaselineLocations: Record<string, string>;
  quantityHotLocations: Record<string, string>;
  quantityFullLocations: Record<string, string>;
  costBaseline: CostEvidence;
  costHot: CostEvidence;
  costFull: CostEvidence;
  costBaselinePlusHot: CostEvidence;
  passed: boolean;
}

export interface InvariantVerificationResult {
  checkedItems: number;
  passedItems: number;
  mismatches: Array<{ itemId: number; reasons: string[] }>;
  items: ItemInvariantDetail[];
}

function readQuantityMap(rows: QuantityAggregateRow[]): Map<string, bigint> {
  const result = new Map<string, bigint>();
  for (const row of rows) {
    if (row.location_id === null || row.location_id === undefined) continue;
    const qty = bigintValue(row.qty_scaled ?? row.qtyScaled, 'quantity aggregate qty_scaled');
    if (qty === 0n) continue;
    const key = String(row.location_id);
    result.set(key, (result.get(key) ?? 0n) + qty);
  }
  return result;
}

function objectFromQuantityMap(map: Map<string, bigint>): Record<string, string> {
  return Object.fromEntries([...map.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => [key, value.toString()]));
}

function sameQuantityMap(left: Map<string, bigint>, right: Map<string, bigint>): boolean {
  const keys = new Set([...left.keys(), ...right.keys()]);
  for (const key of keys) {
    if ((left.get(key) ?? 0n) !== (right.get(key) ?? 0n)) return false;
  }
  return true;
}

function combineCost(left: CostEvidence, right: CostEvidence): CostEvidence {
  return {
    costedQtyUnits: (BigInt(left.costedQtyUnits) + BigInt(right.costedQtyUnits)).toString(),
    costSumMinorQtyUnits: (BigInt(left.costSumMinorQtyUnits) + BigInt(right.costSumMinorQtyUnits)).toString(),
  };
}

function readCostAggregate(rows: CostAggregateRow[]): CostEvidence {
  let qty = 0n;
  let sum = 0n;
  for (const row of rows) {
    const qtyValue = row.costed_qty_units ?? row.costedQtyUnits;
    const sumValue = row.cost_sum_minor_qty_units ?? row.costSumMinorQtyUnits;
    if (qtyValue !== null && qtyValue !== undefined) qty += bigintValue(qtyValue, 'costed quantity');
    if (sumValue !== null && sumValue !== undefined) sum += bigintValue(sumValue, 'cost sum');
  }
  return { costedQtyUnits: qty.toString(), costSumMinorQtyUnits: sum.toString() };
}

export interface VerifyMovingAverageInvariantOptions {
  cutoffBoundary: string;
  referenceNow: string;
  itemIds: number[];
  sourceMovementsTable?: string;
  hotMovementsTable?: string;
  quantityBaselineTable?: string;
  costBaselineTable?: string;
}

/**
 * Verifies the actual copied artifacts, not merely the mathematical partition:
 * quantity/cost baselines stored in the cutoff target plus copied hot movement
 * rows must reproduce the full-history movement aggregate at referenceNow.
 */
export function verifyMovingAverageInvariant(db: DatabaseSync, options: VerifyMovingAverageInvariantOptions): InvariantVerificationResult {
  const sourceTable = options.sourceMovementsTable ?? 'movements';
  const hotTable = options.hotMovementsTable ?? 'copied_movements';
  const quantityBaselineTable = options.quantityBaselineTable ?? 'opening_inventory_quantity_baseline';
  const costBaselineTable = options.costBaselineTable ?? 'opening_item_cost_baseline';
  const mismatches: Array<{ itemId: number; reasons: string[] }> = [];
  const details: ItemInvariantDetail[] = [];

  const fullStatement = db.prepare(`
    SELECT CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END AS location_id, SUM(qty_scaled) AS qty_scaled
    FROM ${sourceTable}
    WHERE item_id = ? AND created_at < ?
    GROUP BY CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END
  `);
  const hotStatement = db.prepare(`
    SELECT CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END AS location_id, SUM(qty_scaled) AS qty_scaled
    FROM ${hotTable}
    WHERE item_id = ? AND created_at >= ? AND created_at < ?
    GROUP BY CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END
  `);
  const baselineQuantityStatement = db.prepare(`
    SELECT location_id, qty_scaled FROM ${quantityBaselineTable} WHERE item_id = ?
  `);
  const fullCostStatement = db.prepare(`
    SELECT SUM(qty_scaled) AS costed_qty_units, SUM(qty_scaled * unit_cost_minor) AS cost_sum_minor_qty_units
    FROM ${sourceTable}
    WHERE item_id = ? AND created_at < ? AND unit_cost_minor IS NOT NULL
  `);
  const hotCostStatement = db.prepare(`
    SELECT SUM(qty_scaled) AS costed_qty_units, SUM(qty_scaled * unit_cost_minor) AS cost_sum_minor_qty_units
    FROM ${hotTable}
    WHERE item_id = ? AND created_at >= ? AND created_at < ? AND unit_cost_minor IS NOT NULL
  `);
  const baselineCostStatement = db.prepare(`
    SELECT costed_qty_units, cost_sum_minor_qty_units FROM ${costBaselineTable} WHERE item_id = ?
  `);

  for (const itemId of options.itemIds) {
    const fullQuantity = readQuantityMap(fullStatement.all(itemId, options.referenceNow) as unknown as QuantityAggregateRow[]);
    const hotQuantity = readQuantityMap(hotStatement.all(itemId, options.cutoffBoundary, options.referenceNow) as unknown as QuantityAggregateRow[]);
    const baselineQuantityRows = baselineQuantityStatement.all(itemId) as unknown as Array<{ location_id: number | bigint | null; qty_scaled: unknown }>;
    const baselineQuantity = readQuantityMap(baselineQuantityRows.map((row) => ({ location_id: row.location_id, qty_scaled: nullableBigintText(row.qty_scaled, 'baseline qty') })));
    const baselinePlusHotQuantity = new Map<string, bigint>();
    for (const [key, value] of baselineQuantity) baselinePlusHotQuantity.set(key, value);
    for (const [key, value] of hotQuantity) baselinePlusHotQuantity.set(key, (baselinePlusHotQuantity.get(key) ?? 0n) + value);

    const fullCost = readCostAggregate(fullCostStatement.all(itemId, options.referenceNow) as unknown as CostAggregateRow[]);
    const hotCost = readCostAggregate(hotCostStatement.all(itemId, options.cutoffBoundary, options.referenceNow) as unknown as CostAggregateRow[]);
    const baselineCostRows = baselineCostStatement.all(itemId) as unknown as CostAggregateRow[];
    const costBaseline = readCostAggregate(baselineCostRows);
    const costBaselinePlusHot = combineCost(costBaseline, hotCost);

    const reasons: string[] = [];
    if (!sameQuantityMap(baselinePlusHotQuantity, fullQuantity)) reasons.push('quantity baseline + hot movements differs from full history');
    if (costBaselinePlusHot.costedQtyUnits !== fullCost.costedQtyUnits) reasons.push('costed quantity denominator evidence differs');
    if (costBaselinePlusHot.costSumMinorQtyUnits !== fullCost.costSumMinorQtyUnits) reasons.push('cost sum numerator evidence differs');
    if (reasons.length > 0) mismatches.push({ itemId, reasons });
    details.push({
      itemId,
      quantityBaselineLocations: objectFromQuantityMap(baselineQuantity),
      quantityHotLocations: objectFromQuantityMap(hotQuantity),
      quantityFullLocations: objectFromQuantityMap(fullQuantity),
      costBaseline,
      costHot: hotCost,
      costFull: fullCost,
      costBaselinePlusHot,
      passed: reasons.length === 0,
    });
  }
  return {
    checkedItems: options.itemIds.length,
    passedItems: options.itemIds.length - mismatches.length,
    mismatches,
    items: details,
  };
}

interface StageMeasurement {
  name: string;
  durationMs: number;
  detail?: Record<string, unknown>;
}

function measureStage<T>(stages: StageMeasurement[], name: string, fn: () => T): T {
  const started = performance.now();
  try {
    const result = fn();
    stages.push({ name, durationMs: round4(performance.now() - started) });
    return result;
  } catch (error) {
    stages.push({ name, durationMs: round4(performance.now() - started), detail: { failed: true, error: error instanceof Error ? error.message : String(error) } });
    throw error;
  }
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function sha256FileSync(path: string): { sha256: string; bytes: number } {
  const hash = createHash('sha256');
  const fd = openSync(path, 'r');
  const buffer = Buffer.allocUnsafe(8 * 1024 * 1024);
  try {
    for (;;) {
      const bytesRead = readSync(fd, buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    closeSync(fd);
  }
  return { sha256: hash.digest('hex'), bytes: statSync(path).size };
}

function canonicalString(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'bigint') return JSON.stringify(value.toString());
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalString(entry)).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalString(entry)}`).join(',')}}`;
  }
  throw new Error(`cannot canonicalize value type ${typeof value}`);
}

function hashRowsStreaming(db: DatabaseSync, sql: string): { sha256: string; rowCount: number } {
  const hash = createHash('sha256');
  let rowCount = 0;
  for (const row of db.prepare(sql).iterate() as Iterable<Record<string, unknown>>) {
    hash.update(canonicalString(row));
    hash.update('\n');
    rowCount += 1;
  }
  return { sha256: hash.digest('hex'), rowCount };
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, (_key, entry) => typeof entry === 'bigint' ? entry.toString() : entry, 2)}\n`);
}

function latestBusinessTimestamp(db: DatabaseSync): string {
  const candidates: string[] = [];
  const queries: Array<[string, string]> = [
    ['sale_documents', 'created_at'],
    ['movements', 'created_at'],
    ['payment_allocations', 'created_at'],
    ['accounting_journal_entries', 'posted_at'],
    ['receivable_documents', 'created_at'],
    ['receivable_payment_documents', 'received_at'],
    ['cash_sessions', 'opened_at'],
    ['inventory_adjustments', 'created_at'],
    ['stock_opname_sessions', 'posted_at'],
  ];
  for (const [table, column] of queries) {
    if (!tableExists(db, table)) continue;
    const row = db.prepare(`SELECT MAX(${quoteIdentifier(column)}) AS value FROM ${quoteIdentifier(table)}`).get() as { value: string | null };
    if (row.value !== null) candidates.push(row.value);
  }
  if (candidates.length === 0) throw new Error('no business timestamp candidates found');
  return candidates.sort().at(-1) as string;
}

function createSelectionTables(db: DatabaseSync, cutoffBoundary: string, referenceNow: string): Record<string, number> {
  db.exec('DROP TABLE IF EXISTS temp.selected_sales');
  db.exec('DROP TABLE IF EXISTS temp.selected_receivables');
  db.exec('DROP TABLE IF EXISTS temp.selected_payment_documents');
  db.exec('DROP TABLE IF EXISTS temp.selected_journal_entries');
  db.exec('CREATE TEMP TABLE selected_sales(ref_id TEXT PRIMARY KEY, inclusion_reason TEXT NOT NULL)');
  db.exec('CREATE TEMP TABLE selected_receivables(id TEXT PRIMARY KEY, inclusion_reason TEXT NOT NULL)');
  db.exec('CREATE TEMP TABLE selected_payment_documents(id TEXT PRIMARY KEY, inclusion_reason TEXT NOT NULL)');
  db.exec('CREATE TEMP TABLE selected_journal_entries(id TEXT PRIMARY KEY, inclusion_reason TEXT NOT NULL)');

  db.prepare(`
    INSERT OR IGNORE INTO selected_sales(ref_id, inclusion_reason)
    SELECT ref_id, 'date_window' FROM sale_documents WHERE created_at >= ? AND created_at < ?
  `).run(cutoffBoundary, referenceNow);
  const salesDateWindow = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_sales');
  db.prepare(`
    INSERT OR IGNORE INTO selected_sales(ref_id, inclusion_reason)
    SELECT rd.sale_ref, 'open_receivable_closure'
    FROM receivable_documents rd
    JOIN receivable_outstanding_projection rop ON rop.receivable_id = rd.id
    WHERE rd.sale_ref IS NOT NULL AND rop.derived_status IN ('open','partial') AND rop.outstanding_minor > 0
  `).run();
  const salesSelected = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_sales');

  db.prepare(`
    INSERT OR IGNORE INTO selected_receivables(id, inclusion_reason)
    SELECT id, 'date_window' FROM receivable_documents WHERE created_at >= ? AND created_at < ?
  `).run(cutoffBoundary, referenceNow);
  const receivablesDateWindow = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_receivables');
  db.prepare(`
    INSERT OR IGNORE INTO selected_receivables(id, inclusion_reason)
    SELECT rd.id, 'open_state_closure'
    FROM receivable_documents rd
    JOIN receivable_outstanding_projection rop ON rop.receivable_id = rd.id
    WHERE rop.derived_status IN ('open','partial') AND rop.outstanding_minor > 0
  `).run();
  const receivablesSelected = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_receivables');

  db.prepare(`
    INSERT OR IGNORE INTO selected_payment_documents(id, inclusion_reason)
    SELECT id, 'date_window' FROM receivable_payment_documents WHERE received_at >= ? AND received_at < ?
  `).run(cutoffBoundary, referenceNow);
  const paymentDocsDateWindow = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_payment_documents');
  db.prepare(`
    INSERT OR IGNORE INTO selected_payment_documents(id, inclusion_reason)
    SELECT DISTINCT rpa.payment_document_id, 'selected_receivable_lineage'
    FROM receivable_payment_allocations rpa
    JOIN selected_receivables sr ON sr.id = rpa.receivable_id
  `).run();
  const paymentDocsSelected = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_payment_documents');

  db.prepare(`
    INSERT OR IGNORE INTO selected_journal_entries(id, inclusion_reason)
    SELECT id, 'date_window' FROM accounting_journal_entries WHERE posted_at >= ? AND posted_at < ?
  `).run(cutoffBoundary, referenceNow);
  const journalsDateWindow = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_journal_entries');
  db.prepare(`
    INSERT OR IGNORE INTO selected_journal_entries(id, inclusion_reason)
    SELECT DISTINCT rd.journal_id, 'selected_receivable_lineage'
    FROM receivable_documents rd JOIN selected_receivables sr ON sr.id = rd.id
    WHERE rd.journal_id IS NOT NULL
  `).run();
  db.prepare(`
    INSERT OR IGNORE INTO selected_journal_entries(id, inclusion_reason)
    SELECT DISTINCT rpd.journal_id, 'selected_payment_lineage'
    FROM receivable_payment_documents rpd JOIN selected_payment_documents sp ON sp.id = rpd.id
    WHERE rpd.journal_id IS NOT NULL
  `).run();
  db.prepare(`
    INSERT OR IGNORE INTO selected_journal_entries(id, inclusion_reason)
    SELECT e.id, 'selected_sale_lineage'
    FROM accounting_journal_entries e
    JOIN selected_sales ss ON e.source_type = 'sale' AND e.source_id = 'sale:' || ss.ref_id
  `).run();
  const journalsSelected = scalarNumber(db, 'SELECT COUNT(*) AS value FROM selected_journal_entries');

  const salesDateOnly = scalarNumber(db, 'SELECT COUNT(*) AS value FROM sale_documents WHERE created_at >= ? AND created_at < ?', cutoffBoundary, referenceNow);
  const movementsDateOnly = scalarNumber(db, 'SELECT COUNT(*) AS value FROM movements WHERE created_at >= ? AND created_at < ?', cutoffBoundary, referenceNow);
  const paymentAllocationsDateOnly = scalarNumber(db, 'SELECT COUNT(*) AS value FROM payment_allocations WHERE created_at >= ? AND created_at < ?', cutoffBoundary, referenceNow);
  const journalEntriesDateOnly = scalarNumber(db, 'SELECT COUNT(*) AS value FROM accounting_journal_entries WHERE posted_at >= ? AND posted_at < ?', cutoffBoundary, referenceNow);
  const journalLinesDateOnly = scalarNumber(db, `
    SELECT COUNT(*) AS value FROM accounting_journal_lines l
    JOIN accounting_journal_entries e ON e.id = l.journal_id
    WHERE e.posted_at >= ? AND e.posted_at < ?
  `, cutoffBoundary, referenceNow);
  const fraudLineDateOnly = tableExists(db, 'fraud_sale_line_evidence')
    ? scalarNumber(db, 'SELECT COUNT(*) AS value FROM fraud_sale_line_evidence WHERE created_at >= ? AND created_at < ?', cutoffBoundary, referenceNow)
    : 0;
  const fraudPaymentDateOnly = tableExists(db, 'fraud_sale_payment_evidence')
    ? scalarNumber(db, 'SELECT COUNT(*) AS value FROM fraud_sale_payment_evidence WHERE created_at >= ? AND created_at < ?', cutoffBoundary, referenceNow)
    : 0;

  return {
    salesDateWindow,
    salesOpenClosureAdded: salesSelected - salesDateWindow,
    salesSelected,
    receivablesDateWindow,
    receivablesOpenStateAdded: receivablesSelected - receivablesDateWindow,
    receivablesSelected,
    paymentDocsDateWindow,
    paymentDocsLineageAdded: paymentDocsSelected - paymentDocsDateWindow,
    paymentDocsSelected,
    journalsDateWindow,
    journalsLineageAdded: journalsSelected - journalsDateWindow,
    journalsSelected,
    salesDateOnly,
    movementsDateOnly,
    paymentAllocationsDateOnly,
    journalEntriesDateOnly,
    journalLinesDateOnly,
    fraudLineDateOnly,
    fraudPaymentDateOnly,
    coreRowsDateOnly: salesDateOnly + movementsDateOnly + paymentAllocationsDateOnly + journalEntriesDateOnly + journalLinesDateOnly,
    planningRowsDateOnly: fraudLineDateOnly + fraudPaymentDateOnly,
  };
}

function attachTarget(db: DatabaseSync, targetPath: string): void {
  db.prepare('ATTACH DATABASE ? AS out').run(targetPath);
}

function detachTarget(db: DatabaseSync): void {
  db.exec('DETACH DATABASE out');
}

function copyTable(db: DatabaseSync, table: string, whereSql: string): number {
  if (!tableExists(db, table)) return -1;
  const quoted = quoteIdentifier(table);
  db.exec(`CREATE TABLE out.${quoted} AS SELECT * FROM main.${quoted} ${whereSql}`);
  return scalarNumber(db, `SELECT COUNT(*) AS value FROM out.${quoted}`);
}

function copyForwardSelection(db: DatabaseSync, cutoffBoundary: string, referenceNow: string): Record<string, number> {
  const rows: Record<string, number> = {};
  const masterTables = [
    'locations', 'items', 'customers', 'customer_types', 'customer_tiers', 'payment_channels', 'banks',
    'accounting_accounts', 'accounting_counterparties', 'accounting_posting_rule_sets', 'accounting_posting_rule_lines',
    'customer_credit_global_policy', 'customer_credit_policies', 'customer_credit_tier_policies',
    'auth_roles', 'auth_users', 'auth_devices', 'auth_user_roles', 'auth_role_permissions',
  ];
  for (const table of masterTables) rows[table] = copyTable(db, table, '');

  rows.sale_documents = copyTable(db, 'sale_documents', 'WHERE ref_id IN (SELECT ref_id FROM temp.selected_sales)');
  rows.payment_allocations = copyTable(db, 'payment_allocations', 'WHERE sale_ref IN (SELECT ref_id FROM temp.selected_sales)');
  rows.movements = copyTable(db, 'movements', `WHERE (created_at >= ${JSON.stringify(cutoffBoundary)} AND created_at < ${JSON.stringify(referenceNow)}) OR ref_id IN (SELECT ref_id FROM temp.selected_sales)`);
  rows.fraud_sale_line_evidence = copyTable(db, 'fraud_sale_line_evidence', 'WHERE sale_ref IN (SELECT ref_id FROM temp.selected_sales)');
  rows.fraud_sale_payment_evidence = copyTable(db, 'fraud_sale_payment_evidence', 'WHERE sale_ref IN (SELECT ref_id FROM temp.selected_sales)');
  rows.cash_sessions = copyTable(db, 'cash_sessions', `WHERE (opened_at < ${JSON.stringify(referenceNow)} AND COALESCE(closed_at, '9999-12-31T00:00:00.000Z') >= ${JSON.stringify(cutoffBoundary)}) OR closed_at IS NULL OR id IN (SELECT cash_session_id FROM main.sale_documents WHERE ref_id IN (SELECT ref_id FROM temp.selected_sales)) OR id IN (SELECT cash_session_id FROM main.receivable_payment_documents WHERE id IN (SELECT id FROM temp.selected_payment_documents))`);
  rows.accounting_journal_entries = copyTable(db, 'accounting_journal_entries', 'WHERE id IN (SELECT id FROM temp.selected_journal_entries)');
  rows.accounting_journal_lines = copyTable(db, 'accounting_journal_lines', 'WHERE journal_id IN (SELECT id FROM temp.selected_journal_entries)');
  rows.receivable_documents = copyTable(db, 'receivable_documents', 'WHERE id IN (SELECT id FROM temp.selected_receivables)');
  rows.receivable_payment_documents = copyTable(db, 'receivable_payment_documents', 'WHERE id IN (SELECT id FROM temp.selected_payment_documents)');
  rows.receivable_payment_allocations = copyTable(db, 'receivable_payment_allocations', 'WHERE payment_document_id IN (SELECT id FROM temp.selected_payment_documents) OR receivable_id IN (SELECT id FROM temp.selected_receivables)');
  rows.receivable_payment_tenders = copyTable(db, 'receivable_payment_tenders', 'WHERE payment_document_id IN (SELECT id FROM temp.selected_payment_documents)');
  rows.receivable_outstanding_projection = copyTable(db, 'receivable_outstanding_projection', 'WHERE receivable_id IN (SELECT id FROM temp.selected_receivables)');
  rows.stock_balance_projection = copyTable(db, 'stock_balance_projection', '');
  rows.inventory_adjustments = copyTable(db, 'inventory_adjustments', `WHERE created_at >= ${JSON.stringify(cutoffBoundary)} AND created_at < ${JSON.stringify(referenceNow)}`);
  rows.stock_opname_sessions = copyTable(db, 'stock_opname_sessions', `WHERE (created_at >= ${JSON.stringify(cutoffBoundary)} AND created_at < ${JSON.stringify(referenceNow)}) OR status IN ('draft','counting','in_review','approved')`);
  rows.stock_opname_lines = copyTable(db, 'stock_opname_lines', 'WHERE session_id IN (SELECT id FROM out.stock_opname_sessions)');
  rows.stock_opname_count_observations = copyTable(db, 'stock_opname_count_observations', 'WHERE line_id IN (SELECT id FROM out.stock_opname_lines)');
  rows.sales_return_documents = copyTable(db, 'sales_return_documents', `WHERE (created_at >= ${JSON.stringify(cutoffBoundary)} AND created_at < ${JSON.stringify(referenceNow)}) OR reference_sale_ref IN (SELECT ref_id FROM temp.selected_sales)`);
  rows.sales_return_lines = copyTable(db, 'sales_return_lines', 'WHERE return_id IN (SELECT id FROM out.sales_return_documents)');
  rows.audit_events = copyTable(db, 'audit_events', `WHERE occurred_at >= ${JSON.stringify(cutoffBoundary)} AND occurred_at < ${JSON.stringify(referenceNow)}`);
  rows.posting_requests = copyTable(db, 'posting_requests', `WHERE created_at >= ${JSON.stringify(cutoffBoundary)} AND created_at < ${JSON.stringify(referenceNow)}`);
  return rows;
}

function deriveOpeningBaseline(db: DatabaseSync, cutoffBoundary: string): { quantityHash: string; costHash: string; quantityRows: number; costRows: number; highwaterMovementId: number } {
  db.exec(`
    CREATE TABLE out.opening_inventory_quantity_baseline AS
    SELECT
      item_id,
      CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END AS location_id,
      CAST(SUM(qty_scaled) AS TEXT) AS qty_scaled,
      COUNT(*) AS source_movement_count,
      MAX(id) AS boundary_highwater_movement_id,
      ${JSON.stringify(cutoffBoundary)} AS cutoff_boundary
    FROM main.movements
    WHERE created_at < ${JSON.stringify(cutoffBoundary)}
    GROUP BY item_id, CASE WHEN qty_scaled < 0 THEN from_loc ELSE to_loc END;

    CREATE TABLE out.opening_item_cost_baseline AS
    SELECT
      item_id,
      CAST(SUM(qty_scaled) AS TEXT) AS costed_qty_units,
      CAST(SUM(qty_scaled * unit_cost_minor) AS TEXT) AS cost_sum_minor_qty_units,
      COUNT(*) AS source_costed_movement_count,
      MAX(id) AS boundary_highwater_movement_id,
      ${JSON.stringify(cutoffBoundary)} AS cutoff_boundary
    FROM main.movements
    WHERE created_at < ${JSON.stringify(cutoffBoundary)} AND unit_cost_minor IS NOT NULL
    GROUP BY item_id;

    CREATE TABLE out.archive_cutoff_boundary_metadata(
      metadata_key TEXT PRIMARY KEY,
      metadata_value TEXT NOT NULL
    );
  `);
  const insert = db.prepare('INSERT INTO out.archive_cutoff_boundary_metadata(metadata_key, metadata_value) VALUES (?, ?)');
  insert.run('cutoff_boundary', cutoffBoundary);
  insert.run('baseline_semantics', 'opening_inventory_quantity_baseline is per item/location exact signed qty_scaled at cutoff; opening_item_cost_baseline is company-wide exact moving-average numerator/denominator evidence at cutoff');
  insert.run('not_in_scope', 'accounting/clearing opening baseline and federated reporting bridge are measured as copied rows but not mathematically validated in this lane');
  const quantityHash = hashRowsStreaming(db, 'SELECT * FROM out.opening_inventory_quantity_baseline ORDER BY item_id, location_id');
  const costHash = hashRowsStreaming(db, 'SELECT * FROM out.opening_item_cost_baseline ORDER BY item_id');
  const highwaterMovementId = scalarNumber(db, 'SELECT COALESCE(MAX(id), 0) AS value FROM main.movements WHERE created_at < ?', cutoffBoundary);
  return {
    quantityHash: quantityHash.sha256,
    costHash: costHash.sha256,
    quantityRows: quantityHash.rowCount,
    costRows: costHash.rowCount,
    highwaterMovementId,
  };
}

function pickSampleItems(db: DatabaseSync, sampleCount: number): number[] {
  const rows = db.prepare('SELECT DISTINCT item_id FROM movements ORDER BY item_id').all() as Array<{ item_id: number }>;
  const ids = rows.map((row) => Number(row.item_id));
  if (ids.length <= sampleCount) return ids;
  const picked = new Set<number>();
  for (let index = 0; index < sampleCount; index += 1) {
    picked.add(ids[Math.floor(index * (ids.length - 1) / Math.max(1, sampleCount - 1))]);
  }
  return [...picked].sort((left, right) => left - right);
}

function countSourceRows(db: DatabaseSync): Record<string, number> {
  const tables = [
    'items', 'customers', 'sale_documents', 'payment_allocations', 'movements',
    'accounting_journal_entries', 'accounting_journal_lines', 'receivable_documents',
    'receivable_payment_documents', 'receivable_payment_allocations', 'cash_sessions',
    'fraud_sale_line_evidence', 'fraud_sale_payment_evidence', 'stock_balance_projection',
  ];
  const result: Record<string, number> = {};
  for (const table of tables) {
    if (tableExists(db, table)) result[table] = scalarNumber(db, `SELECT COUNT(*) AS value FROM ${quoteIdentifier(table)}`);
  }
  return result;
}

function productionEvidenceZone(dateWindowSales: number): string {
  if (dateWindowSales <= 3_000) return 'within-only-success-proof-3k';
  if (dateWindowSales < 100_000) return 'above-success-proof-below-100k-deterministic-failure';
  if (dateWindowSales < 250_000) return '100k-250k-deterministic-failure-zone';
  if (dateWindowSales < 500_000) return 'above-250k-failure-below-500k-fatal-zone';
  return '500k-plus-fatal-heap-zone';
}

export interface SingleRehearsalOptions {
  fixturePath: string;
  scaleSales: number;
  outputRoot: string;
  windowKey: CutoffWindowKey;
  repeatIndex: number;
  sampleItems?: number;
  keepRuntime?: boolean;
}

export interface RehearsalEvidence {
  evidenceFormatVersion: 1;
  lane: 'archive-cutoff-rehearsal-2026-12';
  status: 'pass' | 'error';
  createdAt: string;
  fixture: Record<string, unknown>;
  boundary: Record<string, unknown>;
  selection: Record<string, number>;
  copiedRows: Record<string, number>;
  sourceCounts: Record<string, number>;
  volumeAssessment: Record<string, unknown>;
  baseline: Record<string, unknown>;
  invariant: Record<string, unknown>;
  stages: StageMeasurement[];
  hashes: Record<string, unknown>;
  evidencePath?: string;
  error?: string;
  totalWallTimeMs: number;
}

export function runSingleRehearsal(options: SingleRehearsalOptions): RehearsalEvidence {
  const totalStarted = performance.now();
  const createdAt = new Date().toISOString();
  const sampleItems = options.sampleItems ?? 256;
  const spec = windowSpec(options.windowKey);
  const runtimeDir = join(options.outputRoot, 'runtime', `scale-${options.scaleSales}`, options.windowKey, `r${options.repeatIndex}`);
  const evidenceDir = join(options.outputRoot, 'evidence');
  mkdirSync(runtimeDir, { recursive: true });
  mkdirSync(evidenceDir, { recursive: true });
  const workPath = join(runtimeDir, 'work-copy.sqlite');
  const targetPath = join(runtimeDir, 'copy-forward-target.sqlite');
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    rmSync(`${workPath}${suffix}`, { force: true });
    rmSync(`${targetPath}${suffix}`, { force: true });
  }

  const stages: StageMeasurement[] = [];
  let status: 'pass' | 'error' = 'pass';
  let errorMessage: string | undefined;
  let fixtureInfo: Record<string, unknown> = { path: options.fixturePath, scaleSales: options.scaleSales };
  let boundary: Record<string, unknown> = { window: spec };
  let selection: Record<string, number> = {};
  let copiedRows: Record<string, number> = {};
  let sourceCounts: Record<string, number> = {};
  let volumeAssessment: Record<string, unknown> = {};
  let baseline: Record<string, unknown> = {};
  let invariant: Record<string, unknown> = {};
  const hashes: Record<string, unknown> = {};
  let db: DatabaseSync | null = null;

  try {
    measureStage(stages, 'copy-source-fixture-to-disposable-copy', () => {
      copyFileSync(options.fixturePath, workPath);
      return true;
    });
    const sourceHash = measureStage(stages, 'hash-disposable-source-copy-sha256', () => sha256FileSync(workPath));
    hashes.disposableSource = sourceHash;

    db = new DatabaseSync(workPath);
    db.exec('PRAGMA foreign_keys = OFF');

    const profile = measureStage(stages, 'profile-source-and-resolve-cutoff-boundary', () => {
      sourceCounts = countSourceRows(db as DatabaseSync);
      const latest = latestBusinessTimestamp(db as DatabaseSync);
      const referenceNow = referenceNowCeiling(latest);
      const cutoffBoundary = cutoffBoundaryForWindow(referenceNow, options.windowKey);
      const windowDays = (Date.parse(referenceNow) - Date.parse(cutoffBoundary)) / DAY_MS;
      return { latestBusinessTimestamp: latest, referenceNow, cutoffBoundary, windowDays };
    });
    boundary = { ...boundary, ...profile };

    selection = measureStage(stages, 'selection-and-open-state-closure-analysis', () => createSelectionTables(db as DatabaseSync, profile.cutoffBoundary, profile.referenceNow));

    attachTarget(db, targetPath);
    copiedRows = measureStage(stages, 'copy-forward-recent-plus-state-closure-rows', () => copyForwardSelection(db as DatabaseSync, profile.cutoffBoundary, profile.referenceNow));
    baseline = measureStage(stages, 'derive-opening-moving-average-baseline', () => deriveOpeningBaseline(db as DatabaseSync, profile.cutoffBoundary));

    const verification = measureStage(stages, 'verify-moving-average-opening-baseline-samples', () => {
      const itemIds = pickSampleItems(db as DatabaseSync, sampleItems);
      return verifyMovingAverageInvariant(db as DatabaseSync, {
        cutoffBoundary: profile.cutoffBoundary,
        referenceNow: profile.referenceNow,
        itemIds,
        sourceMovementsTable: 'main.movements',
        hotMovementsTable: 'out.movements',
        quantityBaselineTable: 'out.opening_inventory_quantity_baseline',
        costBaselineTable: 'out.opening_item_cost_baseline',
      });
    });
    invariant = {
      sampleItemsRequested: sampleItems,
      checkedItems: verification.checkedItems,
      passedItems: verification.passedItems,
      mismatchCount: verification.mismatches.length,
      mismatches: verification.mismatches.slice(0, 25),
      sampleDetails: verification.items.slice(0, 12),
    };
    if (verification.mismatches.length > 0) throw new Error(`moving-average invariant failed for ${verification.mismatches.length} sampled items`);

    detachTarget(db);
    db.close();
    db = null;

    const targetHash = measureStage(stages, 'hash-copy-forward-target-sha256', () => sha256FileSync(targetPath));
    hashes.copyForwardTarget = targetHash;

    const selectedCoreRows = ['sale_documents', 'movements', 'payment_allocations', 'accounting_journal_entries', 'accounting_journal_lines']
      .reduce((sum, table) => sum + Math.max(0, copiedRows[table] ?? 0), 0);
    const dateOnlyCoreRows = selection.coreRowsDateOnly ?? 0;
    const windowDays = Number(profile.windowDays);
    volumeAssessment = {
      evidenceZoneByDateWindowSaleDocuments: productionEvidenceZone(selection.salesDateOnly ?? 0),
      dateWindowSaleDocuments: selection.salesDateOnly ?? 0,
      dateWindowSalesPerCalendarDay: round4((selection.salesDateOnly ?? 0) / windowDays),
      dateOnlyCoreRows,
      selectedCoreRowsIncludingClosure: selectedCoreRows,
      closureInflationCoreRows: selectedCoreRows - dateOnlyCoreRows,
      closureInflationRatioVsDateOnly: dateOnlyCoreRows === 0 ? null : round4(selectedCoreRows / dateOnlyCoreRows),
      copiedRowsTotal: Object.values(copiedRows).filter((value) => value > 0).reduce((sum, value) => sum + value, 0),
    };

    fixtureInfo = {
      ...fixtureInfo,
      basename: basename(options.fixturePath),
      bytes: sourceHash.bytes,
      sha256: sourceHash.sha256,
    };
    boundary = {
      ...boundary,
      selectionPredicate: 'created_at/posted_at/received_at >= cutoffBoundary AND < referenceNow, plus open/partial receivable state closure and selected lineage',
    };
  } catch (error) {
    status = 'error';
    errorMessage = error instanceof Error ? error.message : String(error);
  } finally {
    if (db !== null) {
      try { db.close(); } catch { /* best effort cleanup */ }
    }
  }

  const totalWallTimeMs = round4(performance.now() - totalStarted);
  const evidence: RehearsalEvidence = {
    evidenceFormatVersion: 1,
    lane: 'archive-cutoff-rehearsal-2026-12',
    status,
    createdAt,
    fixture: fixtureInfo,
    boundary,
    selection,
    copiedRows,
    sourceCounts,
    volumeAssessment,
    baseline,
    invariant,
    stages,
    hashes,
    error: errorMessage,
    totalWallTimeMs,
  };
  const evidencePath = join(evidenceDir, `scale-${options.scaleSales}-${options.windowKey}-r${options.repeatIndex}.json`);
  evidence.evidencePath = evidencePath;
  writeJson(evidencePath, evidence);
  if (options.keepRuntime !== true) rmSync(runtimeDir, { recursive: true, force: true });
  return evidence;
}

export interface RunPlanOptions {
  fixtureRoot: string;
  outputRoot: string;
  scales?: number[];
  windowKeys?: CutoffWindowKey[];
  repeats?: number;
  sampleItems?: number;
  keepRuntime?: boolean;
}

export function runRehearsalPlan(options: RunPlanOptions): RehearsalEvidence[] {
  const scales = options.scales ?? [100_000, 250_000];
  const windowKeys = options.windowKeys ?? ['14d', '1m', '3m'];
  const repeats = options.repeats ?? 1;
  const results: RehearsalEvidence[] = [];
  for (const scale of scales) {
    const fixturePath = join(options.fixtureRoot, `scale-${scale}.sqlite`);
    if (!existsSync(fixturePath)) throw new Error(`missing fixture: ${fixturePath}`);
    for (const windowKey of windowKeys) {
      for (let repeatIndex = 1; repeatIndex <= repeats; repeatIndex += 1) {
        results.push(runSingleRehearsal({
          fixturePath,
          scaleSales: scale,
          outputRoot: options.outputRoot,
          windowKey,
          repeatIndex,
          sampleItems: options.sampleItems,
          keepRuntime: options.keepRuntime,
        }));
      }
    }
  }
  return results;
}

function parseCliList<T extends string>(value: string | undefined, fallback: T[]): T[] {
  if (value === undefined || value === '') return fallback;
  return value.split(',').map((entry) => entry.trim() as T).filter(Boolean);
}

function dirnameImportMeta(): string {
  return fileURLToPath(new URL('.', import.meta.url));
}

export function cliMain(argv: string[] = process.argv.slice(2)): void {
  const scriptDir = resolve(dirnameImportMeta());
  const repoRoot = resolve(scriptDir, '..', '..');
  const scales = parseCliList(argv[0], ['100000', '250000']).map((entry) => Number(entry));
  const windows = parseCliList<CutoffWindowKey>(argv[1], ['14d', '1m', '3m']);
  const repeats = argv[2] === undefined ? 1 : Number(argv[2]);
  const keepRuntime = argv.includes('--keep-runtime');
  const results = runRehearsalPlan({
    fixtureRoot: join(repoRoot, 'ops', 'scale-capacity-2026-12', 'fixtures'),
    outputRoot: scriptDir,
    scales,
    windowKeys: windows,
    repeats,
    keepRuntime,
  });
  const summary = results.map((result) => ({
    scaleSales: result.fixture.scaleSales,
    window: (result.boundary.window as CutoffWindowSpec | undefined)?.key,
    status: result.status,
    totalWallTimeMs: result.totalWallTimeMs,
    evidencePath: result.evidencePath,
    invariantMismatches: (result.invariant as { mismatchCount?: number }).mismatchCount,
  }));
  console.log(JSON.stringify({ status: results.every((row) => row.status === 'pass') ? 'pass' : 'error', results: summary }, null, 2));
  if (!results.every((row) => row.status === 'pass')) process.exitCode = 1;
}

const invokedAsScript = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedAsScript) cliMain();
