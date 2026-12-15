import { parseMoneyMinorString, parsePercentString, parseQuantityString } from '../../lib/exact-values.ts';
import type { ItemRow } from '../types';
import type { SaleLine } from './kasir-model.ts';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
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
  unitPriceMinor: string;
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
    && validExactMoney(line.unitPriceMinor)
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
      unitPriceMinor: line.unitPriceMinor,
      discountPercentExact: line.discountPercentExact,
    })),
    paymentAmounts: { ...input.paymentAmounts },
    bankSelections: { ...input.bankSelections },
    idempotencyKey: input.idempotencyKey,
    savedAt: input.savedAt ?? new Date().toISOString(),
  };
}

export function writeCartDraft(storage: KeyValueStorage, scope: CartDraftScope, snapshot: CartDraftSnapshot): void {
  if (!validScope(scope) || !validSnapshot(snapshot)) throw new Error('cart draft payload invalid');
  const stored: StoredCartDraft = { version: 1, scope: { ...scope }, ...snapshot };
  storage.setItem(cartDraftStorageKey(scope), JSON.stringify(stored));
}

export function readCartDraft(storage: KeyValueStorage, scope: CartDraftScope): StoredCartDraft | null {
  if (!validScope(scope)) return null;
  const key = cartDraftStorageKey(scope);
  const raw = storage.getItem(key);
  if (raw === null) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch {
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
  return candidate as StoredCartDraft;
}

export function clearCartDraft(storage: KeyValueStorage, scope: CartDraftScope): void {
  if (!validScope(scope)) return;
  storage.removeItem(cartDraftStorageKey(scope));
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
