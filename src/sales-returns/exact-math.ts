import { divideExactDecimal, exactDecimalToString, multiplyExactDecimal, parseExactDecimal, roundHalfUpToMinorUnits, type ExactDecimal } from '../lib/exact-number.ts';
import { parseQuantityString, QUANTITY_SCALE } from '../lib/exact-values.ts';
import type { OriginalSaleLineEvidence, ReturnCondition, ReturnLineComputation } from './types.ts';

export function fixedDecimalString(units: bigint, scale: number): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, -scale).replace(/^0+(?=\d)/, '');
  return `${negative ? '-' : ''}${whole}.${digits.slice(-scale)}`;
}

export function quantityText(units: bigint): string {
  return fixedDecimalString(units, QUANTITY_SCALE);
}

export function parseQuantityText(text: unknown): bigint {
  if (typeof text !== 'string') throw new TypeError('qty must be an exact decimal string');
  return parseQuantityString(text).units;
}

export function scaledUnitsFromDecimalText(text: string, scale: number, label: string): bigint {
  const decimal = parseExactDecimal(text);
  if (decimal.scale > scale) {
    const divisor = 10n ** BigInt(decimal.scale - scale);
    if (decimal.coefficient % divisor !== 0n) throw new Error(`${label}: legacy_precision_unsupported`);
  }
  return decimal.coefficient * (10n ** BigInt(Math.max(0, scale - decimal.scale))) / (decimal.scale > scale ? (10n ** BigInt(decimal.scale - scale)) : 1n);
}

function decimalFromScaled(units: bigint, scale: number): ExactDecimal {
  return Object.freeze({ coefficient: units, scale });
}

function targetMinor(qtyScaled: bigint, decimalText: string): bigint {
  const qty = decimalFromScaled(qtyScaled, QUANTITY_SCALE);
  return roundHalfUpToMinorUnits(multiplyExactDecimal(qty, parseExactDecimal(decimalText)), 2);
}

function discountTargetMinor(qtyScaled: bigint, unitPriceText: string, discountPercentText: string): bigint {
  const gross = multiplyExactDecimal(decimalFromScaled(qtyScaled, QUANTITY_SCALE), parseExactDecimal(unitPriceText));
  const percent = multiplyExactDecimal(gross, parseExactDecimal(discountPercentText));
  return roundHalfUpToMinorUnits(divideExactDecimal(percent, parseExactDecimal(100)), 2);
}

export function computeReturnLineComputation(args: {
  evidence: OriginalSaleLineEvidence;
  qtyBeforeScaled: bigint;
  qtyAfterScaled: bigint;
  condition: ReturnCondition;
}): ReturnLineComputation {
  const { evidence, condition } = args;
  if (typeof args.qtyBeforeScaled !== 'bigint' || typeof args.qtyAfterScaled !== 'bigint') throw new TypeError('qty values must be bigint scale-6 units');
  const qty = args.qtyAfterScaled - args.qtyBeforeScaled;
  if (qty <= 0n) throw new Error('return qty must be positive');
  if (args.qtyBeforeScaled < 0n || args.qtyAfterScaled > evidence.originalQtyScaled) throw new Error('return_qty_exceeded');
  const grossReversalMinor = targetMinor(args.qtyAfterScaled, evidence.unitPriceText) - targetMinor(args.qtyBeforeScaled, evidence.unitPriceText);
  const discountReversalMinor = discountTargetMinor(args.qtyAfterScaled, evidence.unitPriceText, evidence.discountPercentText) - discountTargetMinor(args.qtyBeforeScaled, evidence.unitPriceText, evidence.discountPercentText);
  const refundMinor = grossReversalMinor - discountReversalMinor;
  if (refundMinor <= 0n) throw new Error('refund_amount_zero');
  const costReversalMinor = condition === 'sellable' && evidence.unitCostText !== null
    ? targetMinor(args.qtyAfterScaled, evidence.unitCostText) - targetMinor(args.qtyBeforeScaled, evidence.unitCostText)
    : 0n;
  return { qtyScaled: qty, qtyText: quantityText(qty), grossReversalMinor, discountReversalMinor, refundMinor, costReversalMinor };
}

export function legacyQuantityNumber(qtyScaled: bigint): number {
  const text = quantityText(qtyScaled);
  const numeric = Number(text);
  const canonicalInput = text.replace(/0+$/, '').replace(/\.$/, '');
  if (!Number.isFinite(numeric) || exactDecimalToString(parseExactDecimal(numeric)) !== canonicalInput) {
    throw new Error('return qty cannot be represented in legacy movement projection');
  }
  return numeric;
}
