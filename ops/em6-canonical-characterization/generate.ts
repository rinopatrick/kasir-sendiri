import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import { sha256Canonical } from '../../src/db/exact-money-conversion.ts';
import {
  buildExactMoneyDirtyFloatNoiseFixture,
  buildExactMoneyPreMigrationFixture,
} from '../../tests/helpers/exact-money-pre-migration-fixture.ts';
import {
  captureEm6SmallFixtureBaseline,
  EM6_CHARACTERIZATION_CLOCK_ISO,
} from './em6-small-fixture-harness.ts';

type EncodedValue =
  | { kind: 'null' }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'string'; value: string }
  | { kind: 'number'; text: string }
  | { kind: 'bigint'; decimal: string }
  | { kind: 'undefined' }
  | { kind: 'array'; items: EncodedValue[] }
  | { kind: 'sparseArray'; length: number; items: Array<{ index: number; value: EncodedValue }> }
  | { kind: 'object'; entries: Array<{ key: string; value: EncodedValue }> };

interface VectorCase {
  readonly id: string;
  readonly category: string;
  readonly description: string;
  readonly input: unknown;
  readonly expectedErrorMessage?: string;
}

function canonicalizeLegacy(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value) as string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('report numeric value must be finite');
    return JSON.stringify(value) as string;
  }
  if (typeof value === 'bigint') return JSON.stringify(value.toString(10)) as string;
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalizeLegacy(entry)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalizeLegacy(entry)}`).join(',')}}`;
  }
  throw new Error('report value is not deterministically serializable');
}

function encodeValue(value: unknown): EncodedValue {
  if (value === null) return { kind: 'null' };
  if (typeof value === 'boolean') return { kind: 'boolean', value };
  if (typeof value === 'string') return { kind: 'string', value };
  if (typeof value === 'number') return { kind: 'number', text: Object.is(value, -0) ? '-0' : String(value) };
  if (typeof value === 'bigint') return { kind: 'bigint', decimal: value.toString(10) };
  if (value === undefined) return { kind: 'undefined' };
  if (Array.isArray(value)) {
    let sparse = false;
    const sparseItems: Array<{ index: number; value: EncodedValue }> = [];
    for (let index = 0; index < value.length; index += 1) {
      if (Object.hasOwn(value, index)) sparseItems.push({ index, value: encodeValue(value[index]) });
      else sparse = true;
    }
    if (sparse) return { kind: 'sparseArray', length: value.length, items: sparseItems };
    return { kind: 'array', items: value.map((entry) => encodeValue(entry)) };
  }
  if (typeof value === 'object') {
    return {
      kind: 'object',
      entries: Object.entries(value as Record<string, unknown>).map(([key, entry]) => ({ key, value: encodeValue(entry) })),
    };
  }
  throw new Error(`cannot encode ${typeof value} in tagged golden-vector input`);
}

function sparseArray(length: number, entries: Record<number, unknown> = {}): unknown[] {
  const output = new Array(length) as unknown[];
  for (const [index, value] of Object.entries(entries)) output[Number(index)] = value;
  return output;
}

const loneHigh = String.fromCharCode(0xd800);
const loneLow = String.fromCharCode(0xdfff);
const grinning = String.fromCodePoint(0x1f600);
const privateUseE000 = String.fromCharCode(0xe000);
const bmpFFFF = String.fromCharCode(0xffff);
const nul = String.fromCharCode(0x0000);
const unitControl = String.fromCharCode(0x001f);
const newline = String.fromCharCode(0x000a);
const tab = String.fromCharCode(0x0009);
const quote = String.fromCharCode(0x0022);
const backslash = String.fromCharCode(0x005c);
const lineSeparators = String.fromCharCode(0x2028, 0x2029);
const unicodeText = `${String.fromCharCode(0x00e9, 0x6c34)}${grinning}`;
const utf16KeyOrderInput = {
  [bmpFFFF]: 1,
  [privateUseE000]: 2,
  [grinning]: 3,
  z: 4,
  a: 5,
  [loneHigh]: 6,
};
const unicodeKeyInput = {
  [nul]: 'nul-key',
  [`line${newline}key`]: 'newline-key',
  [loneLow]: 'lone-low-key',
  [unicodeText]: 'unicode-text-key',
  [quote]: 'quote-key',
  [backslash]: 'backslash-key',
};

