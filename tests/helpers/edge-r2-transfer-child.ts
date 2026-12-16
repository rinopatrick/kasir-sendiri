import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { postInstantTransfer } from '../../src/transfers.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const [dbPath, workerText, actorContextText] = process.argv.slice(2);
const worker = Number(workerText);
const actorContext = JSON.parse(actorContextText) as ActorContext;
const readyFile = `${dbPath}.transfer-ready-${worker}`;
const otherReadyFile = `${dbPath}.transfer-ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('transfer race barrier timed out');
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA foreign_keys = ON');
try {
  const result = postInstantTransfer(db, {
    itemId: 1,
    qty: 3,
    exactInput: { qty: '3' },
    fromLoc: 1,
    toLoc: 2,
    actor: {
      id: actorContext.userId,
      permissions: ['inventory.transfer.create'],
      deviceId: actorContext.deviceId,
      sessionId: actorContext.sessionId,
    },
    actorContext,
    deviceId: actorContext.deviceId,
    idempotencyKey: `r2-transfer-race-${worker}`,
    note: 'oversubscribed concurrent transfer probe',
  }, { allowNegativeStock: false });
  console.log(JSON.stringify({ worker, ok: true, refId: result.refId, movementIds: result.movementIds }));
} catch (error) {
  console.log(JSON.stringify({ worker, ok: false, error: error instanceof Error ? error.message : String(error) }));
} finally {
  db.close();
}
