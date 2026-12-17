import { DatabaseSync } from 'node:sqlite';
import { postPurchase, type Actor } from '../../src/posting.ts';
import type { ActorContext } from '../../src/identity/types.ts';

const [dbPath, actorContextText, countText] = process.argv.slice(2);
const actorContext = JSON.parse(actorContextText) as ActorContext;
const count = Number(countText);
const actor: Actor = {
  id: actorContext.userId,
  permissions: ['inventory.purchase.create'],
  deviceId: actorContext.deviceId,
  sessionId: actorContext.sessionId,
};
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 10000');
db.exec('PRAGMA foreign_keys = ON');
let written = 0;
const errors: string[] = [];
try {
  for (let index = 0; index < count; index += 1) {
    try {
      postPurchase(db, {
        itemId: 1,
        locationId: 1,
        qty: 1,
        unitCost: 10,
        actor,
        actorContext,
        settlement: { kind: 'paid_now', channelCode: 'cash' },
        deviceId: actorContext.deviceId,
        idempotencyKey: `r5-export-writer-purchase-${index}`,
        exactInput: { qty: '1.000000', unitCostMinor: '1000' },
      });
      written += 1;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  console.log(JSON.stringify({ ok: errors.length === 0, written, errors }));
} finally {
  db.close();
}
