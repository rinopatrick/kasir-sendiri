import type { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../identity/types.ts';
import { multiplyExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits } from '../lib/exact-number.ts';
import { postBusinessDocument } from './journal-service.ts';
import {
  buildAdjustmentJournalLines,
  buildPurchaseJournalLines,
  buildTransferJournalLines,
  type PurchaseSettlementAllocation,
} from './posting-rules.ts';
import type { JournalLineInput } from './types.ts';

export type PurchaseSettlementInput =
  | { kind: 'paid_now'; channelCode: 'cash' }
  | { kind: 'on_account'; counterpartyType: string; counterpartyId: string; dueDate: string }
  | { kind: 'mixed'; allocations: PurchaseSettlementAllocation[]; supplier?: { counterpartyType: string; counterpartyId: string } };

export function legacyQtyCostMinor(qty: number, unitCost: number): bigint {
  const product = multiplyExactDecimal(parseExactDecimal(qty), parseExactDecimal(unitCost));
  return roundHalfUpToMinorUnits(product, 2);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function assertFullActorContext(actorContext: ActorContext | undefined): asserts actorContext is ActorContext {
  if (typeof actorContext !== 'object' || actorContext === null) throw new Error('full actor context is required');
  if (typeof actorContext.userId !== 'string' || actorContext.userId.length === 0) throw new Error('full actor context is required');
  if (typeof actorContext.sessionId !== 'string' || actorContext.sessionId.length === 0) throw new Error('full actor context is required');
  if (typeof actorContext.deviceId !== 'string' || actorContext.deviceId.length === 0) throw new Error('full actor context is required');
}

export function assertPurchaseSettlement(settlement: PurchaseSettlementInput | undefined): asserts settlement is PurchaseSettlementInput {
  if (typeof settlement !== 'object' || settlement === null) throw new Error('explicit purchase settlement is required');
  if (settlement.kind === 'paid_now') {
    if (settlement.channelCode !== 'cash') throw new Error('paid_now purchase settlement currently requires cash channel evidence');
    return;
  }
  if (settlement.kind === 'on_account') {
    if (!settlement.counterpartyType || !settlement.counterpartyId || !settlement.dueDate) throw new Error('credit purchase settlement requires supplier and due date');
    return;
  }
  if (settlement.kind === 'mixed') {
    if (!Array.isArray(settlement.allocations) || settlement.allocations.length === 0) throw new Error('mixed purchase settlement allocations required');
    return;
  }
  throw new Error('purchase settlement kind invalid');
}

function settlementAllocations(settlement: PurchaseSettlementInput, totalMinor: bigint): {
  allocations: PurchaseSettlementAllocation[];
  supplier?: { counterpartyType: string; counterpartyId: string };
} {
  if (settlement.kind === 'paid_now') return { allocations: [{ kind: 'cash', amountMinor: totalMinor }] };
  if (settlement.kind === 'on_account') {
    return {
      allocations: [{ kind: 'credit', amountMinor: totalMinor, dueDate: settlement.dueDate }],
      supplier: { counterpartyType: settlement.counterpartyType, counterpartyId: settlement.counterpartyId },
    };
  }
  return { allocations: settlement.allocations, ...(settlement.supplier === undefined ? {} : { supplier: settlement.supplier }) };
}

export function postPurchaseInventoryJournal(db: DatabaseSync, input: {
  itemId: number; locationId: number; qty: number; unitCost: number; idempotencyKey: string;
  actorContext: ActorContext; settlement: PurchaseSettlementInput; movementId: number;
}): void {
  const amountMinor = legacyQtyCostMinor(input.qty, input.unitCost);
  if (amountMinor === 0n) return;
  const settlement = settlementAllocations(input.settlement, amountMinor);
  const lines = buildPurchaseJournalLines({
    locationId: input.locationId,
    items: [{ itemId: input.itemId, amountMinor, sourceLineId: String(input.movementId) }],
    ...(settlement.supplier === undefined ? {} : { supplier: settlement.supplier }),
    allocations: settlement.allocations,
  });
  postBusinessDocument(db, {
    sourceType: 'purchase',
    sourceId: `purchase:${input.idempotencyKey}`,
    sourceEventVersion: 1,
    documentDate: today(),
    idempotencyKey: input.idempotencyKey,
    actor: input.actorContext,
    payload: {
      itemId: input.itemId,
      locationId: input.locationId,
      qty: String(input.qty),
      unitCost: String(input.unitCost),
      amountMinor: amountMinor.toString(10),
      settlement: input.settlement.kind,
    },
    lines,
    memo: 'inventory purchase',
  });
}

export function postTransferInventoryJournal(db: DatabaseSync, input: {
  itemId: number; qty: number; unitCost: number; fromLocationId: number; toLocationId: number;
  idempotencyKey: string; transferReference: string; actorContext: ActorContext;
}): void {
  const amountMinor = legacyQtyCostMinor(input.qty, input.unitCost);
  postBusinessDocument(db, {
    sourceType: 'transfer',
    sourceId: `transfer:${input.idempotencyKey}`,
    sourceEventVersion: 1,
    documentDate: today(),
    idempotencyKey: input.idempotencyKey,
    actor: input.actorContext,
    payload: {
      itemId: input.itemId,
      qty: String(input.qty),
      unitCost: String(input.unitCost),
      amountMinor: amountMinor.toString(10),
      fromLocationId: input.fromLocationId,
      toLocationId: input.toLocationId,
      transferReference: input.transferReference,
    },
    lines: buildTransferJournalLines({
      itemId: input.itemId,
      amountMinor,
      originLocationId: input.fromLocationId,
      destinationLocationId: input.toLocationId,
      transferReference: input.transferReference,
    }),
    memo: 'inventory transfer',
  });
}

export function postAdjustmentInventoryJournal(db: DatabaseSync, input: {
  itemId: number; locationId: number; qty: number; unitCost: number; idempotencyKey: string;
  actorContext: ActorContext; movementId: number;
}): void {
  const amountMinor = legacyQtyCostMinor(Math.abs(input.qty), input.unitCost);
  postBusinessDocument(db, {
    sourceType: 'adjustment',
    sourceId: `adjustment:${input.idempotencyKey}`,
    sourceEventVersion: 1,
    documentDate: today(),
    idempotencyKey: input.idempotencyKey,
    actor: input.actorContext,
    payload: {
      itemId: input.itemId,
      locationId: input.locationId,
      qty: String(input.qty),
      unitCost: String(input.unitCost),
      amountMinor: amountMinor.toString(10),
    },
    lines: buildAdjustmentJournalLines({
      itemId: input.itemId,
      locationId: input.locationId,
      amountMinor,
      direction: input.qty < 0 ? 'negative' : 'positive',
      sourceLineId: String(input.movementId),
    }),
    memo: 'inventory adjustment',
  });
}


export interface ReversedInventoryMovement {
  type: string;
  itemId: number;
  inverseQty: number;
  locationId: number;
  unitCost: number | null;
  movementId: number;
}

function reversalDimensions(itemId: number, locationId: number, sourceLineId: string, extra: Record<string, unknown> = {}) {
  return { itemId, locationId, sourceLineId, ...extra };
}

function buildInventoryReversalLines(input: {
  kind: 'sale' | 'purchase' | 'adjustment' | 'transfer';
  itemId: number;
  qty: number;
  amountMinor: bigint;
  locationId: number;
  sourceLineId: string;
  transferReference?: string;
  originLocationId?: number;
  destinationLocationId?: number;
}): JournalLineInput[] {
  if (input.amountMinor <= 0n) throw new Error('reversal valuation amount must be positive');
  if (input.kind === 'sale') {
    const dimensions = reversalDimensions(input.itemId, input.locationId, input.sourceLineId);
    return [
      { accountSlot: 'inventory.asset', debitMinor: input.amountMinor, dimensions },
      { accountSlot: 'sale.cogs', creditMinor: input.amountMinor, dimensions },
    ];
  }
  if (input.kind === 'transfer') {
    if (input.originLocationId === undefined || input.destinationLocationId === undefined || input.transferReference === undefined) {
      throw new Error('transfer reversal dimensions incomplete');
    }
    const base = { itemId: input.itemId, originLocationId: input.originLocationId, transferReference: input.transferReference, sourceLineId: input.sourceLineId };
    return [
      { accountSlot: 'inventory.asset', debitMinor: input.amountMinor, dimensions: { ...base, locationId: input.originLocationId } },
      { accountSlot: 'inventory.asset', creditMinor: input.amountMinor, dimensions: { ...base, locationId: input.destinationLocationId } },
    ];
  }
  const negative = input.kind === 'purchase' ? input.qty < 0 : input.qty < 0;
  const dimensions = reversalDimensions(input.itemId, input.locationId, input.sourceLineId);
  if (negative) {
    return [
      { accountSlot: 'inventory.adjustment', debitMinor: input.amountMinor, dimensions },
      { accountSlot: 'inventory.asset', creditMinor: input.amountMinor, dimensions },
    ];
  }
  return [
    { accountSlot: 'inventory.asset', debitMinor: input.amountMinor, dimensions },
    { accountSlot: 'inventory.adjustment', creditMinor: input.amountMinor, dimensions },
  ];
}

export function postInventoryReversalJournal(db: DatabaseSync, input: {
  reversed: ReversedInventoryMovement[];
  idempotencyKeyPrefix: string;
  actorContext: ActorContext;
  note?: string;
  transferReference?: string;
}): void {
  if (input.reversed.length === 0) return;
  const first = input.reversed[0];
  if (first.unitCost === null) return;
  let kind: 'sale' | 'purchase' | 'adjustment' | 'transfer';
  if (input.reversed.length === 1 && first.type === 'sale' && first.inverseQty > 0) kind = 'sale';
  else if (input.reversed.length === 1 && first.type === 'purchase') kind = 'purchase';
  else if (input.reversed.length === 1 && first.type === 'adjust') kind = 'adjustment';
  else if (input.reversed.length === 2 && input.reversed.every((movement) => movement.type === 'transfer')) kind = 'transfer';
  else return;

  const qty = Math.abs(first.inverseQty);
  const amountMinor = legacyQtyCostMinor(qty, first.unitCost);
  if (amountMinor === 0n) return;
  const transferLocations = kind === 'transfer'
    ? {
        // Reversal rows are inverse signs: the positive row is the location stock returns to
        // (the original source), and the negative row is where it leaves (the original destination).
        originLocationId: input.reversed.find((movement) => movement.inverseQty > 0)?.locationId,
        destinationLocationId: input.reversed.find((movement) => movement.inverseQty < 0)?.locationId,
      }
    : {};
  const lines = buildInventoryReversalLines({
    kind,
    itemId: first.itemId,
    qty: first.inverseQty,
    amountMinor,
    locationId: first.locationId,
    sourceLineId: input.reversed.map((movement) => movement.movementId).join(':'),
    ...(input.transferReference === undefined ? {} : { transferReference: input.transferReference }),
    ...transferLocations,
  });
  postBusinessDocument(db, {
    sourceType: 'inventory_reversal',
    sourceId: `reversal:${input.idempotencyKeyPrefix}`,
    sourceEventVersion: 1,
    documentDate: today(),
    idempotencyKey: input.idempotencyKeyPrefix,
    actor: input.actorContext,
    payload: {
      kind,
      itemId: first.itemId,
      inverseMovements: input.reversed.map((movement) => ({
        movementId: movement.movementId,
        inverseQty: String(movement.inverseQty),
        unitCost: movement.unitCost === null ? null : String(movement.unitCost),
      })),
      amountMinor: amountMinor.toString(10),
      doctrine: kind === 'transfer' || kind === 'adjustment' ? 'exact_inverse_inventory' : 'inventory_only',
    },
    lines,
    reason: input.note ?? 'inventory reversal correction',
    memo: `${kind} inventory reversal`,
  });
}

export function postExactAdjustmentInventoryJournal(db: DatabaseSync, input: {
  itemId: number;
  locationId: number;
  qtyScaled: bigint;
  unitCostMinor: bigint;
  amountMinor: bigint;
  idempotencyKey: string;
  actorContext: ActorContext;
  sourceLineId: string;
}) {
  if (input.qtyScaled === 0n) throw new Error('exact adjustment quantity must be non-zero');
  if (input.unitCostMinor < 0n || input.amountMinor < 0n) throw new Error('exact adjustment valuation must be nonnegative');
  if (input.amountMinor === 0n) return null;
  return postBusinessDocument(db, {
    sourceType: 'adjustment',
    sourceId: `adjustment:${input.idempotencyKey}`,
    sourceEventVersion: 1,
    documentDate: today(),
    idempotencyKey: input.idempotencyKey,
    actor: input.actorContext,
    payload: {
      itemId: input.itemId,
      locationId: input.locationId,
      qtyScaled: input.qtyScaled.toString(10),
      unitCostMinor: input.unitCostMinor.toString(10),
      amountMinor: input.amountMinor.toString(10),
      exact: 'quantity-scale-6:money-minor-scale-2',
    },
    lines: buildAdjustmentJournalLines({
      itemId: input.itemId,
      locationId: input.locationId,
      amountMinor: input.amountMinor,
      direction: input.qtyScaled < 0n ? 'negative' : 'positive',
      sourceLineId: input.sourceLineId,
    }),
    memo: 'inventory adjustment',
  });
}
