import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalJson, canonicalPayloadHash } from '../src/lib/canonical-json.ts';
import { parseExactDecimal } from '../src/lib/exact-number.ts';
import { assertSqliteInt64Range } from '../src/lib/sqlite-bigint.ts';
import {
  EXACT_NUMERIC_CONTRACT_VERSION,
  LEGACY_SCALE0_MONEY_CONTRACT_VERSION,
  addExactValues,
  applyPercentToMoneyMinor,
  compareExactValues,
  convertLegacyScale0MoneyV1ToMinor,
  exactDecimalFromExactValue,
  exactValuesEqual,
  formatMoneyMajorDecimalString,
  formatMoneyMinorString,
  formatPercentString,
  formatQuantityString,
  parseMoneyMajorDecimalString,
  parseMoneyMinorString,
  parsePercentString,
  parseQuantityString,
  legacyScale0MoneyV1,
  moneyMinorToLegacyScale0MoneyV1,
  moneyMinorToLegacyNumber,
  moneyMinorFromExactDecimal,
  moneyMinorFromUnits,
  multiplyMoneyMinorByQuantity,
  percentFromExactDecimal,
  percentFromUnits,
  quantityFromExactDecimal,
  quantityFromUnits,
  resolveTransitionalExactField,
  serializeExactValue,
  subtractExactValues,
} from '../src/lib/exact-values.ts';

test('quantity decimal strings parse to scale-6 integers and serialize canonically', () => {
  const one = parseQuantityString('1');
  assert.equal(one.kind, 'quantity');
  assert.equal(one.scale, 6);
  assert.equal(one.units, 1000000n);
  assert.equal(formatQuantityString(one), '1');

  const fractional = parseQuantityString('1.230000');
  assert.equal(fractional.units, 1230000n);
  assert.equal(formatQuantityString(fractional), '1.23');

  const tinyNegative = parseQuantityString('-0.000001');
  assert.equal(tinyNegative.units, -1n);
  assert.equal(formatQuantityString(tinyNegative), '-0.000001');
});

test('decimal-string boundary rejects malformed exponent non-finite and ambiguous inputs', () => {
  const malformed = [
    '',
    ' ',
    'abc',
    '1e3',
    '1E-3',
    'NaN',
    'Infinity',
    '+1',
    '1,000',
    '01',
    '00.1',
    '1.',
    '.5',
    ' 1',
    '1 ',
    '-0',
    '-0.0',
    '-0.000000',
    '1.0000001',
  ];
  for (const input of malformed) {
    assert.throws(() => parseQuantityString(input));
  }
  for (const input of [1, Number.NaN, Number.POSITIVE_INFINITY, null, undefined, {}, 1n]) {
    assert.throws(() => parseQuantityString(input));
  }
});

test('money minor strings are bigint-safe integer minor units', () => {
  const large = parseMoneyMinorString('9007199254740993');
  assert.equal(large.kind, 'money_minor');
  assert.equal(large.scale, 2);
  assert.equal(large.units, 9007199254740993n);
  assert.equal(formatMoneyMinorString(large), '9007199254740993');

  assert.throws(() => parseMoneyMinorString('100.00'), /malformed/);
});

test('major-unit rupiah decimal strings convert explicitly to scale-2 minor units', () => {
  const value = parseMoneyMajorDecimalString('123.45');
  assert.equal(value.units, 12345n);
  assert.equal(formatMoneyMajorDecimalString(value), '123.45');

  assert.equal(parseMoneyMajorDecimalString('1.2').units, 120n);
  assert.equal(formatMoneyMajorDecimalString(parseMoneyMajorDecimalString('1.20')), '1.2');
  assert.throws(() => parseMoneyMajorDecimalString('1.200'), /scale 2/);
  assert.throws(() => parseMoneyMajorDecimalString('0.005'), /scale 2/);
});

test('money minor legacy numeric conversion round-trips exact decimals or fails closed', () => {
  assert.equal(moneyMinorToLegacyNumber(moneyMinorFromUnits(100n)), 1);
  assert.equal(moneyMinorToLegacyNumber(moneyMinorFromUnits(12345n)), 123.45);
  assert.equal(moneyMinorToLegacyNumber(moneyMinorFromUnits(-100n)), -1);
  assert.throws(
    () => moneyMinorToLegacyNumber(moneyMinorFromUnits(9007199254740991n)),
    /cannot be represented exactly in the legacy numeric boundary/,
  );
});

