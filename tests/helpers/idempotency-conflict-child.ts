import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { postSaleDocument, type SaleDocumentInput } from '../../src/payments.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const [dbPath, workerText, actorContextText, cashSessionText] = process.argv.slice(2);
const worker = Number(workerText);
const actorContext = JSON.parse(actorContextText) as ActorContext;
const cashSessionId = Number(cashSessionText);
const readyFile = `${dbPath}.ready-${worker}`;
const otherReadyFile = `${dbPath}.ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('multi-process barrier timed out');
}
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 10000');
db.exec('PRAGMA foreign_keys = ON');

const actor = {
  id: actorContext.userId,
  permissions: ['sale.create'],
  deviceId: actorContext.deviceId,
  sessionId: actorContext.sessionId,
};

try {
  const input: SaleDocumentInput = {
    locationId: 1,
    cashSessionId,
    actor,
    deviceId: actorContext.deviceId,
    idempotencyKey: 'edge-mp-conflict',
    lines: [{ itemId: 1, qty: 1, unitPrice: 1000 }],
    payments: [{ channelCode: 'cash', amount: 1000 }],
    note: worker === 1 ? 'payload original' : 'payload original ',
    actorContext,
  };
  const result = postSaleDocument(db, input, { allowNegativeStock: false });
  console.log(JSON.stringify({ worker, status: 'success', refId: result.refId }));
} catch (error) {
  console.log(JSON.stringify({ worker, status: 'error', message: error instanceof Error ? error.message : String(error) }));
} finally {
  db.close();
}
