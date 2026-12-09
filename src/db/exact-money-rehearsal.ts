import { createHash } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { exactDecimalToString, parseExactDecimal, type ExactDecimal } from '../lib/exact-number.ts';
import {
  convertLegacyScale0MoneyV1ToMinor,
  legacyScale0MoneyV1,
  moneyMinorFromExactDecimal,
  percentFromExactDecimal,
  quantityFromExactDecimal,
  MONEY_MINOR_SCALE,
  PERCENT_SCALE,
  QUANTITY_SCALE,
} from '../lib/exact-values.ts';
import { assertSqliteInt64Range } from '../lib/sqlite-bigint.ts';
import { applyMigrations, SCHEMA_VERSION } from './schema.ts';

export const EXACT_MONEY_REHEARSAL_SCHEMA_VERSION = SCHEMA_VERSION + 1;
export const EXACT_MONEY_REHEARSAL_LABEL = 'em5-exact-money-rehearsal-local';

type LegacyRepresentation = 'integer_scale0_money' | 'real_major_decimal';
type SemanticConversion = 'money' | 'quantity' | 'percent';

interface ConversionColumnSpec {
  readonly table: string;
  readonly column: string;
  readonly rowIdColumn: string;
  readonly targetColumn: string;
  readonly semantic: SemanticConversion;
  readonly targetScale: number;
  readonly nullable: boolean;
  readonly legacyRepresentation: LegacyRepresentation;
  readonly mutable: boolean;
  readonly existingExactColumn?: string;
}

