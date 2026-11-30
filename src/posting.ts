import type { DatabaseSync } from 'node:sqlite';

export type Role = 'admin' | 'cashier';
export interface Actor {
  id: string;
  role: Role;
  permissions: string[];
}

export interface PostingPolicy {
  maxDiscountPercent: number;
  allowNegativeStock: boolean;
}

export interface PostingResult {
  movementIds: number[];
}

interface BasePosting {
  itemId: number;
  actor: Actor;
  deviceId: string;
  idempotencyKey: string;
  refId?: string;
  note?: string;
}

export interface PurchasePosting extends BasePosting {
  locationId: number;
  qty: number;
  unitCost: number;
}

export interface SalePosting extends BasePosting {
  locationId: number;
  qty: number;
  unitPrice: number;
  discountPercent?: number;
}

export interface TransferPosting extends BasePosting {
  fromLocationId: number;
  toLocationId: number;
  qty: number;
}

export interface AdjustPosting extends BasePosting {
  locationId: number;
  qty: number;
}

export interface ReversalPosting {
  refId: string;
  actor: Actor;
  deviceId: string;
  idempotencyKeyPrefix: string;
  note?: string;
}

interface MovementInsert {
  type: 'sale' | 'purchase' | 'transfer' | 'adjust' | 'bundle_out' | 'reversal';
  itemId: number;
  qty: number;
  fromLoc: number | null;
  toLoc: number | null;
  refId: string;
  deviceId: string;
  idempotencyKey: string;
  unitCost?: number | null;
  unitPrice?: number | null;
  discountPercent?: number | null;
  reversalOf?: number | null;
  note?: string | null;
}

