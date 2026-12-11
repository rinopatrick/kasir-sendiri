import { createHash } from 'node:crypto';

/**
 * Versioned deterministic canonicalization contract for approval payload binding.
 * Version 1 rules:
 * - object keys sorted ascending (UTF-16 code unit order), nested objects recurse;
 * - arrays keep their element order;
 * - JSON semantics apply to undefined: object properties with undefined values are
 *   dropped, while array holes and undefined array elements serialize as null;
 * - finite numbers use JavaScript's exact shortest-round-trip JSON number serialization
 *   (the same serialization as JSON.stringify), so distinct numeric values do not
 *   collapse into one payload hash;
 * - strings/booleans/null serialize as standard JSON;
 * - circular structures, non-plain objects, bigint/function/symbol values, and
 *   non-finite numbers are rejected;
 * - depth, breadth, node-count, key, string-length, and serialized-byte budgets are
 *   enforced while serializing so hostile payloads fail fast and cannot fill storage.
 *
 * Business approval payloads must already be validated exact objects before
 * canonicalization; this contract commits the hash to the exact payload shape.
 */
export const CANONICAL_PAYLOAD_VERSION = 1;

/** Approval payload lifecycle version used once EM-8 exact-policy semantics have been applied. */
export const EXACT_MONEY_PAYLOAD_VERSION = 2;

export const CANONICAL_PAYLOAD_MAX_DEPTH = 16;
export const CANONICAL_PAYLOAD_MAX_BREADTH = 500;
export const CANONICAL_PAYLOAD_MAX_STRING_LENGTH = 2048;
export const CANONICAL_PAYLOAD_MAX_SERIALIZED_BYTES = 64 * 1024;
export const CANONICAL_PAYLOAD_MAX_NODES = 10_000;
export const CANONICAL_PAYLOAD_MAX_KEY_LENGTH = 256;
export const CANONICAL_PAYLOAD_MAX_TOTAL_KEY_BYTES = 8192;

interface SerializeState {
  remainingNodes: number;
  remainingKeyBytes: number;
  remainingBytes: number;
}

function consumeNode(state: SerializeState): void {
  state.remainingNodes -= 1;
  if (state.remainingNodes < 0) throw new Error('canonical json payload exceeds maximum node count');
}

function consumeBytes(state: SerializeState, text: string): void {
  state.remainingBytes -= Buffer.byteLength(text, 'utf8');
  if (state.remainingBytes < 0) throw new Error('canonical json payload exceeds maximum serialized byte size');
}

function consumeKey(state: SerializeState, key: string): void {
  consumeNode(state);
  if (key.length > CANONICAL_PAYLOAD_MAX_KEY_LENGTH) throw new Error('canonical json object key exceeds maximum length');
  state.remainingKeyBytes -= Buffer.byteLength(key, 'utf8');
  if (state.remainingKeyBytes < 0) throw new Error('canonical json object key bytes exceed maximum total');
}

function normalizeNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('numeric payload must be finite');
  // JSON.stringify uses the ECMAScript shortest-round-trip number conversion. Unlike
  // fixed-precision rounding, exact doubles remain distinct in the canonical bytes.
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error('numeric payload is not serializable');
  return serialized;
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function snapshotArrayLength(value: readonly unknown[]): number {
  const length: unknown = value.length;
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > 0xffffffff) {
    throw new Error('canonical json array length is invalid');
  }
  return length;
}

function initialState(): SerializeState {
  return {
    remainingNodes: CANONICAL_PAYLOAD_MAX_NODES,
    remainingKeyBytes: CANONICAL_PAYLOAD_MAX_TOTAL_KEY_BYTES,
    remainingBytes: CANONICAL_PAYLOAD_MAX_SERIALIZED_BYTES,
  };
}

function scalar(state: SerializeState, text: string): string {
  consumeBytes(state, text);
  return text;
}

function serialize(value: unknown, seen: Set<object>, depth: number, state: SerializeState): string {
  consumeNode(state);
  if (value === null) return scalar(state, 'null');
  if (typeof value === 'boolean') return scalar(state, value ? 'true' : 'false');
  if (typeof value === 'number') return scalar(state, normalizeNumber(value));
  if (typeof value === 'string') {
    if (value.length > CANONICAL_PAYLOAD_MAX_STRING_LENGTH) throw new Error('canonical json string exceeds maximum string length');
    return scalar(state, JSON.stringify(value));
  }
  if (typeof value !== 'object') {
    throw new Error('canonical json value is not serializable');
  }
  if (seen.has(value)) throw new Error('canonical json payload must not be circular');
  if (depth >= CANONICAL_PAYLOAD_MAX_DEPTH) throw new Error('canonical json payload exceeds maximum depth');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      // Snapshot length before iterating so getters/proxies cannot extend the work
      // mid-copy. Holes and undefined elements both follow JSON.stringify semantics.
      const length = snapshotArrayLength(value);
      if (length > CANONICAL_PAYLOAD_MAX_BREADTH) throw new Error('canonical json array exceeds maximum breadth');
      let out = scalar(state, '[');
      for (let index = 0; index < length; index += 1) {
        if (index > 0) out += scalar(state, ',');
        const element = index in value ? value[index] : undefined;
        out += element === undefined ? scalar(state, 'null') : serialize(element, seen, depth + 1, state);
      }
      out += scalar(state, ']');
      return out;
    }
    if (!isPlainObject(value)) throw new Error('canonical json objects must be plain objects');
    // Object.entries materializes every own enumerable value exactly once. Sorting the
    // materialized entries therefore cannot re-invoke a mutating getter.
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length > CANONICAL_PAYLOAD_MAX_BREADTH) throw new Error('canonical json object exceeds maximum breadth');
    entries.sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0));
    let out = scalar(state, '{');
    let firstEntry = true;
    for (const [key, entry] of entries) {
      consumeKey(state, key);
      if (entry === undefined) continue;
      if (!firstEntry) out += scalar(state, ',');
      firstEntry = false;
      out += scalar(state, `${JSON.stringify(key)}:`);
      out += serialize(entry, seen, depth + 1, state);
    }
    out += scalar(state, '}');
    return out;
  } finally {
    seen.delete(value);
  }
}

export function canonicalJson(value: unknown): string {
  return serialize(value, new Set(), 0, initialState());
}

export function canonicalPayloadHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}
