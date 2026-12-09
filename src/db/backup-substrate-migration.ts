// Lane-local/non-final backup substrate migration (BR01).
// ORCHESTRATOR LOCK: v19 numbering is provisional to this lane only; renumber at integration
// against main without changing semantics. This migration is additive and must not alter
// existing financial tables or money/quantity representations.
import type { DatabaseSync } from 'node:sqlite';

export const BACKUP_SUBSTRATE_MIGRATION_BR01 = `ALTER TABLE backup_inventory ADD COLUMN backup_sequence INTEGER NOT NULL DEFAULT 0 CHECK (backup_sequence >= 0);
CREATE UNIQUE INDEX backup_inventory_backup_sequence_idx
  ON backup_inventory(installation_id, backup_sequence) WHERE backup_sequence > 0;

CREATE TABLE backup_key_epochs (
  id TEXT PRIMARY KEY,
  key_kind TEXT NOT NULL CHECK (key_kind IN ('recovery','signing')),
  public_key_pem TEXT NOT NULL,
  public_key_fingerprint TEXT NOT NULL UNIQUE CHECK (length(public_key_fingerprint) = 64),
  status TEXT NOT NULL CHECK (status IN ('active','retired','compromised')),
  owner_decision_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT,
  retired_at TEXT,
  compromise_reason TEXT
);
CREATE UNIQUE INDEX backup_key_epochs_one_active_kind_idx
  ON backup_key_epochs(key_kind) WHERE status = 'active';

CREATE TABLE backup_key_custody_attestations (
  id TEXT PRIMARY KEY,
  key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  copy_label TEXT NOT NULL,
  storage_class TEXT NOT NULL CHECK (storage_class IN ('offline_usb','paper_backup','hardware_token','owner_controlled_other')),
  custodian_label TEXT NOT NULL,
  separation_assertion TEXT NOT NULL CHECK (length(separation_assertion) >= 20),
  attested_at TEXT NOT NULL,
  attested_by_user_id TEXT NOT NULL,
  UNIQUE (key_epoch_id, copy_label)
);
CREATE TRIGGER backup_key_custody_attestations_no_update BEFORE UPDATE ON backup_key_custody_attestations BEGIN
  SELECT RAISE(ABORT, 'backup key custody attestations immutable: append a correction attestation instead');
END;
CREATE TRIGGER backup_key_custody_attestations_no_delete BEFORE DELETE ON backup_key_custody_attestations BEGIN
  SELECT RAISE(ABORT, 'backup key custody attestations immutable: append a correction attestation instead');
END;

CREATE TABLE backup_payload_protection (
  backup_id TEXT PRIMARY KEY REFERENCES backup_inventory(id),
  payload_format_version INTEGER NOT NULL CHECK (payload_format_version = 1),
  payload_path TEXT NOT NULL UNIQUE,
  payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256) = 64),
  payload_bytes INTEGER NOT NULL CHECK (payload_bytes >= 0),
  plaintext_sha256 TEXT NOT NULL CHECK (length(plaintext_sha256) = 64),
  plaintext_bytes INTEGER NOT NULL CHECK (plaintext_bytes >= 0),
  encryption_algorithm TEXT NOT NULL CHECK (encryption_algorithm = 'RSA_OAEP_SHA256+AES_256_GCM'),
  recovery_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  wrapped_dek_sha256 TEXT NOT NULL CHECK (length(wrapped_dek_sha256) = 64),
  signature_algorithm TEXT NOT NULL CHECK (signature_algorithm = 'Ed25519'),
  signature TEXT NOT NULL,
  signing_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  signed_manifest_sha256 TEXT NOT NULL CHECK (length(signed_manifest_sha256) = 64),
  artifact_coverage TEXT NOT NULL CHECK (artifact_coverage IN (
    'database_only_no_external_bytes_claimed',
    'database_plus_interface_manifest_only',
    'database_plus_external_bytes'
  )),
  created_at TEXT NOT NULL,
  created_by_actor_id TEXT NOT NULL
);

CREATE TABLE backup_protected_verifications (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  copy_package_id TEXT REFERENCES backup_copy_packages(id),
  verified_at TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  verification_kind TEXT NOT NULL CHECK (verification_kind IN (
    'protected_package','catalog_anchor','copy_package','restore_file_drill','tamper_negative'
  )),
  result TEXT NOT NULL CHECK (result IN ('pass','fail','blocked')),
  payload_hash_match INTEGER CHECK (payload_hash_match IS NULL OR payload_hash_match IN (0,1)),
  manifest_hash_match INTEGER CHECK (manifest_hash_match IS NULL OR manifest_hash_match IN (0,1)),
  signature_valid INTEGER CHECK (signature_valid IS NULL OR signature_valid IN (0,1)),
  catalog_anchor_valid INTEGER CHECK (catalog_anchor_valid IS NULL OR catalog_anchor_valid IN (0,1)),
  artifact_scan_result TEXT CHECK (artifact_scan_result IS NULL OR artifact_scan_result IN ('pass','skipped_interface_only','fail')),
  reason TEXT,
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json))
);
CREATE INDEX backup_protected_verifications_backup_idx ON backup_protected_verifications(backup_id, verified_at);
CREATE TRIGGER backup_protected_verifications_no_update BEFORE UPDATE ON backup_protected_verifications BEGIN
  SELECT RAISE(ABORT, 'backup protected verification immutable: append a new verification instead');
END;
CREATE TRIGGER backup_protected_verifications_no_delete BEFORE DELETE ON backup_protected_verifications BEGIN
  SELECT RAISE(ABORT, 'backup protected verification immutable: append a new verification instead');
END;

CREATE TABLE backup_catalog_configs (
  id TEXT PRIMARY KEY,
  catalog_path TEXT NOT NULL UNIQUE,
  owner_controlled INTEGER NOT NULL CHECK (owner_controlled IN (0,1)),
  write_protected INTEGER NOT NULL CHECK (write_protected IN (0,1)),
  offsite_or_separated INTEGER NOT NULL CHECK (offsite_or_separated IN (0,1)),
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  owner_approved INTEGER NOT NULL DEFAULT 0 CHECK (owner_approved IN (0,1)),
  owner_decision_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  retired_at TEXT
);

CREATE TABLE backup_catalog_anchors (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  anchor_kind TEXT NOT NULL CHECK (anchor_kind IN ('manifest','verification')),
  anchor_payload_sha256 TEXT NOT NULL CHECK (length(anchor_payload_sha256) = 64),
  catalog_sequence INTEGER NOT NULL CHECK (catalog_sequence > 0),
  backup_sequence INTEGER NOT NULL CHECK (backup_sequence > 0),
  previous_anchor_sha256 TEXT NOT NULL CHECK (length(previous_anchor_sha256) = 64),
  anchor_sha256 TEXT NOT NULL CHECK (length(anchor_sha256) = 64),
  signature TEXT NOT NULL,
  signing_key_fingerprint TEXT NOT NULL CHECK (length(signing_key_fingerprint) = 64),
  catalog_path TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('written','verified','failed','refused')),
  error TEXT,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  actor_id TEXT NOT NULL
);
CREATE INDEX backup_catalog_anchors_backup_idx ON backup_catalog_anchors(backup_id, anchor_kind, created_at);

CREATE TABLE backup_copy_destinations (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('usb_rotation_a','usb_rotation_b','offline_write_protected','offsite_encrypted','catalog')),
  root_path TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  owner_approved INTEGER NOT NULL DEFAULT 0 CHECK (owner_approved IN (0,1)),
  approved_by_user_id TEXT,
  approved_at TEXT,
  media_rotation_group TEXT,
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  retired_at TEXT,
  retired_by_user_id TEXT
);

CREATE TABLE backup_copy_packages (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  destination_id TEXT NOT NULL REFERENCES backup_copy_destinations(id),
  copy_role TEXT NOT NULL CHECK (copy_role IN ('usb_rotation','offline_write_protected','offsite_encrypted','catalog_anchor')),
  package_path TEXT NOT NULL UNIQUE,
  manifest_path TEXT NOT NULL,
  signature_path TEXT NOT NULL,
  package_sha256 TEXT NOT NULL CHECK (length(package_sha256) = 64),
  package_bytes INTEGER NOT NULL CHECK (package_bytes >= 0),
  manifest_sha256 TEXT NOT NULL CHECK (length(manifest_sha256) = 64),
  status TEXT NOT NULL CHECK (status IN ('created','verified','failed','quarantined','retirement_pending','retired')),
  encryption_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  signing_key_epoch_id TEXT NOT NULL REFERENCES backup_key_epochs(id),
  created_at TEXT NOT NULL,
  created_by_actor_id TEXT NOT NULL,
  verified_at TEXT
);
CREATE INDEX backup_copy_packages_backup_idx ON backup_copy_packages(backup_id, created_at);
CREATE INDEX backup_copy_packages_destination_idx ON backup_copy_packages(destination_id, created_at);

CREATE TABLE backup_custody_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  copy_package_id TEXT REFERENCES backup_copy_packages(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'package_created','catalog_anchor_written','copy_started','copy_verified','copy_failed',
    'media_rotated_in','media_rotated_out','write_protect_asserted','retention_hold_applied',
    'retention_hold_released','retirement_recommended','retirement_executed','catalog_anchor_verified'
  )),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','service','system')),
  actor_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  previous_event_hash TEXT CHECK (previous_event_hash IS NULL OR length(previous_event_hash) = 64),
  event_hash TEXT NOT NULL UNIQUE CHECK (length(event_hash) = 64),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json))
);
CREATE TRIGGER backup_custody_events_no_update BEFORE UPDATE ON backup_custody_events BEGIN
  SELECT RAISE(ABORT, 'backup custody events immutable: append a correction event instead');
END;
CREATE TRIGGER backup_custody_events_no_delete BEFORE DELETE ON backup_custody_events BEGIN
  SELECT RAISE(ABORT, 'backup custody events immutable: append a correction event instead');
END;

CREATE TABLE backup_scheduler_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  snapshot_interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (snapshot_interval_minutes BETWEEN 15 AND 1440),
  second_media_lag_minutes INTEGER NOT NULL DEFAULT 60 CHECK (second_media_lag_minutes BETWEEN 15 AND 1440),
  offline_offsite_grace_minutes INTEGER NOT NULL DEFAULT 60 CHECK (offline_offsite_grace_minutes BETWEEN 0 AND 720),
  daily_copy_target_hour_local INTEGER NOT NULL DEFAULT 21 CHECK (daily_copy_target_hour_local BETWEEN 0 AND 23),
  updated_at TEXT NOT NULL,
  updated_by_actor_id TEXT
);
INSERT INTO backup_scheduler_state(id, enabled, updated_at)
VALUES (1, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now'));

CREATE TABLE backup_scheduler_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger_kind TEXT NOT NULL CHECK (trigger_kind IN ('manual_cli','scheduled_tick','startup_catchup')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('succeeded','failed','skipped_disabled','skipped_not_due','failed_closed')),
  actor_service_id TEXT NOT NULL,
  backup_id TEXT REFERENCES backup_inventory(id),
  error TEXT
);

CREATE TABLE backup_staleness_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tier TEXT NOT NULL CHECK (tier IN ('local_snapshot','second_media','offline_or_offsite')),
  event_type TEXT NOT NULL CHECK (event_type IN ('missed','recovered')),
  due_at TEXT NOT NULL,
  detected_at TEXT NOT NULL,
  backup_id TEXT REFERENCES backup_inventory(id),
  copy_package_id TEXT REFERENCES backup_copy_packages(id),
  reason TEXT NOT NULL,
  details_json TEXT NOT NULL CHECK (json_valid(details_json))
);
CREATE TRIGGER backup_staleness_events_no_update BEFORE UPDATE ON backup_staleness_events BEGIN
  SELECT RAISE(ABORT, 'backup staleness events immutable');
END;
CREATE TRIGGER backup_staleness_events_no_delete BEFORE DELETE ON backup_staleness_events BEGIN
  SELECT RAISE(ABORT, 'backup staleness events immutable');
END;

CREATE TABLE backup_restore_drill_runs (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_inventory(id),
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  operator_user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pass','fail','blocked')),
  authenticity_result TEXT NOT NULL CHECK (authenticity_result IN ('pass','fail','blocked')),
  integrity_ok INTEGER CHECK (integrity_ok IS NULL OR integrity_ok IN (0,1)),
  foreign_key_ok INTEGER CHECK (foreign_key_ok IS NULL OR foreign_key_ok IN (0,1)),
  artifact_scan_result TEXT NOT NULL CHECK (artifact_scan_result IN ('pass','skipped_interface_only','fail')),
  negative_tamper_result TEXT NOT NULL CHECK (negative_tamper_result IN ('pass','fail','not_run')),
  continuity_enforcement_result TEXT NOT NULL CHECK (continuity_enforcement_result IN ('pass','fail','not_run')),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  semantic_counts_json TEXT NOT NULL CHECK (json_valid(semantic_counts_json)),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  error TEXT
);

CREATE TABLE restore_security_evidence (
  id TEXT PRIMARY KEY,
  incarnation_id TEXT NOT NULL REFERENCES restore_incarnations(id),
  evidence_kind TEXT NOT NULL CHECK (evidence_kind IN (
    'session_revocation','enrollment_invalidation','approval_invalidation','throttle_snapshot',
    'throttle_reapply_decision','device_trust_review','credential_rotation_decision','operator_smoke_test'
  )),
  status TEXT NOT NULL CHECK (status IN ('pending','completed','blocked','not_applicable')),
  evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  completed_at TEXT,
  completed_by_user_id TEXT,
  UNIQUE (incarnation_id, evidence_kind)
);

CREATE TABLE restore_continuity_states (
  incarnation_id TEXT PRIMARY KEY REFERENCES restore_incarnations(id),
  mode TEXT NOT NULL CHECK (mode IN ('fail_closed','counter_sales_with_marker','full_freeze')),
  incident_id TEXT,
  smoke_test_completed INTEGER NOT NULL DEFAULT 0 CHECK (smoke_test_completed IN (0,1)),
  full_freeze_reason TEXT,
  updated_at TEXT NOT NULL,
  updated_by_user_id TEXT NOT NULL
);

CREATE TABLE first_trusted_device_ceremonies (
  id TEXT PRIMARY KEY,
  incarnation_id TEXT NOT NULL REFERENCES restore_incarnations(id),
  device_enrollment_id TEXT NOT NULL UNIQUE REFERENCES auth_device_enrollments(id),
  owner_user_id TEXT NOT NULL,
  witness_label TEXT NOT NULL,
  local_console_assertion TEXT NOT NULL CHECK (length(local_console_assertion) >= 20),
  operator_attended INTEGER NOT NULL CHECK (operator_attended = 1),
  other_device_review_required INTEGER NOT NULL DEFAULT 1 CHECK (other_device_review_required = 1),
  status TEXT NOT NULL CHECK (status IN ('created','consumed','cancelled')),
  created_at TEXT NOT NULL,
  consumed_device_id TEXT REFERENCES auth_devices(id)
);
`;

export function applyBackupSubstrateMigration(db: DatabaseSync): void {
  db.exec(BACKUP_SUBSTRATE_MIGRATION_BR01);
}
