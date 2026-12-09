import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { applyMigrations } from './schema.ts';
import { countRows, exactGroupOutputHash, rowEvidenceHash, rowKey, sha256Canonical, sqliteInput, tableExists, userVersion } from './exact-money-conversion.ts';
import { EXACT_MONEY_EM6_SCHEMA_VERSION } from './exact-money-em6-migration.ts';

export const EXACT_MONEY_EM7_SCHEMA_VERSION = 902;
export const EXACT_MONEY_EM7_SLICE_ID = 'em7';

export interface ExactMoneyEm7PreconditionEvidence {
  readonly verifiedBackupId: string;
  readonly restoreDrillVerificationId: number;
  readonly semanticSnapshotHash: string;
  readonly maintenanceWindowAttestationHash: string;
  readonly stoppedProcessListHash: string;
  readonly twoProcessWriterRehearsalHash: string;
  readonly continuityProcedureHash: string;
  readonly ownerDowntimeAcceptanceHash: string;
  readonly serialIntegrationLockHash: string;
  readonly em6ReportHash: string;
}

export interface ExactMoneyEm7MigrationOptions {
  readonly actor: string;
  readonly process: string;
  readonly preconditions?: ExactMoneyEm7PreconditionEvidence;
}

export interface ExactMoneyEm7TableProof {
  readonly table: 'movements' | 'sale_documents' | 'payment_allocations' | 'cash_sessions';
  readonly sourceRows: number;
  readonly rebuiltRows: number;
  readonly sourceHash: string;
  readonly stagingHash: string;
  readonly rebuiltHash: string;
}

export interface ExactMoneyEm7Report {
  readonly formatVersion: 1;
  readonly sliceId: typeof EXACT_MONEY_EM7_SLICE_ID;
  readonly laneLocalSchemaVersion: typeof EXACT_MONEY_EM7_SCHEMA_VERSION;
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly status: 'pass' | 'fail';
  readonly foreignKeyCheckPassed: boolean;
  readonly rowCount: number;
  readonly rejectedRows: number;
  readonly tables: readonly ExactMoneyEm7TableProof[];
  readonly invariantViolations: readonly string[];
  readonly preconditionEvidenceHash: string;
  readonly checksum: string;
}

export class ExactMoneyEm7MigrationError extends Error {
  readonly report: ExactMoneyEm7Report | undefined;

  constructor(message: string, report?: ExactMoneyEm7Report) {
    super(message);
    this.name = 'ExactMoneyEm7MigrationError';
    this.report = report;
  }
}

type Row = Record<string, unknown>;
type TableName = ExactMoneyEm7TableProof['table'];

interface RebuildPlan {
  readonly movements: readonly Row[];
  readonly saleDocuments: readonly Row[];
  readonly paymentAllocations: readonly Row[];
  readonly cashSessions: readonly Row[];
  readonly proofs: readonly ExactMoneyEm7TableProof[];
}

const EVIDENCE_HASH_KEYS = [
  'semanticSnapshotHash','maintenanceWindowAttestationHash','stoppedProcessListHash','twoProcessWriterRehearsalHash',
  'continuityProcedureHash','ownerDowntimeAcceptanceHash','serialIntegrationLockHash','em6ReportHash',
] as const;

function selectRows(db: DatabaseSync, sql: string, ...params: readonly SQLInputValue[]): Row[] {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...params) as unknown as Row[];
}

function pick(row: Row, keys: readonly string[]): Row {
  const out: Row = {};
  for (const key of keys) out[key] = row[key] ?? null;
  return out;
}

function asBigint(value: unknown, label: string): bigint {
  if (typeof value !== 'bigint') throw new Error(`EM-7 staging value ${label} was not read as sqlite bigint`);
  return value;
}

function asNullableBigint(value: unknown, label: string): bigint | null {
  if (value === null) return null;
  return asBigint(value, label);
}

function exactString(value: bigint | null): string | null {
  return value === null ? null : value.toString(10);
}

function validatePreconditions(db: DatabaseSync, evidence: ExactMoneyEm7PreconditionEvidence | undefined): string {
  if (evidence === undefined) throw new Error('EM-7 D7/D8 precondition evidence is required before any destructive-schema DDL');
  for (const key of EVIDENCE_HASH_KEYS) {
    if (!/^[a-f0-9]{64}$/.test(evidence[key])) throw new Error(`EM-7 precondition evidence ${key} must be a sha256 hex artifact hash`);
  }
  const backup = db.prepare("SELECT status, authenticity_status FROM backup_inventory WHERE id=?").get(evidence.verifiedBackupId) as { status: string; authenticity_status: string } | undefined;
  if (!backup || backup.status !== 'verified' || backup.authenticity_status !== 'verified') {
    throw new Error('EM-7 D8 precondition failed: verified authentic pre-rebuild backup evidence is missing');
  }
  const drill = db.prepare("SELECT result FROM backup_verifications WHERE id=? AND backup_id=? AND verification_kind='restore_file_drill'").get(evidence.restoreDrillVerificationId, evidence.verifiedBackupId) as { result: string } | undefined;
  if (!drill || drill.result !== 'pass') throw new Error('EM-7 D8 precondition failed: passing restore-file drill evidence is missing');
  const em6 = db.prepare("SELECT report_hash, rejected_row_count, schema_version_after FROM exact_money_migration_reports WHERE slice_id='em6'").get() as { report_hash: string; rejected_row_count: number; schema_version_after: number } | undefined;
  if (!em6) throw new Error('EM-7 precondition failed: EM-6 migration report is missing');
  if (em6.schema_version_after !== EXACT_MONEY_EM6_SCHEMA_VERSION) throw new Error('EM-7 precondition failed: EM-6 report is not hash-locked at lane-local schema 901');
  if (em6.rejected_row_count !== 0) throw new Error('EM-7 precondition failed: EM-6 rejected rows require owner cleansing before rebuild');
  if (em6.report_hash !== evidence.em6ReportHash) throw new Error('EM-7 precondition failed: supplied EM-6 report hash does not match the hash-locked migration report');
  return sha256Canonical(evidence);
}

