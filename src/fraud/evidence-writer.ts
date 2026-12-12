import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { parseMoneyMinorString, parsePercentString, parseQuantityString } from '../lib/exact-values.ts';
import { assertSqliteInt64Range } from '../lib/sqlite-bigint.ts';
import { isExactMoneyAuthorityActive } from '../db/exact-money-em9-cutover.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';
import {
  legacyMajorRupiahEvidenceToMoneyMinor,
  legacyQuantityEvidenceToQuantity,
} from './exact-evidence.ts';

export interface FraudSaleLineCaptureInput {
  movementId: number;
  saleRef: string;
  itemId: number;
  qty: string;
  unitPriceMinor: string;
  discountPercent?: string;
}

export interface FraudSalePaymentCaptureInput {
  allocationId: number;
  saleRef: string;
  channelCode: string;
  bankId?: number;
  amountMinor: string;
}

function integerUnits(value: bigint | number, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (Number.isSafeInteger(value)) return BigInt(value);
  throw new Error(`${label} exact integer evidence unavailable`);
}

export function captureSaleLineEvidence(db: DatabaseSync, input: FraudSaleLineCaptureInput): void {
  const retired = isExactMoneyEm10RetirementComplete(db);
  const exactAuthority = retired || isExactMoneyAuthorityActive(db);
  const item = retired
    ? db.prepare('SELECT price_minor AS priceMinor, NULL AS price FROM items WHERE id = ?').get(input.itemId) as { price: number | null; priceMinor: bigint | number | null } | undefined
    : exactAuthority
      ? db.prepare('SELECT price, price_minor AS priceMinor FROM items WHERE id = ?').get(input.itemId) as { price: number; priceMinor: bigint | number | null } | undefined
      : db.prepare('SELECT price, NULL AS priceMinor FROM items WHERE id = ?').get(input.itemId) as { price: number; priceMinor: bigint | number | null } | undefined;
  if (item === undefined) throw new Error('sale line evidence item missing');
  if (exactAuthority && item.priceMinor === null) throw new Error('sale line evidence exact item price unavailable');
  const movement = retired
    ? db.prepare('SELECT unit_cost_minor AS unitCostMinor, NULL AS unit_cost FROM movements WHERE id = ?').get(input.movementId) as { unit_cost: number | null; unitCostMinor: bigint | number | null } | undefined
    : exactAuthority
      ? db.prepare('SELECT unit_cost, unit_cost_minor AS unitCostMinor FROM movements WHERE id = ?').get(input.movementId) as { unit_cost: number | null; unitCostMinor: bigint | number | null } | undefined
      : db.prepare('SELECT unit_cost, NULL AS unitCostMinor FROM movements WHERE id = ?').get(input.movementId) as { unit_cost: number | null; unitCostMinor: bigint | number | null } | undefined;
  if (movement === undefined) throw new Error('sale line evidence movement missing');
  if (exactAuthority && movement.unit_cost !== null && movement.unitCostMinor === null) throw new Error('sale line evidence exact movement cost unavailable');
  db.prepare(`INSERT INTO fraud_sale_line_evidence(
    movement_id, sale_ref, item_id, qty_units, list_unit_price_minor, unit_price_minor,
    discount_percent_units, unit_cost_minor, evidence_schema_version
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`).run(
    input.movementId,
    input.saleRef,
    input.itemId,
    assertSqliteInt64Range(parseQuantityString(input.qty).units, 'sale line qty'),
    item.priceMinor === null ? legacyMajorRupiahEvidenceToMoneyMinor(item.price as number, 'item list price').units : integerUnits(item.priceMinor, 'item list price'),
    assertSqliteInt64Range(parseMoneyMinorString(input.unitPriceMinor).units, 'sale line unit price'),
    assertSqliteInt64Range(parsePercentString(input.discountPercent ?? '0').units, 'sale line discount percent'),
    (() => {
      if (movement.unitCostMinor !== null) return integerUnits(movement.unitCostMinor, 'sale line unit cost');
      if (movement.unit_cost === null) return null;
      try {
        return legacyMajorRupiahEvidenceToMoneyMinor(movement.unit_cost, 'sale line unit cost').units;
      } catch {
        return null;
      }
    })(),
  );
}

export function captureSalePaymentEvidence(db: DatabaseSync, input: FraudSalePaymentCaptureInput): void {
  const channel = db.prepare('SELECT requires_bank, affects_cash_drawer FROM payment_channels WHERE code = ?').get(input.channelCode) as { requires_bank: number; affects_cash_drawer: number } | undefined;
  if (channel === undefined) throw new Error('sale payment evidence channel missing');
  db.prepare(`INSERT INTO fraud_sale_payment_evidence(
    allocation_id, sale_ref, channel_code, bank_id, amount_minor, posted_requires_bank,
    posted_affects_cash_drawer, evidence_schema_version
  ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`).run(
    input.allocationId,
    input.saleRef,
    input.channelCode,
    input.bankId ?? null,
    assertSqliteInt64Range(parseMoneyMinorString(input.amountMinor).units, 'sale payment amount'),
    channel.requires_bank,
    channel.affects_cash_drawer,
  );
}

