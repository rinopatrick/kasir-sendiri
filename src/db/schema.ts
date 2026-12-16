import type { DatabaseSync } from 'node:sqlite';
import { MIGRATION_0007 } from './accounting-migration.ts';
import { MIGRATION_0008 } from './accounting-cutover-migration.ts';
import { MIGRATION_0009 } from './bundle-out-guard-migration.ts';
import { MIGRATION_0012 } from './opening-balance-rules-migration.ts';
import { MIGRATION_0013 } from './customer-credit-migration.ts';
import { MIGRATION_0014 } from './receivables-migration.ts';
import { applyAttachmentMigration } from './attachment-migration.ts';
import { MIGRATION_0016 } from './stock-opname-migration.ts';

import { applyRefundReturnMigration } from './refund-return-migration.ts';

import { applyFraudMigration } from './fraud-migration.ts';
import { applyBackupSubstrateMigration } from './backup-substrate-migration.ts';
import { applyCatalogHygieneMigration } from './catalog-hygiene-migration.ts';
import { REPORT_AGGREGATION_MIGRATION_V23_SQL } from './report-aggregation-migration.ts';
import { applyReceivablesOutstandingProjectionMigration } from './receivables-outstanding-projection-migration.ts';
import { applyFraudLineageMigration } from './fraud-lineage-migration.ts';
import { withSqliteBusyRetry } from './durability.ts';

export const SCHEMA_VERSION = 25;

const MOVEMENT_OBJECTS = `
CREATE INDEX movements_item_location_idx ON movements(item_id, from_loc, to_loc);
CREATE INDEX movements_ref_idx ON movements(ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX movements_created_at_idx ON movements(created_at);
CREATE INDEX movements_reversal_of_idx ON movements(reversal_of) WHERE reversal_of IS NOT NULL;

CREATE VIEW movement_stock AS
SELECT item_id, location_id, SUM(qty) AS qty
FROM (
  SELECT item_id, from_loc AS location_id, qty FROM movements WHERE qty < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty FROM movements WHERE qty > 0
) AS movement_deltas
GROUP BY item_id, location_id;

CREATE TRIGGER movements_no_update BEFORE UPDATE ON movements BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
CREATE TRIGGER movements_no_delete BEFORE DELETE ON movements BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
`;

const MIGRATION_0001 = `
CREATE TABLE locations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  barcode TEXT,
  unit TEXT NOT NULL DEFAULT 'pcs',
  category_id INTEGER
);
CREATE TABLE movements (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('sale', 'purchase', 'transfer', 'adjust', 'bundle_out')),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty REAL NOT NULL CHECK (qty <> 0),
  from_loc INTEGER REFERENCES locations(id),
  to_loc INTEGER REFERENCES locations(id),
  ref_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  CHECK (
    (type = 'sale' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'purchase' AND qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL) OR
    (type = 'transfer' AND from_loc IS NOT NULL AND to_loc IS NOT NULL AND from_loc <> to_loc) OR
    (type = 'adjust' AND ((qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL))) OR
    (type = 'bundle_out' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL)
  )
);
CREATE INDEX movements_item_location_idx ON movements(item_id, from_loc, to_loc);
CREATE INDEX movements_ref_idx ON movements(ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX movements_created_at_idx ON movements(created_at);
CREATE VIEW movement_stock AS
SELECT item_id, location_id, SUM(qty) AS qty
FROM (
  SELECT item_id, from_loc AS location_id, qty FROM movements WHERE qty < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty FROM movements WHERE qty > 0
) AS movement_deltas
GROUP BY item_id, location_id;
CREATE TRIGGER movements_no_update BEFORE UPDATE ON movements BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
CREATE TRIGGER movements_no_delete BEFORE DELETE ON movements BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
`;

