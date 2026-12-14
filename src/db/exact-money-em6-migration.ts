import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  ColumnWork,
  WorkRow,
} from './exact-money-conversion.ts';
import {
  countRows,
  exactGroupOutputHash,
  rowEvidenceHash,
  rowKey,
  scanAllColumns,
  sha256Canonical,
  sqliteInput,
} from './exact-money-conversion.ts';
import { applyMigrations } from './schema.ts';
import { validateExactMoneyExecutionArtifacts } from './exact-money-precondition-artifacts.ts';
import type { ExactMoneyCanonicalEvidence, ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';
import { applicationVersion } from '../lib/app-meta.ts';

export const EXACT_MONEY_EM6_SCHEMA_VERSION = 901;
export const EXACT_MONEY_EM6_LABEL = 'v901-exact-money-em6-lane-local';
export const EXACT_MONEY_EM6_SLICE_ID = 'em6';

export interface ExactMoneyEm6Report {
  readonly formatVersion: 1;
  readonly sliceId: typeof EXACT_MONEY_EM6_SLICE_ID;
  readonly laneLocalSchemaVersion: number;
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly status: 'pass' | 'failed_closed';
  readonly foreignKeyCheckPassed: boolean;
  readonly rejectedRows: number;
  readonly columns: readonly unknown[];
  readonly rows: readonly unknown[];
  readonly stagingCounts: Record<string, { readonly sourceRows: number; readonly stagingRows: number }>;
  readonly preconditionEvidenceHash: string;
  readonly checksum: string;
}

export class ExactMoneyEm6MigrationError extends Error {
  readonly code = 'exact_money_em6_failed_closed';
  readonly report: ExactMoneyEm6Report;
  constructor(report: ExactMoneyEm6Report) {
    super('exact money EM-6 migration failed closed; unconvertible rows require manual evidence-backed correction');
    this.report = report;
  }
}

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function selectRows(db: DatabaseSync, sql: string, ...params: readonly SQLInputValue[]): Record<string, unknown>[] {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...params) as unknown as Record<string, unknown>[];
}

function requireWork(index: Map<string, WorkRow>, table: string, column: string, rowId: string): WorkRow {
  const row = index.get(`${table}.${column}.${rowId}`);
  if (!row) throw new Error(`missing EM-6 conversion work row ${table}.${column}.${rowId}`);
  return row;
}

function indexWork(columns: readonly ColumnWork[]): Map<string, WorkRow> {
  const index = new Map<string, WorkRow>();
  for (const column of columns) for (const row of column.rows) index.set(`${column.spec.table}.${column.spec.column}.${row.rowId}`, row);
  return index;
}

function statusFor(rows: readonly WorkRow[]): string {
  const outcomes = rows.map((row) => row.report.outcome);
  if (outcomes.includes('already_exact')) return outcomes.every((outcome) => outcome === 'already_exact' || outcome === 'null_preserved') ? 'already_exact_preserved' : 'mixed_exact_preserved';
  return 'converted';
}

function groupHash(table: string, rowId: string, rows: readonly WorkRow[]): string {
  return exactGroupOutputHash(table, rowId, rows.map((row) => ({ column: row.spec.column, exactOutput: row.report.exactOutput })));
}

function finishReport(input: Omit<ExactMoneyEm6Report, 'checksum'>): ExactMoneyEm6Report {
  return { ...input, checksum: sha256Canonical(input) };
}