test('percent decimal strings use a separate scale-6 semantic type', () => {
  const percent = parsePercentString('33.333333');
  assert.equal(percent.kind, 'percent');
  assert.equal(percent.scale, 6);
  assert.equal(percent.units, 33333333n);
  assert.equal(formatPercentString(percent), '33.333333');

  assert.throws(() => parsePercentString('33.3333333'), /scale 6/);
});

test('same-semantic exact values add subtract and compare without floats', () => {
  const hundredMinor = parseMoneyMinorString('10000');
  const feeMinor = parseMoneyMinorString('250');
  assert.equal(addExactValues(hundredMinor, feeMinor).units, 10250n);
  assert.equal(subtractExactValues(hundredMinor, feeMinor).units, 9750n);
  assert.equal(compareExactValues(hundredMinor, feeMinor), 1);
  assert.equal(compareExactValues(feeMinor, hundredMinor), -1);
  assert.equal(compareExactValues(feeMinor, parseMoneyMinorString('250')), 0);
  assert.ok(exactValuesEqual(feeMinor, parseMoneyMinorString('250')));

  const one = parseQuantityString('1');
  const quarter = parseQuantityString('0.25');
  assert.equal(addExactValues(one, quarter).units, 1250000n);
  assert.equal(subtractExactValues(one, quarter).units, 750000n);
});


test('repeated fractional quantity accumulation has no binary float drift', () => {
  let total = quantityFromUnits(0n);
  const tenth = parseQuantityString('0.1');
  for (let index = 0; index < 10; index += 1) total = addExactValues(total, tenth);
  assert.equal(total.units, 1000000n);
  assert.equal(serializeExactValue(total), '1');

  let microTotal = quantityFromUnits(0n);
  const micro = parseQuantityString('0.000001');
  for (let index = 0; index < 1000; index += 1) microTotal = addExactValues(microTotal, micro);
  assert.equal(microTotal.units, 1000n);
  assert.equal(serializeExactValue(microTotal), '0.001');
});

test('semantic kind and scale mismatches are rejected at runtime', () => {
  const money = parseMoneyMinorString('100');
  const quantity = parseQuantityString('1');
  assert.throws(() => addExactValues(money, quantity as never), /kind mismatch/);

  const wrongScaleQuantity = {
    kind: 'quantity',
    scale: 2,
    units: 100n,
    representationVersion: EXACT_NUMERIC_CONTRACT_VERSION,
  } as const;
  assert.throws(
    () => addExactValues(quantity, wrongScaleQuantity as unknown as typeof quantity),
    /scale mismatch/,
  );
  assert.throws(() => formatQuantityString(money as never), /expected quantity/);
  assert.throws(() => formatQuantityString(wrongScaleQuantity as never), /scale mismatch/);
});

test('money multiplication requires explicit rounding authority and never uses floats', () => {
  const unitPrice = parseMoneyMinorString('12345');
  const oneAndHalf = parseQuantityString('1.5');
  assert.equal(multiplyMoneyMinorByQuantity(unitPrice, oneAndHalf, 'half-up').units, 18518n);
  assert.equal(multiplyMoneyMinorByQuantity(unitPrice, parseQuantityString('2'), 'half-up').units, 24690n);
  assert.throws(() => multiplyMoneyMinorByQuantity(unitPrice, oneAndHalf, undefined as never), /rounding/);

  const percent = parsePercentString('33.333333');
  assert.equal(applyPercentToMoneyMinor(unitPrice, percent, 'half-up').units, 4115n);
  assert.equal(applyPercentToMoneyMinor(unitPrice, parsePercentString('10'), 'half-up').units, 1235n);
});

