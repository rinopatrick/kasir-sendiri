import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { postSaleDocument, type SaleDocumentInput } from '../../src/payments.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const [dbPath, workerText, actorContextText, cashSessionText] = process.argv.slice(2);
const worker = Number(workerText);
const actorContext = JSON.parse(actorContextText) as ActorContext;
const cashSessionId = Number(cashSessionText);
const readyFile = `${dbPath}.oversell-ready-${worker}`;
const otherReadyFile = `${dbPath}.oversell-ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('oversell race barrier timed out');
}
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 1000');
db.exec('PRAGMA foreign_keys = ON');
const actor = { id: actorContext.userId, permissions: ['sale.create'], deviceId: actorContext.deviceId, sessionId: actorContext.sessionId };
try {
  const input: SaleDocumentInput = {
    locationId: 1,
    cashSessionId,
    actor,
    deviceId: actorContext.deviceId,
    idempotencyKey: `oversell-race-w${worker}`,
    lines: [{ itemId: 1, qty: 1, unitPrice: 1000 }],
    payments: [{ channelCode: 'cash', amount: 1000 }],
    exactInput: {
      lines: [{ itemId: 1, qty: '1', unitPriceMinor: '100000', discountPercent: '0' }],
      payments: [{ channelCode: 'cash', amountMinor: '100000' }],
    },
    actorContext,
  };
  const result = postSaleDocument(db, input, { allowNegativeStock: false });
  console.log(JSON.stringify({ worker, refId: result.refId ?? null, movementIds: result.movementIds ?? [] }));
} catch (error) {
  console.error(JSON.stringify({ worker, error: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 1;
} finally {
  db.close();
}
