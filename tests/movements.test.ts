import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';

function openDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  return db;
}

function seed(db: DatabaseSync): void {
  db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'gudang')");
  db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'SP-59', 'rautan kenko besar SP-59', 12000)");
}

function move(db: DatabaseSync, type: string, qty: number, fromLoc: number | null, toLoc: number | null, key: string, ref = key): void {
  db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key)
              VALUES (?, 1, ?, ?, ?, ?, 'dev-test', ?)`).run(type, qty, fromLoc, toLoc, ref, key);
}

test('migration creates ledger schema and marks user_version', () => {
  const db = openDb();
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, 10);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') ORDER BY name").all() as Array<{ name: string }>;
  for (const name of ['items', 'locations', 'movement_stock', 'movements']) {
    assert.ok(tables.some((row) => row.name === name), `${name} missing`);
  }
});

test('stock is derived from signed movements, including transfer pairs', () => {
  const db = openDb();
  seed(db);
  move(db, 'purchase', 10, null, 1, 'p1');
  move(db, 'sale', -3, 1, null, 's1');
  move(db, 'transfer', -4, 1, 2, 't1-out', 't1');
  move(db, 'transfer', 4, 1, 2, 't1-in', 't1');
  move(db, 'adjust', 1, null, 2, 'a1');

  const rows = (db.prepare('SELECT item_id, location_id, qty FROM movement_stock ORDER BY location_id').all() as Array<{ item_id: number; location_id: number; qty: number }>).map((row) => ({ ...row }));
  assert.deepEqual(rows, [
    { item_id: 1, location_id: 1, qty: 3 },
    { item_id: 1, location_id: 2, qty: 5 },
  ]);
});

test('movement type constraints reject impossible endpoint/sign combinations', () => {
  const db = openDb();
  seed(db);
  const invalid = [
    ['sale', 3, 1, null],
    ['sale', -3, null, null],
    ['purchase', -3, null, 1],
    ['purchase', 3, 1, null],
    ['transfer', 2, 1, 1],
    ['transfer', 2, null, 2],
    ['adjust', 1, 1, null],
    ['adjust', -1, null, 1],
    ['bundle_out', 1, 1, null],
  ];
  for (const [type, qty, fromLoc, toLoc] of invalid) {
    assert.throws(() => move(db, type as string, qty as number, fromLoc as number | null, toLoc as number | null, `bad-${type}-${qty}`), /(CHECK|constraint|transformation evidence)/i, `${type}/${qty}`);
  }
});

test('bare bundle_out is rejected because transformation evidence is mandatory', () => {
  const db = openDb();
  seed(db);
  assert.throws(
    () => move(db, 'bundle_out', -1, 1, null, 'bundle-out-bare'),
    /complete transformation evidence/i,
  );
});

test('movements are immutable because corrections must be reversal rows', () => {
  const db = openDb();
  seed(db);
  move(db, 'purchase', 2, null, 1, 'p1');
  assert.throws(() => db.exec("UPDATE movements SET qty = 3 WHERE idempotency_key = 'p1'"), /immutable/i);
  assert.throws(() => db.exec("DELETE FROM movements WHERE idempotency_key = 'p1'"), /immutable/i);
});

test('foreign keys and idempotency keys protect sync integrity', () => {
  const db = openDb();
  seed(db);
  assert.throws(() => db.prepare("INSERT INTO movements(type, item_id, qty, to_loc, device_id, idempotency_key) VALUES ('purchase', 999, 1, 1, 'dev-test', 'badfk')").run(), /FOREIGN KEY|constraint/i);
  move(db, 'purchase', 1, null, 1, 'same-key');
  assert.throws(() => move(db, 'purchase', 1, null, 1, 'same-key'), /UNIQUE|constraint/i);
});
