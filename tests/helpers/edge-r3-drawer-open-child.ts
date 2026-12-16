import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openDrawerSession } from '../../src/payments.ts';

const [dbPath, workerText] = process.argv.slice(2);
const worker = Number(workerText);
const readyFile = `${dbPath}.drawer-open-ready-${worker}`;
const otherReadyFile = `${dbPath}.drawer-open-ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('drawer open race barrier timed out');
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA foreign_keys = ON');
try {
  const result = openDrawerSession(db, {
    locationId: 1,
    cashierId: 'same-user',
    openingFloat: 1000,
    openingFloatMinor: '100000',
    deviceId: 'shared-counter-device',
    idempotencyKey: `r3-open-race-${worker}`,
  });
  console.log(JSON.stringify({ worker, ok: true, sessionId: result.sessionId }));
} catch (error) {
  console.log(JSON.stringify({ worker, ok: false, error: error instanceof Error ? error.message : String(error) }));
} finally {
  db.close();
}
