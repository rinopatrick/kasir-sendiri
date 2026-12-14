import type { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from './schema.ts';
import { sha256Canonical, tableExists } from './exact-money-conversion.ts';
import { validateExactMoneyCanonicalPreconditions, type ExactMoneyCanonicalEvidence, type ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';
import { EXACT_MONEY_EM8_SCHEMA_VERSION } from './exact-money-credit-policy-migration.ts';
import { EXACT_MONEY_DRILL_EVIDENCE_BUNDLE_KIND, validateExactMoneyDrillEvidenceBundle } from '../drill/exact-money-evidence.ts';

export const EXACT_MONEY_EM9_SCHEMA_VERSION = 904;
export const EXACT_MONEY_EM9_LABEL = 'v904-exact-money-em9-lane-local';
export const EXACT_MONEY_EM9_AUTHORITY_KEY = 'operational_exact_money';

export interface ExactMoneyEm9PreconditionEvidence extends ExactMoneyCanonicalEvidence<ExactMoneyCoreExecutionArtifacts> {
  readonly em8ReportHash: string;
}

export interface ExactMoneyEm9ActivationReport {
  readonly formatVersion: 1;
  readonly sliceId: 'em9';
  readonly laneLocalSchemaVersion: typeof EXACT_MONEY_EM9_SCHEMA_VERSION;
  readonly status: 'active';
  readonly writerMatrixHash: string;
  readonly preconditionEvidenceHash: string;
  readonly em8ReportHash: string;
  readonly checksum: string;
}

export class ExactMoneyEm9CutoverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExactMoneyEm9CutoverError';
  }
}


const WRITER_MATRIX = Object.freeze([
  'movements.qty_scaled',
  'movements.unit_cost_minor',
  'movements.unit_price_minor',
  'movements.discount_percent_scaled',
  'sale_documents.total_minor',
  'sale_documents.total_tendered_minor',
  'sale_documents.total_financed_minor',
  'sale_documents.change_minor',
  'payment_allocations.amount_minor',
  'cash_sessions.opening_float_minor',
  'cash_sessions.expected_cash_minor',
  'cash_sessions.counted_cash_minor',
  'cash_sessions.difference_minor',
  'receivable_reminder_outbox_items.amount_minor',
  'items.price_minor',
]);

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function finishReport(input: Omit<ExactMoneyEm9ActivationReport, 'checksum'>): ExactMoneyEm9ActivationReport {
  return { ...input, checksum: sha256Canonical(input) };
}

function count(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { c: number }).c);
}

function validateEm8Report(db: DatabaseSync, em8ReportHash: string): void {
  const row = db.prepare("SELECT report_hash, rejected_row_count, schema_version_after FROM exact_money_migration_reports WHERE slice_id='em8'").get() as
    { report_hash: string; rejected_row_count: number; schema_version_after: number } | undefined;
  if (!row) throw new ExactMoneyEm9CutoverError('EM-9 activation precondition failed: EM-8 report is missing');
  if (row.schema_version_after !== EXACT_MONEY_EM8_SCHEMA_VERSION) throw new ExactMoneyEm9CutoverError('EM-9 activation precondition failed: EM-8 report is not locked at lane-local schema 903');
  if (row.rejected_row_count !== 0) throw new ExactMoneyEm9CutoverError('EM-9 activation precondition failed: EM-8 invariant violations require owner resolution');
  if (row.report_hash !== em8ReportHash) throw new ExactMoneyEm9CutoverError('EM-9 activation precondition failed: supplied EM-8 report hash does not match durable evidence');
}

