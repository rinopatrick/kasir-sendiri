import { createHash } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { applyMigrations } from './schema.ts';
import { rowEvidenceHash, sha256Canonical, tableExists, userVersion } from './exact-money-conversion.ts';
import { EXACT_MONEY_EM7_SCHEMA_VERSION } from './exact-money-em7-migration.ts';
import { validateExactMoneyCanonicalPreconditions, type ExactMoneyCanonicalEvidence, type ExactMoneyCoreExecutionArtifacts } from './exact-money-em8-precondition-artifacts.ts';
import type { ExactMoneyArtifactReference } from './exact-money-precondition-artifacts.ts';
import { EXACT_MONEY_PAYLOAD_VERSION, canonicalJson } from '../lib/canonical-json.ts';
import { assertSqliteInt64Range } from '../lib/sqlite-bigint.ts';
import { assertCanonicalApprovalPayload } from '../identity/approvals.ts';

export const EXACT_MONEY_EM8_SCHEMA_VERSION = 903;
export const EXACT_MONEY_EM8_SLICE_ID = 'em8';

export interface ExactMoneyEm8PreconditionEvidence extends ExactMoneyCanonicalEvidence<ExactMoneyCoreExecutionArtifacts & {
  readonly activePolicyRulesExport?: ExactMoneyArtifactReference;
  readonly pendingApprovalsExport?: ExactMoneyArtifactReference;
  readonly customerCreditExportReview?: ExactMoneyArtifactReference;
  readonly customerCreditDigitPreservationCertification?: ExactMoneyArtifactReference;
}> {
  readonly em7ReportHash: string;
}

export interface ExactMoneyEm8PolicyMapping {
  readonly ruleId: string;
  readonly legacyText: string;
  readonly legacyInterpretation: string;
  readonly exactMinorValue: string;
  readonly actor: string;
  readonly evidenceHash: string;
  readonly approvalReference: string;
}

export interface ExactMoneyEm8ApprovalTransition {
  readonly approvalId: string;
  readonly disposition: 'expire' | 'reissue';
  readonly certificationHash: string;
  readonly reissue?: {
    readonly payload: Record<string, unknown>;
    readonly summary?: Record<string, unknown>;
    readonly reason: string;
    readonly expiresAt: string;
  };
}

export interface ExactMoneyEm8MigrationOptions {
  readonly actor: string;
  readonly process: string;
  readonly preconditions?: ExactMoneyEm8PreconditionEvidence;
  readonly policyMappings: readonly ExactMoneyEm8PolicyMapping[];
  readonly approvalTransitions?: readonly ExactMoneyEm8ApprovalTransition[];
}

export interface ExactMoneyEm8TableProof {
  readonly table: 'customer_credit_global_policy' | 'customer_credit_tier_policies' | 'customer_credit_policies' | 'customer_credit_evaluations';
  readonly sourceRows: number;
  readonly rebuiltRows: number;
  readonly sourceHash: string;
  readonly rebuiltHash: string;
}

export interface ExactMoneyEm8Report {
  readonly formatVersion: 1;
  readonly sliceId: typeof EXACT_MONEY_EM8_SLICE_ID;
  readonly laneLocalSchemaVersion: typeof EXACT_MONEY_EM8_SCHEMA_VERSION;
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly status: 'pass' | 'fail';
  readonly foreignKeyCheckPassed: boolean;
  readonly rowCount: number;
  readonly rejectedRows: number;
  readonly tables: readonly ExactMoneyEm8TableProof[];
  readonly mappedPolicyRules: number;
  readonly expiredApprovals: number;
  readonly reissuedApprovals: number;
  readonly invariantViolations: readonly string[];
  readonly preconditionEvidenceHash: string;
  readonly checksum: string;
}

export class ExactMoneyEm8MigrationError extends Error {
  readonly report: ExactMoneyEm8Report | undefined;
  constructor(message: string, report?: ExactMoneyEm8Report) {
    super(message);
    this.name = 'ExactMoneyEm8MigrationError';
    this.report = report;
  }
}

type Row = Record<string, unknown>;
type TableName = ExactMoneyEm8TableProof['table'];


function fail(message: string): never {
  throw new ExactMoneyEm8MigrationError(message);
}

function selectRows(db: DatabaseSync, sql: string, ...params: readonly SQLInputValue[]): Row[] {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...params) as unknown as Row[];
}

