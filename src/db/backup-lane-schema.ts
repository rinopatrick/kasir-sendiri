import type { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from './schema.ts';
import { EXACT_MONEY_EM6_SCHEMA_VERSION } from './exact-money-em6-migration.ts';
import { EXACT_MONEY_EM7_SCHEMA_VERSION } from './exact-money-em7-migration.ts';
import { EXACT_MONEY_EM8_SCHEMA_VERSION } from './exact-money-credit-policy-migration.ts';
import { EXACT_MONEY_EM9_AUTHORITY_KEY, EXACT_MONEY_EM9_SCHEMA_VERSION } from './exact-money-em9-cutover.ts';
import { EXACT_MONEY_EM10_SCHEMA_VERSION, exactMoneyEm10RetiredObjectHash } from './exact-money-em10-retirement.ts';
import { scanAllColumns, sha256Canonical, type ColumnWork } from './exact-money-conversion.ts';

/**
 * Backup precondition classification is intentionally stronger than PRAGMA user_version:
 * a lane is accepted only when its migration report chain, lane-defining schema shape,
 * and activation/retirement markers agree. `schema_number_only` means no lane evidence
 * exists at all; `not_lane_verified` means some lane evidence exists but is incoherent.
 * Maintenance states may be backed up for recovery, but only after that coherence is
 * verified; a bare numeric stamp is never a backup precondition.
 */
export type BackupLaneSchemaClassification =
  | { readonly kind: 'base_schema'; readonly schemaVersion: typeof SCHEMA_VERSION }
  | {
      readonly kind: 'exact_money_lane_verified';
      readonly schemaVersion: number;
      readonly laneState: 'em6_conversion' | 'em7_rebuild' | 'em8_credit_policy' | 'em9_cutover_dormant' | 'em9_authority_active' | 'em10_retirement_dormant' | 'em10_retired';
    }
  | { readonly kind: 'schema_number_only'; readonly schemaVersion: number; readonly detail: string }
  | { readonly kind: 'not_lane_verified'; readonly schemaVersion: number; readonly detail: string }
  | { readonly kind: 'unsupported_schema'; readonly schemaVersion: number; readonly detail: string };

const EXACT_MONEY_LANE_VERSIONS = new Set<number>([
  EXACT_MONEY_EM6_SCHEMA_VERSION,
  EXACT_MONEY_EM7_SCHEMA_VERSION,
  EXACT_MONEY_EM8_SCHEMA_VERSION,
  EXACT_MONEY_EM9_SCHEMA_VERSION,
  EXACT_MONEY_EM10_SCHEMA_VERSION,
]);

const REPORT_TRANSITIONS = {
  em6: { before: SCHEMA_VERSION, after: EXACT_MONEY_EM6_SCHEMA_VERSION },
  em7: { before: EXACT_MONEY_EM6_SCHEMA_VERSION, after: EXACT_MONEY_EM7_SCHEMA_VERSION },
  em8: { before: EXACT_MONEY_EM7_SCHEMA_VERSION, after: EXACT_MONEY_EM8_SCHEMA_VERSION },
  em10: { before: EXACT_MONEY_EM10_SCHEMA_VERSION, after: EXACT_MONEY_EM10_SCHEMA_VERSION },
} as const;
type MigrationSlice = keyof typeof REPORT_TRANSITIONS;

const EM6_STAGING_TABLES = [
  'exact_money_em6_movement_staging',
  'exact_money_em6_sale_document_staging',
  'exact_money_em6_payment_allocation_staging',
  'exact_money_em6_cash_session_staging',
] as const;

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: unknown } | undefined)?.user_version ?? -1);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function objectExists(db: DatabaseSync, type: 'trigger' | 'view', name: string): boolean {
  return db.prepare('SELECT 1 AS found FROM sqlite_master WHERE type=? AND name=?').get(type, name) !== undefined;
}

function columnInfo(db: DatabaseSync, table: string): Map<string, { type: string; notNull: boolean }> | undefined {
  if (!tableExists(db, table)) return undefined;
  return new Map((db.prepare('SELECT name,type,"notnull" FROM pragma_table_info(?)').all(table) as Array<{ name: string; type: string; notnull: number }>)
    .map((row) => [row.name, { type: row.type.toUpperCase(), notNull: row.notnull === 1 }]));
}

