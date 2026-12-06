export const MIGRATION_0007 = `
CREATE TABLE accounting_accounts (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','revenue','contra_revenue','expense','income')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit','credit')),
  parent_id INTEGER REFERENCES accounting_accounts(id),
  allow_manual_posting INTEGER NOT NULL DEFAULT 0 CHECK (allow_manual_posting IN (0,1)),
  is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_by TEXT,
  updated_by TEXT
);
CREATE TABLE accounting_journal_sequences (
  sequence_date TEXT PRIMARY KEY,
  next_seq INTEGER NOT NULL CHECK (next_seq > 0)
);
CREATE TABLE accounting_counterparties (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  display_name TEXT NOT NULL,
  external_ref TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_by TEXT
);
CREATE TABLE accounting_posting_rule_sets (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('active','superseded')),
  canonical_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (source_type, version)
);
CREATE UNIQUE INDEX accounting_rule_set_one_active_idx
  ON accounting_posting_rule_sets(source_type) WHERE status = 'active';
CREATE TABLE accounting_posting_rule_lines (
  rule_set_id TEXT NOT NULL REFERENCES accounting_posting_rule_sets(id),
  slot TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounting_accounts(id),
  required_dimensions_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (rule_set_id, slot)
);
CREATE TABLE accounting_channel_custody_versions (
  id TEXT PRIMARY KEY,
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  custody TEXT NOT NULL CHECK (custody IN ('cash_drawer','bank_direct','provider_custody')),
  bank_id INTEGER REFERENCES banks(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX accounting_custody_one_active_idx
  ON accounting_channel_custody_versions(channel_code) WHERE active = 1;
CREATE TABLE accounting_journal_entries (
  id TEXT PRIMARY KEY,
  journal_no TEXT NOT NULL UNIQUE,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_event_version INTEGER NOT NULL,
  document_date TEXT NOT NULL,
  posted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  posting_rule_set_id TEXT NOT NULL REFERENCES accounting_posting_rule_sets(id),
  payload_hash TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  actor_location_id INTEGER,
  is_remote INTEGER CHECK (is_remote IS NULL OR is_remote IN (0,1)),
  approval_id TEXT,
  reversal_of TEXT REFERENCES accounting_journal_entries(id),
  correction_of TEXT REFERENCES accounting_journal_entries(id),
  reason TEXT,
  memo TEXT,
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE UNIQUE INDEX accounting_journal_one_full_reversal_idx
  ON accounting_journal_entries(reversal_of) WHERE reversal_of IS NOT NULL;
CREATE INDEX accounting_journal_source_idx ON accounting_journal_entries(source_type, source_id);
CREATE INDEX accounting_journal_document_date_idx ON accounting_journal_entries(document_date);
CREATE INDEX accounting_journal_posted_at_idx ON accounting_journal_entries(posted_at);
CREATE TABLE accounting_journal_lines (
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  line_no INTEGER NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounting_accounts(id),
  account_slot_snapshot TEXT,
  account_code_snapshot TEXT NOT NULL,
  account_name_snapshot TEXT NOT NULL,
  normal_balance_snapshot TEXT NOT NULL CHECK (normal_balance_snapshot IN ('debit','credit')),
  debit_minor INTEGER NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor INTEGER NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  counterparty_type TEXT,
  counterparty_id TEXT,
  location_id INTEGER REFERENCES locations(id),
  origin_location_id INTEGER REFERENCES locations(id),
  item_id INTEGER REFERENCES items(id),
  payment_channel_code TEXT REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  source_line_id TEXT,
  transfer_reference TEXT,
  tax_rate_basis_points INTEGER,
  tax_rule TEXT,
  memo TEXT,
  metadata_json TEXT,
  PRIMARY KEY (journal_id, line_no),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);
CREATE INDEX accounting_journal_lines_account_idx ON accounting_journal_lines(account_id);
CREATE INDEX accounting_journal_lines_location_idx ON accounting_journal_lines(location_id);
CREATE INDEX accounting_journal_lines_item_idx ON accounting_journal_lines(item_id) WHERE item_id IS NOT NULL;
CREATE INDEX accounting_journal_lines_counterparty_idx ON accounting_journal_lines(counterparty_type, counterparty_id) WHERE counterparty_id IS NOT NULL;
CREATE INDEX accounting_journal_lines_channel_idx ON accounting_journal_lines(payment_channel_code, bank_id) WHERE payment_channel_code IS NOT NULL;
CREATE TABLE accounting_settlement_evidence (
  id TEXT PRIMARY KEY,
  evidence_ref TEXT NOT NULL UNIQUE,
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER NOT NULL REFERENCES banks(id),
  gross_minor INTEGER NOT NULL CHECK (gross_minor >= 0),
  fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
  net_minor INTEGER NOT NULL CHECK (net_minor >= 0),
  settled_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual_evidence','bank_mutation','provider_export')),
  payload_hash TEXT NOT NULL,
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (gross_minor = net_minor + fee_minor)
);
CREATE TABLE accounting_drawer_variance_decisions (
  id TEXT PRIMARY KEY,
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  decision TEXT NOT NULL CHECK (decision IN ('accept_short','accept_over','no_variance')),
  variance_minor INTEGER NOT NULL,
  reason TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  approval_id TEXT,
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  supersedes_decision_id TEXT REFERENCES accounting_drawer_variance_decisions(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','superseded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX accounting_drawer_one_active_decision_idx
  ON accounting_drawer_variance_decisions(cash_session_id) WHERE status = 'active';
CREATE TABLE accounting_opening_balance_batches (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('draft','approved','posted')),
  cutover_date TEXT NOT NULL,
  source TEXT NOT NULL,
  evidence_summary TEXT NOT NULL,
  canonical_hash TEXT NOT NULL,
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  created_by TEXT NOT NULL,
  approved_by TEXT,
  approval_id TEXT,
  idempotency_key TEXT UNIQUE,
  posting_idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE accounting_opening_balance_lines (
  batch_id TEXT NOT NULL REFERENCES accounting_opening_balance_batches(id),
  line_no INTEGER NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounting_accounts(id),
  debit_minor INTEGER NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor INTEGER NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  dimensions_json TEXT NOT NULL DEFAULT '{}',
  evidence_ref TEXT NOT NULL,
  memo TEXT,
  PRIMARY KEY (batch_id, line_no),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);

INSERT INTO accounting_accounts(code, name, type, normal_balance, allow_manual_posting, is_system) VALUES
  ('1000', 'Kas di Laci / Cash on Hand', 'asset', 'debit', 0, 1),
  ('1010', 'Bank Settlement', 'asset', 'debit', 0, 1),
  ('1020', 'Clearing Channel Settlement', 'asset', 'debit', 0, 1),
  ('1030', 'Kas dalam Perjalanan / Cash in Transit', 'asset', 'debit', 0, 1),
  ('1100', 'Piutang Usaha / Accounts Receivable', 'asset', 'debit', 0, 1),
  ('1200', 'Persediaan Barang Dagang', 'asset', 'debit', 0, 1),
  ('1300', 'Uang Muka Pemasok / Supplier Deposit', 'asset', 'debit', 0, 1),
  ('2000', 'Utang Usaha / Accounts Payable', 'liability', 'credit', 0, 1),
  ('2100', 'PPN Keluaran', 'liability', 'credit', 0, 1),
  ('2200', 'Deposit Pelanggan', 'liability', 'credit', 0, 1),
  ('3000', 'Modal / Owner Equity', 'equity', 'credit', 1, 1),
  ('3900', 'Opening Balance Equity', 'equity', 'credit', 0, 1),
  ('4000', 'Penjualan', 'revenue', 'credit', 0, 1),
  ('4100', 'Diskon Penjualan', 'contra_revenue', 'debit', 0, 1),
  ('5000', 'Harga Pokok Penjualan / COGS', 'expense', 'debit', 0, 1),
  ('5100', 'Penyesuaian Persediaan Gain/Loss', 'expense', 'debit', 0, 1),
  ('5200', 'Biaya Kanal Pembayaran', 'expense', 'debit', 0, 1),
  ('5300', 'Selisih Kas Short/Over', 'expense', 'debit', 0, 1);

INSERT INTO accounting_posting_rule_sets(id, source_type, version, status, canonical_hash, reason, created_by) VALUES
  ('rules-sale-v1', 'sale', 1, 'active', 'seed-sale-v1', 'Initial accounting seed', 'system'),
  ('rules-purchase-v1', 'purchase', 1, 'active', 'seed-purchase-v1', 'Initial accounting seed', 'system'),
  ('rules-transfer-v1', 'transfer', 1, 'active', 'seed-transfer-v1', 'Initial accounting seed', 'system'),
  ('rules-adjustment-v1', 'adjustment', 1, 'active', 'seed-adjustment-v1', 'Initial accounting seed', 'system'),
  ('rules-settlement-v1', 'settlement', 1, 'active', 'seed-settlement-v1', 'Initial accounting seed', 'system'),
  ('rules-drawer-variance-v1', 'drawer_variance', 1, 'active', 'seed-drawer-variance-v1', 'Initial accounting seed', 'system'),
  ('rules-opening-balance-v1', 'opening_balance', 1, 'active', 'seed-opening-balance-v1', 'Initial accounting seed', 'system'),
  ('rules-inventory-reversal-v1', 'inventory_reversal', 1, 'active', 'seed-inventory-reversal-v1', 'Inventory-only reversal doctrine', 'system');

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.asset.cash', id, '["locationId","cashSessionId"]' FROM accounting_accounts WHERE code = '1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.asset.bank', id, '["locationId","bankId"]' FROM accounting_accounts WHERE code = '1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.asset.clearing', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code = '1020';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.asset.receivable', id, '["counterpartyType","counterpartyId","locationId"]' FROM accounting_accounts WHERE code = '1100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.discount', id, '["locationId"]' FROM accounting_accounts WHERE code = '4100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.revenue', id, '["locationId"]' FROM accounting_accounts WHERE code = '4000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.tax', id, '["locationId","taxRule"]' FROM accounting_accounts WHERE code = '2100';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'sale.cogs', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '5000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-sale-v1', 'inventory.asset', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '1200';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-purchase-v1', 'purchase.inventory', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '1200';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-purchase-v1', 'purchase.cash', id, '["locationId"]' FROM accounting_accounts WHERE code = '1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-purchase-v1', 'purchase.bank', id, '["locationId","bankId"]' FROM accounting_accounts WHERE code = '1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-purchase-v1', 'purchase.clearing', id, '["locationId","paymentChannelCode"]' FROM accounting_accounts WHERE code = '1020';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-purchase-v1', 'purchase.supplierDeposit', id, '["counterpartyType","counterpartyId","locationId"]' FROM accounting_accounts WHERE code = '1300';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-purchase-v1', 'purchase.payable', id, '["counterpartyType","counterpartyId","locationId"]' FROM accounting_accounts WHERE code = '2000';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-transfer-v1', 'inventory.asset', id, '["itemId","locationId","originLocationId","transferReference"]' FROM accounting_accounts WHERE code = '1200';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-adjustment-v1', 'inventory.asset', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '1200';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-adjustment-v1', 'inventory.adjustment', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '5100';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-settlement-v1', 'settlement.bank', id, '["paymentChannelCode","bankId","locationId","transferReference"]' FROM accounting_accounts WHERE code = '1010';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-settlement-v1', 'settlement.fee', id, '["paymentChannelCode","bankId","locationId","transferReference"]' FROM accounting_accounts WHERE code = '5200';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-settlement-v1', 'settlement.clearing', id, '["paymentChannelCode","bankId","locationId","transferReference"]' FROM accounting_accounts WHERE code = '1020';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-drawer-variance-v1', 'drawer.cash', id, '["locationId","cashSessionId","transferReference"]' FROM accounting_accounts WHERE code = '1000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-drawer-variance-v1', 'drawer.variance', id, '["locationId","cashSessionId","transferReference"]' FROM accounting_accounts WHERE code = '5300';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-opening-balance-v1', 'opening.offset', id, '[]' FROM accounting_accounts WHERE code = '3900';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-opening-balance-v1', 'opening.account.' || code, id,
  CASE code
    WHEN '1000' THEN '["locationId"]'
    WHEN '1010' THEN '["bankId"]'
    WHEN '1020' THEN '["paymentChannelCode","bankId"]'
    WHEN '1100' THEN '["counterpartyType","counterpartyId","originLocationId"]'
    WHEN '1200' THEN '["itemId","locationId"]'
    WHEN '1300' THEN '["counterpartyType","counterpartyId","locationId"]'
    WHEN '2000' THEN '["counterpartyType","counterpartyId","originLocationId"]'
    ELSE '[]'
  END
FROM accounting_accounts
WHERE code <> '3900';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-inventory-reversal-v1', 'inventory.asset', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '1200';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-inventory-reversal-v1', 'sale.cogs', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '5000';
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-inventory-reversal-v1', 'inventory.adjustment', id, '["itemId","locationId","sourceLineId"]' FROM accounting_accounts WHERE code = '5100';

INSERT INTO accounting_channel_custody_versions(id, channel_code, custody, bank_id, active, reason, created_by) VALUES
  ('custody-cash-v1', 'cash', 'cash_drawer', NULL, 1, 'Conservative default custody seed', 'system'),
  ('custody-qris-v1', 'qris', 'provider_custody', NULL, 1, 'Conservative default custody seed', 'system'),
  ('custody-transfer-debit-v1', 'transfer_debit', 'provider_custody', NULL, 1, 'Conservative default custody seed', 'system');

CREATE TRIGGER accounting_journal_entries_no_update BEFORE UPDATE ON accounting_journal_entries BEGIN
  SELECT RAISE(ABORT, 'journal immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER accounting_journal_entries_no_delete BEFORE DELETE ON accounting_journal_entries BEGIN
  SELECT RAISE(ABORT, 'journal immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER accounting_journal_lines_no_update BEFORE UPDATE ON accounting_journal_lines BEGIN
  SELECT RAISE(ABORT, 'journal immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER accounting_journal_lines_no_delete BEFORE DELETE ON accounting_journal_lines BEGIN
  SELECT RAISE(ABORT, 'journal immutable: write reversal or correction rows instead');
END;
CREATE TRIGGER accounting_settlement_evidence_no_update BEFORE UPDATE ON accounting_settlement_evidence BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_settlement_evidence_no_delete BEFORE DELETE ON accounting_settlement_evidence BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_rule_lines_no_update BEFORE UPDATE ON accounting_posting_rule_lines BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_rule_lines_no_delete BEFORE DELETE ON accounting_posting_rule_lines BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_opening_lines_no_update BEFORE UPDATE ON accounting_opening_balance_lines BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_opening_lines_no_delete BEFORE DELETE ON accounting_opening_balance_lines BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_rule_sets_no_delete BEFORE DELETE ON accounting_posting_rule_sets BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_rule_sets_guard_update BEFORE UPDATE ON accounting_posting_rule_sets BEGIN
  SELECT RAISE(ABORT, 'posting rule sets may only transition active to superseded')
  WHERE NOT (OLD.status = 'active' AND NEW.status = 'superseded'
    AND NEW.id IS OLD.id AND NEW.source_type IS OLD.source_type AND NEW.version IS OLD.version
    AND NEW.canonical_hash IS OLD.canonical_hash AND NEW.reason IS OLD.reason
    AND NEW.created_by IS OLD.created_by AND NEW.created_at IS OLD.created_at);
END;
CREATE TRIGGER accounting_custody_no_delete BEFORE DELETE ON accounting_channel_custody_versions BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_custody_guard_update BEFORE UPDATE ON accounting_channel_custody_versions BEGIN
  SELECT RAISE(ABORT, 'channel custody versions may only deactivate')
  WHERE NOT (OLD.active = 1 AND NEW.active = 0
    AND NEW.id IS OLD.id AND NEW.channel_code IS OLD.channel_code AND NEW.custody IS OLD.custody
    AND NEW.bank_id IS OLD.bank_id AND NEW.reason IS OLD.reason AND NEW.created_by IS OLD.created_by AND NEW.created_at IS OLD.created_at);
END;
CREATE TRIGGER accounting_drawer_decisions_no_delete BEFORE DELETE ON accounting_drawer_variance_decisions BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_drawer_decisions_guard_update BEFORE UPDATE ON accounting_drawer_variance_decisions BEGIN
  SELECT RAISE(ABORT, 'drawer variance decisions may only transition active to superseded')
  WHERE NOT (OLD.status = 'active' AND NEW.status = 'superseded'
    AND NEW.id IS OLD.id AND NEW.cash_session_id IS OLD.cash_session_id AND NEW.decision IS OLD.decision
    AND NEW.variance_minor IS OLD.variance_minor AND NEW.reason IS OLD.reason AND NEW.actor_user_id IS OLD.actor_user_id
    AND NEW.approval_id IS OLD.approval_id AND NEW.journal_id IS OLD.journal_id
    AND NEW.supersedes_decision_id IS OLD.supersedes_decision_id AND NEW.idempotency_key IS OLD.idempotency_key
    AND NEW.created_at IS OLD.created_at);
END;
CREATE TRIGGER accounting_opening_batches_no_delete BEFORE DELETE ON accounting_opening_balance_batches BEGIN
  SELECT RAISE(ABORT, 'accounting rows immutable: deletes and edits are forbidden');
END;
CREATE TRIGGER accounting_opening_batches_guard_update BEFORE UPDATE ON accounting_opening_balance_batches BEGIN
  SELECT RAISE(ABORT, 'opening balance batches may only move draft approved posted')
  WHERE NOT ((OLD.status = 'draft' AND NEW.status IN ('approved','posted')) OR (OLD.status = 'approved' AND NEW.status = 'posted'));
END;
`;
