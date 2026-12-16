import { parseMoneyMinorString, parsePercentString, parseQuantityString } from '../../lib/exact-values.ts';
import type { ItemRow } from '../types';
import type { SaleLine } from './kasir-model.ts';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length?: number;
  key?(index: number): string | null;
}

export interface CartDraftScope {
  userId: string;
  deviceId: string;
  locationId: number;
  cashSessionId: number | null;
}

export interface CartDraftLine {
  itemId: number;
  qtyExact: string;
  unitPriceMinor?: string;
  discountPercentExact: string;
}

export interface CartDraftSnapshot {
  lines: CartDraftLine[];
  paymentAmounts: Record<string, string>;
  bankSelections: Record<string, string>;
  idempotencyKey: string | null;
  savedAt: string;
}

export interface StoredCartDraft extends CartDraftSnapshot {
  version: 1;
  scope: CartDraftScope;
}

export interface RestoredCartDraft {
  draft: StoredCartDraft;
  lines: SaleLine[];
  droppedLineCount: number;
}


// localStorage cannot provide real confidentiality or a secret key: same-origin
// JavaScript and the browser-profile owner can inspect both code and storage.
// This envelope is only proportional hardening: base64url prevents direct casual
// reading, and a scope-bound integrity tag rejects edits/copies that do not
// recompute the client-visible algorithm. It is not encryption and not a control
// against malicious same-origin JavaScript.
const STORAGE_ENVELOPE_VERSION = 2;
const INTEGRITY_DOMAIN = 'kasir-sendiri.cart-draft.integrity.v2';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function encodePayloadText(text: string): string {
  return bytesToBase64Url(new TextEncoder().encode(text));
}

function decodePayloadText(text: string): string {
  if (!/^[A-Za-z0-9_-]+$/u.test(text)) throw new Error('invalid base64url');
  const padded = text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function sha256Hex(text: string): string {
  const input = new TextEncoder().encode(text);
  const bitLength = input.length * 8;
  const paddedLength = (((input.length + 9 + 63) >> 6) << 6);
  const bytes = new Uint8Array(paddedLength);
  bytes.set(input);
  bytes[input.length] = 0x80;
  const view = new DataView(bytes.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);
  const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const words = new Array<number>(64);
  for (let chunk = 0; chunk < paddedLength; chunk += 64) {
    for (let index = 0; index < 16; index += 1) words[index] = view.getUint32(chunk + index * 4, false);
    for (let index = 16; index < 64; index += 1) {
      const w15 = words[index - 15]!;
      const w2 = words[index - 2]!;
      const s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
      const s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);
      words[index] = (words[index - 16]! + s0 + words[index - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash as [number, number, number, number, number, number, number, number];
    for (let index = 0; index < 64; index += 1) {
      const bigS1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temp1 = (h + bigS1 + choice + SHA256_ROUND_CONSTANTS[index]! + words[index]!) >>> 0;
      const bigS0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (bigS0 + majority) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    hash[0] = (hash[0]! + a) >>> 0; hash[1] = (hash[1]! + b) >>> 0; hash[2] = (hash[2]! + c) >>> 0; hash[3] = (hash[3]! + d) >>> 0;
    hash[4] = (hash[4]! + e) >>> 0; hash[5] = (hash[5]! + f) >>> 0; hash[6] = (hash[6]! + g) >>> 0; hash[7] = (hash[7]! + h) >>> 0;
  }
  return hash.map((word) => word.toString(16).padStart(8, '0')).join('');
}

function scopedIntegrityTag(encodedPayload: string, scope: CartDraftScope): string {
  const material = [INTEGRITY_DOMAIN, scope.userId, scope.deviceId, String(scope.locationId), String(scope.cashSessionId ?? 'no-session'), encodedPayload].join('\n');
  return sha256Hex(material);
}

function minimizedSnapshot(snapshot: CartDraftSnapshot): CartDraftSnapshot {
  return {
    lines: snapshot.lines.map((line) => ({ itemId: line.itemId, qtyExact: line.qtyExact, discountPercentExact: line.discountPercentExact })),
    paymentAmounts: { ...snapshot.paymentAmounts },
    bankSelections: { ...snapshot.bankSelections },
    idempotencyKey: snapshot.idempotencyKey,
    savedAt: snapshot.savedAt,
  };
}

const STORAGE_PREFIX = 'kasir-sendiri.cart-draft.v1';
const MAX_TEXT_LENGTH = 500;

function validScope(scope: CartDraftScope): boolean {
  return scope.userId.trim() !== ''
    && scope.deviceId.trim() !== ''
    && Number.isInteger(scope.locationId)
    && scope.locationId > 0
    && (scope.cashSessionId === null || (Number.isInteger(scope.cashSessionId) && scope.cashSessionId > 0));
}

function scopePart(value: string): string {
  return encodeURIComponent(value);
}

export function cartDraftStorageKey(scope: CartDraftScope): string {
  if (!validScope(scope)) throw new Error('cart draft scope invalid');
  return `${STORAGE_PREFIX}:${scopePart(scope.userId)}:${scopePart(scope.deviceId)}:${scope.locationId}:${scope.cashSessionId ?? 'no-session'}`;
}

function validExactQuantity(text: unknown): text is string {
  if (typeof text !== 'string') return false;
  try { return parseQuantityString(text).units > 0n; } catch { return false; }
}

function validExactMoney(text: unknown): text is string {
  if (typeof text !== 'string') return false;
  try { parseMoneyMinorString(text); return true; } catch { return false; }
}

function validExactPercent(text: unknown): text is string {
  if (typeof text !== 'string') return false;
  try {
    const units = parsePercentString(text).units;
    return units >= 0n && units <= 100_000_000n;
  } catch { return false; }
}

function validDraftLine(value: unknown): value is CartDraftLine {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const line = value as Partial<CartDraftLine>;
  return Number.isInteger(line.itemId)
    && (line.itemId ?? 0) > 0
    && validExactQuantity(line.qtyExact)
    && validExactPercent(line.discountPercentExact);
}

function validStringRecord(value: unknown, valuesNumeric = false): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, entry]) => key.length > 0
    && key.length <= 100
    && typeof entry === 'string'
    && entry.length <= MAX_TEXT_LENGTH
    && (!valuesNumeric || entry === '' || /^\d+$/u.test(entry)));
}