function validatePreconditions(db: DatabaseSync, evidence: ExactMoneyEm8PreconditionEvidence | undefined, actor: string, process: string): string {
  if (evidence === undefined) fail('EM-8 D7/D8/D5 precondition evidence is required before any destructive-schema DDL');
  const em7 = db.prepare("SELECT report_hash,rejected_row_count,schema_version_after FROM exact_money_migration_reports WHERE slice_id='em7'").get() as { report_hash: string; rejected_row_count: number|bigint; schema_version_after: number|bigint } | undefined;
  if (!em7) fail('EM-8 precondition failed: EM-7 migration report is missing');
  if (Number(em7.schema_version_after) !== EXACT_MONEY_EM7_SCHEMA_VERSION) fail('EM-8 precondition failed: EM-7 report is not hash-locked at lane-local schema 902');
  if (Number(em7.rejected_row_count) !== 0) fail('EM-8 precondition failed: EM-7 rejected rows require owner cleansing');
  if (em7.report_hash !== evidence.em7ReportHash) fail('EM-8 precondition failed: supplied EM-7 report hash does not match the hash-locked migration report');
  try {
    return validateExactMoneyCanonicalPreconditions(db, {
      slice: 'EM-8', actor, process, schemaVersion: EXACT_MONEY_EM7_SCHEMA_VERSION, predecessorReportHash: evidence.em7ReportHash, evidence,
      consumeArtifact: true,
      extraArtifactKinds: {
        activePolicyRulesExport: 'active_policy_rules_export',
        pendingApprovalsExport: 'pending_approvals_export',
        customerCreditExportReview: 'customer_credit_export_review',
        customerCreditDigitPreservationCertification: 'customer_credit_digit_preservation_certification',
      },
    });
  } catch (error) {
    fail(error instanceof Error ? error.message : 'EM-8 canonical precondition evidence is invalid');
  }
}

function canonicalNonnegativeIntegerText(value: string): bigint {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) fail(`EM-8 canonical integer text is malformed: ${value.slice(0, 80)}`);
  const parsed = BigInt(value);
  assertSqliteInt64Range(parsed, 'EM-8 exact minor value');
  return parsed;
}

function validateMappings(db: DatabaseSync, mappings: readonly ExactMoneyEm8PolicyMapping[]): Map<string, ExactMoneyEm8PolicyMapping> {
  if (!Array.isArray(mappings)) fail('EM-8 owner-certified policy mappings are required');
  const byRule = new Map<string, ExactMoneyEm8PolicyMapping>();
  for (const mapping of mappings) {
    if (typeof mapping !== 'object' || mapping === null) fail('EM-8 policy mapping entries must be objects');
    if (typeof mapping.ruleId !== 'string' || mapping.ruleId.length === 0) fail('EM-8 policy mapping rule id is required');
    if (byRule.has(mapping.ruleId)) fail(`EM-8 duplicate certified mapping for policy rule ${mapping.ruleId}`);
    if (typeof mapping.legacyInterpretation !== 'string' || mapping.legacyInterpretation.trim().length === 0) fail(`EM-8 mapping for ${mapping.ruleId} lacks legacy interpretation`);
    if (typeof mapping.actor !== 'string' || mapping.actor.trim().length === 0) fail(`EM-8 mapping for ${mapping.ruleId} lacks certifying actor`);
    if (!/^[a-f0-9]{64}$/.test(mapping.evidenceHash)) fail(`EM-8 mapping for ${mapping.ruleId} lacks sha256 evidence hash`);
    if (typeof mapping.approvalReference !== 'string' || mapping.approvalReference.trim().length === 0) fail(`EM-8 mapping for ${mapping.ruleId} lacks approval reference`);
    canonicalNonnegativeIntegerText(mapping.exactMinorValue);
    byRule.set(mapping.ruleId, mapping);
  }
  const activeRows = selectRows(db, "SELECT id,limit_value FROM auth_policy_rules WHERE metric='amount_minor' AND active=1 ORDER BY id");
  for (const row of activeRows) {
    const id = String(row.id);
    const mapping = byRule.get(id);
    if (!mapping) fail(`EM-8 active amount-based auth policy rule ${id} lacks owner-certified exact mapping`);
    if (mapping.legacyText !== row.limit_value) fail(`EM-8 certified mapping for policy rule ${id} does not match stored legacy limit_value`);
  }
  for (const [ruleId] of byRule) {
    if (!db.prepare('SELECT 1 FROM auth_policy_rules WHERE id=?').get(ruleId)) fail(`EM-8 certified mapping references unknown policy rule ${ruleId}`);
  }
  return byRule;
}

