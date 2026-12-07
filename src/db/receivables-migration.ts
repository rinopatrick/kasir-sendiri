export const MIGRATION_0014 = `
ALTER TABLE payment_channels ADD COLUMN creates_receivable INTEGER NOT NULL DEFAULT 0 CHECK (creates_receivable IN (0,1));
ALTER TABLE payment_channels ADD COLUMN usable_for_receivable_payment INTEGER NOT NULL DEFAULT 1 CHECK (usable_for_receivable_payment IN (0,1));
ALTER TABLE payment_channels ADD COLUMN usable_for_credit_sale INTEGER NOT NULL DEFAULT 0 CHECK (usable_for_credit_sale IN (0,1));
ALTER TABLE payment_channels ADD COLUMN combination_policy_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(combination_policy_json));
INSERT INTO payment_channels(
  code, name, requires_bank, affects_cash_drawer, active, sort_order,
  creates_receivable, usable_for_receivable_payment, usable_for_credit_sale, combination_policy_json
) VALUES (
  'customer_credit', 'Kredit/Piutang', 0, 0, 1, 99,
  1, 0, 1, '{"role":"financing","monetary":false}'
);

ALTER TABLE sale_documents ADD COLUMN customer_id TEXT REFERENCES customers(id);
ALTER TABLE sale_documents ADD COLUMN total_tendered_minor INTEGER CHECK (total_tendered_minor IS NULL OR total_tendered_minor >= 0);
ALTER TABLE sale_documents ADD COLUMN total_financed_minor INTEGER CHECK (total_financed_minor IS NULL OR total_financed_minor >= 0);
ALTER TABLE sale_documents ADD COLUMN change_minor INTEGER CHECK (change_minor IS NULL OR change_minor >= 0);
CREATE INDEX sale_documents_customer_idx ON sale_documents(customer_id) WHERE customer_id IS NOT NULL;

CREATE TABLE receivable_documents (
  id TEXT PRIMARY KEY,
  document_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  source_type TEXT NOT NULL CHECK (source_type IN ('sale','opening_balance')),
  sale_ref TEXT REFERENCES sale_documents(ref_id),
  opening_balance_batch_id TEXT REFERENCES accounting_opening_balance_batches(id),
  opening_balance_line_no INTEGER,
  external_document_no TEXT,
  document_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  original_amount_minor INTEGER CHECK (original_amount_minor IS NULL OR original_amount_minor > 0),
  original_amount_unknown INTEGER NOT NULL DEFAULT 0 CHECK (original_amount_unknown IN (0,1)),
  initial_outstanding_minor INTEGER NOT NULL CHECK (initial_outstanding_minor > 0),
  currency_code TEXT NOT NULL DEFAULT 'IDR' CHECK (currency_code = 'IDR'),
  origin_location_id INTEGER NOT NULL REFERENCES locations(id),
  due_date_source TEXT NOT NULL CHECK (due_date_source IN ('transaction_override','customer','tier','global','migration')),
  policy_snapshot_json TEXT,
  policy_snapshot_hash TEXT,
  policy_input_hash TEXT,
  approval_id TEXT,
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  actor_location_id INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((original_amount_unknown = 1 AND original_amount_minor IS NULL) OR (original_amount_unknown = 0 AND original_amount_minor IS NOT NULL)),
  CHECK (source_type <> 'sale' OR original_amount_minor = initial_outstanding_minor),
  CHECK (
    (source_type = 'sale' AND sale_ref IS NOT NULL AND opening_balance_batch_id IS NULL AND opening_balance_line_no IS NULL AND original_amount_minor IS NOT NULL)
    OR
    (source_type = 'opening_balance' AND sale_ref IS NULL AND opening_balance_batch_id IS NOT NULL AND opening_balance_line_no IS NOT NULL)
  )
);
CREATE UNIQUE INDEX receivable_documents_sale_unique_idx ON receivable_documents(sale_ref) WHERE sale_ref IS NOT NULL;
CREATE UNIQUE INDEX receivable_documents_opening_unique_idx ON receivable_documents(opening_balance_batch_id, opening_balance_line_no) WHERE opening_balance_batch_id IS NOT NULL;
CREATE INDEX receivable_documents_customer_due_idx ON receivable_documents(customer_id, due_date);
CREATE INDEX receivable_documents_due_idx ON receivable_documents(due_date);
CREATE INDEX receivable_documents_origin_idx ON receivable_documents(origin_location_id, document_date);

CREATE TABLE receivable_payment_documents (
  id TEXT PRIMARY KEY,
  payment_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  document_kind TEXT NOT NULL CHECK (document_kind IN ('payment','reversal')),
  reversal_of_payment_id TEXT UNIQUE REFERENCES receivable_payment_documents(id),
  collection_context TEXT NOT NULL CHECK (collection_context IN ('counter','backoffice')),
  received_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  device_id TEXT NOT NULL,
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  overpayment_outcome TEXT NOT NULL CHECK (overpayment_outcome IN ('none','cash_change','rejected','deposit')),
  payment_policy_snapshot_json TEXT,
  payment_policy_snapshot_hash TEXT,
  total_tendered_minor INTEGER NOT NULL CHECK (total_tendered_minor >= 0),
  cash_change_minor INTEGER NOT NULL DEFAULT 0 CHECK (cash_change_minor >= 0),
  total_allocated_minor INTEGER NOT NULL CHECK (total_allocated_minor > 0),
  settlement_reference TEXT,
  reason TEXT,
  approval_id TEXT,
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  actor_location_id INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (document_kind <> 'reversal' OR reversal_of_payment_id IS NOT NULL),
  CHECK (collection_context <> 'backoffice' OR cash_session_id IS NULL),
  CHECK (total_tendered_minor - cash_change_minor = total_allocated_minor),
  CHECK (overpayment_outcome NOT IN ('rejected','deposit'))
);
CREATE INDEX receivable_payment_documents_customer_idx ON receivable_payment_documents(customer_id, received_at);
CREATE INDEX receivable_payment_documents_location_idx ON receivable_payment_documents(location_id, received_at);
CREATE INDEX receivable_payment_documents_cash_session_idx ON receivable_payment_documents(cash_session_id) WHERE cash_session_id IS NOT NULL;

CREATE TABLE receivable_payment_tenders (
  id TEXT NOT NULL UNIQUE,
  payment_document_id TEXT NOT NULL REFERENCES receivable_payment_documents(id),
  line_no INTEGER NOT NULL,
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  custody TEXT NOT NULL CHECK (custody IN ('cash_drawer','bank_direct','provider_custody')),
  bank_id INTEGER REFERENCES banks(id),
  gross_minor INTEGER NOT NULL CHECK (gross_minor > 0),
  change_minor INTEGER NOT NULL DEFAULT 0 CHECK (change_minor >= 0),
  settlement_bank_id INTEGER REFERENCES banks(id),
  settlement_reference TEXT,
  settlement_status TEXT NOT NULL DEFAULT 'unverified' CHECK (settlement_status IN ('unverified','reconciled','exception')),
  idempotency_key TEXT NOT NULL UNIQUE,
  PRIMARY KEY (payment_document_id, line_no)
);
CREATE INDEX receivable_payment_tenders_channel_idx ON receivable_payment_tenders(channel_code, custody);
CREATE INDEX receivable_payment_tenders_bank_idx ON receivable_payment_tenders(bank_id) WHERE bank_id IS NOT NULL;

CREATE TABLE receivable_payment_allocations (
  id TEXT NOT NULL UNIQUE,
  payment_document_id TEXT NOT NULL REFERENCES receivable_payment_documents(id),
  line_no INTEGER NOT NULL,
  receivable_id TEXT NOT NULL REFERENCES receivable_documents(id),
  allocation_type TEXT NOT NULL CHECK (allocation_type IN ('payment','reversal')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  origin_location_id INTEGER NOT NULL REFERENCES locations(id),
  journal_line_no INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (payment_document_id, line_no)
);
CREATE INDEX receivable_payment_allocations_receivable_idx ON receivable_payment_allocations(receivable_id, allocation_type);
CREATE INDEX receivable_payment_allocations_origin_idx ON receivable_payment_allocations(origin_location_id);

CREATE TABLE receivable_document_cancellations (
  id TEXT PRIMARY KEY,
  receivable_id TEXT NOT NULL UNIQUE REFERENCES receivable_documents(id),
  source_reversal_type TEXT NOT NULL,
  source_reversal_id TEXT NOT NULL,
  cancelled_amount_minor INTEGER NOT NULL CHECK (cancelled_amount_minor > 0),
  reason TEXT NOT NULL,
  approval_id TEXT,
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX receivable_document_cancellations_journal_idx ON receivable_document_cancellations(journal_id);

CREATE TRIGGER receivable_tenders_validate_insert BEFORE INSERT ON receivable_payment_tenders BEGIN
  SELECT RAISE(ABORT, 'credit financing channel cannot tender receivable payment')
  WHERE COALESCE((SELECT creates_receivable FROM payment_channels WHERE code = NEW.channel_code), 0) <> 0;
  SELECT RAISE(ABORT, 'payment channel is not usable for receivable payment')
  WHERE COALESCE((SELECT usable_for_receivable_payment FROM payment_channels WHERE code = NEW.channel_code), 0) <> 1;
END;

CREATE TRIGGER receivable_payment_reversal_target_validate BEFORE INSERT ON receivable_payment_documents
WHEN NEW.document_kind = 'reversal' BEGIN
  SELECT RAISE(ABORT, 'reversal target must be the original payment document')
  WHERE (SELECT document_kind FROM receivable_payment_documents WHERE id = NEW.reversal_of_payment_id) <> 'payment';
END;

CREATE TRIGGER receivable_allocations_validate_insert BEFORE INSERT ON receivable_payment_allocations BEGIN
  SELECT RAISE(ABORT, 'receivable allocation customer mismatch')
  WHERE (SELECT customer_id FROM receivable_documents WHERE id = NEW.receivable_id) <>
    (SELECT customer_id FROM receivable_payment_documents WHERE id = NEW.payment_document_id);
  SELECT RAISE(ABORT, 'receivable allocation origin location mismatch')
  WHERE (SELECT origin_location_id FROM receivable_documents WHERE id = NEW.receivable_id) <> NEW.origin_location_id;
  SELECT RAISE(ABORT, 'receivable allocation document kind mismatch')
  WHERE (SELECT document_kind FROM receivable_payment_documents WHERE id = NEW.payment_document_id) <> NEW.allocation_type;
END;

CREATE TRIGGER receivable_allocations_guard_amounts BEFORE INSERT ON receivable_payment_allocations BEGIN
  SELECT RAISE(ABORT, 'receivable allocation overallocates invoice')
  WHERE NEW.allocation_type = 'payment' AND NEW.amount_minor > (
    SELECT rd.initial_outstanding_minor
      - COALESCE((
          SELECT SUM(CASE WHEN pa.allocation_type = 'payment' THEN pa.amount_minor ELSE -pa.amount_minor END)
          FROM receivable_payment_allocations pa
          WHERE pa.receivable_id = rd.id
        ), 0)
      - COALESCE((SELECT rc.cancelled_amount_minor FROM receivable_document_cancellations rc WHERE rc.receivable_id = rd.id), 0)
    FROM receivable_documents rd
    WHERE rd.id = NEW.receivable_id
  );
  SELECT RAISE(ABORT, 'receivable reversal allocation exceeds paid allocation')
  WHERE NEW.allocation_type = 'reversal' AND NEW.amount_minor > COALESCE((
    SELECT SUM(CASE WHEN pa.allocation_type = 'payment' THEN pa.amount_minor ELSE -pa.amount_minor END)
    FROM receivable_payment_allocations pa
    WHERE pa.receivable_id = NEW.receivable_id
  ), 0);
END;

CREATE TRIGGER receivable_cancellation_validate_insert BEFORE INSERT ON receivable_document_cancellations BEGIN
  SELECT RAISE(ABORT, 'receivable cancellation forbidden after net positive payment')
  WHERE COALESCE((
    SELECT SUM(CASE WHEN pa.allocation_type = 'payment' THEN pa.amount_minor ELSE -pa.amount_minor END)
    FROM receivable_payment_allocations pa
    WHERE pa.receivable_id = NEW.receivable_id
  ), 0) > 0;
  SELECT RAISE(ABORT, 'receivable cancellation amount must equal outstanding')
  WHERE NEW.cancelled_amount_minor <> (
    SELECT rd.initial_outstanding_minor - COALESCE((
      SELECT SUM(CASE WHEN pa.allocation_type = 'payment' THEN pa.amount_minor ELSE -pa.amount_minor END)
      FROM receivable_payment_allocations pa
      WHERE pa.receivable_id = rd.id
    ), 0)
    FROM receivable_documents rd
    WHERE rd.id = NEW.receivable_id
  );
END;

CREATE TRIGGER receivable_documents_no_update BEFORE UPDATE ON receivable_documents BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_documents_no_delete BEFORE DELETE ON receivable_documents BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_payment_documents_no_update BEFORE UPDATE ON receivable_payment_documents BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_payment_documents_no_delete BEFORE DELETE ON receivable_payment_documents BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_payment_tenders_no_update BEFORE UPDATE ON receivable_payment_tenders BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_payment_tenders_no_delete BEFORE DELETE ON receivable_payment_tenders BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_payment_allocations_no_update BEFORE UPDATE ON receivable_payment_allocations BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_payment_allocations_no_delete BEFORE DELETE ON receivable_payment_allocations BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_document_cancellations_no_update BEFORE UPDATE ON receivable_document_cancellations BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER receivable_document_cancellations_no_delete BEFORE DELETE ON receivable_document_cancellations BEGIN
  SELECT RAISE(ABORT, 'receivable facts immutable: write reversal or correction rows instead');
END;

CREATE VIEW receivable_outstanding_derived AS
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
  rd.id AS receivable_id,
  rd.customer_id,
  rd.origin_location_id,
  rd.initial_outstanding_minor,
  COALESCE(at.allocated_minor, 0) AS allocated_minor,
  rd.initial_outstanding_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rc.cancelled_amount_minor, 0) AS outstanding_minor,
  at.last_payment_at,
  CASE
    WHEN rc.id IS NOT NULL THEN 'cancelled'
    WHEN rd.initial_outstanding_minor - COALESCE(at.allocated_minor, 0) - COALESCE(rc.cancelled_amount_minor, 0) = 0 THEN 'paid'
    WHEN COALESCE(at.allocated_minor, 0) > 0 THEN 'partial'
    ELSE 'open'
  END AS derived_status
FROM receivable_documents rd
LEFT JOIN allocation_totals at ON at.receivable_id = rd.id
LEFT JOIN receivable_document_cancellations rc ON rc.receivable_id = rd.id;

CREATE VIEW receivable_reminder_open_items AS
SELECT
  rd.id AS invoice_id,
  rd.customer_id,
  c.display_name AS customer_name,
  rd.origin_location_id AS location_id,
  rd.document_date,
  rd.due_date,
  rd.original_amount_minor,
  rd.original_amount_unknown,
  rod.outstanding_minor AS outstanding_amount_minor,
  CAST(rd.original_amount_minor AS REAL) / 100.0 AS original_amount,
  CAST(rod.outstanding_minor AS REAL) / 100.0 AS outstanding_amount,
  rod.derived_status AS status
FROM receivable_documents rd
JOIN customers c ON c.id = rd.customer_id
JOIN receivable_outstanding_derived rod ON rod.receivable_id = rd.id;

UPDATE accounting_posting_rule_sets
SET status = 'superseded'
WHERE source_type = 'sale' AND status = 'active';

INSERT INTO accounting_posting_rule_sets(id, source_type, version, status, canonical_hash, reason, created_by) VALUES
  ('rules-sale-v2', 'sale', 2, 'active', 'seed-sale-v2-receivables-origin-location', 'Require origin location dimensions for sale receivables', 'system'),
  ('rules-receivable-payment-v1', 'receivable_payment', 1, 'active', 'seed-receivable-payment-v1', 'Receivable payment posting rules', 'system'),
  ('rules-receivable-payment-reversal-v1', 'receivable_payment_reversal', 1, 'active', 'seed-receivable-payment-reversal-v1', 'Receivable payment reversal posting rules', 'system');

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.asset.cash', id, '["locationId","cashSessionId"]' FROM accounting_accounts WHERE code = '1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.asset.bank', id, '["locationId","bankId"]' FROM accounting_accounts WHERE code = '1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.asset.clearing', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code = '1020';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.asset.receivable', id, '["counterpartyType","counterpartyId","locationId","originLocationId"]' FROM accounting_accounts WHERE code = '1100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.discount', id, '["locationId"]' FROM accounting_accounts WHERE code = '4100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.revenue', id, '["locationId"]' FROM accounting_accounts WHERE code = '4000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.tax', id, '["locationId","taxRule"]' FROM accounting_accounts WHERE code = '2100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'sale.cogs', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '5000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v2', 'inventory.asset', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '1200';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-v1', 'receivable_payment.asset.cash', id, '["locationId","cashSessionId"]' FROM accounting_accounts WHERE code = '1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-v1', 'receivable_payment.asset.bank', id, '["locationId","bankId"]' FROM accounting_accounts WHERE code = '1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-v1', 'receivable_payment.asset.clearing', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code = '1020';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-v1', 'receivable_payment.asset.receivable', id, '["counterpartyType","counterpartyId","originLocationId"]' FROM accounting_accounts WHERE code = '1100';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-reversal-v1', 'receivable_payment.asset.cash', id, '["locationId","cashSessionId"]' FROM accounting_accounts WHERE code = '1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-reversal-v1', 'receivable_payment.asset.bank', id, '["locationId","bankId"]' FROM accounting_accounts WHERE code = '1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-reversal-v1', 'receivable_payment.asset.clearing', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code = '1020';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-receivable-payment-reversal-v1', 'receivable_payment.asset.receivable', id, '["counterpartyType","counterpartyId","originLocationId"]' FROM accounting_accounts WHERE code = '1100';
`;