const EM6_DDL = `
ALTER TABLE items ADD COLUMN price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN opening_float_minor INTEGER CHECK (opening_float_minor IS NULL OR opening_float_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN expected_cash_minor INTEGER CHECK (expected_cash_minor IS NULL OR expected_cash_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN counted_cash_minor INTEGER CHECK (counted_cash_minor IS NULL OR counted_cash_minor >= 0);
ALTER TABLE cash_sessions ADD COLUMN difference_minor INTEGER;
ALTER TABLE receivable_reminder_outbox_items ADD COLUMN amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor > 0);

CREATE TABLE exact_money_migration_reports (
  slice_id TEXT PRIMARY KEY,
  schema_version_before INTEGER NOT NULL,
  schema_version_after INTEGER NOT NULL,
  row_count INTEGER NOT NULL,
  rejected_row_count INTEGER NOT NULL,
  report_hash TEXT NOT NULL CHECK (length(report_hash) = 64),
  precondition_evidence_hash TEXT NOT NULL CHECK (length(precondition_evidence_hash) = 64),
  payment_channel_policy_hash TEXT CHECK (payment_channel_policy_hash IS NULL OR length(payment_channel_policy_hash) = 64),
  actor TEXT NOT NULL,
  process TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE exact_money_migration_column_reports (
  slice_id TEXT NOT NULL REFERENCES exact_money_migration_reports(slice_id),
  table_name TEXT NOT NULL,
  column_name TEXT NOT NULL,
  target_column TEXT NOT NULL,
  scanned_count INTEGER NOT NULL,
  converted_count INTEGER NOT NULL,
  already_exact_count INTEGER NOT NULL,
  null_preserved_count INTEGER NOT NULL,
  rejected_count INTEGER NOT NULL,
  owner_corrected_count INTEGER NOT NULL DEFAULT 0,
  source_hash TEXT NOT NULL CHECK (length(source_hash) = 64),
  target_hash TEXT NOT NULL CHECK (length(target_hash) = 64),
  PRIMARY KEY (slice_id, table_name, column_name)
);
CREATE TABLE exact_money_migration_rejected_rows (
  slice_id TEXT NOT NULL REFERENCES exact_money_migration_reports(slice_id),
  table_name TEXT NOT NULL,
  column_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  source_value TEXT,
  unconvertible_value TEXT,
  rejection_reason TEXT NOT NULL,
  proposed_owner_action TEXT NOT NULL,
  PRIMARY KEY (slice_id, table_name, column_name, row_id)
);
CREATE TRIGGER exact_money_migration_reports_no_update BEFORE UPDATE ON exact_money_migration_reports BEGIN
  SELECT RAISE(ABORT, 'exact-money migration reports immutable');
END;
CREATE TRIGGER exact_money_migration_reports_no_delete BEFORE DELETE ON exact_money_migration_reports BEGIN
  SELECT RAISE(ABORT, 'exact-money migration reports immutable');
END;
CREATE TRIGGER exact_money_migration_column_reports_no_update BEFORE UPDATE ON exact_money_migration_column_reports BEGIN
  SELECT RAISE(ABORT, 'exact-money migration column reports immutable');
END;
CREATE TRIGGER exact_money_migration_column_reports_no_delete BEFORE DELETE ON exact_money_migration_column_reports BEGIN
  SELECT RAISE(ABORT, 'exact-money migration column reports immutable');
END;
CREATE TABLE exact_money_em6_movement_staging (
  movement_id INTEGER PRIMARY KEY REFERENCES movements(id),
  type TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  from_loc INTEGER,
  to_loc INTEGER,
  ref_id TEXT,
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  actor_id TEXT,
  reversal_of INTEGER,
  note TEXT,
  qty_source TEXT NOT NULL,
  unit_cost_source TEXT,
  unit_price_source TEXT,
  discount_percent_source TEXT,
  qty_scaled INTEGER NOT NULL,
  unit_cost_minor INTEGER,
  unit_price_minor INTEGER,
  discount_percent_scaled INTEGER,
  conversion_status TEXT NOT NULL,
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_row_hash TEXT NOT NULL CHECK (length(exact_row_hash) = 64)
);
CREATE TABLE exact_money_em6_sale_document_staging (
  sale_ref TEXT PRIMARY KEY REFERENCES sale_documents(ref_id),
  idempotency_key TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  cash_session_id INTEGER NOT NULL,
  actor_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  customer_id TEXT,
  total_source TEXT NOT NULL,
  total_paid_source TEXT NOT NULL,
  change_amount_source TEXT NOT NULL,
  total_minor INTEGER NOT NULL,
  total_paid_minor INTEGER NOT NULL,
  change_amount_minor INTEGER NOT NULL,
  total_tendered_minor INTEGER,
  total_financed_minor INTEGER,
  change_minor INTEGER,
  conversion_status TEXT NOT NULL,
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_row_hash TEXT NOT NULL CHECK (length(exact_row_hash) = 64)
);
CREATE TABLE exact_money_em6_payment_allocation_staging (
  payment_allocation_id INTEGER PRIMARY KEY REFERENCES payment_allocations(id),
  sale_ref TEXT NOT NULL,
  channel_code TEXT NOT NULL,
  bank_id INTEGER,
  amount_source TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  conversion_status TEXT NOT NULL,
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_row_hash TEXT NOT NULL CHECK (length(exact_row_hash) = 64)
);
CREATE TABLE exact_money_em6_cash_session_staging (
  cash_session_id INTEGER PRIMARY KEY REFERENCES cash_sessions(id),
  location_id INTEGER NOT NULL,
  cashier_id TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  close_note TEXT,
  closed_by TEXT,
  device_id TEXT NOT NULL,
  open_idempotency_key TEXT NOT NULL,
  close_idempotency_key TEXT,
  opening_float_source TEXT NOT NULL,
  expected_cash_source TEXT,
  counted_cash_source TEXT,
  difference_source TEXT,
  opening_float_minor INTEGER NOT NULL,
  expected_cash_minor INTEGER,
  counted_cash_minor INTEGER,
  difference_minor INTEGER,
  conversion_status TEXT NOT NULL,
  source_row_hash TEXT NOT NULL CHECK (length(source_row_hash) = 64),
  exact_row_hash TEXT NOT NULL CHECK (length(exact_row_hash) = 64)
);
`;

