import { exactDecimalToString, parseExactDecimal, type ExactDecimal } from './exact-number.ts';

export const EXACT_NUMERIC_CONTRACT_VERSION = 'exact-numeric-v1' as const;
export const LEGACY_SCALE0_MONEY_CONTRACT_VERSION = 'legacy-scale0-money-v1' as const;
export const MONEY_MINOR_SCALE = 2 as const;
export const QUANTITY_SCALE = 6 as const;
export const PERCENT_SCALE = 6 as const;

export interface ExactScaledInteger<Kind extends string, Scale extends number> {
  readonly kind: Kind;
  readonly scale: Scale;
  readonly units: bigint;
  readonly representationVersion: typeof EXACT_NUMERIC_CONTRACT_VERSION;
}

export type MoneyMinor = ExactScaledInteger<'money_minor', typeof MONEY_MINOR_SCALE>;
export type Quantity = ExactScaledInteger<'quantity', typeof QUANTITY_SCALE>;
export type PercentRate = ExactScaledInteger<'percent', typeof PERCENT_SCALE>;
export type AnyExactScaledInteger = MoneyMinor | Quantity | PercentRate;
export type ExactRoundingMode = 'half-up';

export interface LegacyScale0Money {
  readonly representationVersion: typeof LEGACY_SCALE0_MONEY_CONTRACT_VERSION;
  readonly units: bigint;
}

function exactValue<Kind extends string, Scale extends number>(kind: Kind, scale: Scale, units: bigint): ExactScaledInteger<Kind, Scale> {
  return Object.freeze({
    kind,
    scale,
    units,
    representationVersion: EXACT_NUMERIC_CONTRACT_VERSION,
  });
}

function assertExactValueShape(value: unknown, expectedKind?: AnyExactScaledInteger['kind']): asserts value is AnyExactScaledInteger {
  if (typeof value !== 'object' || value === null) throw new Error('exact value must be an object');
  const candidate = value as Partial<AnyExactScaledInteger>;
  if (candidate.representationVersion !== EXACT_NUMERIC_CONTRACT_VERSION) throw new Error('exact value representation version mismatch');
  if (candidate.kind !== 'money_minor' && candidate.kind !== 'quantity' && candidate.kind !== 'percent') throw new Error('exact value kind invalid');
  if (typeof candidate.units !== 'bigint') throw new Error('exact value units must be bigint');
  if (!Number.isSafeInteger(candidate.scale) || (candidate.scale ?? 0) < 0) throw new Error('exact value scale invalid');
  const canonicalScale = candidate.kind === 'money_minor' ? MONEY_MINOR_SCALE : candidate.kind === 'quantity' ? QUANTITY_SCALE : PERCENT_SCALE;
  if (candidate.scale !== canonicalScale) throw new Error('exact scale mismatch');
  if (expectedKind !== undefined && candidate.kind !== expectedKind) throw new Error(`expected ${expectedKind} exact value`);
}

function assertSameExactValues(left: AnyExactScaledInteger, right: AnyExactScaledInteger): void {
  assertExactValueShape(left);
  assertExactValueShape(right);
  if (left.kind !== right.kind) throw new Error('exact kind mismatch');
  if (left.scale !== right.scale) throw new Error('exact scale mismatch');
}


function requireBigintUnits(units: bigint): bigint {
  if (typeof units !== 'bigint') throw new Error('exact scaled units must be bigint');
  return units;
}

export function moneyMinorFromUnits(units: bigint): MoneyMinor {
  return exactValue('money_minor', MONEY_MINOR_SCALE, requireBigintUnits(units));
}

export function quantityFromUnits(units: bigint): Quantity {
  return exactValue('quantity', QUANTITY_SCALE, requireBigintUnits(units));
}

export function percentFromUnits(units: bigint): PercentRate {
  return exactValue('percent', PERCENT_SCALE, requireBigintUnits(units));
}

