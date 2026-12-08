import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import {
  EXACT_NUMERIC_CONTRACT_VERSION,
  formatQuantityString,
  moneyMinorFromUnits,
  multiplyMoneyMinorByQuantity,
  parseQuantityString,
  quantityFromUnits,
  serializeExactValue,
  type MoneyMinor,
  type Quantity,
} from '../lib/exact-values.ts';
import { transacted } from '../posting.ts';

export const OPNAME_REASON_CODES = Object.freeze(['rusak', 'hilang', 'expired', 'koreksi_admin', 'selisih_opname', 'selisih_transfer', 'lainnya'] as const);
export type OpnameReasonCode = (typeof OPNAME_REASON_CODES)[number];
export const OPNAME_SESSION_STATUSES = Object.freeze(['draft', 'counting', 'in_review', 'approved', 'posted', 'cancelled'] as const);
export type OpnameSessionStatus = (typeof OPNAME_SESSION_STATUSES)[number];
export const OPNAME_COUNT_MODES = Object.freeze(['blind', 'visible'] as const);
export type OpnameCountMode = (typeof OPNAME_COUNT_MODES)[number];
export type InventoryDocumentKind = 'OPN' | 'ADJ';

export type OpnameErrorCode =
  | 'invalid_input'
  | 'invalid_count_quantity'
  | 'invalid_adjustment_quantity'
  | 'invalid_reason_code'
  | 'access_denied'
  | 'session_not_found'
  | 'line_not_found'
  | 'opname_active_session_conflict'
  | 'opname_duplicate_item'
  | 'opname_invalid_state'
  | 'opname_stale_version'
  | 'opname_uncounted_lines'
  | 'opname_incomplete_count'
  | 'opname_movement_conflict'
  | 'opname_cost_unavailable'
  | 'opname_exact_movement_unavailable'
  | 'approval_required'
  | 'approval_payload_mismatch'
  | 'approval_invalid'
  | 'idempotency_key_conflict'
  | 'posting_rule_missing';

export class OpnameDomainError extends Error {
  readonly code: OpnameErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: OpnameErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'OpnameDomainError';
    this.code = code;
    this.details = details;
  }
}

const UNSIGNED_SCALE6_PATTERN = /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;
const SIGNED_SCALE6_PATTERN = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;

export function parseOpnameCountQuantity(input: unknown): Quantity {
  if (typeof input !== 'string' || !UNSIGNED_SCALE6_PATTERN.test(input)) {
    throw new OpnameDomainError('invalid_count_quantity', 'count quantity must be canonical unsigned scale-6 decimal text');
  }
  try {
    return parseQuantityString(input);
  } catch (error) {
    throw new OpnameDomainError('invalid_count_quantity', 'count quantity must be canonical unsigned scale-6 decimal text', {
      causeMessage: error instanceof Error ? error.message : String(error),
    });
  }
}

export function parseSignedAdjustmentQuantity(input: unknown): Quantity {
  if (typeof input !== 'string' || !SIGNED_SCALE6_PATTERN.test(input)) {
    throw new OpnameDomainError('invalid_adjustment_quantity', 'adjustment quantity must be canonical signed scale-6 decimal text');
  }
  let quantity: Quantity;
  try {
    quantity = parseQuantityString(input);
  } catch (error) {
    throw new OpnameDomainError('invalid_adjustment_quantity', 'adjustment quantity must be canonical signed scale-6 decimal text', {
      causeMessage: error instanceof Error ? error.message : String(error),
    });
  }
  if (quantity.units === 0n) throw new OpnameDomainError('invalid_adjustment_quantity', 'adjustment quantity must be non-zero');
  return quantity;
}

export function adjustmentAmountMinor(quantity: Quantity, unitCost: MoneyMinor): MoneyMinor {
  if (quantity.units === 0n) throw new OpnameDomainError('invalid_adjustment_quantity', 'adjustment quantity must be non-zero');
  if (unitCost.units < 0n) throw new OpnameDomainError('invalid_input', 'unit cost must be nonnegative');
  const absoluteQuantity = quantityFromUnits(quantity.units < 0n ? -quantity.units : quantity.units);
  return multiplyMoneyMinorByQuantity(unitCost, absoluteQuantity, 'half-up');
}

function isExactScaledObject(value: unknown): value is { kind: string; scale: number; units: bigint; representationVersion: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as { representationVersion?: unknown; units?: unknown; kind?: unknown; scale?: unknown };
  return candidate.representationVersion === EXACT_NUMERIC_CONTRACT_VERSION && typeof candidate.units === 'bigint' && typeof candidate.kind === 'string' && typeof candidate.scale === 'number';
}

function mutationJsonValue(value: unknown): unknown {
  if (isExactScaledObject(value)) {
    // Exact objects are domain values, not JSON values. Their canonical public
    // representation is decimal text; raw bigint units must never enter JSON.
    if (value.kind === 'quantity') return serializeExactValue(quantityFromUnits(value.units));
    if (value.kind === 'money_minor') return serializeExactValue(moneyMinorFromUnits(value.units));
    throw new OpnameDomainError('invalid_input', 'unsupported exact value in mutation result');
  }
  if (typeof value === 'bigint') throw new OpnameDomainError('invalid_input', 'raw bigint is not allowed in mutation result JSON');
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(mutationJsonValue);
  if (typeof value === 'object' && value !== null) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new OpnameDomainError('invalid_input', 'mutation result objects must be plain objects');
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) out[key] = mutationJsonValue(entry);
    return out;
  }
  throw new OpnameDomainError('invalid_input', 'mutation result is not JSON serializable');
}