const MOVEMENT_SOURCE_KEYS = ['id','type','item_id','qty','from_loc','to_loc','ref_id','created_at','device_id','idempotency_key','unit_cost','unit_price','discount_percent','reversal_of','note','actor_id','qty_scaled','unit_cost_minor'] as const;
const SALE_SOURCE_KEYS = ['ref_id','idempotency_key','location_id','cash_session_id','total','total_paid','change_amount','actor_id','device_id','created_at','customer_id','total_tendered_minor','total_financed_minor','change_minor'] as const;
const PAYMENT_SOURCE_KEYS = ['id','sale_ref','channel_code','bank_id','amount','idempotency_key','created_at'] as const;
const CASH_SOURCE_KEYS = ['id','location_id','cashier_id','opening_float','opened_at','closed_at','expected_cash','counted_cash','difference','close_note','closed_by','device_id','open_idempotency_key','close_idempotency_key','opening_float_minor','expected_cash_minor','counted_cash_minor','difference_minor'] as const;

function validateCoverage(db: DatabaseSync): void {
  for (const [source, staging] of [
    ['movements', 'exact_money_em6_movement_staging'],
    ['sale_documents', 'exact_money_em6_sale_document_staging'],
    ['payment_allocations', 'exact_money_em6_payment_allocation_staging'],
    ['cash_sessions', 'exact_money_em6_cash_session_staging'],
  ] as const) {
    if (!tableExists(db, staging)) throw new Error(`EM-7 precondition failed: missing EM-6 staging table ${staging}`);
    if (countRows(db, source) !== countRows(db, staging)) throw new Error(`EM-7 precondition failed: EM-6 staging coverage mismatch for ${source}`);
  }
}

function hashChain(values: readonly string[]): string {
  return sha256Canonical(values);
}

function validateMovementStaging(db: DatabaseSync): { rows: Row[]; proof: ExactMoneyEm7TableProof } {
  const sourceRows = selectRows(db, 'SELECT * FROM movements ORDER BY id');
  const stagingRows = selectRows(db, 'SELECT * FROM exact_money_em6_movement_staging ORDER BY movement_id');
  const rows: Row[] = [];
  const sourceHashes: string[] = [];
  const exactHashes: string[] = [];
  for (const [index, source] of sourceRows.entries()) {
    const staging = stagingRows[index];
    if (!staging || rowKey(staging.movement_id) !== rowKey(source.id)) throw new Error(`EM-7 staging linkage mismatch for movements row ${rowKey(source.id)}`);
    const evidence = pick(source, MOVEMENT_SOURCE_KEYS);
    const sourceHash = rowEvidenceHash(evidence);
    if (sourceHash !== staging.source_row_hash) throw new Error(`EM-7 source hash mismatch for movements row ${rowKey(source.id)}`);
    const exact = {
      qty_scaled: asBigint(staging.qty_scaled, `movements.${rowKey(source.id)}.qty_scaled`),
      unit_cost_minor: asNullableBigint(staging.unit_cost_minor, `movements.${rowKey(source.id)}.unit_cost_minor`),
      unit_price_minor: asNullableBigint(staging.unit_price_minor, `movements.${rowKey(source.id)}.unit_price_minor`),
      discount_percent_scaled: asNullableBigint(staging.discount_percent_scaled, `movements.${rowKey(source.id)}.discount_percent_scaled`),
    };
    const exactHash = exactGroupOutputHash('movements', rowKey(source.id), [
      { column: 'qty', exactOutput: exactString(exact.qty_scaled) },
      { column: 'unit_cost', exactOutput: exactString(exact.unit_cost_minor) },
      { column: 'unit_price', exactOutput: exactString(exact.unit_price_minor) },
      { column: 'discount_percent', exactOutput: exactString(exact.discount_percent_scaled) },
    ]);
    if (exactHash !== staging.exact_row_hash) throw new Error(`EM-7 exact staging hash mismatch for movements row ${rowKey(source.id)}`);
    const qty = source.qty as number;
    if ((qty < 0 && exact.qty_scaled >= 0n) || (qty > 0 && exact.qty_scaled <= 0n)) throw new Error(`EM-7 exact quantity sign mismatch for movements row ${rowKey(source.id)}`);
    rows.push({ ...source, ...exact });
    sourceHashes.push(sourceHash);
    exactHashes.push(exactHash);
  }
  return { rows, proof: { table: 'movements', sourceRows: sourceRows.length, rebuiltRows: rows.length, sourceHash: hashChain(sourceHashes), stagingHash: hashChain(exactHashes), rebuiltHash: '' } };
}