const MIGRATION_0002 = `
DROP TRIGGER IF EXISTS movements_no_update;
DROP TRIGGER IF EXISTS movements_no_delete;
DROP VIEW IF EXISTS movement_stock;
CREATE TABLE movements_v2 (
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
  reversal_of INTEGER REFERENCES movements_v2(id),
  note TEXT,
  CHECK (
    (type = 'sale' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'purchase' AND qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL) OR
    (type = 'transfer' AND from_loc IS NOT NULL AND to_loc IS NOT NULL AND from_loc <> to_loc) OR
    (type = 'adjust' AND ((qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL))) OR
    (type = 'bundle_out' AND qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR
    (type = 'reversal' AND reversal_of IS NOT NULL AND ((qty < 0 AND from_loc IS NOT NULL AND to_loc IS NULL) OR (qty > 0 AND to_loc IS NOT NULL AND from_loc IS NULL)))
  )
);
INSERT INTO movements_v2(id, type, item_id, qty, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key)
SELECT id, type, item_id, qty, from_loc, to_loc, ref_id, created_at, device_id, idempotency_key FROM movements;
DROP TABLE movements;
ALTER TABLE movements_v2 RENAME TO movements;
` + MOVEMENT_OBJECTS;

const MIGRATION_0003 = `
DROP INDEX IF EXISTS movements_reversal_of_idx;
CREATE UNIQUE INDEX movements_one_reversal_idx ON movements(reversal_of) WHERE reversal_of IS NOT NULL;
ALTER TABLE movements ADD COLUMN actor_id TEXT NOT NULL DEFAULT 'unknown';
CREATE TABLE posting_requests (
  idempotency_key TEXT PRIMARY KEY,
  payload_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`;

const MIGRATION_0004 = `
ALTER TABLE locations ADD COLUMN code TEXT;
UPDATE locations SET code = UPPER(SUBSTR(name, 1, 3)) WHERE code IS NULL;
CREATE UNIQUE INDEX locations_code_idx ON locations(code) WHERE code IS NOT NULL;
`;

const MIGRATION_0005 = `
CREATE TABLE banks (
  id INTEGER PRIMARY KEY,
  name TEXT COLLATE NOCASE NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'bank' CHECK (kind IN ('bank', 'e_money')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE payment_channels (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  requires_bank INTEGER NOT NULL CHECK (requires_bank IN (0, 1)),
  affects_cash_drawer INTEGER NOT NULL DEFAULT 0 CHECK (affects_cash_drawer IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0
);
INSERT INTO payment_channels(code, name, requires_bank, affects_cash_drawer, sort_order) VALUES
  ('cash', 'Tunai', 0, 1, 1),
  ('qris', 'QRIS', 1, 0, 2),
  ('transfer_debit', 'Transfer/Debit', 1, 0, 3);
CREATE TABLE cash_sessions (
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
  close_idempotency_key TEXT UNIQUE
);
CREATE UNIQUE INDEX cash_sessions_one_open_idx ON cash_sessions(location_id, device_id) WHERE closed_at IS NULL;
CREATE TABLE sale_documents (
  ref_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  total REAL NOT NULL CHECK (total >= 0),
  total_paid REAL NOT NULL CHECK (total_paid >= 0),
  change_amount REAL NOT NULL CHECK (change_amount >= 0),
  actor_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE payment_allocations (
  id INTEGER PRIMARY KEY,
  sale_ref TEXT NOT NULL REFERENCES sale_documents(ref_id),
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  amount REAL NOT NULL CHECK (amount >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX payment_allocations_sale_idx ON payment_allocations(sale_ref);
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
`;

