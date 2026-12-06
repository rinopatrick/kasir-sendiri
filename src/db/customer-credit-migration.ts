const AMOUNT_DIGITS = "length(%COL%) > 0 AND %COL% NOT GLOB '*[^0-9]*'";

function amountCheck(column: string): string {
  return AMOUNT_DIGITS.replaceAll('%COL%', column);
}

function amountTriStateCheck(mode: string, value: string): string {
  return `CHECK ((${mode} = 'value' AND ${value} IS NOT NULL AND typeof(${value}) = 'text' AND ${amountCheck(value)}) OR (${mode} <> 'value' AND ${value} IS NULL))`;
}

function integerTriStateCheck(mode: string, value: string): string {
  return `CHECK ((${mode} = 'value' AND ${value} IS NOT NULL AND ${value} >= 0) OR (${mode} <> 'value' AND ${value} IS NULL))`;
}

export const MIGRATION_0012 = `
CREATE TABLE customer_types (
  id TEXT PRIMARY KEY,
  key TEXT COLLATE NOCASE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  system INTEGER NOT NULL DEFAULT 0 CHECK (system IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE customer_tiers (
  id TEXT PRIMARY KEY,
  code TEXT COLLATE NOCASE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  system INTEGER NOT NULL DEFAULT 0 CHECK (system IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX customer_tiers_single_default_idx ON customer_tiers(is_default) WHERE is_default = 1;

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  code TEXT COLLATE NOCASE NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  legal_name TEXT,
  customer_type_id TEXT NOT NULL REFERENCES customer_types(id),
  customer_tier_id TEXT REFERENCES customer_tiers(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived','merged')),
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  region TEXT,
  notes TEXT,
  source TEXT NOT NULL CHECK (source IN ('admin','cashier_inline','migration_import')),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','verified')),
  external_reference TEXT,
  tax_npwp TEXT,
  tax_nik TEXT,
  tax_nitku TEXT,
  tax_address TEXT,
  merged_into TEXT REFERENCES customers(id),
  merged_at TEXT,
  merged_by TEXT REFERENCES auth_users(id),
  merge_reason TEXT,
  created_by_user_id TEXT NOT NULL REFERENCES auth_users(id),
  created_session_id TEXT,
  created_device_id TEXT,
  created_location_id INTEGER REFERENCES locations(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by_user_id TEXT REFERENCES auth_users(id),
  updated_session_id TEXT,
  updated_device_id TEXT,
  updated_location_id INTEGER REFERENCES locations(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((status = 'merged' AND merged_into IS NOT NULL AND merged_at IS NOT NULL) OR status <> 'merged')
);
CREATE INDEX customers_display_name_idx ON customers(display_name COLLATE NOCASE);
CREATE INDEX customers_phone_idx ON customers(phone) WHERE phone IS NOT NULL;
CREATE INDEX customers_tier_status_idx ON customers(customer_tier_id, status);

CREATE TABLE customer_contact_persons (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  name TEXT NOT NULL,
  role_title TEXT,
  phone TEXT,
  email TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  notes TEXT,
  created_by_user_id TEXT NOT NULL REFERENCES auth_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by_user_id TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX customer_contact_persons_customer_idx ON customer_contact_persons(customer_id, active, is_primary);
CREATE UNIQUE INDEX customer_contact_one_primary_idx ON customer_contact_persons(customer_id) WHERE is_primary = 1 AND active = 1;

CREATE TABLE customer_credit_global_policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  default_due_days INTEGER NOT NULL CHECK (default_due_days > 0 AND default_due_days <= 3650),
  default_credit_enabled INTEGER NOT NULL DEFAULT 0 CHECK (default_credit_enabled IN (0,1)),
  max_outstanding_amount_minor TEXT CHECK (max_outstanding_amount_minor IS NULL OR (typeof(max_outstanding_amount_minor) = 'text' AND ${amountCheck('max_outstanding_amount_minor')})),
  max_outstanding_action TEXT NOT NULL DEFAULT 'block' CHECK (max_outstanding_action IN ('allow','warn','block')),
  max_open_document_count INTEGER CHECK (max_open_document_count IS NULL OR max_open_document_count >= 0),
  max_open_document_action TEXT NOT NULL DEFAULT 'block' CHECK (max_open_document_action IN ('allow','warn','block')),
  max_overdue_days INTEGER CHECK (max_overdue_days IS NULL OR max_overdue_days >= 0),
  max_overdue_action TEXT NOT NULL DEFAULT 'block' CHECK (max_overdue_action IN ('allow','warn','block')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by_user_id TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO customer_credit_global_policy(id, default_due_days, default_credit_enabled) VALUES (1, 10, 0);

CREATE TABLE customer_credit_tier_policies (
  tier_id TEXT PRIMARY KEY REFERENCES customer_tiers(id),
  default_due_days INTEGER CHECK (default_due_days IS NULL OR (default_due_days > 0 AND default_due_days <= 3650)),
  default_credit_enabled TEXT NOT NULL DEFAULT 'inherit' CHECK (default_credit_enabled IN ('inherit','enabled','disabled')),
  max_outstanding_amount_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_outstanding_amount_mode IN ('inherit','unlimited','value')),
  max_outstanding_amount_minor TEXT,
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
  ${amountTriStateCheck('max_outstanding_amount_mode', 'max_outstanding_amount_minor')},
  ${integerTriStateCheck('max_open_document_count_mode', 'max_open_document_count')},
  ${integerTriStateCheck('max_overdue_days_mode', 'max_overdue_days')}
);

CREATE TABLE customer_credit_policies (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id),
  credit_enabled INTEGER NOT NULL DEFAULT 0 CHECK (credit_enabled IN (0,1)),
  default_due_days INTEGER CHECK (default_due_days IS NULL OR (default_due_days > 0 AND default_due_days <= 3650)),
  max_outstanding_amount_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (max_outstanding_amount_mode IN ('inherit','unlimited','value')),
  max_outstanding_amount_minor TEXT,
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
  ${amountTriStateCheck('max_outstanding_amount_mode', 'max_outstanding_amount_minor')},
  ${integerTriStateCheck('max_open_document_count_mode', 'max_open_document_count')},
  ${integerTriStateCheck('max_overdue_days_mode', 'max_overdue_days')},
  CHECK (hold_active = 0 OR (hold_reason IS NOT NULL AND length(trim(hold_reason)) > 0))
);

CREATE TABLE customer_manual_hold_events (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('set','change','cleared')),
  mode TEXT NOT NULL CHECK (mode IN ('block')),
  active_before INTEGER NOT NULL CHECK (active_before IN (0,1)),
  active_after INTEGER NOT NULL CHECK (active_after IN (0,1)),
  reason_before TEXT,
  reason_after TEXT,
  valid_until_before TEXT,
  valid_until_after TEXT,
  actor_user_id TEXT NOT NULL REFERENCES auth_users(id),
  actor_session_id TEXT,
  actor_device_id TEXT,
  actor_location_id INTEGER REFERENCES locations(id),
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX customer_manual_hold_events_customer_idx ON customer_manual_hold_events(customer_id, occurred_at);
CREATE TRIGGER customer_manual_hold_events_no_update BEFORE UPDATE ON customer_manual_hold_events BEGIN
  SELECT RAISE(ABORT, 'manual hold events immutable: append a new event instead');
END;
CREATE TRIGGER customer_manual_hold_events_no_delete BEFORE DELETE ON customer_manual_hold_events BEGIN
  SELECT RAISE(ABORT, 'manual hold events immutable: append a new event instead');
END;

CREATE TABLE customer_credit_evaluations (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  decision TEXT NOT NULL CHECK (decision IN ('allowed','warned','blocked','override_required')),
  proposed_financed_amount_minor TEXT NOT NULL CHECK (${amountCheck('proposed_financed_amount_minor')}),
  transaction_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  projected_outstanding_amount_minor TEXT NOT NULL CHECK (${amountCheck('projected_outstanding_amount_minor')}),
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
CREATE INDEX customer_credit_evaluations_customer_idx ON customer_credit_evaluations(customer_id, created_at);
CREATE TRIGGER customer_credit_evaluations_no_update BEFORE UPDATE ON customer_credit_evaluations BEGIN
  SELECT RAISE(ABORT, 'credit evaluations immutable: append a new evaluation instead');
END;
CREATE TRIGGER customer_credit_evaluations_no_delete BEFORE DELETE ON customer_credit_evaluations BEGIN
  SELECT RAISE(ABORT, 'credit evaluations immutable: append a new evaluation instead');
END;

CREATE TABLE customer_merge_plans (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL CHECK (length(payload_hash) = 64),
  canonical_customer_id TEXT NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL CHECK (status IN ('committed')),
  reason TEXT NOT NULL,
  impact_json TEXT NOT NULL,
  policy_conflicts_json TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES auth_users(id),
  created_session_id TEXT,
  created_device_id TEXT,
  created_location_id INTEGER REFERENCES locations(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  committed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE customer_merge_members (
  plan_id TEXT NOT NULL REFERENCES customer_merge_plans(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  role TEXT NOT NULL CHECK (role IN ('canonical','merged_away')),
  PRIMARY KEY (plan_id, customer_id),
  UNIQUE (customer_id)
);
CREATE TRIGGER customer_merge_plans_no_update BEFORE UPDATE ON customer_merge_plans BEGIN
  SELECT RAISE(ABORT, 'customer merge plans immutable: append correction evidence instead');
END;
CREATE TRIGGER customer_merge_plans_no_delete BEFORE DELETE ON customer_merge_plans BEGIN
  SELECT RAISE(ABORT, 'customer merge plans immutable: append correction evidence instead');
END;
CREATE TRIGGER customer_merge_members_no_update BEFORE UPDATE ON customer_merge_members BEGIN
  SELECT RAISE(ABORT, 'customer merge members immutable: append correction evidence instead');
END;
CREATE TRIGGER customer_merge_members_no_delete BEFORE DELETE ON customer_merge_members BEGIN
  SELECT RAISE(ABORT, 'customer merge members immutable: append correction evidence instead');
END;

INSERT INTO customer_types(id, key, name, description, active, sort_order, system) VALUES
  ('ctype-individual', 'individual', 'Individu', 'Individual person counterparty.', 1, 1, 1),
  ('ctype-organization', 'organization', 'Organisasi', 'Organization or institutional counterparty.', 1, 2, 1);
INSERT INTO customer_tiers(id, code, name, description, active, sort_order, is_default, system) VALUES
  ('ctier-umum', 'umum', 'Umum', 'Default customer tier for new customers.', 1, 1, 1, 1);
INSERT INTO customer_credit_tier_policies(tier_id) VALUES ('ctier-umum');
`;