function validateApprovalTransitions(db: DatabaseSync, transitions: readonly ExactMoneyEm8ApprovalTransition[] | undefined): Map<string, ExactMoneyEm8ApprovalTransition> {
  if (transitions === undefined) fail('EM-8 explicit approval transition coverage is required');
  const byApproval = new Map<string, ExactMoneyEm8ApprovalTransition>();
  for (const transition of transitions) {
    if (byApproval.has(transition.approvalId)) fail(`EM-8 duplicate approval transition for ${transition.approvalId}`);
    if (!/^[a-f0-9]{64}$/.test(transition.certificationHash)) fail(`EM-8 approval transition ${transition.approvalId} lacks sha256 certification evidence`);
    if (transition.disposition !== 'expire' && transition.disposition !== 'reissue') fail(`EM-8 approval transition ${transition.approvalId} disposition is unsupported`);
    if (transition.disposition === 'reissue') {
      const reissue = transition.reissue;
      if (!reissue || typeof reissue.payload !== 'object' || reissue.payload === null || Array.isArray(reissue.payload)) fail(`EM-8 reissue for ${transition.approvalId} lacks payload`);
      if (typeof reissue.reason !== 'string' || reissue.reason.trim().length === 0) fail(`EM-8 reissue for ${transition.approvalId} lacks reason`);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(reissue.expiresAt)) fail(`EM-8 reissue for ${transition.approvalId} expiresAt must be canonical UTC milliseconds`);
    }
    byApproval.set(transition.approvalId, transition);
  }
  const active = selectRows(db, "SELECT id FROM approvals WHERE status IN ('pending','approved') ORDER BY id");
  for (const row of active) {
    if (!byApproval.has(String(row.id))) fail(`EM-8 pending/approved approval ${String(row.id)} lacks explicit expire/reissue transition`);
  }
  for (const [approvalId] of byApproval) {
    if (!db.prepare('SELECT 1 FROM approvals WHERE id=?').get(approvalId)) fail(`EM-8 approval transition references unknown approval ${approvalId}`);
  }
  return byApproval;
}

const TABLE_COLUMNS: Record<TableName, readonly string[]> = {
  customer_credit_global_policy: ['id','default_due_days','default_credit_enabled','max_outstanding_amount_minor','max_outstanding_action','max_open_document_count','max_open_document_action','max_overdue_days','max_overdue_action','version','updated_by_user_id','updated_at'],
  customer_credit_tier_policies: ['tier_id','default_due_days','default_credit_enabled','max_outstanding_amount_mode','max_outstanding_amount_minor','max_outstanding_action','max_open_document_count_mode','max_open_document_count','max_open_document_action','max_overdue_days_mode','max_overdue_days','max_overdue_action','version','updated_by_user_id','updated_at'],
  customer_credit_policies: ['customer_id','credit_enabled','default_due_days','max_outstanding_amount_mode','max_outstanding_amount_minor','max_outstanding_action','max_open_document_count_mode','max_open_document_count','max_open_document_action','max_overdue_days_mode','max_overdue_days','max_overdue_action','credit_notes','hold_active','hold_mode','hold_reason','hold_valid_until','hold_set_by_user_id','hold_set_at','hold_updated_by_user_id','hold_updated_at','version','updated_by_user_id','updated_at'],
  customer_credit_evaluations: ['id','customer_id','decision','proposed_financed_amount_minor','transaction_date','due_date','projected_outstanding_amount_minor','projected_open_document_count','current_max_overdue_days','input_hash','policy_hash','source_document_hash','input_json','output_json','actor_user_id','actor_session_id','actor_device_id','actor_location_id','created_at'],
};

const MONEY_COLUMNS: Record<TableName, readonly string[]> = {
  customer_credit_global_policy: ['max_outstanding_amount_minor'],
  customer_credit_tier_policies: ['max_outstanding_amount_minor'],
  customer_credit_policies: ['max_outstanding_amount_minor'],
  customer_credit_evaluations: ['proposed_financed_amount_minor','projected_outstanding_amount_minor'],
};

function normalizedRow(row: Row, columns: readonly string[]): Row {
  const out: Row = {};
  for (const column of columns) {
    const value = row[column] ?? null;
    out[column] = typeof value === 'bigint' ? value.toString(10) : value;
  }
  return out;
}

function tableSemanticHash(rows: readonly Row[], columns: readonly string[]): string {
  return sha256Canonical(rows.map((row) => normalizedRow(row, columns)));
}