export function writeSaleDocumentPostedAudit(
  db: DatabaseSync,
  input: {
    actorContext: ActorContext;
    saleRef: string;
    locationId: number;
    cashSessionId: number;
    lineCount: number;
    paymentCount: number;
    totalMinor: bigint;
    totalPaidMinor: bigint;
    totalFinancedMinor: bigint;
    changeMinor: bigint;
  },
  networkContext?: unknown,
): void {
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'sale.document.posted',
    objectType: 'sale_document',
    objectId: input.saleRef,
    outcome: 'success',
    after: {
      saleRef: input.saleRef,
      locationId: input.locationId,
      cashSessionId: input.cashSessionId,
      lineCount: input.lineCount,
      paymentCount: input.paymentCount,
      totalMinor: input.totalMinor.toString(10),
      totalPaidMinor: input.totalPaidMinor.toString(10),
      totalFinancedMinor: input.totalFinancedMinor.toString(10),
      changeMinor: input.changeMinor.toString(10),
    },
    ...(networkContext === undefined ? {} : { networkContext: networkContext as never }),
  });
}

function exactMoneyUnitsOrNull(value: number, label: string): bigint | null {
  try {
    return legacyMajorRupiahEvidenceToMoneyMinor(value, label).units;
  } catch {
    return null;
  }
}

export function writeDrawerCloseAudit(db: DatabaseSync, input: {
  actorUserId: string;
  actorSessionId?: string;
  deviceId: string;
  sessionId: number;
  locationId: number;
  cashierId: string;
  openedAt: string;
  closedAt: string;
  openingFloat: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  closedBy: string;
}): void {
  const openingMinor = exactMoneyUnitsOrNull(input.openingFloat, 'opening float');
  const expectedMinor = exactMoneyUnitsOrNull(input.expectedCash, 'expected cash');
  const countedMinor = exactMoneyUnitsOrNull(input.countedCash, 'counted cash');
  const differenceMinor = exactMoneyUnitsOrNull(input.difference, 'cash difference');
  writeAuditEvent(db, {
    actor: {
      userId: input.actorUserId,
      ...(input.actorSessionId === undefined ? {} : { sessionId: input.actorSessionId }),
      deviceId: input.deviceId,
      locationId: input.locationId,
      isRemote: null,
    },
    action: 'drawer.session.closed',
    objectType: 'cash_session',
    objectId: String(input.sessionId),
    outcome: 'success',
    after: {
      sessionId: input.sessionId,
      locationId: input.locationId,
      cashierId: input.cashierId,
      openedAt: input.openedAt,
      closedAt: input.closedAt,
      openingFloatMinor: openingMinor?.toString(10) ?? null,
      expectedCashMinor: expectedMinor?.toString(10) ?? null,
      countedCashMinor: countedMinor?.toString(10) ?? null,
      differenceMinor: differenceMinor?.toString(10) ?? null,
      exactness: openingMinor !== null && expectedMinor !== null && countedMinor !== null && differenceMinor !== null ? 'exact' : 'legacy_unrepresentable',
      closedBy: input.closedBy,
    },
  });
}

export function writeInventoryAdjustPostedAudit(db: DatabaseSync, input: {
  actorContext: ActorContext;
  movementId: number;
  refId: string;
  itemId: number;
  locationId: number;
  qty: number;
  unitCost?: number;
}): void {
  let qtyUnits: string | null = null;
  try {
    qtyUnits = legacyQuantityEvidenceToQuantity(input.qty, 'adjustment qty').units.toString(10);
  } catch {
    qtyUnits = null;
  }
  const costMinor = input.unitCost === undefined ? null : exactMoneyUnitsOrNull(input.unitCost, 'adjustment unit cost');
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'inventory.adjust.posted',
    objectType: 'movement',
    objectId: String(input.movementId),
    outcome: 'success',
    after: {
      movementId: input.movementId,
      refId: input.refId,
      itemId: input.itemId,
      locationId: input.locationId,
      qtyUnits,
      unitCostMinor: costMinor?.toString(10) ?? null,
      exactness: qtyUnits !== null ? 'exact' : 'legacy_unrepresentable',
    },
  });
}

export function writeInventoryReversalPostedAudit(db: DatabaseSync, input: {
  actorContext: ActorContext;
  refId: string;
  movementIds: readonly number[];
  originalMovementIds: readonly number[];
}): void {
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'inventory.reversal.posted',
    objectType: 'movement_ref',
    objectId: input.refId,
    outcome: 'success',
    after: {
      refId: input.refId,
      reversalMovementIds: [...input.movementIds],
      originalMovementIds: [...input.originalMovementIds],
      movementCount: input.movementIds.length,
    },
  });
}
