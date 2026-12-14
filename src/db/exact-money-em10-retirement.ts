import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { applyMigrations } from './schema.ts';
import { countRows, rowEvidenceHash, sha256Canonical, sqliteInput, tableExists, userVersion } from './exact-money-conversion.ts';
import { EXACT_MONEY_EM9_SCHEMA_VERSION, isExactMoneyAuthorityActive } from './exact-money-em9-cutover.ts';
import { validateExactMoneyCanonicalPreconditions, type ExactMoneyCanonicalEvidence, type ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';
import type { ExactMoneyArtifactReference } from './exact-money-precondition-artifacts.ts';
import { EXACT_MONEY_DRILL_EVIDENCE_BUNDLE_KIND, validateExactMoneyDrillEvidenceBundle } from '../drill/exact-money-evidence.ts';
import { isDurableKasirDatabaseHandle, isSqliteBusyError } from './durability.ts';

export const EXACT_MONEY_EM10_SCHEMA_VERSION = 905;
export const EXACT_MONEY_EM10_LABEL = 'v905-exact-money-em10-lane-local';
export const EXACT_MONEY_EM10_SLICE_ID = 'em10';

export interface ExactMoneyEm10PreconditionEvidence extends ExactMoneyCanonicalEvidence<ExactMoneyCoreExecutionArtifacts & {
  readonly ownerReadRetirementApproval?: ExactMoneyArtifactReference;
  readonly noSupportedConsumerEvidence?: ExactMoneyArtifactReference;
  readonly auditExportArchive?: ExactMoneyArtifactReference;
  readonly migrationReportArchive?: ExactMoneyArtifactReference;
  readonly strictStaticGuardEvidence?: ExactMoneyArtifactReference;
}> {
  readonly em9ActivationReportHash: string;
}

export interface ExactMoneyEm10Report {
  readonly formatVersion: 1;
  readonly sliceId: typeof EXACT_MONEY_EM10_SLICE_ID;
  readonly laneLocalSchemaVersion: typeof EXACT_MONEY_EM10_SCHEMA_VERSION;
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly status: 'pass' | 'fail';
  readonly foreignKeyCheckPassed: boolean;
  readonly rowCount: number;
  readonly rejectedRows: number;
  readonly retiredObjects: readonly string[];
  readonly tableProofs: readonly { table: string; rows: number; beforeHash: string; afterHash: string }[];
  readonly invariantViolations: readonly string[];
  readonly preconditionEvidenceHash: string;
  readonly checksum: string;
}

export class ExactMoneyEm10RetirementError extends Error {
  readonly report: ExactMoneyEm10Report | undefined;

  constructor(message: string, report?: ExactMoneyEm10Report) {
    super(message);
    this.name = 'ExactMoneyEm10RetirementError';
    this.report = report;
  }
}


function durablePostureFailure(message: string): never {
  throw new ExactMoneyEm10RetirementError(`EM-10 durable execution posture failed: ${message}`);
}

function mainDatabaseFile(db: DatabaseSync): string {
  const row = db.prepare("SELECT file FROM pragma_database_list WHERE name='main'").get() as { file: string } | undefined;
  return String(row?.file ?? '');
}

function processLockSidecarHeld(dbPath: string): boolean {
  const probe = new DatabaseSync(`${dbPath}.process-lock.sqlite`);
  try {
    probe.exec('PRAGMA busy_timeout=0');
    try {
      probe.exec('BEGIN IMMEDIATE');
    } catch (error) {
      if (isSqliteBusyError(error)) return true;
      throw error;
    }
    if (probe.isTransaction) probe.exec('ROLLBACK');
    return false;
  } finally {
    probe.close();
  }
}

function validateDurableExecutionPosture(db: DatabaseSync): void {
  const dbPath = mainDatabaseFile(db);
  if (dbPath.length === 0) durablePostureFailure('in-memory handles are not durable; use the explicit node:test in-memory path');
  const journalMode = String((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string } | undefined)?.journal_mode ?? '');
  if (journalMode.toLowerCase() !== 'wal') durablePostureFailure(`journal_mode must be WAL; current journal_mode=${journalMode || 'unknown'}`);
  const synchronous = Number((db.prepare('PRAGMA synchronous').get() as { synchronous: number } | undefined)?.synchronous ?? -1);
  if (synchronous !== 2) durablePostureFailure(`synchronous=FULL is required; current synchronous=${String(synchronous)}`);
  if (!isDurableKasirDatabaseHandle(db)) durablePostureFailure('database handle is not registered as process-locked');
  if (!processLockSidecarHeld(dbPath)) durablePostureFailure('database process-lock sidecar is not exclusively held');
}

