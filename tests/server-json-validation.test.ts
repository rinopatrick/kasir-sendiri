import test from 'node:test';
import assert from 'node:assert/strict';
import { assertNoDuplicateJsonKeys } from '../src/server/json-validation.ts';

test('duplicate JSON scanner accepts unambiguous nested objects arrays strings and deep nesting', () => {
  const valid = '{"text":"{\\"a\\":1}","sameInDifferentObjects":{"x":1},"other":{"x":2},"arr":["],{",null,true,1.25]}';
  assert.doesNotThrow(() => assertNoDuplicateJsonKeys(valid));
  const depth = 10000;
  assert.doesNotThrow(() => assertNoDuplicateJsonKeys('['.repeat(depth) + '0' + ']'.repeat(depth)));
});

test('duplicate JSON scanner rejects semantic duplicate keys at any object depth', () => {
  const duplicates = [
    '{"a":1,"a":2}',
    '{"outer":[{"a":1,"a":2}]}',
    String.raw`{"a":1,"\u0061":2}`,
  ];
  for (const input of duplicates) {
    JSON.parse(input);
    assert.throws(() => assertNoDuplicateJsonKeys(input), /duplicate JSON object key/);
  }
});
