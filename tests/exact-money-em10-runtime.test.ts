import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { runExactMoneyEm7Migration } from '../src/db/exact-money-em7-migration.ts';
import { activateExactMoneyAuthority, runExactMoneyEm9CutoverMigration } from '../src/db/exact-money-em9-cutover.ts';
import { executeExactMoneyEm10Retirement, runExactMoneyEm10RetirementMigration } from '../src/db/exact-money-em10-retirement.ts';
import { closeDrawerSession, openDrawerSession, postSaleDocument } from '../src/payments.ts';
import { postPurchase, postTransfer } from '../src/posting.ts';
import { getItems, getStockSummary } from '../src/read-models.ts';
import { testActor } from './helpers/posting-actor.ts';
import { postingActorContext } from './helpers/posting-actor-context.ts';
import { activateEm9, migrateThroughEm8, retireEm10 } from './helpers/exact-money-chain.ts';
import { openDurableKasirDatabase } from '../src/db/durability.ts';



function retiredDb(t: test.TestContext): DatabaseSync {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-em10-runtime-'));
  const handle = openDurableKasirDatabase(join(dir, 'runtime.sqlite'));
  t.after(() => {
    try { handle.close(); } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
  });
  const db = handle.db;
  buildExactMoneyPreMigrationFixture(db);
  const chain = migrateThroughEm8(db, 'em10-runtime-install', 'runtime', 7100);
  const activation = activateEm9(db, 'em10-runtime-install', 'runtime', 7103, chain.em8ReportHash);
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

test('retired exact-only schema accepts exact purchase and transfer writes without legacy movement columns', (t) => {
  const db = retiredDb(t);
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
});


test('post-retirement core store operations run exact-only', (t) => {
  const db = retiredDb(t);
  const actor = testActor(['inventory.purchase.create', 'sale.create', 'drawer.close'], {
    id: 'em10-core-operator', deviceId: 'em10-core-device', sessionId: 'em10-core-session',
  });
  const actorContext = postingActorContext(db, actor, 2);
  const opened = openDrawerSession(db, {
    locationId: 2, cashierId: actor.id, openingFloat: 1000, openingFloatMinor: '100000',
    deviceId: 'em10-core-device', idempotencyKey: 'em10-core-open-drawer',
  });
  assert.equal(opened.openingFloat, 1000);

  postPurchase(db, {
    itemId: 1, locationId: 2, qty: 2, unitCost: 9000, actor,
    actorContext, settlement: { kind: 'paid_now', channelCode: 'cash' },
    deviceId: 'em10-core-device', idempotencyKey: 'em10-core-purchase',
    exactInput: { qty: '2', unitCostMinor: '900000' },
  });
  const sale = postSaleDocument(db, {
    locationId: 2, cashSessionId: opened.sessionId, actor, actorContext,
    deviceId: 'em10-core-device', idempotencyKey: 'em10-core-sale',
    lines: [{ itemId: 1, qty: 0.5, unitPrice: 15000, discountPercent: 0 }],
    payments: [{ channelCode: 'cash', amount: 7500 }],
    exactInput: {
      lines: [{ itemId: 1, qty: '0.5', unitPriceMinor: '1500000', discountPercent: '0' }],
      payments: [{ channelCode: 'cash', amountMinor: '750000' }],
    },
  }, { allowNegativeStock: false });
  assert.equal(sale.totalMinor, '750000');
  assert.equal(sale.paymentAllocationIds.length, 1);
  const allocation = bigintRow(db, 'SELECT amount_minor FROM payment_allocations WHERE id=?', sale.paymentAllocationIds[0]);
  assert.deepEqual(allocation, { amount_minor: 750000n });

  const closed = closeDrawerSession(db, {
    sessionId: opened.sessionId, countedCash: 8500, countedCashMinor: '850000', actor,
    deviceId: 'em10-core-device', idempotencyKey: 'em10-core-close-drawer',
  });
  assert.equal(closed.expectedCash, 8500);
  assert.equal(closed.countedCash, 8500);
  assert.equal(closed.difference, 0);
  const sessionRow = bigintRow(db, 'SELECT opening_float_minor,expected_cash_minor,counted_cash_minor,difference_minor FROM cash_sessions WHERE id=?', opened.sessionId);
  assert.deepEqual(sessionRow, {
    opening_float_minor: 100000n, expected_cash_minor: 850000n, counted_cash_minor: 850000n, difference_minor: 0n,
  });

  const catalog = getItems(db);
  assert.equal(catalog.find((item) => item.id === 1)?.price, 15000);
  const stock = getStockSummary(db).find((item) => item.id === 1);
  assert.equal(stock?.quantities['2'], 1.75);
});