function readCreditTable(db: DatabaseSync, table: TableName, orderBy: string): { rows: Row[]; sourceHash: string } {
  const columns = TABLE_COLUMNS[table];
  const rows = selectRows(db, `SELECT ${columns.join(',')} FROM ${table} ORDER BY ${orderBy}`);
  for (const row of rows) {
    for (const column of MONEY_COLUMNS[table]) {
      const value = row[column];
      if (value === null) continue;
      if (typeof value !== 'string') fail(`EM-8 dirty credit money value in ${table}.${column}: expected canonical TEXT before migration`);
      try {
        row[column] = canonicalNonnegativeIntegerText(value);
      } catch (error) {
        fail(`EM-8 dirty/non-representable credit money value in ${table}.${column}; fail-closed per D6: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  return { rows, sourceHash: tableSemanticHash(rows, columns) };
}

const REBUILD_DDL = `
CREATE TABLE customer_credit_global_policy_em8_new (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  default_due_days INTEGER NOT NULL CHECK (default_due_days > 0 AND default_due_days <= 3650),
  default_credit_enabled INTEGER NOT NULL DEFAULT 0 CHECK (default_credit_enabled IN (0,1)),
  max_outstanding_amount_minor INTEGER CHECK (max_outstanding_amount_minor IS NULL OR max_outstanding_amount_minor >= 0),
  max_outstanding_action TEXT NOT NULL DEFAULT 'block' CHECK (max_outstanding_action IN ('allow','warn','block')),
  max_open_document_count INTEGER CHECK (max_open_document_count IS NULL OR max_open_document_count >= 0),
  max_open_document_action TEXT NOT NULL DEFAULT 'block' CHECK (max_open_document_action IN ('allow','warn','block')),
  max_overdue_days INTEGER CHECK (max_overdue_days IS NULL OR max_overdue_days >= 0),
  max_overdue_action TEXT NOT NULL DEFAULT 'block' CHECK (max_overdue_action IN ('allow','warn','block')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by_user_id TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE customer_credit_tier_policies_em8_new (
  tier_id TEXT PRIMARY KEY REFERENCES customer_tiers(id),
  default_due_days INTEGER CHECK (default_due_days IS NULL OR (default_due_days > 0 AND default_due_days <= 3650)),
  default_credit_enabled TEXT NOT NULL DEFAULT 'inherit' CHECK (default_credit_enabled IN ('inherit','enabled','disabled')),
  max_outstanding_amount_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_outstanding_amount_mode IN ('inherit','unlimited','value')),
  max_outstanding_amount_minor INTEGER,
  max_outstanding_action TEXT NOT NULL DEFAULT 'inherit' CHECK (max_outstanding_action IN ('inherit','allow','warn','block')),
  max_open_document_count_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_open_document_count_mode IN ('inherit','unlimited','value')),
  max_open_document_count INTEGER,
  max_open_document_action TEXT NOT NULL DEFAULT 'inherit' CHECK (max_open_document_action IN ('inherit','allow','warn','block')),
  max_overdue_days_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_overdue_days_mode IN ('inherit','unlimited','value')),
  max_overdue_days INTEGER,
  max_overdue_action TEXT NOT NULL DEFAULT 'inherit' CHECK (max_overdue_action IN ('inherit','allow','warn','block')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by_user_id TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((max_outstanding_amount_mode = 'value' AND max_outstanding_amount_minor IS NOT NULL AND max_outstanding_amount_minor >= 0) OR (max_outstanding_amount_mode <> 'value' AND max_outstanding_amount_minor IS NULL)),
  CHECK ((max_open_document_count_mode = 'value' AND max_open_document_count IS NOT NULL AND max_open_document_count >= 0) OR (max_open_document_count_mode <> 'value' AND max_open_document_count IS NULL)),
  CHECK ((max_overdue_days_mode = 'value' AND max_overdue_days IS NOT NULL AND max_overdue_days >= 0) OR (max_overdue_days_mode <> 'value' AND max_overdue_days IS NULL))
);
CREATE TABLE customer_credit_policies_em8_new (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id),
  credit_enabled INTEGER NOT NULL DEFAULT 0 CHECK (credit_enabled IN (0,1)),
  default_due_days INTEGER CHECK (default_due_days IS NULL OR (default_due_days > 0 AND default_due_days <= 3650)),
  max_outstanding_amount_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_outstanding_amount_mode IN ('inherit','unlimited','value')),
  max_outstanding_amount_minor INTEGER,
  max_outstanding_action TEXT NOT NULL DEFAULT 'inherit' CHECK (max_outstanding_action IN ('inherit','allow','warn','block')),
  max_open_document_count_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_open_document_count_mode IN ('inherit','unlimited','value')),
  max_open_document_count INTEGER,
  max_open_document_action TEXT NOT NULL DEFAULT 'inherit' CHECK (max_open_document_action IN ('inherit','allow','warn','block')),
  max_overdue_days_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_overdue_days_mode IN ('inherit','unlimited','value')),
  max_overdue_days INTEGER,
  max_overdue_action TEXT NOT NULL DEFAULT 'inherit' CHECK (max_overdue_action IN ('inherit','allow','warn','block')),
  credit_notes TEXT,
  hold_active INTEGER NOT NULL DEFAULT 0 CHECK (hold_active IN (0,1)),
  hold_mode TEXT NOT NULL DEFAULT 'block' CHECK (hold_mode IN ('block')),
  hold_reason TEXT,
  hold_valid_until TEXT,
  hold_set_by_user_id TEXT REFERENCES auth_users(id),
  hold_set_at TEXT,
  hold_updated_by_user_id TEXT REFERENCES auth_users(id),
  hold_updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by_user_id TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((max_outstanding_amount_mode = 'value' AND max_outstanding_amount_minor IS NOT NULL AND max_outstanding_amount_minor >= 0) OR (max_outstanding_amount_mode <> 'value' AND max_outstanding_amount_minor IS NULL)),
  CHECK ((max_open_document_count_mode = 'value' AND max_open_document_count IS NOT NULL AND max_open_document_count >= 0) OR (max_open_document_count_mode <> 'value' AND max_open_document_count IS NULL)),
  CHECK ((max_overdue_days_mode = 'value' AND max_overdue_days IS NOT NULL AND max_overdue_days >= 0) OR (max_overdue_days_mode <> 'value' AND max_overdue_days IS NULL)),
  CHECK (hold_active = 0 OR (hold_reason IS NOT NULL AND length(trim(hold_reason)) > 0))
);
CREATE TABLE customer_credit_evaluations_em8_new (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  decision TEXT NOT NULL CHECK (decision IN ('allowed','warned','blocked','override_required')),
  proposed_financed_amount_minor INTEGER NOT NULL CHECK (proposed_financed_amount_minor >= 0),
  transaction_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  projected_outstanding_amount_minor INTEGER NOT NULL CHECK (projected_outstanding_amount_minor >= 0),
  projected_open_document_count INTEGER NOT NULL CHECK (projected_open_document_count >= 0),
  current_max_overdue_days INTEGER NOT NULL CHECK (current_max_overdue_days >= 0),
  input_hash TEXT NOT NULL CHECK (length(input_hash) = 64),
  policy_hash TEXT NOT NULL CHECK (length(policy_hash) = 64),
  source_document_hash TEXT NOT NULL CHECK (length(source_document_hash) = 64),
  input_json TEXT NOT NULL,
  output_json TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES auth_users(id),
  actor_session_id TEXT,
  actor_device_id TEXT,
  actor_location_id INTEGER REFERENCES locations(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
`;

const POST_REBUILD_DDL = `
CREATE INDEX customer_credit_evaluations_customer_idx ON customer_credit_evaluations(customer_id, created_at);
CREATE TRIGGER customer_credit_evaluations_no_update BEFORE UPDATE ON customer_credit_evaluations BEGIN
  SELECT RAISE(ABORT, 'credit evaluations immutable: append a new evaluation instead');
END;
CREATE TRIGGER customer_credit_evaluations_no_delete BEFORE DELETE ON customer_credit_evaluations BEGIN
  SELECT RAISE(ABORT, 'credit evaluations immutable: append a new evaluation instead');
END;
`;

function insertCopiedRows(db: DatabaseSync, table: TableName, rows: readonly Row[]): void {
  const columns = TABLE_COLUMNS[table];
  const sql = `INSERT INTO ${table}_em8_new(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`;
  const statement = db.prepare(sql);
  for (const row of rows) statement.run(...columns.map((column) => row[column] as SQLInputValue));
}

function rebuildCreditTables(db: DatabaseSync, inputs: Readonly<Record<TableName, { rows: Row[]; sourceHash: string }>>): ExactMoneyEm8TableProof[] {
  db.exec(REBUILD_DDL);
  const specs: readonly [TableName, string][] = [
    ['customer_credit_global_policy','id'], ['customer_credit_tier_policies','tier_id'], ['customer_credit_policies','customer_id'], ['customer_credit_evaluations','id'],
  ];
  const proofs: ExactMoneyEm8TableProof[] = [];
  for (const [table] of specs) {
    insertCopiedRows(db, table, inputs[table].rows);
    db.exec(`DROP TABLE ${table}`);
    db.exec(`ALTER TABLE ${table}_em8_new RENAME TO ${table}`);
    const rebuiltRows = selectRows(db, `SELECT ${TABLE_COLUMNS[table].join(',')} FROM ${table} ORDER BY ${specs.find(([name]) => name === table)?.[1] ?? 'rowid'}`);
    const rebuiltHash = tableSemanticHash(rebuiltRows, TABLE_COLUMNS[table]);
    proofs.push({ table, sourceRows: inputs[table].rows.length, rebuiltRows: rebuiltRows.length, sourceHash: inputs[table].sourceHash, rebuiltHash });
  }
  db.exec(POST_REBUILD_DDL);
  return proofs;
}

const EVIDENCE_DDL = `
ALTER TABLE auth_policy_rules ADD COLUMN limit_value_minor INTEGER CHECK (limit_value_minor IS NULL OR limit_value_minor >= 0);
ALTER TABLE auth_policy_rules ADD COLUMN limit_value_exact_contract TEXT NOT NULL DEFAULT 'legacy_unmapped' CHECK (limit_value_exact_contract IN ('legacy_unmapped','certified_scale2_minor','not_applicable'));
CREATE TABLE exact_money_em8_policy_threshold_mappings (
  rule_id TEXT PRIMARY KEY REFERENCES auth_policy_rules(id),
  legacy_text TEXT NOT NULL,
  legacy_interpretation TEXT NOT NULL,
  exact_minor_value INTEGER NOT NULL CHECK (exact_minor_value >= 0),
  actor TEXT NOT NULL,
  evidence_hash TEXT NOT NULL CHECK (length(evidence_hash) = 64),
  approval_reference TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER exact_money_em8_policy_mappings_no_update BEFORE UPDATE ON exact_money_em8_policy_threshold_mappings BEGIN
  SELECT RAISE(ABORT, 'EM-8 policy threshold mapping evidence immutable');
END;
CREATE TRIGGER exact_money_em8_policy_mappings_no_delete BEFORE DELETE ON exact_money_em8_policy_threshold_mappings BEGIN
  SELECT RAISE(ABORT, 'EM-8 policy threshold mapping evidence immutable');
END;
CREATE TABLE exact_money_em8_approval_transitions (
  approval_id TEXT PRIMARY KEY REFERENCES approvals(id),
  disposition TEXT NOT NULL CHECK (disposition IN ('expire','reissue')),
  original_status TEXT NOT NULL,
  original_payload_hash TEXT NOT NULL,
  original_payload_snapshot_json TEXT NOT NULL,
  certification_hash TEXT NOT NULL CHECK (length(certification_hash) = 64),
  reissued_approval_id TEXT REFERENCES approvals(id),
  reissued_payload_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER exact_money_em8_approval_transitions_no_update BEFORE UPDATE ON exact_money_em8_approval_transitions BEGIN
  SELECT RAISE(ABORT, 'EM-8 approval transition evidence immutable');
END;
CREATE TRIGGER exact_money_em8_approval_transitions_no_delete BEFORE DELETE ON exact_money_em8_approval_transitions BEGIN
  SELECT RAISE(ABORT, 'EM-8 approval transition evidence immutable');
END;
`;

function applyPolicyMappings(db: DatabaseSync, mappings: ReadonlyMap<string, ExactMoneyEm8PolicyMapping>): number {
  const insert = db.prepare(`INSERT INTO exact_money_em8_policy_threshold_mappings(
    rule_id,legacy_text,legacy_interpretation,exact_minor_value,actor,evidence_hash,approval_reference
  ) VALUES (?,?,?,?,?,?,?)`);
  const update = db.prepare("UPDATE auth_policy_rules SET limit_value_minor=?, limit_value_exact_contract='certified_scale2_minor' WHERE id=?");
  for (const [ruleId, mapping] of [...mappings.entries()].sort(([a], [b]) => a < b ? -1 : 1)) {
    const exact = canonicalNonnegativeIntegerText(mapping.exactMinorValue);
    insert.run(ruleId, mapping.legacyText, mapping.legacyInterpretation.trim(), exact, mapping.actor.trim(), mapping.evidenceHash, mapping.approvalReference.trim());
    update.run(exact, ruleId);
  }
  db.prepare("UPDATE auth_policy_rules SET limit_value_exact_contract='not_applicable' WHERE metric <> 'amount_minor'").run();
  const unmappedActive = Number((db.prepare("SELECT COUNT(*) c FROM auth_policy_rules WHERE metric='amount_minor' AND active=1 AND (limit_value_exact_contract <> 'certified_scale2_minor' OR limit_value_minor IS NULL)").get() as { c: number }).c);
  if (unmappedActive !== 0) fail(`EM-8 exact threshold invariant failed: ${unmappedActive} active amount rules remain unmapped`);
  return mappings.size;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function approvalSummary(summary: Record<string, unknown> | undefined, actionType: string, reason: string): string {
  return JSON.stringify({ ...(summary ?? {}), actionType, reason });
}

function applyApprovalTransitions(db: DatabaseSync, transitions: ReadonlyMap<string, ExactMoneyEm8ApprovalTransition>, now: string): { expired: number; reissued: number } {
  let expired = 0;
  let reissuedCount = 0;
  const insertEvidence = db.prepare(`INSERT INTO exact_money_em8_approval_transitions(
    approval_id,disposition,original_status,original_payload_hash,original_payload_snapshot_json,certification_hash,reissued_approval_id,reissued_payload_hash
  ) VALUES (?,?,?,?,?,?,?,?)`);
  for (const [approvalId, transition] of [...transitions.entries()].sort(([a], [b]) => a < b ? -1 : 1)) {
    const rows = selectRows(db, 'SELECT * FROM approvals WHERE id=?', approvalId);
    const row = rows[0];
    if (!row) fail(`EM-8 approval transition target ${approvalId} is missing`);
    if (row.status !== 'pending' && row.status !== 'approved') fail(`EM-8 approval transition target ${approvalId} is historical and must not be rewritten`);
    let reissuedId: string | null = null;
    let reissuedHash: string | null = null;
    if (transition.disposition === 'reissue') {
      const reissue = transition.reissue;
      if (!reissue) fail(`EM-8 reissue transition ${approvalId} lacks reissue payload`);
      const snapshot = canonicalJson(reissue.payload);
      const parsed = JSON.parse(snapshot) as Record<string, unknown>;
      assertCanonicalApprovalPayload(String(row.action_type), parsed);
      if (parsed.actionType !== row.action_type) fail(`EM-8 reissue transition ${approvalId} cannot change action type`);
      reissuedHash = sha256Hex(snapshot);
      reissuedId = `em8-reissue-${approvalId}`;
      db.prepare(`INSERT INTO approvals(
        id,action_type,status,payload_version,payload_hash,payload_snapshot_json,payload_summary_json,
        requester_user_id,requester_session_id,requester_device_id,requester_location_id,request_reason,requested_at,expires_at
      ) VALUES (?,?,'pending',?,?,?,?,?,?,?,?,?,?,?)`).run(
        reissuedId, row.action_type as SQLInputValue, EXACT_MONEY_PAYLOAD_VERSION, reissuedHash, snapshot, approvalSummary(reissue.summary, String(row.action_type), reissue.reason.trim()),
        row.requester_user_id as SQLInputValue, row.requester_session_id as SQLInputValue, row.requester_device_id as SQLInputValue, row.requester_location_id as SQLInputValue, reissue.reason.trim(), now, reissue.expiresAt,
      );
      reissuedCount += 1;
    }
    db.prepare("UPDATE approvals SET status='expired' WHERE id=?").run(approvalId);
    expired += 1;
    insertEvidence.run(approvalId, transition.disposition, row.status as SQLInputValue, row.payload_hash as SQLInputValue, row.payload_snapshot_json as SQLInputValue, transition.certificationHash, reissuedId, reissuedHash);
  }
  return { expired, reissued: reissuedCount };
}

function invariantViolations(db: DatabaseSync, proofs: readonly ExactMoneyEm8TableProof[]): string[] {
  const violations: string[] = [];
  for (const proof of proofs) {
    if (proof.sourceRows !== proof.rebuiltRows) violations.push(`${proof.table} row count mismatch`);
    if (proof.sourceHash !== proof.rebuiltHash) violations.push(`${proof.table} semantic hash mismatch`);
  }
  const amountRuleViolations = Number((db.prepare("SELECT COUNT(*) c FROM auth_policy_rules WHERE metric='amount_minor' AND active=1 AND (limit_value_exact_contract <> 'certified_scale2_minor' OR limit_value_minor IS NULL)").get() as { c: number }).c);
  if (amountRuleViolations !== 0) violations.push(`active unmapped amount rules: ${amountRuleViolations}`);
  const activeLegacy = Number((db.prepare("SELECT COUNT(*) c FROM approvals WHERE status IN ('pending','approved') AND payload_version <> 2").get() as { c: number }).c);
  if (activeLegacy !== 0) violations.push(`active legacy payload approvals: ${activeLegacy}`);
  if (db.prepare('PRAGMA foreign_key_check').all().length !== 0) violations.push('foreign key check failed');
  return violations;
}

function finishReport(input: Omit<ExactMoneyEm8Report, 'checksum'>): ExactMoneyEm8Report {
  return { ...input, checksum: sha256Canonical(input) };
}

function insertReportRows(db: DatabaseSync, report: ExactMoneyEm8Report, actor: string, process: string): void {
  db.prepare(`INSERT INTO exact_money_migration_reports(
    slice_id,schema_version_before,schema_version_after,row_count,rejected_row_count,report_hash,precondition_evidence_hash,actor,process
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    EXACT_MONEY_EM8_SLICE_ID, report.schemaVersionBefore, report.schemaVersionAfter, report.rowCount, report.rejectedRows,
    report.checksum, report.preconditionEvidenceHash, actor, process,
  );
  const insertColumn = db.prepare(`INSERT INTO exact_money_migration_column_reports(
    slice_id,table_name,column_name,target_column,scanned_count,converted_count,already_exact_count,null_preserved_count,rejected_count,source_hash,target_hash
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const proof of report.tables) {
    for (const column of MONEY_COLUMNS[proof.table]) {
      insertColumn.run(EXACT_MONEY_EM8_SLICE_ID, proof.table, column, column, proof.sourceRows, proof.rebuiltRows, 0, 0, report.rejectedRows, proof.sourceHash, proof.rebuiltHash);
    }
  }
}

function applyEm8(db: DatabaseSync, input: {
  before: number;
  preconditionEvidenceHash: string;
  actor: string;
  process: string;
  credit: Readonly<Record<TableName, { rows: Row[]; sourceHash: string }>>;
  mappings: ReadonlyMap<string, ExactMoneyEm8PolicyMapping>;
  transitions: ReadonlyMap<string, ExactMoneyEm8ApprovalTransition>;
}): ExactMoneyEm8Report {
  const proofs = rebuildCreditTables(db, input.credit);
  db.exec(EVIDENCE_DDL);
  const mappedPolicyRules = applyPolicyMappings(db, input.mappings);
  const approvalCounts = applyApprovalTransitions(db, input.transitions, new Date().toISOString());
  const violations = invariantViolations(db, proofs);
  const report = finishReport({
    formatVersion: 1,
    sliceId: EXACT_MONEY_EM8_SLICE_ID,
    laneLocalSchemaVersion: EXACT_MONEY_EM8_SCHEMA_VERSION,
    schemaVersionBefore: input.before,
    schemaVersionAfter: EXACT_MONEY_EM8_SCHEMA_VERSION,
    status: violations.length === 0 ? 'pass' : 'fail',
    foreignKeyCheckPassed: db.prepare('PRAGMA foreign_key_check').all().length === 0,
    rowCount: proofs.reduce((sum, proof) => sum + proof.rebuiltRows, 0),
    rejectedRows: violations.length,
    tables: proofs,
    mappedPolicyRules,
    expiredApprovals: approvalCounts.expired,
    reissuedApprovals: approvalCounts.reissued,
    invariantViolations: violations,
    preconditionEvidenceHash: input.preconditionEvidenceHash,
  });
  if (violations.length > 0) throw new ExactMoneyEm8MigrationError(`EM-8 rebuild invariant violations: ${violations.join('; ')}`, report);
  insertReportRows(db, report, input.actor, input.process);
  return report;
}

export function runExactMoneyEm8Migration(db: DatabaseSync, options: ExactMoneyEm8MigrationOptions): ExactMoneyEm8Report {
  const before = userVersion(db);
  if (before !== EXACT_MONEY_EM7_SCHEMA_VERSION) throw new ExactMoneyEm8MigrationError(`EM-8 requires hash-locked EM-7 lane-local schema ${EXACT_MONEY_EM7_SCHEMA_VERSION}; current schema is ${before}`);
  if (tableExists(db, 'exact_money_em8_policy_threshold_mappings')) throw new ExactMoneyEm8MigrationError('EM-8 capability has already been applied; refusing non-idempotent destructive rebuild');
  let migrationReport: ExactMoneyEm8Report | undefined;
  applyMigrations(db, EXACT_MONEY_EM8_SCHEMA_VERSION, {
    typeScriptMigrations: [{
      version: EXACT_MONEY_EM8_SCHEMA_VERSION,
      label: 'v903-exact-money-em8-lane-local',
      apply: (migrationDb) => {
        const transactionBefore = userVersion(migrationDb);
        if (transactionBefore !== EXACT_MONEY_EM7_SCHEMA_VERSION) throw new ExactMoneyEm8MigrationError(`EM-8 requires hash-locked EM-7 lane-local schema ${EXACT_MONEY_EM7_SCHEMA_VERSION}; current schema is ${transactionBefore}`);
        if (tableExists(migrationDb, 'exact_money_em8_policy_threshold_mappings')) throw new ExactMoneyEm8MigrationError('EM-8 capability has already been applied; refusing non-idempotent destructive rebuild');
        const preconditionEvidenceHash = validatePreconditions(migrationDb, options.preconditions, options.actor, options.process);
        const mappings = validateMappings(migrationDb, options.policyMappings);
        const transitions = validateApprovalTransitions(migrationDb, options.approvalTransitions);
        const credit = {
          customer_credit_global_policy: readCreditTable(migrationDb, 'customer_credit_global_policy', 'id'),
          customer_credit_tier_policies: readCreditTable(migrationDb, 'customer_credit_tier_policies', 'tier_id'),
          customer_credit_policies: readCreditTable(migrationDb, 'customer_credit_policies', 'customer_id'),
          customer_credit_evaluations: readCreditTable(migrationDb, 'customer_credit_evaluations', 'id'),
        } as const;
        migrationReport = applyEm8(migrationDb, {
          before: transactionBefore,
          preconditionEvidenceHash,
          actor: options.actor,
          process: options.process,
          credit,
          mappings,
          transitions,
        });
      },
    }],
  });
  if (migrationReport === undefined) throw new ExactMoneyEm8MigrationError('EM-8 migration committed without producing report evidence');
  const durable = db.prepare("SELECT report_hash FROM exact_money_migration_reports WHERE slice_id='em8'").get() as { report_hash: string } | undefined;
  if (!durable || durable.report_hash !== migrationReport.checksum) throw new ExactMoneyEm8MigrationError('EM-8 durable report evidence does not match the committed migration report');
  return migrationReport;
}