const MIGRATION_0006 = `
CREATE TABLE auth_users (
  id TEXT PRIMARY KEY,
  username TEXT COLLATE NOCASE NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','disabled','suspended')),
  password_verifier TEXT NOT NULL,
  pin_verifier TEXT,
  pin_enabled INTEGER NOT NULL DEFAULT 0 CHECK (pin_enabled IN (0,1)),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1)),
  location_scope_mode TEXT NOT NULL DEFAULT 'all' CHECK (location_scope_mode IN ('all','selected')),
  auth_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  disabled_at TEXT,
  disabled_reason TEXT
);
CREATE TABLE auth_roles (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  system INTEGER NOT NULL DEFAULT 0 CHECK (system IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);
CREATE TABLE auth_user_roles (
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  role_id TEXT NOT NULL REFERENCES auth_roles(id),
  assigned_by TEXT REFERENCES auth_users(id),
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE auth_role_permissions (
  role_id TEXT NOT NULL REFERENCES auth_roles(id),
  permission_key TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('allow','deny')),
  PRIMARY KEY (role_id, permission_key)
);
CREATE TABLE auth_user_permission_overrides (
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  permission_key TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('allow','deny')),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, permission_key)
);
CREATE TABLE auth_user_location_scopes (
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  PRIMARY KEY (user_id, location_id)
);
CREATE TABLE auth_devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('counter','backoffice','owner_remote')),
  location_id INTEGER REFERENCES locations(id),
  status TEXT NOT NULL CHECK (status IN ('active','revoked')),
  secret_hash TEXT NOT NULL,
  enrolled_by TEXT REFERENCES auth_users(id),
  enrolled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at TEXT,
  revocation_reason TEXT
);
CREATE TABLE auth_device_enrollments (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  code_salt TEXT NOT NULL,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL CHECK (device_type IN ('counter','backoffice','owner_remote')),
  location_id INTEGER REFERENCES locations(id),
  created_by TEXT NOT NULL REFERENCES auth_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_device_id TEXT REFERENCES auth_devices(id)
);
CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id),
  device_id TEXT NOT NULL REFERENCES auth_devices(id),
  token_hash TEXT NOT NULL UNIQUE,
  csrf_hash TEXT NOT NULL,
  auth_version INTEGER NOT NULL,
  is_remote INTEGER NOT NULL DEFAULT 0 CHECK (is_remote IN (0,1)),
  credential_kind TEXT NOT NULL DEFAULT 'password' CHECK (credential_kind IN ('password','pin')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  idle_expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revocation_reason TEXT
);
CREATE TABLE auth_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE auth_login_throttle (
  username_key TEXT NOT NULL,
  device_id TEXT NOT NULL,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (username_key, device_id)
);
CREATE TABLE auth_policy_rules (
  id TEXT PRIMARY KEY,
  action_type TEXT NOT NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('global','role','user')),
  subject_id TEXT,
  location_id INTEGER REFERENCES locations(id),
  metric TEXT NOT NULL DEFAULT 'amount_minor',
  operator TEXT NOT NULL DEFAULT 'gt' CHECK (operator IN ('gt')),
  limit_value TEXT,
  requires_approval INTEGER NOT NULL DEFAULT 0 CHECK (requires_approval IN (0,1)),
  deny INTEGER NOT NULL DEFAULT 0 CHECK (deny IN (0,1)),
  priority INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  action_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','expired','cancelled','revoked','consumed')),
  payload_version INTEGER NOT NULL,
  payload_hash TEXT NOT NULL,
  payload_snapshot_json TEXT NOT NULL,
  payload_summary_json TEXT NOT NULL,
  requester_user_id TEXT NOT NULL REFERENCES auth_users(id),
  requester_session_id TEXT NOT NULL,
  requester_device_id TEXT NOT NULL,
  requester_location_id INTEGER,
  request_reason TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  approver_user_id TEXT REFERENCES auth_users(id),
  approver_session_id TEXT,
  approver_device_id TEXT,
  decision_reason TEXT,
  decided_at TEXT,
  code_hash TEXT,
  code_salt TEXT,
  code_expires_at TEXT,
  wrong_attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  consumed_by TEXT,
  consumed_session_id TEXT,
  consume_idempotency_key TEXT UNIQUE,
  revoked_at TEXT,
  revoked_by TEXT,
  revoke_reason TEXT
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  actor_user_id TEXT,
  actor_session_id TEXT,
  actor_device_id TEXT,
  location_id INTEGER,
  is_remote INTEGER CHECK (is_remote IS NULL OR is_remote IN (0,1)),
  action TEXT NOT NULL,
  object_type TEXT,
  object_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','error')),
  reason TEXT,
  before_json TEXT,
  after_json TEXT,
  payload_hash TEXT,
  approval_id TEXT,
  correlation_id TEXT,
  network_context_json TEXT
);
CREATE INDEX audit_events_action_idx ON audit_events(action, occurred_at);
CREATE INDEX audit_events_actor_idx ON audit_events(actor_user_id, occurred_at);
CREATE INDEX audit_events_object_idx ON audit_events(object_type, object_id, occurred_at);
CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events BEGIN
  SELECT RAISE(ABORT, 'audit immutable: append correction events instead');
END;
`;


