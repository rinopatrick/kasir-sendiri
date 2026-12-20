import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';
const path = process.argv[2] as string;
const db = new DatabaseSync(path);
applyMigrations(db);
try { db.exec("INSERT INTO locations(id, name) VALUES (1, 'utama'), (2, 'cabang')"); } catch { /* locations mungkin sudah di-seed migration */ }
db.exec("INSERT INTO items(id, sku, name, price) VALUES (1, 'A-1', 'minyak goreng', 18000)");
const insert = db.prepare(`INSERT INTO movements(
  type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
  unit_cost, unit_price, discount_percent, reversal_of, note, actor_id,
  qty_scaled, unit_cost_minor, created_at
) VALUES (?, ?, ?, ?, ?, ?, 'dev', ?, ?, NULL, NULL, ?, NULL, 'owner', ?, ?, ?)`);
// riwayat bersih: dua purchase exact
insert.run('purchase', 1, 10, null, 1, null, 'p1', 16000, null, 10000000, 1600000, '2024-01-01T00:00:00.000Z');
insert.run('purchase', 1, 10, null, 1, null, 'p2', 17000, null, 10000000, 1700000, '2024-01-02T00:00:00.000Z');
// sale keracunan floating artifact
insert.run('sale', 1, -5, 1, null, 'JL-1', 's1', 16499.999999999996, null, -5000000, null, '2024-01-03T00:00:00.000Z');
// purchase keracunan (manual input fact)
insert.run('purchase', 1, 4, null, 1, null, 'p3', 16777.777777777778, null, 4000000, null, '2024-01-04T00:00:00.000Z');
db.close();
console.log('fixture ready');