test('signed half-up boundaries round symmetrically away from zero', () => {
  assert.equal(
    multiplyMoneyMinorByQuantity(parseMoneyMinorString('-1'), parseQuantityString('0.5'), 'half-up').units,
    -1n,
  );
  assert.equal(
    multiplyMoneyMinorByQuantity(parseMoneyMinorString('1'), parseQuantityString('0.5'), 'half-up').units,
    1n,
  );
  assert.equal(
    applyPercentToMoneyMinor(parseMoneyMinorString('-1'), parsePercentString('50'), 'half-up').units,
    -1n,
  );
  assert.equal(
    applyPercentToMoneyMinor(parseMoneyMinorString('1'), parsePercentString('50'), 'half-up').units,
    1n,
  );
});

test('legacy scale-0 money conversion is explicit versioned and non-lossy', () => {
  const legacy = legacyScale0MoneyV1(12000);
  assert.equal(legacy.representationVersion, LEGACY_SCALE0_MONEY_CONTRACT_VERSION);
  assert.equal(legacy.units, 12000n);

  const converted = convertLegacyScale0MoneyV1ToMinor(legacy);
  assert.equal(converted.kind, 'money_minor');
  assert.equal(converted.units, 1200000n);

  assert.equal(legacyScale0MoneyV1('12000').units, 12000n);
  assert.equal(legacyScale0MoneyV1(12000n).units, 12000n);
  assert.equal(moneyMinorToLegacyScale0MoneyV1(converted).units, 12000n);

  for (const input of [12000.5, Number.NaN, Number.POSITIVE_INFINITY, 9007199254740993, '1e3', '12000.5', null]) {
    assert.throws(() => legacyScale0MoneyV1(input));
  }
  assert.throws(() => moneyMinorToLegacyScale0MoneyV1(parseMoneyMinorString('1200001')), /whole-rupiah/);
  assert.throws(
    () => convertLegacyScale0MoneyV1ToMinor({ ...legacy, representationVersion: 'unversioned' } as never),
    /version/,
  );
});

function legacyScale0ToMoneyMinor(input: unknown) {
  return convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(input));
}

test('transitional exact and legacy fields must agree when both are present', () => {
  const consistent = resolveTransitionalExactField({
    field: 'discountMinor',
    exact: '1200000',
    legacy: 12000,
    parseExact: parseMoneyMinorString,
    convertLegacy: legacyScale0ToMoneyMinor,
    required: true,
  });
  assert.ok(consistent);
  assert.equal(consistent.source, 'exact+legacy');
  assert.equal(consistent.value.units, 1200000n);

  const exactOnly = resolveTransitionalExactField({
    field: 'discountMinor',
    exact: '1200000',
    parseExact: parseMoneyMinorString,
    convertLegacy: legacyScale0ToMoneyMinor,
    required: true,
  });
  assert.ok(exactOnly);
  assert.equal(exactOnly.source, 'exact');

  const legacyOnly = resolveTransitionalExactField({
    field: 'discountMinor',
    legacy: 12000,
    parseExact: parseMoneyMinorString,
    convertLegacy: legacyScale0ToMoneyMinor,
    required: true,
  });
  assert.ok(legacyOnly);
  assert.equal(legacyOnly.source, 'legacy');

  assert.throws(() => resolveTransitionalExactField({
    field: 'discountMinor',
    exact: '1200001',
    legacy: 12000,
    parseExact: parseMoneyMinorString,
    convertLegacy: legacyScale0ToMoneyMinor,
  }), /conflict/);
  assert.throws(() => resolveTransitionalExactField({
    field: 'discountMinor',
    parseExact: parseMoneyMinorString,
    convertLegacy: legacyScale0ToMoneyMinor,
    required: true,
  }), /missing/);
  assert.equal(resolveTransitionalExactField({
    field: 'discountMinor',
    parseExact: parseMoneyMinorString,
    convertLegacy: legacyScale0ToMoneyMinor,
  }), undefined);
});