const MIGRATION_0010 = `
CREATE TABLE receivable_reminder_configs (
  tenant_id TEXT PRIMARY KEY,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  send_time TEXT NOT NULL DEFAULT '07:00',
  h7_enabled INTEGER NOT NULL DEFAULT 1 CHECK (h7_enabled IN (0,1)),
  h1_enabled INTEGER NOT NULL DEFAULT 1 CHECK (h1_enabled IN (0,1)),
  due_today_enabled INTEGER NOT NULL DEFAULT 1 CHECK (due_today_enabled IN (0,1)),
  overdue_enabled INTEGER NOT NULL DEFAULT 1 CHECK (overdue_enabled IN (0,1)),
  privacy_mode TEXT NOT NULL DEFAULT 'ringkas' CHECK (privacy_mode IN ('ringkas','detail')),
  updated_by TEXT REFERENCES auth_users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO receivable_reminder_configs(tenant_id) VALUES ('local');

CREATE TABLE receivable_reminder_recipients (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'local',
  user_id TEXT REFERENCES auth_users(id),
  channel TEXT NOT NULL CHECK (channel IN ('in_app','telegram')),
  display_name TEXT NOT NULL,
  privacy_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (privacy_mode IN ('inherit','ringkas','detail')),
  scope_mode TEXT NOT NULL DEFAULT 'all' CHECK (scope_mode IN ('all','selected')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  telegram_chat_id TEXT,
  telegram_username TEXT,
  created_by TEXT REFERENCES auth_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at TEXT,
  revocation_reason TEXT
);
CREATE UNIQUE INDEX receivable_reminder_recipient_user_channel_idx
  ON receivable_reminder_recipients(tenant_id, user_id, channel)
  WHERE user_id IS NOT NULL AND status = 'active';
CREATE UNIQUE INDEX receivable_reminder_recipient_telegram_chat_idx
  ON receivable_reminder_recipients(tenant_id, telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL AND status = 'active';

CREATE TABLE receivable_reminder_recipient_locations (
  recipient_id TEXT NOT NULL REFERENCES receivable_reminder_recipients(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  PRIMARY KEY (recipient_id, location_id)
);

CREATE TABLE receivable_reminder_pairing_codes (
  id TEXT PRIMARY KEY,
  recipient_id TEXT NOT NULL REFERENCES receivable_reminder_recipients(id),
  code_hash TEXT NOT NULL UNIQUE,
  code_salt TEXT NOT NULL,
  created_by TEXT REFERENCES auth_users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by_chat_id TEXT
);

CREATE TABLE receivable_reminder_snoozes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'local',
  target_type TEXT NOT NULL CHECK (target_type IN ('invoice','customer')),
  target_id TEXT NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  snoozed_until TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES auth_users(id),
  actor_session_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at TEXT,
  revoked_by TEXT REFERENCES auth_users(id),
  revoke_reason TEXT
);
CREATE INDEX receivable_reminder_snoozes_target_idx
  ON receivable_reminder_snoozes(tenant_id, target_type, target_id, snoozed_until);

CREATE TABLE receivable_followups (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'local',
  invoice_id TEXT NOT NULL,
  customer_id TEXT,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('contacted','promise_to_pay','invoice_requested','dispute','no_response','other')),
  promise_date TEXT,
  note TEXT,
  actor_user_id TEXT NOT NULL REFERENCES auth_users(id),
  actor_session_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX receivable_followups_invoice_idx ON receivable_followups(tenant_id, invoice_id, created_at);
CREATE INDEX receivable_followups_customer_idx ON receivable_followups(tenant_id, customer_id, created_at);
CREATE TRIGGER receivable_followups_no_update BEFORE UPDATE ON receivable_followups BEGIN
  SELECT RAISE(ABORT, 'receivable followups immutable: append correction events instead');
END;
CREATE TRIGGER receivable_followups_no_delete BEFORE DELETE ON receivable_followups BEGIN
  SELECT RAISE(ABORT, 'receivable followups immutable: append correction events instead');
END;

CREATE TABLE receivable_reminder_deliveries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'local',
  recipient_id TEXT NOT NULL REFERENCES receivable_reminder_recipients(id),
  channel TEXT NOT NULL CHECK (channel IN ('in_app','telegram')),
  business_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed','cancelled','skipped_empty')),
  summary_json TEXT NOT NULL DEFAULT '{}',
  message_hash TEXT NOT NULL,
  error TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sent_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (tenant_id, recipient_id, channel, business_date)
);

CREATE TABLE receivable_reminder_outbox_items (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL REFERENCES receivable_reminder_deliveries(id),
  tenant_id TEXT NOT NULL DEFAULT 'local',
  location_id INTEGER NOT NULL REFERENCES locations(id),
  invoice_id TEXT NOT NULL,
  bucket TEXT NOT NULL CHECK (bucket IN ('h7','h1','due_today','overdue')),
  business_date TEXT NOT NULL,
  recipient_id TEXT NOT NULL REFERENCES receivable_reminder_recipients(id),
  channel TEXT NOT NULL CHECK (channel IN ('in_app','telegram')),
  amount REAL NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed','cancelled','skipped_paid','skipped_cancelled')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (tenant_id, location_id, invoice_id, bucket, business_date, recipient_id, channel)
);
CREATE INDEX receivable_reminder_outbox_status_idx ON receivable_reminder_outbox_items(status, business_date);

CREATE TABLE receivable_reminder_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'local',
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled','app_open','manual','test')),
  business_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success','failed','no_source','skipped')),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at TEXT,
  error TEXT,
  documents_count INTEGER NOT NULL DEFAULT 0 CHECK (documents_count >= 0),
  candidates_count INTEGER NOT NULL DEFAULT 0 CHECK (candidates_count >= 0),
  deliveries_created INTEGER NOT NULL DEFAULT 0 CHECK (deliveries_created >= 0),
  sent_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  actor_user_id TEXT REFERENCES auth_users(id),
  actor_session_id TEXT,
  actor_device_id TEXT
);
CREATE INDEX receivable_reminder_runs_status_idx ON receivable_reminder_runs(tenant_id, status, started_at);
`;

