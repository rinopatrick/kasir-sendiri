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

type LegacyRepresentation = 'integer_scale0_money' | 'real_major_decimal';
type SemanticConversion = 'money' | 'quantity' | 'percent';

export interface ConversionColumnSpec {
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

export interface EvaluatedValue {
  readonly outcome: CleansingOutcome;
  readonly exactUnits: bigint | null;
  readonly sourceRepresentation: ExactMoneyCleansingRowReport['sourceRepresentation'];
  readonly sourceValue: string | null;
  readonly shortestRoundTripEvidence: string | null;
  readonly scaleViolation: boolean;
  readonly unconvertibleValue: string | null;
  readonly rejectionReason: string | null;
}

export interface WorkRow {
  readonly spec: ConversionColumnSpec;
  readonly rowId: string;
  readonly rowIdValue: string | bigint;
  readonly evaluation: EvaluatedValue;
  readonly report: ExactMoneyCleansingRowReport;
}

export interface ColumnWork {
  readonly spec: ConversionColumnSpec;
  readonly rows: readonly WorkRow[];
  readonly report: ExactMoneyCleansingColumnReport;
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

export function sha256Canonical(value: unknown): string {
  return createHash('sha256').update(stableReportJson(value), 'utf8').digest('hex');
}

export function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

export function countRows(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
}

export function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

export function rowKey(value: unknown): string {
  if (typeof value === 'bigint') return value.toString(10);
  if (typeof value === 'string' && value.length > 0) return value;
  throw new Error(`unsupported rehearsal row id value: ${String(value)}`);
}

export function sqliteInput(value: unknown): SQLInputValue {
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

export function rowEvidenceHash(row: Record<string, unknown>): string {
  const plain: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) plain[key] = normalizeSqliteValue(value);
  return sha256Canonical(plain);
}

function exactRowOutputHash(table: string, column: string, rowId: string, exactOutput: string | null): string {
  return sha256Canonical({ table, column, rowId, exactOutput });
}

export function exactGroupOutputHash(table: string, rowId: string, outputs: readonly { column: string; exactOutput: string | null }[]): string {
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

/**
 * Deterministic baseline evaluation untuk satu kolom movements (qty/unit_cost)
 * memakai semantics conversion EM-6 yang sama persis — shortest-round-trip,
 * scale gate, dual-evidence comparison. Dipakai bersama oleh scan EM-6 dan
 * movement-cost repair tooling/validator supaya semantics tidak pernah drift.
 */
export function evaluateMovementBaselineColumn(column: 'qty' | 'unit_cost', legacyValue: unknown, existingExactValue: unknown): EvaluatedValue {
  const spec = IMMUTABLE_COLUMNS.find((candidate) => candidate.table === 'movements' && candidate.column === column);
  if (spec === undefined) throw new Error(`movement column spec missing: ${column}`);
  return evaluateLegacyValue(spec, legacyValue, existingExactValue);
}

export function scanAllColumns(db: DatabaseSync): ColumnWork[] {
  return ALL_COLUMNS.map((spec) => scanColumn(db, spec));
}