function validateExactStorageReadiness(db: DatabaseSync): void {
  const checks: Array<[string, string]> = [
    ['movement quantity exact evidence incomplete', 'SELECT COUNT(*) c FROM movements WHERE qty_scaled IS NULL'],
    ['sale exact evidence incomplete', 'SELECT COUNT(*) c FROM sale_documents WHERE total_minor IS NULL OR total_tendered_minor IS NULL OR total_financed_minor IS NULL OR change_minor IS NULL'],
    ['payment allocation exact evidence incomplete', 'SELECT COUNT(*) c FROM payment_allocations WHERE amount_minor IS NULL'],
    ['cash session opening exact evidence incomplete', 'SELECT COUNT(*) c FROM cash_sessions WHERE opening_float_minor IS NULL'],
    ['closed cash session exact evidence incomplete', 'SELECT COUNT(*) c FROM cash_sessions WHERE closed_at IS NOT NULL AND (expected_cash_minor IS NULL OR counted_cash_minor IS NULL OR difference_minor IS NULL)'],
    ['item price exact evidence incomplete', 'SELECT COUNT(*) c FROM items WHERE price_minor IS NULL'],
    ['reminder outbox exact evidence incomplete', 'SELECT COUNT(*) c FROM receivable_reminder_outbox_items WHERE amount_minor IS NULL'],
  ];
  const failures = checks.map(([label, sql]) => [label, count(db, sql)] as const).filter(([, rows]) => rows !== 0);
  if (failures.length > 0) throw new ExactMoneyEm9CutoverError(`EM-9 exact storage readiness failed: ${failures.map(([label, rows]) => `${label}=${rows}`).join('; ')}`);
  const saleFormula = count(db, 'SELECT COUNT(*) c FROM sale_documents WHERE total_tendered_minor + total_financed_minor - total_minor <> change_minor OR change_minor > total_tendered_minor');
  if (saleFormula !== 0) throw new ExactMoneyEm9CutoverError(`EM-9 exact sale formula violations=${saleFormula}`);
}

function validateActivationPreconditions(db: DatabaseSync, evidence: ExactMoneyEm9PreconditionEvidence | undefined, actor: string, process: string): string {
  if (evidence === undefined) throw new ExactMoneyEm9CutoverError('EM-9 D7/D8 precondition evidence is required before exact authority activation');
  validateEm8Report(db, evidence.em8ReportHash);
  validateExactStorageReadiness(db);
  try {
    return validateExactMoneyCanonicalPreconditions(db, {
      slice: 'EM-9', actor, process, schemaVersion: EXACT_MONEY_EM9_SCHEMA_VERSION, predecessorReportHash: evidence.em8ReportHash, evidence,
      consumeArtifact: true,
      extraArtifactKinds: { drillEvidenceBundle: EXACT_MONEY_DRILL_EVIDENCE_BUNDLE_KIND },
      extraArtifactValidators: { drillEvidenceBundle: validateExactMoneyDrillEvidenceBundle },
    });
  } catch (error) {
    throw new ExactMoneyEm9CutoverError(error instanceof Error ? error.message : 'EM-9 canonical precondition evidence is invalid');
  }
}

const CUTOVER_DDL = `
CREATE TABLE exact_money_cutover_states (
  authority_key TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('dormant','active')),
  activated_at TEXT,
  precondition_evidence_hash TEXT CHECK (precondition_evidence_hash IS NULL OR length(precondition_evidence_hash) = 64),
  activation_report_hash TEXT CHECK (activation_report_hash IS NULL OR length(activation_report_hash) = 64),
  actor TEXT,
  process TEXT,
  CHECK (
    (status = 'dormant' AND activated_at IS NULL AND precondition_evidence_hash IS NULL AND activation_report_hash IS NULL)
    OR (status = 'active' AND activated_at IS NOT NULL AND precondition_evidence_hash IS NOT NULL AND activation_report_hash IS NOT NULL)
  )
);
CREATE TABLE exact_money_em9_activation_reports (
  id INTEGER PRIMARY KEY,
  report_hash TEXT NOT NULL UNIQUE CHECK (length(report_hash) = 64),
  em8_report_hash TEXT NOT NULL CHECK (length(em8_report_hash) = 64),
  writer_matrix_hash TEXT NOT NULL CHECK (length(writer_matrix_hash) = 64),
  precondition_evidence_hash TEXT NOT NULL CHECK (length(precondition_evidence_hash) = 64),
  actor TEXT NOT NULL,
  process TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER exact_money_em9_activation_reports_no_update BEFORE UPDATE ON exact_money_em9_activation_reports BEGIN
  SELECT RAISE(ABORT, 'EM-9 activation reports immutable');
END;
CREATE TRIGGER exact_money_em9_activation_reports_no_delete BEFORE DELETE ON exact_money_em9_activation_reports BEGIN
  SELECT RAISE(ABORT, 'EM-9 activation reports immutable');
END;
INSERT INTO exact_money_cutover_states(authority_key,status) VALUES ('operational_exact_money','dormant');
`;

