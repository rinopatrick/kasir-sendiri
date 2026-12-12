import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
import { postPurchase, postTransfer } from '../src/posting.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';



function retiredDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'em10-runtime-install', 'runtime', 7100);
  const activation = activateEm9(db, 'em10-runtime-install', 'runtime', 7103, chain.em7ReportHash);
  retireEm10(db, 'em10-runtime-install', 'runtime', 7104, activation.checksum);
  return db;
}

function bigintRow(db: DatabaseSync, sql: string, ...params: Array<string | number>): Record<string, unknown> {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const row = statement.get(...params) as Record<string, unknown> | undefined;
  assert.ok(row, sql);
  return { ...row };
}

test('retired exact-only schema accepts exact purchase and transfer writes without legacy movement columns', () => {
  const db = retiredDb();
  const actor = testActor(['inventory.purchase.create', 'inventory.transfer.create'], { id: 'em10-runtime-owner' });
  const purchase = postPurchase(db, {
    itemId: 2, locationId: 2, qty: 1.5, unitCost: 100.25, actor,
    actorContext: postingActorContext(db, actor),
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: 'em10-device', idempotencyKey: 'em10-runtime-purchase-1',
    exactInput: { qty: '1.5', unitCostMinor: '10025' },
  });
  const purchaseRow = bigintRow(db, 'SELECT qty_scaled,unit_cost_minor FROM movements WHERE id=?', purchase.movementIds[0]);
  assert.deepEqual(purchaseRow, { qty_scaled: 1500000n, unit_cost_minor: 10025n });
  const transfer = postTransfer(db, {
    itemId: 2, fromLocationId: 2, toLocationId: 1, qty: 0.25, actor,
    actorContext: postingActorContext(db, actor), deviceId: 'em10-device', idempotencyKey: 'em10-runtime-transfer-1', refId: 'em10-runtime-transfer-1',
    exactInput: { qty: '0.25' },
  }, { allowNegativeStock: false });
  assert.equal(transfer.movementIds.length, 2);
  const projected = db.prepare('SELECT location_id, qty FROM stock_balance_projection WHERE item_id=2 ORDER BY location_id').all().map((row) => ({ ...(row as Record<string, unknown>) }));
  const exact = db.prepare('SELECT location_id, qty_scaled / 1000000.0 AS qty FROM movement_stock_exact WHERE item_id=2 ORDER BY location_id').all().map((row) => ({ ...(row as Record<string, unknown>) }));
  assert.deepEqual(projected, exact);
  assert.deepEqual(projected, [
    { location_id: 1, qty: 0.25 },
    { location_id: 2, qty: 1.25 },
  ]);
  db.close();
});
