import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { postSaleDocument, type SaleDocumentInput } from '../../src/payments.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const [dbPath, workerText, actorContextText, cashSessionText] = process.argv.slice(2);
const worker = Number(workerText);
const actorContext = JSON.parse(actorContextText) as ActorContext;
const cashSessionId = Number(cashSessionText);
const readyFile = `${dbPath}.r4-micro-ready-${worker}`;
const otherReadyFile = `${dbPath}.r4-micro-ready-${worker === 1 ? 2 : 1}`;
writeFileSync(readyFile, 'ready');
const barrierDeadline = Date.now() + 5000;
while (!existsSync(otherReadyFile)) {
  if (Date.now() > barrierDeadline) throw new Error('round-4 micro-sale race barrier timed out');
}
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA foreign_keys = ON');
const actor = { id: actorContext.userId, permissions: ['sale.create'], deviceId: actorContext.deviceId, sessionId: actorContext.sessionId };
try {
  const input: SaleDocumentInput = {
    locationId: 1,
    cashSessionId,
    actor,
    deviceId: actorContext.deviceId,
    idempotencyKey: `r4-micro-sale-race-w${worker}`,
    lines: [{ itemId: 1, qty: 0.000005, unitPrice: 12000 }],
    payments: [{ channelCode: 'cash', amount: 0.06 }],
    exactInput: {
      lines: [{ itemId: 1, qty: '0.000005', unitPriceMinor: '1200000', discountPercent: '0' }],
      payments: [{ channelCode: 'cash', amountMinor: '6' }],
    },
    actorContext,
  };
  const result = postSaleDocument(db, input, { allowNegativeStock: false });
  console.log(JSON.stringify({ worker, refId: result.refId, movementIds: result.movementIds }));
} catch (error) {
  console.error(JSON.stringify({ worker, error: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 1;
} finally {
  db.close();
}