test('canonical serialization is stable for canonical-equivalent inputs and hash-sensitive to material changes', () => {
  const qtyFromTrailingZeros = parseQuantityString('1.200000');
  const qtyCanonical = parseQuantityString('1.2');
  assert.equal(serializeExactValue(qtyFromTrailingZeros), '1.2');
  assert.equal(serializeExactValue(qtyCanonical), '1.2');
  assert.equal(serializeExactValue(parseMoneyMinorString('1200000')), '1200000');
  assert.equal(serializeExactValue(parsePercentString('10.500000')), '10.5');

  const basePayload = {
    quantityValue: serializeExactValue(qtyFromTrailingZeros),
    moneyMinorValue: serializeExactValue(parseMoneyMinorString('1200000')),
    percentValue: serializeExactValue(parsePercentString('10.5')),
  };
  const equivalentPayload = {
    quantityValue: serializeExactValue(qtyCanonical),
    moneyMinorValue: serializeExactValue(parseMoneyMinorString('1200000')),
    percentValue: serializeExactValue(parsePercentString('10.50')),
  };
  assert.equal(canonicalPayloadHash(basePayload), canonicalPayloadHash(equivalentPayload));

  const materialChange = { ...basePayload, quantityValue: serializeExactValue(parseQuantityString('1.200001')) };
  assert.notEqual(canonicalPayloadHash(basePayload), canonicalPayloadHash(materialChange));
  assert.throws(() => canonicalPayloadHash({ qty: qtyCanonical }), /serializable/);
});

type ExactValuesFixture = {
  readonly version: string;
  readonly decimalStrings: {
    readonly valid: readonly {
      readonly kind: 'quantity' | 'percent' | 'money_major' | 'money_minor';
      readonly input: string;
      readonly units: string;
      readonly canonical: string;
    }[];
    readonly invalid: readonly string[];
    readonly invalidByKind: {
      readonly quantity: readonly string[];
      readonly percent: readonly string[];
      readonly money_major: readonly string[];
      readonly money_minor: readonly string[];
    };
  };
  readonly arithmetic: {
    readonly additions: readonly {
      readonly kind: 'money_minor' | 'quantity';
      readonly left: string;
      readonly right: string;
      readonly result: string;
    }[];
    readonly moneyQuantityProducts: readonly {
      readonly moneyMinor: string;
      readonly quantity: string;
      readonly resultMinor: string;
    }[];
    readonly percentApplications: readonly {
      readonly moneyMinor: string;
      readonly percent: string;
      readonly resultMinor: string;
    }[];
    readonly comparisons: readonly {
      readonly kind: 'money_minor' | 'quantity';
      readonly left: string;
      readonly right: string;
      readonly result: -1 | 0 | 1;
    }[];
  };
  readonly legacyScale0Conversions: readonly {
    readonly input: string;
    readonly minorUnits: string;
  }[];
  readonly conflictingPairs: readonly {
    readonly exact: string;
    readonly legacy: number;
  }[];
  readonly scaleMismatches: readonly {
    readonly kind: 'money_minor' | 'quantity' | 'percent';
    readonly scale: number;
    readonly units: string;
  }[];
  readonly transitionalAgreementPairs: readonly {
    readonly exact: string;
    readonly legacy: number;
    readonly minorUnits: string;
    readonly source: string;
  }[];
  readonly malformedVersionedObjects: readonly {
    readonly description: string;
    readonly shape: {
      readonly kind?: string;
      readonly scale?: number;
      readonly unitsType?: 'bigint' | 'number' | 'string';
      readonly units?: string;
      readonly representationVersion?: string | null;
      readonly asArray?: boolean;
    } | null;
  }[];
  readonly sqliteInt64: {
    readonly accepted: readonly string[];
    readonly rejected: readonly string[];
  };
  readonly hashStability: {
    readonly canonicalEquivalentGroups: readonly {
      readonly kind: 'quantity' | 'percent' | 'money_major';
      readonly inputs: readonly string[];
      readonly canonical?: string;
      readonly canonicalMinor?: string;
      readonly sha256: string;
    }[];
    readonly materialDifferencePairs: readonly {
      readonly kind: 'quantity' | 'percent' | 'money_major';
      readonly left: string;
      readonly right: string;
      readonly leftSha256: string;
      readonly rightSha256: string;
    }[];
  };
  readonly canonicalPayload: {
    readonly json: string;
    readonly sha256: string;
  };
};

const exactValuesFixture = JSON.parse(
  readFileSync(new URL('./fixtures/exact-values-v1.json', import.meta.url), 'utf8'),
) as ExactValuesFixture;

