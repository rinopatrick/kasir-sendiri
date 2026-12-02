import type { DatabaseSync } from 'node:sqlite';

export const SCHEMA_VERSION = 5;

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

function userVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
  return row?.user_version ?? 0;
}

export function applyMigrations(db: DatabaseSync): void {
  db.exec('PRAGMA busy_timeout = 1000');
  const currentVersion = userVersion(db);
  if (currentVersion > SCHEMA_VERSION) throw new Error(`database schema ${currentVersion} is newer than supported ${SCHEMA_VERSION}`);
  if (currentVersion === SCHEMA_VERSION) {
    db.exec('PRAGMA foreign_keys = ON');
    return;
  }
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN IMMEDIATE');
  try {
    const versionInTransaction = userVersion(db);
    if (versionInTransaction > SCHEMA_VERSION) throw new Error(`database schema ${versionInTransaction} is newer than supported ${SCHEMA_VERSION}`);
    if (versionInTransaction < 1) db.exec(MIGRATION_0001);
    if (versionInTransaction < 2) db.exec(MIGRATION_0002);
    if (versionInTransaction < 3) db.exec(MIGRATION_0003);
    if (versionInTransaction < 4) db.exec(MIGRATION_0004);
    if (versionInTransaction < 5) db.exec(MIGRATION_0005);
    const violations = db.prepare('PRAGMA foreign_key_check').all();
    if (violations.length > 0) throw new Error('foreign key violations found during migration');
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}