type Row = Record<string, unknown>;


const RETIRED_OBJECTS = Object.freeze([
  'items.price',
  'movements.qty', 'movements.unit_cost', 'movements.unit_price', 'movements.discount_percent',
  'sale_documents.total', 'sale_documents.total_paid', 'sale_documents.change_amount',
  'payment_allocations.amount',
  'cash_sessions.opening_float', 'cash_sessions.expected_cash', 'cash_sessions.counted_cash', 'cash_sessions.difference',
  'receivable_reminder_outbox_items.amount',
  'movement_stock',
  'receivable_reminder_open_items.original_amount', 'receivable_reminder_open_items.outstanding_amount',
  'exact_money_em6_movement_staging', 'exact_money_em6_sale_document_staging',
  'exact_money_em6_payment_allocation_staging', 'exact_money_em6_cash_session_staging',
]);

const CONTROL_DDL = `
CREATE TABLE exact_money_em10_retirement_state (
  authority_key TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('dormant','retired')),
  retired_at TEXT,
  precondition_evidence_hash TEXT CHECK (precondition_evidence_hash IS NULL OR length(precondition_evidence_hash) = 64),
  retirement_report_hash TEXT CHECK (retirement_report_hash IS NULL OR length(retirement_report_hash) = 64),
  actor TEXT,
  process TEXT,
  CHECK (
    (status = 'dormant' AND retired_at IS NULL AND precondition_evidence_hash IS NULL AND retirement_report_hash IS NULL)
    OR (status = 'retired' AND retired_at IS NOT NULL AND precondition_evidence_hash IS NOT NULL AND retirement_report_hash IS NOT NULL)
  )
);
CREATE TABLE exact_money_em10_retirement_reports (
  id INTEGER PRIMARY KEY,
  report_hash TEXT NOT NULL UNIQUE CHECK (length(report_hash) = 64),
  em9_activation_report_hash TEXT NOT NULL CHECK (length(em9_activation_report_hash) = 64),
  precondition_evidence_hash TEXT NOT NULL CHECK (length(precondition_evidence_hash) = 64),
  retired_object_hash TEXT NOT NULL CHECK (length(retired_object_hash) = 64),
  actor TEXT NOT NULL,
  process TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER exact_money_em10_reports_no_update BEFORE UPDATE ON exact_money_em10_retirement_reports BEGIN
  SELECT RAISE(ABORT, 'EM-10 retirement reports immutable');
END;
CREATE TRIGGER exact_money_em10_reports_no_delete BEFORE DELETE ON exact_money_em10_retirement_reports BEGIN
  SELECT RAISE(ABORT, 'EM-10 retirement reports immutable');
END;
INSERT INTO exact_money_em10_retirement_state(authority_key,status) VALUES ('legacy_numeric_compatibility','dormant');
`;

