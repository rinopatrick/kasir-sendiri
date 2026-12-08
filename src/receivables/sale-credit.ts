import type { DatabaseSync } from 'node:sqlite';
import { parseExactDecimal } from '../lib/exact-number.ts';
import {
  formatMoneyMajorDecimalString,
  formatMoneyMinorString,
  formatPercentString,
  formatQuantityString,
  parseMoneyMinorString,
  parsePercentString,
  parseQuantityString,
} from '../lib/exact-values.ts';
import type { Actor, PostingAuditContext, PostingPolicy } from '../posting.ts';
import { postSaleDocument, type SaleApprovalInput, type SaleDocumentResult } from '../payments.ts';
import type { ActorContext } from '../identity/types.ts';

export interface ExactSaleDocumentLineInput {
  itemId: number;
  qty: string;
  unitPriceMinor: string;
  discountPercent?: string;
}

export interface ExactSaleDocumentPaymentInput {
  channelCode: string;
  amountMinor: string;
  bankId?: number;
}

export interface SaleCreditContractInput {
  customerId: string;
  dueDate?: string | null;
  dueDateOverrideReason?: string | null;
  approvalId?: string | null;
  approvalCode?: string | null;
}

export interface ExactSaleDocumentInput {
  locationId: number;
  cashSessionId: number;
  actor: Actor;
  deviceId: string;
  idempotencyKey: string;
  lines: ExactSaleDocumentLineInput[];
  payments: ExactSaleDocumentPaymentInput[];
  refId?: string;
  note?: string;
  approval?: SaleApprovalInput;
  overrideReason?: string;
  actorContext: ActorContext;
  credit?: SaleCreditContractInput;
}

function sameDecimal(left: ReturnType<typeof parseExactDecimal>, right: ReturnType<typeof parseExactDecimal>): boolean {
  return left.coefficient === right.coefficient && left.scale === right.scale;
}

function exactLegacyNumber(decimalText: string, field: string): number {
  const value = Number(decimalText);
  if (!Number.isFinite(value)) throw new TypeError(`${field} cannot be represented exactly in the legacy numeric boundary`);
  const exact = parseExactDecimal(decimalText);
  const legacy = parseExactDecimal(value);
  if (!sameDecimal(exact, legacy)) throw new TypeError(`${field} cannot be represented exactly in the legacy numeric boundary`);
  return value;
}

function positiveMoney(minorText: unknown, field: string) {
  const value = parseMoneyMinorString(minorText);
  if (value.units <= 0n) throw new Error(`${field} must be positive`);
  return value;
}

export function exactSaleInputToLegacy(input: ExactSaleDocumentInput): {
  lines: Array<{ itemId: number; qty: number; unitPrice: number; discountPercent?: number }>;
  payments: Array<{ channelCode: string; amount: number; bankId?: number }>;
} {
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new Error('sale lines required');
  if (!Array.isArray(input.payments) || input.payments.length === 0) throw new Error('payments required');
  const lines = input.lines.map((line, index) => {
    if (!Number.isSafeInteger(line.itemId) || line.itemId <= 0) throw new TypeError(`lines[${index}].itemId must be positive integer`);
    const qty = parseQuantityString(line.qty);
    if (qty.units <= 0n) throw new Error(`lines[${index}].qty must be positive`);
    const unitPrice = positiveMoney(line.unitPriceMinor, `lines[${index}].unitPriceMinor`);
    const discount = line.discountPercent === undefined ? undefined : parsePercentString(line.discountPercent);
    if (discount !== undefined && discount.units < 0n) throw new Error(`lines[${index}].discountPercent must be zero or positive`);
    return {
      itemId: line.itemId,
      qty: exactLegacyNumber(formatQuantityString(qty), `lines[${index}].qty`),
      unitPrice: exactLegacyNumber(formatMoneyMajorDecimalString(unitPrice), `lines[${index}].unitPriceMinor`),
      ...(discount === undefined ? {} : { discountPercent: exactLegacyNumber(formatPercentString(discount), `lines[${index}].discountPercent`) }),
    };
  });
  const payments = input.payments.map((payment, index) => {
    if (typeof payment.channelCode !== 'string' || payment.channelCode.trim() === '') throw new TypeError(`payments[${index}].channelCode must be non-empty`);
    const amount = positiveMoney(payment.amountMinor, `payments[${index}].amountMinor`);
    if (payment.bankId !== undefined && (!Number.isSafeInteger(payment.bankId) || payment.bankId <= 0)) throw new TypeError(`payments[${index}].bankId must be positive integer`);
    return {
      channelCode: payment.channelCode,
      amount: exactLegacyNumber(formatMoneyMajorDecimalString(amount), `payments[${index}].amountMinor`),
      ...(payment.bankId === undefined ? {} : { bankId: payment.bankId }),
    };
  });
  return { lines, payments };
}

/**
 * Exact-money internal sale posting seam. The string minor-unit/quantity/percent
 * payload is authoritative; legacy numeric rows are derived only because the
 * pre-existing inventory and sale compatibility tables are still REAL during
 * the transitional exact-money window. Credit financing is coordinated by the
 * atomic `postSaleDocument` transaction together with inventory movements,
 * allocation facts, policy evidence, invoice creation, journal, audit, and
 * posting idempotency.
 */
export function postExactSaleDocument(
  db: DatabaseSync,
  input: ExactSaleDocumentInput,
  policy: PostingPolicy,
  auditContext: PostingAuditContext = {},
): SaleDocumentResult {
  const legacy = exactSaleInputToLegacy(input);
  const exactLines = input.lines.map((line) => {
    for (const key of Object.keys(line)) {
      if (!['itemId', 'qty', 'unitPriceMinor', 'discountPercent'].includes(key)) throw new TypeError(`exact sale line contains unknown field ${key}`);
    }
    return {
      itemId: line.itemId,
      qty: formatQuantityString(parseQuantityString(line.qty)),
      unitPriceMinor: formatMoneyMinorString(parseMoneyMinorString(line.unitPriceMinor)),
      ...(line.discountPercent === undefined ? {} : { discountPercent: formatPercentString(parsePercentString(line.discountPercent)) }),
    };
  });
  const exactPayments = input.payments.map((payment) => {
    for (const key of Object.keys(payment)) {
      if (!['channelCode', 'amountMinor', 'bankId'].includes(key)) throw new TypeError(`exact sale payment contains unknown field ${key}`);
    }
    return {
      channelCode: payment.channelCode,
      amountMinor: formatMoneyMinorString(parseMoneyMinorString(payment.amountMinor)),
      ...(payment.bankId === undefined ? {} : { bankId: payment.bankId }),
    };
  });
  return postSaleDocument(db, {
    locationId: input.locationId,
    cashSessionId: input.cashSessionId,
    actor: input.actor,
    deviceId: input.deviceId,
    idempotencyKey: input.idempotencyKey,
    lines: legacy.lines,
    payments: legacy.payments,
    ...(input.refId === undefined ? {} : { refId: input.refId }),
    ...(input.note === undefined ? {} : { note: input.note }),
    ...(input.approval === undefined ? {} : { approval: input.approval }),
    ...(input.overrideReason === undefined ? {} : { overrideReason: input.overrideReason }),
    actorContext: input.actorContext,
    ...(input.credit === undefined ? {} : { credit: input.credit }),
    exactInput: { lines: exactLines, payments: exactPayments },
  }, policy, auditContext);
}