const MIGRATION_0011 = `
CREATE TABLE installation_identity (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  installation_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE backup_inventory (
  id TEXT PRIMARY KEY,
  installation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('manual','scheduled','pre_update','pre_restore','drill')),
  status TEXT NOT NULL CHECK (status IN ('created','verified','failed','quarantined','superseded')),
  app_version TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version > 0),
  snapshot_path TEXT NOT NULL,
  snapshot_sha256 TEXT NOT NULL CHECK (length(snapshot_sha256) = 64),
  snapshot_bytes INTEGER NOT NULL CHECK (snapshot_bytes >= 0),
  manifest_json TEXT NOT NULL,
  manifest_path TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL CHECK (length(manifest_sha256) = 64),
  authenticity_status TEXT NOT NULL CHECK (authenticity_status IN ('unverified','verified','failed','risk_accepted')),
  retention_class TEXT NOT NULL DEFAULT 'interval',
  investigation_hold INTEGER NOT NULL DEFAULT 0 CHECK (investigation_hold IN (0,1)),
  investigation_owner TEXT,
  investigation_review_at TEXT
);
CREATE INDEX backup_inventory_created_idx ON backup_inventory(created_at);
CREATE INDEX backup_inventory_installation_idx ON backup_inventory(installation_id, created_at);
CREATE TABLE backup_copies (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  created_at TEXT NOT NULL,
  created_by_user_id TEXT,
  copy_path TEXT NOT NULL UNIQUE,
  manifest_path TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  copy_kind TEXT NOT NULL CHECK (copy_kind IN ('local_working')),
  status TEXT NOT NULL CHECK (status IN ('created','verified','failed','quarantined'))
);
CREATE INDEX backup_copies_backup_idx ON backup_copies(backup_id, created_at);
CREATE TABLE backup_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  copy_id TEXT REFERENCES backup_copies(id),
  verified_at TEXT NOT NULL,
  actor_user_id TEXT,
  verification_kind TEXT NOT NULL CHECK (verification_kind IN ('snapshot','restore_file_drill')),
  hash_match INTEGER CHECK (hash_match IN (0,1) OR hash_match IS NULL),
  bytes_match INTEGER CHECK (bytes_match IN (0,1) OR bytes_match IS NULL),
  integrity_ok INTEGER CHECK (integrity_ok IN (0,1) OR integrity_ok IS NULL),
  foreign_key_ok INTEGER CHECK (foreign_key_ok IN (0,1) OR foreign_key_ok IS NULL),
  installation_match INTEGER CHECK (installation_match IN (0,1) OR installation_match IS NULL),
  schema_version INTEGER,
  app_version TEXT,
  semantic_counts_json TEXT,
  result TEXT NOT NULL CHECK (result IN ('pass','fail','blocked')),
  reason TEXT
);
CREATE INDEX backup_verifications_backup_idx ON backup_verifications(backup_id, verified_at);
CREATE TRIGGER backup_verifications_no_update BEFORE UPDATE ON backup_verifications BEGIN
  SELECT RAISE(ABORT, 'backup verification immutable: append a new verification instead');
END;
CREATE TRIGGER backup_verifications_no_delete BEFORE DELETE ON backup_verifications BEGIN
  SELECT RAISE(ABORT, 'backup verification immutable: append a new verification instead');
END;
CREATE TABLE restore_incarnations (
  id TEXT PRIMARY KEY,
  installation_id TEXT NOT NULL,
  backup_id TEXT REFERENCES backup_inventory(id),
  incident_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('prepared','continuity_required','active','aborted')),
  continuity_mode TEXT NOT NULL CHECK (continuity_mode IN ('fail_closed')),
  owner_risk_acceptance_json TEXT,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL
);
CREATE INDEX restore_incarnations_installation_idx ON restore_incarnations(installation_id, created_at);
CREATE TABLE continuity_markers (
  id TEXT PRIMARY KEY,
  incarnation_id TEXT NOT NULL REFERENCES restore_incarnations(id),
  marker_type TEXT NOT NULL CHECK (marker_type IN ('restore_gate','security_reconciliation','replay_suppression','activation')),
  state TEXT NOT NULL CHECK (state IN ('pending','released','blocked')),
  reason TEXT,
  created_at TEXT NOT NULL,
  released_at TEXT,
  released_by_user_id TEXT,
  UNIQUE (incarnation_id, marker_type)
);
`;

