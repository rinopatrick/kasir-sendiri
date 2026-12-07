import { parseExactDecimal } from '../lib/exact-number.ts';
import {
  formatMoneyMinorString,
  formatPercentString,
  formatQuantityString,
  moneyMinorFromExactDecimal,
  percentFromExactDecimal,
  quantityFromExactDecimal,
  type MoneyMinor,
  type PercentRate,
  type Quantity,
} from '../lib/exact-values.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import type { FraudExactValue } from './types.ts';

function rejectNegativeZero(value: number | string, label: string): void {
  if ((typeof value === 'number' && Object.is(value, -0)) || (typeof value === 'string' && /^-0(?:\.0+)?$/.test(value))) {
    throw new Error(`${label} negative zero is malformed evidence`);
  }
}

export function legacyMajorRupiahEvidenceToMoneyMinor(value: number | string, label: string): MoneyMinor {
  try {
    rejectNegativeZero(value, label);
    return moneyMinorFromExactDecimal(parseExactDecimal(value));
  } catch (error) {
    throw new Error(`${label} must be finite decimal money exactly representable at scale 2`, { cause: error });
  }
}

export function legacyQuantityEvidenceToQuantity(value: number | string, label: string): Quantity {
  try {
    rejectNegativeZero(value, label);
    return quantityFromExactDecimal(parseExactDecimal(value));
  } catch (error) {
    throw new Error(`${label} must be finite decimal quantity exactly representable at scale 6`, { cause: error });
  }
}

export function legacyPercentEvidenceToPercentRate(value: number | string): PercentRate {
  try {
    rejectNegativeZero(value, 'percent evidence');
    return percentFromExactDecimal(parseExactDecimal(value));
  } catch (error) {
    throw new Error('percent evidence must be finite decimal exactly representable at scale 6', { cause: error });
  }
}

export function readSqliteBigIntExact(value: unknown, label: string): bigint {
  return exactSqliteBigInt(value, label);
}

export function moneyMinorToApiString(value: MoneyMinor): string {
  return formatMoneyMinorString(value);
}

export function quantityToApiString(value: Quantity): string {
  return formatQuantityString(value);
}

export function percentToApiString(value: PercentRate): string {
  return formatPercentString(value);
}

export type FraudThresholdComparator = 'eq' | 'gt' | 'gte' | 'lt' | 'lte';

function assertScaled(value: FraudExactValue): void {
  if (typeof value !== 'object' || value === null || typeof value.units !== 'bigint') throw new TypeError('exact scaled value invalid');
  const expected = value.kind === 'money_minor' ? 2 : value.kind === 'quantity' || value.kind === 'percent' ? 6 : -1;
  if (expected < 0) throw new Error('exact kind invalid');
  if (value.scale !== expected) throw new Error('exact scale mismatch');
}

export function compareObservedToThreshold(observed: FraudExactValue, threshold: FraudExactValue, comparator: FraudThresholdComparator): boolean {
  assertScaled(observed);
  assertScaled(threshold);
  if (observed.kind !== threshold.kind) throw new Error('exact kind mismatch');
  if (observed.scale !== threshold.scale) throw new Error('exact scale mismatch');
  const comparison = observed.units < threshold.units ? -1 : observed.units > threshold.units ? 1 : 0;
  if (comparator === 'eq') return comparison === 0;
  if (comparator === 'gt') return comparison > 0;
  if (comparator === 'gte') return comparison >= 0;
  if (comparator === 'lt') return comparison < 0;
  if (comparator === 'lte') return comparison <= 0;
  throw new Error('unknown threshold comparator');
}