function countRows(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function requireTable(db: DatabaseSync, table: string, issues: string[]): boolean {
  if (tableExists(db, table)) return true;
  issues.push(`missing lane table ${table}`);
  return false;
}

function requireColumns(db: DatabaseSync, table: string, columns: readonly string[], issues: string[]): boolean {
  const info = columnInfo(db, table);
  if (info === undefined) {
    issues.push(`missing operational table ${table}`);
    return false;
  }
  let complete = true;
  for (const column of columns) {
    if (!info.has(column)) {
      issues.push(`${table}.${column} is missing`);
      complete = false;
    }
  }
  return complete;
}

function requireObject(db: DatabaseSync, type: 'trigger' | 'view', name: string, issues: string[]): void {
  if (!objectExists(db, type, name)) issues.push(`missing lane ${type} ${name}`);
}

function forbidColumns(db: DatabaseSync, table: string, columns: readonly string[], issues: string[]): void {
  const info = columnInfo(db, table);
  if (info === undefined) return;
  for (const column of columns) {
    if (info.has(column)) issues.push(`${table}.${column} is outside the lane-local schema shape`);
  }
}

function requireIntegerColumn(db: DatabaseSync, table: string, column: string, notNull: boolean | undefined, issues: string[]): void {
  const info = columnInfo(db, table);
  if (info === undefined) {
    issues.push(`missing operational table ${table}`);
    return;
  }
  const columnShape = info.get(column);
  if (columnShape === undefined) {
    issues.push(`${table}.${column} is missing`);
    return;
  }
  if (columnShape.type !== 'INTEGER') issues.push(`${table}.${column} has type ${columnShape.type || 'UNKNOWN'} instead of INTEGER`);
  if (notNull !== undefined && columnShape.notNull !== notNull) issues.push(`${table}.${column} nullability does not match the lane-local schema shape`);
}


function tableHasColumns(db: DatabaseSync, table: string, columns: readonly string[]): boolean {
  const info = columnInfo(db, table);
  return info !== undefined && columns.every((column) => info.has(column));
}

function migrationReportHash(db: DatabaseSync, slice: MigrationSlice): string | undefined {
  if (!tableHasColumns(db, 'exact_money_migration_reports', ['slice_id', 'report_hash'])) return undefined;
  const row = db.prepare('SELECT report_hash FROM exact_money_migration_reports WHERE slice_id=?').get(slice) as { report_hash: string } | undefined;
  return row?.report_hash;
}

function laneEvidenceExists(db: DatabaseSync): boolean {
  return [
    'exact_money_migration_reports',
    'exact_money_migration_column_reports',
    'exact_money_migration_rejected_rows',
    ...EM6_STAGING_TABLES,
    'exact_money_em8_policy_threshold_mappings',
    'exact_money_em8_approval_transitions',
    'exact_money_cutover_states',
    'exact_money_em9_activation_reports',
    'exact_money_em10_retirement_state',
    'exact_money_em10_retirement_reports',
  ].some((table) => tableExists(db, table));
}


const EXPECTED_COLUMN_EVIDENCE: Record<MigrationSlice, readonly (readonly [table: string, column: string, target: string])[]> = {
  em6: [
    ['items', 'price', 'price_minor'],
    ['cash_sessions', 'opening_float', 'opening_float_minor'],
    ['cash_sessions', 'expected_cash', 'expected_cash_minor'],
    ['cash_sessions', 'counted_cash', 'counted_cash_minor'],
    ['cash_sessions', 'difference', 'difference_minor'],
    ['receivable_reminder_outbox_items', 'amount', 'amount_minor'],
    ['movements', 'qty', 'qty_scaled'],
    ['movements', 'unit_cost', 'unit_cost_minor'],
    ['movements', 'unit_price', 'unit_price_minor'],
    ['movements', 'discount_percent', 'discount_percent_scaled'],
    ['sale_documents', 'total', 'total_minor'],
    ['sale_documents', 'total_paid', 'total_paid_minor'],
    ['sale_documents', 'change_amount', 'change_amount_minor'],
    ['payment_allocations', 'amount', 'amount_minor'],
  ],
  em7: [
    ['movements', 'qty', 'qty_scaled'],
    ['movements', 'unit_cost', 'unit_cost_minor'],
    ['movements', 'unit_price', 'unit_price_minor'],
    ['movements', 'discount_percent', 'discount_percent_scaled'],
    ['sale_documents', 'total', 'total_minor'],
    ['sale_documents', 'total_paid', 'total_paid_minor'],
    ['sale_documents', 'change_amount', 'change_amount_minor'],
    ['sale_documents', 'exact_split.total_tendered', 'total_tendered_minor'],
    ['sale_documents', 'exact_split.total_financed', 'total_financed_minor'],
    ['sale_documents', 'exact_split.change', 'change_minor'],
    ['payment_allocations', 'amount', 'amount_minor'],
    ['cash_sessions', 'opening_float', 'opening_float_minor'],
    ['cash_sessions', 'expected_cash', 'expected_cash_minor'],
    ['cash_sessions', 'counted_cash', 'counted_cash_minor'],
    ['cash_sessions', 'difference', 'difference_minor'],
  ],
  em8: [
    ['customer_credit_global_policy', 'max_outstanding_amount_minor', 'max_outstanding_amount_minor'],
    ['customer_credit_tier_policies', 'max_outstanding_amount_minor', 'max_outstanding_amount_minor'],
    ['customer_credit_policies', 'max_outstanding_amount_minor', 'max_outstanding_amount_minor'],
    ['customer_credit_evaluations', 'proposed_financed_amount_minor', 'proposed_financed_amount_minor'],
    ['customer_credit_evaluations', 'projected_outstanding_amount_minor', 'projected_outstanding_amount_minor'],
  ],
  em10: [
    ['items', 'legacy_compatibility_columns', 'exact_authority_columns'],
    ['cash_sessions', 'legacy_compatibility_columns', 'exact_authority_columns'],
    ['sale_documents', 'legacy_compatibility_columns', 'exact_authority_columns'],
    ['payment_allocations', 'legacy_compatibility_columns', 'exact_authority_columns'],
    ['movements', 'legacy_compatibility_columns', 'exact_authority_columns'],
    ['receivable_reminder_outbox_items', 'legacy_compatibility_columns', 'exact_authority_columns'],
  ],
};

interface MigrationColumnReportRow {
  readonly table_name: unknown;
  readonly column_name: unknown;
  readonly target_column: unknown;
  readonly scanned_count: unknown;
  readonly converted_count: unknown;
  readonly already_exact_count: unknown;
  readonly null_preserved_count: unknown;
  readonly rejected_count: unknown;
  readonly owner_corrected_count: unknown;
  readonly source_hash: unknown;
  readonly target_hash: unknown;
}

function nonNegativeInteger(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function migrationEvidenceKey(row: MigrationColumnReportRow): string {
  return `${String(row.table_name)}.${String(row.column_name)}.${String(row.target_column)}`;
}

function validateColumnEvidenceArithmetic(slice: MigrationSlice, rows: readonly MigrationColumnReportRow[], issues: string[]): void {
  for (const row of rows) {
    const key = `${slice} column-level migration evidence ${migrationEvidenceKey(row)}`;
    const scanned = nonNegativeInteger(row.scanned_count);
    const converted = nonNegativeInteger(row.converted_count);
    const alreadyExact = nonNegativeInteger(row.already_exact_count);
    const nullPreserved = nonNegativeInteger(row.null_preserved_count);
    const rejected = nonNegativeInteger(row.rejected_count);
    const ownerCorrected = nonNegativeInteger(row.owner_corrected_count);
    if (scanned === undefined || converted === undefined || alreadyExact === undefined || nullPreserved === undefined || rejected === undefined || ownerCorrected === undefined) {
      issues.push(`${key} has a negative, non-integer, or missing count`);
      continue;
    }
    if (scanned !== converted + alreadyExact + nullPreserved + rejected + ownerCorrected) {
      issues.push(`${key} count arithmetic is incoherent: scanned != converted + alreadyExact + nullPreserved + rejected + ownerCorrected`);
    }
    if (!isHash(row.source_hash)) issues.push(`${key} source hash is not a sha256 hex marker`);
    if (!isHash(row.target_hash)) issues.push(`${key} target hash is not a sha256 hex marker`);
  }
}

function validateReportRowCountCoherence(slice: MigrationSlice, reportRow: MigrationReportRow, rows: readonly MigrationColumnReportRow[], issues: string[]): void {
  const reportCount = nonNegativeInteger(reportRow.row_count);
  if (reportCount === undefined) {
    issues.push(`${slice} report row count is negative, non-integer, or missing`);
    return;
  }
  const scannedCounts: number[] = [];
  const scannedByTable = new Map<string, number>();
  let tableCountsCoherent = true;
  for (const row of rows) {
    const scanned = nonNegativeInteger(row.scanned_count);
    if (scanned === undefined) continue;
    scannedCounts.push(scanned);
    const table = String(row.table_name);
    const prior = scannedByTable.get(table);
    if (prior !== undefined && prior !== scanned) {
      issues.push(`${slice} column-level scanned counts disagree inside table ${table}`);
      tableCountsCoherent = false;
    }
    scannedByTable.set(table, scanned);
  }
  if (!tableCountsCoherent || rows.length === 0) return;
  const expected = slice === 'em6'
    ? scannedCounts.reduce((sum, count) => sum + count, 0)
    : [...scannedByTable.values()].reduce((sum, count) => sum + count, 0);
  if (reportCount !== expected) {
    issues.push(`${slice} report row count ${reportCount} does not match ${slice === 'em6' ? 'column-scan' : 'rebuilt-table'} evidence total ${expected}`);
  }
}

function validateMigrationEvidenceImmutability(db: DatabaseSync, issues: string[]): void {
  const expectedTriggers = [
    ['exact_money_migration_reports_no_update', 'UPDATE', 'exact_money_migration_reports', 'exact-money migration reports immutable'],
    ['exact_money_migration_reports_no_delete', 'DELETE', 'exact_money_migration_reports', 'exact-money migration reports immutable'],
    ['exact_money_migration_column_reports_no_update', 'UPDATE', 'exact_money_migration_column_reports', 'exact-money migration column reports immutable'],
    ['exact_money_migration_column_reports_no_delete', 'DELETE', 'exact_money_migration_column_reports', 'exact-money migration column reports immutable'],
  ] as const;
  for (const [trigger, event, table, message] of expectedTriggers) {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(trigger) as { sql: string | null } | undefined;
    if (row?.sql == null) {
      issues.push(`missing immutable migration evidence trigger ${trigger}`);
      continue;
    }
    const unconditionalAbort = new RegExp(
      `^CREATE\\s+TRIGGER\\s+${trigger}\\s+BEFORE\\s+${event}\\s+ON\\s+${table}\\s+BEGIN\\s+SELECT\\s+RAISE\\s*\\(\\s*ABORT\\s*,\\s*'${message}'\\s*\\)\\s*;\\s*END\\s*$`,
      'i',
    );
    if (!unconditionalAbort.test(row.sql.replace(/\s+/g, ' ').trim())) {
      issues.push(`immutable migration evidence trigger ${trigger} does not unconditionally abort ${event}`);
    }
  }
}

function em6StagingCoverage(db: DatabaseSync): Record<string, { readonly sourceRows: number; readonly stagingRows: number }> {
  return {
    movements: { sourceRows: countRows(db, 'movements'), stagingRows: countRows(db, 'exact_money_em6_movement_staging') },
    sale_documents: { sourceRows: countRows(db, 'sale_documents'), stagingRows: countRows(db, 'exact_money_em6_sale_document_staging') },
    payment_allocations: { sourceRows: countRows(db, 'payment_allocations'), stagingRows: countRows(db, 'exact_money_em6_payment_allocation_staging') },
    cash_sessions: { sourceRows: countRows(db, 'cash_sessions'), stagingRows: countRows(db, 'exact_money_em6_cash_session_staging') },
  };
}

function validateEm6SemanticEvidence(db: DatabaseSync, reportRow: MigrationReportRow, evidenceRows: readonly MigrationColumnReportRow[], issues: string[]): void {
  let columns: ColumnWork[];
  try {
    columns = scanAllColumns(db).map((column) => column.spec.table === 'cash_sessions'
      ? { ...column, spec: { ...column.spec, mutable: false }, report: { ...column.report, mutable: false } }
      : column);
  } catch {
    issues.push('em6 report evidence cannot be semantically recalculated from the current dual-write state');
    return;
  }

  const workByKey = new Map<string, ColumnWork>(columns.map((column) => [`${column.report.table}.${column.report.column}.${column.report.targetColumn}`, column]));
  for (const evidence of evidenceRows) {
    const key = migrationEvidenceKey(evidence);
    const work = workByKey.get(key);
    if (work === undefined) continue;
    const sourceHash = sha256Canonical(work.rows.map((row) => [row.rowId, row.report.sourceValue, row.report.sourceRepresentation]));
    const label = `em6 column-level migration evidence ${key}`;
    if (evidence.source_hash !== sourceHash) issues.push(`${label} source hash does not match semantic recalculation`);
    if (evidence.target_hash !== work.report.exactOutputHash) issues.push(`${label} target hash does not match semantic recalculation`);
    if (evidence.scanned_count !== work.report.scannedCount) issues.push(`${label} scanned count does not match semantic recalculation`);
    if (evidence.converted_count !== work.report.convertedCount) issues.push(`${label} converted count does not match semantic recalculation`);
    if (evidence.already_exact_count !== work.report.alreadyExactCount) issues.push(`${label} already-exact count does not match semantic recalculation`);
    if (evidence.null_preserved_count !== work.report.nullPreservedCount) issues.push(`${label} null-preserved count does not match semantic recalculation`);
    if (evidence.rejected_count !== work.report.rejectedCount) issues.push(`${label} rejected count does not match semantic recalculation`);
  }

  const rows = columns.flatMap((column) => column.report.rows);
  const reportCount = nonNegativeInteger(reportRow.row_count);
  if (reportCount !== undefined && reportCount !== rows.length) {
    issues.push(`em6 report row count ${reportCount} does not match semantic row evidence total ${rows.length}`);
  }

  let stagingCounts;
  try {
    stagingCounts = em6StagingCoverage(db);
  } catch {
    issues.push('em6 staging coverage cannot be semantically recalculated from the current lane state');
    return;
  }
  const foreignKeyCheckPassed = db.prepare('PRAGMA foreign_key_check').all().length === 0;
  if (!foreignKeyCheckPassed) issues.push('em6 pass report is incoherent with current foreign-key violations');
  const recomputed = sha256Canonical({
    formatVersion: 1,
    sliceId: 'em6',
    laneLocalSchemaVersion: EXACT_MONEY_EM6_SCHEMA_VERSION,
    schemaVersionBefore: SCHEMA_VERSION,
    schemaVersionAfter: EXACT_MONEY_EM6_SCHEMA_VERSION,
    status: 'pass',
    foreignKeyCheckPassed,
    rejectedRows: 0,
    columns: columns.map((column) => column.report),
    rows,
    stagingCounts,
    preconditionEvidenceHash: reportRow.precondition_evidence_hash,
  });
  if (reportRow.report_hash !== recomputed) {
    issues.push('em6 report hash does not match semantic recalculation of current lane evidence');
  }
}

interface MigrationReportRow {
  readonly slice_id: string;
  readonly schema_version_before: number;
  readonly schema_version_after: number;
  readonly row_count: number;
  readonly rejected_row_count: number;
  readonly report_hash: string;
  readonly precondition_evidence_hash: string;
  readonly payment_channel_policy_hash: string | null;
  readonly actor: string;
  readonly process: string;
}

function requiredMigrationSlices(schemaVersion: number, em10Retired: boolean): readonly MigrationSlice[] {
  if (schemaVersion === EXACT_MONEY_EM6_SCHEMA_VERSION) return ['em6'];
  if (schemaVersion === EXACT_MONEY_EM7_SCHEMA_VERSION) return ['em6', 'em7'];
  const chain: MigrationSlice[] = ['em6', 'em7', 'em8'];
  return em10Retired ? [...chain, 'em10'] : chain;
}

function validateMigrationReports(db: DatabaseSync, schemaVersion: number, em10Retired: boolean, issues: string[]): void {
  const reportsExist = requireTable(db, 'exact_money_migration_reports', issues);
  const reportsShapeComplete = reportsExist && requireColumns(db, 'exact_money_migration_reports', [
    'slice_id', 'schema_version_before', 'schema_version_after', 'row_count', 'rejected_row_count',
    'report_hash', 'precondition_evidence_hash', 'payment_channel_policy_hash', 'actor', 'process',
  ], issues);
  const columnReportsExist = requireTable(db, 'exact_money_migration_column_reports', issues);
  const columnReportsShapeComplete = columnReportsExist && requireColumns(db, 'exact_money_migration_column_reports', [
    'slice_id', 'table_name', 'column_name', 'target_column', 'scanned_count', 'converted_count', 'already_exact_count',
    'null_preserved_count', 'rejected_count', 'owner_corrected_count', 'source_hash', 'target_hash',
  ], issues);
  const rejectedRowsExist = requireTable(db, 'exact_money_migration_rejected_rows', issues);
  const rejectedRowsShapeComplete = rejectedRowsExist && requireColumns(db, 'exact_money_migration_rejected_rows', ['slice_id'], issues);
  validateMigrationEvidenceImmutability(db, issues);
  const required = requiredMigrationSlices(schemaVersion, em10Retired);
  if (!reportsExist || !reportsShapeComplete) return;

  const rows = db.prepare('SELECT slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,payment_channel_policy_hash,actor,process FROM exact_money_migration_reports').all() as unknown as MigrationReportRow[];
  const requiredSet = new Set<string>(required);
  for (const row of rows) {
    if (!requiredSet.has(row.slice_id)) issues.push(`unexpected exact-money migration report slice ${row.slice_id}`);
  }
  for (const slice of required) {
    const row = rows.find((candidate) => candidate.slice_id === slice);
    if (row === undefined) {
      issues.push(`missing exact-money migration report ${slice}`);
      continue;
    }
    const transition = REPORT_TRANSITIONS[slice];
    if (Number(row.schema_version_before) !== transition.before || Number(row.schema_version_after) !== transition.after) {
      issues.push(`${slice} report schema transition ${row.schema_version_before}->${row.schema_version_after} does not match ${transition.before}->${transition.after}`);
    }
    if (nonNegativeInteger(row.rejected_row_count) !== 0) issues.push(`${slice} report has rejected rows or a malformed rejected-row count`);
    if (nonNegativeInteger(row.row_count) === undefined) issues.push(`${slice} report row count is negative, non-integer, or missing`);
    if (!isHash(row.report_hash)) issues.push(`${slice} report hash is not a sha256 hex marker`);
    if (!isHash(row.precondition_evidence_hash)) issues.push(`${slice} precondition evidence hash is not a sha256 hex marker`);
    if (slice === 'em7' && !isHash(row.payment_channel_policy_hash)) issues.push('em7 report payment-channel policy hash is missing or malformed');
    if (slice !== 'em7' && row.payment_channel_policy_hash !== null) issues.push(`${slice} report unexpectedly carries payment-channel policy evidence`);
    if (typeof row.actor !== 'string' || typeof row.process !== 'string' || row.actor.trim().length === 0 || row.process.trim().length === 0) issues.push(`${slice} report actor/process evidence is blank`);
    if (columnReportsShapeComplete) {
      const expectedEvidence = EXPECTED_COLUMN_EVIDENCE[slice];
      const expectedKeys = new Set(expectedEvidence.map(([table, column, target]) => `${table}.${column}.${target}`));
      const actualRows = db.prepare('SELECT table_name,column_name,target_column,scanned_count,converted_count,already_exact_count,null_preserved_count,rejected_count,owner_corrected_count,source_hash,target_hash FROM exact_money_migration_column_reports WHERE slice_id=?').all(slice) as unknown as MigrationColumnReportRow[];
      const actualKeys = new Set(actualRows.map((row) => migrationEvidenceKey(row)));
      for (const key of actualKeys) {
        if (!expectedKeys.has(key)) issues.push(`${slice} unexpected column-level migration evidence ${key}`);
      }
      for (const [table, column, target] of expectedEvidence) {
        if (!actualKeys.has(`${table}.${column}.${target}`)) issues.push(`${slice} column-level migration evidence ${table}.${column} -> ${target} is missing`);
      }
      validateColumnEvidenceArithmetic(slice, actualRows, issues);
      validateReportRowCountCoherence(slice, row, actualRows, issues);
      if (slice === 'em6' && schemaVersion === EXACT_MONEY_EM6_SCHEMA_VERSION) validateEm6SemanticEvidence(db, row, actualRows, issues);
    }
    if (rejectedRowsShapeComplete && Number((db.prepare('SELECT COUNT(*) AS c FROM exact_money_migration_rejected_rows WHERE slice_id=?').get(slice) as { c: number }).c) !== 0) {
      issues.push(`${slice} rejected-row evidence exists for a supposedly passing lane`);
    }
  }
}

function validateEm6Shape(db: DatabaseSync, issues: string[]): void {
  for (const table of EM6_STAGING_TABLES) requireTable(db, table, issues);
  requireColumns(db, 'items', ['price', 'price_minor'], issues);
  requireIntegerColumn(db, 'items', 'price_minor', undefined, issues);
  requireColumns(db, 'cash_sessions', [
    'opening_float', 'opening_float_minor', 'expected_cash', 'expected_cash_minor',
    'counted_cash', 'counted_cash_minor', 'difference', 'difference_minor',
  ], issues);
  for (const column of ['opening_float_minor', 'expected_cash_minor', 'counted_cash_minor', 'difference_minor']) {
    requireIntegerColumn(db, 'cash_sessions', column, undefined, issues);
  }
  requireColumns(db, 'receivable_reminder_outbox_items', ['amount', 'amount_minor'], issues);
  requireIntegerColumn(db, 'receivable_reminder_outbox_items', 'amount_minor', undefined, issues);
}

function validateEm7DualWriteShape(db: DatabaseSync, issues: string[]): void {
  validateEm6Shape(db, issues);
  requireColumns(db, 'movements', ['qty', 'qty_scaled', 'unit_cost', 'unit_cost_minor', 'unit_price', 'unit_price_minor', 'discount_percent', 'discount_percent_scaled'], issues);
  requireIntegerColumn(db, 'movements', 'qty_scaled', true, issues);
  requireIntegerColumn(db, 'movements', 'unit_cost_minor', false, issues);
  requireIntegerColumn(db, 'movements', 'unit_price_minor', false, issues);
  requireIntegerColumn(db, 'movements', 'discount_percent_scaled', false, issues);
  requireColumns(db, 'sale_documents', ['total', 'total_paid', 'change_amount', 'total_minor', 'total_tendered_minor', 'total_financed_minor', 'change_minor', 'split_provenance', 'split_provenance_evidence_hash'], issues);
  for (const column of ['total_minor', 'total_tendered_minor', 'total_financed_minor', 'change_minor']) {
    requireIntegerColumn(db, 'sale_documents', column, true, issues);
  }
  requireColumns(db, 'payment_allocations', ['amount', 'amount_minor'], issues);
  requireIntegerColumn(db, 'payment_allocations', 'amount_minor', true, issues);
  requireIntegerColumn(db, 'cash_sessions', 'opening_float_minor', true, issues);
  requireObject(db, 'view', 'movement_stock', issues);
  requireObject(db, 'view', 'movement_stock_exact', issues);
}

function validateEm8Shape(db: DatabaseSync, issues: string[]): void {
  for (const table of ['exact_money_em8_policy_threshold_mappings', 'exact_money_em8_approval_transitions'] as const) requireTable(db, table, issues);
  for (const trigger of [
    'exact_money_em8_policy_mappings_no_update',
    'exact_money_em8_policy_mappings_no_delete',
    'exact_money_em8_approval_transitions_no_update',
    'exact_money_em8_approval_transitions_no_delete',
  ]) {
    if (!objectExists(db, 'trigger', trigger)) issues.push(`missing immutable EM-8 evidence trigger ${trigger}`);
  }
  requireIntegerColumn(db, 'auth_policy_rules', 'limit_value_minor', false, issues);
  requireColumns(db, 'auth_policy_rules', ['limit_value_exact_contract'], issues);
  for (const table of ['customer_credit_global_policy', 'customer_credit_tier_policies', 'customer_credit_policies'] as const) {
    requireIntegerColumn(db, table, 'max_outstanding_amount_minor', false, issues);
  }
  for (const column of ['proposed_financed_amount_minor', 'projected_outstanding_amount_minor'] as const) {
    requireIntegerColumn(db, 'customer_credit_evaluations', column, true, issues);
  }
}

function validateEm6OnlyBoundary(db: DatabaseSync, issues: string[]): void {
  forbidColumns(db, 'movements', ['unit_price_minor', 'discount_percent_scaled'], issues);
  forbidColumns(db, 'sale_documents', ['total_minor', 'split_provenance', 'split_provenance_evidence_hash'], issues);
  forbidColumns(db, 'payment_allocations', ['amount_minor'], issues);
}

function validateNoFutureLaneObjects(db: DatabaseSync, schemaVersion: number, issues: string[]): void {
  if (schemaVersion < EXACT_MONEY_EM8_SCHEMA_VERSION) {
    for (const table of ['exact_money_em8_policy_threshold_mappings', 'exact_money_em8_approval_transitions'] as const) {
      if (tableExists(db, table)) issues.push(`future EM-8 evidence table ${table} exists before lane 903`);
    }
  }
  if (schemaVersion < EXACT_MONEY_EM9_SCHEMA_VERSION) {
    for (const table of ['exact_money_cutover_states', 'exact_money_em9_activation_reports'] as const) {
      if (tableExists(db, table)) issues.push(`future EM-9 evidence table ${table} exists before lane 904`);
    }
  }
  if (schemaVersion < EXACT_MONEY_EM10_SCHEMA_VERSION) {
    for (const table of ['exact_money_em10_retirement_state', 'exact_money_em10_retirement_reports'] as const) {
      if (tableExists(db, table)) issues.push(`future EM-10 evidence table ${table} exists before lane 905`);
    }
  }
}

function cutoverRows(db: DatabaseSync): Array<Record<string, unknown>> {
  if (!tableHasColumns(db, 'exact_money_cutover_states', ['authority_key', 'status', 'activated_at', 'precondition_evidence_hash', 'activation_report_hash', 'actor', 'process'])) return [];
  return db.prepare('SELECT authority_key,status,activated_at,precondition_evidence_hash,activation_report_hash,actor,process FROM exact_money_cutover_states').all() as Array<Record<string, unknown>>;
}

function validateEm9Marker(db: DatabaseSync, requireActive: boolean, issues: string[]): 'missing' | 'dormant' | 'active' {
  const stateTableExists = requireTable(db, 'exact_money_cutover_states', issues);
  const stateShapeComplete = stateTableExists && requireColumns(db, 'exact_money_cutover_states', ['authority_key', 'status', 'activated_at', 'precondition_evidence_hash', 'activation_report_hash', 'actor', 'process'], issues);
  const reportsExist = requireTable(db, 'exact_money_em9_activation_reports', issues);
  const reportsShapeComplete = reportsExist && requireColumns(db, 'exact_money_em9_activation_reports', ['report_hash', 'em8_report_hash', 'writer_matrix_hash', 'precondition_evidence_hash'], issues);
  for (const trigger of ['exact_money_em9_activation_reports_no_update', 'exact_money_em9_activation_reports_no_delete']) {
    if (!objectExists(db, 'trigger', trigger)) issues.push(`missing immutable EM-9 evidence trigger ${trigger}`);
  }
  if (!stateTableExists || !stateShapeComplete) return 'missing';
  const rows = cutoverRows(db);
  if (rows.length !== 1) issues.push(`exact-money cutover state must contain exactly one authority row; found ${rows.length}`);
  const row = rows.find((candidate) => candidate.authority_key === EXACT_MONEY_EM9_AUTHORITY_KEY);
  if (row === undefined) {
    issues.push('exact-money cutover authority row is missing');
    return 'missing';
  }
  if (row.status === 'dormant') {
    if (requireActive) issues.push('EM-9 authority is still dormant at schema 905');
    if (row.activated_at !== null || row.precondition_evidence_hash !== null || row.activation_report_hash !== null || row.actor !== null || row.process !== null) {
      issues.push('dormant EM-9 marker carries activation evidence');
    }
    if (reportsExist && countRows(db, 'exact_money_em9_activation_reports') !== 0) issues.push('dormant EM-9 marker has activation report rows');
    return 'dormant';
  }
  if (row.status !== 'active') {
    issues.push(`EM-9 authority status ${String(row.status)} is invalid`);
    return 'missing';
  }
  if (!isHash(row.precondition_evidence_hash) || !isHash(row.activation_report_hash) || typeof row.activated_at !== 'string') {
    issues.push('active EM-9 marker is incomplete or malformed');
    return 'active';
  }
  if (!reportsExist || !reportsShapeComplete) return 'active';
  if (countRows(db, 'exact_money_em9_activation_reports') !== 1) issues.push('active EM-9 authority must have exactly one immutable activation report');
  const report = db.prepare('SELECT report_hash,em8_report_hash,precondition_evidence_hash,writer_matrix_hash FROM exact_money_em9_activation_reports WHERE report_hash=?').get(row.activation_report_hash) as
    { report_hash: string; em8_report_hash: string; precondition_evidence_hash: string; writer_matrix_hash: string } | undefined;
  if (report === undefined) {
    issues.push('active EM-9 marker does not match an immutable activation report');
    return 'active';
  }
  if (report.precondition_evidence_hash !== row.precondition_evidence_hash) issues.push('EM-9 activation report precondition hash does not match the authority marker');
  if (!isHash(report.writer_matrix_hash)) issues.push('EM-9 activation writer matrix hash is malformed');
  const em8ReportHash = migrationReportHash(db, 'em8');
  if (em8ReportHash === undefined || report.em8_report_hash !== em8ReportHash) issues.push('EM-9 activation report is not chained to the durable EM-8 report hash');
  return 'active';
}

function retirementStatus(db: DatabaseSync): 'missing' | 'dormant' | 'retired' | 'invalid' {
  const columns = columnInfo(db, 'exact_money_em10_retirement_state');
  if (columns === undefined || !columns.has('authority_key') || !columns.has('status')) return 'missing';
  const row = db.prepare("SELECT status FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as { status: string } | undefined;
  if (row?.status === 'dormant' || row?.status === 'retired') return row.status;
  return row === undefined ? 'missing' : 'invalid';
}

function validateExactOnlyShape(db: DatabaseSync, issues: string[]): void {
  requireIntegerColumn(db, 'items', 'price_minor', true, issues);
  forbidColumns(db, 'items', ['price'], issues);
  requireColumns(db, 'movements', ['qty_scaled', 'unit_cost_minor', 'unit_price_minor', 'discount_percent_scaled'], issues);
  requireIntegerColumn(db, 'movements', 'qty_scaled', true, issues);
  forbidColumns(db, 'movements', ['qty', 'unit_cost', 'unit_price', 'discount_percent'], issues);
  requireColumns(db, 'sale_documents', ['total_minor', 'total_tendered_minor', 'total_financed_minor', 'change_minor'], issues);
  forbidColumns(db, 'sale_documents', ['total', 'total_paid', 'change_amount'], issues);
  requireIntegerColumn(db, 'payment_allocations', 'amount_minor', true, issues);
  forbidColumns(db, 'payment_allocations', ['amount'], issues);
  requireColumns(db, 'cash_sessions', ['opening_float_minor', 'expected_cash_minor', 'counted_cash_minor', 'difference_minor'], issues);
  requireIntegerColumn(db, 'cash_sessions', 'opening_float_minor', true, issues);
  forbidColumns(db, 'cash_sessions', ['opening_float', 'expected_cash', 'counted_cash', 'difference'], issues);
  requireIntegerColumn(db, 'receivable_reminder_outbox_items', 'amount_minor', true, issues);
  forbidColumns(db, 'receivable_reminder_outbox_items', ['amount'], issues);
  for (const table of EM6_STAGING_TABLES) {
    if (tableExists(db, table)) issues.push(`temporary EM-6 staging table ${table} survives retirement`);
  }
  requireObject(db, 'view', 'movement_stock_exact', issues);
  if (objectExists(db, 'view', 'movement_stock')) issues.push('legacy movement_stock compatibility view survives retirement');
}

function validateEm10Marker(db: DatabaseSync, issues: string[]): 'missing' | 'dormant' | 'retired' {
  const stateTableExists = requireTable(db, 'exact_money_em10_retirement_state', issues);
  const stateShapeComplete = stateTableExists && requireColumns(db, 'exact_money_em10_retirement_state', ['authority_key', 'status', 'retired_at', 'precondition_evidence_hash', 'retirement_report_hash', 'actor', 'process'], issues);
  const reportsExist = requireTable(db, 'exact_money_em10_retirement_reports', issues);
  const reportsShapeComplete = reportsExist && requireColumns(db, 'exact_money_em10_retirement_reports', ['report_hash', 'em9_activation_report_hash', 'precondition_evidence_hash', 'retired_object_hash'], issues);
  for (const trigger of ['exact_money_em10_reports_no_update', 'exact_money_em10_reports_no_delete']) {
    if (!objectExists(db, 'trigger', trigger)) issues.push(`missing immutable EM-10 evidence trigger ${trigger}`);
  }
  if (!stateTableExists || !stateShapeComplete) return 'missing';
  const rows = db.prepare('SELECT authority_key,status,retired_at,precondition_evidence_hash,retirement_report_hash,actor,process FROM exact_money_em10_retirement_state').all() as Array<Record<string, unknown>>;
  if (rows.length !== 1) issues.push(`EM-10 retirement state must contain exactly one authority row; found ${rows.length}`);
  const row = rows.find((candidate) => candidate.authority_key === 'legacy_numeric_compatibility');
  if (row === undefined) {
    issues.push('EM-10 retirement authority row is missing');
    return 'missing';
  }
  if (row.status === 'dormant') {
    if (row.retired_at !== null || row.precondition_evidence_hash !== null || row.retirement_report_hash !== null || row.actor !== null || row.process !== null) {
      issues.push('dormant EM-10 marker carries retirement evidence');
    }
    if (reportsExist && countRows(db, 'exact_money_em10_retirement_reports') !== 0) issues.push('dormant EM-10 marker has retirement report rows');
    validateEm7DualWriteShape(db, issues);
    return 'dormant';
  }
  if (row.status !== 'retired') {
    issues.push(`EM-10 retirement status ${String(row.status)} is invalid`);
    return 'missing';
  }
  if (!isHash(row.precondition_evidence_hash) || !isHash(row.retirement_report_hash) || typeof row.retired_at !== 'string') {
    issues.push('retired EM-10 marker is incomplete or malformed');
    return 'retired';
  }
  if (!reportsExist || !reportsShapeComplete) return 'retired';
  if (countRows(db, 'exact_money_em10_retirement_reports') !== 1) issues.push('retired EM-10 authority must have exactly one immutable retirement report');
  const report = db.prepare('SELECT report_hash,em9_activation_report_hash,precondition_evidence_hash,retired_object_hash FROM exact_money_em10_retirement_reports WHERE report_hash=?').get(row.retirement_report_hash) as
    { report_hash: string; em9_activation_report_hash: string; precondition_evidence_hash: string; retired_object_hash: string } | undefined;
  if (report === undefined) {
    issues.push('retired EM-10 marker does not match an immutable retirement report');
  } else {
    if (report.precondition_evidence_hash !== row.precondition_evidence_hash) issues.push('EM-10 retirement report precondition hash does not match the authority marker');
    if (report.retired_object_hash !== exactMoneyEm10RetiredObjectHash()) issues.push('EM-10 retirement report does not match the canonical retired-object inventory');
    const activation = tableHasColumns(db, 'exact_money_cutover_states', ['authority_key', 'activation_report_hash'])
      ? db.prepare('SELECT activation_report_hash FROM exact_money_cutover_states WHERE authority_key=?').get(EXACT_MONEY_EM9_AUTHORITY_KEY) as { activation_report_hash: string | null } | undefined
      : undefined;
    if (activation?.activation_report_hash !== report.em9_activation_report_hash) issues.push('EM-10 retirement report is not chained to the active EM-9 activation report');
  }
  const em10ReportHash = migrationReportHash(db, 'em10');
  if (em10ReportHash !== row.retirement_report_hash) issues.push('EM-10 migration report is not chained to the retirement authority marker');
  validateExactOnlyShape(db, issues);
  return 'retired';
}

function laneState(schemaVersion: number, em9State: string, em10State: string): Extract<BackupLaneSchemaClassification, { kind: 'exact_money_lane_verified' }>['laneState'] {
  if (schemaVersion === EXACT_MONEY_EM6_SCHEMA_VERSION) return 'em6_conversion';
  if (schemaVersion === EXACT_MONEY_EM7_SCHEMA_VERSION) return 'em7_rebuild';
  if (schemaVersion === EXACT_MONEY_EM8_SCHEMA_VERSION) return 'em8_credit_policy';
  if (schemaVersion === EXACT_MONEY_EM9_SCHEMA_VERSION) return em9State === 'active' ? 'em9_authority_active' : 'em9_cutover_dormant';
  return em10State === 'retired' ? 'em10_retired' : 'em10_retirement_dormant';
}

export function classifyBackupLaneSchema(db: DatabaseSync): BackupLaneSchemaClassification {
  const schemaVersion = userVersion(db);
  if (schemaVersion === SCHEMA_VERSION) {
    if (laneEvidenceExists(db)) {
      return { kind: 'not_lane_verified', schemaVersion, detail: 'base schema version carries exact-money lane evidence; manual version rewriting or partial restore is not a verified lane' };
    }
    return { kind: 'base_schema', schemaVersion };
  }
  if (!EXACT_MONEY_LANE_VERSIONS.has(schemaVersion)) {
    return { kind: 'unsupported_schema', schemaVersion, detail: 'schema version is neither the base production schema nor a recognized exact-money lane schema' };
  }

  const issues: string[] = [];
  const em10Status = schemaVersion === EXACT_MONEY_EM10_SCHEMA_VERSION ? retirementStatus(db) : 'missing';
  validateMigrationReports(db, schemaVersion, em10Status === 'retired', issues);
  validateNoFutureLaneObjects(db, schemaVersion, issues);
  let em9State = 'missing';
  let em10State = 'missing';

  if (schemaVersion === EXACT_MONEY_EM6_SCHEMA_VERSION) {
    validateEm6Shape(db, issues);
    validateEm6OnlyBoundary(db, issues);
  } else if (schemaVersion === EXACT_MONEY_EM7_SCHEMA_VERSION) {
    validateEm7DualWriteShape(db, issues);
  } else if (schemaVersion === EXACT_MONEY_EM8_SCHEMA_VERSION) {
    validateEm7DualWriteShape(db, issues);
    validateEm8Shape(db, issues);
  } else if (schemaVersion === EXACT_MONEY_EM9_SCHEMA_VERSION) {
    validateEm7DualWriteShape(db, issues);
    validateEm8Shape(db, issues);
    em9State = validateEm9Marker(db, false, issues);
  } else {
    validateEm8Shape(db, issues);
    em9State = validateEm9Marker(db, true, issues);
    em10State = validateEm10Marker(db, issues);
  }

  if (issues.length > 0) {
    return {
      kind: laneEvidenceExists(db) ? 'not_lane_verified' : 'schema_number_only',
      schemaVersion,
      detail: issues.join('; '),
    };
  }
  return { kind: 'exact_money_lane_verified', schemaVersion, laneState: laneState(schemaVersion, em9State, em10State) };
}
