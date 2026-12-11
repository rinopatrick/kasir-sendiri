import { openDurableKasirDatabase } from '../../src/db/durability.ts';

const [dbPath, batchCountText] = process.argv.slice(2);
const batchCount = Number(batchCountText ?? '24');
if (!dbPath || !Number.isInteger(batchCount) || batchCount < 8) {
  console.error('usage: power-loss-writer <dbPath> [batchCount>=8]');
  process.exit(2);
}

const opened = openDurableKasirDatabase(dbPath, { lockTimeoutMs: 2_000 });
opened.db.exec(`CREATE TABLE IF NOT EXISTS drill_power_loss_batches(
  batch_id INTEGER NOT NULL,
  row_no INTEGER NOT NULL,
  exact_minor INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(batch_id,row_no)
)`);
for (let batch = 1; batch <= batchCount; batch += 1) {
  opened.db.exec('BEGIN IMMEDIATE');
  try {
    for (let rowNo = 1; rowNo <= 5; rowNo += 1) {
      opened.db.prepare('INSERT INTO drill_power_loss_batches(batch_id,row_no,exact_minor,payload) VALUES (?,?,?,?)')
        .run(batch, rowNo, batch * 1000 + rowNo, `committed-burst-${batch}-${rowNo}`);
    }
    opened.db.exec('COMMIT');
  } catch (error) {
    if (opened.db.isTransaction) opened.db.exec('ROLLBACK');
    throw error;
  }
}
console.log(`burst-committed:${batchCount}`);

const partialBatch = batchCount + 1;
opened.db.exec('BEGIN IMMEDIATE');
for (let rowNo = 1; rowNo <= 3; rowNo += 1) {
  opened.db.prepare('INSERT INTO drill_power_loss_batches(batch_id,row_no,exact_minor,payload) VALUES (?,?,?,?)')
    .run(partialBatch, rowNo, partialBatch * 1000 + rowNo, `in-flight-partial-${rowNo}`);
}
console.log(`in-flight-partial:${partialBatch}`);
setInterval(() => {}, 1000);