test('canonical fixture vectors pin decimal parsing and serialization', () => {
  assert.equal(exactValuesFixture.version, 'exact-values-fixtures-v1');
  for (const vector of exactValuesFixture.decimalStrings.valid) {
    if (vector.kind === 'quantity') {
      const value = parseQuantityString(vector.input);
      assert.equal(value.units, BigInt(vector.units), vector.input);
      assert.equal(formatQuantityString(value), vector.canonical, vector.input);
      assert.equal(serializeExactValue(value), vector.canonical, vector.input);
    } else if (vector.kind === 'percent') {
      const value = parsePercentString(vector.input);
      assert.equal(value.units, BigInt(vector.units), vector.input);
      assert.equal(formatPercentString(value), vector.canonical, vector.input);
      assert.equal(serializeExactValue(value), vector.canonical, vector.input);
    } else if (vector.kind === 'money_major') {
      const value = parseMoneyMajorDecimalString(vector.input);
      assert.equal(value.units, BigInt(vector.units), vector.input);
      assert.equal(formatMoneyMajorDecimalString(value), vector.canonical, vector.input);
    } else {
      const value = parseMoneyMinorString(vector.input);
      assert.equal(value.units, BigInt(vector.units), vector.input);
      assert.equal(formatMoneyMinorString(value), vector.canonical, vector.input);
      assert.equal(serializeExactValue(value), vector.canonical, vector.input);
    }
  }
  for (const input of exactValuesFixture.decimalStrings.invalid) {
    assert.throws(() => parseQuantityString(input));
    assert.throws(() => parsePercentString(input));
    assert.throws(() => parseMoneyMajorDecimalString(input));
  }
});

test('canonical fixture vectors pin exact arithmetic and explicit rounding', () => {
  for (const vector of exactValuesFixture.arithmetic.additions) {
    if (vector.kind === 'money_minor') {
      assert.equal(
        addExactValues(parseMoneyMinorString(vector.left), parseMoneyMinorString(vector.right)).units,
        BigInt(vector.result),
      );
    } else {
      assert.equal(
        addExactValues(parseQuantityString(vector.left), parseQuantityString(vector.right)).units,
        BigInt(vector.result),
      );
    }
  }
  for (const vector of exactValuesFixture.arithmetic.moneyQuantityProducts) {
    assert.equal(
      multiplyMoneyMinorByQuantity(parseMoneyMinorString(vector.moneyMinor), parseQuantityString(vector.quantity), 'half-up').units,
      BigInt(vector.resultMinor),
    );
  }
  for (const vector of exactValuesFixture.arithmetic.percentApplications) {
    assert.equal(
      applyPercentToMoneyMinor(parseMoneyMinorString(vector.moneyMinor), parsePercentString(vector.percent), 'half-up').units,
      BigInt(vector.resultMinor),
    );
  }

  for (const vector of exactValuesFixture.arithmetic.comparisons) {
    if (vector.kind === 'money_minor') {
      assert.equal(
        compareExactValues(parseMoneyMinorString(vector.left), parseMoneyMinorString(vector.right)),
        vector.result,
      );
    } else {
      assert.equal(
        compareExactValues(parseQuantityString(vector.left), parseQuantityString(vector.right)),
        vector.result,
      );
    }
  }
});

test('canonical fixture vectors pin legacy conversion and conflicting-pair rejection', () => {
  for (const vector of exactValuesFixture.legacyScale0Conversions) {
    assert.equal(
      convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(vector.input)).units,
      BigInt(vector.minorUnits),
    );
  }
  for (const vector of exactValuesFixture.conflictingPairs) {
    assert.throws(() => resolveTransitionalExactField({
      field: 'fixtureAmountMinor',
      exact: vector.exact,
      legacy: vector.legacy,
      parseExact: parseMoneyMinorString,
      convertLegacy: legacyScale0ToMoneyMinor,
    }), /conflict/);
  }
});

