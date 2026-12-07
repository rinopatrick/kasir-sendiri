import type { DatabaseSync } from 'node:sqlite';

export const MIGRATION_0017 = `
CREATE TABLE sales_return_documents (
  id TEXT PRIMARY KEY,
  ref_id TEXT NOT NULL UNIQUE,
  receipt_mode TEXT NOT NULL CHECK (receipt_mode IN ('anchored','unanchored')),
  reference_sale_ref TEXT REFERENCES sale_documents(ref_id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  reason_category TEXT NOT NULL CHECK (reason_category IN ('customer_changed_mind','defective','wrong_item','pricing_error','expired','other')),
  reason_note TEXT NOT NULL,
  refund_total_minor INTEGER NOT NULL CHECK (refund_total_minor > 0),
  inventory_cost_total_minor INTEGER NOT NULL CHECK (inventory_cost_total_minor >= 0),
  journal_id TEXT NOT NULL UNIQUE REFERENCES accounting_journal_entries(id),
  approval_id TEXT REFERENCES approvals(id),
  payload_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((receipt_mode = 'anchored') = (reference_sale_ref IS NOT NULL))
);
CREATE INDEX sales_return_documents_sale_idx ON sales_return_documents(reference_sale_ref);
CREATE INDEX sales_return_documents_created_idx ON sales_return_documents(created_at, id);

CREATE TABLE sales_return_lines (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES sales_return_documents(id),
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  original_movement_id INTEGER REFERENCES movements(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled > 0),
  qty_text TEXT NOT NULL,
  unit_price_text TEXT NOT NULL,
  discount_percent_text TEXT NOT NULL,
  unit_cost_text TEXT,
  gross_reversal_minor INTEGER NOT NULL CHECK (gross_reversal_minor >= 0),
  discount_reversal_minor INTEGER NOT NULL CHECK (discount_reversal_minor >= 0),
  refund_minor INTEGER NOT NULL CHECK (refund_minor >= 0),
  cost_reversal_minor INTEGER NOT NULL CHECK (cost_reversal_minor >= 0),
  condition TEXT NOT NULL CHECK (condition IN ('sellable','damaged')),
  inventory_movement_id INTEGER UNIQUE REFERENCES movements(id),
  inspection_note TEXT,
  UNIQUE(return_id, line_no),
  UNIQUE(return_id, original_movement_id),
  CHECK (refund_minor = gross_reversal_minor - discount_reversal_minor),
  CHECK ((condition = 'sellable') = (inventory_movement_id IS NOT NULL)),
  CHECK (condition <> 'damaged' OR cost_reversal_minor = 0),
  CHECK (condition <> 'damaged' OR inspection_note IS NOT NULL)
);
CREATE INDEX sales_return_lines_original_movement_idx ON sales_return_lines(original_movement_id);
CREATE INDEX sales_return_lines_return_idx ON sales_return_lines(return_id, line_no);

CREATE TRIGGER sales_return_lines_anchor_validate
BEFORE INSERT ON sales_return_lines
BEGIN
  SELECT RAISE(ABORT, 'sales return line anchor mismatch')
  WHERE EXISTS (
    SELECT 1 FROM sales_return_documents d
    WHERE d.id = NEW.return_id AND (
      (d.receipt_mode = 'anchored' AND (
        NEW.original_movement_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM movements m
          WHERE m.id = NEW.original_movement_id AND m.ref_id = d.reference_sale_ref AND m.type = 'sale' AND m.item_id = NEW.item_id
        )
      )) OR
      (d.receipt_mode = 'unanchored' AND NEW.original_movement_id IS NOT NULL)
    )
  );
END;

CREATE TABLE refund_allocations (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES sales_return_documents(id),
  allocation_no INTEGER NOT NULL CHECK (allocation_no > 0),
  original_payment_allocation_id INTEGER REFERENCES payment_allocations(id),
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  custody_snapshot TEXT NOT NULL CHECK (custody_snapshot IN ('cash_drawer','bank_direct','provider_custody')),
  affects_cash_drawer_snapshot INTEGER NOT NULL CHECK (affects_cash_drawer_snapshot IN (0,1)),
  settlement_kind TEXT NOT NULL CHECK (settlement_kind IN ('drawer_cash_out','external_repayment_claim')),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(return_id, allocation_no),
  UNIQUE(return_id),
  CHECK ((settlement_kind = 'drawer_cash_out' AND cash_session_id IS NOT NULL AND bank_id IS NULL) OR (settlement_kind = 'external_repayment_claim' AND cash_session_id IS NULL))
);
CREATE INDEX refund_allocations_original_payment_idx ON refund_allocations(original_payment_allocation_id);
CREATE INDEX refund_allocations_cash_session_idx ON refund_allocations(cash_session_id) WHERE cash_session_id IS NOT NULL;

CREATE TABLE refund_repayment_claims (
  id TEXT PRIMARY KEY,
  refund_allocation_id TEXT NOT NULL UNIQUE REFERENCES refund_allocations(id),
  return_id TEXT NOT NULL REFERENCES sales_return_documents(id),
  status TEXT NOT NULL CHECK (status IN ('unverified','verified','cancelled')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  verification_method TEXT CHECK (verification_method IN ('owner_attestation','bank_mutation_reference','provider_export_reference')),
  verification_reference TEXT,
  verification_reason TEXT,
  verified_by_user_id TEXT,
  verified_at TEXT,
  verification_journal_id TEXT REFERENCES accounting_journal_entries(id),
  cancelled_by_user_id TEXT,
  cancelled_at TEXT,
  cancellation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (
    (status = 'verified' AND verification_method IS NOT NULL AND verification_reference IS NOT NULL AND verification_reason IS NOT NULL AND verified_by_user_id IS NOT NULL AND verified_at IS NOT NULL AND verification_journal_id IS NOT NULL)
    OR (status IN ('unverified','cancelled') AND verification_method IS NULL AND verification_reference IS NULL AND verification_reason IS NULL AND verified_by_user_id IS NULL AND verified_at IS NULL AND verification_journal_id IS NULL)
  ),
  CHECK (status <> 'cancelled' OR (cancelled_by_user_id IS NOT NULL AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL))
);
CREATE INDEX refund_repayment_claims_status_idx ON refund_repayment_claims(status, created_at);
CREATE INDEX refund_repayment_claims_return_idx ON refund_repayment_claims(return_id);

CREATE TRIGGER refund_claims_identity_no_update BEFORE UPDATE ON refund_repayment_claims
WHEN OLD.id <> NEW.id OR OLD.refund_allocation_id <> NEW.refund_allocation_id OR OLD.return_id <> NEW.return_id OR OLD.amount_minor <> NEW.amount_minor OR OLD.created_at <> NEW.created_at
BEGIN
  SELECT RAISE(ABORT, 'refund claim identity facts immutable');
END;
CREATE TRIGGER refund_claims_limited_transition BEFORE UPDATE ON refund_repayment_claims
WHEN NOT (
  (OLD.status = 'unverified' AND NEW.status IN ('verified','cancelled'))
)
BEGIN
  SELECT RAISE(ABORT, 'invalid claim status transition');
END;
CREATE TRIGGER refund_claims_verified_facts_required BEFORE UPDATE ON refund_repayment_claims
WHEN NEW.status = 'verified' AND (NEW.verification_method IS NULL OR NEW.verification_reference IS NULL OR NEW.verification_reason IS NULL OR NEW.verified_by_user_id IS NULL OR NEW.verified_at IS NULL OR NEW.verification_journal_id IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'verification facts incomplete');
END;
CREATE TRIGGER refund_claims_no_delete BEFORE DELETE ON refund_repayment_claims BEGIN
  SELECT RAISE(ABORT, 'refund claims immutable: append state transition instead');
END;

CREATE TABLE sales_return_reversals (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL UNIQUE REFERENCES sales_return_documents(id),
  ref_id TEXT NOT NULL UNIQUE,
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  reason TEXT NOT NULL,
  journal_id TEXT NOT NULL UNIQUE REFERENCES accounting_journal_entries(id),
  approval_id TEXT REFERENCES approvals(id),
  payload_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX sales_return_reversals_cash_session_idx ON sales_return_reversals(cash_session_id) WHERE cash_session_id IS NOT NULL;

CREATE TABLE document_ref_sequences (
  document_type TEXT NOT NULL CHECK (document_type IN ('RJ','RV')),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  period TEXT NOT NULL CHECK (length(period) = 4 AND period GLOB '[0-9][0-9][0-9][0-9]'),
  next_seq INTEGER NOT NULL CHECK (next_seq > 0),
  PRIMARY KEY (document_type, location_id, period)
);

CREATE TRIGGER sales_return_documents_no_update BEFORE UPDATE ON sales_return_documents BEGIN
  SELECT RAISE(ABORT, 'sales return facts immutable: write reversal rows instead');
END;
CREATE TRIGGER sales_return_documents_no_delete BEFORE DELETE ON sales_return_documents BEGIN
  SELECT RAISE(ABORT, 'sales return facts immutable: write reversal rows instead');
END;
CREATE TRIGGER sales_return_lines_no_update BEFORE UPDATE ON sales_return_lines BEGIN
  SELECT RAISE(ABORT, 'sales return facts immutable: write reversal rows instead');
END;
CREATE TRIGGER sales_return_lines_no_delete BEFORE DELETE ON sales_return_lines BEGIN
  SELECT RAISE(ABORT, 'sales return facts immutable: write reversal rows instead');
END;
CREATE TRIGGER refund_allocations_no_update BEFORE UPDATE ON refund_allocations BEGIN
  SELECT RAISE(ABORT, 'refund allocation facts immutable: write reversal rows instead');
END;
CREATE TRIGGER refund_allocations_no_delete BEFORE DELETE ON refund_allocations BEGIN
  SELECT RAISE(ABORT, 'refund allocation facts immutable: write reversal rows instead');
END;
CREATE TRIGGER sales_return_reversals_no_update BEFORE UPDATE ON sales_return_reversals BEGIN
  SELECT RAISE(ABORT, 'sales return reversal facts immutable');
END;
CREATE TRIGGER sales_return_reversals_no_delete BEFORE DELETE ON sales_return_reversals BEGIN
  SELECT RAISE(ABORT, 'sales return reversal facts immutable');
END;

INSERT INTO accounting_accounts(code, name, type, normal_balance, allow_manual_posting, is_system, active)
VALUES ('2300', 'Utang Refund Pelanggan', 'liability', 'credit', 0, 1, 1);

INSERT INTO accounting_posting_rule_sets(id, source_type, version, status, canonical_hash, reason, created_by) VALUES
  ('rules-sales-return-v1', 'sales_return', 1, 'active', 'seed-sales-return-v1', 'Sales return accounting seed', 'system'),
  ('rules-sales-return-clearing-v1', 'sales_return_refund_clearing', 1, 'active', 'seed-sales-return-clearing-v1', 'Sales refund clearing accounting seed', 'system');

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-v1', 'sale.revenue', id, '["locationId"]' FROM accounting_accounts WHERE code='4000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-v1', 'sale.discount', id, '["locationId"]' FROM accounting_accounts WHERE code='4100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-v1', 'sale.asset.cash', id, '["locationId","cashSessionId"]' FROM accounting_accounts WHERE code='1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-v1', 'refund.payable', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code='2300';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-v1', 'inventory.asset', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code='1200';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-v1', 'sale.cogs', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code='5000';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-clearing-v1', 'refund.payable', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code='2300';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-clearing-v1', 'sale.asset.bank', id, '["locationId","bankId"]' FROM accounting_accounts WHERE code='1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sales-return-clearing-v1', 'sale.asset.clearing', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code='1020';
`;

