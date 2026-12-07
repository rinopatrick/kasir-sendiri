import type { DatabaseSync } from 'node:sqlite';

export const MIGRATION_0018 = `
CREATE TABLE fraud_policy_versions (
  id INTEGER PRIMARY KEY,
  version INTEGER NOT NULL UNIQUE CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('draft','preview','active','superseded','disabled')),
  effective_at TEXT NOT NULL,
  author_user_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  rules_json TEXT NOT NULL CHECK (json_valid(rules_json)),
  rules_hash TEXT NOT NULL CHECK (length(rules_hash) = 64 AND rules_hash GLOB '[0-9a-f]*'),
  owner_decision_ref TEXT,
  activation_audit_id INTEGER REFERENCES audit_events(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER fraud_policy_versions_no_content_update BEFORE UPDATE ON fraud_policy_versions
WHEN OLD.version <> NEW.version
  OR OLD.effective_at <> NEW.effective_at
  OR OLD.author_user_id <> NEW.author_user_id
  OR OLD.reason <> NEW.reason
  OR OLD.rules_json <> NEW.rules_json
  OR OLD.rules_hash <> NEW.rules_hash
  OR IFNULL(OLD.owner_decision_ref, '') <> IFNULL(NEW.owner_decision_ref, '')
  OR OLD.created_at <> NEW.created_at
BEGIN
  SELECT RAISE(ABORT, 'fraud policy versions immutable: create a new policy version instead');
END;
CREATE TRIGGER fraud_policy_versions_no_delete BEFORE DELETE ON fraud_policy_versions BEGIN
  SELECT RAISE(ABORT, 'fraud policy versions immutable: disable or supersede through lifecycle instead');
END;

CREATE TABLE fraud_policy_active (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  policy_version_id INTEGER NOT NULL REFERENCES fraud_policy_versions(id),
  activated_at TEXT NOT NULL,
  activated_by_user_id TEXT NOT NULL,
  activation_audit_id INTEGER REFERENCES audit_events(id)
);

CREATE TABLE fraud_sale_line_evidence (
  movement_id INTEGER PRIMARY KEY REFERENCES movements(id),
  sale_ref TEXT NOT NULL REFERENCES sale_documents(ref_id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_units INTEGER NOT NULL CHECK (qty_units > 0),
  list_unit_price_minor INTEGER NOT NULL CHECK (list_unit_price_minor >= 0),
  unit_price_minor INTEGER NOT NULL CHECK (unit_price_minor >= 0),
  discount_percent_units INTEGER NOT NULL CHECK (discount_percent_units >= 0 AND discount_percent_units <= 100000000),
  unit_cost_minor INTEGER CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0),
  evidence_schema_version INTEGER NOT NULL CHECK (evidence_schema_version = 1),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER fraud_sale_line_evidence_no_update BEFORE UPDATE ON fraud_sale_line_evidence BEGIN
  SELECT RAISE(ABORT, 'fraud sale line evidence immutable');
END;
CREATE TRIGGER fraud_sale_line_evidence_no_delete BEFORE DELETE ON fraud_sale_line_evidence BEGIN
  SELECT RAISE(ABORT, 'fraud sale line evidence immutable');
END;

CREATE TABLE fraud_sale_payment_evidence (
  allocation_id INTEGER PRIMARY KEY REFERENCES payment_allocations(id),
  sale_ref TEXT NOT NULL REFERENCES sale_documents(ref_id),
  channel_code TEXT NOT NULL,
  bank_id INTEGER,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  posted_requires_bank INTEGER NOT NULL CHECK (posted_requires_bank IN (0,1)),
  posted_affects_cash_drawer INTEGER NOT NULL CHECK (posted_affects_cash_drawer IN (0,1)),
  evidence_schema_version INTEGER NOT NULL CHECK (evidence_schema_version = 1),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER fraud_sale_payment_evidence_no_update BEFORE UPDATE ON fraud_sale_payment_evidence BEGIN
  SELECT RAISE(ABORT, 'fraud sale payment evidence immutable');
END;
CREATE TRIGGER fraud_sale_payment_evidence_no_delete BEFORE DELETE ON fraud_sale_payment_evidence BEGIN
  SELECT RAISE(ABORT, 'fraud sale payment evidence immutable');
END;

CREATE TABLE fraud_scan_runs (
  id INTEGER PRIMARY KEY,
  policy_version_id INTEGER REFERENCES fraud_policy_versions(id),
  rule_id TEXT NOT NULL,
  rule_version INTEGER NOT NULL CHECK (rule_version > 0),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('startup','scheduled','manual','catchup','historical')),
  status TEXT NOT NULL CHECK (status IN ('running','complete','failed')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  audit_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (audit_highwater_id >= 0),
  movement_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (movement_highwater_id >= 0),
  payment_allocation_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (payment_allocation_highwater_id >= 0),
  cash_session_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (cash_session_highwater_id >= 0),
  non_integer_highwater_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(non_integer_highwater_json)),
  coverage TEXT NOT NULL CHECK (coverage IN ('complete','partial','unavailable')),
  error_summary TEXT CHECK (error_summary IS NULL OR length(error_summary) <= 500),
  generation_id TEXT NOT NULL DEFAULT 'unanchored-baseline'
);
CREATE INDEX fraud_scan_runs_status_started_idx ON fraud_scan_runs(status, started_at);
CREATE TRIGGER fraud_scan_runs_no_completed_rewrite BEFORE UPDATE ON fraud_scan_runs
WHEN OLD.status <> 'running'
  OR NEW.status NOT IN ('complete','failed')
  OR OLD.id <> NEW.id
  OR IFNULL(OLD.policy_version_id, -1) <> IFNULL(NEW.policy_version_id, -1)
  OR OLD.rule_id <> NEW.rule_id
  OR OLD.rule_version <> NEW.rule_version
  OR OLD.trigger_type <> NEW.trigger_type
  OR OLD.started_at <> NEW.started_at
  OR OLD.generation_id <> NEW.generation_id
BEGIN
  SELECT RAISE(ABORT, 'completed fraud scan runs immutable');
END;

CREATE TABLE fraud_checkpoints (
  checkpoint_key TEXT PRIMARY KEY,
  rule_id TEXT NOT NULL,
  rule_version INTEGER NOT NULL CHECK (rule_version > 0),
  generation_id TEXT NOT NULL DEFAULT 'unanchored-baseline',
  audit_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (audit_highwater_id >= 0),
  movement_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (movement_highwater_id >= 0),
  payment_allocation_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (payment_allocation_highwater_id >= 0),
  cash_session_highwater_id INTEGER NOT NULL DEFAULT 0 CHECK (cash_session_highwater_id >= 0),
  non_integer_checkpoint_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(non_integer_checkpoint_json)),
  last_successful_scan_run_id INTEGER REFERENCES fraud_scan_runs(id),
  updated_at TEXT NOT NULL
);
CREATE INDEX fraud_checkpoints_rule_version_generation_idx ON fraud_checkpoints(rule_id, rule_version, generation_id);
CREATE TRIGGER fraud_checkpoints_no_regress BEFORE UPDATE ON fraud_checkpoints
WHEN OLD.checkpoint_key <> NEW.checkpoint_key
  OR OLD.rule_id <> NEW.rule_id
  OR OLD.rule_version <> NEW.rule_version
  OR OLD.generation_id <> NEW.generation_id
  OR NEW.audit_highwater_id < OLD.audit_highwater_id
  OR NEW.movement_highwater_id < OLD.movement_highwater_id
  OR NEW.payment_allocation_highwater_id < OLD.payment_allocation_highwater_id
  OR NEW.cash_session_highwater_id < OLD.cash_session_highwater_id
BEGIN
  SELECT RAISE(ABORT, 'fraud checkpoint cannot regress or change identity');
END;

CREATE TABLE fraud_findings (
  id INTEGER PRIMARY KEY,
  rule_id TEXT NOT NULL,
  rule_version INTEGER NOT NULL CHECK (rule_version > 0),
  policy_version_id INTEGER REFERENCES fraud_policy_versions(id),
  severity TEXT NOT NULL CHECK (severity IN ('warning','critical')),
  coverage TEXT NOT NULL CHECK (coverage IN ('complete','partial','unavailable')),
  scope_location_id INTEGER,
  scope_actor_user_id TEXT,
  scope_device_id TEXT,
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  observed_value TEXT NOT NULL,
  observed_kind TEXT NOT NULL CHECK (observed_kind IN ('money_minor','quantity','percent','count','timestamp','duration_ms','text')),
  threshold_value TEXT,
  threshold_kind TEXT CHECK (threshold_kind IS NULL OR threshold_kind IN ('money_minor','quantity','percent','count','timestamp','duration_ms','text')),
  observed_money_minor INTEGER,
  threshold_money_minor INTEGER,
  observed_quantity_units INTEGER,
  threshold_quantity_units INTEGER,
  observed_percent_units INTEGER,
  threshold_percent_units INTEGER,
  first_observed_at TEXT NOT NULL,
  detected_at TEXT NOT NULL,
  dedup_key TEXT NOT NULL UNIQUE,
  generation_id TEXT NOT NULL DEFAULT 'unanchored-baseline',
  scan_run_id INTEGER NOT NULL REFERENCES fraud_scan_runs(id)
);
CREATE INDEX fraud_findings_detected_idx ON fraud_findings(detected_at, id);
CREATE INDEX fraud_findings_severity_detected_idx ON fraud_findings(severity, detected_at);
CREATE INDEX fraud_findings_rule_scope_detected_idx ON fraud_findings(rule_id, scope_location_id, detected_at);
CREATE TRIGGER fraud_findings_no_update BEFORE UPDATE ON fraud_findings BEGIN
  SELECT RAISE(ABORT, 'fraud findings immutable: append a review instead');
END;
CREATE TRIGGER fraud_findings_no_delete BEFORE DELETE ON fraud_findings BEGIN
  SELECT RAISE(ABORT, 'fraud findings immutable: append a review instead');
END;

CREATE TABLE fraud_finding_sources (
  finding_id INTEGER NOT NULL REFERENCES fraud_findings(id),
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_generation TEXT NOT NULL DEFAULT 'unanchored-baseline',
  source_role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (finding_id, source_type, source_id, source_generation)
);
CREATE INDEX fraud_finding_sources_source_idx ON fraud_finding_sources(source_type, source_id);
CREATE TRIGGER fraud_finding_sources_no_update BEFORE UPDATE ON fraud_finding_sources BEGIN
  SELECT RAISE(ABORT, 'fraud finding sources immutable');
END;
CREATE TRIGGER fraud_finding_sources_no_delete BEFORE DELETE ON fraud_finding_sources BEGIN
  SELECT RAISE(ABORT, 'fraud finding sources immutable');
END;

CREATE TABLE fraud_finding_reviews (
  id INTEGER PRIMARY KEY,
  finding_id INTEGER NOT NULL REFERENCES fraud_findings(id),
  previous_review_id INTEGER REFERENCES fraud_finding_reviews(id),
  disposition TEXT NOT NULL CHECK (disposition IN ('acknowledged','investigating','explained','escalated')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  reviewer_user_id TEXT NOT NULL,
  reviewer_session_id TEXT,
  reviewer_device_id TEXT,
  reviewed_at TEXT NOT NULL,
  audit_event_id INTEGER REFERENCES audit_events(id)
);
CREATE INDEX fraud_finding_reviews_finding_idx ON fraud_finding_reviews(finding_id, reviewed_at, id);
CREATE TRIGGER fraud_finding_reviews_no_update BEFORE UPDATE ON fraud_finding_reviews BEGIN
  SELECT RAISE(ABORT, 'fraud finding reviews immutable: append a new review instead');
END;
CREATE TRIGGER fraud_finding_reviews_no_delete BEFORE DELETE ON fraud_finding_reviews BEGIN
  SELECT RAISE(ABORT, 'fraud finding reviews immutable: append a new review instead');
END;

CREATE TRIGGER cash_sessions_closed_immutable BEFORE UPDATE ON cash_sessions
WHEN OLD.closed_at IS NOT NULL
  OR NEW.closed_at IS NULL
  OR NEW.expected_cash IS NULL
  OR NEW.counted_cash IS NULL
  OR NEW.difference IS NULL
  OR NEW.closed_by IS NULL
  OR OLD.location_id <> NEW.location_id
  OR OLD.cashier_id <> NEW.cashier_id
  OR OLD.opening_float <> NEW.opening_float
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
`;

export function applyFraudMigration(db: DatabaseSync, migrationSql: string = MIGRATION_0018): void {
  const nested = db.isTransaction;
  if (nested) db.exec('SAVEPOINT fraud_migration');
  else db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(migrationSql);
    db.exec('PRAGMA user_version = 18');
    if (nested) db.exec('RELEASE fraud_migration');
    else db.exec('COMMIT');
  } catch (error) {
    if (nested) {
      db.exec('ROLLBACK TO fraud_migration');
      db.exec('RELEASE fraud_migration');
    } else {
      db.exec('ROLLBACK');
    }
    throw error;
  }
}