function validateSaleStaging(db: DatabaseSync): { rows: Row[]; proof: ExactMoneyEm7TableProof } {
  const sourceRows = selectRows(db, 'SELECT * FROM sale_documents ORDER BY ref_id');
  const stagingRows = selectRows(db, 'SELECT * FROM exact_money_em6_sale_document_staging ORDER BY sale_ref');
  const allocationTotals = new Map<string, { monetary: bigint; financing: bigint }>();
  for (const row of selectRows(db, `SELECT sale_ref,
    SUM(CASE WHEN channel_code = 'customer_credit' THEN 0 ELSE amount_minor END) AS monetary_minor,
    SUM(CASE WHEN channel_code = 'customer_credit' THEN amount_minor ELSE 0 END) AS financing_minor
    FROM exact_money_em6_payment_allocation_staging GROUP BY sale_ref`)) {
    allocationTotals.set(row.sale_ref as string, {
      monetary: asBigint(row.monetary_minor, 'sale monetary allocation total'),
      financing: asBigint(row.financing_minor, 'sale financing allocation total'),
    });
  }
  const rows: Row[] = [];
  const sourceHashes: string[] = [];
  const exactHashes: string[] = [];
  for (const [index, source] of sourceRows.entries()) {
    const staging = stagingRows[index];
    const id = rowKey(source.ref_id);
    if (!staging || rowKey(staging.sale_ref) !== id) throw new Error(`EM-7 staging linkage mismatch for sale_documents row ${id}`);
    const sourceHash = rowEvidenceHash(pick(source, SALE_SOURCE_KEYS));
    if (sourceHash !== staging.source_row_hash) throw new Error(`EM-7 source hash mismatch for sale_documents row ${id}`);
    const totalMinor = asBigint(staging.total_minor, `sale_documents.${id}.total_minor`);
    const totalPaidMinor = asBigint(staging.total_paid_minor, `sale_documents.${id}.total_paid_minor`);
    const changeAmountMinor = asBigint(staging.change_amount_minor, `sale_documents.${id}.change_amount_minor`);
    const stagedTendered = asNullableBigint(staging.total_tendered_minor, `sale_documents.${id}.total_tendered_minor`);
    const stagedFinanced = asNullableBigint(staging.total_financed_minor, `sale_documents.${id}.total_financed_minor`);
    const stagedChange = asNullableBigint(staging.change_minor, `sale_documents.${id}.change_minor`);
    const splitCount = [stagedTendered, stagedFinanced, stagedChange].filter((value) => value !== null).length;
    if (splitCount !== 0 && splitCount !== 3) throw new Error(`EM-7 exact split facts are partial for sale_documents row ${id}`);
    const totalTenderedMinor = stagedTendered ?? totalPaidMinor;
    const changeMinor = stagedChange ?? changeAmountMinor;
    const totalFinancedMinor = stagedFinanced ?? (totalMinor + changeMinor - totalTenderedMinor);
    if (totalTenderedMinor !== totalPaidMinor || changeMinor !== changeAmountMinor) throw new Error(`EM-7 exact tender/change facts diverge from converted legacy sale facts for ${id}`);
    if (totalTenderedMinor < 0n || totalFinancedMinor < 0n || changeMinor < 0n || changeMinor > totalTenderedMinor) throw new Error(`EM-7 exact sale split bounds are invalid for ${id}`);
    if (totalTenderedMinor + totalFinancedMinor - totalMinor !== changeMinor) throw new Error(`EM-7 exact sale split equation is invalid for ${id}`);
    const allocationTotal = allocationTotals.get(id) ?? { monetary: 0n, financing: 0n };
    if (allocationTotal.monetary !== totalTenderedMinor) throw new Error(`EM-7 payment allocations do not reconcile exactly to sale monetary tender for ${id}`);
    if (allocationTotal.financing !== totalFinancedMinor) throw new Error(`EM-7 payment allocations do not reconcile exactly to sale financing for ${id}`);
    const exactHash = exactGroupOutputHash('sale_documents', id, [
      { column: 'total', exactOutput: totalMinor.toString(10) },
      { column: 'total_paid', exactOutput: totalPaidMinor.toString(10) },
      { column: 'change_amount', exactOutput: changeAmountMinor.toString(10) },
    ]);
    if (exactHash !== staging.exact_row_hash) throw new Error(`EM-7 exact staging hash mismatch for sale_documents row ${id}`);
    rows.push({ ...source, total_minor: totalMinor, total_tendered_minor: totalTenderedMinor, total_financed_minor: totalFinancedMinor, change_minor: changeMinor });
    sourceHashes.push(sourceHash);
    exactHashes.push(exactHash);
  }
  return { rows, proof: { table: 'sale_documents', sourceRows: sourceRows.length, rebuiltRows: rows.length, sourceHash: hashChain(sourceHashes), stagingHash: hashChain(exactHashes), rebuiltHash: '' } };
}