function assertAccountCanBeAdded(db: DatabaseSync): void {
  const row = db.prepare('SELECT name, type, normal_balance FROM accounting_accounts WHERE code = ?').get('2300') as { name: string; type: string; normal_balance: string } | undefined;
  if (row !== undefined) {
    if (row.name !== 'Utang Refund Pelanggan' || row.type !== 'liability' || row.normal_balance !== 'credit') {
      throw new Error('account 2300 collision: existing account semantics differ; owner remap required');
    }
    throw new Error('account 2300 collision: refund migration cannot reuse a pre-existing account row');
  }
}

function assertRuleSetCanBeAdded(db: DatabaseSync, id: string, sourceType: string): void {
  const row = db.prepare('SELECT source_type FROM accounting_posting_rule_sets WHERE id = ?').get(id) as { source_type: string } | undefined;
  if (row !== undefined) {
    if (row.source_type !== sourceType) throw new Error(`${id} collision: existing rule set semantics differ`);
    throw new Error(`${id} collision: refund migration cannot reuse a pre-existing rule set`);
  }
}

export function applyRefundReturnMigration(db: DatabaseSync, migrationSql: string = MIGRATION_0017): void {
  assertAccountCanBeAdded(db);
  assertRuleSetCanBeAdded(db, 'rules-sales-return-v1', 'sales_return');
  assertRuleSetCanBeAdded(db, 'rules-sales-return-clearing-v1', 'sales_return_refund_clearing');
  const nested = db.isTransaction;
  if (nested) db.exec('SAVEPOINT refund_return_migration');
  else db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(migrationSql);
    if (nested) db.exec('RELEASE refund_return_migration');
    else db.exec('COMMIT');
  } catch (error) {
    if (nested) {
      db.exec('ROLLBACK TO refund_return_migration');
      db.exec('RELEASE refund_return_migration');
    } else db.exec('ROLLBACK');
    throw error;
  }
}