function validSnapshot(value: unknown): value is CartDraftSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const draft = value as Partial<CartDraftSnapshot>;
  return Array.isArray(draft.lines)
    && draft.lines.every(validDraftLine)
    && validStringRecord(draft.paymentAmounts)
    && validStringRecord(draft.bankSelections, true)
    && (draft.idempotencyKey === null || (typeof draft.idempotencyKey === 'string' && draft.idempotencyKey.length > 0 && draft.idempotencyKey.length <= MAX_TEXT_LENGTH))
    && typeof draft.savedAt === 'string'
    && Number.isFinite(Date.parse(draft.savedAt));
}

function sameScope(left: CartDraftScope, right: CartDraftScope): boolean {
  return left.userId === right.userId
    && left.deviceId === right.deviceId
    && left.locationId === right.locationId
    && left.cashSessionId === right.cashSessionId;
}

export function snapshotCartDraft(input: {
  lines: readonly SaleLine[];
  paymentAmounts: Readonly<Record<string, string>>;
  bankSelections: Readonly<Record<string, string>>;
  idempotencyKey: string | null;
  savedAt?: string;
}): CartDraftSnapshot {
  return {
    lines: input.lines.map((line) => ({
      itemId: line.item.id,
      qtyExact: line.qtyExact,
      discountPercentExact: line.discountPercentExact,
    })),
    paymentAmounts: { ...input.paymentAmounts },
    bankSelections: { ...input.bankSelections },
    idempotencyKey: input.idempotencyKey,
    savedAt: input.savedAt ?? new Date().toISOString(),
  };
}

export function writeCartDraft(storage: KeyValueStorage, scope: CartDraftScope, snapshot: CartDraftSnapshot): void {
  const minimized = minimizedSnapshot(snapshot);
  if (!validScope(scope) || !validSnapshot(minimized)) throw new Error('cart draft payload invalid');
  const stored: StoredCartDraft = { version: 1, scope: { ...scope }, ...minimized };
  const payload = encodePayloadText(JSON.stringify(stored));
  storage.setItem(cartDraftStorageKey(scope), JSON.stringify({ version: STORAGE_ENVELOPE_VERSION, payload, integrity: scopedIntegrityTag(payload, scope) }));
}

