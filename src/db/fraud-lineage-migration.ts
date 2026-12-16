import type { DatabaseSync } from 'node:sqlite';

export const MIGRATION_0025 = `
CREATE TRIGGER fraud_policy_active_lineage_insert BEFORE INSERT ON fraud_policy_active
WHEN NOT EXISTS (
  SELECT 1 FROM audit_events ae
  JOIN fraud_policy_versions v ON v.id = NEW.policy_version_id
  WHERE ae.id = NEW.activation_audit_id
    AND ae.action = 'fraud.policy.change'
    AND ae.object_type = 'fraud_policy_version'
    AND ae.object_id = CAST(NEW.policy_version_id AS TEXT)
    AND ae.outcome = 'success'
    AND ae.actor_user_id = NEW.activated_by_user_id
    AND v.activation_audit_id = NEW.activation_audit_id
    AND v.status = 'active'
    AND json_extract(ae.after_json, '$.activePolicyVersionId') = NEW.policy_version_id
)
BEGIN
  SELECT RAISE(ABORT, 'fraud policy activation requires audited lineage');
END;

CREATE TRIGGER fraud_policy_active_lineage_update BEFORE UPDATE ON fraud_policy_active
WHEN NOT EXISTS (
  SELECT 1 FROM audit_events ae
  JOIN fraud_policy_versions v ON v.id = NEW.policy_version_id
  WHERE ae.id = NEW.activation_audit_id
    AND ae.action = 'fraud.policy.change'
    AND ae.object_type = 'fraud_policy_version'
    AND ae.object_id = CAST(NEW.policy_version_id AS TEXT)
    AND ae.outcome = 'success'
    AND ae.actor_user_id = NEW.activated_by_user_id
    AND v.activation_audit_id = NEW.activation_audit_id
    AND v.status = 'active'
    AND json_extract(ae.after_json, '$.activePolicyVersionId') = NEW.policy_version_id
)
BEGIN
  SELECT RAISE(ABORT, 'fraud policy activation requires audited lineage');
END;

CREATE TRIGGER fraud_policy_versions_lineage_immutable BEFORE UPDATE ON fraud_policy_versions
WHEN OLD.activation_audit_id IS NOT NULL
  AND (NEW.activation_audit_id IS NULL OR NEW.activation_audit_id <> OLD.activation_audit_id)
BEGIN
  SELECT RAISE(ABORT, 'fraud policy activation lineage immutable once set');
END;

CREATE TABLE fraud_finding_reviews_v25 (
  id INTEGER PRIMARY KEY,
  finding_id INTEGER NOT NULL REFERENCES fraud_findings(id),
  previous_review_id INTEGER REFERENCES fraud_finding_reviews(id),
  disposition TEXT NOT NULL CHECK (disposition IN ('acknowledged','investigating','explained','escalated')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  reviewer_user_id TEXT NOT NULL,
  reviewer_session_id TEXT,
  reviewer_device_id TEXT,
  reviewed_at TEXT NOT NULL,
  audit_event_id INTEGER NOT NULL REFERENCES audit_events(id)
);

INSERT INTO fraud_finding_reviews_v25(
  id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id, reviewer_device_id, reviewed_at, audit_event_id
)
SELECT r.id, r.finding_id, r.previous_review_id, r.disposition, r.reason, r.reviewer_user_id, r.reviewer_session_id, r.reviewer_device_id, r.reviewed_at, r.audit_event_id
FROM fraud_finding_reviews r
WHERE r.audit_event_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM audit_events ae
    WHERE ae.id = r.audit_event_id
      AND ae.action = 'fraud.review'
      AND ae.object_type = 'fraud_finding'
      AND ae.object_id = CAST(r.finding_id AS TEXT)
      AND ae.outcome = 'success'
      AND ae.actor_user_id = r.reviewer_user_id
  )
ORDER BY r.id;

CREATE TABLE fraud_finding_reviews_quarantine (
  id INTEGER PRIMARY KEY,
  finding_id INTEGER NOT NULL,
  previous_review_id INTEGER,
  disposition TEXT NOT NULL,
  reason TEXT NOT NULL,
  reviewer_user_id TEXT NOT NULL,
  reviewer_session_id TEXT,
  reviewer_device_id TEXT,
  reviewed_at TEXT NOT NULL,
  audit_event_id INTEGER,
  quarantine_reason TEXT NOT NULL,
  quarantined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO fraud_finding_reviews_quarantine(
  id, finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id, reviewer_device_id, reviewed_at, audit_event_id, quarantine_reason
)
SELECT r.id, r.finding_id, r.previous_review_id, r.disposition, r.reason, r.reviewer_user_id, r.reviewer_session_id, r.reviewer_device_id, r.reviewed_at, r.audit_event_id,
  CASE
    WHEN r.audit_event_id IS NULL THEN 'missing audit_event_id: direct-SQL review insert without audited reviewer identity'
    ELSE 'orphaned audit lineage: referenced audit event missing or mismatched with finding and reviewer'
  END
FROM fraud_finding_reviews r
WHERE r.audit_event_id IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM audit_events ae
    WHERE ae.id = r.audit_event_id
      AND ae.action = 'fraud.review'
      AND ae.object_type = 'fraud_finding'
      AND ae.object_id = CAST(r.finding_id AS TEXT)
      AND ae.outcome = 'success'
      AND ae.actor_user_id = r.reviewer_user_id
  )
ORDER BY r.id;

DROP TABLE fraud_finding_reviews;
ALTER TABLE fraud_finding_reviews_v25 RENAME TO fraud_finding_reviews;

UPDATE fraud_finding_reviews SET previous_review_id = NULL
WHERE previous_review_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM fraud_finding_reviews p WHERE p.id = fraud_finding_reviews.previous_review_id);

CREATE INDEX fraud_finding_reviews_finding_idx ON fraud_finding_reviews(finding_id, reviewed_at, id);

CREATE TRIGGER fraud_finding_reviews_no_update BEFORE UPDATE ON fraud_finding_reviews BEGIN
  SELECT RAISE(ABORT, 'fraud finding reviews immutable: append a new review instead');
END;
CREATE TRIGGER fraud_finding_reviews_no_delete BEFORE DELETE ON fraud_finding_reviews BEGIN
  SELECT RAISE(ABORT, 'fraud finding reviews immutable: append a new review instead');
END;

CREATE TRIGGER fraud_finding_reviews_lineage_insert BEFORE INSERT ON fraud_finding_reviews
WHEN NOT EXISTS (
  SELECT 1 FROM audit_events ae
  WHERE ae.id = NEW.audit_event_id
    AND ae.action = 'fraud.review'
    AND ae.object_type = 'fraud_finding'
    AND ae.object_id = CAST(NEW.finding_id AS TEXT)
    AND ae.outcome = 'success'
    AND ae.actor_user_id = NEW.reviewer_user_id
    AND ae.actor_session_id IS NEW.reviewer_session_id
    AND ae.actor_device_id IS NEW.reviewer_device_id
    AND (
      json_extract(ae.after_json, '$.disposition') = NEW.disposition
      OR (json_extract(ae.after_json, '$.disposition') = 'reviewed' AND NEW.disposition = 'acknowledged')
      OR (json_extract(ae.after_json, '$.disposition') = 'false-positive' AND NEW.disposition = 'explained')
    )
    AND json_extract(ae.after_json, '$.previousReviewId') IS NEW.previous_review_id
)
BEGIN
  SELECT RAISE(ABORT, 'fraud review requires matching audited reviewer identity');
END;

CREATE TRIGGER fraud_finding_reviews_quarantine_no_update BEFORE UPDATE ON fraud_finding_reviews_quarantine BEGIN
  SELECT RAISE(ABORT, 'quarantined fraud reviews immutable evidence');
END;
CREATE TRIGGER fraud_finding_reviews_quarantine_no_delete BEFORE DELETE ON fraud_finding_reviews_quarantine BEGIN
  SELECT RAISE(ABORT, 'quarantined fraud reviews immutable evidence');
END;
`;

export function applyFraudLineageMigration(db: DatabaseSync, migrationSql: string = MIGRATION_0025): void {
  const nested = db.isTransaction;
  if (nested) db.exec('SAVEPOINT fraud_lineage_migration');
  else db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(migrationSql);
    if (nested) db.exec('RELEASE fraud_lineage_migration');
    else db.exec('COMMIT');
  } catch (error) {
    if (nested) {
      db.exec('ROLLBACK TO fraud_lineage_migration');
      db.exec('RELEASE fraud_lineage_migration');
    } else {
      db.exec('ROLLBACK');
    }
    throw error;
  }
}