const REBUILD_DDL = `
CREATE TABLE items_em10_new (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  barcode TEXT,
  unit TEXT NOT NULL DEFAULT 'pcs',
  category_id INTEGER
);
CREATE TABLE cash_sessions_em10_new (
  id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cashier_id TEXT NOT NULL,
  opening_float_minor INTEGER NOT NULL CHECK (opening_float_minor >= 0),
  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  closed_at TEXT,
  expected_cash_minor INTEGER CHECK (expected_cash_minor IS NULL OR expected_cash_minor >= 0),
  counted_cash_minor INTEGER CHECK (counted_cash_minor IS NULL OR counted_cash_minor >= 0),
  difference_minor INTEGER,
  close_note TEXT,
  closed_by TEXT,
  device_id TEXT NOT NULL,
  open_idempotency_key TEXT NOT NULL UNIQUE,
  close_idempotency_key TEXT UNIQUE,
  CHECK (closed_at IS NULL OR (expected_cash_minor IS NOT NULL AND counted_cash_minor IS NOT NULL AND difference_minor IS NOT NULL AND counted_cash_minor - expected_cash_minor = difference_minor))
);
CREATE TABLE sale_documents_em10_new (
  ref_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  total_tendered_minor INTEGER NOT NULL CHECK (total_tendered_minor >= 0),
  total_financed_minor INTEGER NOT NULL CHECK (total_financed_minor >= 0),
  change_minor INTEGER NOT NULL CHECK (change_minor >= 0),
  actor_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  customer_id TEXT REFERENCES customers(id),
  split_provenance TEXT NOT NULL DEFAULT 'existing_v14_exact' CHECK (split_provenance IN ('existing_v14_exact','legacy_reconciled_inference','owner_corrected')),
  split_provenance_evidence_hash TEXT CHECK (split_provenance_evidence_hash IS NULL OR length(split_provenance_evidence_hash) = 64),
  CHECK ((split_provenance = 'owner_corrected' AND split_provenance_evidence_hash IS NOT NULL) OR (split_provenance <> 'owner_corrected' AND split_provenance_evidence_hash IS NULL)),
  CHECK (total_tendered_minor + total_financed_minor - total_minor = change_minor),
  CHECK (change_minor <= total_tendered_minor)
);
CREATE TABLE payment_allocations_em10_new (
  id INTEGER PRIMARY KEY,
  sale_ref TEXT NOT NULL REFERENCES sale_documents(ref_id),
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE movements_em10_new (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('sale', 'purchase', 'transfer', 'adjust', 'bundle_out', 'reversal')),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled <> 0),
  from_loc INTEGER REFERENCES locations(id),
  to_loc INTEGER REFERENCES locations(id),
  ref_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  unit_cost_minor INTEGER CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0),
  unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor >= 0),
  discount_percent_scaled INTEGER CHECK (discount_percent_scaled IS NULL OR (discount_percent_scaled >= 0 AND discount_percent_scaled <= 100000000)),
  reversal_of INTEGER REFERENCES movements(id),
  note TEXT,
  actor_id TEXT NOT NULL DEFAULT 'unknown',
  CHECK (
    (type = 'sale' AND qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'purchase' AND qty_scaled > 0 AND to_loc IS NOT NULL AND from_loc IS NULL) OR
    (type = 'transfer' AND from_loc IS NOT NULL AND to_loc IS NOT NULL AND from_loc <> to_loc) OR
    (type = 'adjust' AND ((qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty_scaled > 0 AND to_loc IS NOT NULL AND from_loc IS NULL))) OR
    (type = 'bundle_out' AND qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'reversal' AND reversal_of IS NOT NULL AND ((qty_scaled < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty_scaled > 0 AND to_loc IS NOT NULL AND from_loc IS NULL)))
  )
);
CREATE TABLE receivable_reminder_outbox_items_em10_new (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL REFERENCES receivable_reminder_deliveries(id),
  tenant_id TEXT NOT NULL DEFAULT 'local',
  location_id INTEGER NOT NULL REFERENCES locations(id),
  invoice_id TEXT NOT NULL,
  bucket TEXT NOT NULL CHECK (bucket IN ('h7','h1','due_today','overdue')),
  business_date TEXT NOT NULL,
  recipient_id TEXT NOT NULL REFERENCES receivable_reminder_recipients(id),
  channel TEXT NOT NULL CHECK (channel IN ('in_app','telegram')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed','cancelled','skipped_paid','skipped_cancelled')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (tenant_id, location_id, invoice_id, bucket, business_date, recipient_id, channel)
);
`;

