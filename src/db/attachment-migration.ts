import type { DatabaseSync } from 'node:sqlite';

export const MIGRATION_0015 = `
CREATE TABLE attachment_blobs (
  sha256 TEXT PRIMARY KEY CHECK (length(sha256) = 64 AND sha256 GLOB '[0-9a-f]*'),
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  mime_type TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('active','quarantined')),
  first_seen_at TEXT NOT NULL,
  first_uploaded_by TEXT NOT NULL,
  first_uploaded_session_id TEXT,
  first_uploaded_device_id TEXT,
  first_uploaded_location_id INTEGER,
  quarantined_at TEXT,
  quarantined_by TEXT,
  quarantine_reason TEXT
);
CREATE TRIGGER attachment_blobs_no_delete BEFORE DELETE ON attachment_blobs BEGIN
  SELECT RAISE(ABORT, 'attachment blobs immutable: quarantine or retention purge requires a new approved spec');
END;
CREATE TRIGGER attachment_blobs_immutable_fields_no_update BEFORE UPDATE ON attachment_blobs
WHEN OLD.sha256 <> NEW.sha256
  OR OLD.byte_size <> NEW.byte_size
  OR OLD.mime_type <> NEW.mime_type
  OR OLD.storage_key <> NEW.storage_key
  OR OLD.first_seen_at <> NEW.first_seen_at
  OR OLD.first_uploaded_by <> NEW.first_uploaded_by
  OR IFNULL(OLD.first_uploaded_session_id, '') <> IFNULL(NEW.first_uploaded_session_id, '')
  OR IFNULL(OLD.first_uploaded_device_id, '') <> IFNULL(NEW.first_uploaded_device_id, '')
  OR IFNULL(OLD.first_uploaded_location_id, -1) <> IFNULL(NEW.first_uploaded_location_id, -1)
BEGIN
  SELECT RAISE(ABORT, 'attachment blob immutable fields cannot be edited');
END;

CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  blob_sha256 TEXT NOT NULL REFERENCES attachment_blobs(sha256),
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  capture_source TEXT NOT NULL CHECK (capture_source IN (
    'mobile_camera','desktop_camera','file_picker','unknown'
  )),
  normalization_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','quarantined','tombstoned')),
  review_state TEXT NOT NULL CHECK (review_state IN (
    'unreviewed','accepted_as_evidence','needs_replacement','rejected'
  )) DEFAULT 'unreviewed',
  uploaded_at TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  uploaded_session_id TEXT,
  uploaded_device_id TEXT,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  upload_idempotency_key TEXT NOT NULL UNIQUE,
  reviewed_at TEXT,
  reviewed_by TEXT,
  review_reason TEXT,
  tombstoned_at TEXT,
  tombstoned_by TEXT,
  tombstone_reason TEXT
);
CREATE INDEX attachments_blob_idx ON attachments(blob_sha256);
CREATE INDEX attachments_status_review_idx ON attachments(status, review_state);
CREATE TRIGGER attachments_no_delete BEFORE DELETE ON attachments BEGIN
  SELECT RAISE(ABORT, 'attachments immutable: tombstone instead of delete');
END;
CREATE TRIGGER attachments_immutable_fields_no_update BEFORE UPDATE ON attachments
WHEN OLD.id <> NEW.id
  OR OLD.blob_sha256 <> NEW.blob_sha256
  OR OLD.original_filename <> NEW.original_filename
  OR OLD.mime_type <> NEW.mime_type
  OR OLD.byte_size <> NEW.byte_size
  OR OLD.capture_source <> NEW.capture_source
  OR OLD.normalization_json <> NEW.normalization_json
  OR OLD.uploaded_at <> NEW.uploaded_at
  OR OLD.uploaded_by <> NEW.uploaded_by
  OR IFNULL(OLD.uploaded_session_id, '') <> IFNULL(NEW.uploaded_session_id, '')
  OR IFNULL(OLD.uploaded_device_id, '') <> IFNULL(NEW.uploaded_device_id, '')
  OR OLD.location_id <> NEW.location_id
  OR OLD.upload_idempotency_key <> NEW.upload_idempotency_key
BEGIN
  SELECT RAISE(ABORT, 'attachment immutable upload fields cannot be edited');
END;

CREATE TABLE attachment_links (
  id INTEGER PRIMARY KEY,
  attachment_id TEXT NOT NULL REFERENCES attachments(id),
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  linked_at TEXT NOT NULL,
  linked_by TEXT NOT NULL,
  linked_session_id TEXT,
  linked_device_id TEXT,
  link_idempotency_key TEXT NOT NULL UNIQUE,
  UNIQUE (attachment_id, object_type, object_id, purpose)
);
CREATE INDEX attachment_links_object_idx ON attachment_links(object_type, object_id, purpose);
CREATE TRIGGER attachment_links_no_update BEFORE UPDATE ON attachment_links BEGIN
  SELECT RAISE(ABORT, 'attachment links immutable: create a corrective link/event instead');
END;
CREATE TRIGGER attachment_links_no_delete BEFORE DELETE ON attachment_links BEGIN
  SELECT RAISE(ABORT, 'attachment links immutable: tombstone attachment instead');
END;

CREATE TABLE attachment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  attachment_id TEXT NOT NULL REFERENCES attachments(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'created','linked','deduplicated','review_accepted','review_needs_replacement',
    'review_rejected','tombstoned','quarantined','bytes_read','integrity_missing','integrity_mismatch'
  )),
  actor_user_id TEXT,
  actor_session_id TEXT,
  actor_device_id TEXT,
  location_id INTEGER,
  reason TEXT,
  payload_json TEXT NOT NULL,
  event_idempotency_key TEXT UNIQUE
);
CREATE INDEX attachment_events_attachment_idx ON attachment_events(attachment_id, occurred_at);
CREATE TRIGGER attachment_events_no_update BEFORE UPDATE ON attachment_events BEGIN
  SELECT RAISE(ABORT, 'attachment events immutable');
END;
CREATE TRIGGER attachment_events_no_delete BEFORE DELETE ON attachment_events BEGIN
  SELECT RAISE(ABORT, 'attachment events immutable');
END;
`;

export function applyAttachmentMigration(db: DatabaseSync, migrationSql: string = MIGRATION_0015): void {
  const nested = db.isTransaction;
  if (nested) db.exec('SAVEPOINT attachment_migration');
  else db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(migrationSql);
    db.exec('PRAGMA user_version = 15');
    if (nested) db.exec('RELEASE attachment_migration');
    else db.exec('COMMIT');
  } catch (error) {
    if (nested) {
      db.exec('ROLLBACK TO attachment_migration');
      db.exec('RELEASE attachment_migration');
    } else {
      db.exec('ROLLBACK');
    }
    throw error;
  }
}
