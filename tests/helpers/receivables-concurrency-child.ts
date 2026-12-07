import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../../src/identity/types.ts';
import { postReceivablePayment } from '../../src/receivables/receivable-service.ts';

const [dbPath, workerText, countText, actorContextText, cashSessionText] = process.argv.slice(2);
const worker = Number(workerText);
const count = Number(countText);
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
db.exec('PRAGMA busy_timeout = 5000');
db.exec('PRAGMA foreign_keys = ON');

for (let index = 0; index < count; index += 1) {
  const idempotencyKey = `mp-receivable-pay-w${worker}-${index}`;
  try {
    const result = postReceivablePayment(db, {
      customerId: 'customer-1',
      collectionContext: 'counter',
      locationId: 1,
      deviceId: actorContext.deviceId,
      cashSessionId,
      idempotencyKey,
      tenders: [{ channelCode: 'cash', grossMinor: 100_000n, changeMinor: 0n }],
      allocations: [{ receivableId: 'inv-mp', amountMinor: 100_000n }],
    }, actorContext);
    console.log(JSON.stringify({ worker, index, idempotencyKey, ok: true, paymentId: result.paymentId }));
  } catch (error) {
    console.log(JSON.stringify({ worker, index, idempotencyKey, ok: false, error: error instanceof Error ? error.message : String(error) }));
  }
}
db.close();