function validatePaymentStaging(db: DatabaseSync): { rows: Row[]; proof: ExactMoneyEm7TableProof } {
  const sourceRows = selectRows(db, 'SELECT * FROM payment_allocations ORDER BY id');
  const stagingRows = selectRows(db, 'SELECT * FROM exact_money_em6_payment_allocation_staging ORDER BY payment_allocation_id');
  const rows: Row[] = [];
  const sourceHashes: string[] = [];
  const exactHashes: string[] = [];
  for (const [index, source] of sourceRows.entries()) {
    const staging = stagingRows[index];
    const id = rowKey(source.id);
    if (!staging || rowKey(staging.payment_allocation_id) !== id) throw new Error(`EM-7 staging linkage mismatch for payment_allocations row ${id}`);
    const sourceHash = rowEvidenceHash(pick(source, PAYMENT_SOURCE_KEYS));
    if (sourceHash !== staging.source_row_hash) throw new Error(`EM-7 source hash mismatch for payment_allocations row ${id}`);
    const amountMinor = asBigint(staging.amount_minor, `payment_allocations.${id}.amount_minor`);
    if (amountMinor < 0n) throw new Error(`EM-7 payment allocation amount is negative for ${id}`);
    const exactHash = exactGroupOutputHash('payment_allocations', id, [{ column: 'amount', exactOutput: amountMinor.toString(10) }]);
    if (exactHash !== staging.exact_row_hash) throw new Error(`EM-7 exact staging hash mismatch for payment_allocations row ${id}`);
    rows.push({ ...source, amount_minor: amountMinor });
    sourceHashes.push(sourceHash);
    exactHashes.push(exactHash);
  }
  return { rows, proof: { table: 'payment_allocations', sourceRows: sourceRows.length, rebuiltRows: rows.length, sourceHash: hashChain(sourceHashes), stagingHash: hashChain(exactHashes), rebuiltHash: '' } };
}

function validateCashSessionStaging(db: DatabaseSync): { rows: Row[]; proof: ExactMoneyEm7TableProof } {
  const sourceRows = selectRows(db, 'SELECT * FROM cash_sessions ORDER BY id');
  const stagingRows = selectRows(db, 'SELECT * FROM exact_money_em6_cash_session_staging ORDER BY cash_session_id');
  const rows: Row[] = [];
  const sourceHashes: string[] = [];
  const exactHashes: string[] = [];
  for (const [index, source] of sourceRows.entries()) {
    const staging = stagingRows[index];
    const id = rowKey(source.id);
    if (!staging || rowKey(staging.cash_session_id) !== id) throw new Error(`EM-7 staging linkage mismatch for cash_sessions row ${id}`);
    const sourceHash = rowEvidenceHash(pick(source, CASH_SOURCE_KEYS));
    if (sourceHash !== staging.source_row_hash) throw new Error(`EM-7 source hash mismatch for cash_sessions row ${id}`);
    const exact = {
      opening_float_minor: asBigint(staging.opening_float_minor, `cash_sessions.${id}.opening_float_minor`),
      expected_cash_minor: asNullableBigint(staging.expected_cash_minor, `cash_sessions.${id}.expected_cash_minor`),
      counted_cash_minor: asNullableBigint(staging.counted_cash_minor, `cash_sessions.${id}.counted_cash_minor`),
      difference_minor: asNullableBigint(staging.difference_minor, `cash_sessions.${id}.difference_minor`),
    };
    if (source.closed_at !== null) {
      if (exact.expected_cash_minor === null || exact.counted_cash_minor === null || exact.difference_minor === null) throw new Error(`EM-7 closed cash session exact facts are incomplete for ${id}`);
      if (exact.counted_cash_minor - exact.expected_cash_minor !== exact.difference_minor) throw new Error(`EM-7 closed cash session exact reconciliation is invalid for ${id}`);
    }
    const exactHash = exactGroupOutputHash('cash_sessions', id, [
      { column: 'opening_float', exactOutput: exactString(exact.opening_float_minor) },
      { column: 'expected_cash', exactOutput: exactString(exact.expected_cash_minor) },
      { column: 'counted_cash', exactOutput: exactString(exact.counted_cash_minor) },
      { column: 'difference', exactOutput: exactString(exact.difference_minor) },
    ]);
    if (exactHash !== staging.exact_row_hash) throw new Error(`EM-7 exact staging hash mismatch for cash_sessions row ${id}`);
    rows.push({ ...source, ...exact });
    sourceHashes.push(sourceHash);
    exactHashes.push(exactHash);
  }
  return { rows, proof: { table: 'cash_sessions', sourceRows: sourceRows.length, rebuiltRows: rows.length, sourceHash: hashChain(sourceHashes), stagingHash: hashChain(exactHashes), rebuiltHash: '' } };
}

function buildRebuildPlan(db: DatabaseSync): RebuildPlan {
  validateCoverage(db);
  const movements = validateMovementStaging(db);
  const saleDocuments = validateSaleStaging(db);
  const paymentAllocations = validatePaymentStaging(db);
  const cashSessions = validateCashSessionStaging(db);
  return {
    movements: movements.rows,
    saleDocuments: saleDocuments.rows,
    paymentAllocations: paymentAllocations.rows,
    cashSessions: cashSessions.rows,
    proofs: [movements.proof, saleDocuments.proof, paymentAllocations.proof, cashSessions.proof],
  };
}

function insertMany(db: DatabaseSync, sql: string, rows: readonly unknown[][]): void {
  const statement = db.prepare(sql);
  for (const row of rows) statement.run(...row.map((value) => sqliteInput(value)));
}