function pow10(scale: number): bigint {
  return 10n ** BigInt(scale);
}

const LEGACY_SCALE0_UNITS_PER_MONEY_MINOR_UNIT = pow10(MONEY_MINOR_SCALE);

function parseScaledDecimalString(input: unknown, scale: number): bigint {
  if (typeof input !== 'string') throw new Error('exact decimal value must be a string');
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(input);
  if (!match) throw new Error('exact decimal value is malformed');
  const [, negativeSign, wholeText, fractionText = ''] = match;
  if (fractionText.length > scale) throw new Error(`exact decimal value exceeds scale ${scale}`);
  const significantFractionText = fractionText.replace(/0+$/, '');
  const digits = `${wholeText}${significantFractionText}`;
  if (negativeSign === '-' && /^0+$/.test(digits)) throw new Error('exact decimal negative zero is ambiguous');
  const units = BigInt(wholeText) * pow10(scale) + BigInt(significantFractionText.padEnd(scale, '0') || '0');
  return negativeSign === '-' ? -units : units;
}

function parseCanonicalIntegerString(input: unknown): bigint {
  if (typeof input !== 'string') throw new Error('exact integer value must be a string');
  if (!/^-?(?:0|[1-9]\d*)$/.test(input)) throw new Error('exact integer value is malformed');
  if (input === '-0') throw new Error('exact integer negative zero is ambiguous');
  return BigInt(input);
}

