import {
  parseMoneyMinorString,
  parsePercentString,
  parseQuantityString,
  type MoneyMinor,
  type PercentRate,
  type Quantity,
} from './exact-values.ts';

/**
 * Frozen exact wire contract for the exact-money migration.
 *
 * Owner decision D1 (docs/decisions/0017) approves the execution plan section 2.3
 * matrix as written: exact fields use canonical decimal/minor strings consistent
 * with the existing `*Minor` accounting strings, and no parallel invented
 * contracts may appear. This module is the single compile-time and runtime
 * authority for those DTO names and their semantic type mapping. Endpoint work
 * (slice EM-2 and later) must consume this contract rather than re-inventing
 * field names, shapes, or parser dispatch.
 *
 * Wire shapes:
 * - money minor string: canonical integer decimal string, no fraction, no
 *   exponent, no thousands separators, no leading zeros, no negative zero;
 * - quantity decimal string: canonical decimal with at most six fractional
 *   digits, trailing zeros canonicalize away, digits beyond scale rejected;
 * - percent decimal string: same grammar as quantity, semantic percentage
 *   points ("20" means 20%, not ratio 0.20).
 */
export const EXACT_WIRE_CONTRACT_VERSION = 'exact-wire-v1' as const;

export type ExactWireSemantic = 'money_minor' | 'quantity' | 'percent';

declare const exactWireBrand: unique symbol;

export type MoneyMinorWireString = string & { readonly [exactWireBrand]: 'money_minor' };
export type QuantityExactWireString = string & { readonly [exactWireBrand]: 'quantity' };
export type PercentExactWireString = string & { readonly [exactWireBrand]: 'percent' };

export interface ExactWireFieldSpec {
  readonly exactField: string;
  readonly legacyField: string | null;
  readonly semantic: ExactWireSemantic;
  readonly signed: boolean;
}

export const EXACT_WIRE_FIELD_MATRIX = Object.freeze([
  Object.freeze({ exactField: 'priceMinor', legacyField: 'price', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'qtyExact', legacyField: 'qty', semantic: 'quantity', signed: true }),
  Object.freeze({ exactField: 'unitCostMinor', legacyField: 'unitCost', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'unitPriceMinor', legacyField: 'unitPrice', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'discountPercentExact', legacyField: 'discountPercent', semantic: 'percent', signed: false }),
  Object.freeze({ exactField: 'amountMinor', legacyField: 'amount', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'openingFloatMinor', legacyField: 'openingFloat', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'countedCashMinor', legacyField: 'countedCash', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'expectedCashMinor', legacyField: 'expectedCash', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'differenceMinor', legacyField: 'difference', semantic: 'money_minor', signed: true }),
  Object.freeze({ exactField: 'totalMinor', legacyField: 'total', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'totalTenderedMinor', legacyField: 'totalPaid', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'changeMinor', legacyField: 'change', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'totalFinancedMinor', legacyField: null, semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'originalAmountMinor', legacyField: 'originalAmount', semantic: 'money_minor', signed: false }),
  Object.freeze({ exactField: 'outstandingAmountMinor', legacyField: 'outstandingAmount', semantic: 'money_minor', signed: false }),
] as const satisfies readonly ExactWireFieldSpec[]);

export type ExactWireFieldName = (typeof EXACT_WIRE_FIELD_MATRIX)[number]['exactField'];

/**
 * Compile-time freeze of the DTO name -> semantic wire type mapping approved
 * under D1. Any drift in this mapping is a typecheck failure before tests run.
 */
export interface ExactWireFieldTypeMap {
  readonly priceMinor: MoneyMinorWireString;
  readonly qtyExact: QuantityExactWireString;
  readonly unitCostMinor: MoneyMinorWireString;
  readonly unitPriceMinor: MoneyMinorWireString;
  readonly discountPercentExact: PercentExactWireString;
  readonly amountMinor: MoneyMinorWireString;
  readonly openingFloatMinor: MoneyMinorWireString;
  readonly countedCashMinor: MoneyMinorWireString;
  readonly expectedCashMinor: MoneyMinorWireString;
  readonly differenceMinor: MoneyMinorWireString;
  readonly totalMinor: MoneyMinorWireString;
  readonly totalTenderedMinor: MoneyMinorWireString;
  readonly changeMinor: MoneyMinorWireString;
  readonly totalFinancedMinor: MoneyMinorWireString;
  readonly originalAmountMinor: MoneyMinorWireString;
  readonly outstandingAmountMinor: MoneyMinorWireString;
}

const specsByName: ReadonlyMap<string, ExactWireFieldSpec> = new Map(
  EXACT_WIRE_FIELD_MATRIX.map((entry) => [entry.exactField, entry]),
);

export function exactWireFieldSpec(field: ExactWireFieldName): ExactWireFieldSpec {
  const spec = specsByName.get(field);
  if (spec === undefined) throw new Error(`unknown exact wire field: ${String(field)}`);
  return spec;
}

export function parseExactWireField(field: ExactWireFieldName, input: unknown): MoneyMinor | Quantity | PercentRate {
  const spec = exactWireFieldSpec(field);
  if (spec.semantic === 'money_minor') return parseMoneyMinorString(input);
  if (spec.semantic === 'quantity') return parseQuantityString(input);
  return parsePercentString(input);
}