const MIGRATION_0020 = `
CREATE TABLE stock_balance_projection (
  item_id INTEGER NOT NULL REFERENCES items(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  qty REAL NOT NULL,
  movement_highwater_id INTEGER NOT NULL CHECK (movement_highwater_id >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (item_id, location_id)
);

INSERT INTO stock_balance_projection(item_id, location_id, qty, movement_highwater_id)
SELECT item_id, location_id, SUM(qty) AS qty, MAX(movement_id) AS movement_highwater_id
FROM (
  SELECT id AS movement_id, item_id, from_loc AS location_id, qty FROM movements WHERE qty < 0
  UNION ALL
  SELECT id AS movement_id, item_id, to_loc AS location_id, qty FROM movements WHERE qty > 0
) AS movement_deltas
GROUP BY item_id, location_id;

CREATE TRIGGER movements_stock_balance_projection_after_insert
AFTER INSERT ON movements
BEGIN
  INSERT INTO stock_balance_projection(item_id, location_id, qty, movement_highwater_id)
  VALUES (
    NEW.item_id,
    CASE WHEN NEW.qty < 0 THEN NEW.from_loc ELSE NEW.to_loc END,
    NEW.qty,
    NEW.id
  )
  ON CONFLICT(item_id, location_id) DO UPDATE SET
    qty = stock_balance_projection.qty + excluded.qty,
    movement_highwater_id = MAX(stock_balance_projection.movement_highwater_id, excluded.movement_highwater_id),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
END;
`;

function userVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
  return row?.user_version ?? 0;
}

export interface TypeScriptMigrationStep {
  readonly version: number;
  readonly label: string;
  readonly apply: (db: DatabaseSync) => void;
}

export interface ApplyMigrationsOptions {
  readonly typeScriptMigrations?: readonly TypeScriptMigrationStep[];
}

function validateTypeScriptMigrationSteps(steps: readonly TypeScriptMigrationStep[], targetVersion: number, currentVersion: number): readonly TypeScriptMigrationStep[] {
  if (targetVersion <= SCHEMA_VERSION) {
    if (steps.length > 0) throw new Error('TypeScript migration steps require a lane-local target beyond the current schema version');
    return [];
  }
  const laneBaseVersion = currentVersion < SCHEMA_VERSION ? SCHEMA_VERSION : currentVersion;
  const sorted = [...steps].sort((left, right) => left.version - right.version);
  if (targetVersion >= 901) {
    const laneLocalBaseVersion = currentVersion < 901 ? 900 : currentVersion;
    const expectedCount = targetVersion - laneLocalBaseVersion;
    if (sorted.length !== expectedCount) throw new Error(`lane-local target version ${String(targetVersion)} requires exactly ${String(expectedCount)} TypeScript migration step(s)`);
    for (const [index, step] of sorted.entries()) {
      const expectedVersion = laneLocalBaseVersion + index + 1;
      if (!Number.isInteger(step.version) || step.version !== expectedVersion) {
        throw new Error(`lane-local TypeScript migration steps must be contiguous from ${laneLocalBaseVersion + 1}; expected version ${expectedVersion}`);
      }
      if (step.label.trim().length === 0) throw new Error('TypeScript migration step label must be non-empty');
    }
    return sorted;
  }
  const expectedCount = targetVersion - laneBaseVersion;
  if (steps.length !== expectedCount) throw new Error(`target version ${String(targetVersion)} requires exactly ${String(expectedCount)} TypeScript migration step(s) beyond schema ${String(laneBaseVersion)}`);
  for (const [index, step] of sorted.entries()) {
    const expectedVersion = laneBaseVersion + index + 1;
    if (!Number.isInteger(step.version) || step.version !== expectedVersion) {
      throw new Error(`TypeScript migration steps must be contiguous from ${laneBaseVersion + 1}; expected version ${expectedVersion}`);
    }
    if (step.label.trim().length === 0) throw new Error('TypeScript migration step label must be non-empty');
  }
  return sorted;
}

export function applyMigrations(db: DatabaseSync, targetVersion: number = SCHEMA_VERSION, options: ApplyMigrationsOptions = {}): void {
  withSqliteBusyRetry(() => applyMigrationsOnce(db, targetVersion, options));
}

