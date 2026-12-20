import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { writeAuditEvent } from './identity/audit.ts';
import type { ActorContext, AuditNetworkContext } from './identity/types.ts';
import { writeInventoryAdjustPostedAudit, writeInventoryReversalPostedAudit } from './fraud/evidence-writer.ts';
import {
  assertFullActorContext,
  assertPurchaseSettlement,
  postAdjustmentInventoryJournal,
  postPurchaseInventoryJournal,
  postInventoryReversalJournal,
  postTransferInventoryJournal,
  type PurchaseSettlementInput,
} from './accounting/inventory-posting.ts';
import { assertNoActiveOpnameOverlap } from './opname/conflicts.ts';
import { addExactDecimal, compareExactDecimal, divideExactDecimal, exactDecimalToString, multiplyExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits, subtractExactDecimal, type ExactDecimal } from './lib/exact-number.ts';
import {
  applyPercentToMoneyMinor,
  formatMoneyMajorDecimalString,
  formatPercentString,
  formatQuantityString,
  moneyMinorFromExactDecimal,
  parseMoneyMinorString,
  parsePercentString,
  parseQuantityString,
  percentFromExactDecimal,
  percentFromUnits,
  quantityFromExactDecimal,
  quantityFromUnits,
} from './lib/exact-values.ts';
import { assertSqliteInt64Range } from './lib/sqlite-bigint.ts';
import { isExactMoneyAuthorityActive } from './db/exact-money-em9-cutover.ts';
import { isExactMoneyEm10RetirementComplete } from './db/exact-money-em10-retirement.ts';
import { exactStockUnitsAt } from './stock-exact.ts';

export interface PostingActor {
  id: string;
  permissions: string[];
  sessionId?: string;
  deviceId?: string;
}
/**
 * Compatibility alias for older internal call sites. The shape is deliberately
 * capability-only: no role claim is part of posting authority.
 */
export type Actor = PostingActor;
export interface PostingPolicy { allowNegativeStock: boolean }
export interface PostingAuditContext {
  locationId?: number | null;
  isRemote?: boolean | null;
  networkContext?: AuditNetworkContext;
}
export interface PostingResult { movementIds: number[] }

export class PostingPermissionError extends Error {
  readonly permission: string;

  constructor(permission: string) {
    super(`${permission} permission required`);
    this.name = 'PostingPermissionError';
    this.permission = permission;
  }
}

interface BasePosting {
  itemId: number;
  actor: Actor;
  deviceId: string;
  idempotencyKey: string;
  refId?: string;
  note?: string;
}
export interface PurchasePosting extends BasePosting { locationId: number; qty: number; unitCost: number; actorContext: ActorContext; settlement: PurchaseSettlementInput; exactInput?: { qty: string; unitCostMinor: string } }
export interface ExactSalePostingInput {
  qty: string;
  unitPriceMinor: string;
  discountPercent?: string;
}
export interface SalePosting extends BasePosting {
  locationId: number; qty: number; unitPrice: number; discountPercent?: number;
  exactInput?: ExactSalePostingInput;
}
export interface TransferPosting extends BasePosting { fromLocationId: number; toLocationId: number; qty: number; actorContext: ActorContext; exactInput?: { qty: string } }
export interface AdjustPosting extends BasePosting { locationId: number; qty: number; unitCost?: number; actorContext: ActorContext; exactInput?: { qty: string; unitCostMinor?: string } }
export interface ReversalPosting { refId: string; actor: Actor; actorContext: ActorContext; deviceId: string; idempotencyKeyPrefix: string; note?: string }

type MovementType = 'sale' | 'purchase' | 'transfer' | 'adjust' | 'bundle_out' | 'reversal';
interface MovementInsert {
  type: MovementType; itemId: number; qty: number; fromLoc: number | null; toLoc: number | null;
  refId: string; deviceId: string; idempotencyKey: string; actorId: string;
  unitCost?: number | null; unitPrice?: number | null; discountPercent?: number | null;
  reversalOf?: number | null; note?: string | null;
  qtyScaledUnits?: bigint | null;
  unitCostMinorUnits?: bigint | null;
  unitPriceMinorUnits?: bigint | null;
  discountPercentScaledUnits?: bigint | null;
}

function assertText(value: string, name: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`${name} must be non-empty`);
}
function assertId(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
}
function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new Error(`${name} must be finite`);
}
function assertPositiveQty(qty: number): void {
  assertFinite(qty, 'qty');
  if (qty <= 0) throw new Error('qty must be positive');
}
function assertActor(actor: Actor): void {
  assertText(actor.id, 'actor.id');
  if (!Array.isArray(actor.permissions) || actor.permissions.some((permission) => typeof permission !== 'string' || permission.length === 0 || permission.length > 120)) {
    throw new Error('actor.permissions invalid');
  }
  if (actor.sessionId !== undefined && typeof actor.sessionId !== 'string') throw new Error('actor.sessionId invalid');
  if (actor.deviceId !== undefined && typeof actor.deviceId !== 'string') throw new Error('actor.deviceId invalid');
}

function hasPermission(actor: Actor, permission: string): boolean {
  return actor.permissions.includes(permission);
}

function requirePostingPermission(actor: Actor, permission: string): void {
  if (!hasPermission(actor, permission)) throw new PostingPermissionError(permission);
}
function assertPolicy(policy: PostingPolicy): void {
  if (typeof policy.allowNegativeStock !== 'boolean') throw new Error('allowNegativeStock must be boolean');
}
function assertBase(input: BasePosting): void {
  assertId(input.itemId, 'itemId'); assertActor(input.actor); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKey, 'idempotencyKey');
  if (input.refId !== undefined) assertText(input.refId, 'refId');
  if (input.note !== undefined && typeof input.note !== 'string') throw new Error('note must be string');
}
function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (typeof value === 'bigint') return JSON.stringify(value.toString(10));
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`).join(',')}}`;
}

export function canonicalActorPayloadInput<T extends { actor: Actor }>(input: T): T {
  // Authority snapshots are evaluated on every invocation, but they are not the
  // business payload protected by idempotency. Keeping only the stable actor id
  // lets a retry survive session rotation or unrelated capability grants while
  // still distinguishing the same operational key submitted by another user.
  const copy: Record<string, unknown> = { ...input, actor: { id: input.actor.id, permissions: [] } };
  delete copy.actorContext;
  return copy as T;
}

function payloadHash(payload: unknown): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex');
}
const transactionDepths = new WeakMap<DatabaseSync, number>();

interface PendingFloorProbe {
  actorId: string;
  itemId: number;
  probePrice: string;
}

/**
 * Floor evaluations observed inside the currently open outermost posting
 * transaction. A probe represents one accept/reject bit of the confidential
 * cost floor an override actor is positioned to observe, and the bit is keyed
 * by the exact effective price floor-evaluated: two probes at the same price
 * re-observe the same bit, while two probes at different prices are different
 * bits because the floor can fall between them. The bit is paid for when its
 * sale commits — a real, audited, stock-moving document — so settled probes
 * are dropped on commit. On rollback no sale exists, yet the caller already
 * observed the bit through the failure, so every distinct actor+item+price
 * probe consumes one unit of the override failure budget. Charging per
 * distinct price is what closes the rollback-dedup amplifier: a multi-line
 * document probing one item at many prices behind a poisoned trailing line
 * pays one unit per bit observed, not one unit total. Fail-fast posting
 * callers never catch inside the transaction, so the outermost boundary is
 * the exact settle point for every current flow.
 */