function formatScaledDecimalUnits(units: bigint, scale: number): string {
  if (typeof units !== 'bigint') throw new Error('scaled decimal units must be bigint');
  if (!Number.isSafeInteger(scale) || scale < 0) throw new Error('scaled decimal scale invalid');
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, '0');
  if (scale === 0) return `${negative ? '-' : ''}${digits}`;
  const whole = digits.slice(0, -scale).replace(/^0+(?=\d)/, '');
  const fraction = digits.slice(-scale).replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction.length > 0 ? `.${fraction}` : ''}`;
}


function assertExactDecimalShape(value: ExactDecimal): void {
  if (typeof value !== 'object' || value === null) throw new Error('exact decimal must be an object');
  if (typeof value.coefficient !== 'bigint') throw new Error('exact decimal coefficient must be bigint');
  if (!Number.isSafeInteger(value.scale) || value.scale < 0) throw new Error('exact decimal scale invalid');
}

function normalizedExactDecimal(coefficient: bigint, scale: number): ExactDecimal {
  let value = coefficient;
  let places = scale;
  while (places > 0 && value % 10n === 0n) {
    value /= 10n;
    places -= 1;
  }
  return Object.freeze({ coefficient: value, scale: places });
}

export function exactDecimalFromExactValue(value: AnyExactScaledInteger): ExactDecimal {
  assertExactValueShape(value);
  return normalizedExactDecimal(value.units, value.scale);
}

function scaledUnitsFromExactDecimal(value: ExactDecimal, targetScale: number): bigint {
  assertExactDecimalShape(value);
  if (value.scale <= targetScale) return value.coefficient * pow10(targetScale - value.scale);
  const divisor = pow10(value.scale - targetScale);
  if (value.coefficient % divisor !== 0n) throw new Error(`exact decimal cannot be represented at scale ${targetScale}`);
  return value.coefficient / divisor;
}

export function moneyMinorFromExactDecimal(value: ExactDecimal): MoneyMinor {
  return moneyMinorFromUnits(scaledUnitsFromExactDecimal(value, MONEY_MINOR_SCALE));
}

export function quantityFromExactDecimal(value: ExactDecimal): Quantity {
  return quantityFromUnits(scaledUnitsFromExactDecimal(value, QUANTITY_SCALE));
}

export function percentFromExactDecimal(value: ExactDecimal): PercentRate {
  return percentFromUnits(scaledUnitsFromExactDecimal(value, PERCENT_SCALE));
}

export function parseQuantityString(input: unknown): Quantity {
  return exactValue('quantity', QUANTITY_SCALE, parseScaledDecimalString(input, QUANTITY_SCALE));
}

export function formatQuantityString(value: Quantity): string {
  assertExactValueShape(value, 'quantity');
  return formatScaledDecimalUnits(value.units, value.scale);
}

export function parseMoneyMinorString(input: unknown): MoneyMinor {
  return exactValue('money_minor', MONEY_MINOR_SCALE, parseCanonicalIntegerString(input));
}

export function formatMoneyMinorString(value: MoneyMinor): string {
  assertExactValueShape(value, 'money_minor');
  return value.units.toString(10);
}

export function parseMoneyMajorDecimalString(input: unknown): MoneyMinor {
  return exactValue('money_minor', MONEY_MINOR_SCALE, parseScaledDecimalString(input, MONEY_MINOR_SCALE));
}

export function formatMoneyMajorDecimalString(value: MoneyMinor): string {
  assertExactValueShape(value, 'money_minor');
  return formatScaledDecimalUnits(value.units, value.scale);
}

export function moneyMinorToLegacyNumber(value: MoneyMinor, label = 'money minor'): number {
  const text = formatMoneyMajorDecimalString(value);
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || exactDecimalToString(parseExactDecimal(numeric)) !== text) throw new Error(`${label} cannot be represented exactly in the legacy numeric boundary`);
  return numeric;
}

export function parsePercentString(input: unknown): PercentRate {
  return exactValue('percent', PERCENT_SCALE, parseScaledDecimalString(input, PERCENT_SCALE));
}

export function formatPercentString(value: PercentRate): string {
  assertExactValueShape(value, 'percent');
  return formatScaledDecimalUnits(value.units, value.scale);
}

export function addExactValues<T extends AnyExactScaledInteger>(left: T, right: T): T {
  assertSameExactValues(left, right);
  return exactValue(left.kind, left.scale, left.units + right.units) as T;
}

export function subtractExactValues<T extends AnyExactScaledInteger>(left: T, right: T): T {
  assertSameExactValues(left, right);
  return exactValue(left.kind, left.scale, left.units - right.units) as T;
}

export function compareExactValues<T extends AnyExactScaledInteger>(left: T, right: T): -1 | 0 | 1 {
  assertSameExactValues(left, right);
  return left.units < right.units ? -1 : left.units > right.units ? 1 : 0;
}

export function exactValuesEqual<T extends AnyExactScaledInteger>(left: T, right: T): boolean {
  return compareExactValues(left, right) === 0;
}

function requireRoundingMode(mode: ExactRoundingMode): void {
  if (mode !== 'half-up') throw new Error('exact rounding mode must be explicit half-up');
}

function divideRoundingHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('exact rounding denominator must be positive');
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const absoluteRemainder = remainder < 0n ? -remainder : remainder;
  if (absoluteRemainder * 2n < denominator) return quotient;
  return numerator >= 0n ? quotient + 1n : quotient - 1n;
}

export function multiplyMoneyMinorByQuantity(money: MoneyMinor, quantity: Quantity, rounding: ExactRoundingMode): MoneyMinor {
  assertExactValueShape(money, 'money_minor');
  assertExactValueShape(quantity, 'quantity');
  requireRoundingMode(rounding);
  const units = divideRoundingHalfUp(money.units * quantity.units, pow10(QUANTITY_SCALE));
  return exactValue('money_minor', MONEY_MINOR_SCALE, units);
}

export function applyPercentToMoneyMinor(money: MoneyMinor, percent: PercentRate, rounding: ExactRoundingMode): MoneyMinor {
  assertExactValueShape(money, 'money_minor');
  assertExactValueShape(percent, 'percent');
  requireRoundingMode(rounding);
  const units = divideRoundingHalfUp(money.units * percent.units, 100n * pow10(PERCENT_SCALE));
  return exactValue('money_minor', MONEY_MINOR_SCALE, units);
}

function parseLegacyInteger(input: unknown): bigint {
  if (typeof input === 'bigint') return input;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || !Number.isSafeInteger(input)) throw new Error('legacy scale-0 money must be a safe integer');
    return BigInt(input);
  }
  if (typeof input === 'string') {
    if (!/^-?(?:0|[1-9]\d*)$/.test(input)) throw new Error('legacy scale-0 money string is malformed');
    if (input === '-0') throw new Error('legacy scale-0 negative zero is ambiguous');
    return BigInt(input);
  }
  throw new Error('legacy scale-0 money must be a bigint, safe integer, or integer string');
}

export function legacyScale0MoneyV1(input: unknown): LegacyScale0Money {
  return Object.freeze({
    representationVersion: LEGACY_SCALE0_MONEY_CONTRACT_VERSION,
    units: parseLegacyInteger(input),
  });
}

function assertLegacyScale0MoneyV1(value: LegacyScale0Money): void {
  if (typeof value !== 'object' || value === null) throw new Error('legacy scale-0 money must be an object');
  if (value.representationVersion !== LEGACY_SCALE0_MONEY_CONTRACT_VERSION) throw new Error('legacy scale-0 money version mismatch');
  if (typeof value.units !== 'bigint') throw new Error('legacy scale-0 money units must be bigint');
}

export function convertLegacyScale0MoneyV1ToMinor(value: LegacyScale0Money): MoneyMinor {
  assertLegacyScale0MoneyV1(value);
  return exactValue('money_minor', MONEY_MINOR_SCALE, value.units * LEGACY_SCALE0_UNITS_PER_MONEY_MINOR_UNIT);
}

export function moneyMinorToLegacyScale0MoneyV1(value: MoneyMinor): LegacyScale0Money {
  assertExactValueShape(value, 'money_minor');
  if (value.units % LEGACY_SCALE0_UNITS_PER_MONEY_MINOR_UNIT !== 0n) throw new Error('money minor value is not exactly convertible to legacy whole-rupiah scale-0');
  return legacyScale0MoneyV1(value.units / LEGACY_SCALE0_UNITS_PER_MONEY_MINOR_UNIT);
}

export function serializeExactValue(value: AnyExactScaledInteger): string {
  assertExactValueShape(value);
  if (value.kind === 'money_minor') return formatMoneyMinorString(value);
  if (value.kind === 'quantity') return formatQuantityString(value);
  return formatPercentString(value);
}

export interface TransitionalExactFieldResolution<T extends AnyExactScaledInteger> {
  readonly value: T;
  readonly source: 'exact' | 'legacy' | 'exact+legacy';
}

export function resolveTransitionalExactField<T extends AnyExactScaledInteger>(input: {
  readonly field: string;
  readonly exact?: unknown;
  readonly legacy?: unknown;
  readonly parseExact: (value: unknown) => T;
  readonly convertLegacy: (value: unknown) => T;
  readonly required?: boolean;
}): TransitionalExactFieldResolution<T> | undefined {
  const hasExact = input.exact !== undefined;
  const hasLegacy = input.legacy !== undefined;
  if (!hasExact && !hasLegacy) {
    if (input.required) throw new Error(`${input.field} missing exact or legacy value`);
    return undefined;
  }
  const exactValue = hasExact ? input.parseExact(input.exact) : undefined;
  const legacyValue = hasLegacy ? input.convertLegacy(input.legacy) : undefined;
  if (exactValue !== undefined && legacyValue !== undefined) {
    if (!exactValuesEqual(exactValue, legacyValue)) throw new Error(`${input.field} exact and legacy values conflict`);
    return Object.freeze({ value: exactValue, source: 'exact+legacy' });
  }
  if (exactValue !== undefined) return Object.freeze({ value: exactValue, source: 'exact' });
  return Object.freeze({ value: legacyValue as T, source: 'legacy' });
}