function applyMigrationsOnce(db: DatabaseSync, targetVersion: number, options: ApplyMigrationsOptions): void {
  if (!Number.isInteger(targetVersion) || targetVersion < 1) {
    throw new Error(`invalid migration target version: ${String(targetVersion)}`);
  }
  db.exec('PRAGMA busy_timeout = 5000');
  const currentVersion = userVersion(db);
  if (currentVersion > targetVersion) throw new Error(`database schema ${currentVersion} is newer than migration target ${targetVersion}`);
  const typeScriptMigrations = validateTypeScriptMigrationSteps(options.typeScriptMigrations ?? [], targetVersion, currentVersion);
  if (currentVersion === targetVersion) {
    db.exec('PRAGMA foreign_keys = ON');
    return;
  }
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN IMMEDIATE');
  try {
    const versionInTransaction = userVersion(db);
    if (versionInTransaction > targetVersion) throw new Error(`database schema ${versionInTransaction} is newer than migration target ${targetVersion}`);
    if (versionInTransaction < 1 && targetVersion >= 1) db.exec(MIGRATION_0001);
    if (versionInTransaction < 2 && targetVersion >= 2) db.exec(MIGRATION_0002);
    if (versionInTransaction < 3 && targetVersion >= 3) db.exec(MIGRATION_0003);
    if (versionInTransaction < 4 && targetVersion >= 4) db.exec(MIGRATION_0004);
    if (versionInTransaction < 5 && targetVersion >= 5) db.exec(MIGRATION_0005);
    if (versionInTransaction < 6 && targetVersion >= 6) db.exec(MIGRATION_0006);
    if (versionInTransaction < 7 && targetVersion >= 7) db.exec(MIGRATION_0007);
    if (versionInTransaction < 8 && targetVersion >= 8) db.exec(MIGRATION_0008);
    if (versionInTransaction < 9 && targetVersion >= 9) db.exec(MIGRATION_0009);
    if (versionInTransaction < 10 && targetVersion >= 10) db.exec(MIGRATION_0010);
    if (versionInTransaction < 11 && targetVersion >= 11) db.exec(MIGRATION_0011);
    if (versionInTransaction < 12 && targetVersion >= 12) db.exec(MIGRATION_0012);
    if (versionInTransaction < 13 && targetVersion >= 13) db.exec(MIGRATION_0013);
    if (versionInTransaction < 14 && targetVersion >= 14) db.exec(MIGRATION_0014);
    if (versionInTransaction < 15 && targetVersion >= 15) applyAttachmentMigration(db);
    if (versionInTransaction < 16 && targetVersion >= 16) db.exec(MIGRATION_0016);
    if (versionInTransaction < 17 && targetVersion >= 17) applyRefundReturnMigration(db);
    if (versionInTransaction < 18 && targetVersion >= 18) applyFraudMigration(db);
    if (versionInTransaction < 19 && targetVersion >= 19) applyBackupSubstrateMigration(db);
    if (versionInTransaction < 20 && targetVersion >= 20) db.exec(MIGRATION_0020);
    // v21 intentionally unused: the piutang-pagination lane evaluated its index needs and required no migration.
    if (versionInTransaction < 22 && targetVersion >= 22) applyCatalogHygieneMigration(db);
    if (versionInTransaction < 23 && targetVersion >= 23) db.exec(REPORT_AGGREGATION_MIGRATION_V23_SQL);
    if (versionInTransaction < 24 && targetVersion >= 24) applyReceivablesOutstandingProjectionMigration(db);
    if (versionInTransaction < 25 && targetVersion >= 25) applyFraudLineageMigration(db);
    for (const migration of typeScriptMigrations) {
      if (versionInTransaction < migration.version && targetVersion >= migration.version) migration.apply(db);
    }
    const violations = db.prepare('PRAGMA foreign_key_check').all();
    if (violations.length > 0) throw new Error('foreign key violations found during migration');
    db.exec(`PRAGMA user_version = ${targetVersion}`);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}
