import { createHash } from 'node:crypto';

/**
 * Versioned deterministic canonicalization contract for approval payload binding.
 * Version 1 rules:
 * - object keys sorted ascending (UTF-16 code unit order), nested objects recurse;
 * - arrays keep their element order;
 * - `undefined` is explicit: object keys present with an undefined value and array
 *   holes/undefined elements serialize as the literal `undefined`, so they differ
 *   from both absent keys and null;
 * - numbers normalize to a decimal string with at most 6 fraction digits via
 *   normalizeNumber below, emitted as a JSON number;
 * - strings/booleans/null serialize as standard JSON;
 * - circular structures, non-plain objects, bigint/function/symbol values, and
 *   non-finite numbers are rejected.
 *
 * Business approval payloads must already be validated exact objects before
 * canonicalization; this contract commits the hash to the exact payload shape.
 */
export const CANONICAL_PAYLOAD_VERSION = 1;

function normalizeNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('numeric payload must be finite');
  return value.toFixed(6).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function serialize(value: unknown, seen: Set<object>): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return normalizeNumber(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value !== 'object') {
    throw new Error('canonical json value is not serializable');
  }
  if (seen.has(value)) throw new Error('canonical json payload must not be circular');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const parts: string[] = [];
      for (let index = 0; index < value.length; index += 1) {
        // Holes read as undefined and therefore serialize explicitly, matching
        // the object-key undefined rule rather than silently dropping information.
        parts.push(serialize(value[index], seen));
      }
      return `[${parts.join(',')}]`;
    }
    if (!isPlainObject(value)) throw new Error('canonical json objects must be plain objects');
    const keys = Object.keys(value as Record<string, unknown>).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const entry = (value as Record<string, unknown>)[key];
      parts.push(`${JSON.stringify(key)}:${serialize(entry, seen)}`);
    }
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

export function canonicalJson(value: unknown): string {
  return serialize(value, new Set());
}

export function canonicalPayloadHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}