const OBJECT_DDL = `
CREATE UNIQUE INDEX cash_sessions_one_open_idx ON cash_sessions(location_id, device_id) WHERE closed_at IS NULL;
CREATE INDEX sale_documents_customer_idx ON sale_documents(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX payment_allocations_sale_idx ON payment_allocations(sale_ref);
CREATE INDEX movements_created_at_idx ON movements(created_at);
CREATE INDEX movements_item_location_idx ON movements(item_id, from_loc, to_loc);
CREATE INDEX movements_ref_idx ON movements(ref_id) WHERE ref_id IS NOT NULL;
CREATE UNIQUE INDEX movements_one_reversal_idx ON movements(reversal_of) WHERE reversal_of IS NOT NULL;
CREATE INDEX receivable_reminder_outbox_status_idx ON receivable_reminder_outbox_items(status, business_date);
CREATE TRIGGER movements_no_update BEFORE UPDATE ON movements BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
CREATE TRIGGER movements_no_delete BEFORE DELETE ON movements BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
CREATE TRIGGER movements_bundle_out_transformation_required
BEFORE INSERT ON movements
WHEN NEW.type = 'bundle_out'
BEGIN
  SELECT RAISE(ABORT, 'bundle_out requires complete transformation evidence');
END;
CREATE TRIGGER sale_documents_no_update BEFORE UPDATE ON sale_documents BEGIN
  SELECT RAISE(ABORT, 'sale documents immutable: write reversal/correction rows instead');
END;
CREATE TRIGGER sale_documents_no_delete BEFORE DELETE ON sale_documents BEGIN
  SELECT RAISE(ABORT, 'sale documents immutable: write reversal/correction rows instead');
END;
CREATE TRIGGER payment_allocations_no_update BEFORE UPDATE ON payment_allocations BEGIN
  SELECT RAISE(ABORT, 'payment allocations immutable: write reversal/correction rows instead');
END;
CREATE TRIGGER payment_allocations_no_delete BEFORE DELETE ON payment_allocations BEGIN
  SELECT RAISE(ABORT, 'payment allocations immutable: write reversal/correction rows instead');
END;
CREATE TRIGGER cash_sessions_closed_immutable BEFORE UPDATE ON cash_sessions
WHEN OLD.closed_at IS NOT NULL
  OR NEW.closed_at IS NULL
  OR NEW.expected_cash_minor IS NULL
  OR NEW.counted_cash_minor IS NULL
  OR NEW.difference_minor IS NULL
  OR NEW.closed_by IS NULL
  OR OLD.location_id <> NEW.location_id
  OR OLD.cashier_id <> NEW.cashier_id
  OR OLD.opening_float_minor <> NEW.opening_float_minor
  OR OLD.opened_at <> NEW.opened_at
  OR OLD.device_id <> NEW.device_id
  OR OLD.open_idempotency_key <> NEW.open_idempotency_key
BEGIN
  SELECT RAISE(ABORT, 'cash session closed rows immutable; only one atomic open-to-close transition is allowed');
END;
CREATE TRIGGER cash_sessions_closed_no_delete BEFORE DELETE ON cash_sessions
WHEN OLD.closed_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'closed cash sessions immutable');
END;
CREATE TRIGGER movements_stock_balance_projection_after_insert
AFTER INSERT ON movements
BEGIN
  INSERT INTO stock_balance_projection(item_id, location_id, qty, movement_highwater_id)
  VALUES (
    NEW.item_id,
    CASE WHEN NEW.qty_scaled < 0 THEN NEW.from_loc ELSE NEW.to_loc END,
    NEW.qty_scaled / 1000000.0,
    NEW.id
  )
  ON CONFLICT(item_id, location_id) DO UPDATE SET
    qty = stock_balance_projection.qty + excluded.qty,
    movement_highwater_id = MAX(stock_balance_projection.movement_highwater_id, excluded.movement_highwater_id),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
END;
CREATE VIEW movement_stock_exact AS SELECT item_id, location_id, SUM(qty_scaled) AS qty_scaled FROM (
  SELECT item_id, from_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled > 0
) AS exact_movement_deltas GROUP BY item_id, location_id;
CREATE VIEW receivable_reminder_open_items AS
SELECT
  rd.id AS invoice_id,
  rd.customer_id,
  c.display_name AS customer_name,
  rd.origin_location_id AS location_id,
  rd.document_date,
  rd.due_date,
  rd.original_amount_minor,
  rd.original_amount_unknown,
  rod.outstanding_minor AS outstanding_amount_minor,
  rod.derived_status AS status
FROM receivable_documents rd
JOIN customers c ON c.id = rd.customer_id
JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id;
`;

function selectRows(db: DatabaseSync, sql: string, ...params: readonly SQLInputValue[]): Row[] {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...params) as unknown as Row[];
}

function insertRows(db: DatabaseSync, sql: string, rows: readonly unknown[][]): void {
  const statement = db.prepare(sql);
  for (const row of rows) statement.run(...row.map((value) => sqliteInput(value)));
}

function tableHash(rows: readonly Row[], columns: readonly string[]): string {
  return sha256Canonical(rows.map((row) => rowEvidenceHash(Object.fromEntries(columns.map((column) => [column, row[column] ?? null])))));
}

function snapshot(db: DatabaseSync, table: string, columns: readonly string[], orderBy: string): { rows: Row[]; hash: string } {
  const rows = selectRows(db, `SELECT ${columns.join(',')} FROM ${table} ORDER BY ${orderBy}`);
  return { rows, hash: tableHash(rows, columns) };
}

function validateActivationReport(db: DatabaseSync, hash: string): void {
  const report = db.prepare('SELECT report_hash FROM exact_money_em9_activation_reports WHERE report_hash=?').get(hash) as { report_hash: string } | undefined;
  if (!report) throw new ExactMoneyEm10RetirementError('EM-10 precondition failed: EM-9 activation report is missing or does not match supplied hash');
  const state = db.prepare("SELECT activation_report_hash FROM exact_money_cutover_states WHERE authority_key='operational_exact_money' AND status='active'").get() as { activation_report_hash: string } | undefined;
  if (!state || state.activation_report_hash !== hash) throw new ExactMoneyEm10RetirementError('EM-10 precondition failed: active EM-9 state is not locked to the supplied activation report hash');
}