const REBUILD_DDL = `
CREATE TABLE cash_sessions_em7_new (
  id INTEGER PRIMARY KEY,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cashier_id TEXT NOT NULL,
  opening_float REAL NOT NULL CHECK (opening_float >= 0),
  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  closed_at TEXT,
  expected_cash REAL,
  counted_cash REAL,
  difference REAL,
  close_note TEXT,
  closed_by TEXT,
  device_id TEXT NOT NULL,
  open_idempotency_key TEXT NOT NULL UNIQUE,
  close_idempotency_key TEXT UNIQUE,
  opening_float_minor INTEGER NOT NULL CHECK (opening_float_minor >= 0),
  expected_cash_minor INTEGER CHECK (expected_cash_minor IS NULL OR expected_cash_minor >= 0),
  counted_cash_minor INTEGER CHECK (counted_cash_minor IS NULL OR counted_cash_minor >= 0),
  difference_minor INTEGER
);
CREATE TABLE sale_documents_em7_new (
  ref_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  total REAL NOT NULL CHECK (total >= 0),
  total_paid REAL NOT NULL CHECK (total_paid >= 0),
  change_amount REAL NOT NULL CHECK (change_amount >= 0),
  actor_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  customer_id TEXT REFERENCES customers(id),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  total_tendered_minor INTEGER NOT NULL CHECK (total_tendered_minor >= 0),
  total_financed_minor INTEGER NOT NULL CHECK (total_financed_minor >= 0),
  change_minor INTEGER NOT NULL CHECK (change_minor >= 0),
  CHECK (total_tendered_minor + total_financed_minor - total_minor = change_minor),
  CHECK (change_minor <= total_tendered_minor)
);
CREATE TABLE payment_allocations_em7_new (
  id INTEGER PRIMARY KEY,
  sale_ref TEXT NOT NULL REFERENCES sale_documents(ref_id),
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  amount REAL NOT NULL CHECK (amount >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0)
);
CREATE TABLE movements_em7_new (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('sale', 'purchase', 'transfer', 'adjust', 'bundle_out', 'reversal')),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty REAL NOT NULL CHECK (qty <> 0),
  from_loc INTEGER REFERENCES locations(id),
  to_loc INTEGER REFERENCES locations(id),
  ref_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  unit_cost REAL CHECK (unit_cost IS NULL OR unit_cost >= 0),
  unit_price REAL CHECK (unit_price IS NULL OR unit_price >= 0),
  discount_percent REAL CHECK (discount_percent IS NULL OR (discount_percent >= 0 AND discount_percent <= 100)),
  reversal_of INTEGER REFERENCES movements(id),
  note TEXT,
  actor_id TEXT NOT NULL DEFAULT 'unknown',
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled <> 0),
  unit_cost_minor INTEGER CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0),
  unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor >= 0),
  discount_percent_scaled INTEGER CHECK (discount_percent_scaled IS NULL OR (discount_percent_scaled >= 0 AND discount_percent_scaled <= 100000000)),
  CHECK ((qty < 0 AND qty_scaled < 0) OR (qty > 0 AND qty_scaled > 0)),
  CHECK (
    (type = 'sale' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'purchase' AND qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL) OR
    (type = 'transfer' AND from_loc IS NOT NULL AND to_loc IS NOT NULL AND from_loc <> to_loc) OR
    (type = 'adjust' AND ((qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL))) OR
    (type = 'bundle_out' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'reversal' AND reversal_of IS NOT NULL AND ((qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL)))
  )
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
  OR NEW.expected_cash IS NULL
  OR NEW.counted_cash IS NULL
  OR NEW.difference IS NULL
  OR NEW.expected_cash_minor IS NULL
  OR NEW.counted_cash_minor IS NULL
  OR NEW.difference_minor IS NULL
  OR NEW.closed_by IS NULL
  OR OLD.location_id <> NEW.location_id
  OR OLD.cashier_id <> NEW.cashier_id
  OR OLD.opening_float <> NEW.opening_float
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
CREATE VIEW movement_stock AS SELECT item_id, location_id, SUM(qty) AS qty FROM (
  SELECT item_id, from_loc AS location_id, qty FROM movements WHERE qty < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty FROM movements WHERE qty > 0
) AS movement_deltas GROUP BY item_id, location_id;
CREATE VIEW movement_stock_exact AS SELECT item_id, location_id, SUM(qty_scaled) AS qty_scaled FROM (
  SELECT item_id, from_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled > 0
) AS exact_movement_deltas GROUP BY item_id, location_id;
`;

function rebuiltRowHash(row: Row, keys: readonly string[]): string {
  return rowEvidenceHash(pick(row, keys));
}