const MUTABLE_COLUMNS: readonly ConversionColumnSpec[] = [
  { table: 'items', column: 'price', rowIdColumn: 'id', targetColumn: 'price_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'integer_scale0_money', mutable: true },
  { table: 'cash_sessions', column: 'opening_float', rowIdColumn: 'id', targetColumn: 'opening_float_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: true },
  { table: 'cash_sessions', column: 'expected_cash', rowIdColumn: 'id', targetColumn: 'expected_cash_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: true, legacyRepresentation: 'real_major_decimal', mutable: true },
  { table: 'cash_sessions', column: 'counted_cash', rowIdColumn: 'id', targetColumn: 'counted_cash_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: true, legacyRepresentation: 'real_major_decimal', mutable: true },
  { table: 'cash_sessions', column: 'difference', rowIdColumn: 'id', targetColumn: 'difference_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: true, legacyRepresentation: 'real_major_decimal', mutable: true },
  { table: 'receivable_reminder_outbox_items', column: 'amount', rowIdColumn: 'id', targetColumn: 'amount_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: true },
];

const IMMUTABLE_COLUMNS: readonly ConversionColumnSpec[] = [
  { table: 'movements', column: 'qty', rowIdColumn: 'id', targetColumn: 'qty_scaled', semantic: 'quantity', targetScale: QUANTITY_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: false, existingExactColumn: 'qty_scaled' },
  { table: 'movements', column: 'unit_cost', rowIdColumn: 'id', targetColumn: 'unit_cost_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: true, legacyRepresentation: 'real_major_decimal', mutable: false, existingExactColumn: 'unit_cost_minor' },
  { table: 'movements', column: 'unit_price', rowIdColumn: 'id', targetColumn: 'unit_price_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: true, legacyRepresentation: 'real_major_decimal', mutable: false },
  { table: 'movements', column: 'discount_percent', rowIdColumn: 'id', targetColumn: 'discount_percent_scaled', semantic: 'percent', targetScale: PERCENT_SCALE, nullable: true, legacyRepresentation: 'real_major_decimal', mutable: false },
  { table: 'sale_documents', column: 'total', rowIdColumn: 'ref_id', targetColumn: 'total_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: false },
  { table: 'sale_documents', column: 'total_paid', rowIdColumn: 'ref_id', targetColumn: 'total_paid_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: false },
  { table: 'sale_documents', column: 'change_amount', rowIdColumn: 'ref_id', targetColumn: 'change_amount_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: false },
  { table: 'payment_allocations', column: 'amount', rowIdColumn: 'id', targetColumn: 'amount_minor', semantic: 'money', targetScale: MONEY_MINOR_SCALE, nullable: false, legacyRepresentation: 'real_major_decimal', mutable: false },
];

const ALL_COLUMNS = [...MUTABLE_COLUMNS, ...IMMUTABLE_COLUMNS] as const;

export type CleansingOutcome = 'converted' | 'already_exact' | 'null_preserved' | 'rejected';

export interface ExactMoneyCleansingRowReport {
  readonly table: string;
  readonly column: string;
  readonly rowId: string;
  readonly outcome: CleansingOutcome;
  readonly sourceRepresentation: 'integer_scale0' | 'real_shortest_round_trip' | 'existing_exact_integer' | 'null' | 'unsupported';
  readonly sourceValue: string | null;
  readonly shortestRoundTripEvidence: string | null;
  readonly scaleViolation: boolean;
  readonly exactOutput: string | null;
  readonly exactOutputHash: string | null;
  readonly unconvertibleValue: string | null;
  readonly rejectionReason: string | null;
  readonly proposedOwnerAction: 'none' | 'manual_correction_required';
}

export interface ExactMoneyCleansingColumnReport {
  readonly table: string;
  readonly column: string;
  readonly rowIdColumn: string;
  readonly targetColumn: string;
  readonly mutable: boolean;
  readonly scannedCount: number;
  readonly convertedCount: number;
  readonly alreadyExactCount: number;
  readonly nullPreservedCount: number;
  readonly rejectedCount: number;
  readonly exactOutputHash: string;
  readonly rows: readonly ExactMoneyCleansingRowReport[];
}

export interface ExactMoneyRehearsalValidation {
  readonly mutableTables: Record<string, { readonly sourceRows: number; readonly targetRows: number }>;
  readonly immutableEvidence: Record<string, { readonly sourceRows: number; readonly stagingRows: number; readonly rebuildRows: number }>;
  readonly foreignKeyCheckPassed: boolean;
}

export interface ExactMoneyProvenanceInventoryEntry {
  readonly table: string;
  readonly provenanceClass: 'mixed_exact_target_columns_partially_backfilled' | 'exact_integer_legacy_derived_capture' | 'exact_decimal_text_legacy_derived_evidence' | 'born_exact_greenfield' | 'canonical_exact_policy_payload';
  readonly rowCount: number;
  readonly detailCounts: Record<string, number>;
}

export interface ExactMoneyRehearsalReport {
  readonly formatVersion: 1;
  readonly rehearsalId: 'em5-exact-money-rehearsal-v1';
  readonly copyOnly: true;
  readonly productionMutation: false;
  readonly laneLocalSchemaVersion: number;
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly status: 'pass' | 'failed_closed';
  readonly columns: readonly ExactMoneyCleansingColumnReport[];
  readonly provenanceInventory: readonly ExactMoneyProvenanceInventoryEntry[];
  readonly validation: ExactMoneyRehearsalValidation;
  readonly checksum: string;
}

interface EvaluatedValue {
  readonly outcome: CleansingOutcome;
  readonly exactUnits: bigint | null;
  readonly sourceRepresentation: ExactMoneyCleansingRowReport['sourceRepresentation'];
  readonly sourceValue: string | null;
  readonly shortestRoundTripEvidence: string | null;
  readonly scaleViolation: boolean;
  readonly unconvertibleValue: string | null;
  readonly rejectionReason: string | null;
}

interface WorkRow {
  readonly spec: ConversionColumnSpec;
  readonly rowId: string;
  readonly rowIdValue: string | bigint;
  readonly evaluation: EvaluatedValue;
  readonly report: ExactMoneyCleansingRowReport;
}

interface ColumnWork {
  readonly spec: ConversionColumnSpec;
  readonly rows: readonly WorkRow[];
  readonly report: ExactMoneyCleansingColumnReport;
}

export class ExactMoneyRehearsalError extends Error {
  readonly code = 'exact_money_rehearsal_failed_closed';
  readonly report: ExactMoneyRehearsalReport;

  constructor(report: ExactMoneyRehearsalReport) {
    super('exact money rehearsal conversion failed closed; see row-level cleansing report');
    this.report = report;
  }
}

function stableReportJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('report numeric value must be finite');
    return JSON.stringify(value);
  }
  if (typeof value === 'bigint') return JSON.stringify(value.toString(10));
  if (Array.isArray(value)) return `[${value.map((entry) => stableReportJson(entry)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableReportJson(entry)}`).join(',')}}`;
  }
  throw new Error('report value is not deterministically serializable');
}

function sha256Canonical(value: unknown): string {
  return createHash('sha256').update(stableReportJson(value), 'utf8').digest('hex');
}

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function countRows(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function rowKey(value: unknown): string {
  if (typeof value === 'bigint') return value.toString(10);
  if (typeof value === 'string' && value.length > 0) return value;
  throw new Error(`unsupported rehearsal row id value: ${String(value)}`);
}

function sqliteInput(value: unknown): SQLInputValue {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' || value instanceof Uint8Array) return value;
  throw new Error(`unsupported sqlite rehearsal value type: ${typeof value}`);
}

function normalizeSqliteValue(value: unknown): unknown {
  if (typeof value === 'bigint') return { bigint: value.toString(10) };
  if (Array.isArray(value)) return value.map(normalizeSqliteValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = normalizeSqliteValue(entry);
    return out;
  }
  return value;
}

function rowEvidenceHash(row: Record<string, unknown>): string {
  const plain: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) plain[key] = normalizeSqliteValue(value);
  return sha256Canonical(plain);
}

function exactRowOutputHash(table: string, column: string, rowId: string, exactOutput: string | null): string {
  return sha256Canonical({ table, column, rowId, exactOutput });
}

function exactGroupOutputHash(table: string, rowId: string, outputs: readonly { column: string; exactOutput: string | null }[]): string {
  return sha256Canonical({ table, rowId, outputs });
}

function decimalFromLegacyReal(value: number | bigint): ExactDecimal {
  if (typeof value === 'bigint') return Object.freeze({ coefficient: value, scale: 0 });
  return parseExactDecimal(value);
}

function exactUnitsFromDecimal(decimal: ExactDecimal, semantic: SemanticConversion): bigint {
  if (semantic === 'money') return moneyMinorFromExactDecimal(decimal).units;
  if (semantic === 'quantity') return quantityFromExactDecimal(decimal).units;
  return percentFromExactDecimal(decimal).units;
}

function unsupported(evaluation: Partial<EvaluatedValue>): EvaluatedValue {
  return {
    outcome: 'rejected',
    exactUnits: null,
    sourceRepresentation: 'unsupported',
    sourceValue: null,
    shortestRoundTripEvidence: null,
    scaleViolation: false,
    unconvertibleValue: null,
    rejectionReason: 'unsupported source representation',
    ...evaluation,
  };
}

function evaluateExistingExact(value: unknown, spec: ConversionColumnSpec): EvaluatedValue | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'bigint') {
    return unsupported({
      sourceRepresentation: 'existing_exact_integer',
      unconvertibleValue: typeof value,
      rejectionReason: `${spec.existingExactColumn ?? 'existing exact column'} was not read as sqlite bigint`,
    });
  }
  try {
    assertSqliteInt64Range(value, `${spec.table}.${spec.existingExactColumn ?? spec.targetColumn}`);
  } catch (error) {
    return unsupported({
      sourceRepresentation: 'existing_exact_integer',
      sourceValue: value.toString(10),
      unconvertibleValue: value.toString(10),
      rejectionReason: error instanceof Error ? error.message : String(error),
    });
  }
  return {
    outcome: 'already_exact',
    exactUnits: value,
    sourceRepresentation: 'existing_exact_integer',
    sourceValue: value.toString(10),
    shortestRoundTripEvidence: null,
    scaleViolation: false,
    unconvertibleValue: null,
    rejectionReason: null,
  };
}

function evaluateLegacyOnly(spec: ConversionColumnSpec, value: unknown): EvaluatedValue {
  if (value === null) {
    if (spec.nullable) {
      return {
        outcome: 'null_preserved',
        exactUnits: null,
        sourceRepresentation: 'null',
        sourceValue: null,
        shortestRoundTripEvidence: null,
        scaleViolation: false,
        unconvertibleValue: null,
        rejectionReason: null,
      };
    }
    return unsupported({
      sourceRepresentation: 'null',
      rejectionReason: `${spec.table}.${spec.column} is null but the target fact is required`,
      unconvertibleValue: 'null',
    });
  }

  if (spec.legacyRepresentation === 'integer_scale0_money') {
    if (typeof value !== 'bigint') {
      return unsupported({ unconvertibleValue: typeof value, rejectionReason: 'legacy scale-0 integer was not read as sqlite bigint' });
    }
    try {
      const exact = convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(value)).units;
      assertSqliteInt64Range(exact, `${spec.table}.${spec.targetColumn}`);
      return {
        outcome: 'converted',
        exactUnits: exact,
        sourceRepresentation: 'integer_scale0',
        sourceValue: value.toString(10),
        shortestRoundTripEvidence: value.toString(10),
        scaleViolation: false,
        unconvertibleValue: null,
        rejectionReason: null,
      };
    } catch (error) {
      return unsupported({
        sourceRepresentation: 'integer_scale0',
        sourceValue: value.toString(10),
        shortestRoundTripEvidence: value.toString(10),
        unconvertibleValue: value.toString(10),
        rejectionReason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (typeof value !== 'number' && typeof value !== 'bigint') {
    return unsupported({ unconvertibleValue: typeof value, rejectionReason: 'legacy REAL evidence did not read as a numeric sqlite value' });
  }
  let decimal: ExactDecimal;
  let extraction: string;
  try {
    decimal = decimalFromLegacyReal(value);
    extraction = exactDecimalToString(decimal);
  } catch (error) {
    return unsupported({
      unconvertibleValue: String(value),
      rejectionReason: `deterministic shortest-round-trip extraction failed: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
  if (decimal.scale > spec.targetScale) {
    return {
      outcome: 'rejected',
      exactUnits: null,
      sourceRepresentation: 'real_shortest_round_trip',
      sourceValue: extraction,
      shortestRoundTripEvidence: extraction,
      scaleViolation: true,
      unconvertibleValue: extraction,
      rejectionReason: `shortest-round-trip decimal exceeds target scale ${spec.targetScale}`,
    };
  }
  try {
    const exactUnits = assertSqliteInt64Range(exactUnitsFromDecimal(decimal, spec.semantic), `${spec.table}.${spec.targetColumn}`);
    return {
      outcome: 'converted',
      exactUnits,
      sourceRepresentation: 'real_shortest_round_trip',
      sourceValue: extraction,
      shortestRoundTripEvidence: extraction,
      scaleViolation: false,
      unconvertibleValue: null,
      rejectionReason: null,
    };
  } catch (error) {
    return {
      outcome: 'rejected',
      exactUnits: null,
      sourceRepresentation: 'real_shortest_round_trip',
      sourceValue: extraction,
      shortestRoundTripEvidence: extraction,
      scaleViolation: false,
      unconvertibleValue: extraction,
      rejectionReason: error instanceof Error ? error.message : String(error),
    };
  }
}

function conflictingDualEvidence(spec: ConversionColumnSpec, legacy: EvaluatedValue, existingExactUnits: bigint, rejectionReason: string): EvaluatedValue {
  return {
    outcome: 'rejected',
    exactUnits: null,
    sourceRepresentation: 'existing_exact_integer',
    sourceValue: legacy.sourceValue,
    shortestRoundTripEvidence: legacy.shortestRoundTripEvidence,
    scaleViolation: legacy.scaleViolation,
    unconvertibleValue: `legacy=${legacy.sourceValue ?? 'null'} exact=${existingExactUnits.toString(10)}`,
    rejectionReason: `${spec.table}.${spec.column} ${rejectionReason}`,
  };
}

function evaluateLegacyValue(spec: ConversionColumnSpec, value: unknown, existingExactValue: unknown): EvaluatedValue {
  const legacy = evaluateLegacyOnly(spec, value);
  if (spec.existingExactColumn === undefined || existingExactValue === null || existingExactValue === undefined) return legacy;
  const existing = evaluateExistingExact(existingExactValue, spec);
  if (existing === undefined) return legacy;
  if (existing.outcome === 'rejected') return existing;
  if (legacy.outcome === 'rejected') return legacy;
  if (legacy.exactUnits === null) {
    return conflictingDualEvidence(spec, legacy, existing.exactUnits as bigint, 'exact evidence exists without legacy companion evidence');
  }
  if (legacy.exactUnits !== existing.exactUnits) {
    return conflictingDualEvidence(spec, legacy, existing.exactUnits as bigint, 'exact evidence does not agree exactly with legacy companion evidence');
  }
  return {
    ...existing,
    sourceValue: legacy.sourceValue,
    shortestRoundTripEvidence: legacy.shortestRoundTripEvidence,
  };
}

function scanColumn(db: DatabaseSync, spec: ConversionColumnSpec): ColumnWork {
  const existingSelect = spec.existingExactColumn === undefined ? 'NULL' : spec.existingExactColumn;
  const statement = db.prepare(`SELECT ${spec.rowIdColumn} AS row_id, ${spec.column} AS legacy_value, ${existingSelect} AS existing_exact_value FROM ${spec.table} ORDER BY ${spec.rowIdColumn}`);
  statement.setReadBigInts(true);
  const rows = statement.all() as unknown as Record<string, unknown>[];
  const workRows: WorkRow[] = rows.map((row) => {
    const idValue = row.row_id as string | bigint;
    const id = rowKey(idValue);
    const evaluation = evaluateLegacyValue(spec, row.legacy_value, row.existing_exact_value);
    const exactOutput = evaluation.exactUnits === null ? null : evaluation.exactUnits.toString(10);
    const exactOutputHash = evaluation.outcome === 'rejected' ? null : exactRowOutputHash(spec.table, spec.column, id, exactOutput);
    const report: ExactMoneyCleansingRowReport = {
      table: spec.table,
      column: spec.column,
      rowId: id,
      outcome: evaluation.outcome,
      sourceRepresentation: evaluation.sourceRepresentation,
      sourceValue: evaluation.sourceValue,
      shortestRoundTripEvidence: evaluation.shortestRoundTripEvidence,
      scaleViolation: evaluation.scaleViolation,
      exactOutput,
      exactOutputHash,
      unconvertibleValue: evaluation.unconvertibleValue,
      rejectionReason: evaluation.rejectionReason,
      proposedOwnerAction: evaluation.outcome === 'rejected' ? 'manual_correction_required' : 'none',
    };
    return { spec, rowId: id, rowIdValue: idValue, evaluation, report };
  });
  const outputs = workRows.map((row) => ({ rowId: row.rowId, exactOutput: row.report.exactOutput, outcome: row.report.outcome }));
  const report: ExactMoneyCleansingColumnReport = {
    table: spec.table,
    column: spec.column,
    rowIdColumn: spec.rowIdColumn,
    targetColumn: spec.targetColumn,
    mutable: spec.mutable,
    scannedCount: workRows.length,
    convertedCount: workRows.filter((row) => row.report.outcome === 'converted').length,
    alreadyExactCount: workRows.filter((row) => row.report.outcome === 'already_exact').length,
    nullPreservedCount: workRows.filter((row) => row.report.outcome === 'null_preserved').length,
    rejectedCount: workRows.filter((row) => row.report.outcome === 'rejected').length,
    exactOutputHash: sha256Canonical(outputs),
    rows: workRows.map((row) => row.report),
  };
  return { spec, rows: workRows, report };
}

function scanAllColumns(db: DatabaseSync): ColumnWork[] {
  return ALL_COLUMNS.map((spec) => scanColumn(db, spec));
}

function countWhere(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { c: number }).c);
}

function scanProvenanceInventory(db: DatabaseSync): ExactMoneyProvenanceInventoryEntry[] {
  const simple = (table: string, provenanceClass: ExactMoneyProvenanceInventoryEntry['provenanceClass']): ExactMoneyProvenanceInventoryEntry => ({
    table,
    provenanceClass,
    rowCount: countRows(db, table),
    detailCounts: { rows: countRows(db, table) },
  });
  return [
    {
      table: 'movements',
      provenanceClass: 'mixed_exact_target_columns_partially_backfilled',
      rowCount: countRows(db, 'movements'),
      detailCounts: {
        rows: countRows(db, 'movements'),
        qtyExactRows: countWhere(db, 'SELECT COUNT(*) AS c FROM movements WHERE qty_scaled IS NOT NULL'),
        qtyExactNullRows: countWhere(db, 'SELECT COUNT(*) AS c FROM movements WHERE qty_scaled IS NULL'),
        unitCostExactRows: countWhere(db, 'SELECT COUNT(*) AS c FROM movements WHERE unit_cost_minor IS NOT NULL'),
        unitCostExactNullRows: countWhere(db, 'SELECT COUNT(*) AS c FROM movements WHERE unit_cost_minor IS NULL'),
        reversalRows: countWhere(db, "SELECT COUNT(*) AS c FROM movements WHERE reversal_of IS NOT NULL"),
        salesReturnInventoryMovementRows: countWhere(db, "SELECT COUNT(*) AS c FROM movements WHERE note LIKE 'sales_return:%'"),
        salesReturnInventoryMovementLegacyOnlyRows: countWhere(db, "SELECT COUNT(*) AS c FROM movements WHERE note LIKE 'sales_return:%' AND qty_scaled IS NULL AND unit_cost_minor IS NULL"),
        salesReturnReversalMovementRows: countWhere(db, "SELECT COUNT(*) AS c FROM movements WHERE note LIKE 'sales_return_reversal:%'"),
        salesReturnReversalMovementLegacyOnlyRows: countWhere(db, "SELECT COUNT(*) AS c FROM movements WHERE note LIKE 'sales_return_reversal:%' AND qty_scaled IS NULL AND unit_cost_minor IS NULL"),
      },
    },
    simple('fraud_sale_line_evidence', 'exact_integer_legacy_derived_capture'),
    simple('fraud_sale_payment_evidence', 'exact_integer_legacy_derived_capture'),
    simple('sales_return_lines', 'exact_decimal_text_legacy_derived_evidence'),
    simple('stock_opname_count_observations', 'born_exact_greenfield'),
    simple('inventory_adjustments', 'born_exact_greenfield'),
    simple('sales_return_documents', 'born_exact_greenfield'),
    simple('refund_allocations', 'born_exact_greenfield'),
    simple('fraud_policy_versions', 'canonical_exact_policy_payload'),
  ];
}

const REHEARSAL_SCHEMA_SQL = `
ALTER TABLE items ADD COLUMN price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN opening_float_minor INTEGER CHECK (opening_float_minor IS NULL OR opening_float_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN expected_cash_minor INTEGER CHECK (expected_cash_minor IS NULL OR expected_cash_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN counted_cash_minor INTEGER CHECK (counted_cash_minor IS NULL OR counted_cash_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN difference_minor INTEGER;
ALTER TABLE receivable_reminder_outbox_items ADD COLUMN amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor > 0);

CREATE TABLE exact_money_rehearsal_movement_staging (
  movement_id INTEGER PRIMARY KEY REFERENCES movements(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled <> 0),
  unit_cost_minor INTEGER CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0),
  unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor >= 0),
  discount_percent_scaled INTEGER CHECK (discount_percent_scaled IS NULL OR (discount_percent_scaled >= 0 AND discount_percent_scaled <= 100000000)),
  qty_extraction TEXT NOT NULL,
  unit_cost_extraction TEXT,
  unit_price_extraction TEXT,
  discount_percent_extraction TEXT,
  exact_output_hash TEXT NOT NULL CHECK (length(exact_output_hash) = 64)
);
CREATE TABLE exact_money_rehearsal_sale_staging (
  sale_ref TEXT PRIMARY KEY REFERENCES sale_documents(ref_id),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  total_paid_minor INTEGER NOT NULL CHECK (total_paid_minor >= 0),
  change_amount_minor INTEGER NOT NULL CHECK (change_amount_minor >= 0),
  total_extraction TEXT NOT NULL,
  total_paid_extraction TEXT NOT NULL,
  change_amount_extraction TEXT NOT NULL,
  exact_output_hash TEXT NOT NULL CHECK (length(exact_output_hash) = 64)
);
CREATE TABLE exact_money_rehearsal_payment_allocation_staging (
  payment_allocation_id INTEGER PRIMARY KEY REFERENCES payment_allocations(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  amount_extraction TEXT NOT NULL,
  exact_output_hash TEXT NOT NULL CHECK (length(exact_output_hash) = 64)
);

CREATE TABLE exact_money_rehearsal_movements_rebuild (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled <> 0),
  from_loc INTEGER REFERENCES locations(id),
  to_loc INTEGER REFERENCES locations(id),
  ref_id TEXT,
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  unit_cost_minor INTEGER CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0),
  unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor >= 0),
  discount_percent_scaled INTEGER CHECK (discount_percent_scaled IS NULL OR (discount_percent_scaled >= 0 AND discount_percent_scaled <= 100000000)),
  reversal_of INTEGER REFERENCES exact_money_rehearsal_movements_rebuild(id),
  note TEXT,
  actor_id TEXT NOT NULL,
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_output_hash TEXT NOT NULL CHECK (length(exact_output_hash) = 64),
  CHECK (type IN ('sale', 'purchase', 'transfer', 'adjust', 'bundle_out', 'reversal')),
  CHECK (
    (type = 'sale' AND qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'purchase' AND qty_scaled > 0 AND to_loc IS NOT NULL AND from_loc IS NULL) OR
    (type = 'transfer' AND from_loc IS NOT NULL AND to_loc IS NOT NULL AND from_loc <> to_loc) OR
    (type = 'adjust' AND ((qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty_scaled > 0 AND to_loc IS NOT NULL AND from_loc IS NULL))) OR
    (type = 'bundle_out' AND qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'reversal' AND reversal_of IS NOT NULL AND ((qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty_scaled > 0 AND to_loc IS NOT NULL AND from_loc IS NULL)))
  )
);
CREATE INDEX exact_money_rehearsal_movements_item_location_idx ON exact_money_rehearsal_movements_rebuild(item_id, from_loc, to_loc);
CREATE INDEX exact_money_rehearsal_movements_ref_idx ON exact_money_rehearsal_movements_rebuild(ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX exact_money_rehearsal_movements_created_at_idx ON exact_money_rehearsal_movements_rebuild(created_at);
CREATE UNIQUE INDEX exact_money_rehearsal_movements_one_reversal_idx ON exact_money_rehearsal_movements_rebuild(reversal_of) WHERE reversal_of IS NOT NULL;
CREATE TABLE exact_money_rehearsal_sale_documents_rebuild (
  ref_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  total_paid_minor INTEGER NOT NULL CHECK (total_paid_minor >= 0),
  change_amount_minor INTEGER NOT NULL CHECK (change_amount_minor >= 0),
  actor_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id),
  total_tendered_minor INTEGER CHECK (total_tendered_minor IS NULL OR total_tendered_minor >= 0),
  total_financed_minor INTEGER CHECK (total_financed_minor IS NULL OR total_financed_minor >= 0),
  change_minor INTEGER CHECK (change_minor IS NULL OR change_minor >= 0),
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_output_hash TEXT NOT NULL CHECK (length(exact_output_hash) = 64)
);
CREATE INDEX exact_money_rehearsal_sale_customer_idx ON exact_money_rehearsal_sale_documents_rebuild(customer_id) WHERE customer_id IS NOT NULL;
CREATE TABLE exact_money_rehearsal_payment_allocations_rebuild (
  id INTEGER PRIMARY KEY,
  sale_ref TEXT NOT NULL REFERENCES exact_money_rehearsal_sale_documents_rebuild(ref_id),
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_output_hash TEXT NOT NULL CHECK (length(exact_output_hash) = 64)
);
CREATE INDEX exact_money_rehearsal_payment_sale_idx ON exact_money_rehearsal_payment_allocations_rebuild(sale_ref);

CREATE TRIGGER exact_money_rehearsal_movements_rebuild_no_update BEFORE UPDATE ON exact_money_rehearsal_movements_rebuild BEGIN
  SELECT RAISE(ABORT, 'exact money rehearsal movement rebuild rows immutable');
END;
CREATE TRIGGER exact_money_rehearsal_movements_rebuild_no_delete BEFORE DELETE ON exact_money_rehearsal_movements_rebuild BEGIN
  SELECT RAISE(ABORT, 'exact money rehearsal movement rebuild rows immutable');
END;
CREATE TRIGGER exact_money_rehearsal_sale_rebuild_no_update BEFORE UPDATE ON exact_money_rehearsal_sale_documents_rebuild BEGIN
  SELECT RAISE(ABORT, 'exact money rehearsal sale rebuild rows immutable');
END;
CREATE TRIGGER exact_money_rehearsal_sale_rebuild_no_delete BEFORE DELETE ON exact_money_rehearsal_sale_documents_rebuild BEGIN
  SELECT RAISE(ABORT, 'exact money rehearsal sale rebuild rows immutable');
END;
CREATE TRIGGER exact_money_rehearsal_payment_rebuild_no_update BEFORE UPDATE ON exact_money_rehearsal_payment_allocations_rebuild BEGIN
  SELECT RAISE(ABORT, 'exact money rehearsal payment rebuild rows immutable');
END;
CREATE TRIGGER exact_money_rehearsal_payment_rebuild_no_delete BEFORE DELETE ON exact_money_rehearsal_payment_allocations_rebuild BEGIN
  SELECT RAISE(ABORT, 'exact money rehearsal payment rebuild rows immutable');
END;
`;

function requireWork(index: Map<string, WorkRow>, table: string, column: string, rowId: string): WorkRow {
  const row = index.get(`${table}.${column}.${rowId}`);
  if (!row) throw new Error(`missing rehearsal conversion work row ${table}.${column}.${rowId}`);
  return row;
}

function indexWork(columns: readonly ColumnWork[]): Map<string, WorkRow> {
  const index = new Map<string, WorkRow>();
  for (const column of columns) {
    for (const row of column.rows) index.set(`${column.spec.table}.${column.spec.column}.${row.rowId}`, row);
  }
  return index;
}

function withTableTriggersSuspendedForMigration(db: DatabaseSync, tables: readonly string[], work: () => void): void {
  const marks = tables.map(() => '?').join(',');
  const triggers = db.prepare(`SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name IN (${marks}) ORDER BY name`).all(...tables) as unknown as { name: string; sql: string }[];
  for (const trigger of triggers) db.exec(`DROP TRIGGER ${trigger.name}`);
  try {
    work();
  } finally {
    for (const trigger of [...triggers].reverse()) db.exec(trigger.sql);
  }
}

function applyMutableWrites(db: DatabaseSync, columns: readonly ColumnWork[]): void {
  withTableTriggersSuspendedForMigration(db, ['items', 'cash_sessions', 'receivable_reminder_outbox_items'], () => {
    for (const column of columns) {
      if (!column.spec.mutable) continue;
      const update = db.prepare(`UPDATE ${column.spec.table} SET ${column.spec.targetColumn} = ? WHERE ${column.spec.rowIdColumn} = ?`);
      for (const row of column.rows) {
        if (row.evaluation.outcome === 'converted') update.run(row.evaluation.exactUnits, row.rowIdValue);
      }
    }
  });
}

function insertMovementEvidence(db: DatabaseSync, index: Map<string, WorkRow>): void {
  const statement = db.prepare('SELECT * FROM movements ORDER BY id');
  statement.setReadBigInts(true);
  const rows = statement.all() as unknown as Record<string, unknown>[];
  const insertStaging = db.prepare(`INSERT INTO exact_money_rehearsal_movement_staging(
    movement_id,qty_scaled,unit_cost_minor,unit_price_minor,discount_percent_scaled,
    qty_extraction,unit_cost_extraction,unit_price_extraction,discount_percent_extraction,exact_output_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const insertRebuild = db.prepare(`INSERT INTO exact_money_rehearsal_movements_rebuild(
    id,type,item_id,qty_scaled,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,
    unit_cost_minor,unit_price_minor,discount_percent_scaled,reversal_of,note,actor_id,source_row_hash,exact_output_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of rows) {
    const id = rowKey(row.id);
    const qty = requireWork(index, 'movements', 'qty', id);
    const cost = requireWork(index, 'movements', 'unit_cost', id);
    const price = requireWork(index, 'movements', 'unit_price', id);
    const discount = requireWork(index, 'movements', 'discount_percent', id);
    const outputs = [
      { column: 'qty', exactOutput: qty.report.exactOutput },
      { column: 'unit_cost', exactOutput: cost.report.exactOutput },
      { column: 'unit_price', exactOutput: price.report.exactOutput },
      { column: 'discount_percent', exactOutput: discount.report.exactOutput },
    ];
    const groupHash = exactGroupOutputHash('movements', id, outputs);
    insertStaging.run(
      sqliteInput(row.id),
      qty.evaluation.exactUnits,
      cost.evaluation.exactUnits,
      price.evaluation.exactUnits,
      discount.evaluation.exactUnits,
      qty.report.shortestRoundTripEvidence ?? qty.report.sourceValue,
      cost.report.shortestRoundTripEvidence ?? cost.report.sourceValue,
      price.report.shortestRoundTripEvidence ?? price.report.sourceValue,
      discount.report.shortestRoundTripEvidence ?? discount.report.sourceValue,
      groupHash,
    );
    insertRebuild.run(
      sqliteInput(row.id),
      sqliteInput(row.type),
      sqliteInput(row.item_id),
      qty.evaluation.exactUnits,
      sqliteInput(row.from_loc),
      sqliteInput(row.to_loc),
      sqliteInput(row.ref_id),
      sqliteInput(row.created_at),
      sqliteInput(row.device_id),
      sqliteInput(row.idempotency_key),
      cost.evaluation.exactUnits,
      price.evaluation.exactUnits,
      discount.evaluation.exactUnits,
      sqliteInput(row.reversal_of),
      sqliteInput(row.note),
      sqliteInput(row.actor_id),
      rowEvidenceHash(row),
      groupHash,
    );
  }
}

function insertSaleEvidence(db: DatabaseSync, index: Map<string, WorkRow>): void {
  const statement = db.prepare('SELECT * FROM sale_documents ORDER BY ref_id');
  statement.setReadBigInts(true);
  const rows = statement.all() as unknown as Record<string, unknown>[];
  const insertStaging = db.prepare(`INSERT INTO exact_money_rehearsal_sale_staging(
    sale_ref,total_minor,total_paid_minor,change_amount_minor,total_extraction,total_paid_extraction,change_amount_extraction,exact_output_hash
  ) VALUES (?,?,?,?,?,?,?,?)`);
  const insertRebuild = db.prepare(`INSERT INTO exact_money_rehearsal_sale_documents_rebuild(
    ref_id,idempotency_key,location_id,cash_session_id,total_minor,total_paid_minor,change_amount_minor,
    actor_id,device_id,created_at,customer_id,total_tendered_minor,total_financed_minor,change_minor,source_row_hash,exact_output_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of rows) {
    const id = rowKey(row.ref_id);
    const total = requireWork(index, 'sale_documents', 'total', id);
    const paid = requireWork(index, 'sale_documents', 'total_paid', id);
    const change = requireWork(index, 'sale_documents', 'change_amount', id);
    const outputs = [
      { column: 'total', exactOutput: total.report.exactOutput },
      { column: 'total_paid', exactOutput: paid.report.exactOutput },
      { column: 'change_amount', exactOutput: change.report.exactOutput },
    ];
    const groupHash = exactGroupOutputHash('sale_documents', id, outputs);
    insertStaging.run(
      sqliteInput(row.ref_id),
      total.evaluation.exactUnits,
      paid.evaluation.exactUnits,
      change.evaluation.exactUnits,
      total.report.shortestRoundTripEvidence,
      paid.report.shortestRoundTripEvidence,
      change.report.shortestRoundTripEvidence,
      groupHash,
    );
    insertRebuild.run(
      sqliteInput(row.ref_id),
      sqliteInput(row.idempotency_key),
      sqliteInput(row.location_id),
      sqliteInput(row.cash_session_id),
      total.evaluation.exactUnits,
      paid.evaluation.exactUnits,
      change.evaluation.exactUnits,
      sqliteInput(row.actor_id),
      sqliteInput(row.device_id),
      sqliteInput(row.created_at),
      sqliteInput(row.customer_id),
      sqliteInput(row.total_tendered_minor),
      sqliteInput(row.total_financed_minor),
      sqliteInput(row.change_minor),
      rowEvidenceHash(row),
      groupHash,
    );
  }
}

function insertPaymentEvidence(db: DatabaseSync, index: Map<string, WorkRow>): void {
  const statement = db.prepare('SELECT * FROM payment_allocations ORDER BY id');
  statement.setReadBigInts(true);
  const rows = statement.all() as unknown as Record<string, unknown>[];
  const insertStaging = db.prepare(`INSERT INTO exact_money_rehearsal_payment_allocation_staging(
    payment_allocation_id,amount_minor,amount_extraction,exact_output_hash
  ) VALUES (?,?,?,?)`);
  const insertRebuild = db.prepare(`INSERT INTO exact_money_rehearsal_payment_allocations_rebuild(
    id,sale_ref,channel_code,bank_id,amount_minor,idempotency_key,created_at,source_row_hash,exact_output_hash
  ) VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const row of rows) {
    const id = rowKey(row.id);
    const amount = requireWork(index, 'payment_allocations', 'amount', id);
    const groupHash = exactGroupOutputHash('payment_allocations', id, [{ column: 'amount', exactOutput: amount.report.exactOutput }]);
    insertStaging.run(sqliteInput(row.id), amount.evaluation.exactUnits, amount.report.shortestRoundTripEvidence, groupHash);
    insertRebuild.run(
      sqliteInput(row.id),
      sqliteInput(row.sale_ref),
      sqliteInput(row.channel_code),
      sqliteInput(row.bank_id),
      amount.evaluation.exactUnits,
      sqliteInput(row.idempotency_key),
      sqliteInput(row.created_at),
      rowEvidenceHash(row),
      groupHash,
    );
  }
}

function emptyValidation(): ExactMoneyRehearsalValidation {
  return { mutableTables: {}, immutableEvidence: {}, foreignKeyCheckPassed: false };
}

function finalizeReport(input: {
  schemaVersionBefore: number;
  schemaVersionAfter: number;
  status: 'pass' | 'failed_closed';
  columns: readonly ColumnWork[];
  provenanceInventory: readonly ExactMoneyProvenanceInventoryEntry[];
  validation: ExactMoneyRehearsalValidation;
}): ExactMoneyRehearsalReport {
  const core = {
    formatVersion: 1 as const,
    rehearsalId: 'em5-exact-money-rehearsal-v1' as const,
    copyOnly: true as const,
    productionMutation: false as const,
    laneLocalSchemaVersion: EXACT_MONEY_REHEARSAL_SCHEMA_VERSION,
    schemaVersionBefore: input.schemaVersionBefore,
    schemaVersionAfter: input.schemaVersionAfter,
    status: input.status,
    columns: input.columns.map((column) => column.report),
    provenanceInventory: input.provenanceInventory,
    validation: input.validation,
  };
  return { ...core, checksum: sha256Canonical(core) };
}

function validateRehearsal(db: DatabaseSync): ExactMoneyRehearsalValidation {
  const mutableTables: ExactMoneyRehearsalValidation['mutableTables'] = {};
  for (const table of ['items', 'cash_sessions', 'receivable_reminder_outbox_items']) {
    mutableTables[table] = { sourceRows: countRows(db, table), targetRows: countRows(db, table) };
  }
  const immutableEvidence: ExactMoneyRehearsalValidation['immutableEvidence'] = {
    movements: {
      sourceRows: countRows(db, 'movements'),
      stagingRows: countRows(db, 'exact_money_rehearsal_movement_staging'),
      rebuildRows: countRows(db, 'exact_money_rehearsal_movements_rebuild'),
    },
    sale_documents: {
      sourceRows: countRows(db, 'sale_documents'),
      stagingRows: countRows(db, 'exact_money_rehearsal_sale_staging'),
      rebuildRows: countRows(db, 'exact_money_rehearsal_sale_documents_rebuild'),
    },
    payment_allocations: {
      sourceRows: countRows(db, 'payment_allocations'),
      stagingRows: countRows(db, 'exact_money_rehearsal_payment_allocation_staging'),
      rebuildRows: countRows(db, 'exact_money_rehearsal_payment_allocations_rebuild'),
    },
  };
  for (const [name, counts] of Object.entries(immutableEvidence)) {
    if (counts.sourceRows !== counts.stagingRows || counts.sourceRows !== counts.rebuildRows) {
      throw new Error(`immutable rehearsal evidence count mismatch for ${name}`);
    }
  }
  return { mutableTables, immutableEvidence, foreignKeyCheckPassed: db.prepare('PRAGMA foreign_key_check').all().length === 0 };
}

function applyExactMoneyRehearsal(db: DatabaseSync): ExactMoneyRehearsalReport {
  const before = userVersion(db);
  const columns = scanAllColumns(db);
  const provenanceInventory = scanProvenanceInventory(db);
  const rejectedCount = columns.reduce((sum, column) => sum + column.report.rejectedCount, 0);
  if (rejectedCount > 0) {
    throw new ExactMoneyRehearsalError(finalizeReport({
      schemaVersionBefore: before,
      schemaVersionAfter: before,
      status: 'failed_closed',
      columns,
      provenanceInventory,
      validation: emptyValidation(),
    }));
  }
  db.exec(REHEARSAL_SCHEMA_SQL);
  applyMutableWrites(db, columns);
  const index = indexWork(columns);
  insertMovementEvidence(db, index);
  insertSaleEvidence(db, index);
  insertPaymentEvidence(db, index);
  const validation = validateRehearsal(db);
  if (!validation.foreignKeyCheckPassed) throw new Error('foreign key violations found during exact money rehearsal conversion');
  return finalizeReport({
    schemaVersionBefore: before,
    schemaVersionAfter: EXACT_MONEY_REHEARSAL_SCHEMA_VERSION,
    status: 'pass',
    columns,
    provenanceInventory,
    validation,
  });
}

export function runExactMoneyRehearsalMigration(db: DatabaseSync): ExactMoneyRehearsalReport {
  let report: ExactMoneyRehearsalReport | undefined;
  applyMigrations(db, EXACT_MONEY_REHEARSAL_SCHEMA_VERSION, {
    typeScriptMigrations: [{
      version: EXACT_MONEY_REHEARSAL_SCHEMA_VERSION,
      label: EXACT_MONEY_REHEARSAL_LABEL,
      apply: (migrationDb) => {
        report = applyExactMoneyRehearsal(migrationDb);
      },
    }],
  });
  if (report === undefined) throw new Error('exact money rehearsal migration did not produce a cleansing report');
  return report;
}

export function exactMoneyRehearsalArtifactsPresent(db: DatabaseSync): boolean {
  return tableExists(db, 'exact_money_rehearsal_movement_staging')
    && tableExists(db, 'exact_money_rehearsal_sale_staging')
    && tableExists(db, 'exact_money_rehearsal_payment_allocation_staging');
}
