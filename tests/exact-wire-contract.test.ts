import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXACT_WIRE_CONTRACT_VERSION,
  EXACT_WIRE_FIELD_MATRIX,
  exactWireFieldSpec,
  parseExactWireField,
  type ExactWireFieldName,
  type ExactWireFieldTypeMap,
  type MoneyMinorWireString,
  type PercentExactWireString,
  type QuantityExactWireString,
} from '../src/lib/exact-wire-contract.ts';

// Compile-time freeze assertions: the DTO name -> semantic wire type mapping is
// pinned by the type system, so a typecheck failure blocks any drift in the
// approved Section 2.3 matrix before runtime tests even execute.
type AssertExact<T extends true> = T;
type WireTypesMatch = AssertExact<
  ExactWireFieldTypeMap['priceMinor'] extends MoneyMinorWireString
    ? ExactWireFieldTypeMap['qtyExact'] extends QuantityExactWireString
      ? ExactWireFieldTypeMap['discountPercentExact'] extends PercentExactWireString
        ? ExactWireFieldTypeMap['totalFinancedMinor'] extends MoneyMinorWireString
          ? ExactWireFieldTypeMap['differenceMinor'] extends MoneyMinorWireString
            ? true
            : false
          : false
        : false
      : false
    : false
>;
const compileTimeFreeze: WireTypesMatch = true;
void compileTimeFreeze;

test('exact wire contract version is frozen for the D1-approved matrix', () => {
  assert.equal(EXACT_WIRE_CONTRACT_VERSION, 'exact-wire-v1');
});

test('exact wire field matrix pins every D1-approved DTO name and semantic type', () => {
  const entries = EXACT_WIRE_FIELD_MATRIX.map((entry) => ({
    exactField: entry.exactField,
    legacyField: entry.legacyField,
    semantic: entry.semantic,
    signed: entry.signed,
  }));
  assert.deepEqual(entries, [
    { exactField: 'priceMinor', legacyField: 'price', semantic: 'money_minor', signed: false },
    { exactField: 'qtyExact', legacyField: 'qty', semantic: 'quantity', signed: true },
    { exactField: 'unitCostMinor', legacyField: 'unitCost', semantic: 'money_minor', signed: false },
    { exactField: 'unitPriceMinor', legacyField: 'unitPrice', semantic: 'money_minor', signed: false },
    { exactField: 'discountPercentExact', legacyField: 'discountPercent', semantic: 'percent', signed: false },
    { exactField: 'amountMinor', legacyField: 'amount', semantic: 'money_minor', signed: false },
    { exactField: 'openingFloatMinor', legacyField: 'openingFloat', semantic: 'money_minor', signed: false },
    { exactField: 'countedCashMinor', legacyField: 'countedCash', semantic: 'money_minor', signed: false },
    { exactField: 'expectedCashMinor', legacyField: 'expectedCash', semantic: 'money_minor', signed: false },
    { exactField: 'differenceMinor', legacyField: 'difference', semantic: 'money_minor', signed: true },
    { exactField: 'totalMinor', legacyField: 'total', semantic: 'money_minor', signed: false },
    { exactField: 'totalTenderedMinor', legacyField: 'totalPaid', semantic: 'money_minor', signed: false },
    { exactField: 'changeMinor', legacyField: 'change', semantic: 'money_minor', signed: false },
    { exactField: 'totalFinancedMinor', legacyField: null, semantic: 'money_minor', signed: false },
    { exactField: 'originalAmountMinor', legacyField: 'originalAmount', semantic: 'money_minor', signed: false },
    { exactField: 'outstandingAmountMinor', legacyField: 'outstandingAmount', semantic: 'money_minor', signed: false },
  ]);
});

test('exact wire field matrix is immutable and free of duplicate names', () => {
  assert.ok(Object.isFrozen(EXACT_WIRE_FIELD_MATRIX));
  const names = EXACT_WIRE_FIELD_MATRIX.map((entry) => entry.exactField);
  assert.equal(new Set(names).size, names.length);
  assert.throws(() => {
    (EXACT_WIRE_FIELD_MATRIX as unknown as { push: (v: unknown) => void }).push({});
  });
});

test('exactWireFieldSpec resolves frozen semantics for every field', () => {
  assert.equal(exactWireFieldSpec('qtyExact').semantic, 'quantity');
  assert.equal(exactWireFieldSpec('discountPercentExact').semantic, 'percent');
  assert.equal(exactWireFieldSpec('differenceMinor').signed, true);
  assert.equal(exactWireFieldSpec('totalFinancedMinor').legacyField, null);
  assert.throws(() => exactWireFieldSpec('total' as never), /unknown exact wire field/);
  assert.throws(() => exactWireFieldSpec('qty' as never), /unknown exact wire field/);
});

test('parseExactWireField dispatches to the semantic parser for each kind', () => {
  const money = parseExactWireField('priceMinor', '1200000');
  assert.equal(money.kind, 'money_minor');
  assert.equal(money.scale, 2);
  assert.equal(money.units, 1200000n);

  const quantity = parseExactWireField('qtyExact', '2.500000');
  assert.equal(quantity.kind, 'quantity');
  assert.equal(quantity.scale, 6);
  assert.equal(quantity.units, 2500000n);

  const percent = parseExactWireField('discountPercentExact', '33.333333');
  assert.equal(percent.kind, 'percent');
  assert.equal(percent.scale, 6);
  assert.equal(percent.units, 33333333n);
});

test('parseExactWireField fails closed on malformed input for every field', () => {
  const fields: readonly ExactWireFieldName[] = EXACT_WIRE_FIELD_MATRIX.map((entry) => entry.exactField);
  for (const field of fields) {
    assert.throws(() => parseExactWireField(field, 123 as never), field);
    assert.throws(() => parseExactWireField(field, 'abc'), field);
    assert.throws(() => parseExactWireField(field, '1e3'), field);
    assert.throws(() => parseExactWireField(field, '01'), field);
    assert.throws(() => parseExactWireField(field, '-0'), field);
    assert.throws(() => parseExactWireField(field, '1,000'), field);
    assert.throws(() => parseExactWireField(field, undefined as never), field);
  }
  assert.throws(() => parseExactWireField('qtyExact', '1.0000001'), /scale 6/);
  assert.throws(() => parseExactWireField('discountPercentExact', '1.0000001'), /scale 6/);
  assert.throws(() => parseExactWireField('priceMinor', '100.5'), /malformed/);
});

test('parseExactWireField rejects unknown fields rather than guessing semantics', () => {
  assert.throws(() => parseExactWireField('total' as never, '100'));
  assert.throws(() => parseExactWireField('price' as never, '100'));
  assert.throws(() => parseExactWireField('' as never, '100'));
  assert.throws(() => parseExactWireField('PriceMinor' as never, '100'));
});