test('semantic constructors reconstitute exact values from bigint scaled units', () => {
  assert.equal(serializeExactValue(moneyMinorFromUnits(1200000n)), '1200000');
  assert.equal(serializeExactValue(quantityFromUnits(1230000n)), '1.23');
  assert.equal(serializeExactValue(percentFromUnits(33333333n)), '33.333333');

  for (const input of [1, 1.5, '1200000', Number.NaN, null]) {
    assert.throws(() => moneyMinorFromUnits(input as never));
    assert.throws(() => quantityFromUnits(input as never));
    assert.throws(() => percentFromUnits(input as never));
  }
});

test('canonical fixture vectors pin hash stability and scale-mismatch rejection', () => {
  const payload = {
    quantityValue: '1.2',
    moneyMinorValue: '1200000',
    percentValue: '10.5',
  };
  assert.equal(canonicalJson(payload), exactValuesFixture.canonicalPayload.json);
  assert.equal(canonicalPayloadHash(payload), exactValuesFixture.canonicalPayload.sha256);

  for (const vector of exactValuesFixture.scaleMismatches) {
    const forged = {
      kind: vector.kind,
      scale: vector.scale,
      units: BigInt(vector.units),
      representationVersion: EXACT_NUMERIC_CONTRACT_VERSION,
    };
    assert.throws(() => serializeExactValue(forged as never), /scale mismatch/);
  }
});

test('ExactDecimal conversion is explicit normalized and scale-rejecting', () => {
  const quantity = quantityFromExactDecimal(parseExactDecimal('1.230000'));
  assert.equal(quantity.units, 1230000n);
  assert.deepEqual(exactDecimalFromExactValue(quantity), { coefficient: 123n, scale: 2 });

  const money = moneyMinorFromExactDecimal(parseExactDecimal('123.45'));
  assert.equal(money.units, 12345n);
  assert.deepEqual(exactDecimalFromExactValue(money), { coefficient: 12345n, scale: 2 });

  const percent = percentFromExactDecimal(parseExactDecimal('33.333333'));
  assert.equal(percent.units, 33333333n);
  assert.deepEqual(exactDecimalFromExactValue(percent), { coefficient: 33333333n, scale: 6 });

  assert.throws(() => quantityFromExactDecimal(parseExactDecimal('0.0000001')), /scale 6/);
  assert.throws(() => moneyMinorFromExactDecimal(parseExactDecimal('0.005')), /scale 2/);
  assert.throws(() => percentFromExactDecimal({ coefficient: 1.5, scale: 1 } as never), /coefficient/);
});

test('canonical fixture vectors pin per-kind invalid grammar and over-scale rejection', () => {
  for (const input of exactValuesFixture.decimalStrings.invalidByKind.quantity) {
    assert.throws(() => parseQuantityString(input), `quantity ${JSON.stringify(input)}`);
  }
  for (const input of exactValuesFixture.decimalStrings.invalidByKind.percent) {
    assert.throws(() => parsePercentString(input), `percent ${JSON.stringify(input)}`);
  }
  for (const input of exactValuesFixture.decimalStrings.invalidByKind.money_major) {
    assert.throws(() => parseMoneyMajorDecimalString(input), `money_major ${JSON.stringify(input)}`);
  }
  for (const input of exactValuesFixture.decimalStrings.invalidByKind.money_minor) {
    assert.throws(() => parseMoneyMinorString(input), `money_minor ${JSON.stringify(input)}`);
  }
});

test('over-scale digits are rejected even when every excess digit is zero', () => {
  for (const input of ['1.0000000', '0.0000000', '2.5000000']) {
    assert.throws(() => parseQuantityString(input), /scale 6/, input);
    assert.throws(() => parsePercentString(input), /scale 6/, input);
  }
  for (const input of ['1.000', '100.000', '0.010']) {
    assert.throws(() => parseMoneyMajorDecimalString(input), /scale 2/, input);
  }
  assert.equal(parseQuantityString('1.000000').units, 1000000n);
  assert.equal(parseQuantityString('1.00000').units, 1000000n);
  assert.equal(parseMoneyMajorDecimalString('1.00').units, 100n);
});

test('canonical fixture vectors pin transitional exact+legacy agreement resolution', () => {
  for (const vector of exactValuesFixture.transitionalAgreementPairs) {
    const resolved = resolveTransitionalExactField({
      field: 'fixtureAmountMinor',
      exact: vector.exact,
      legacy: vector.legacy,
      parseExact: parseMoneyMinorString,
      convertLegacy: legacyScale0ToMoneyMinor,
      required: true,
    });
    assert.ok(resolved);
    assert.equal(resolved.source, vector.source);
    assert.equal(resolved.value.units, BigInt(vector.minorUnits));
  }
});