function validatePreconditions(db: DatabaseSync, evidence: ExactMoneyEm10PreconditionEvidence | undefined, actor: string, process: string): string {
  if (evidence === undefined) throw new ExactMoneyEm10RetirementError('EM-10 precondition evidence is required before destructive legacy retirement');
  validateActivationReport(db, evidence.em9ActivationReportHash);
  try {
    return validateExactMoneyCanonicalPreconditions(db, {
      slice: 'EM-10', actor, process, schemaVersion: EXACT_MONEY_EM10_SCHEMA_VERSION, predecessorReportHash: evidence.em9ActivationReportHash, evidence,
      consumeArtifact: true,
      extraArtifactKinds: {
        ownerReadRetirementApproval: 'owner_read_retirement_approval',
        noSupportedConsumerEvidence: 'no_supported_consumer_evidence',
        auditExportArchive: 'audit_export_archive',
        migrationReportArchive: 'migration_report_archive',
        strictStaticGuardEvidence: 'strict_static_guard_evidence',
        drillEvidenceBundle: EXACT_MONEY_DRILL_EVIDENCE_BUNDLE_KIND,
      },
      extraArtifactValidators: {
        drillEvidenceBundle: validateExactMoneyDrillEvidenceBundle,
      },
    });
  } catch (error) {
    throw new ExactMoneyEm10RetirementError(error instanceof Error ? error.message : 'EM-10 canonical precondition evidence is invalid');
  }
}

function moneyishRealAffinityColumns(db: DatabaseSync): string[] {
  const moneyish = /price|cost|amount|total|qty|quantity|percent|rate|cash|float|difference|discount|fee|gross|net|balance|paid|change|money|value|tendered|financed|counted|expected/i;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>;
  const violations: string[] = [];
  for (const table of tables) {
    const columns = db.prepare(`PRAGMA table_info(${JSON.stringify(table.name)})`).all() as Array<{ name: string; type: string }>;
    for (const column of columns) {
      if (column.type.toUpperCase() === 'REAL' && moneyish.test(column.name)) violations.push(`${table.name}.${column.name}`);
    }
  }
  return violations;
}

function validateExactReadiness(db: DatabaseSync): void {
  const realAffinity = moneyishRealAffinityColumns(db);
  const controlledRetirementColumns = new Set([
    'movements.qty', 'movements.unit_cost', 'movements.unit_price', 'movements.discount_percent',
    'sale_documents.total', 'sale_documents.total_paid', 'sale_documents.change_amount',
    'payment_allocations.amount',
    'cash_sessions.opening_float', 'cash_sessions.expected_cash', 'cash_sessions.counted_cash', 'cash_sessions.difference',
    'receivable_reminder_outbox_items.amount',
    'stock_balance_projection.qty',
  ]);
  const uncontrolledRealAffinity = realAffinity.filter((column) => !controlledRetirementColumns.has(column));
  if (uncontrolledRealAffinity.length > 0) {
    throw new ExactMoneyEm10RetirementError(`EM-10 strict static/schema guard failed: moneyish floating-point REAL affinity remains outside controlled retirement scope: ${uncontrolledRealAffinity.join(', ')}`);
  }
  const checks: readonly [string, string][] = [
    ['items exact price incomplete', 'SELECT COUNT(*) c FROM items WHERE price_minor IS NULL'],
    ['movement exact quantity incomplete', 'SELECT COUNT(*) c FROM movements WHERE qty_scaled IS NULL'],
    ['sale exact facts incomplete', 'SELECT COUNT(*) c FROM sale_documents WHERE total_minor IS NULL OR total_tendered_minor IS NULL OR total_financed_minor IS NULL OR change_minor IS NULL'],
    ['payment exact facts incomplete', 'SELECT COUNT(*) c FROM payment_allocations WHERE amount_minor IS NULL'],
    ['cash session exact opening incomplete', 'SELECT COUNT(*) c FROM cash_sessions WHERE opening_float_minor IS NULL'],
    ['closed cash exact facts incomplete', 'SELECT COUNT(*) c FROM cash_sessions WHERE closed_at IS NOT NULL AND (expected_cash_minor IS NULL OR counted_cash_minor IS NULL OR difference_minor IS NULL)'],
    ['reminder outbox exact facts incomplete', 'SELECT COUNT(*) c FROM receivable_reminder_outbox_items WHERE amount_minor IS NULL'],
    ['sale exact formula invalid', 'SELECT COUNT(*) c FROM sale_documents WHERE total_tendered_minor + total_financed_minor - total_minor <> change_minor OR change_minor > total_tendered_minor'],
  ];
  const failures = checks.map(([label, sql]) => [label, Number((db.prepare(sql).get() as { c: number }).c)] as const).filter(([, count]) => count !== 0);
  if (failures.length > 0) throw new ExactMoneyEm10RetirementError(`EM-10 exact readiness failed: ${failures.map(([label, count]) => `${label}=${count}`).join('; ')}`);
}