const vectorCases: readonly VectorCase[] = [
  {
    id: 'key-order-utf16-code-units',
    category: 'key-ordering-utf16',
    description: 'Astral and BMP keys sort by UTF-16 code units, not Unicode scalar values; a lone high surrogate is escaped while valid non-ASCII keys remain raw UTF-8.',
    input: utf16KeyOrderInput,
  },
  {
    id: 'key-order-numeric-like-lexicographic',
    category: 'key-ordering-utf16',
    description: 'Integer-like object keys are finally emitted in lexicographic string order, so 10 sorts between 1 and 2.',
    input: { '2': 2, '10': 10, '1': 1, a: 5, A: 4 },
  },
  {
    id: 'unicode-string-escaping-exact',
    category: 'unicode-escaping',
    description: 'String values use JSON.stringify exactly: control characters and lone surrogates are escaped, printable non-ASCII and U+2028/U+2029 remain raw UTF-8.',
    input: {
      control: `${nul}${unitControl}`,
      newlineTab: `${newline}${tab}`,
      quoteBackslash: `${quote}${backslash}`,
      nonAscii: unicodeText,
      lineSeparator: lineSeparators,
      loneHighSurrogate: loneHigh,
      loneLowSurrogate: loneLow,
      validPair: grinning,
      otherControls: `${String.fromCharCode(0x0008, 0x000c, 0x000d)}`,
    },
  },
  {
    id: 'unicode-key-escaping-exact',
    category: 'unicode-escaping',
    description: 'Object keys use the same JSON string escaping rules as string values before the colon separator.',
    input: unicodeKeyInput,
  },
  {
    id: 'bigint-decimal-strings',
    category: 'bigint-decimal-string',
    description: 'Bigints are emitted as JSON strings containing their base-10 representation, including negative and beyond-int64 magnitudes.',
    input: {
      zero: 0n,
      positive: 9007199254740993n,
      negative: -42n,
      huge: 1234567890123456789012345678901234567890n,
    },
  },
  {
    id: 'bigint-root-negative',
    category: 'bigint-decimal-string',
    description: 'A root bigint is a decimal JSON string, not a JSON number.',
    input: -90071992547409934567n,
  },
  {
    id: 'finite-number-shortest-round-trip',
    category: 'finite-number-serialization',
    description: 'Finite numbers use JSON.stringify shortest-round-trip formatting, including exponent thresholds and subnormals.',
    input: {
      integer: 42,
      fraction: 0.30000000000000004,
      smallFixed: 0.000001,
      smallExponent: 1e-7,
      largeExponent: 1e21,
      maxSafeInteger: 9007199254740991,
      maxDouble: 1.7976931348623157e308,
      minSubnormal: 5e-324,
    },
  },
  {
    id: 'finite-number-negative-zero',
    category: 'finite-number-serialization',
    description: 'Negative zero serializes as positive zero because JSON.stringify(-0) is 0.',
    input: { negativeZero: -0, positiveZero: 0 },
  },
  {
    id: 'undefined-property-explicit-omitted',
    category: 'undefined-omission',
    description: 'An own enumerable object property whose value is undefined is omitted before key sorting and emission.',
    input: { present: 1, omitted: undefined },
  },
  {
    id: 'sparse-object-absent-property-equivalent',
    category: 'undefined-omission',
    description: 'The equivalent sparse object simply lacks the property; it must have the same canonical bytes as the explicit-undefined shape.',
    input: { present: 1 },
  },
  {
    id: 'nested-arrays-objects-key-order',
    category: 'nested-structure',
    description: 'Arrays preserve input order while objects sort keys independently at every nesting level.',
    input: {
      z: [{ b: 2, a: 1 }, [{ d: 4, c: 3 }]],
      a: { z: 1, y: { x: 2 } },
    },
  },
  {
    id: 'nested-empty-containers',
    category: 'nested-structure',
    description: 'Empty arrays and objects emit their exact empty punctuation inside parents.',
    input: { emptyObject: {}, emptyArray: [], nested: [{}, []] },
  },
  {
    id: 'array-order-preserved-not-sorted',
    category: 'nested-structure',
    description: 'Array entries are never key-sorted even when their contents are objects.',
    input: [3, 1, 2, { z: 0, a: 0 }],
  },
  {
    id: 'sparse-cross-evidence-sale-split',
    category: 'sparse-object',
    description: 'The current EM-6 sale exact-split cross-evidence rejection object omits normal cleansing-row fields instead of serializing them as null.',
    input: {
      table: 'sale_documents',
      column: 'exact_split',
      rowId: 'sale-ref-1',
      outcome: 'rejected',
      sourceValue: null,
      exactOutput: null,
      rejectionReason: 'existing exact split facts are partially present rather than one complete fact set',
      proposedOwnerAction: 'manual_correction_required',
    },
  },
  {
    id: 'sparse-cross-evidence-payment-conflict',
    category: 'sparse-object',
    description: 'The current EM-6 payment cross-evidence rejection object is also sparse and canonicalizes only its present keys.',
    input: {
      table: 'payment_allocations',
      column: 'amount',
      rowId: '7',
      outcome: 'rejected',
      sourceValue: '12500',
      exactOutput: '1250000',
      rejectionReason: 'fraud exact payment evidence conflicts with legacy allocation conversion',
      proposedOwnerAction: 'manual_correction_required',
    },
  },
  {
    id: 'null-is-preserved-not-absence',
    category: 'sparse-object',
    description: 'null is an explicit JSON value and is not treated like an absent or undefined property.',
    input: { presentNull: null, omittedUndefined: undefined },
  },
  {
    id: 'sparse-array-one-hole-invalid-empty-array',
    category: 'sparse-array',
    description: 'A one-element hole produces canonical bytes identical to an empty array because Array.prototype.map preserves the hole and join emits nothing.',
    input: sparseArray(1),
  },
  {
    id: 'sparse-array-two-holes-invalid-json',
    category: 'sparse-array',
    description: 'Two holes produce the invalid JSON byte sequence [,]; this surprising behavior is part of the current implementation contract.',
    input: sparseArray(2),
  },
  {
    id: 'sparse-array-hole-null-hole-invalid-json',
    category: 'sparse-array',
    description: 'A hole/null/hole sparse array emits [,null,], demonstrating that holes become empty join segments rather than null or undefined errors.',
    input: sparseArray(3, { 1: null }),
  },
  {
    id: 'scalar-null-booleans',
    category: 'nested-structure',
    description: 'null and boolean scalars use literal JSON tokens.',
    input: { nullValue: null, trueValue: true, falseValue: false },
  },
  {
    id: 'root-unicode-string',
    category: 'unicode-escaping',
    description: 'A root string is JSON-stringified without any object wrapper.',
    input: unicodeText,
  },
  {
    id: 'error-number-nan',
    category: 'error-handling',
    description: 'NaN is rejected before hashing with the exact finite-number error.',
    input: Number.NaN,
    expectedErrorMessage: 'report numeric value must be finite',
  },
  {
    id: 'error-number-positive-infinity',
    category: 'error-handling',
    description: 'Positive infinity is rejected before hashing with the exact finite-number error.',
    input: Number.POSITIVE_INFINITY,
    expectedErrorMessage: 'report numeric value must be finite',
  },
  {
    id: 'error-number-negative-infinity',
    category: 'error-handling',
    description: 'Negative infinity is rejected before hashing with the exact finite-number error.',
    input: Number.NEGATIVE_INFINITY,
    expectedErrorMessage: 'report numeric value must be finite',
  },
  {
    id: 'error-root-undefined',
    category: 'error-handling',
    description: 'A root undefined value is not omitted; it throws the deterministic-serializability error.',
    input: undefined,
    expectedErrorMessage: 'report value is not deterministically serializable',
  },
  {
    id: 'error-array-explicit-undefined',
    category: 'error-handling',
    description: 'An explicit undefined array entry throws rather than becoming null; this differs from sparse array holes.',
    input: [undefined],
    expectedErrorMessage: 'report value is not deterministically serializable',
  },
];

