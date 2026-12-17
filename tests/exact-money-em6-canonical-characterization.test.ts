import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sha256Canonical } from '../src/db/exact-money-conversion.ts';
import { captureEm6SmallFixtureBaseline } from '../ops/em6-canonical-characterization/em6-small-fixture-harness.ts';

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

interface CanonicalVector {
  readonly id: string;
  readonly category: string;
  readonly description: string;
  readonly input: EncodedValue;
  readonly canonicalJson?: string;
  readonly canonicalUtf8Hex?: string;
  readonly canonicalUtf8Bytes?: number;
  readonly sha256?: string;
  readonly error?: { readonly name: string; readonly message: string };
}

interface CanonicalVectorArtifact {
  readonly formatVersion: number;
  readonly algorithm: string;
  readonly vectors: CanonicalVector[];
}

const vectorArtifactUrl = new URL('../ops/em6-canonical-characterization/canonical-golden-vectors.json', import.meta.url);
const digestBaselineUrl = new URL('../ops/em6-canonical-characterization/em6-small-fixture-digest-baseline.json', import.meta.url);

function readJson<T>(url: URL): T {
  return JSON.parse(readFileSync(url, 'utf8')) as T;
}

function decodeValue(encoded: EncodedValue): unknown {
  switch (encoded.kind) {
    case 'null': return null;
    case 'boolean': return encoded.value;
    case 'string': return encoded.value;
    case 'number': return Number(encoded.text);
    case 'bigint': return BigInt(encoded.decimal);
    case 'undefined': return undefined;
    case 'array': return encoded.items.map(decodeValue);
    case 'sparseArray': {
      const output = new Array(encoded.length);
      for (const item of encoded.items) output[item.index] = decodeValue(item.value);
      return output;
    }
    case 'object': {
      const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      for (const entry of encoded.entries) output[entry.key] = decodeValue(entry.value);
      return output;
    }
  }
}

function vectorArtifact(): CanonicalVectorArtifact {
  return readJson<CanonicalVectorArtifact>(vectorArtifactUrl);
}

test('EM-6 canonical golden-vector artifact is internally byte consistent and covers the required matrix', () => {
  const artifact = vectorArtifact();
  assert.equal(artifact.formatVersion, 1);
  assert.equal(artifact.algorithm, 'em6-legacy-canonical-json-sha256-v1');
  assert.ok(artifact.vectors.length >= 20, 'the characterization matrix should be broad enough to protect the streaming rewrite');

  const requiredCategories = new Set([
    'key-ordering-utf16',
    'unicode-escaping',
    'bigint-decimal-string',
    'finite-number-serialization',
    'undefined-omission',
    'nested-structure',
    'sparse-object',
    'sparse-array',
    'error-handling',
  ]);

  for (const vector of artifact.vectors) {
    requiredCategories.delete(vector.category);
    if (vector.error !== undefined) continue;
    const bytes = Buffer.from(vector.canonicalJson!, 'utf8');
    assert.equal(bytes.toString('hex'), vector.canonicalUtf8Hex, `${vector.id} utf8 hex must match canonicalJson`);
    assert.equal(bytes.length, vector.canonicalUtf8Bytes, `${vector.id} byte count must match canonicalJson`);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      vector.sha256,
      `${vector.id} digest must be sha256 over the exact canonical UTF-8 bytes`,
    );
  }
  assert.deepEqual([...requiredCategories], [], 'golden vectors are missing required characterization categories');
});

test('sha256Canonical matches every byte-exact golden vector', () => {
  for (const vector of vectorArtifact().vectors) {
    if (vector.error !== undefined) continue;
    assert.equal(
      sha256Canonical(decodeValue(vector.input)),
      vector.sha256,
      `${vector.id}: production digest diverged from the characterized canonical bytes`,
    );
  }
});

test('sha256Canonical preserves current exact error behavior', () => {
  for (const vector of vectorArtifact().vectors) {
    if (vector.error === undefined) continue;
    let thrown: unknown;
    try {
      sha256Canonical(decodeValue(vector.input));
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof Error, `${vector.id}: expected serialization to throw`);
    assert.equal(thrown.message, vector.error.message, `${vector.id}: exact error message changed`);
  }
});

test('explicit undefined object properties and absent sparse-object properties have identical canonical bytes', () => {
  const vectors = new Map(vectorArtifact().vectors.map((vector) => [vector.id, vector]));
  const explicitUndefined = vectors.get('undefined-property-explicit-omitted');
  const absentProperty = vectors.get('sparse-object-absent-property-equivalent');
  assert.ok(explicitUndefined !== undefined && absentProperty !== undefined);
  assert.equal(explicitUndefined.canonicalJson, absentProperty.canonicalJson);
  assert.equal(
    sha256Canonical(decodeValue(explicitUndefined.input)),
    sha256Canonical(decodeValue(absentProperty.input)),
  );
});

test('small-fixture EM-6 success and conversion-failure digest baseline is stable', () => {
  const envelope = readJson<{ readonly baseline: unknown }>(digestBaselineUrl);
  assert.deepEqual(captureEm6SmallFixtureBaseline(), envelope.baseline);
});