function rebuildTables(db: DatabaseSync, plan: RebuildPlan): ExactMoneyEm7TableProof[] {
  db.exec('DROP VIEW IF EXISTS movement_stock_exact');
  db.exec('DROP VIEW IF EXISTS movement_stock');
  db.exec(REBUILD_DDL);

  insertMany(db, `INSERT INTO cash_sessions_em7_new(
    id,location_id,cashier_id,opening_float,opened_at,closed_at,expected_cash,counted_cash,difference,close_note,closed_by,device_id,open_idempotency_key,close_idempotency_key,
    opening_float_minor,expected_cash_minor,counted_cash_minor,difference_minor
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, plan.cashSessions.map((row) => [
    row.id,row.location_id,row.cashier_id,row.opening_float,row.opened_at,row.closed_at,row.expected_cash,row.counted_cash,row.difference,row.close_note,row.closed_by,row.device_id,row.open_idempotency_key,row.close_idempotency_key,
    row.opening_float_minor,row.expected_cash_minor,row.counted_cash_minor,row.difference_minor,
  ]));
  insertMany(db, `INSERT INTO sale_documents_em7_new(
    ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at,customer_id,total_minor,total_tendered_minor,total_financed_minor,change_minor
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, plan.saleDocuments.map((row) => [
    row.ref_id,row.idempotency_key,row.location_id,row.cash_session_id,row.total,row.total_paid,row.change_amount,row.actor_id,row.device_id,row.created_at,row.customer_id ?? null,row.total_minor,row.total_tendered_minor,row.total_financed_minor,row.change_minor,
  ]));
  insertMany(db, `INSERT INTO payment_allocations_em7_new(
    id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at,amount_minor
  ) VALUES (?,?,?,?,?,?,?,?)`, plan.paymentAllocations.map((row) => [
    row.id,row.sale_ref,row.channel_code,row.bank_id ?? null,row.amount,row.idempotency_key,row.created_at,row.amount_minor,
  ]));
  insertMany(db, `INSERT INTO movements_em7_new(
    id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor,unit_price_minor,discount_percent_scaled
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, plan.movements.map((row) => [
    row.id,row.type,row.item_id,row.qty,row.from_loc ?? null,row.to_loc ?? null,row.ref_id ?? null,row.created_at,row.device_id,row.idempotency_key,row.unit_cost ?? null,row.unit_price ?? null,row.discount_percent ?? null,row.reversal_of ?? null,row.note ?? null,row.actor_id,row.qty_scaled,row.unit_cost_minor ?? null,row.unit_price_minor ?? null,row.discount_percent_scaled ?? null,
  ]));

  db.exec('DROP TABLE payment_allocations');
  db.exec('DROP TABLE sale_documents');
  db.exec('DROP TABLE movements');
  db.exec('DROP TABLE cash_sessions');
  db.exec(REBUILD_DDL.replaceAll('_em7_new', ''));
  db.exec('INSERT INTO cash_sessions SELECT * FROM cash_sessions_em7_new');
  db.exec('INSERT INTO sale_documents SELECT * FROM sale_documents_em7_new');
  db.exec('INSERT INTO payment_allocations SELECT * FROM payment_allocations_em7_new');
  db.exec('INSERT INTO movements SELECT * FROM movements_em7_new');
  db.exec('DROP TABLE movements_em7_new');
  db.exec('DROP TABLE payment_allocations_em7_new');
  db.exec('DROP TABLE sale_documents_em7_new');
  db.exec('DROP TABLE cash_sessions_em7_new');
  db.exec(OBJECT_DDL);

  const movementKeys = [...MOVEMENT_SOURCE_KEYS, 'unit_price_minor', 'discount_percent_scaled'] as const;
  const saleKeys = ['ref_id','idempotency_key','location_id','cash_session_id','total','total_paid','change_amount','actor_id','device_id','created_at','customer_id','total_minor','total_tendered_minor','total_financed_minor','change_minor'] as const;
  const paymentKeys = [...PAYMENT_SOURCE_KEYS, 'amount_minor'] as const;
  const cashKeys = CASH_SOURCE_KEYS;
  const rebuiltHashes = {
    movements: hashChain(selectRows(db, 'SELECT * FROM movements ORDER BY id').map((row) => rebuiltRowHash(row, movementKeys))),
    sale_documents: hashChain(selectRows(db, 'SELECT * FROM sale_documents ORDER BY ref_id').map((row) => rebuiltRowHash(row, saleKeys))),
    payment_allocations: hashChain(selectRows(db, 'SELECT * FROM payment_allocations ORDER BY id').map((row) => rebuiltRowHash(row, paymentKeys))),
    cash_sessions: hashChain(selectRows(db, 'SELECT * FROM cash_sessions ORDER BY id').map((row) => rebuiltRowHash(row, cashKeys))),
  } as Record<TableName, string>;
  const plannedHashes = {
    movements: hashChain(plan.movements.map((row) => rebuiltRowHash(row, movementKeys))),
    sale_documents: hashChain(plan.saleDocuments.map((row) => rebuiltRowHash(row, saleKeys))),
    payment_allocations: hashChain(plan.paymentAllocations.map((row) => rebuiltRowHash(row, paymentKeys))),
    cash_sessions: hashChain(plan.cashSessions.map((row) => rebuiltRowHash(row, cashKeys))),
  } as Record<TableName, string>;
  for (const table of ['movements', 'sale_documents', 'payment_allocations', 'cash_sessions'] as const) {
    if (rebuiltHashes[table] !== plannedHashes[table]) throw new Error(`EM-7 rebuilt ${table} rows do not preserve the validated staging evidence exactly`);
  }
  return plan.proofs.map((proof) => ({ ...proof, rebuiltHash: rebuiltHashes[proof.table] }));
}


function minorSum(rows: readonly Row[], column: string): bigint {
  let sum = 0n;
  for (const row of rows) sum += asBigint(row[column], column);
  return sum;
}

function expectedExactDrawerCash(db: DatabaseSync, sessionId: unknown): bigint {
  const session = selectRows(db, 'SELECT opening_float_minor FROM cash_sessions WHERE id=?', sqliteInput(sessionId))[0];
  if (!session) throw new Error('EM-7 drawer session missing during reconciliation');
  const opening = asBigint(session.opening_float_minor, 'cash session opening_float_minor');
  const cashTender = minorSum(selectRows(db, `
    SELECT pa.amount_minor
    FROM payment_allocations pa
    JOIN sale_documents sd ON sd.ref_id = pa.sale_ref
    LEFT JOIN fraud_sale_payment_evidence exact_evidence ON exact_evidence.allocation_id = pa.id
    WHERE sd.cash_session_id = ? AND (
      (exact_evidence.allocation_id IS NOT NULL AND exact_evidence.posted_affects_cash_drawer = 1)
      OR (exact_evidence.allocation_id IS NULL AND pa.channel_code IN (SELECT code FROM payment_channels WHERE affects_cash_drawer = 1))
    )
  `, sqliteInput(sessionId)), 'amount_minor');
  const saleChange = minorSum(selectRows(db, 'SELECT change_minor FROM sale_documents WHERE cash_session_id=?', sqliteInput(sessionId)), 'change_minor');
  const receivablePayment = minorSum(selectRows(db, `
    SELECT (CASE WHEN t.custody = 'cash_drawer' THEN t.gross_minor ELSE 0 END - t.change_minor) AS minor
    FROM receivable_payment_tenders t
    JOIN receivable_payment_documents pd ON pd.id = t.payment_document_id
    WHERE pd.cash_session_id = ? AND pd.collection_context = 'counter' AND pd.document_kind = 'payment'
  `, sqliteInput(sessionId)), 'minor');
  const receivableReversal = minorSum(selectRows(db, `
    SELECT (CASE WHEN original_tender.custody = 'cash_drawer' THEN original_tender.gross_minor ELSE 0 END - original_tender.change_minor) AS minor
    FROM receivable_payment_documents reversal_doc
    JOIN receivable_payment_documents original_doc ON original_doc.id = reversal_doc.reversal_of_payment_id
    JOIN receivable_payment_tenders original_tender ON original_tender.payment_document_id = original_doc.id
    WHERE reversal_doc.cash_session_id = ? AND reversal_doc.collection_context = 'counter' AND reversal_doc.document_kind = 'reversal'
  `, sqliteInput(sessionId)), 'minor');
  const refund = minorSum(selectRows(db, "SELECT amount_minor AS minor FROM refund_allocations WHERE cash_session_id = ? AND settlement_kind = 'drawer_cash_out'", sqliteInput(sessionId)), 'minor');
  const returnReversal = minorSum(selectRows(db, `
    SELECT ra.amount_minor AS minor FROM sales_return_reversals rr
    JOIN refund_allocations ra ON ra.return_id = rr.return_id
    WHERE rr.cash_session_id = ? AND ra.settlement_kind = 'drawer_cash_out'
  `, sqliteInput(sessionId)), 'minor');
  return opening + cashTender - saleChange + receivablePayment - receivableReversal - refund + returnReversal;
}

function invariantViolations(db: DatabaseSync): string[] {
  const violations: string[] = [];
  const checks: readonly [string, string][] = [
    ['exact sale formula', 'SELECT COUNT(*) c FROM sale_documents WHERE total_tendered_minor + total_financed_minor - total_minor <> change_minor'],
    ['payment allocation reconciliation', `SELECT COUNT(*) c FROM (SELECT sd.ref_id FROM sale_documents sd LEFT JOIN payment_allocations pa ON pa.sale_ref=sd.ref_id GROUP BY sd.ref_id HAVING COALESCE(SUM(CASE WHEN pa.channel_code='customer_credit' THEN 0 ELSE pa.amount_minor END),0) <> sd.total_tendered_minor OR COALESCE(SUM(CASE WHEN pa.channel_code='customer_credit' THEN pa.amount_minor ELSE 0 END),0) <> sd.total_financed_minor)`],
    ['closed cash exact reconciliation', 'SELECT COUNT(*) c FROM cash_sessions WHERE closed_at IS NOT NULL AND counted_cash_minor - expected_cash_minor <> difference_minor'],
    ['null exact movement quantity', 'SELECT COUNT(*) c FROM movements WHERE qty_scaled IS NULL'],
    ['fraud movement lineage', 'SELECT COUNT(*) c FROM fraud_sale_line_evidence f LEFT JOIN movements m ON m.id=f.movement_id WHERE m.id IS NULL'],
    ['fraud payment lineage', 'SELECT COUNT(*) c FROM fraud_sale_payment_evidence f LEFT JOIN payment_allocations p ON p.id=f.allocation_id WHERE p.id IS NULL'],
    ['sales return movement lineage', 'SELECT COUNT(*) c FROM sales_return_lines l LEFT JOIN movements m ON m.id=l.original_movement_id WHERE m.id IS NULL'],
    ['inventory adjustment movement lineage', 'SELECT COUNT(*) c FROM inventory_adjustments a LEFT JOIN movements m ON m.id=a.movement_id WHERE m.id IS NULL'],
  ];
  for (const [label, sql] of checks) {
    const count = Number((db.prepare(sql).get() as { c: number }).c);
    if (count !== 0) violations.push(`${label}: ${count}`);
  }
  for (const session of selectRows(db, 'SELECT id, expected_cash_minor FROM cash_sessions WHERE closed_at IS NOT NULL ORDER BY id')) {
    const expected = asBigint(session.expected_cash_minor, `cash_sessions.${rowKey(session.id)}.expected_cash_minor`);
    const derived = expectedExactDrawerCash(db, session.id);
    if (expected !== derived) violations.push(`cash session exact expected drawer reconciliation ${rowKey(session.id)}: stored=${expected.toString(10)} derived=${derived.toString(10)}`);
  }
  const foreignKeyRows = db.prepare('PRAGMA foreign_key_check').all().length;
  if (foreignKeyRows !== 0) violations.push(`foreign key check: ${foreignKeyRows}`);
  return violations;
}

function finishReport(input: Omit<ExactMoneyEm7Report, 'checksum'>): ExactMoneyEm7Report {
  return { ...input, checksum: sha256Canonical(input) };
}

function insertReportRows(db: DatabaseSync, report: ExactMoneyEm7Report, preconditionEvidenceHash: string, actor: string, process: string): void {
  db.prepare(`INSERT INTO exact_money_migration_reports(
    slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,actor,process
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    EXACT_MONEY_EM7_SLICE_ID, report.schemaVersionBefore, report.schemaVersionAfter, report.rowCount, report.rejectedRows,
    report.checksum, preconditionEvidenceHash, actor, process,
  );
  const insertColumn = db.prepare(`INSERT INTO exact_money_migration_column_reports(
    slice_id,table_name,column_name,target_column,scanned_count,converted_count,already_exact_count,null_preserved_count,rejected_count,source_hash,target_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const columns: Record<TableName, readonly [string, string][]> = {
    movements: [['qty','qty_scaled'],['unit_cost','unit_cost_minor'],['unit_price','unit_price_minor'],['discount_percent','discount_percent_scaled']],
    sale_documents: [['total','total_minor'],['total_paid','total_tendered_minor'],['change_amount','change_minor']],
    payment_allocations: [['amount','amount_minor']],
    cash_sessions: [['opening_float','opening_float_minor'],['expected_cash','expected_cash_minor'],['counted_cash','counted_cash_minor'],['difference','difference_minor']],
  };
  for (const proof of report.tables) {
    for (const [column, target] of columns[proof.table]) {
      insertColumn.run(EXACT_MONEY_EM7_SLICE_ID, proof.table, column, target, proof.sourceRows, proof.rebuiltRows, 0, 0, report.rejectedRows, proof.sourceHash, proof.rebuiltHash);
    }
  }
}

function applyEm7(db: DatabaseSync, plan: RebuildPlan, before: number, preconditionEvidenceHash: string, actor: string, process: string): ExactMoneyEm7Report {
  const proofs = rebuildTables(db, plan);
  const violations = invariantViolations(db);
  const rowCount = proofs.reduce((sum, proof) => sum + proof.rebuiltRows, 0);
  const report = finishReport({
    formatVersion: 1,
    sliceId: EXACT_MONEY_EM7_SLICE_ID,
    laneLocalSchemaVersion: EXACT_MONEY_EM7_SCHEMA_VERSION,
    schemaVersionBefore: before,
    schemaVersionAfter: EXACT_MONEY_EM7_SCHEMA_VERSION,
    status: violations.length === 0 ? 'pass' : 'fail',
    foreignKeyCheckPassed: db.prepare('PRAGMA foreign_key_check').all().length === 0,
    rowCount,
    rejectedRows: violations.length,
    tables: proofs,
    invariantViolations: violations,
    preconditionEvidenceHash,
  });
  if (violations.length > 0) throw new ExactMoneyEm7MigrationError(`EM-7 rebuild invariant violations: ${violations.join('; ')}`, report);
  insertReportRows(db, report, preconditionEvidenceHash, actor, process);
  return report;
}

export function runExactMoneyEm7Migration(db: DatabaseSync, options: ExactMoneyEm7MigrationOptions): ExactMoneyEm7Report {
  const before = userVersion(db);
  if (before !== EXACT_MONEY_EM6_SCHEMA_VERSION) throw new ExactMoneyEm7MigrationError(`EM-7 requires hash-locked EM-6 lane-local schema ${EXACT_MONEY_EM6_SCHEMA_VERSION}; current schema is ${before}`);
  const preconditionEvidenceHash = validatePreconditions(db, options.preconditions);
  const plan = buildRebuildPlan(db);
  let migrationReport: ExactMoneyEm7Report | undefined;
  applyMigrations(db, EXACT_MONEY_EM7_SCHEMA_VERSION, {
    typeScriptMigrations: [{
      version: EXACT_MONEY_EM7_SCHEMA_VERSION,
      label: 'v902-exact-money-em7-lane-local',
      apply: (migrationDb) => {
        migrationReport = applyEm7(migrationDb, plan, before, preconditionEvidenceHash, options.actor, options.process);
      },
    }],
  });
  if (migrationReport === undefined) throw new ExactMoneyEm7MigrationError('EM-7 migration committed without producing report evidence');
  const durable = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string } | undefined;
  if (!durable || durable.report_hash !== migrationReport.checksum) throw new ExactMoneyEm7MigrationError('EM-7 durable report evidence does not match the committed migration report');
  return migrationReport;
}