function assertCanonicalKey(key: string): void {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 240 || !(key.startsWith('opname:v1:') || key.startsWith('inventory-adjustment:v1:'))) {
    throw new OpnameDomainError('invalid_input', 'canonical mutation key must use a versioned opname/inventory-adjustment namespace');
  }
}

export function canonicalMutationPayloadHash(payload: unknown): string {
  try {
    return canonicalPayloadHash(payload);
  } catch (error) {
    throw new OpnameDomainError('invalid_input', 'canonical mutation payload is not serializable', {
      causeMessage: error instanceof Error ? error.message : String(error),
    });
  }
}

export function executeCanonicalMutation<T extends object>(db: DatabaseSync, key: string, payload: unknown, write: () => T): T {
  assertCanonicalKey(key);
  return transacted(db, () => {
    const hash = canonicalMutationPayloadHash(payload);
    const existing = db.prepare('SELECT payload_hash, result_json FROM posting_requests WHERE idempotency_key = ?').get(key) as { payload_hash: string; result_json: string } | undefined;
    if (existing) {
      if (existing.payload_hash !== hash) throw new OpnameDomainError('idempotency_key_conflict', 'idempotency key conflict');
      return JSON.parse(existing.result_json) as T;
    }
    const written = write();
    const normalized = mutationJsonValue(written);
    let resultJson: string;
    try {
      resultJson = canonicalJson(normalized);
    } catch (error) {
      throw new OpnameDomainError('invalid_input', 'canonical mutation result is not serializable', {
        causeMessage: error instanceof Error ? error.message : String(error),
      });
    }
    db.prepare('INSERT INTO posting_requests(idempotency_key, payload_hash, result_json) VALUES (?, ?, ?)').run(key, hash, resultJson);
    return normalized as T;
  });
}

export type CanonicalMutationState = 'absent' | 'replay' | 'conflict';

export function classifyCanonicalMutation(db: DatabaseSync, key: string, payload: unknown): CanonicalMutationState {
  assertCanonicalKey(key);
  const existing = db.prepare('SELECT payload_hash FROM posting_requests WHERE idempotency_key = ?').get(key) as { payload_hash: string } | undefined;
  if (existing === undefined) return 'absent';
  return existing.payload_hash === canonicalMutationPayloadHash(payload) ? 'replay' : 'conflict';
}

export interface OpnameTransitionKeyInput {
  action: string;
  sessionId: string;
  expectedSessionVersion: number;
  actorUserId: string;
  payload: unknown;
}

export function opnameTransitionIdempotencyKey(input: OpnameTransitionKeyInput): string {
  if (!/^[a-z][a-z0-9_-]{0,40}$/.test(input.action)) throw new OpnameDomainError('invalid_input', 'transition action invalid');
  if (typeof input.sessionId !== 'string' || input.sessionId.trim().length === 0) throw new OpnameDomainError('invalid_input', 'session id invalid');
  if (!Number.isSafeInteger(input.expectedSessionVersion) || input.expectedSessionVersion <= 0) throw new OpnameDomainError('invalid_input', 'expected session version invalid');
  if (typeof input.actorUserId !== 'string' || input.actorUserId.trim().length === 0) throw new OpnameDomainError('invalid_input', 'actor user id invalid');
  const hash = canonicalMutationPayloadHash({ actorUserId: input.actorUserId, payload: input.payload });
  return `opname:v1:transition:${input.action}:${input.sessionId}:${input.expectedSessionVersion}:${hash.slice(0, 24)}`;
}

function locationCode(db: DatabaseSync, locationId: number): string {
  const row = db.prepare('SELECT name, code FROM locations WHERE id = ?').get(locationId) as { name: string; code: string | null } | undefined;
  if (!row) throw new OpnameDomainError('invalid_input', 'location not found');
  const code = row.code ?? row.name.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
  if (!/^[A-Z0-9]{1,12}$/.test(code)) throw new OpnameDomainError('invalid_input', 'location code is not document-number safe');
  return code;
}

function currentBusinessDate(): string {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
}

function documentIdSuffix(domainId: string): string {
  const suffix = domainId.replace(/[^0-9a-f]/gi, '').slice(0, 16).toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(suffix)) throw new OpnameDomainError('invalid_input', 'domain id does not contain a 16-hex document suffix');
  return suffix;
}

export function allocateInventoryDocumentNumber(db: DatabaseSync, input: { documentKind: InventoryDocumentKind; locationId: number; domainId: string }): string {
  if (input.documentKind !== 'OPN' && input.documentKind !== 'ADJ') throw new OpnameDomainError('invalid_input', 'document kind invalid');
  if (!Number.isSafeInteger(input.locationId) || input.locationId <= 0) throw new OpnameDomainError('invalid_input', 'location id invalid');
  const code = locationCode(db, input.locationId);
  const period = currentBusinessDate();
  const sequence = transacted(db, () => {
    const existing = db.prepare('SELECT next_seq FROM inventory_document_sequences WHERE document_kind = ? AND location_id = ? AND period = ?').get(input.documentKind, input.locationId, period) as { next_seq: number | bigint } | undefined;
    if (!existing) {
      db.prepare('INSERT INTO inventory_document_sequences(document_kind, location_id, period, next_seq) VALUES (?, ?, ?, 2)').run(input.documentKind, input.locationId, period);
      return 1;
    }
    const next = Number(existing.next_seq);
    db.prepare('UPDATE inventory_document_sequences SET next_seq = next_seq + 1 WHERE document_kind = ? AND location_id = ? AND period = ?').run(input.documentKind, input.locationId, period);
    return next;
  });
  return `${input.documentKind}/${period}/${code}/${String(sequence).padStart(6, '0')}/${documentIdSuffix(input.domainId)}`;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
