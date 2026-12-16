import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { closeDrawerSession, postSaleDocument } from '../../src/payments.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const [dbPath, workerText, mode, actorContextText, cashSessionText] = process.argv.slice(2);
const worker = Number(workerText);
const actorContext = JSON.parse(actorContextText) as ActorContext;
const cashSessionId = Number(cashSessionText);
const readyFile = `${dbPath}.drawer-ready-${worker}`;
const otherReadyFile = `${dbPath}.drawer-ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('drawer race barrier timed out');
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA foreign_keys = ON');
try {
  if (mode === 'sale') {
    const result = postSaleDocument(db, {
      locationId: 1,
      cashSessionId,
      actor: {
        id: actorContext.userId,
        permissions: ['sale.create'],
        deviceId: actorContext.deviceId,
        sessionId: actorContext.sessionId,
      },
      actorContext,
      deviceId: actorContext.deviceId,
      idempotencyKey: 'r2-drawer-race-sale',
      lines: [{ itemId: 1, qty: 1, unitPrice: 1000 }],
      payments: [{ channelCode: 'cash', amount: 1000 }],
    }, { allowNegativeStock: false });
    console.log(JSON.stringify({ worker, mode, ok: true, refId: result.refId }));
  } else if (mode === 'close') {
    const result = closeDrawerSession(db, {
      sessionId: cashSessionId,
      countedCash: 100000,
      actor: {
        id: actorContext.userId,
        permissions: ['drawer.close'],
        deviceId: actorContext.deviceId,
        sessionId: actorContext.sessionId,
      },
      deviceId: actorContext.deviceId,
      idempotencyKey: 'r2-drawer-race-close',
    });
    console.log(JSON.stringify({ worker, mode, ok: true, expectedCash: result.expectedCash, countedCash: result.countedCash, difference: result.difference }));
  } else {
    throw new Error(`unknown drawer race mode ${mode}`);
  }
} catch (error) {
  console.log(JSON.stringify({ worker, mode, ok: false, error: error instanceof Error ? error.message : String(error) }));
} finally {
  db.close();
}
