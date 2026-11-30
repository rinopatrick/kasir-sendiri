import type { DatabaseSync } from 'node:sqlite';

export const SCHEMA_VERSION = 1;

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
  SELECT item_id, from_loc AS location_id, qty
  FROM movements
  WHERE qty < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty
  FROM movements
  WHERE qty > 0
) AS movement_deltas
GROUP BY item_id, location_id;

CREATE TRIGGER movements_no_update
BEFORE UPDATE ON movements
BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;

CREATE TRIGGER movements_no_delete
BEFORE DELETE ON movements
BEGIN
  SELECT RAISE(ABORT, 'movements immutable: write reversal rows instead');
END;
`;

export function applyMigrations(db: DatabaseSync): void {
  db.exec('PRAGMA foreign_keys = ON');
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
  const currentVersion = row?.user_version ?? 0;
  if (currentVersion >= SCHEMA_VERSION) return;

  db.exec('BEGIN');
  try {
    if (currentVersion < 1) {
      db.exec(MIGRATION_0001);
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