function insertMovement(db: DatabaseSync, movement: MovementInsert): number {
  const result = db.prepare(`
    INSERT INTO movements(
      type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
      unit_cost, unit_price, discount_percent, reversal_of, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    movement.type, movement.itemId, movement.qty, movement.fromLoc, movement.toLoc,
    movement.refId, movement.deviceId, movement.idempotencyKey,
    movement.unitCost ?? null, movement.unitPrice ?? null,
    movement.discountPercent ?? null, movement.reversalOf ?? null, movement.note ?? null,
  );
  return Number(result.lastInsertRowid);
}

function stockAt(db: DatabaseSync, itemId: number, locationId: number): number {
  const row = db.prepare('SELECT qty FROM movement_stock WHERE item_id = ? AND location_id = ?').get(itemId, locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

function assertPositiveQty(qty: number): void {
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('qty must be positive');
}

function assertStockAvailable(db: DatabaseSync, itemId: number, locationId: number, qty: number, policy: PostingPolicy): void {
  if (!policy.allowNegativeStock && stockAt(db, itemId, locationId) < qty) throw new Error('insufficient stock');
}

function averageCost(db: DatabaseSync, itemId: number): number {
  const row = db.prepare(`
    SELECT SUM(qty * unit_cost) AS cost_sum, SUM(qty) AS qty_sum
    FROM movements
    WHERE item_id = ? AND unit_cost IS NOT NULL
  `).get(itemId) as { cost_sum: number | null; qty_sum: number | null };
  if (!row.cost_sum || !row.qty_sum || row.qty_sum <= 0) throw new Error('cost unknown: purchase movement with unit_cost required');
  return row.cost_sum / row.qty_sum;
}

function itemPrice(db: DatabaseSync, itemId: number): number {
  const row = db.prepare('SELECT price FROM items WHERE id = ?').get(itemId) as { price: number } | undefined;
  if (!row) throw new Error('item not found');
  return row.price;
}

function transacted<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function postPurchase(db: DatabaseSync, input: PurchasePosting): PostingResult {
  assertPositiveQty(input.qty);
  if (!Number.isFinite(input.unitCost) || input.unitCost < 0) throw new Error('unitCost must be zero or positive');
  const movementId = insertMovement(db, {
    type: 'purchase', itemId: input.itemId, qty: input.qty, fromLoc: null, toLoc: input.locationId,
    refId: input.refId ?? input.idempotencyKey, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
    unitCost: input.unitCost, note: input.note,
  });
  return { movementIds: [movementId] };
}

export function postSale(db: DatabaseSync, input: SalePosting, policy: PostingPolicy): PostingResult {
  assertPositiveQty(input.qty);
  const discountPercent = input.discountPercent ?? 0;
  if (discountPercent < 0 || discountPercent > policy.maxDiscountPercent) throw new Error(`discount above cap ${policy.maxDiscountPercent}`);
  if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) throw new Error('unitPrice must be zero or positive');
  const listPrice = itemPrice(db, input.itemId);
  if (input.actor.role !== 'admin' && input.unitPrice !== listPrice && !input.actor.permissions.includes('price_override')) {
    throw new Error('price_override permission required');
  }
  const effectivePrice = input.unitPrice * (1 - discountPercent / 100);
  const cost = averageCost(db, input.itemId);
  if (effectivePrice + 1e-9 < cost) throw new Error('effective price below cost');
  assertStockAvailable(db, input.itemId, input.locationId, input.qty, policy);
  const movementId = insertMovement(db, {
    type: 'sale', itemId: input.itemId, qty: -input.qty, fromLoc: input.locationId, toLoc: null,
    refId: input.refId ?? input.idempotencyKey, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
    unitPrice: input.unitPrice, discountPercent, note: input.note,
  });
  return { movementIds: [movementId] };
}

export function postTransfer(db: DatabaseSync, input: TransferPosting, policy: PostingPolicy): PostingResult {
  assertPositiveQty(input.qty);
  if (input.fromLocationId === input.toLocationId) throw new Error('transfer locations must differ');
  assertStockAvailable(db, input.itemId, input.fromLocationId, input.qty, policy);
  const refId = input.refId ?? input.idempotencyKey;
  return transacted(db, () => {
    const outId = insertMovement(db, {
      type: 'transfer', itemId: input.itemId, qty: -input.qty, fromLoc: input.fromLocationId, toLoc: input.toLocationId,
      refId, deviceId: input.deviceId, idempotencyKey: `${input.idempotencyKey}:out`, note: input.note,
    });
    const inId = insertMovement(db, {
      type: 'transfer', itemId: input.itemId, qty: input.qty, fromLoc: input.fromLocationId, toLoc: input.toLocationId,
      refId, deviceId: input.deviceId, idempotencyKey: `${input.idempotencyKey}:in`, note: input.note,
    });
    return { movementIds: [outId, inId] };
  });
}

export function postAdjust(db: DatabaseSync, input: AdjustPosting, policy: PostingPolicy): PostingResult {
  if (!Number.isFinite(input.qty) || input.qty === 0) throw new Error('adjust qty must be non-zero');
  if (input.qty < 0) assertStockAvailable(db, input.itemId, input.locationId, -input.qty, policy);
  const negative = input.qty < 0;
  const movementId = insertMovement(db, {
    type: 'adjust', itemId: input.itemId, qty: input.qty,
    fromLoc: negative ? input.locationId : null, toLoc: negative ? null : input.locationId,
    refId: input.refId ?? input.idempotencyKey, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey, note: input.note,
  });
  return { movementIds: [movementId] };
}

interface MovementRow {
  id: number;
  item_id: number;
  qty: number;
  from_loc: number | null;
  to_loc: number | null;
  unit_cost: number | null;
  unit_price: number | null;
  discount_percent: number | null;
}

export function postReversal(db: DatabaseSync, input: ReversalPosting): PostingResult {
  if (input.actor.role !== 'admin') throw new Error('reversal requires admin');
  const originals = db.prepare(`
    SELECT id, item_id, qty, from_loc, to_loc, unit_cost, unit_price, discount_percent
    FROM movements
    WHERE ref_id = ? AND reversal_of IS NULL
    ORDER BY id
  `).all(input.refId) as unknown as MovementRow[];
  if (originals.length === 0) throw new Error('movement ref not found');
  for (const original of originals) {
    const existing = db.prepare('SELECT COUNT(*) AS count FROM movements WHERE reversal_of = ?').get(original.id) as { count: number };
    if (existing.count > 0) throw new Error('movement ref already reversed');
  }
  return transacted(db, () => {
    const movementIds: number[] = [];
    for (const original of originals) {
      const inverseQty = -original.qty;
      const originalLocation = original.qty < 0 ? original.from_loc : original.to_loc;
      if (originalLocation === null) throw new Error('cannot reverse movement without stock location');
      movementIds.push(insertMovement(db, {
        type: 'reversal', itemId: original.item_id, qty: inverseQty,
        fromLoc: inverseQty < 0 ? originalLocation : null,
        toLoc: inverseQty > 0 ? originalLocation : null,
        refId: input.refId, deviceId: input.deviceId,
        idempotencyKey: `${input.idempotencyKeyPrefix}:${original.id}`,
        unitCost: original.unit_cost, unitPrice: original.unit_price,
        discountPercent: original.discount_percent, reversalOf: original.id, note: input.note,
      }));
    }
    return { movementIds };
  });
}