function applyMutableConversions(db: DatabaseSync, columns: readonly ColumnWork[]): void {
  for (const column of columns) {
    if (!(column.spec.mutable && (column.spec.table === 'items' || column.spec.table === 'receivable_reminder_outbox_items'))) continue;
    const update = db.prepare(`UPDATE ${column.spec.table} SET ${column.spec.targetColumn} = ? WHERE ${column.spec.rowIdColumn} = ?`);
    for (const row of column.rows) {
      if (row.report.outcome === 'converted') update.run(row.evaluation.exactUnits, row.rowIdValue);
    }
  }
}

function insertMovementStaging(db: DatabaseSync, index: Map<string, WorkRow>): void {
  const insert = db.prepare(`INSERT INTO exact_money_em6_movement_staging(
    movement_id,type,item_id,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,actor_id,reversal_of,note,
    qty_source,unit_cost_source,unit_price_source,discount_percent_source,qty_scaled,unit_cost_minor,unit_price_minor,discount_percent_scaled,conversion_status,source_row_hash,exact_row_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of selectRows(db, 'SELECT * FROM movements ORDER BY id')) {
    const id = rowKey(row.id);
    const fields = [
      requireWork(index, 'movements', 'qty', id),
      requireWork(index, 'movements', 'unit_cost', id),
      requireWork(index, 'movements', 'unit_price', id),
      requireWork(index, 'movements', 'discount_percent', id),
    ];
    insert.run(
      sqliteInput(row.id), sqliteInput(row.type), sqliteInput(row.item_id), sqliteInput(row.from_loc), sqliteInput(row.to_loc), sqliteInput(row.ref_id),
      sqliteInput(row.created_at), sqliteInput(row.device_id), sqliteInput(row.idempotency_key), sqliteInput(row.actor_id), sqliteInput(row.reversal_of), sqliteInput(row.note),
      fields[0].report.shortestRoundTripEvidence ?? fields[0].report.sourceValue, fields[1].report.shortestRoundTripEvidence ?? fields[1].report.sourceValue, fields[2].report.shortestRoundTripEvidence ?? fields[2].report.sourceValue, fields[3].report.shortestRoundTripEvidence ?? fields[3].report.sourceValue,
      fields[0].evaluation.exactUnits, fields[1].evaluation.exactUnits, fields[2].evaluation.exactUnits, fields[3].evaluation.exactUnits,
      statusFor(fields), rowEvidenceHash(row), groupHash('movements', id, fields),
    );
  }
}

function insertSaleStaging(db: DatabaseSync, index: Map<string, WorkRow>, rejected: unknown[]): void {
  const insert = db.prepare(`INSERT INTO exact_money_em6_sale_document_staging(
    sale_ref,idempotency_key,location_id,cash_session_id,actor_id,device_id,created_at,customer_id,
    total_source,total_paid_source,change_amount_source,total_minor,total_paid_minor,change_amount_minor,total_tendered_minor,total_financed_minor,change_minor,conversion_status,source_row_hash,exact_row_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of selectRows(db, 'SELECT * FROM sale_documents ORDER BY ref_id')) {
    const id = rowKey(row.ref_id);
    const fields = [
      requireWork(index, 'sale_documents', 'total', id),
      requireWork(index, 'sale_documents', 'total_paid', id),
      requireWork(index, 'sale_documents', 'change_amount', id),
    ];
    const tendered = row.total_tendered_minor as bigint | null;
    const financed = row.total_financed_minor as bigint | null;
    const change = row.change_minor as bigint | null;
    const exactSplitCount = [tendered, financed, change].filter((value) => value !== null).length;
    if (exactSplitCount !== 0 && exactSplitCount !== 3) {
      rejected.push({
        table: 'sale_documents', column: 'exact_split', rowId: id, outcome: 'rejected', sourceValue: null,
        exactOutput: null, rejectionReason: 'existing exact split facts are partially present rather than one complete fact set', proposedOwnerAction: 'manual_correction_required',
      });
    }
    if (tendered !== null && financed !== null && change !== null) {
      const total = fields[0].evaluation.exactUnits;
      const invalidEquation = total !== null && tendered + financed - total !== change;
      const invalidBounds = tendered < 0n || financed < 0n || change < 0n || change > tendered;
      if (invalidEquation || invalidBounds) {
        rejected.push({
          table: 'sale_documents', column: 'exact_split', rowId: id, outcome: 'rejected', sourceValue: null,
          exactOutput: null, rejectionReason: invalidEquation ? 'existing exact split facts violate tender + financed - total = change' : 'existing exact split facts violate non-negative/change bounds', proposedOwnerAction: 'manual_correction_required',
        });
      }
    }
    insert.run(
      sqliteInput(row.ref_id), sqliteInput(row.idempotency_key), sqliteInput(row.location_id), sqliteInput(row.cash_session_id), sqliteInput(row.actor_id), sqliteInput(row.device_id), sqliteInput(row.created_at), sqliteInput(row.customer_id),
      fields[0].report.shortestRoundTripEvidence ?? fields[0].report.sourceValue, fields[1].report.shortestRoundTripEvidence ?? fields[1].report.sourceValue, fields[2].report.shortestRoundTripEvidence ?? fields[2].report.sourceValue,
      fields[0].evaluation.exactUnits, fields[1].evaluation.exactUnits, fields[2].evaluation.exactUnits, sqliteInput(tendered), sqliteInput(financed), sqliteInput(change),
      statusFor(fields), rowEvidenceHash(row), groupHash('sale_documents', id, fields),
    );
  }
}

function insertPaymentStaging(db: DatabaseSync, index: Map<string, WorkRow>, rejected: unknown[]): void {
  const evidence = new Map(selectRows(db, 'SELECT allocation_id, amount_minor FROM fraud_sale_payment_evidence').map((row) => [rowKey(row.allocation_id), row.amount_minor as bigint]));
  const insert = db.prepare(`INSERT INTO exact_money_em6_payment_allocation_staging(
    payment_allocation_id,sale_ref,channel_code,bank_id,amount_source,amount_minor,idempotency_key,created_at,conversion_status,source_row_hash,exact_row_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of selectRows(db, 'SELECT * FROM payment_allocations ORDER BY id')) {
    const id = rowKey(row.id);
    const amount = requireWork(index, 'payment_allocations', 'amount', id);
    const evidenceAmount = evidence.get(id);
    if (evidenceAmount !== undefined && amount.evaluation.exactUnits !== null && evidenceAmount !== amount.evaluation.exactUnits) {
      rejected.push({
        table: 'payment_allocations', column: 'amount', rowId: id, outcome: 'rejected', sourceValue: amount.report.sourceValue,
        exactOutput: amount.report.exactOutput, rejectionReason: 'fraud exact payment evidence conflicts with legacy allocation conversion', proposedOwnerAction: 'manual_correction_required',
      });
    }
    insert.run(
      sqliteInput(row.id), sqliteInput(row.sale_ref), sqliteInput(row.channel_code), sqliteInput(row.bank_id), amount.report.shortestRoundTripEvidence ?? amount.report.sourceValue, amount.evaluation.exactUnits,
      sqliteInput(row.idempotency_key), sqliteInput(row.created_at), statusFor([amount]), rowEvidenceHash(row), groupHash('payment_allocations', id, [amount]),
    );
  }
}

function insertCashSessionStaging(db: DatabaseSync, index: Map<string, WorkRow>): void {
  const insert = db.prepare(`INSERT INTO exact_money_em6_cash_session_staging(
    cash_session_id,location_id,cashier_id,opened_at,closed_at,close_note,closed_by,device_id,open_idempotency_key,close_idempotency_key,
    opening_float_source,expected_cash_source,counted_cash_source,difference_source,opening_float_minor,expected_cash_minor,counted_cash_minor,difference_minor,conversion_status,source_row_hash,exact_row_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of selectRows(db, 'SELECT * FROM cash_sessions ORDER BY id')) {
    const id = rowKey(row.id);
    const fields = [
      requireWork(index, 'cash_sessions', 'opening_float', id),
      requireWork(index, 'cash_sessions', 'expected_cash', id),
      requireWork(index, 'cash_sessions', 'counted_cash', id),
      requireWork(index, 'cash_sessions', 'difference', id),
    ];
    insert.run(
      sqliteInput(row.id), sqliteInput(row.location_id), sqliteInput(row.cashier_id), sqliteInput(row.opened_at), sqliteInput(row.closed_at), sqliteInput(row.close_note), sqliteInput(row.closed_by), sqliteInput(row.device_id), sqliteInput(row.open_idempotency_key), sqliteInput(row.close_idempotency_key),
      fields[0].report.shortestRoundTripEvidence ?? fields[0].report.sourceValue, fields[1].report.shortestRoundTripEvidence ?? fields[1].report.sourceValue, fields[2].report.shortestRoundTripEvidence ?? fields[2].report.sourceValue, fields[3].report.shortestRoundTripEvidence ?? fields[3].report.sourceValue,
      fields[0].evaluation.exactUnits, fields[1].evaluation.exactUnits, fields[2].evaluation.exactUnits, fields[3].evaluation.exactUnits,
      'exact_convertible', rowEvidenceHash(row), groupHash('cash_sessions', id, fields),
    );
  }
}

function validatePreconditions(db: DatabaseSync, evidence: ExactMoneyEm6PreconditionEvidence | undefined, input: {
  readonly actor: string;
  readonly process: string;
  readonly schemaVersion: number;
}): string {
  if (evidence === undefined) throw new Error('EM-6 D7/D8 precondition evidence is required before any destructive-schema DDL');
  const installation = db.prepare('SELECT installation_id FROM installation_identity WHERE id=1').get() as { installation_id: string } | undefined;
  if (!installation?.installation_id) throw new Error('EM-6 D7/D8 precondition failed: installation identity is missing');
  const backup = db.prepare('SELECT installation_id, created_at, status, authenticity_status, schema_version, app_version FROM backup_inventory WHERE id=?').get(evidence.verifiedBackupId) as
    { installation_id: string; created_at: string; status: string; authenticity_status: string; schema_version: number; app_version: string } | undefined;
  if (!backup || backup.status !== 'verified' || backup.authenticity_status !== 'verified') {
    throw new Error('EM-6 D8 precondition failed: verified authentic pre-slice backup evidence is missing');
  }
  if (backup.installation_id !== installation.installation_id) throw new Error('EM-6 D8 precondition failed: backup evidence is not installation-bound');
  if (backup.schema_version !== input.schemaVersion || backup.app_version !== applicationVersion()) {
    throw new Error('EM-6 D8 precondition failed: backup evidence is not schema/app-bound to this migration');
  }
  const drill = db.prepare("SELECT verified_at, result, integrity_ok, foreign_key_ok, installation_match, schema_version, app_version FROM backup_verifications WHERE id=? AND backup_id=? AND verification_kind='restore_file_drill'").get(evidence.restoreDrillVerificationId, evidence.verifiedBackupId) as
    { verified_at: string; result: string; integrity_ok: number; foreign_key_ok: number; installation_match: number; schema_version: number; app_version: string } | undefined;
  if (!drill || drill.result !== 'pass') throw new Error('EM-6 D8 precondition failed: passing restore-file drill evidence is missing');
  if (drill.integrity_ok !== 1 || drill.foreign_key_ok !== 1 || drill.installation_match !== 1) {
    throw new Error('EM-6 D8 precondition failed: restore-file drill evidence is not a valid installation-bound pass');
  }
  if (drill.schema_version !== input.schemaVersion || drill.app_version !== backup.app_version) {
    throw new Error('EM-6 D8 precondition failed: restore-file drill evidence is not schema/app-bound to this migration');
  }
  return validateExactMoneyExecutionArtifacts(db, {
    actor: input.actor,
    process: input.process,
    installationId: installation.installation_id,
    schemaVersion: input.schemaVersion,
    appVersion: backup.app_version,
    backupId: evidence.verifiedBackupId,
    backupCreatedAt: backup.created_at,
    restoreDrillVerificationId: evidence.restoreDrillVerificationId,
    drillVerifiedAt: drill.verified_at,
    executionWindow: evidence.executionWindow,
    artifacts: evidence.artifacts,
    consumeArtifact: true,
  }).preconditionEvidenceHash;
}

function stagingCoverage(db: DatabaseSync): ExactMoneyEm6Report['stagingCounts'] {
  return {
    movements: { sourceRows: countRows(db, 'movements'), stagingRows: countRows(db, 'exact_money_em6_movement_staging') },
    sale_documents: { sourceRows: countRows(db, 'sale_documents'), stagingRows: countRows(db, 'exact_money_em6_sale_document_staging') },
    payment_allocations: { sourceRows: countRows(db, 'payment_allocations'), stagingRows: countRows(db, 'exact_money_em6_payment_allocation_staging') },
    cash_sessions: { sourceRows: countRows(db, 'cash_sessions'), stagingRows: countRows(db, 'exact_money_em6_cash_session_staging') },
  };
}

function reportFailure(before: number, columns: readonly ColumnWork[], preconditionEvidenceHash: string, extraRows: readonly unknown[] = []): never {
  const rows = [...columns.flatMap((column) => column.report.rows), ...extraRows];
  const rejectedRows = rows.filter((row) => (row as { outcome?: string }).outcome === 'rejected').length;
  throw new ExactMoneyEm6MigrationError(finishReport({
    formatVersion: 1,
    sliceId: EXACT_MONEY_EM6_SLICE_ID,
    laneLocalSchemaVersion: EXACT_MONEY_EM6_SCHEMA_VERSION,
    schemaVersionBefore: before,
    schemaVersionAfter: before,
    status: 'failed_closed',
    foreignKeyCheckPassed: false,
    rejectedRows,
    columns: columns.map((column) => column.report),
    rows,
    stagingCounts: {},
    preconditionEvidenceHash,
  }));
}

function insertReportEvidence(db: DatabaseSync, report: ExactMoneyEm6Report, columns: readonly ColumnWork[], actor: string, processName: string): void {
  db.prepare(`INSERT INTO exact_money_migration_reports(
    slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,actor,process
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    report.sliceId, report.schemaVersionBefore, report.schemaVersionAfter, report.rows.length, report.rejectedRows, report.checksum, report.preconditionEvidenceHash, actor, processName,
  );
  const insertColumn = db.prepare(`INSERT INTO exact_money_migration_column_reports(
    slice_id,table_name,column_name,target_column,scanned_count,converted_count,already_exact_count,null_preserved_count,rejected_count,source_hash,target_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const column of columns) {
    const sourceHash = sha256Canonical(column.rows.map((row) => [row.rowId, row.report.sourceValue, row.report.sourceRepresentation]));
    insertColumn.run(
      report.sliceId, column.report.table, column.report.column, column.report.targetColumn, column.report.scannedCount, column.report.convertedCount,
      column.report.alreadyExactCount, column.report.nullPreservedCount, column.report.rejectedCount, sourceHash, column.report.exactOutputHash,
    );
  }
}

function applyExactMoneyEm6(db: DatabaseSync, actor: string, processName: string, evidence: ExactMoneyEm6PreconditionEvidence | undefined): ExactMoneyEm6Report {
  const before = userVersion(db);
  const preconditionEvidenceHash = validatePreconditions(db, evidence, { actor, process: processName, schemaVersion: before });
  const columns = scanAllColumns(db).map((column) => column.spec.table === 'cash_sessions'
    ? { ...column, spec: { ...column.spec, mutable: false }, report: { ...column.report, mutable: false } }
    : column);
  if (columns.some((column) => column.report.rejectedCount > 0)) reportFailure(before, columns, preconditionEvidenceHash);

  db.exec(EM6_DDL);
  applyMutableConversions(db, columns);
  for (const check of [
    { table: 'items', column: 'price_minor' },
    { table: 'receivable_reminder_outbox_items', column: 'amount_minor' },
  ]) {
    const unconverted = Number((db.prepare(`SELECT COUNT(*) AS c FROM ${check.table} WHERE ${check.column} IS NULL`).get() as { c: number }).c);
    if (unconverted !== 0) throw new Error(`EM-6 mutable conversion incomplete for ${check.table}.${check.column}`);
  }
  const index = indexWork(columns);
  const crossEvidenceRejected: unknown[] = [];
  insertMovementStaging(db, index);
  insertSaleStaging(db, index, crossEvidenceRejected);
  insertPaymentStaging(db, index, crossEvidenceRejected);
  insertCashSessionStaging(db, index);
  if (crossEvidenceRejected.length > 0) reportFailure(before, columns, preconditionEvidenceHash, crossEvidenceRejected);

  const counts = stagingCoverage(db);
  for (const [name, count] of Object.entries(counts)) {
    if (count.sourceRows !== count.stagingRows) throw new Error(`EM-6 staging coverage incomplete for ${name}`);
  }
  const foreignKeyCheckPassed = db.prepare('PRAGMA foreign_key_check').all().length === 0;
  if (!foreignKeyCheckPassed) throw new Error('foreign key violations found during EM-6 migration');
  const report = finishReport({
    formatVersion: 1,
    sliceId: EXACT_MONEY_EM6_SLICE_ID,
    laneLocalSchemaVersion: EXACT_MONEY_EM6_SCHEMA_VERSION,
    schemaVersionBefore: before,
    schemaVersionAfter: EXACT_MONEY_EM6_SCHEMA_VERSION,
    status: 'pass',
    foreignKeyCheckPassed,
    rejectedRows: 0,
    columns: columns.map((column) => column.report),
    rows: columns.flatMap((column) => column.report.rows),
    stagingCounts: counts,
    preconditionEvidenceHash,
  });
  insertReportEvidence(db, report, columns, actor, processName);
  return report;
}

export type ExactMoneyEm6PreconditionEvidence = ExactMoneyCanonicalEvidence<ExactMoneyCoreExecutionArtifacts>;

export interface RunExactMoneyEm6Options {
  readonly actor?: string;
  readonly process?: string;
  readonly preconditions?: ExactMoneyEm6PreconditionEvidence;
}

export function runExactMoneyEm6Migration(db: DatabaseSync, options: RunExactMoneyEm6Options = {}): ExactMoneyEm6Report {
  let report: ExactMoneyEm6Report | undefined;
  applyMigrations(db, EXACT_MONEY_EM6_SCHEMA_VERSION, {
    typeScriptMigrations: [{
      version: EXACT_MONEY_EM6_SCHEMA_VERSION,
      label: EXACT_MONEY_EM6_LABEL,
      apply: (migrationDb) => {
        report = applyExactMoneyEm6(migrationDb, options.actor ?? 'owner-triggered-maintenance', options.process ?? process.argv[1] ?? 'unknown-process', options.preconditions);
      },
    }],
  });
  if (report === undefined) throw new Error('EM-6 migration did not produce a report');
  return report;
}
