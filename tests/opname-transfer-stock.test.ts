import test from 'node:test';
import assert from 'node:assert/strict';
import { exactBookQuantityAtHighwater, insertExactInventoryMovement, maxMovementHighwaterId } from '../src/opname/stock.ts';
import { formatQuantityString } from '../src/lib/exact-values.ts';
import { openIdentityTestDb, seedIdentityActor } from './helpers/identity-actor-context.ts';

test('opname exact book quantity understands paired transfer endpoint rows', () => {
  const db = openIdentityTestDb();
  db.exec("INSERT INTO items(id,sku,name,price,unit) VALUES (1,'SKU-1','Item One',1000,'pcs')");
  const actor = seedIdentityActor(db, { userId: 'owner', roleKey: 'owner', locationId: 1 });
  insertExactInventoryMovement(db, {
    type: 'purchase', itemId: 1, qtyExact: '10', fromLocationId: null, toLocationId: 1,
    unitCostMinor: '100', refId: 'purchase-1', idempotencyKey: 'purchase-1', actor,
  });
  db.prepare(`
    INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, actor_id, qty_scaled, unit_cost_minor)
    VALUES
      ('transfer', 1, -3, 1, 2, 'TR/1', ?, 'transfer-1:out', ?, -3000000, 100),
      ('transfer', 1, 3, 1, 2, 'TR/1', ?, 'transfer-1:in', ?, 3000000, 100)
  `).run(actor.deviceId, actor.userId, actor.deviceId, actor.userId);
  const highwater = maxMovementHighwaterId(db);
  assert.equal(formatQuantityString(exactBookQuantityAtHighwater(db, { itemId: 1, locationId: 1, highwaterId: highwater })), '7');
  assert.equal(formatQuantityString(exactBookQuantityAtHighwater(db, { itemId: 1, locationId: 2, highwaterId: highwater })), '3');
  db.close();
});