test('malformed versioned exact objects fail closed at the semantic boundary', () => {
  for (const vector of exactValuesFixture.malformedVersionedObjects) {
    let candidate: unknown;
    if (vector.shape === null) {
      candidate = null;
    } else {
      const units: unknown = vector.shape.unitsType === 'bigint'
        ? BigInt(vector.shape.units ?? '0')
        : vector.shape.unitsType === 'number'
          ? Number(vector.shape.units ?? '0')
          : vector.shape.units ?? '0';
      const obj: Record<string, unknown> = {
        kind: vector.shape.kind,
        scale: vector.shape.scale,
        units,
      };
      if (vector.shape.representationVersion !== null) obj.representationVersion = vector.shape.representationVersion;
      candidate = vector.shape.asArray === true ? [obj] : obj;
    }
    assert.throws(() => serializeExactValue(candidate as never), vector.description);
  }
});

test('sqlite int64 write guard accepts in-range bigints and fails closed outside', () => {
  for (const input of exactValuesFixture.sqliteInt64.accepted) {
    const units = BigInt(input);
    assert.equal(assertSqliteInt64Range(units, 'fixture'), units, input);
    assert.equal(assertSqliteInt64Range(parseMoneyMinorString(input).units, 'fixture'), units, input);
  }
  for (const input of exactValuesFixture.sqliteInt64.rejected) {
    const units = BigInt(input);
    assert.throws(() => assertSqliteInt64Range(units, 'fixture'), /int64/, input);
    assert.throws(() => assertSqliteInt64Range(parseMoneyMinorString(input).units, 'fixture'), /int64/, input);
  }
  assert.throws(() => assertSqliteInt64Range(1200000 as never, 'fixture'));
  assert.throws(() => assertSqliteInt64Range('1200000' as never, 'fixture'));
});

function hashPayloadForExactInput(kind: 'quantity' | 'percent' | 'money_major', input: string): { serialized: string; sha256: string } {
  const value = kind === 'quantity'
    ? parseQuantityString(input)
    : kind === 'percent'
      ? parsePercentString(input)
      : parseMoneyMajorDecimalString(input);
  const serialized = serializeExactValue(value);
  return { serialized, sha256: canonicalPayloadHash({ value: serialized }) };
}

test('canonical fixture vectors pin payload hash stability for canonical-equivalent exact strings', () => {
  for (const group of exactValuesFixture.hashStability.canonicalEquivalentGroups) {
    const expectedCanonical = group.canonical ?? group.canonicalMinor;
    assert.ok(expectedCanonical !== undefined);
    for (const input of group.inputs) {
      const { serialized, sha256 } = hashPayloadForExactInput(group.kind, input);
      assert.equal(serialized, expectedCanonical, `${group.kind} ${input} canonicalizes`);
      assert.equal(sha256, group.sha256, `${group.kind} ${input} hash stable`);
    }
  }
});

test('canonical fixture vectors pin payload hash changes for material exact differences', () => {
  for (const pair of exactValuesFixture.hashStability.materialDifferencePairs) {
    const left = hashPayloadForExactInput(pair.kind, pair.left);
    const right = hashPayloadForExactInput(pair.kind, pair.right);
    assert.equal(left.sha256, pair.leftSha256, `${pair.kind} left hash pinned`);
    assert.equal(right.sha256, pair.rightSha256, `${pair.kind} right hash pinned`);
    assert.notEqual(left.sha256, right.sha256, `${pair.kind} material difference changes hash`);
  }
});

test('raw non-canonical wire strings hash differently than their canonical serialization', () => {
  const rawPayload = { value: '1.200000' };
  const canonicalPayload = { value: serializeExactValue(parseQuantityString('1.200000')) };
  assert.equal(canonicalPayload.value, '1.2');
  assert.notEqual(canonicalPayloadHash(rawPayload), canonicalPayloadHash(canonicalPayload));
});