function sha256Utf8(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function captureError(run: () => unknown): Error | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

function requireError(run: () => unknown, label: string): Error {
  const error = captureError(run);
  if (error === undefined) throw new Error(`${label} did not throw`);
  return error;
}

function buildVector(vectorCase: VectorCase): Record<string, unknown> {
  const encodedInput = encodeValue(vectorCase.input);
  if (vectorCase.expectedErrorMessage !== undefined) {
    const oracleError = requireError(() => canonicalizeLegacy(vectorCase.input), `${vectorCase.id} oracle`);
    const productionError = requireError(() => sha256Canonical(vectorCase.input), `${vectorCase.id} production`);
    if (oracleError.message !== vectorCase.expectedErrorMessage || productionError.message !== vectorCase.expectedErrorMessage) {
      throw new Error(`${vectorCase.id} error behavior mismatch: oracle=${oracleError.message} production=${productionError.message}`);
    }
    return {
      id: vectorCase.id,
      category: vectorCase.category,
      description: vectorCase.description,
      input: encodedInput,
      error: { name: productionError.name, message: productionError.message },
    };
  }

  const oracleError = captureError(() => canonicalizeLegacy(vectorCase.input));
  if (oracleError !== undefined) throw new Error(`${vectorCase.id} oracle unexpectedly threw: ${oracleError.message}`);
  const productionError = captureError(() => sha256Canonical(vectorCase.input));
  if (productionError !== undefined) throw new Error(`${vectorCase.id} production unexpectedly threw: ${productionError.message}`);

  const canonicalJson = canonicalizeLegacy(vectorCase.input);
  const canonicalBytes = Buffer.from(canonicalJson, 'utf8');
  const sha256 = sha256Utf8(canonicalJson);
  const observed = sha256Canonical(vectorCase.input);
  if (observed !== sha256) {
    throw new Error(`${vectorCase.id} production digest ${observed} diverged from oracle digest ${sha256}`);
  }
  return {
    id: vectorCase.id,
    category: vectorCase.category,
    description: vectorCase.description,
    input: encodedInput,
    canonicalJson,
    canonicalUtf8Hex: canonicalBytes.toString('hex'),
    canonicalUtf8Bytes: canonicalBytes.length,
    sha256,
  };
}

function gitHead(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function writeJsonArtifact(filename: string, value: unknown): void {
  writeFileSync(new URL(`./${filename}`, import.meta.url), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

const PINNED_FIXTURE_DEFINITIONS = [
  ['success', 'em6-pre-migration-clean.sqlite.gz', 'buildExactMoneyPreMigrationFixture', buildExactMoneyPreMigrationFixture],
  ['conversionFailure', 'em6-pre-migration-dirty-float-noise.sqlite.gz', 'buildExactMoneyDirtyFloatNoiseFixture', buildExactMoneyDirtyFloatNoiseFixture],
] as const;

function fixtureMetadata(filename: string, builderName: string, compressed: Uint8Array): Record<string, unknown> {
  const uncompressed = gunzipSync(compressed);
  return {
    path: `fixtures/${filename}`,
    builder: builderName,
    uncompressedSha256: createHash('sha256').update(uncompressed).digest('hex'),
    uncompressedBytes: uncompressed.length,
    compressedSha256: createHash('sha256').update(compressed).digest('hex'),
    compressedBytes: compressed.length,
    compression: 'gzip level 9, gzip header mtime 0 as emitted by node:zlib on this runtime',
  };
}

function readPinnedFixtureArtifacts(): Record<string, unknown> {
  const artifacts: Record<string, unknown> = {};
  for (const [key, filename, builderName] of PINNED_FIXTURE_DEFINITIONS) {
    const compressed = readFileSync(new URL(`./fixtures/${filename}`, import.meta.url));
    artifacts[key] = fixtureMetadata(filename, builderName, compressed);
  }
  return artifacts;
}

function writePinnedFixtureArtifacts(): Record<string, unknown> {
  mkdirSync(new URL('./fixtures/', import.meta.url), { recursive: true });
  const artifacts: Record<string, unknown> = {};
  for (const [key, filename, builderName, buildFixture] of PINNED_FIXTURE_DEFINITIONS) {
    const db = new DatabaseSync(':memory:');
    let uncompressed: Uint8Array;
    try {
      buildFixture(db);
      uncompressed = db.serialize();
    } finally {
      db.close();
    }
    const compressed = gzipSync(uncompressed, { level: 9 });
    writeFileSync(new URL(`./fixtures/${filename}`, import.meta.url), compressed);
    artifacts[key] = fixtureMetadata(filename, builderName, compressed);
  }
  return artifacts;
}

const fixtureArtifacts = process.argv.includes('--refresh-fixtures')
  ? writePinnedFixtureArtifacts()
  : readPinnedFixtureArtifacts();
const vectors = vectorCases.map(buildVector);
writeJsonArtifact('canonical-golden-vectors.json', {
  formatVersion: 1,
  artifact: 'em6-canonical-golden-vectors',
  algorithm: 'em6-legacy-canonical-json-sha256-v1',
  generatedAt: new Date().toISOString(),
  nodeVersion: process.version,
  implementationHeadAtGeneration: gitHead(),
  observationSeam: 'sha256Canonical; stableReportJson is module-private, so byte-exactness is proven by digest equality against independently recorded canonical UTF-8 bytes',
  inputEncoding: {
    format: 'tagged-json-v1',
    numberText: 'numbers are decoded with Number(text); -0 is preserved as the text "-0"',
    bigintDecimal: 'bigints are decoded with BigInt(decimal)',
    sparseArray: 'sparse arrays are reconstructed as new Array(length) and only listed indices are assigned',
    objectEntries: 'objects are reconstructed by assigning every listed key in entries order; absence is significant',
  },
  vectors,
});

writeJsonArtifact('em6-small-fixture-digest-baseline.json', {
  formatVersion: 1,
  artifact: 'em6-small-fixture-digest-baseline',
  algorithm: 'em6-legacy-canonical-json-sha256-v1',
  generatedAt: new Date().toISOString(),
  nodeVersion: process.version,
  implementationHeadAtGeneration: gitHead(),
  deterministicClockIso: EM6_CHARACTERIZATION_CLOCK_ISO,
  generationCommand: 'node ops/em6-canonical-characterization/generate.ts',
  fixtureArtifacts,
  baseline: captureEm6SmallFixtureBaseline(),
});

console.log(`wrote ${vectors.length} canonical golden vectors and EM-6 small-fixture digest baseline`);