const EXACT_COLUMNS = {
  items: ['id','sku','name','price_minor','barcode','unit','category_id'],
  cash_sessions: ['id','location_id','cashier_id','opening_float_minor','opened_at','closed_at','expected_cash_minor','counted_cash_minor','difference_minor','close_note','closed_by','device_id','open_idempotency_key','close_idempotency_key'],
  sale_documents: ['ref_id','idempotency_key','location_id','cash_session_id','total_minor','total_tendered_minor','total_financed_minor','change_minor','actor_id','device_id','created_at','customer_id','split_provenance','split_provenance_evidence_hash'],
  payment_allocations: ['id','sale_ref','channel_code','bank_id','amount_minor','idempotency_key','created_at'],
  movements: ['id','type','item_id','qty_scaled','from_loc','to_loc','ref_id','created_at','device_id','idempotency_key','unit_cost_minor','unit_price_minor','discount_percent_scaled','reversal_of','note','actor_id'],
  receivable_reminder_outbox_items: ['id','delivery_id','tenant_id','location_id','invoice_id','bucket','business_date','recipient_id','channel','amount_minor','status','error','created_at','updated_at'],
} as const;

type ExactTable = keyof typeof EXACT_COLUMNS;

function copyExactRows(db: DatabaseSync, snapshots: Record<ExactTable, { rows: Row[]; hash: string }>): void {
  db.exec(REBUILD_DDL);
  for (const table of Object.keys(EXACT_COLUMNS) as ExactTable[]) {
    const columns = EXACT_COLUMNS[table];
    const target = `${table}_em10_new`;
    const sql = `INSERT INTO ${target}(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`;
    insertRows(db, sql, snapshots[table].rows.map((row) => columns.map((column) => row[column] ?? null)));
  }
}

function replaceTables(db: DatabaseSync): void {
  db.exec('DROP VIEW IF EXISTS receivable_reminder_open_items');
  db.exec('DROP VIEW IF EXISTS movement_stock_exact');
  db.exec('DROP VIEW IF EXISTS movement_stock');
  for (const table of ['receivable_reminder_outbox_items','payment_allocations','sale_documents','movements','cash_sessions','items'] as const) db.exec(`DROP TABLE ${table}`);
  db.exec(REBUILD_DDL.replaceAll('_em10_new', ''));
  for (const table of ['items','cash_sessions','sale_documents','payment_allocations','movements','receivable_reminder_outbox_items'] as const) {
    db.exec(`INSERT INTO ${table} SELECT * FROM ${table}_em10_new`);
    db.exec(`DROP TABLE ${table}_em10_new`);
  }
  db.exec(OBJECT_DDL);
  db.exec('DELETE FROM stock_balance_projection');
  db.exec(`INSERT INTO stock_balance_projection(item_id, location_id, qty, movement_highwater_id)
    SELECT item_id, location_id, SUM(qty_scaled) / 1000000.0 AS qty, MAX(movement_id) AS movement_highwater_id
    FROM (
      SELECT id AS movement_id, item_id, from_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled < 0
      UNION ALL
      SELECT id AS movement_id, item_id, to_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled > 0
    ) AS exact_movement_deltas
    GROUP BY item_id, location_id`);
  for (const staging of ['exact_money_em6_movement_staging','exact_money_em6_sale_document_staging','exact_money_em6_payment_allocation_staging','exact_money_em6_cash_session_staging']) {
    db.exec(`DROP TABLE IF EXISTS ${staging}`);
  }
}

function invariantViolations(db: DatabaseSync): string[] {
  const violations: string[] = [];
  const checks: readonly [string, string][] = [
    ['exact sale formula', 'SELECT COUNT(*) c FROM sale_documents WHERE total_tendered_minor + total_financed_minor - total_minor <> change_minor'],
    ['closed cash exact reconciliation', 'SELECT COUNT(*) c FROM cash_sessions WHERE closed_at IS NOT NULL AND counted_cash_minor - expected_cash_minor <> difference_minor'],
    ['legacy movement projection still exists', "SELECT COUNT(*) c FROM sqlite_master WHERE type='view' AND name='movement_stock'"],
    ['legacy reminder REAL projection still exists', "SELECT COUNT(*) c FROM pragma_table_info('receivable_reminder_open_items') WHERE name IN ('original_amount','outstanding_amount')"],
    ['legacy mutable columns still exist', "SELECT COUNT(*) c FROM pragma_table_info('movements') WHERE name IN ('qty','unit_cost','unit_price','discount_percent')"],
    ['EM-6 temporary staging still exists', "SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name LIKE 'exact_money_em6_%_staging'"],
  ];
  for (const [label, sql] of checks) {
    const count = Number((db.prepare(sql).get() as { c: number }).c);
    if (count !== 0) violations.push(`${label}: ${count}`);
  }
  const foreignKeys = db.prepare('PRAGMA foreign_key_check').all().length;
  if (foreignKeys !== 0) violations.push(`foreign key check: ${foreignKeys}`);
  return violations;
}

