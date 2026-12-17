import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { closeDrawerSession, openDrawerSession } from '../../src/payments.ts';

const [dbPath, workerText, mode] = process.argv.slice(2);
const worker = Number(workerText);
const readyFile = `${dbPath}.shift-ready-${worker}`;
const otherReadyFile = `${dbPath}.shift-ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('shift open/close race barrier timed out');
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA foreign_keys = ON');
try {
  if (mode === 'close') {
    const result = closeDrawerSession(db, {
      sessionId: 1,
      countedCash: 1000,
      countedCashMinor: '100000',
      actor: { id: 'r5-shift-cashier', permissions: ['drawer.close'], deviceId: 'shared-shift-device', sessionId: 'ses-r5-shift-close' },
      deviceId: 'shared-shift-device',
      idempotencyKey: 'r5-shift-race-close',
    });
    console.log(JSON.stringify({ worker, mode, ok: true, sessionId: result.sessionId, expectedCash: result.expectedCash, difference: result.difference }));
  } else if (mode === 'open') {
    const result = openDrawerSession(db, {
      locationId: 1,
      cashierId: 'r5-shift-cashier',
      openingFloat: 500,
      openingFloatMinor: '50000',
      deviceId: 'shared-shift-device',
      idempotencyKey: 'r5-shift-race-open',
    });
    console.log(JSON.stringify({ worker, mode, ok: true, sessionId: result.sessionId }));
  } else {
    throw new Error(`unknown shift race mode ${mode}`);
  }
} catch (error) {
  console.log(JSON.stringify({ worker, mode, ok: false, error: error instanceof Error ? error.message : String(error) }));
} finally {
  db.close();
}