export function runExactMoneyEm9CutoverMigration(db: DatabaseSync, options: { actor: string; process: string; em8ReportHash: string }): void {
  if (userVersion(db) !== EXACT_MONEY_EM8_SCHEMA_VERSION) throw new ExactMoneyEm9CutoverError(`EM-9 cutover migration requires lane-local schema ${EXACT_MONEY_EM8_SCHEMA_VERSION}; current schema is ${userVersion(db)}`);
  validateEm8Report(db, options.em8ReportHash);
  applyMigrations(db, EXACT_MONEY_EM9_SCHEMA_VERSION, {
    typeScriptMigrations: [{
      version: EXACT_MONEY_EM9_SCHEMA_VERSION,
      label: EXACT_MONEY_EM9_LABEL,
      apply: (migrationDb) => { migrationDb.exec(CUTOVER_DDL); },
    }],
  });
}

export function isExactMoneyAuthorityActive(db: DatabaseSync): boolean {
  if (!tableExists(db, 'exact_money_cutover_states')) return false;
  const row = db.prepare('SELECT status FROM exact_money_cutover_states WHERE authority_key=?').get(EXACT_MONEY_EM9_AUTHORITY_KEY) as { status: string } | undefined;
  return row?.status === 'active';
}

export function activateExactMoneyAuthority(db: DatabaseSync, options: {
  actor: string;
  process: string;
  preconditions?: ExactMoneyEm9PreconditionEvidence;
}): ExactMoneyEm9ActivationReport {
  if (userVersion(db) !== EXACT_MONEY_EM9_SCHEMA_VERSION) throw new ExactMoneyEm9CutoverError(`EM-9 activation requires lane-local cutover schema ${EXACT_MONEY_EM9_SCHEMA_VERSION}`);
  if (!tableExists(db, 'exact_money_cutover_states')) throw new ExactMoneyEm9CutoverError('EM-9 cutover state table missing');
  if (isExactMoneyAuthorityActive(db)) throw new ExactMoneyEm9CutoverError('EM-9 exact authority is already active');
  let activationReport: ExactMoneyEm9ActivationReport | undefined;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (userVersion(db) !== EXACT_MONEY_EM9_SCHEMA_VERSION) throw new ExactMoneyEm9CutoverError(`EM-9 activation requires lane-local cutover schema ${EXACT_MONEY_EM9_SCHEMA_VERSION}`);
    if (!tableExists(db, 'exact_money_cutover_states')) throw new ExactMoneyEm9CutoverError('EM-9 cutover state table missing');
    if (isExactMoneyAuthorityActive(db)) throw new ExactMoneyEm9CutoverError('EM-9 exact authority is already active');
    const preconditionEvidenceHash = validateActivationPreconditions(db, options.preconditions, options.actor, options.process);
    const writerMatrixHash = sha256Canonical(WRITER_MATRIX);
    const em8ReportHash = options.preconditions?.em8ReportHash ?? '0'.repeat(64);
    const report = finishReport({
      formatVersion: 1,
      sliceId: 'em9',
      laneLocalSchemaVersion: EXACT_MONEY_EM9_SCHEMA_VERSION,
      status: 'active',
      writerMatrixHash,
      preconditionEvidenceHash,
      em8ReportHash,
    });
    db.prepare(`INSERT INTO exact_money_em9_activation_reports(report_hash,em8_report_hash,writer_matrix_hash,precondition_evidence_hash,actor,process)
      VALUES (?,?,?,?,?,?)`).run(report.checksum, report.em8ReportHash, writerMatrixHash, preconditionEvidenceHash, options.actor, options.process);
    db.prepare(`UPDATE exact_money_cutover_states
      SET status='active', activated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), precondition_evidence_hash=?, activation_report_hash=?, actor=?, process=?
      WHERE authority_key=? AND status='dormant'`).run(preconditionEvidenceHash, report.checksum, options.actor, options.process, EXACT_MONEY_EM9_AUTHORITY_KEY);
    if (!isExactMoneyAuthorityActive(db)) throw new ExactMoneyEm9CutoverError('EM-9 activation did not commit exact authority state');
    db.exec('COMMIT');
    activationReport = report;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  if (activationReport === undefined) throw new ExactMoneyEm9CutoverError('EM-9 activation committed without producing report evidence');
  return activationReport;
}
