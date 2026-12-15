import type { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../identity/types.ts';
import { formatQuantityString, moneyMinorFromUnits, moneyMinorToLegacyNumber, parseMoneyMinorString, quantityFromUnits, type MoneyMinor, type Quantity } from '../lib/exact-values.ts';
import { OpnameDomainError, parseSignedAdjustmentQuantity } from './primitives.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

export interface ExactMovementInsertInput {
  type: 'purchase' | 'adjust' | 'reversal';
  itemId: number;
  qtyExact: string;
  fromLocationId: number | null;
  toLocationId: number | null;
  unitCostMinor: string;
  refId: string;
  idempotencyKey: string;
  actor: ActorContext;
  note?: string | null;
  reversalOf?: number | null;
}

function integerBigint(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new OpnameDomainError('opname_exact_movement_unavailable', `${label} was not read as an exact integer`);
}

function finiteCompatibilityNumber(quantity: Quantity): number {
  const text = formatQuantityString(quantity);
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || Math.abs(numeric) > Number.MAX_SAFE_INTEGER) {
    throw new OpnameDomainError('invalid_input', 'exact quantity is outside legacy compatibility shadow range');
  }
  return numeric;
}

export function insertExactInventoryMovement(db: DatabaseSync, input: ExactMovementInsertInput): number {
  if (!Number.isSafeInteger(input.itemId) || input.itemId <= 0) throw new OpnameDomainError('invalid_input', 'item id invalid');
  const quantity = parseSignedAdjustmentQuantity(input.qtyExact);
  const unitCost = parseMoneyMinorString(input.unitCostMinor);
  if (unitCost.units < 0n) throw new OpnameDomainError('invalid_input', 'unit cost must be nonnegative');
  if (input.type === 'purchase' && (quantity.units <= 0n || input.fromLocationId !== null || input.toLocationId === null)) {
    throw new OpnameDomainError('invalid_input', 'purchase exact movement direction invalid');
  }
  if (input.type === 'adjust' && ((quantity.units < 0n && (input.fromLocationId === null || input.toLocationId !== null)) || (quantity.units > 0n && (input.fromLocationId !== null || input.toLocationId === null)))) {
    throw new OpnameDomainError('invalid_input', 'adjustment exact movement direction invalid');
  }
  const result = isExactMoneyEm10RetirementComplete(db)
    ? db.prepare(`
      INSERT INTO movements(
        type, item_id, from_loc, to_loc, ref_id, device_id, idempotency_key,
        reversal_of, note, actor_id, qty_scaled, unit_cost_minor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.type,
      input.itemId,
      input.fromLocationId,
      input.toLocationId,
      input.refId,
      input.actor.deviceId,
      input.idempotencyKey,
      input.reversalOf ?? null,
      input.note ?? null,
      input.actor.userId,
      quantity.units,
      unitCost.units,
    )
    : db.prepare(`
      INSERT INTO movements(
        type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
        unit_cost, reversal_of, note, actor_id, qty_scaled, unit_cost_minor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.type,
      input.itemId,
      finiteCompatibilityNumber(quantity),
      input.fromLocationId,
      input.toLocationId,
      input.refId,
      input.actor.deviceId,
      input.idempotencyKey,
      moneyMinorToLegacyNumber(unitCost, 'exact movement money'),
      input.reversalOf ?? null,
      input.note ?? null,
      input.actor.userId,
      quantity.units,
      unitCost.units,
    );
  return Number(result.lastInsertRowid);
}

interface MovementExactRow {
  id: number | bigint;
  type: string;
  qty_scaled: bigint | number | null;
  unit_cost_minor: bigint | number | null;
  from_loc: number | null;
  to_loc: number | null;
}

function movementRows(db: DatabaseSync, itemId: number, highwaterId: number, locationId?: number): MovementExactRow[] {
  if (locationId === undefined) {
    return db.prepare('SELECT id, type, qty_scaled, unit_cost_minor, from_loc, to_loc FROM movements WHERE item_id = ? AND id <= ? ORDER BY id').all(itemId, highwaterId) as unknown as MovementExactRow[];
  }
  return db.prepare('SELECT id, type, qty_scaled, unit_cost_minor, from_loc, to_loc FROM movements WHERE item_id = ? AND id <= ? AND (from_loc = ? OR to_loc = ?) ORDER BY id').all(itemId, highwaterId, locationId, locationId) as unknown as MovementExactRow[];
}

function exactQuantityUnits(row: MovementExactRow): bigint {
  if (row.qty_scaled === null) throw new OpnameDomainError('opname_exact_movement_unavailable', 'legacy movement evidence is not exact');
  return integerBigint(row.qty_scaled, 'movement qty_scaled');
}

export function maxMovementHighwaterId(db: DatabaseSync): number {
  const row = db.prepare('SELECT COALESCE(MAX(id), 0) AS highwater FROM movements').get() as { highwater: number | bigint };
  return Number(row.highwater);
}

export function exactBookQuantityAtHighwater(db: DatabaseSync, input: { itemId: number; locationId: number; highwaterId: number }): Quantity {
  let sum = 0n;
  for (const row of movementRows(db, input.itemId, input.highwaterId, input.locationId)) {
    const units = exactQuantityUnits(row);
    if (units < 0n && row.from_loc === input.locationId) sum += units;
    else if (units > 0n && row.to_loc === input.locationId) sum += units;
    else if (row.type === 'transfer' && row.from_loc !== null && row.to_loc !== null) continue;
    else throw new OpnameDomainError('opname_exact_movement_unavailable', 'exact movement direction is inconsistent with opname stock semantics');
  }
  return quantityFromUnits(sum);
}

function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new OpnameDomainError('opname_cost_unavailable', 'cost quantity denominator is not positive');
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const absolute = remainder < 0n ? -remainder : remainder;
  if (absolute * 2n < denominator) return quotient;
  return numerator >= 0n ? quotient + 1n : quotient - 1n;
}

export function exactMovingAverageCostAtHighwater(db: DatabaseSync, input: { itemId: number; highwaterId: number }): MoneyMinor {
  let costedQty = 0n;
  let costSum = 0n;
  let totalStock = 0n;
  for (const row of movementRows(db, input.itemId, input.highwaterId)) {
    const qty = exactQuantityUnits(row);
    totalStock += qty;
    if (row.unit_cost_minor !== null) {
      const cost = integerBigint(row.unit_cost_minor, 'movement unit_cost_minor');
      costedQty += qty;
      costSum += qty * cost;
    }
  }
  if (totalStock - costedQty > 0n) throw new OpnameDomainError('opname_cost_unavailable', 'unvalued exact stock exists');
  if (costedQty <= 0n || costSum < 0n) throw new OpnameDomainError('opname_cost_unavailable', 'canonical moving-average cost is unavailable');
  return moneyMinorFromUnits(divideHalfUp(costSum, costedQty));
}

export function exactCurrentStock(db: DatabaseSync, input: { itemId: number; locationId: number }): Quantity {
  return exactBookQuantityAtHighwater(db, { ...input, highwaterId: maxMovementHighwaterId(db) });
}