function finishReport(input: Omit<ExactMoneyEm10Report, 'checksum'>): ExactMoneyEm10Report {
  return { ...input, checksum: sha256Canonical(input) };
}

function insertReportRows(db: DatabaseSync, report: ExactMoneyEm10Report, preconditionEvidenceHash: string, actor: string, process: string, em9ActivationReportHash: string): void {
  db.prepare(`INSERT INTO exact_money_migration_reports(
    slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,actor,process
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    EXACT_MONEY_EM10_SLICE_ID, report.schemaVersionBefore, report.schemaVersionAfter, report.rowCount, report.rejectedRows,
    report.checksum, preconditionEvidenceHash, actor, process,
  );
  const insertColumn = db.prepare(`INSERT INTO exact_money_migration_column_reports(
    slice_id,table_name,column_name,target_column,scanned_count,converted_count,already_exact_count,null_preserved_count,rejected_count,source_hash,target_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const proof of report.tableProofs) {
    insertColumn.run(EXACT_MONEY_EM10_SLICE_ID, proof.table, 'legacy_compatibility_columns', 'exact_authority_columns', proof.rows, 0, proof.rows, 0, report.rejectedRows, proof.beforeHash, proof.afterHash);
  }
  db.prepare(`INSERT INTO exact_money_em10_retirement_reports(report_hash,em9_activation_report_hash,precondition_evidence_hash,retired_object_hash,actor,process)
    VALUES (?,?,?,?,?,?)`).run(report.checksum, em9ActivationReportHash, preconditionEvidenceHash, sha256Canonical(RETIRED_OBJECTS), actor, process);
  db.prepare(`UPDATE exact_money_em10_retirement_state
    SET status='retired', retired_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), precondition_evidence_hash=?, retirement_report_hash=?, actor=?, process=?
    WHERE authority_key='legacy_numeric_compatibility' AND status='dormant'`).run(preconditionEvidenceHash, report.checksum, actor, process);
}

function applyRetirement(db: DatabaseSync, preconditionEvidenceHash: string, actor: string, process: string, em9ActivationReportHash: string): ExactMoneyEm10Report {
  const beforeVersion = userVersion(db);
  const snapshots = Object.fromEntries((Object.keys(EXACT_COLUMNS) as ExactTable[]).map((table) => [
    table,
    snapshot(db, table, EXACT_COLUMNS[table], table === 'sale_documents' ? 'ref_id' : 'id'),
  ])) as Record<ExactTable, { rows: Row[]; hash: string }>;
  copyExactRows(db, snapshots);
  replaceTables(db);
  const proofs = (Object.keys(EXACT_COLUMNS) as ExactTable[]).map((table) => {
    const after = snapshot(db, table, EXACT_COLUMNS[table], table === 'sale_documents' ? 'ref_id' : 'id');
    if (after.hash !== snapshots[table].hash) throw new ExactMoneyEm10RetirementError(`EM-10 rebuilt ${table} rows do not preserve exact evidence exactly`);
    return { table, rows: after.rows.length, beforeHash: snapshots[table].hash, afterHash: after.hash };
  });
  const violations = invariantViolations(db);
  const report = finishReport({
    formatVersion: 1,
    sliceId: EXACT_MONEY_EM10_SLICE_ID,
    laneLocalSchemaVersion: EXACT_MONEY_EM10_SCHEMA_VERSION,
    schemaVersionBefore: beforeVersion,
    schemaVersionAfter: EXACT_MONEY_EM10_SCHEMA_VERSION,
    status: violations.length === 0 ? 'pass' : 'fail',
    foreignKeyCheckPassed: db.prepare('PRAGMA foreign_key_check').all().length === 0,
    rowCount: proofs.reduce((sum, proof) => sum + proof.rows, 0),
    rejectedRows: violations.length,
    retiredObjects: RETIRED_OBJECTS,
    tableProofs: proofs,
    invariantViolations: violations,
    preconditionEvidenceHash,
  });
  if (violations.length > 0) throw new ExactMoneyEm10RetirementError(`EM-10 retirement invariant violations: ${violations.join('; ')}`, report);
  insertReportRows(db, report, preconditionEvidenceHash, actor, process, em9ActivationReportHash);
  return report;
}

export function runExactMoneyEm10RetirementMigration(db: DatabaseSync, options: { actor: string; process: string; em9ActivationReportHash: string }): void {
  if (userVersion(db) !== EXACT_MONEY_EM9_SCHEMA_VERSION) throw new ExactMoneyEm10RetirementError(`EM-10 migration requires lane-local schema ${EXACT_MONEY_EM9_SCHEMA_VERSION}; current schema is ${userVersion(db)}`);
  if (!isExactMoneyAuthorityActive(db)) throw new ExactMoneyEm10RetirementError('EM-10 migration requires active EM-9 exact authority');
  validateActivationReport(db, options.em9ActivationReportHash);
  applyMigrations(db, EXACT_MONEY_EM10_SCHEMA_VERSION, {
    typeScriptMigrations: [{
      version: EXACT_MONEY_EM10_SCHEMA_VERSION,
      label: EXACT_MONEY_EM10_LABEL,
      apply: (migrationDb) => { migrationDb.exec(CONTROL_DDL); },
    }],
  });
}

export function isExactMoneyEm10RetirementComplete(db: DatabaseSync): boolean {
  if (!tableExists(db, 'exact_money_em10_retirement_state')) return false;
  const row = db.prepare("SELECT status FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as { status: string } | undefined;
  return row?.status === 'retired';
}

interface ExactMoneyEm10ExecutionOptions {
  readonly actor: string;
  readonly process: string;
  readonly preconditions?: ExactMoneyEm10PreconditionEvidence;
}

function executeExactMoneyEm10RetirementInternal(db: DatabaseSync, options: ExactMoneyEm10ExecutionOptions, control: { readonly allowInMemoryTestHandle: boolean }): ExactMoneyEm10Report {
  if (!control.allowInMemoryTestHandle) validateDurableExecutionPosture(db);
  if (userVersion(db) !== EXACT_MONEY_EM10_SCHEMA_VERSION) throw new ExactMoneyEm10RetirementError(`EM-10 retirement requires lane-local schema ${EXACT_MONEY_EM10_SCHEMA_VERSION}`);
  if (!isExactMoneyAuthorityActive(db)) throw new ExactMoneyEm10RetirementError('EM-10 retirement requires active EM-9 exact authority');
  if (isExactMoneyEm10RetirementComplete(db)) throw new ExactMoneyEm10RetirementError('EM-10 legacy compatibility is already retired');
  db.exec('PRAGMA foreign_keys = OFF');
  let report: ExactMoneyEm10Report | undefined;
  let transactionOpen = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    if (userVersion(db) !== EXACT_MONEY_EM10_SCHEMA_VERSION) throw new ExactMoneyEm10RetirementError(`EM-10 retirement requires lane-local schema ${EXACT_MONEY_EM10_SCHEMA_VERSION}`);
    if (!isExactMoneyAuthorityActive(db)) throw new ExactMoneyEm10RetirementError('EM-10 retirement requires active EM-9 exact authority');
    if (isExactMoneyEm10RetirementComplete(db)) throw new ExactMoneyEm10RetirementError('EM-10 legacy compatibility is already retired');
    const preconditionEvidenceHash = validatePreconditions(db, options.preconditions, options.actor, options.process);
    validateExactReadiness(db);
    report = applyRetirement(db, preconditionEvidenceHash, options.actor, options.process, options.preconditions?.em9ActivationReportHash ?? '0'.repeat(64));
    if (!isExactMoneyEm10RetirementComplete(db)) throw new ExactMoneyEm10RetirementError('EM-10 retirement did not commit retirement state');
    db.exec('COMMIT');
  } catch (error) {
    if (transactionOpen) db.exec('ROLLBACK');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  return report;
}

export function executeExactMoneyEm10Retirement(db: DatabaseSync, options: ExactMoneyEm10ExecutionOptions): ExactMoneyEm10Report {
  return executeExactMoneyEm10RetirementInternal(db, options, { allowInMemoryTestHandle: false });
}

export function executeExactMoneyEm10RetirementInMemoryForNodeTest(db: DatabaseSync, options: ExactMoneyEm10ExecutionOptions): ExactMoneyEm10Report {
  if (!process.env.NODE_TEST_CONTEXT) throw new ExactMoneyEm10RetirementError('EM-10 in-memory test execution path is unavailable outside node:test');
  if (mainDatabaseFile(db).length !== 0) throw new ExactMoneyEm10RetirementError('EM-10 explicit in-memory test execution path only accepts in-memory handles');
  return executeExactMoneyEm10RetirementInternal(db, options, { allowInMemoryTestHandle: true });
}

export function exactMoneyEm10RetiredObjectHash(): string {
  return sha256Canonical(RETIRED_OBJECTS);
}