export function readCartDraft(storage: KeyValueStorage, scope: CartDraftScope): StoredCartDraft | null {
  if (!validScope(scope)) return null;
  const key = cartDraftStorageKey(scope);
  const raw = storage.getItem(key);
  if (raw === null) return null;
  let parsed: unknown;
  let legacyPlaintext = false;
  try {
    const envelope = JSON.parse(raw) as { version?: unknown; payload?: unknown; integrity?: unknown };
    if (envelope.version === 1) {
      legacyPlaintext = true;
      parsed = envelope;
    } else {
      if (envelope.version !== STORAGE_ENVELOPE_VERSION || typeof envelope.payload !== 'string' || typeof envelope.integrity !== 'string' || envelope.integrity !== scopedIntegrityTag(envelope.payload, scope)) throw new Error('cart draft envelope invalid');
      parsed = JSON.parse(decodePayloadText(envelope.payload)) as unknown;
    }
  } catch {
    storage.removeItem(key);
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    storage.removeItem(key);
    return null;
  }
  const candidate = parsed as Partial<StoredCartDraft>;
  if (candidate.version !== 1
    || typeof candidate.scope !== 'object'
    || candidate.scope === null
    || !validScope(candidate.scope)
    || !sameScope(candidate.scope, scope)
    || !validSnapshot(candidate)) {
    storage.removeItem(key);
    return null;
  }
  const normalized: StoredCartDraft = { version: 1, scope: { ...scope }, ...minimizedSnapshot(candidate as CartDraftSnapshot) };
  if (legacyPlaintext) {
    try { writeCartDraft(storage, scope, normalized); } catch {
      storage.removeItem(key);
      return null;
    }
  }
  return normalized;
}

export function clearCartDraft(storage: KeyValueStorage, scope: CartDraftScope): void {
  if (!validScope(scope)) return;
  storage.removeItem(cartDraftStorageKey(scope));
}

function userOwnsDraftKey(key: string, userId: string, deviceId: string): boolean {
  if (!key.startsWith(`${STORAGE_PREFIX}:`)) return false;
  const parts = key.slice(STORAGE_PREFIX.length + 1).split(':');
  if (parts.length !== 4) return false;
  try { return decodeURIComponent(parts[0] ?? '') === userId && decodeURIComponent(parts[1] ?? '') === deviceId; } catch { return false; }
}

export function clearCartDraftsForUser(storage: KeyValueStorage, userId: string, deviceId: string): number {
  if (userId.trim() === '' || deviceId.trim() === '' || typeof storage.key !== 'function' || typeof storage.length !== 'number') return 0;
  let removed = 0;
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key !== null && userOwnsDraftKey(key, userId, deviceId)) {
      storage.removeItem(key);
      removed += 1;
    }
  }
  return removed;
}

export function restoreCartDraft(storage: KeyValueStorage, scope: CartDraftScope, items: readonly ItemRow[]): RestoredCartDraft | null {
  const draft = readCartDraft(storage, scope);
  if (draft === null) return null;
  const itemById = new Map(items.map((item) => [item.id, item]));
  const lines: SaleLine[] = [];
  let droppedLineCount = 0;
  for (const storedLine of draft.lines) {
    const item = itemById.get(storedLine.itemId);
    if (item?.priceMinor === undefined || !validExactMoney(item.priceMinor)) {
      droppedLineCount += 1;
      continue;
    }
    lines.push({
      item,
      qtyExact: storedLine.qtyExact,
      unitPriceMinor: item.priceMinor,
      discountPercentExact: storedLine.discountPercentExact,
    });
  }
  return { draft, lines, droppedLineCount };
}

export function cartDraftHasContent(snapshot: Pick<CartDraftSnapshot, 'lines' | 'paymentAmounts' | 'idempotencyKey'>): boolean {
  return snapshot.lines.length > 0
    || snapshot.idempotencyKey !== null
    || Object.values(snapshot.paymentAmounts).some((amount) => amount.trim() !== '');
}
