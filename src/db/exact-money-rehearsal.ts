import type { DatabaseSync } from 'node:sqlite';
import type { ColumnWork, ExactMoneyCleansingColumnReport, WorkRow } from './exact-money-conversion.ts';
import {
  countRows,
  exactGroupOutputHash,
  rowEvidenceHash,
  rowKey,
  scanAllColumns,
  sha256Canonical,
  sqliteInput,
  tableExists,
  userVersion,
} from './exact-money-conversion.ts';
import { applyMigrations, SCHEMA_VERSION } from './schema.ts';

export const EXACT_MONEY_REHEARSAL_SCHEMA_VERSION = SCHEMA_VERSION + 1;
export const EXACT_MONEY_REHEARSAL_LABEL = 'em5-exact-money-rehearsal-local';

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
export class ExactMoneyRehearsalError extends Error {
  readonly code = 'exact_money_rehearsal_failed_closed';
  readonly report: ExactMoneyRehearsalReport;

  constructor(report: ExactMoneyRehearsalReport) {
    super('exact money rehearsal conversion failed closed; see row-level cleansing report');
    this.report = report;
  }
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
