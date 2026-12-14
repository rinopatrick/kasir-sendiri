import type { DatabaseSync } from 'node:sqlite';

export const RECEIVABLES_OUTSTANDING_PROJECTION_SCHEMA_VERSION = 24;

export const RECEIVABLES_OUTSTANDING_PROJECTION_V24_SQL = `
CREATE TABLE receivable_outstanding_projection (
  receivable_id TEXT PRIMARY KEY REFERENCES receivable_documents(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  origin_location_id INTEGER NOT NULL REFERENCES locations(id),
  initial_outstanding_minor INTEGER NOT NULL CHECK (initial_outstanding_minor > 0),
  allocated_minor INTEGER NOT NULL CHECK (allocated_minor >= 0),
  outstanding_minor INTEGER NOT NULL CHECK (outstanding_minor >= 0),
  cancelled_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (cancelled_amount_minor >= 0),
  last_payment_at TEXT,
  derived_status TEXT NOT NULL CHECK (derived_status IN ('open','partial','paid','cancelled')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO receivable_outstanding_projection(
  receivable_id, customer_id, origin_location_id, initial_outstanding_minor,
  allocated_minor, outstanding_minor, cancelled_amount_minor, last_payment_at, derived_status
)
WITH allocation_totals AS (
  SELECT
    pa.receivable_id,
    SUM(CASE WHEN pa.allocation_type = 'payment' THEN pa.amount_minor ELSE -pa.amount_minor END) AS allocated_minor,
    MAX(CASE WHEN pa.allocation_type = 'payment' THEN pd.received_at END) AS last_payment_at
  FROM receivable_payment_allocations pa
  JOIN receivable_payment_documents pd ON pd.id = pa.payment_document_id
  GROUP BY pa.receivable_id
)
SELECT
  rd.id,
  rd.customer_id,
  rd.origin_location_id,
  rd.initial_outstanding_minor,
  COALESCE(at.allocated_minor, 0),
  rd.initial_outstanding_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rc.cancelled_amount_minor, 0),
  COALESCE(rc.cancelled_amount_minor, 0),
  at.last_payment_at,
  CASE
    WHEN rc.id IS NOT NULL THEN 'cancelled'
    WHEN rd.initial_outstanding_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rc.cancelled_amount_minor, 0) = 0 THEN 'paid'
    WHEN COALESCE(at.allocated_minor, 0) > 0 THEN 'partial'
    ELSE 'open'
  END
FROM receivable_documents rd
LEFT JOIN allocation_totals at ON at.receivable_id = rd.id
LEFT JOIN receivable_document_cancellations rc ON rc.receivable_id = rd.id;

CREATE TRIGGER receivable_documents_outstanding_projection_after_insert
AFTER INSERT ON receivable_documents
BEGIN
  INSERT INTO receivable_outstanding_projection(
    receivable_id, customer_id, origin_location_id, initial_outstanding_minor,
    allocated_minor, outstanding_minor, cancelled_amount_minor, last_payment_at, derived_status
  ) VALUES (
    NEW.id, NEW.customer_id, NEW.origin_location_id, NEW.initial_outstanding_minor,
    0, NEW.initial_outstanding_minor, 0, NULL, 'open'
  );
END;

CREATE TRIGGER receivable_allocations_outstanding_projection_guard
BEFORE INSERT ON receivable_payment_allocations
BEGIN
  SELECT RAISE(ABORT, 'receivable outstanding projection row missing')
  WHERE NOT EXISTS (
    SELECT 1 FROM receivable_outstanding_projection WHERE receivable_id = NEW.receivable_id
  );
END;

CREATE TRIGGER receivable_allocations_outstanding_projection_after_insert
AFTER INSERT ON receivable_payment_allocations
BEGIN
  UPDATE receivable_outstanding_projection
  SET
    allocated_minor = allocated_minor + CASE WHEN NEW.allocation_type = 'payment' THEN NEW.amount_minor ELSE -NEW.amount_minor END,
    outstanding_minor = outstanding_minor - CASE WHEN NEW.allocation_type = 'payment' THEN NEW.amount_minor ELSE -NEW.amount_minor END,
    last_payment_at = CASE
      WHEN NEW.allocation_type <> 'payment' THEN last_payment_at
      WHEN last_payment_at IS NULL THEN (SELECT received_at FROM receivable_payment_documents WHERE id = NEW.payment_document_id)
      WHEN (SELECT received_at FROM receivable_payment_documents WHERE id = NEW.payment_document_id) > last_payment_at
        THEN (SELECT received_at FROM receivable_payment_documents WHERE id = NEW.payment_document_id)
      ELSE last_payment_at
    END,
    derived_status = CASE
      WHEN cancelled_amount_minor > 0 THEN 'cancelled'
      WHEN outstanding_minor - CASE WHEN NEW.allocation_type = 'payment' THEN NEW.amount_minor ELSE -NEW.amount_minor END = 0 THEN 'paid'
      WHEN allocated_minor + CASE WHEN NEW.allocation_type = 'payment' THEN NEW.amount_minor ELSE -NEW.amount_minor END > 0 THEN 'partial'
      ELSE 'open'
    END,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE receivable_id = NEW.receivable_id;
END;

CREATE TRIGGER receivable_cancellations_outstanding_projection_guard
BEFORE INSERT ON receivable_document_cancellations
BEGIN
  SELECT RAISE(ABORT, 'receivable outstanding projection row missing')
  WHERE NOT EXISTS (
    SELECT 1 FROM receivable_outstanding_projection WHERE receivable_id = NEW.receivable_id
  );
END;

CREATE TRIGGER receivable_cancellations_outstanding_projection_after_insert
AFTER INSERT ON receivable_document_cancellations
BEGIN
  UPDATE receivable_outstanding_projection
  SET
    cancelled_amount_minor = cancelled_amount_minor + NEW.cancelled_amount_minor,
    outstanding_minor = outstanding_minor - NEW.cancelled_amount_minor,
    derived_status = 'cancelled',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE receivable_id = NEW.receivable_id;
END;

DROP VIEW receivable_outstanding_derived;

CREATE VIEW receivable_outstanding_derived AS
SELECT
  receivable_id,
  customer_id,
  origin_location_id,
  initial_outstanding_minor,
  allocated_minor,
  outstanding_minor,
  last_payment_at,
  derived_status
FROM receivable_outstanding_projection;

CREATE INDEX receivable_documents_due_id_idx ON receivable_documents(due_date, id);
CREATE INDEX receivable_documents_origin_due_id_idx ON receivable_documents(origin_location_id, due_date, id);
DROP INDEX receivable_documents_customer_due_idx;
CREATE INDEX receivable_documents_customer_due_id_idx ON receivable_documents(customer_id, due_date, id);
CREATE INDEX receivable_outstanding_projection_customer_idx ON receivable_outstanding_projection(customer_id, receivable_id);
`;

export function applyReceivablesOutstandingProjectionMigration(db: DatabaseSync): void {
  db.exec(RECEIVABLES_OUTSTANDING_PROJECTION_V24_SQL);
}

export const receivablesOutstandingProjectionMigrationV24Step = Object.freeze({
  version: RECEIVABLES_OUTSTANDING_PROJECTION_SCHEMA_VERSION,
  label: 'receivables transactional outstanding projection',
  apply: applyReceivablesOutstandingProjectionMigration,
});