const pendingFloorProbes = new WeakMap<DatabaseSync, PendingFloorProbe[]>();

function recordFloorProbe(db: DatabaseSync, actorId: string, itemId: number, probePrice: string): void {
  const pending = pendingFloorProbes.get(db);
  if (pending !== undefined) {
    pending.push({ actorId, itemId, probePrice });
    return;
  }
  pendingFloorProbes.set(db, [{ actorId, itemId, probePrice }]);
}

function settleFloorProbes(db: DatabaseSync, committed: boolean): void {
  const pending = pendingFloorProbes.get(db);
  if (pending === undefined) return;
  pendingFloorProbes.delete(db);
  if (committed) return;
  const charged = new Set<string>();
  for (const probe of pending) {
    const key = `${probe.actorId}|${probe.itemId}|${probe.probePrice}`;
    if (charged.has(key)) continue;
    charged.add(key);
    priceOverrideFloorLimiter(db).recordFailure(probe.actorId, probe.itemId);
  }
}

export function transacted<T>(db: DatabaseSync, work: () => T): T {
  const depth = transactionDepths.get(db) ?? 0;
  if (depth === 0) {
    db.exec('BEGIN IMMEDIATE');
    transactionDepths.set(db, 1);
    let committed = false;
    try { const result = work(); db.exec('COMMIT'); committed = true; return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
    finally {
      transactionDepths.delete(db);
      settleFloorProbes(db, committed);
    }
  }
  const name = `posting_sp_${depth}`;
  db.exec(`SAVEPOINT ${name}`);
  transactionDepths.set(db, depth + 1);
  try { const result = work(); db.exec(`RELEASE SAVEPOINT ${name}`); return result; }
  catch (error) {
    db.exec(`ROLLBACK TO SAVEPOINT ${name}`);
    db.exec(`RELEASE SAVEPOINT ${name}`);
    throw error;
  } finally { transactionDepths.set(db, depth); }
}
export function executePosting<T extends object>(db: DatabaseSync, key: string, payload: unknown, write: () => T): T {
  return transacted(db, () => {
    const hash = payloadHash(payload);
    const existing = db.prepare('SELECT payload_hash, result_json FROM posting_requests WHERE idempotency_key = ?').get(key) as { payload_hash: string; result_json: string } | undefined;
    if (existing) {
      if (existing.payload_hash !== hash) throw new Error('idempotency key conflict');
      return JSON.parse(existing.result_json) as T;
    }
    const result = write();
    db.prepare('INSERT INTO posting_requests(idempotency_key, payload_hash, result_json) VALUES (?, ?, ?)').run(key, hash, JSON.stringify(result));
    return result;
  });
}

export type PostingRequestState = 'absent' | 'replay' | 'conflict';

/**
 * Read-only classification of an idempotency key against the exact payload a
 * caller is about to post, using the same canonical payload hash executePosting
 * commits. `replay` means a cached result already exists for exactly this
 * payload, so every business-effect validation that must only run when state
 * can actually change (approval preflight, policy overlays) can be skipped:
 * the replay re-reads a committed outcome and produces no new effect. That
 * skip is mandatory rather than optional — an approval-backed sale can never
 * revalidate its already-consumed approval, and a tightened policy must not
 * convert a committed sale's idempotent retry into a failure the client would
 * interpret as license to sell again. `conflict` means the key was spent on a
 * different payload; callers may surface the conflict before touching
 * one-time resources such as approval codes. executePosting still performs
 * its own authoritative check inside the transaction.
 */
export function classifyPostingRequest(db: DatabaseSync, key: string, payload: unknown): PostingRequestState {
  const existing = db.prepare('SELECT payload_hash FROM posting_requests WHERE idempotency_key = ?').get(key) as { payload_hash: string } | undefined;
  if (existing === undefined) return 'absent';
  return existing.payload_hash === payloadHash(payload) ? 'replay' : 'conflict';
}
function exactQuantityUnitsOrNull(value: number): bigint | null {
  try {
    return quantityFromExactDecimal(parseExactDecimal(value)).units;
  } catch {
    return null;
  }
}

function exactMoneyUnitsOrNull(value: number | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  try {
    return moneyMinorFromExactDecimal(parseExactDecimal(value)).units;
  } catch {
    return null;
  }
}

function exactPercentUnitsOrNull(value: number | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  return percentFromExactDecimal(parseExactDecimal(value)).units;
}

function insertMovement(db: DatabaseSync, movement: MovementInsert): number {
  const qtyScaledUnits = movement.qtyScaledUnits ?? exactQuantityUnitsOrNull(movement.qty);
  const unitCostMinorUnits = movement.unitCostMinorUnits !== undefined ? movement.unitCostMinorUnits : exactMoneyUnitsOrNull(movement.unitCost);
  const unitPriceMinorUnits = movement.unitPriceMinorUnits !== undefined ? movement.unitPriceMinorUnits : exactMoneyUnitsOrNull(movement.unitPrice);
  const discountPercentScaledUnits = movement.discountPercentScaledUnits !== undefined ? movement.discountPercentScaledUnits : exactPercentUnitsOrNull(movement.discountPercent);
  // Defense-in-depth (D2): no new costed row may be born with a silent NULL exact
  // cost in any schema mode that carries the exact cost channel. A conversion
  // failure here means an internal boundary was bypassed — it is a server-side
  // integrity error, never caller validation. Genuinely unvalued movements
  // (unitCost null since the caller) are unaffected.
  if (!isExactMoneyEm10RetirementComplete(db) && movement.unitCost != null && unitCostMinorUnits === null) {
    throw new Error('exact movement cost evidence cannot be represented');
  }
  if (isExactMoneyEm10RetirementComplete(db)) {
    if (qtyScaledUnits === null) throw new Error('exact quantity evidence required after EM-10 retirement');
    const result = db.prepare(`
      INSERT INTO movements(
        type, item_id, qty_scaled, from_loc, to_loc, ref_id, device_id, idempotency_key,
        unit_cost_minor, unit_price_minor, discount_percent_scaled, reversal_of, note, actor_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      movement.type, movement.itemId, qtyScaledUnits, movement.fromLoc, movement.toLoc,
      movement.refId, movement.deviceId, movement.idempotencyKey,
      unitCostMinorUnits, unitPriceMinorUnits, discountPercentScaledUnits,
      movement.reversalOf ?? null, movement.note ?? null, movement.actorId,
    );
    return Number(result.lastInsertRowid);
  }
  if (isExactMoneyAuthorityActive(db)) {
    const result = db.prepare(`
      INSERT INTO movements(
        type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
        unit_cost, unit_price, discount_percent, reversal_of, note, actor_id,
        qty_scaled, unit_cost_minor, unit_price_minor, discount_percent_scaled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      movement.type, movement.itemId, movement.qty, movement.fromLoc, movement.toLoc,
      movement.refId, movement.deviceId, movement.idempotencyKey,
      movement.unitCost ?? null, movement.unitPrice ?? null, movement.discountPercent ?? null,
      movement.reversalOf ?? null, movement.note ?? null, movement.actorId,
      qtyScaledUnits, unitCostMinorUnits, unitPriceMinorUnits, discountPercentScaledUnits,
    );
    return Number(result.lastInsertRowid);
  }
  const result = db.prepare(`
    INSERT INTO movements(
      type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key,
      unit_cost, unit_price, discount_percent, reversal_of, note, actor_id,
      qty_scaled, unit_cost_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    movement.type, movement.itemId, movement.qty, movement.fromLoc, movement.toLoc,
    movement.refId, movement.deviceId, movement.idempotencyKey,
    movement.unitCost ?? null, movement.unitPrice ?? null, movement.discountPercent ?? null,
    movement.reversalOf ?? null, movement.note ?? null, movement.actorId,
    qtyScaledUnits, unitCostMinorUnits,
  );
  return Number(result.lastInsertRowid);
}
function stockAt(db: DatabaseSync, itemId: number, locationId: number): number {
  const row = db.prepare('SELECT qty FROM stock_balance_projection WHERE item_id = ? AND location_id = ?').get(itemId, locationId) as { qty: number } | undefined;
  return row?.qty ?? 0;
}

function sqliteIntegerUnits(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new Error(`${label} sqlite integer units unavailable`);
}

function exactGlobalStockUnits(db: DatabaseSync, itemId: number): bigint {
  const missing = db.prepare('SELECT COUNT(*) AS count FROM movements WHERE item_id = ? AND qty_scaled IS NULL').get(itemId) as { count: number };
  if (missing.count > 0) throw new Error('exact inventory quantity evidence unavailable');
  const statement = db.prepare('SELECT COALESCE(SUM(qty_scaled), 0) AS qty FROM movements WHERE item_id = ?');
  statement.setReadBigInts(true);
  const row = statement.get(itemId) as { qty: bigint | number };
  return sqliteIntegerUnits(row.qty, 'exact global movement stock');
}

function quantityUnitsAsLegacyNumber(units: bigint): number {
  return Number(formatQuantityString(quantityFromUnits(units)));
}

interface NegativeStockOverride {
  itemId: number;
  locationId: number;
  requestedQty: number;
  availableQty: number;
}

function assertStockAvailable(db: DatabaseSync, itemId: number, locationId: number, qty: number, policy: PostingPolicy, actor: Actor, exactQtyUnits?: bigint): NegativeStockOverride | null {
  if (exactQtyUnits !== undefined) {
    const availableUnits = exactStockUnitsAt(db, itemId, locationId);
    if (availableUnits >= exactQtyUnits) return null;
    if (!policy.allowNegativeStock) throw new Error('insufficient stock');
    requirePostingPermission(actor, 'inventory.negative_stock.override');
    return { itemId, locationId, requestedQty: qty, availableQty: quantityUnitsAsLegacyNumber(availableUnits) };
  }
  const availableQty = stockAt(db, itemId, locationId);
  if (availableQty >= qty) return null;
  if (!policy.allowNegativeStock) throw new Error('insufficient stock');
  requirePostingPermission(actor, 'inventory.negative_stock.override');
  return { itemId, locationId, requestedQty: qty, availableQty };
}

function auditNegativeStockOverride(
  db: DatabaseSync,
  actor: Actor,
  deviceId: string,
  operation: 'sale' | 'transfer' | 'adjust' | 'reversal',
  override: NegativeStockOverride,
  auditContext: PostingAuditContext = {},
): void {
  writeAuditEvent(db, {
    actor: {
      userId: actor.id,
      sessionId: actor.sessionId,
      deviceId: actor.deviceId ?? deviceId,
      locationId: override.locationId,
      isRemote: auditContext.isRemote ?? null,
    },
    action: 'inventory.negative_stock.override',
    objectType: 'inventory_item',
    objectId: String(override.itemId),
    outcome: 'success',
    after: {
      permission: 'inventory.negative_stock.override',
      operation,
      itemId: override.itemId,
      locationId: override.locationId,
      requestedQty: override.requestedQty,
      availableQty: override.availableQty,
    },
    networkContext: auditContext.networkContext,
  });
}
interface ExactAverageCostRatio {
  numerator: bigint;
  denominator: bigint;
}

interface LegacyAverageCostEvidence {
  cost: number;
  exactCost: ExactAverageCostRatio;
}

function exactZeroDecimal(): ExactDecimal {
  return parseExactDecimal(0);
}

/**
 * Legacy movement REALs are evidence, not computational authority. Their
 * shortest round-trip decimal representations are summed exactly so a binary
 * float artifact cannot hide or fabricate unvalued stock; the returned `cost`
 * remains the historical REAL projection only for writing the compatibility
 * column, while `exactCost` is the comparison authority.
 */
function averageCostEvidence(db: DatabaseSync, itemId: number): LegacyAverageCostEvidence {
  const valued = db.prepare(`
    SELECT SUM(qty * unit_cost) AS cost_sum, SUM(qty) AS qty_sum
    FROM movements WHERE item_id = ? AND unit_cost IS NOT NULL
  `).get(itemId) as { cost_sum: number | null; qty_sum: number | null };
  const rows = db.prepare('SELECT qty, unit_cost FROM movements WHERE item_id = ?').all(itemId) as Array<{ qty: number; unit_cost: number | null }>;
  let stockQty = exactZeroDecimal();
  let costedQty = exactZeroDecimal();
  let exactCostSum = exactZeroDecimal();
  for (const row of rows) {
    const qty = parseExactDecimal(row.qty);
    stockQty = addExactDecimal(stockQty, qty);
    if (row.unit_cost !== null) {
      costedQty = addExactDecimal(costedQty, qty);
      exactCostSum = addExactDecimal(exactCostSum, multiplyExactDecimal(qty, parseExactDecimal(row.unit_cost)));
    }
  }
  if (compareExactDecimal(stockQty, costedQty) > 0) throw new Error('cost unknown: unvalued stock exists');
  if (valued.cost_sum === null || valued.qty_sum === null || valued.qty_sum <= 0 || costedQty.coefficient <= 0n) throw new Error('cost unknown: purchase movement with unit_cost required');
  return { cost: valued.cost_sum / valued.qty_sum, exactCost: divideExactDecimal(exactCostSum, costedQty) };
}

function averageCost(db: DatabaseSync, itemId: number): number {
  return averageCostEvidence(db, itemId).cost;
}

function exactAverageCost(db: DatabaseSync, itemId: number): ExactAverageCostRatio {
  const stockUnits = exactGlobalStockUnits(db, itemId);
  const retired = isExactMoneyEm10RetirementComplete(db);
  const missingCost = db.prepare(retired ? `
    SELECT COUNT(*) AS count FROM movements
    WHERE item_id = ? AND unit_cost_minor IS NOT NULL AND qty_scaled IS NULL
  ` : `
    SELECT COUNT(*) AS count FROM movements
    WHERE item_id = ? AND unit_cost IS NOT NULL AND (qty_scaled IS NULL OR unit_cost_minor IS NULL)
  `).get(itemId) as { count: number };
  if (missingCost.count > 0) throw new Error('exact inventory cost evidence unavailable');
  const statement = db.prepare(retired
    ? 'SELECT qty_scaled, unit_cost_minor FROM movements WHERE item_id = ? AND unit_cost_minor IS NOT NULL'
    : 'SELECT qty_scaled, unit_cost_minor FROM movements WHERE item_id = ? AND unit_cost IS NOT NULL');
  statement.setReadBigInts(true);
  const rows = statement.all(itemId) as Array<{ qty_scaled: bigint | number | null; unit_cost_minor: bigint | number | null }>;
  let costedQtyUnits = 0n;
  let costSum = 0n;
  for (const row of rows) {
    if (row.qty_scaled === null || row.unit_cost_minor === null) throw new Error('exact inventory cost evidence unavailable');
    const qtyUnits = sqliteIntegerUnits(row.qty_scaled, 'costed movement qty');
    const unitCostMinor = sqliteIntegerUnits(row.unit_cost_minor, 'costed movement unit cost');
    costedQtyUnits += qtyUnits;
    costSum += qtyUnits * unitCostMinor;
  }
  if (stockUnits - costedQtyUnits > 0n) throw new Error('cost unknown: unvalued stock exists');
  if (rows.length === 0 || costedQtyUnits <= 0n) throw new Error('cost unknown: purchase movement with unit_cost required');
  return { numerator: costSum, denominator: costedQtyUnits };
}

function sameExactDecimalText(leftText: string, right: number): boolean {
  const left = parseExactDecimal(leftText);
  const legacy = parseExactDecimal(right);
  return left.coefficient === legacy.coefficient && left.scale === legacy.scale;
}

interface ExactSalePostingValues {
  qtyUnits: bigint;
  unitPriceMinorUnits: bigint;
  discountPercentUnits: bigint;
  effectiveUnitPriceMinorUnits: bigint;
}

function exactSalePostingValues(input: ExactSalePostingInput, legacy: { qty: number; unitPrice: number; discountPercent?: number }): ExactSalePostingValues {
  const qty = parseQuantityString(input.qty);
  const unitPrice = parseMoneyMinorString(input.unitPriceMinor);
  const discount = parsePercentString(input.discountPercent ?? '0');
  if (qty.units <= 0n) throw new Error('qty must be positive');
  if (unitPrice.units < 0n) throw new Error('unitPrice must be zero or positive');
  if (discount.units < 0n || discount.units > 100000000n) throw new Error('discount percent must be between 0 and 100');
  if (!sameExactDecimalText(formatQuantityString(qty), legacy.qty)) throw new Error('legacy and exact sale inputs conflict');
  if (!sameExactDecimalText(formatMoneyMajorDecimalString(unitPrice), legacy.unitPrice)) throw new Error('legacy and exact sale inputs conflict');
  if (!sameExactDecimalText(formatPercentString(discount), legacy.discountPercent ?? 0)) throw new Error('legacy and exact sale inputs conflict');
  assertSqliteInt64Range(qty.units, 'exact sale qty');
  assertSqliteInt64Range(unitPrice.units, 'exact sale unit price');
  assertSqliteInt64Range(discount.units, 'exact sale discount percent');
  const discountMinor = applyPercentToMoneyMinor(unitPrice, discount, 'half-up');
  return {
    qtyUnits: qty.units,
    unitPriceMinorUnits: unitPrice.units,
    discountPercentUnits: discount.units,
    effectiveUnitPriceMinorUnits: unitPrice.units - discountMinor.units,
  };
}

function exactAverageCostMinorUnits(db: DatabaseSync, itemId: number): bigint {
  return roundHalfUpToMinorUnits(exactAverageCost(db, itemId), 0);
}

function exactMinorAsLegacyNumber(units: bigint, label: string): number {
  assertSqliteInt64Range(units, label);
  if (units > BigInt(Number.MAX_SAFE_INTEGER) || units < BigInt(-Number.MAX_SAFE_INTEGER)) throw new Error(`${label} exceeds safe numeric adapter range`);
  return Number(units) / 100;
}

/**
 * Unified system-derived moving-average cost (D1): exact integer authority in
 * every schema mode. `costMinorUnits` is the canonical exact cost;
 * `legacyCost` is only its compatibility projection, never a floating
 * aggregate. Fails closed on dirty historical evidence via exactAverageCost —
 * runtime must never guess legacy data.
 */
function derivedExactMovementCost(db: DatabaseSync, itemId: number, label: string): { costMinorUnits: bigint; legacyCost: number } {
  const costMinorUnits = exactAverageCostMinorUnits(db, itemId);
  return { costMinorUnits, legacyCost: exactMinorAsLegacyNumber(costMinorUnits, label) };
}

function exactPurchaseInputValues(input: PurchasePosting, required: boolean): { qtyUnits: bigint; unitCostMinorUnits: bigint } | undefined {
  if (input.exactInput === undefined) {
    if (required) throw new Error('exact purchase input required after EM-10 retirement');
    return undefined;
  }
  const qty = parseQuantityString(input.exactInput.qty);
  const unitCost = parseMoneyMinorString(input.exactInput.unitCostMinor);
  if (qty.units <= 0n) throw new Error('qty must be positive');
  if (unitCost.units < 0n) throw new Error('unitCost must be zero or positive');
  if (!sameExactDecimalText(formatQuantityString(qty), input.qty)) throw new Error('legacy and exact purchase inputs conflict');
  if (!sameExactDecimalText(formatMoneyMajorDecimalString(unitCost), input.unitCost)) throw new Error('legacy and exact purchase inputs conflict');
  assertSqliteInt64Range(qty.units, 'exact purchase qty');
  assertSqliteInt64Range(unitCost.units, 'exact purchase unit cost');
  return { qtyUnits: qty.units, unitCostMinorUnits: unitCost.units };
}

function exactAdjustInputValues(input: AdjustPosting, required: boolean): { qtyUnits: bigint; unitCostMinorUnits?: bigint } | undefined {
  if (input.exactInput === undefined) {
    if (required) throw new Error('exact adjust input required after EM-10 retirement');
    return undefined;
  }
  const qty = parseQuantityString(input.exactInput.qty);
  if (qty.units === 0n) throw new Error('adjust qty must be non-zero');
  if (!sameExactDecimalText(formatQuantityString(qty), input.qty)) throw new Error('legacy and exact adjust inputs conflict');
  assertSqliteInt64Range(qty.units, 'exact adjust qty');
  if (input.exactInput.unitCostMinor === undefined) return { qtyUnits: qty.units };
  const unitCost = parseMoneyMinorString(input.exactInput.unitCostMinor);
  if (unitCost.units < 0n) throw new Error('unitCost must be zero or positive');
  if (input.unitCost === undefined || !sameExactDecimalText(formatMoneyMajorDecimalString(unitCost), input.unitCost)) throw new Error('legacy and exact adjust inputs conflict');
  assertSqliteInt64Range(unitCost.units, 'exact adjust unit cost');
  return { qtyUnits: qty.units, unitCostMinorUnits: unitCost.units };
}

function exactTransferQtyUnits(input: TransferPosting, required: boolean): bigint | undefined {
  if (input.exactInput === undefined) {
    if (required) throw new Error('exact transfer input required after EM-10 retirement');
    return undefined;
  }
  const qty = parseQuantityString(input.exactInput.qty);
  if (qty.units <= 0n) throw new Error('qty must be positive');
  if (!sameExactDecimalText(formatQuantityString(qty), input.qty)) throw new Error('legacy and exact transfer inputs conflict');
  assertSqliteInt64Range(qty.units, 'exact transfer qty');
  return qty.units;
}

function locationCode(db: DatabaseSync, locationId: number): string {
  const row = db.prepare('SELECT name, code FROM locations WHERE id = ?').get(locationId) as { name: string; code: string | null } | undefined;
  if (!row) throw new Error('location not found');
  return row.code ?? row.name.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
}
function currentPeriod(): string {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getFullYear()).slice(-2)}`;
}
export function nextDocumentRef(db: DatabaseSync, typeCode: 'JL' | 'BL' | 'TR', locationId: number): string {
  const row = db.prepare("SELECT COUNT(DISTINCT ref_id) AS count FROM movements WHERE ref_id GLOB '*/*' || ? || '/*'").get(typeCode) as { count: number };
  return `${row.count + 1}/${typeCode}/${locationCode(db, locationId)}/${currentPeriod()}`;
}

function itemPrice(db: DatabaseSync, itemId: number): number {
  if (isExactMoneyEm10RetirementComplete(db)) {
    const row = db.prepare('SELECT price_minor AS priceMinor FROM items WHERE id = ?').get(itemId) as { priceMinor: bigint | number | null } | undefined;
    if (!row || row.priceMinor === null) throw new Error('item not found');
    return exactMinorAsLegacyNumber(sqliteIntegerUnits(row.priceMinor, 'item list price'), 'item list price');
  }
  if (isExactMoneyAuthorityActive(db)) {
    const row = db.prepare('SELECT price, price_minor AS priceMinor FROM items WHERE id = ?').get(itemId) as { price: number; priceMinor: bigint | number | null } | undefined;
    if (!row) throw new Error('item not found');
    if (row.priceMinor === null) throw new Error('item exact price evidence unavailable');
    return exactMinorAsLegacyNumber(sqliteIntegerUnits(row.priceMinor, 'item list price'), 'item list price');
  }
  const row = db.prepare('SELECT price FROM items WHERE id = ?').get(itemId) as { price: number } | undefined;
  if (!row) throw new Error('item not found');
  return row.price;
}

const PRICE_OVERRIDE_FLOOR_WINDOW_MS = 3_600_000;
const PRICE_OVERRIDE_FLOOR_MAX_FAILURES = 4;

interface PriceOverrideFloorWindow {
  startedAt: number;
  failures: number;
}

interface PriceOverrideFloorLimiter {
  blocked(actorId: string, itemId: number): boolean;
  recordFailure(actorId: string, itemId: number): void;
}

/**
 * Process-local fixed-window limiter for price-override floor probes, keyed
 * by actor|item. The moving-average cost floor is confidential HPP-derived
 * data, so every accept/reject outcome an override holder observes against it
 * discloses one bit of cost. A probe is charged whenever that bit is observed
 * without a committed sale: direct floor rejections, oversize-qty probes that
 * can never post, and rollback-poisoned document lines all settle here,
 * because the caller learned the accept/reject distinction while the ledger
 * stayed unchanged. Successful overrides are never charged — a committed
 * sale is itself the cost of the bit.
 *
 * Four charged probes per actor+item fit inside one fixed one-hour window so
 * a cashier who mistypes a price keeps corrective feedback, then every
 * further override attempt for that pair is uniformly blocked before the
 * floor is evaluated. Once blocked, probing below the floor can no more fail
 * at the floor than probing above it can succeed, so the accept/reject bit
 * disappears in both directions and binary search becomes impractical: at
 * most four free bits per item per hour, with every additional bit costing a
 * real audited sale. The window is anchored at the first charge and never
 * re-armed by blocked attempts. State is process-local memory, so it
 * correctly survives the transaction rollback of each rejected probe.
 */
function createPriceOverrideFloorLimiter(): PriceOverrideFloorLimiter {
  const windows = new Map<string, PriceOverrideFloorWindow>();
  const key = (actorId: string, itemId: number): string => `${actorId}|${itemId}`;
  const activeWindow = (actorId: string, itemId: number): PriceOverrideFloorWindow | undefined => {
    const windowKey = key(actorId, itemId);
    const window = windows.get(windowKey);
    if (window === undefined) return undefined;
    if (Date.now() - window.startedAt >= PRICE_OVERRIDE_FLOOR_WINDOW_MS) {
      windows.delete(windowKey);
      return undefined;
    }
    return window;
  };
  return {
    blocked(actorId, itemId) {
      const window = activeWindow(actorId, itemId);
      return window !== undefined && window.failures >= PRICE_OVERRIDE_FLOOR_MAX_FAILURES;
    },
    recordFailure(actorId, itemId) {
      const now = Date.now();
      for (const [windowKey, window] of windows) {
        if (now - window.startedAt >= PRICE_OVERRIDE_FLOOR_WINDOW_MS) windows.delete(windowKey);
      }
      const existing = activeWindow(actorId, itemId);
      if (existing !== undefined) {
        existing.failures += 1;
        return;
      }
      windows.set(key(actorId, itemId), { startedAt: now, failures: 1 });
    },
  };
}

const priceOverrideFloorLimiters = new WeakMap<DatabaseSync, PriceOverrideFloorLimiter>();
function priceOverrideFloorLimiter(db: DatabaseSync): PriceOverrideFloorLimiter {
  const existing = priceOverrideFloorLimiters.get(db);
  if (existing !== undefined) return existing;
  const created = createPriceOverrideFloorLimiter();
  priceOverrideFloorLimiters.set(db, created);
  return created;
}
/**
 * Caller input boundary for legacy REAL cost (D3): a caller-supplied cost must
 * round-trip to at most money scale 2 in shortest-round-trip evidence, or the
 * caller must use the exact input contract. This rejects both true scale-3+
 * inputs and binary floating artifacts before they can birth non-migratable
 * rows. `parseExactDecimal` on a number uses the shortest round-trip
 * representation, so 11552.59 stored as its nearest float stays valid.
 */
function assertLegacyInputCostScale2(unitCost: number): void {
  if (parseExactDecimal(unitCost).scale > 2) throw new Error('unit cost harus maksimal dua digit minor; gunakan exact input contract untuk presisi lebih');
}

export function postPurchase(db: DatabaseSync, input: PurchasePosting): PostingResult {
  assertBase(input); assertId(input.locationId, 'locationId'); assertPositiveQty(input.qty); assertFinite(input.unitCost, 'unitCost');
  assertFullActorContext(input.actorContext); assertPurchaseSettlement(input.settlement);
  if (input.unitCost < 0) throw new Error('unitCost must be zero or positive');
  requirePostingPermission(input.actor, 'inventory.purchase.create');
  const retired = isExactMoneyEm10RetirementComplete(db);
  const exactValues = exactPurchaseInputValues(input, retired);
  if (exactValues === undefined) assertLegacyInputCostScale2(input.unitCost);
  return executePosting(db, input.idempotencyKey, { op: 'purchase', input: canonicalActorPayloadInput(input) }, () => {
    const movementId = insertMovement(db, {
      type: 'purchase', itemId: input.itemId, qty: input.qty, fromLoc: null, toLoc: input.locationId,
      refId: input.refId ?? nextDocumentRef(db, 'BL', input.locationId), deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
      actorId: input.actor.id, unitCost: input.unitCost, note: input.note,
      ...(exactValues === undefined ? {} : { qtyScaledUnits: exactValues.qtyUnits, unitCostMinorUnits: exactValues.unitCostMinorUnits }),
    });
    postPurchaseInventoryJournal(db, {
      itemId: input.itemId, locationId: input.locationId, qty: input.qty, unitCost: input.unitCost,
      idempotencyKey: input.idempotencyKey, actorContext: input.actorContext, settlement: input.settlement, movementId,
    });
    return { movementIds: [movementId] };
  });
}

export function postSale(db: DatabaseSync, input: SalePosting, policy: PostingPolicy, auditContext: PostingAuditContext = {}): PostingResult {
  assertBase(input); assertId(input.locationId, 'locationId'); assertPositiveQty(input.qty); assertPolicy(policy);
  const discountPercent = input.discountPercent ?? 0;
  assertFinite(discountPercent, 'discountPercent'); assertFinite(input.unitPrice, 'unitPrice');
  const exactValues = input.exactInput === undefined ? undefined : exactSalePostingValues(input.exactInput, input);
  requirePostingPermission(input.actor, 'sale.create');
  return executePosting(db, input.idempotencyKey, { op: 'sale', input: canonicalActorPayloadInput(input), policy }, () => {
    if (discountPercent < 0 || discountPercent > 100) throw new Error('discount percent must be between 0 and 100');
    if (input.unitPrice < 0) throw new Error('unitPrice must be zero or positive');
    const listPrice = itemPrice(db, input.itemId);
    const isOverride = input.unitPrice !== listPrice || discountPercent !== 0;
    if (isOverride) {
      if (!hasPermission(input.actor, 'sale.price_override')) {
        throw new PostingPermissionError('sale.price_override');
      }
      // The cost floor is derived from confidential moving-average HPP, so
      // every accept/reject pair an override holder observes against it
      // discloses one bit of cost. Once the actor+item failure budget is
      // spent, further override attempts are uniformly blocked here, before
      // the floor is evaluated: probing below the floor can then no more fail
      // at the floor than probing above it can succeed, and the oracle bit
      // disappears in both directions.
      if (priceOverrideFloorLimiter(db).blocked(input.actor.id, input.itemId)) {
        throw new Error('price override validation limited for this item');
      }
    }
    // The floor itself is pre-identity legacy business logic (the only price
    // floor in the parity spec) and binds every sale uniformly; it is not a
    // capability anyone can bypass. Override attempts record a floor probe
    // just before the comparison: whichever way the validation ends, the bit
    // is either paid for by the committed sale or charged to the probe budget
    // when the transaction settles rolled back. This applies uniformly to
    // approval-backed lines too: approval backing never pays for a floor bit
    // observed in a document that rolls back — a colluding approver could
    // mint approvals indefinitely — so the exemption is exactly commit-shaped.
    // List-price sales cannot vary their probe point, so they never record
    // probes.
    const effectivePriceExact = multiplyExactDecimal(
      multiplyExactDecimal(parseExactDecimal(input.unitPrice), subtractExactDecimal(parseExactDecimal(100), parseExactDecimal(discountPercent))),
      parseExactDecimal('0.01'),
    );
    const effectivePriceText = exactDecimalToString(effectivePriceExact);
    const retired = isExactMoneyEm10RetirementComplete(db);
    if (retired && exactValues === undefined) throw new Error('exact sale input required after EM-10 retirement');
    let cost: number;
    let exactCostMinorUnits: bigint | undefined;
    if (isOverride) {
      recordFloorProbe(db, input.actor.id, input.itemId, exactValues === undefined ? `legacy:${effectivePriceText}` : `exact-minor:${exactValues.effectiveUnitPriceMinorUnits.toString(10)}`);
    }
    if (exactValues !== undefined) {
      const exactCost = exactAverageCost(db, input.itemId);
      if (exactValues.effectiveUnitPriceMinorUnits * exactCost.denominator < exactCost.numerator) throw new Error('effective price below cost');
      exactCostMinorUnits = roundHalfUpToMinorUnits(exactCost, 0);
      cost = exactMinorAsLegacyNumber(exactCostMinorUnits, 'exact sale cost');
    } else {
      // Unified policy D1: the legacy-only path derives cost from the same
      // exact authority as the exact-input path. The ratio is scanned once
      // and serves both the floor check and the canonical rounded cost.
      const exactCost = exactAverageCost(db, input.itemId);
      // exactCost is a minor-per-unit ratio; effectivePriceExact is a major-unit
      // decimal. Convert the price to minor units through exact-decimal
      // multiplication so the cross-multiplied comparison stays exact.
      const effectivePriceMinorExact = multiplyExactDecimal(effectivePriceExact, parseExactDecimal('100'));
      const scaleDenominator = 10n ** BigInt(effectivePriceMinorExact.scale);
      if (effectivePriceMinorExact.coefficient * exactCost.denominator < exactCost.numerator * scaleDenominator) throw new Error('effective price below cost');
      exactCostMinorUnits = roundHalfUpToMinorUnits(exactCost, 0);
      cost = exactMinorAsLegacyNumber(exactCostMinorUnits, 'legacy sale cost');
    }
    const negativeOverride = assertStockAvailable(db, input.itemId, input.locationId, input.qty, policy, input.actor, exactValues?.qtyUnits);
    const movementId = insertMovement(db, {
      type: 'sale', itemId: input.itemId, qty: -input.qty, fromLoc: input.locationId, toLoc: null,
      refId: input.refId ?? nextDocumentRef(db, 'JL', input.locationId), deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
      actorId: input.actor.id, unitCost: cost, unitPrice: input.unitPrice, discountPercent, note: input.note,
      ...(exactValues === undefined ? {} : { qtyScaledUnits: -exactValues.qtyUnits }),
      ...(exactCostMinorUnits === undefined ? {} : { unitCostMinorUnits: exactCostMinorUnits }),
    });
    if (negativeOverride !== null) auditNegativeStockOverride(db, input.actor, input.deviceId, 'sale', negativeOverride, auditContext);
    return { movementIds: [movementId] };
  });
}

export function postTransfer(db: DatabaseSync, input: TransferPosting, policy: PostingPolicy, auditContext: PostingAuditContext = {}): PostingResult {
  assertBase(input); assertId(input.fromLocationId, 'fromLocationId'); assertId(input.toLocationId, 'toLocationId'); assertPositiveQty(input.qty); assertPolicy(policy);
  assertFullActorContext(input.actorContext);
  if (input.fromLocationId === input.toLocationId) throw new Error('transfer locations must differ');
  requirePostingPermission(input.actor, 'inventory.transfer.create');
  return executePosting(db, input.idempotencyKey, { op: 'transfer', input: canonicalActorPayloadInput(input), policy }, () => {
    const retired = isExactMoneyEm10RetirementComplete(db);
    const exactQtyUnits = exactTransferQtyUnits(input, retired);
    const negativeOverride = assertStockAvailable(db, input.itemId, input.fromLocationId, input.qty, policy, input.actor, exactQtyUnits);
    // Transfers are always system-derived exact cost in every mode (D1): both
    // rows of the pair write the identical canonical minor cost and the same
    // compatibility projection.
    const derived = derivedExactMovementCost(db, input.itemId, 'exact transfer cost');
    const exactCostMinorUnits = derived.costMinorUnits;
    const cost = derived.legacyCost;
    const refId = input.refId ?? nextDocumentRef(db, 'TR', input.fromLocationId);
    const outId = insertMovement(db, {
      type: 'transfer', itemId: input.itemId, qty: -input.qty, fromLoc: input.fromLocationId, toLoc: input.toLocationId,
      refId, deviceId: input.deviceId, idempotencyKey: `${input.idempotencyKey}:out`, actorId: input.actor.id, unitCost: cost, note: input.note,
      ...(exactQtyUnits === undefined ? {} : { qtyScaledUnits: -exactQtyUnits }),
      unitCostMinorUnits: exactCostMinorUnits,
    });
    const inId = insertMovement(db, {
      type: 'transfer', itemId: input.itemId, qty: input.qty, fromLoc: input.fromLocationId, toLoc: input.toLocationId,
      refId, deviceId: input.deviceId, idempotencyKey: `${input.idempotencyKey}:in`, actorId: input.actor.id, unitCost: cost, note: input.note,
      ...(exactQtyUnits === undefined ? {} : { qtyScaledUnits: exactQtyUnits }),
      unitCostMinorUnits: exactCostMinorUnits,
    });
    if (negativeOverride !== null) auditNegativeStockOverride(db, input.actor, input.deviceId, 'transfer', negativeOverride, auditContext);
    postTransferInventoryJournal(db, {
      itemId: input.itemId, qty: input.qty, unitCost: cost,
      fromLocationId: input.fromLocationId, toLocationId: input.toLocationId,
      idempotencyKey: input.idempotencyKey, transferReference: refId, actorContext: input.actorContext,
    });
    return { movementIds: [outId, inId] };
  });
}

export function postAdjust(db: DatabaseSync, input: AdjustPosting, policy: PostingPolicy, auditContext: PostingAuditContext = {}): PostingResult {
  assertBase(input); assertId(input.locationId, 'locationId'); assertFinite(input.qty, 'qty'); assertPolicy(policy);
  assertFullActorContext(input.actorContext);
  if (input.qty === 0) throw new Error('adjust qty must be non-zero');
  requirePostingPermission(input.actor, 'inventory.adjust.create');
  if (!input.note || input.note.trim().length === 0) throw new Error('adjust note required');
  return executePosting(db, input.idempotencyKey, { op: 'adjust', input: canonicalActorPayloadInput(input), policy }, () => {
    assertNoActiveOpnameOverlap(db, [{ itemId: input.itemId, locationId: input.locationId }]);
    const retired = isExactMoneyEm10RetirementComplete(db);
    const exactInputValues = exactAdjustInputValues(input, retired);
    const exactQtyUnits = exactInputValues?.qtyUnits;
    let unitCost = input.unitCost;
    let exactUnitCostMinorUnits: bigint | undefined;
    let negativeOverride: NegativeStockOverride | null = null;
    if (input.qty > 0) {
      if (unitCost === undefined) throw new Error('positive adjust requires unitCost');
      assertFinite(unitCost, 'unitCost');
      if (unitCost < 0) throw new Error('unitCost must be zero or positive');
      if (exactInputValues?.unitCostMinorUnits !== undefined) {
        exactUnitCostMinorUnits = exactInputValues.unitCostMinorUnits;
      } else if (retired) {
        throw new Error('exact unit cost evidence required after EM-10 retirement');
      } else {
        assertLegacyInputCostScale2(unitCost);
      }
    } else {
      negativeOverride = assertStockAvailable(db, input.itemId, input.locationId, -input.qty, policy, input.actor, exactQtyUnits === undefined ? undefined : -exactQtyUnits);
      // Negative adjustments are system-derived exact cost in every mode (D1),
      // not only after retirement.
      const derived = derivedExactMovementCost(db, input.itemId, 'exact adjustment cost');
      exactUnitCostMinorUnits = derived.costMinorUnits;
      unitCost = derived.legacyCost;
    }
    const negative = input.qty < 0;
    const movementId = insertMovement(db, {
      type: 'adjust', itemId: input.itemId, qty: input.qty,
      fromLoc: negative ? input.locationId : null, toLoc: negative ? null : input.locationId,
      refId: input.refId ?? input.idempotencyKey, deviceId: input.deviceId, idempotencyKey: input.idempotencyKey,
      actorId: input.actor.id, unitCost, note: input.note,
      ...(exactQtyUnits === undefined ? {} : { qtyScaledUnits: exactQtyUnits }),
      ...(exactUnitCostMinorUnits === undefined ? {} : { unitCostMinorUnits: exactUnitCostMinorUnits }),
    });
    if (negativeOverride !== null) auditNegativeStockOverride(db, input.actor, input.deviceId, 'adjust', negativeOverride, auditContext);
    postAdjustmentInventoryJournal(db, {
      itemId: input.itemId, locationId: input.locationId, qty: input.qty, unitCost,
      idempotencyKey: input.idempotencyKey, actorContext: input.actorContext, movementId,
    });
    writeInventoryAdjustPostedAudit(db, {
      actorContext: input.actorContext,
      movementId,
      refId: input.refId ?? input.idempotencyKey,
      itemId: input.itemId,
      locationId: input.locationId,
      qty: input.qty,
      ...(unitCost === undefined ? {} : { unitCost }),
    });
    return { movementIds: [movementId] };
  });
}

function exactMinorAsLegacyNumberOrNull(units: bigint | null): number | null {
  return units === null ? null : exactMinorAsLegacyNumber(units, 'exact movement money');
}

function percentUnitsAsLegacyNumberOrNull(units: bigint | null): number | null {
  return units === null ? null : Number(formatPercentString(percentFromUnits(units)));
}

interface MovementRow {
  id: number; type: string; item_id: number; qty: number | null; from_loc: number | null; to_loc: number | null;
  unit_cost: number | null; unit_price: number | null; discount_percent: number | null;
  qty_scaled?: bigint | number | null; unit_cost_minor?: bigint | number | null;
  unit_price_minor?: bigint | number | null; discount_percent_scaled?: bigint | number | null;
}

export function postReversal(db: DatabaseSync, input: ReversalPosting, policy: PostingPolicy, auditContext: PostingAuditContext = {}): PostingResult {
  assertActor(input.actor); assertFullActorContext(input.actorContext); assertText(input.refId, 'refId'); assertText(input.deviceId, 'deviceId'); assertText(input.idempotencyKeyPrefix, 'idempotencyKeyPrefix'); assertPolicy(policy);
  requirePostingPermission(input.actor, 'inventory.reversal.create');
  const returnOwned = db.prepare('SELECT 1 AS found FROM sales_return_documents WHERE ref_id = ? UNION ALL SELECT 1 FROM sales_return_reversals WHERE ref_id = ? LIMIT 1').get(input.refId, input.refId);
  if (returnOwned !== undefined) throw new Error('return-owned refs must be reversed through the sales return reversal path');
  return executePosting(db, input.idempotencyKeyPrefix, { op: 'reversal', input: canonicalActorPayloadInput(input), policy }, () => {
    const retired = isExactMoneyEm10RetirementComplete(db);
    const originalsStatement = db.prepare(retired ? `
      SELECT id, type, item_id, qty_scaled, from_loc, to_loc, unit_cost_minor, unit_price_minor, discount_percent_scaled
      FROM movements WHERE ref_id = ? AND reversal_of IS NULL ORDER BY id
    ` : `
      SELECT id, type, item_id, qty, from_loc, to_loc, unit_cost, unit_price, discount_percent,
        qty_scaled, unit_cost_minor
      FROM movements WHERE ref_id = ? AND reversal_of IS NULL ORDER BY id
    `);
    if (retired) originalsStatement.setReadBigInts(true);
    const originals = originalsStatement.all(input.refId) as unknown as MovementRow[];
    if (originals.length === 0) throw new Error('movement ref not found');
    for (const original of originals) {
      const existing = db.prepare('SELECT COUNT(*) AS count FROM movements WHERE reversal_of = ?').get(original.id) as { count: number };
      if (existing.count > 0) throw new Error('movement ref already reversed');
    }
    const exactOriginal = (original: MovementRow) => {
      if (!retired) return null;
      if (original.qty_scaled === null || original.qty_scaled === undefined) throw new Error('exact movement quantity evidence unavailable');
      const qtyUnits = sqliteIntegerUnits(original.qty_scaled, 'reversal movement quantity');
      const exactNumber = (value: bigint | number | null | undefined, label: string): bigint | null => value === null || value === undefined ? null : sqliteIntegerUnits(value, label);
      return {
        qty: quantityUnitsAsLegacyNumber(qtyUnits),
        qtyUnits,
        unitCost: exactNumber(original.unit_cost_minor, 'reversal unit cost'),
        unitPrice: exactNumber(original.unit_price_minor, 'reversal unit price'),
        discountPercent: exactNumber(original.discount_percent_scaled, 'reversal discount percent'),
      };
    };
    const originalValues = originals.map((original) => {
      const exact = exactOriginal(original);
      // Non-retired transitional cost resolution (spec 4.5): a costed source
      // movement is reversed at its canonical exact minor cost, never by copying
      // a potentially dirty REAL. Costed-but-exact-missing fails closed instead
      // of fabricating a valid-looking row; genuinely unvalued sources stay unvalued.
      let transitionalUnitCost: number | null = original.unit_cost;
      let transitionalUnitCostMinor: bigint | null | undefined;
      if (exact === null && original.unit_cost !== null && original.unit_cost !== undefined) {
        if (original.unit_cost_minor === null || original.unit_cost_minor === undefined) throw new Error('exact inventory cost evidence unavailable');
        const minor = sqliteIntegerUnits(original.unit_cost_minor, 'reversal unit cost');
        transitionalUnitCostMinor = minor;
        transitionalUnitCost = exactMinorAsLegacyNumber(minor, 'reversal unit cost');
      }
      return {
        qty: exact?.qty ?? (original.qty as number),
        unitCost: exact === null ? transitionalUnitCost : exactMinorAsLegacyNumberOrNull(exact.unitCost),
        unitPrice: exact === null ? original.unit_price : exactMinorAsLegacyNumberOrNull(exact.unitPrice),
        discountPercent: exact === null ? original.discount_percent : percentUnitsAsLegacyNumberOrNull(exact.discountPercent),
        qtyUnits: exact?.qtyUnits,
        unitCostMinor: exact === null ? transitionalUnitCostMinor : exact.unitCost,
        unitPriceMinor: exact?.unitPrice,
        discountPercentScaled: exact?.discountPercent,
      };
    });
    assertNoActiveOpnameOverlap(db, originals.map((original, index) => ({
      itemId: original.item_id,
      locationId: ((originalValues[index] as { qty: number }).qty < 0 ? original.from_loc : original.to_loc) ?? -1,
    })));
    const movementIds: number[] = [];
    const reversed: Array<{ type: string; itemId: number; inverseQty: number; locationId: number; unitCost: number | null; movementId: number }> = [];
    for (const [index, original] of originals.entries()) {
      const values = originalValues[index] as {
        qty: number; unitCost: number | null; unitPrice: number | null; discountPercent: number | null;
        qtyUnits?: bigint; unitCostMinor?: bigint | null; unitPriceMinor?: bigint | null; discountPercentScaled?: bigint | null;
      };
      const inverseQty = -values.qty;
      const originalLocation = values.qty < 0 ? original.from_loc : original.to_loc;
      if (originalLocation === null) throw new Error('cannot reverse movement without stock location');
      const inverseQtyUnits = values.qtyUnits === undefined ? undefined : -values.qtyUnits;
      let negativeOverride: NegativeStockOverride | null = null;
      if (inverseQty < 0) negativeOverride = assertStockAvailable(db, original.item_id, originalLocation, -inverseQty, policy, input.actor, inverseQtyUnits === undefined ? undefined : -inverseQtyUnits);
      const movementId = insertMovement(db, {
        type: 'reversal', itemId: original.item_id, qty: inverseQty,
        fromLoc: inverseQty < 0 ? originalLocation : null,
        toLoc: inverseQty > 0 ? originalLocation : null,
        refId: input.refId, deviceId: input.deviceId,
        idempotencyKey: `${input.idempotencyKeyPrefix}:${original.id}`,
        actorId: input.actor.id, unitCost: values.unitCost, unitPrice: values.unitPrice,
        discountPercent: values.discountPercent, reversalOf: original.id, note: input.note,
        ...(inverseQtyUnits === undefined ? {} : { qtyScaledUnits: inverseQtyUnits }),
        ...(values.unitCostMinor === undefined ? {} : { unitCostMinorUnits: values.unitCostMinor }),
        ...(values.unitPriceMinor === undefined ? {} : { unitPriceMinorUnits: values.unitPriceMinor }),
        ...(values.discountPercentScaled === undefined ? {} : { discountPercentScaledUnits: values.discountPercentScaled }),
      });
      movementIds.push(movementId);
      reversed.push({ type: original.type, itemId: original.item_id, inverseQty, locationId: originalLocation, unitCost: values.unitCost, movementId });
      if (negativeOverride !== null) auditNegativeStockOverride(db, input.actor, input.deviceId, 'reversal', negativeOverride, auditContext);
    }
    postInventoryReversalJournal(db, {
      reversed,
      idempotencyKeyPrefix: input.idempotencyKeyPrefix,
      actorContext: input.actorContext,
      note: input.note,
      transferReference: input.refId,
    });
    writeInventoryReversalPostedAudit(db, {
      actorContext: input.actorContext,
      refId: input.refId,
      movementIds,
      originalMovementIds: originals.map((original) => original.id),
    });
    return { movementIds };
  });
}
