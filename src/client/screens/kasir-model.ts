import { divideExactDecimal, multiplyExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits } from '../../lib/exact-number.ts';
import { formatMoneyMajorDecimalString, formatMoneyMinorString, formatPercentString, formatQuantityString, parseMoneyMinorString, parsePercentString, parseQuantityString } from '../../lib/exact-values.ts';
import { ApiError, type ItemRow } from '../types.ts';

export interface SaleLine { item: ItemRow; qtyExact: string; unitPriceMinor: string; discountPercentExact: string }

export function buildItemSkuLookup(items: readonly ItemRow[]): ReadonlyMap<string, ItemRow> {
  const lookup = new Map<string, ItemRow>();
  for (const item of items) {
    const key = item.sku.toLowerCase();
    if (!lookup.has(key)) lookup.set(key, item);
  }
  return lookup;
}

export function findItemByScan(itemBySku: ReadonlyMap<string, ItemRow>, scan: string): ItemRow | undefined {
  return itemBySku.get(scan.trim().toLowerCase());
}

function canonicalQuantity(text: string): string {
  return formatQuantityString(parseQuantityString(text));
}

function canonicalPercent(text: string): string {
  return formatPercentString(parsePercentString(text));
}

function canonicalMoneyMinor(text: string): string {
  return formatMoneyMinorString(parseMoneyMinorString(text));
}

function moneyMinorUnits(text: string): bigint {
  return parseMoneyMinorString(text).units;
}

function lineGrossExact(line: SaleLine) {
  const qty = parseExactDecimal(canonicalQuantity(line.qtyExact));
  const unitPriceMajor = formatMoneyMajorDecimalString(parseMoneyMinorString(line.unitPriceMinor));
  return multiplyExactDecimal(qty, parseExactDecimal(unitPriceMajor));
}

/** Non-authoritative cashier preview mirroring the server's documented half-up sale rounding without float arithmetic. */
export function lineSubtotalMinor(line: SaleLine): string {
  const grossExact = lineGrossExact(line);
  const amountMinor = roundHalfUpToMinorUnits(grossExact, 2);
  const percent = parseExactDecimal(canonicalPercent(line.discountPercentExact));
  const discountMinor = percent.coefficient === 0n
    ? 0n
    : roundHalfUpToMinorUnits(divideExactDecimal(multiplyExactDecimal(grossExact, percent), parseExactDecimal(100)), 2);
  return (amountMinor - discountMinor).toString(10);
}

export function saleTotalMinor(lines: SaleLine[]): string {
  return lines.reduce((sum, line) => sum + BigInt(lineSubtotalMinor(line)), 0n).toString(10);
}

export interface PaymentAllocationInput { channelCode: string; amountMinor: string; bankId?: number }

export function paymentTotalMinor(payments: PaymentAllocationInput[]): string {
  return payments.reduce((sum, payment) => sum + moneyMinorUnits(payment.amountMinor), 0n).toString(10);
}

export function paymentSettlement(totalMinor: string, payments: PaymentAllocationInput[]): { totalPaidMinor: string; shortageMinor: string; changeMinor: string } {
  const total = moneyMinorUnits(totalMinor);
  const totalPaid = moneyMinorUnits(paymentTotalMinor(payments));
  const difference = totalPaid - total;
  return {
    totalPaidMinor: totalPaid.toString(10),
    shortageMinor: (difference < 0n ? -difference : 0n).toString(10),
    changeMinor: (difference > 0n ? difference : 0n).toString(10),
  };
}

export interface SaleSubmissionPayloadInput {
  locationId: number;
  cashSessionId: number;
  idempotencyKey: string;
  lines: readonly SaleLine[];
  payments: readonly PaymentAllocationInput[];
}

export interface CartIdempotencySession {
  keyForSubmit(): string;
  currentKey(): string | null;
  finishCart(): void;
}

export function createCartIdempotencySession(generateKey: () => string = () => crypto.randomUUID(), restoredKey: string | null = null): CartIdempotencySession {
  let key: string | null = restoredKey;
  return {
    keyForSubmit() {
      if (key === null) key = generateKey();
      return key;
    },
    currentKey() {
      return key;
    },
    finishCart() {
      key = null;
    },
  };
}

export type SaleSubmitFailureKind = 'ambiguous-network' | 'server-answered';

export function saleSubmitFailureKind(error: unknown): SaleSubmitFailureKind {
  return error instanceof ApiError ? 'server-answered' : 'ambiguous-network';
}

export function saleSubmissionPayload(input: SaleSubmissionPayloadInput): Record<string, unknown> {
  return {
    locationId: input.locationId,
    cashSessionId: input.cashSessionId,
    idempotencyKey: input.idempotencyKey,
    lines: input.lines.map((line) => ({
      itemId: line.item.id,
      qtyExact: canonicalQuantity(line.qtyExact),
      unitPriceMinor: canonicalMoneyMinor(line.unitPriceMinor),
      discountPercentExact: canonicalPercent(line.discountPercentExact),
    })),
    payments: input.payments.map((payment) => ({
      channelCode: payment.channelCode,
      amountMinor: canonicalMoneyMinor(payment.amountMinor),
      ...(payment.bankId === undefined ? {} : { bankId: payment.bankId }),
    })),
  };
}

/**
 * Drawer panel render decision. A null working location means the actor has
 * no operable location at all, and it dominates every other input: no
 * permission or open-session coincidence may re-arm drawer actions, because
 * every drawer payload would target a fabricated location — the honest
 * answer is the empty state. Only with a real working location do open and
 * close permissions decide between the operative form and the read-only
 * explanation.
 */
export type DrawerPanelState =
  | { kind: 'no-operable-location' }
  | { kind: 'close-form' }
  | { kind: 'session-readonly' }
  | { kind: 'open-form' }
  | { kind: 'open-forbidden' };

export function drawerPanelState(input: {
  activeLocationId: number | null;
  hasOpenSession: boolean;
  canOpenDrawer: boolean;
  canCloseDrawer: boolean;
}): DrawerPanelState {
  if (input.activeLocationId === null) return { kind: 'no-operable-location' };
  if (input.hasOpenSession) return input.canCloseDrawer ? { kind: 'close-form' } : { kind: 'session-readonly' };
  return input.canOpenDrawer ? { kind: 'open-form' } : { kind: 'open-forbidden' };
}
