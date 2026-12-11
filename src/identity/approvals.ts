import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from './audit.ts';
import { canAccessLocation, requireCapability } from './authorization.ts';
import { PERMISSION_KEYS } from './permission-registry.ts';
import { CANONICAL_PAYLOAD_MAX_BREADTH, CANONICAL_PAYLOAD_VERSION, EXACT_MONEY_PAYLOAD_VERSION, canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import type { ActorContext, ApprovalConsumeInput, ApprovalRecord, ApprovalStatus } from './types.ts';

const APPROVAL_ID_PREFIX = 'apr_';
const CODE_DIGITS = 6;
const CODE_SPACE = 1_000_000;
const DEFAULT_CODE_EXPIRY_MINUTES = 10;
const MIN_CODE_EXPIRY_MINUTES = 5;
const MAX_CODE_EXPIRY_MINUTES = 15;
const DEFAULT_MAX_WRONG_ATTEMPTS = 5;
const MAX_WRONG_ATTEMPTS_BOUND = 5;
const ACTION_TYPE_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const APPROVAL_IDENTIFIER_MAX_LENGTH = 128;
const APPROVAL_REASON_MAX_LENGTH = 500;
const ACCESS_DENIED_MESSAGE = 'access denied';
const VALIDATION_MARKER_PREFIX = 'approval-validation:v1';
const VALIDATION_MARKER_NONCE_LENGTH = 36;
const VALIDATION_MARKER_EXPIRY_LENGTH = 13;

export interface ApprovalRequestInput {
  actionType: string;
  payload: unknown;
  reason: string;
  summary?: Record<string, unknown>;
}

interface ApprovalRow {
  id: string;
  action_type: string;
  status: ApprovalStatus;
  payload_version: number;
  payload_hash: string;
  payload_snapshot_json: string;
  payload_summary_json: string;
  requester_user_id: string;
  requester_session_id: string;
  requester_device_id: string;
  requester_location_id: number | null;
  request_reason: string;
  requested_at: string;
  expires_at: string;
  approver_user_id: string | null;
  approver_session_id: string | null;
  approver_device_id: string | null;
  decision_reason: string | null;
  decided_at: string | null;
  code_hash: string | null;
  code_salt: string | null;
  code_expires_at: string | null;
  wrong_attempts: number;
  consumed_at: string | null;
  consumed_by: string | null;
  consumed_session_id: string | null;
  consume_idempotency_key: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  revoke_reason: string | null;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hashEquals(leftHex: string, rightHex: string): boolean {
  const left = Buffer.from(leftHex, 'utf8');
  const right = Buffer.from(rightHex, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

function withImmediateTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function withinTransaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  return withImmediateTransaction(db, work);
}

function readJsonConfig(db: DatabaseSync, key: string): unknown {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = ?').get(key) as { value_json: string } | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.value_json) as unknown;
  } catch {
    return undefined;
  }
}

function readBoundedIntegerConfig(db: DatabaseSync, key: string, fallback: number, minimum: number, maximum: number): number {
  const value = readJsonConfig(db, key);
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) return fallback;
  return value;
}

function codeExpiryMinutes(db: DatabaseSync): number {
  // Safe bounds are plan-fixed: approval code expiry may only live inside 5-15 minutes.
  return readBoundedIntegerConfig(db, 'approval.codeExpiryMinutes', DEFAULT_CODE_EXPIRY_MINUTES, MIN_CODE_EXPIRY_MINUTES, MAX_CODE_EXPIRY_MINUTES);
}

function maxWrongAttempts(db: DatabaseSync): number {
  return readBoundedIntegerConfig(db, 'approval.maxWrongAttempts', DEFAULT_MAX_WRONG_ATTEMPTS, 1, MAX_WRONG_ATTEMPTS_BOUND);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertMaxStringLength(value: string, maximum: number, label: string): void {
  // Audit payload/filter caps are expressed in JavaScript UTF-16 code units;
  // use the same unit here so approval strings cannot bypass adjacent audit caps.
  if (value.length > maximum) throw new TypeError(`${label} must be at most ${maximum} characters`);
}

function assertIdentifierLength(value: string, label: string): void {
  assertMaxStringLength(value, APPROVAL_IDENTIFIER_MAX_LENGTH, label);
}

function assertApprovalIdInput(approvalId: unknown): asserts approvalId is string {
  if (typeof approvalId !== 'string' || approvalId.trim().length === 0) throw new TypeError('approval id must be non-empty');
  assertIdentifierLength(approvalId, 'approval id');
}

function assertReasonInput(reason: unknown, label: string): asserts reason is string {
  if (typeof reason !== 'string' || reason.trim().length === 0) throw new TypeError(`${label} must be non-empty`);
  assertMaxStringLength(reason, APPROVAL_REASON_MAX_LENGTH, label);
}

function assertValidActionType(actionType: unknown): asserts actionType is string {
  if (typeof actionType !== 'string' || actionType.length === 0) throw new TypeError('approval action type is invalid');
  assertIdentifierLength(actionType, 'approval action type');
  if (!ACTION_TYPE_PATTERN.test(actionType)) throw new TypeError('approval action type is invalid');
}

function readApproval(db: DatabaseSync, approvalId: string): ApprovalRow | undefined {
  return db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as ApprovalRow | undefined;
}

function parseSummary(text: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(text) as unknown;
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function parsePayloadSnapshot(text: string): Record<string, unknown> {
  const parsed = JSON.parse(text) as unknown;
  if (!isPlainObject(parsed)) throw new Error('stored approval payload snapshot is invalid');
  return parsed;
}

function canonicalSummaryObject(summary: Record<string, unknown> | undefined): Record<string, unknown> {
  if (summary === undefined) return {};
  let canonical: string;
  try {
    canonical = canonicalJson(summary);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TypeError(`approval summary is invalid or exceeds resource caps: ${detail}`);
  }
  return parsePayloadSnapshot(canonical);
}

// ---------------------------------------------------------------------------
// canonical approval payload validation
// ---------------------------------------------------------------------------

type CanonicalApprovalPayloadValidator = (payload: Record<string, unknown>, actionType: string) => void;

const CANONICAL_DECIMAL_TEXT_PATTERN = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

function assertCanonicalExactKeys(value: Record<string, unknown>, allowed: readonly string[], label: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new TypeError(`approval payload ${label} contains unknown field ${key}`);
  }
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      throw new TypeError(`approval payload ${label} is missing required field ${key}`);
    }
  }
}

function assertCanonicalObject(value: unknown, label: string): Record<string, unknown> {
  if (!isPlainObject(value)) throw new TypeError(`approval payload ${label} must be an object`);
  return value;
}

function assertCanonicalPositiveInteger(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`approval payload ${label} must be a positive integer`);
  }
}

function assertCanonicalDecimalText(value: unknown, label: string, positive: boolean): void {
  if (typeof value !== 'string' || !CANONICAL_DECIMAL_TEXT_PATTERN.test(value)) {
    throw new TypeError(`approval payload ${label} must be decimal text`);
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) throw new TypeError(`approval payload ${label} must be finite decimal text`);
  if (JSON.stringify(numeric) !== value) throw new TypeError(`approval payload ${label} must be canonical decimal text`);
  if (positive ? numeric <= 0 : numeric < 0) {
    throw new TypeError(`approval payload ${label} must be ${positive ? 'positive' : 'zero or positive'}`);
  }
}

function assertCanonicalNonEmptyArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`approval payload ${label} must be a non-empty array`);
  }
  if (value.length > CANONICAL_PAYLOAD_MAX_BREADTH) {
    throw new TypeError(`approval payload ${label} breadth exceeds maximum breadth ${CANONICAL_PAYLOAD_MAX_BREADTH}`);
  }
  return value;
}

function assertCanonicalNonEmptyString(value: unknown, label: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`approval payload ${label} must be a non-empty string`);
  }
}

const SALE_PRICE_OVERRIDE_PAYLOAD_KEYS = ['actionType', 'locationId', 'cashSessionId', 'lines', 'payments', 'listPrices', 'reason'] as const;
const SALE_PRICE_OVERRIDE_LINE_KEYS = ['itemId', 'qty', 'unitPrice', 'discountPercent'] as const;
const SALE_PRICE_OVERRIDE_PAYMENT_KEYS = ['channelCode', 'bankId', 'amount'] as const;
const SALE_PRICE_OVERRIDE_LIST_PRICE_KEYS = ['itemId', 'unitPrice'] as const;

/**
 * Exact structural contract of the canonical sale.price_override payload. The
 * HTTP request validator still owns database-dependent business validation
 * (current items, prices, and genuine override presence); this service-side
 * validator owns the trust invariant of the bytes actually stored and hashed:
 * exact keys, exact primitive types, positive integer identifiers/scopes, and
 * decimal quantities/money in their canonical string representation. It runs
 * on the parsed canonical snapshot rather than the caller object, so validating
 * never re-invokes caller-controlled getters.
 */
function assertCanonicalSalePriceOverridePayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, SALE_PRICE_OVERRIDE_PAYLOAD_KEYS, 'sale price override');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalPositiveInteger(payload.cashSessionId, 'cashSessionId');
  assertCanonicalNonEmptyString(payload.reason, 'reason');

  const lines = assertCanonicalNonEmptyArray(payload.lines, 'lines');
  const lineItemIds = new Set<number>();
  for (const rawLine of lines) {
    const line = assertCanonicalObject(rawLine, 'line');
    assertCanonicalExactKeys(line, SALE_PRICE_OVERRIDE_LINE_KEYS, 'line');
    assertCanonicalPositiveInteger(line.itemId, 'line itemId');
    lineItemIds.add(Number(line.itemId));
    assertCanonicalDecimalText(line.qty, 'line qty', true);
    assertCanonicalDecimalText(line.unitPrice, 'line unitPrice', false);
    assertCanonicalDecimalText(line.discountPercent, 'line discountPercent', false);
  }

  const payments = assertCanonicalNonEmptyArray(payload.payments, 'payments');
  for (const rawPayment of payments) {
    const payment = assertCanonicalObject(rawPayment, 'payment');
    assertCanonicalExactKeys(payment, SALE_PRICE_OVERRIDE_PAYMENT_KEYS, 'payment');
    assertCanonicalNonEmptyString(payment.channelCode, 'payment channelCode');
    if (payment.bankId !== null) assertCanonicalPositiveInteger(payment.bankId, 'payment bankId');
    assertCanonicalDecimalText(payment.amount, 'payment amount', true);
  }

  const listPrices = assertCanonicalNonEmptyArray(payload.listPrices, 'listPrices');
  const listPriceItemIds = new Set<number>();
  for (const rawListPrice of listPrices) {
    const listPrice = assertCanonicalObject(rawListPrice, 'listPrices entry');
    assertCanonicalExactKeys(listPrice, SALE_PRICE_OVERRIDE_LIST_PRICE_KEYS, 'listPrices entry');
    assertCanonicalPositiveInteger(listPrice.itemId, 'listPrices entry itemId');
    const itemId = Number(listPrice.itemId);
    if (listPriceItemIds.has(itemId)) throw new TypeError('approval payload listPrices contains a duplicate itemId');
    listPriceItemIds.add(itemId);
    assertCanonicalDecimalText(listPrice.unitPrice, 'listPrices entry unitPrice', false);
  }
  if (listPriceItemIds.size !== lineItemIds.size || ![...lineItemIds].every((itemId) => listPriceItemIds.has(itemId))) {
    throw new TypeError('approval payload listPrices must cover exactly the line item ids');
  }
}

const ACCOUNTING_JOURNAL_PAYLOAD_KEYS = ['actionType', 'journalId', 'journalNo', 'locationId', 'locationIds', 'totalDebitMinor', 'reason'] as const;

function assertCanonicalIntegerMinorText(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value) || BigInt(value) <= 0n) {
    throw new TypeError(`approval payload ${label} must be positive integer minor-unit text`);
  }
}

function assertCanonicalAccountingJournalPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, ACCOUNTING_JOURNAL_PAYLOAD_KEYS, 'accounting journal action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  assertCanonicalNonEmptyString(payload.journalId, 'journalId');
  assertCanonicalNonEmptyString(payload.journalNo, 'journalNo');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  const locationIds = assertCanonicalNonEmptyArray(payload.locationIds, 'locationIds');
  const seen = new Set<number>();
  for (const locationId of locationIds) {
    assertCanonicalPositiveInteger(locationId, 'locationIds entry');
    const numeric = Number(locationId);
    if (seen.has(numeric)) throw new TypeError('approval payload locationIds contains a duplicate location');
    seen.add(numeric);
  }
  if (!seen.has(Number(payload.locationId))) throw new TypeError('approval payload locationId must be present in locationIds');
  assertCanonicalIntegerMinorText(payload.totalDebitMinor, 'totalDebitMinor');
  assertCanonicalNonEmptyString(payload.reason, 'reason');
}

/**
 * Service-side action validator registry. The HTTP layer has a per-action raw
 * payload normalizer, but requestApproval is also callable by internal service
 * code; the canonical object it stores must therefore be validated here as
 * defense in depth. Unsupported action types fail closed rather than becoming
 * arbitrary JSON approval rows.
 */
const DRAWER_VARIANCE_PAYLOAD_KEYS = ['drawerId', 'locationId', 'varianceMinor', 'decision', 'reason'] as const;

function assertCanonicalSignedIntegerMinorText(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^-?[0-9]+$/.test(value)) {
    throw new TypeError(`approval payload ${label} must be signed integer minor-unit text`);
  }
}

function assertCanonicalDrawerVariancePayload(payload: Record<string, unknown>): void {
  assertCanonicalExactKeys(payload, DRAWER_VARIANCE_PAYLOAD_KEYS, 'drawer variance action');
  assertCanonicalPositiveInteger(payload.drawerId, 'drawerId');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalSignedIntegerMinorText(payload.varianceMinor, 'varianceMinor');
  if (!['accept_short', 'accept_over', 'no_variance'].includes(String(payload.decision))) {
    throw new TypeError('approval payload decision invalid');
  }
  assertCanonicalNonEmptyString(payload.reason, 'reason');
}

const CUTOVER_PAYLOAD_KEYS = ['actionType', 'batchId', 'cutoverDate', 'locationId', 'totalDebitMinor'] as const;
const CUTOVER_OPENING_IMPORT_PAYLOAD_KEYS = ['actionType', 'version', 'openingBalanceBatchId', 'checksum', 'documentCount', 'postingIdempotencyKey', 'importIdempotencyKey', 'locationId', 'locationIds', 'mode'] as const;

function assertCanonicalOpeningImportCutoverPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, CUTOVER_OPENING_IMPORT_PAYLOAD_KEYS, 'cutover opening import action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'receivables-opening-import-commit-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.openingBalanceBatchId, 'openingBalanceBatchId');
  if (typeof payload.checksum !== 'string' || !/^[0-9a-f]{64}$/.test(payload.checksum)) throw new TypeError('approval payload checksum must be lowercase sha256 hex');
  assertCanonicalPositiveInteger(payload.documentCount, 'documentCount');
  if (Number(payload.documentCount) > 500) throw new TypeError('approval payload documentCount exceeds maximum breadth');
  assertCanonicalNonEmptyString(payload.postingIdempotencyKey, 'postingIdempotencyKey');
  assertCanonicalNonEmptyString(payload.importIdempotencyKey, 'importIdempotencyKey');
  const locationIds = assertCanonicalNonEmptyArray(payload.locationIds, 'locationIds');
  const seen = new Set<number>();
  let previous = 0;
  for (const locationId of locationIds) {
    assertCanonicalPositiveInteger(locationId, 'locationIds entry');
    const numeric = Number(locationId);
    if (seen.has(numeric)) throw new TypeError('approval payload locationIds contains a duplicate location');
    if (numeric < previous) throw new TypeError('approval payload locationIds must be sorted ascending');
    seen.add(numeric);
    previous = numeric;
  }
  if (!seen.has(Number(payload.locationId))) throw new TypeError('approval payload locationId must be present in locationIds');
  if (payload.mode !== 'commit') throw new TypeError('approval payload mode must be commit');
}

function assertCanonicalCutoverPayload(payload: Record<string, unknown>, actionType: string): void {
  if (payload.version !== undefined) {
    assertCanonicalOpeningImportCutoverPayload(payload, actionType);
    return;
  }
  assertCanonicalExactKeys(payload, CUTOVER_PAYLOAD_KEYS, 'cutover action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  assertCanonicalNonEmptyString(payload.batchId, 'batchId');
  assertCanonicalNonEmptyString(payload.cutoverDate, 'cutoverDate');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalIntegerMinorText(payload.totalDebitMinor, 'totalDebitMinor');
}

const SALE_CREDIT_PAYLOAD_KEYS = ['actionType', 'version', 'customerId', 'transactionDate', 'dueDate', 'dueDateSource', 'saleDueMinor', 'totalTenderedMinor', 'financedAmountMinor', 'changeMinor', 'sourceDocumentHash', 'locationId', 'deviceId', 'cashierUserId'] as const;

function assertCanonicalNonNegativeIntegerMinorText(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) throw new TypeError(`approval payload ${label} must be nonnegative integer minor-unit text`);
}

function assertCanonicalSaleCreditPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, SALE_CREDIT_PAYLOAD_KEYS, 'sale credit action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'sale-credit-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.customerId, 'customerId');
  assertCanonicalNonEmptyString(payload.transactionDate, 'transactionDate');
  assertCanonicalNonEmptyString(payload.dueDate, 'dueDate');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(payload.transactionDate)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(payload.dueDate))) throw new TypeError('approval payload business dates invalid');
  if (!['transaction_override', 'customer', 'tier', 'global'].includes(String(payload.dueDateSource))) throw new TypeError('approval payload dueDateSource invalid');
  assertCanonicalIntegerMinorText(payload.saleDueMinor, 'saleDueMinor');
  assertCanonicalNonNegativeIntegerMinorText(payload.totalTenderedMinor, 'totalTenderedMinor');
  assertCanonicalIntegerMinorText(payload.financedAmountMinor, 'financedAmountMinor');
  assertCanonicalNonNegativeIntegerMinorText(payload.changeMinor, 'changeMinor');
  if (typeof payload.sourceDocumentHash !== 'string' || !/^[0-9a-f]{64}$/.test(payload.sourceDocumentHash)) throw new TypeError('approval payload sourceDocumentHash invalid');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalNonEmptyString(payload.deviceId, 'deviceId');
  assertCanonicalNonEmptyString(payload.cashierUserId, 'cashierUserId');
}


const RECEIVABLE_BACKDATE_PAYLOAD_KEYS = ['actionType', 'version', 'customerId', 'collectionContext', 'locationId', 'deviceId', 'actorUserId', 'receivedAt', 'backdateDays', 'totalAllocatedMinor', 'inputHash'] as const;
function assertCanonicalReceivableBackdatePayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, RECEIVABLE_BACKDATE_PAYLOAD_KEYS, 'receivable payment backdate action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'receivable-payment-backdate-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.customerId, 'customerId');
  if (!['counter', 'backoffice'].includes(String(payload.collectionContext))) throw new TypeError('approval payload collectionContext invalid');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalNonEmptyString(payload.deviceId, 'deviceId');
  assertCanonicalNonEmptyString(payload.actorUserId, 'actorUserId');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(payload.receivedAt))) throw new TypeError('approval payload receivedAt invalid');
  assertCanonicalPositiveInteger(payload.backdateDays, 'backdateDays');
  assertCanonicalIntegerMinorText(payload.totalAllocatedMinor, 'totalAllocatedMinor');
  if (typeof payload.inputHash !== 'string' || !/^[0-9a-f]{64}$/.test(payload.inputHash)) throw new TypeError('approval payload inputHash invalid');
}

const RECEIVABLE_REVERSAL_PAYLOAD_KEYS = ['actionType', 'version', 'paymentId', 'customerId', 'collectionContext', 'locationId', 'deviceId', 'actorUserId', 'totalAllocatedMinor', 'inputHash'] as const;
function assertCanonicalReceivableReversalPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, RECEIVABLE_REVERSAL_PAYLOAD_KEYS, 'receivable payment reversal action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'receivable-payment-reversal-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.paymentId, 'paymentId');
  assertCanonicalNonEmptyString(payload.customerId, 'customerId');
  if (!['counter', 'backoffice'].includes(String(payload.collectionContext))) throw new TypeError('approval payload collectionContext invalid');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalNonEmptyString(payload.deviceId, 'deviceId');
  assertCanonicalNonEmptyString(payload.actorUserId, 'actorUserId');
  assertCanonicalIntegerMinorText(payload.totalAllocatedMinor, 'totalAllocatedMinor');
  if (typeof payload.inputHash !== 'string' || !/^[0-9a-f]{64}$/.test(payload.inputHash)) throw new TypeError('approval payload inputHash invalid');
}
const OPNAME_REASON_CODES = Object.freeze(['rusak', 'hilang', 'expired', 'koreksi_admin', 'selisih_opname', 'selisih_transfer', 'lainnya']);
const OPNAME_POST_PAYLOAD_KEYS = ['actionType', 'sessionId', 'documentNo', 'locationId', 'sessionVersion', 'reviewPayloadHash', 'lineCount', 'nonZeroAdjustmentCount', 'totalAbsoluteVarianceMinor', 'reason'] as const;
const ADJUSTMENT_CREATE_PAYLOAD_KEYS = ['actionType', 'itemId', 'locationId', 'qtyExact', 'unitCostMinor', 'amountMinor', 'reasonCode', 'note'] as const;
const ADJUSTMENT_REVERSE_PAYLOAD_KEYS = ['actionType', 'adjustmentId', 'documentNo', 'movementId', 'qtyExact', 'unitCostMinor', 'amountMinor', 'reasonCode', 'note'] as const;

function assertCanonicalNonNegativeInteger(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`approval payload ${label} must be a nonnegative integer`);
  }
}

function assertCanonicalQuantityScale6Text(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(value)) {
    throw new TypeError(`approval payload ${label} must be canonical scale-6 decimal text`);
  }
  const digits = value.replace(/^-/, '').replace('.', '').replace(/^[0]+/, '');
  if (digits.length === 0) throw new TypeError(`approval payload ${label} must be non-zero`);
}

function assertCanonicalOpnameReasonCode(value: unknown, label: string): void {
  if (typeof value !== 'string' || !OPNAME_REASON_CODES.includes(value)) {
    throw new TypeError(`approval payload ${label} invalid`);
  }
}

function assertCanonicalOpnamePostPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, OPNAME_POST_PAYLOAD_KEYS, 'stock opname posting action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  assertCanonicalNonEmptyString(payload.sessionId, 'sessionId');
  assertCanonicalNonEmptyString(payload.documentNo, 'documentNo');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalPositiveInteger(payload.sessionVersion, 'sessionVersion');
  if (typeof payload.reviewPayloadHash !== 'string' || !/^[0-9a-f]{64}$/.test(payload.reviewPayloadHash)) {
    throw new TypeError('approval payload reviewPayloadHash invalid');
  }
  assertCanonicalPositiveInteger(payload.lineCount, 'lineCount');
  assertCanonicalNonNegativeInteger(payload.nonZeroAdjustmentCount, 'nonZeroAdjustmentCount');
  if (Number(payload.nonZeroAdjustmentCount) > Number(payload.lineCount)) throw new TypeError('approval payload nonZeroAdjustmentCount invalid');
  assertCanonicalNonNegativeIntegerMinorText(payload.totalAbsoluteVarianceMinor, 'totalAbsoluteVarianceMinor');
  assertCanonicalNonEmptyString(payload.reason, 'reason');
}

function assertCanonicalAdjustmentCreatePayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, ADJUSTMENT_CREATE_PAYLOAD_KEYS, 'inventory adjustment create action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  assertCanonicalPositiveInteger(payload.itemId, 'itemId');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  assertCanonicalQuantityScale6Text(payload.qtyExact, 'qtyExact');
  assertCanonicalNonNegativeIntegerMinorText(payload.unitCostMinor, 'unitCostMinor');
  assertCanonicalNonNegativeIntegerMinorText(payload.amountMinor, 'amountMinor');
  assertCanonicalOpnameReasonCode(payload.reasonCode, 'reasonCode');
  assertCanonicalNonEmptyString(payload.note, 'note');
}

function assertCanonicalAdjustmentReversePayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, ADJUSTMENT_REVERSE_PAYLOAD_KEYS, 'inventory adjustment reversal action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  assertCanonicalNonEmptyString(payload.adjustmentId, 'adjustmentId');
  assertCanonicalNonEmptyString(payload.documentNo, 'documentNo');
  assertCanonicalPositiveInteger(payload.movementId, 'movementId');
  assertCanonicalQuantityScale6Text(payload.qtyExact, 'qtyExact');
  assertCanonicalNonNegativeIntegerMinorText(payload.unitCostMinor, 'unitCostMinor');
  assertCanonicalNonNegativeIntegerMinorText(payload.amountMinor, 'amountMinor');
  assertCanonicalOpnameReasonCode(payload.reasonCode, 'reasonCode');
  assertCanonicalNonEmptyString(payload.note, 'note');
}

const RETURN_CREATE_KEYS = ['actionType','version','referenceSaleRef','locationId','cashSessionId','reasonCategory','reasonNote','lines','refund','refundTotalMinor'] as const;
function assertCanonicalReturnCreatePayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, RETURN_CREATE_KEYS, 'sales return create action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'sales-return-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.referenceSaleRef, 'referenceSaleRef');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  if (payload.cashSessionId !== null) assertCanonicalPositiveInteger(payload.cashSessionId, 'cashSessionId');
  assertCanonicalNonEmptyString(payload.reasonCategory, 'reasonCategory');
  assertCanonicalNonEmptyString(payload.reasonNote, 'reasonNote');
  if (!Array.isArray(payload.lines) || payload.lines.length === 0 || payload.lines.length > 100) throw new TypeError('approval payload lines invalid');
  for (const line of payload.lines) {
    if (typeof line !== 'object' || line === null) throw new TypeError('approval payload line must be object');
    const row = line as Record<string, unknown>;
    assertCanonicalExactKeys(row, ['originalMovementId','qty','condition','inspectionNote'], 'return line');
    assertCanonicalPositiveInteger(row.originalMovementId, 'originalMovementId');
    if (typeof row.qty !== 'string' || !/^\d+\.\d{6}$/.test(row.qty)) throw new TypeError('approval payload qty must be fixed scale-6 decimal text');
    if (!['sellable','damaged'].includes(String(row.condition))) throw new TypeError('approval payload condition invalid');
    if (row.inspectionNote !== null && typeof row.inspectionNote !== 'string') throw new TypeError('approval payload inspectionNote invalid');
  }
  if (typeof payload.refund !== 'object' || payload.refund === null) throw new TypeError('approval payload refund must be object');
  const refund = payload.refund as Record<string, unknown>;
  assertCanonicalExactKeys(refund, ['channelCode','bankId','originalPaymentAllocationId'], 'return refund');
  assertCanonicalNonEmptyString(refund.channelCode, 'refund.channelCode');
  if (refund.bankId !== null) assertCanonicalPositiveInteger(refund.bankId, 'refund.bankId');
  if (refund.originalPaymentAllocationId !== null) assertCanonicalPositiveInteger(refund.originalPaymentAllocationId, 'refund.originalPaymentAllocationId');
  assertCanonicalIntegerMinorText(payload.refundTotalMinor, 'refundTotalMinor');
}
const RETURN_REVERSE_KEYS = ['actionType','version','returnId','returnRefId','refundTotalMinor','reason','cashSessionId'] as const;
function assertCanonicalReturnReversePayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, RETURN_REVERSE_KEYS, 'sales return reversal action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'sales-return-reversal-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.returnId, 'returnId'); assertCanonicalNonEmptyString(payload.returnRefId, 'returnRefId');
  assertCanonicalIntegerMinorText(payload.refundTotalMinor, 'refundTotalMinor'); assertCanonicalNonEmptyString(payload.reason, 'reason');
  if (payload.cashSessionId !== null) assertCanonicalPositiveInteger(payload.cashSessionId, 'cashSessionId');
}
const CLAIM_VERIFY_KEYS = ['actionType','version','claimId','refundAllocationId','returnRefId','amountMinor','verificationMethod','verificationReference','reason'] as const;
function assertCanonicalClaimVerifyPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, CLAIM_VERIFY_KEYS, 'refund claim verification action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'refund-claim-verify-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.claimId, 'claimId'); assertCanonicalNonEmptyString(payload.refundAllocationId, 'refundAllocationId'); assertCanonicalNonEmptyString(payload.returnRefId, 'returnRefId');
  assertCanonicalIntegerMinorText(payload.amountMinor, 'amountMinor');
  if (!['owner_attestation','bank_mutation_reference','provider_export_reference'].includes(String(payload.verificationMethod))) throw new TypeError('approval payload verificationMethod invalid');
  assertCanonicalNonEmptyString(payload.verificationReference, 'verificationReference'); assertCanonicalNonEmptyString(payload.reason, 'reason');
}

const CUSTOMER_CREDIT_HOLD_PAYLOAD_KEYS = ['actionType', 'version', 'customerId', 'policyVersion', 'active', 'reason', 'validUntil', 'locationId'] as const;

function assertCanonicalBusinessDate(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^(\d{4})-(\d{2})-(\d{2})$/.test(value)) throw new TypeError(`approval payload ${label} must be an ISO business date`);
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new TypeError(`approval payload ${label} must be an ISO business date`);
}

function assertCanonicalCustomerCreditHoldPayload(payload: Record<string, unknown>, actionType: string): void {
  assertCanonicalExactKeys(payload, CUSTOMER_CREDIT_HOLD_PAYLOAD_KEYS, 'customer credit hold action');
  if (payload.actionType !== actionType) throw new TypeError('approval payload actionType must match the request action type');
  if (payload.version !== 'customer-credit-hold-v1') throw new TypeError('approval payload version invalid');
  assertCanonicalNonEmptyString(payload.customerId, 'customerId');
  assertCanonicalPositiveInteger(payload.policyVersion, 'policyVersion');
  assertCanonicalPositiveInteger(payload.locationId, 'locationId');
  if (typeof payload.active !== 'boolean') throw new TypeError('approval payload active must be boolean');
  assertCanonicalNonEmptyString(payload.reason, 'reason');
  if (String(payload.reason).length > 500) throw new TypeError('approval payload reason must be at most 500 characters');
  if (payload.validUntil !== null) assertCanonicalBusinessDate(payload.validUntil, 'validUntil');
  if (payload.active === false && payload.validUntil !== null) throw new TypeError('approval payload validUntil must be null when clearing hold');
}

const CANONICAL_APPROVAL_PAYLOAD_VALIDATORS: Readonly<Record<string, CanonicalApprovalPayloadValidator>> = Object.freeze({
  'sale.price_override': assertCanonicalSalePriceOverridePayload,
  'sale.credit_create': assertCanonicalSaleCreditPayload,
  'piutang.payment.backdate': assertCanonicalReceivableBackdatePayload,
  'piutang.payment.reverse': assertCanonicalReceivableReversalPayload,
  'inventory.opname.post': assertCanonicalOpnamePostPayload,
  'inventory.adjustment.create': assertCanonicalAdjustmentCreatePayload,
  'inventory.adjustment.reverse': assertCanonicalAdjustmentReversePayload,
  'accounting.journal.reverse': assertCanonicalAccountingJournalPayload,
  'accounting.journal.correct': assertCanonicalAccountingJournalPayload,
  'accounting.drawer_variance_decision': assertCanonicalDrawerVariancePayload,
  'accounting.cutover.post': assertCanonicalCutoverPayload,
  'sales_return.create': assertCanonicalReturnCreatePayload,
  'sales_return.reverse': assertCanonicalReturnReversePayload,
  'sales_return.claim.verify': assertCanonicalClaimVerifyPayload,
  'customer.credit_hold.write': assertCanonicalCustomerCreditHoldPayload,
});

export function assertCanonicalApprovalPayload(actionType: string, payload: Record<string, unknown>): void {
  const validator = CANONICAL_APPROVAL_PAYLOAD_VALIDATORS[actionType];
  if (validator === undefined) throw new TypeError('unsupported approval action type');
  validator(payload, actionType);
}

function toRecord(row: ApprovalRow): ApprovalRecord {
  return {
    id: row.id,
    actionType: row.action_type,
    status: row.status,
    payloadHash: row.payload_hash,
    payloadSnapshot: parsePayloadSnapshot(row.payload_snapshot_json),
    payloadSummary: parseSummary(row.payload_summary_json),
    requesterUserId: row.requester_user_id,
    requesterDeviceId: row.requester_device_id,
    requesterLocationId: row.requester_location_id,
    requestReason: row.request_reason,
    requestedAt: row.requested_at,
    expiresAt: row.expires_at,
    approverUserId: row.approver_user_id,
    approverDeviceId: row.approver_device_id,
    decisionReason: row.decision_reason,
    decidedAt: row.decided_at,
    codeExpiresAt: row.code_expires_at,
    wrongAttempts: Number(row.wrong_attempts),
    consumedAt: row.consumed_at,
    consumedBy: row.consumed_by,
    revokedAt: row.revoked_at,
    revokedBy: row.revoked_by,
    revokeReason: row.revoke_reason,
  };
}

function parseTime(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function isClockExpired(expiresAt: string, nowMs: number): boolean {
  // Consistent with session semantics: validity requires expires_at strictly after now.
  return !(parseTime(expiresAt) > nowMs);
}

function transitionToExpired(db: DatabaseSync, row: ApprovalRow): boolean {
  const result = db.prepare(`
    UPDATE approvals
    SET status = 'expired'
    WHERE id = ? AND status IN ('pending', 'approved')
  `).run(row.id);
  if (Number(result.changes) !== 1) return false;
  writeAuditEvent(db, {
    actor: null,
    action: 'approval.expired',
    objectType: 'approval',
    objectId: row.id,
    outcome: 'success',
    approvalId: row.id,
    before: { status: row.status },
    after: { status: 'expired' },
  });
  return true;
}

function auditDecisionDenied(
  db: DatabaseSync,
  actor: ActorContext,
  approvalId: string,
  reason: string,
  after?: Record<string, unknown>,
): void {
  writeAuditEvent(db, {
    actor,
    action: 'approval.decide_denied',
    objectType: 'approval',
    objectId: approvalId,
    outcome: 'denied',
    reason,
    approvalId,
    after,
  });
}

function auditCancelDenied(
  db: DatabaseSync,
  actor: ActorContext,
  approvalId: string,
  reason: string,
  after?: Record<string, unknown>,
): void {
  writeAuditEvent(db, {
    actor,
    action: 'approval.cancel_denied',
    objectType: 'approval',
    objectId: approvalId,
    outcome: 'denied',
    reason,
    approvalId,
    after,
  });
}

function auditRevokeDenied(
  db: DatabaseSync,
  actor: ActorContext,
  approvalId: string,
  reason: string,
  after?: Record<string, unknown>,
): void {
  writeAuditEvent(db, {
    actor,
    action: 'approval.revoke_denied',
    objectType: 'approval',
    objectId: approvalId,
    outcome: 'denied',
    reason,
    approvalId,
    after,
  });
}

function decideCapabilityKey(actionType: string): string {
  return `approval.decide.${actionType}`;
}

/**
 * Location scope the approval payload binds, or null when the stored payload
 * cannot prove one. Decide/revoke authority is scoped to the location the
 * exception will operate on — an approver of one branch must not approve or
 * revoke another branch's overrides — so the capability check runs against
 * this payload location through the same canAccessLocation semantics the rest
 * of the system uses. Extraction is fail-closed by contract: a missing,
 * non-integer, non-positive, or unparseable payload location yields null and
 * the caller must deny, because an exception whose operating location cannot
 * be proven has no scope in which anyone is authorized to grant it.
 */
function payloadLocationScope(row: ApprovalRow): number | null {
  let payload: Record<string, unknown>;
  try {
    payload = parsePayloadSnapshot(row.payload_snapshot_json);
  } catch {
    return null;
  }
  const locationId = payload.locationId;
  if (typeof locationId !== 'number' || !Number.isSafeInteger(locationId) || locationId <= 0) return null;
  return locationId;
}

function assertCapability(db: DatabaseSync, actor: ActorContext, key: string): void {
  const access = requireCapability(db, actor, key);
  if (!access.allowed) throw new Error(ACCESS_DENIED_MESSAGE);
}

function snapshotValidActor(actor: unknown): ActorContext {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor must be an object');
  const candidate = actor as Partial<ActorContext>;
  const userId = candidate.userId;
  const sessionId = candidate.sessionId;
  const deviceId = candidate.deviceId;
  if (typeof userId !== 'string' || typeof sessionId !== 'string' || typeof deviceId !== 'string') {
    throw new TypeError('actor context is incomplete');
  }
  assertIdentifierLength(userId, 'actor user id');
  assertIdentifierLength(sessionId, 'actor session id');
  assertIdentifierLength(deviceId, 'actor device id');
  // Snapshot the actor once after validation. The three identifiers above are
  // the actor strings this service persists; copying the context into a private
  // plain object prevents mutating getters from presenting a short validated
  // value and a different oversized value to later authorization/audit use.
  return {
    userId,
    username: candidate.username,
    displayName: candidate.displayName,
    sessionId,
    deviceId,
    deviceType: candidate.deviceType,
    locationId: candidate.locationId,
    roles: candidate.roles,
    isRemote: candidate.isRemote,
    authVersion: candidate.authVersion,
    credentialKind: candidate.credentialKind,
  } as ActorContext;
}

// ---------------------------------------------------------------------------
// requestApproval
// ---------------------------------------------------------------------------

export function requestApproval(db: DatabaseSync, actor: ActorContext, input: ApprovalRequestInput): ApprovalRecord {
  if (typeof input !== 'object' || input === null) throw new TypeError('approval request input must be an object');
  // Snapshot caller-controlled scalar fields before validating them. Validated
  // local primitives, rather than repeatable object getters, are what all later
  // persistence and audit writes use.
  const actionType = input.actionType;
  const payload = input.payload;
  const reasonInput = input.reason;
  const summary = input.summary;
  assertValidActionType(actionType);
  if (!isPlainObject(payload)) throw new TypeError('approval payload must be a plain object');
  assertReasonInput(reasonInput, 'approval request reason');
  if (summary !== undefined && !isPlainObject(summary)) throw new TypeError('approval summary must be a plain object');
  actor = snapshotValidActor(actor);
  assertCapability(db, actor, 'approval.request');

  const reason = reasonInput.trim();
  // Canonicalize the requester-controlled summary once as well. Besides making
  // mutation-safe plain JSON the stored form, this applies the same depth,
  // breadth/item, string, node, key, and serialized-byte rejection caps as the
  // payload contract instead of truncating and hiding oversized context.
  const requesterSummary = canonicalSummaryObject(summary);
  // Canonicalize exactly once: both the stored snapshot and the bound hash derive
  // from this single representation, so a mutating getter cannot split them.
  // Validate the parsed canonical bytes rather than the caller object. That keeps
  // the single-read getter invariant while ensuring the exact representation
  // persisted below is the representation the action validator accepted.
  const payloadSnapshot = canonicalJson(payload);
  assertCanonicalApprovalPayload(actionType, parsePayloadSnapshot(payloadSnapshot));
  const payloadHash = sha256Hex(payloadSnapshot);
  const payloadSummary = { ...requesterSummary, actionType, reason };

  return withinTransaction(db, () => {
    const id = `${APPROVAL_ID_PREFIX}${randomUUID()}`;
    const payloadVersion = db.prepare("SELECT 1 FROM pragma_table_info('auth_policy_rules') WHERE name='limit_value_minor'").get() === undefined
      ? CANONICAL_PAYLOAD_VERSION
      : EXACT_MONEY_PAYLOAD_VERSION;
    const nowMs = Date.now();
    const requestedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + codeExpiryMinutes(db) * 60_000).toISOString();
    db.prepare(`
      INSERT INTO approvals(
        id, action_type, status, payload_version, payload_hash, payload_snapshot_json, payload_summary_json,
        requester_user_id, requester_session_id, requester_device_id, requester_location_id,
        request_reason, requested_at, expires_at
      ) VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      actionType,
      payloadVersion,
      payloadHash,
      payloadSnapshot,
      JSON.stringify(payloadSummary),
      actor.userId,
      actor.sessionId,
      actor.deviceId,
      actor.locationId,
      reason,
      requestedAt,
      expiresAt,
    );
    writeAuditEvent(db, {
      actor,
      action: 'approval.requested',
      objectType: 'approval',
      objectId: id,
      outcome: 'success',
      approvalId: id,
      after: { approvalId: id, actionType, status: 'pending', payloadHash, reason, expiresAt },
    });
    const row = readApproval(db, id);
    if (!row) throw new Error('approval insert failed');
    return toRecord(row);
  });
}

// ---------------------------------------------------------------------------
// decideApproval
// ---------------------------------------------------------------------------

type DecisionOutcome =
  | { kind: 'error'; message: string }
  | { kind: 'decided'; record: ApprovalRecord; code?: string };

type DecisionGateResult =
  | { ok: true; row: ApprovalRow }
  | { ok: false; message: string; auditReason: string; after?: Record<string, unknown> };

/**
 * Ordered decision-target gate shared by the HTTP reauth boundary and the
 * mutation itself. The target row must be read to derive its scope, but the
 * externally thrown result treats an unreadable scope exactly like a missing
 * row: capability/location authorization happens before expiry or lifecycle
 * status is evaluated, so out-of-scope probes cannot distinguish existence,
 * expiry, or terminal state. Audit keeps the truthful internal denial reason;
 * the caller-visible error is intentionally uniform.
 */
function evaluateDecisionTarget(db: DatabaseSync, actor: ActorContext, approvalId: string): DecisionGateResult {
  const row = readApproval(db, approvalId);
  if (!row) return { ok: false, message: 'approval not found', auditReason: 'approval not found' };

  const payloadLocationId = payloadLocationScope(row);
  if (payloadLocationId === null) {
    return {
      ok: false,
      message: 'approval not found',
      auditReason: 'approval payload location is invalid',
      after: { status: row.status, actionType: row.action_type },
    };
  }
  const access = requireCapability(db, actor, decideCapabilityKey(row.action_type), { locationId: payloadLocationId });
  if (!access.allowed) {
    return {
      ok: false,
      message: 'approval not found',
      auditReason: ACCESS_DENIED_MESSAGE,
      after: { status: row.status, actionType: row.action_type },
    };
  }

  if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, Date.now())) {
    transitionToExpired(db, row);
    return { ok: false, message: 'approval expired', auditReason: 'approval expired', after: { status: 'expired' } };
  }
  if (row.status !== 'pending') {
    return { ok: false, message: 'approval is not pending', auditReason: 'approval is not pending', after: { status: row.status } };
  }
  if (row.requester_user_id === actor.userId) {
    return {
      ok: false,
      message: 'requester cannot decide their own approval request',
      auditReason: 'requester cannot decide their own approval request',
      after: { status: row.status },
    };
  }
  return { ok: true, row };
}

function writeDecisionGateDenial(db: DatabaseSync, actor: ActorContext, approvalId: string, result: Extract<DecisionGateResult, { ok: false }>): void {
  auditDecisionDenied(db, actor, approvalId, result.auditReason, result.after);
}

/**
 * Validates that the actor may reauthenticate for a decision against this
 * target. This preflight performs no decision mutation; the mutation path
 * re-evaluates the same gate inside its own transaction after reauth because
 * lifecycle state can race between the two phases.
 */
export function assertApprovalDecisionTarget(db: DatabaseSync, actor: ActorContext, approvalId: string): void {
  assertApprovalIdInput(approvalId);
  actor = snapshotValidActor(actor);
  const result = withinTransaction(db, () => {
    const evaluation = evaluateDecisionTarget(db, actor, approvalId);
    if (!evaluation.ok) writeDecisionGateDenial(db, actor, approvalId, evaluation);
    return evaluation;
  });
  if (!result.ok) throw new Error(result.message);
}

export function decideApproval(
  db: DatabaseSync,
  actor: ActorContext,
  approvalId: string,
  decision: 'approve' | 'reject',
  reason: string,
): { approval: ApprovalRecord; code?: string } {
  assertApprovalIdInput(approvalId);
  if (decision !== 'approve' && decision !== 'reject') throw new TypeError('approval decision must be approve or reject');
  assertReasonInput(reason, 'approval decision reason');
  actor = snapshotValidActor(actor);
  const normalizedReason = reason.trim();

  const outcome = withinTransaction(db, (): DecisionOutcome => {
    const deny = (message: string, after?: Record<string, unknown>): DecisionOutcome => {
      auditDecisionDenied(db, actor, approvalId, message, after);
      return { kind: 'error', message };
    };
    const gate = evaluateDecisionTarget(db, actor, approvalId);
    if (!gate.ok) {
      writeDecisionGateDenial(db, actor, approvalId, gate);
      return { kind: 'error', message: gate.message };
    }
    const row = gate.row;

    const nowMs = Date.now();
    const decidedAt = new Date(nowMs).toISOString();
    if (decision === 'approve') {
      const code = String(randomInt(0, CODE_SPACE)).padStart(CODE_DIGITS, '0');
      const codeSalt = randomBytes(16).toString('base64url');
      // Canonical approval code digest encoding: UTF-8 `${salt}:${code}`, lowercase hex SHA-256.
      const codeHash = sha256Hex(`${codeSalt}:${code}`);
      const codeExpiresAt = new Date(nowMs + codeExpiryMinutes(db) * 60_000).toISOString();
      // Post-approval the approval object's validity window is exactly the code
      // validity window: the owner-approved 10 minute one-time code expiry is the
      // operative constraint, so expires_at moves to the code expiry at decision time.
      const updated = db.prepare(`
        UPDATE approvals
        SET status = 'approved',
            approver_user_id = ?, approver_session_id = ?, approver_device_id = ?,
            decision_reason = ?, decided_at = ?,
            code_hash = ?, code_salt = ?, code_expires_at = ?, expires_at = ?
        WHERE id = ? AND status = 'pending'
      `).run(
        actor.userId,
        actor.sessionId,
        actor.deviceId,
        normalizedReason,
        decidedAt,
        codeHash,
        codeSalt,
        codeExpiresAt,
        codeExpiresAt,
        row.id,
      );
      if (Number(updated.changes) !== 1) return { kind: 'error', message: 'approval is not pending' };
      writeAuditEvent(db, {
        actor,
        action: 'approval.approved',
        objectType: 'approval',
        objectId: row.id,
        outcome: 'success',
        approvalId: row.id,
        before: { status: 'pending' },
        after: { status: 'approved', approverUserId: actor.userId, decisionReason: normalizedReason, expiresAt: codeExpiresAt },
      });
      const decidedRow = readApproval(db, row.id);
      if (!decidedRow) return { kind: 'error', message: 'approval not found' };
      return { kind: 'decided', record: toRecord(decidedRow), code };
    }

    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'rejected',
          approver_user_id = ?, approver_session_id = ?, approver_device_id = ?,
          decision_reason = ?, decided_at = ?
      WHERE id = ? AND status = 'pending'
    `).run(actor.userId, actor.sessionId, actor.deviceId, normalizedReason, decidedAt, row.id);
    if (Number(updated.changes) !== 1) return { kind: 'error', message: 'approval is not pending' };
    writeAuditEvent(db, {
      actor,
      action: 'approval.rejected',
      objectType: 'approval',
      objectId: row.id,
      outcome: 'success',
      approvalId: row.id,
      before: { status: 'pending' },
      after: { status: 'rejected', approverUserId: actor.userId, decisionReason: normalizedReason },
    });
    const decidedRow = readApproval(db, row.id);
    if (!decidedRow) return { kind: 'error', message: 'approval not found' };
    return { kind: 'decided', record: toRecord(decidedRow) };
  });

  if (outcome.kind === 'error') throw new Error(outcome.message);
  return { approval: outcome.record, code: outcome.code };
}

// ---------------------------------------------------------------------------
// queue/detail read models
// ---------------------------------------------------------------------------

const APPROVAL_STATUSES: readonly ApprovalStatus[] = Object.freeze([
  'pending',
  'approved',
  'rejected',
  'expired',
  'cancelled',
  'revoked',
  'consumed',
]);

export interface ApprovalQueueFilter {
  status?: ApprovalStatus;
}

function assertApprovalQueueFilter(filter: ApprovalQueueFilter): ApprovalQueueFilter {
  if (typeof filter !== 'object' || filter === null || Array.isArray(filter)) {
    throw new TypeError('approval queue filter must be an object');
  }
  // Snapshot once so a mutating getter cannot present one status to validation
  // and another to the query below.
  const status = filter.status;
  for (const key of Object.keys(filter)) {
    if (key !== 'status') throw new TypeError('approval queue filter contains unknown fields');
  }
  if (status !== undefined && !APPROVAL_STATUSES.includes(status)) {
    throw new TypeError('approval queue status is invalid');
  }
  return status === undefined ? {} : { status };
}

function assertApprovalReadCapability(db: DatabaseSync, actor: ActorContext): void {
  const access = requireCapability(db, actor, 'approval.read');
  if (!access.allowed) throw new Error(ACCESS_DENIED_MESSAGE);
}

/**
 * Queue worklist authorization. `approval.read` is the visibility gate, but the
 * queue itself is an approver worklist: rows are included only when the same
 * granular, payload-location-scoped decide capability used by decide/revoke is
 * effective. Rows whose bound location cannot be proven fail closed and are
 * omitted for everyone.
 */
function canActorDecideRow(db: DatabaseSync, actor: ActorContext, row: ApprovalRow): boolean {
  const locationId = payloadLocationScope(row);
  if (locationId === null) return false;
  return requireCapability(db, actor, decideCapabilityKey(row.action_type), { locationId }).allowed;
}

export const APPROVAL_QUEUE_PAGE_SIZE = 100;
const APPROVAL_QUEUE_SCAN_BATCH_SIZE = 100;
const APPROVAL_QUEUE_MAX_SCAN_ROWS = 500;
const APPROVAL_QUEUE_EXPIRY_BATCH_SIZE = 100;
const APPROVAL_DECIDE_PERMISSION_PREFIX = 'approval.decide.';

// SQL extraction of the payload-bound location. json_valid guards both path
// operations so a corrupted snapshot can never error the whole queue read. The
// type discriminator is as important as the extracted value: SQLite has no
// boolean storage type, so json_extract(true) returns integer 1, and a real
// JSON 1.0 compares numerically equal to integer location 1 even though neither
// shape is an exact JSON integer. Only json_type='integer' may enter the
// location equality prefilter; every boolean, real, text, object, array, null,
// missing, or malformed shape fails closed exactly like payloadLocationScope
// does in JavaScript.
const QUEUE_LOCATION_EXTRACT_SQL = "CASE WHEN json_valid(payload_snapshot_json) THEN json_extract(payload_snapshot_json, '$.locationId') END";
const QUEUE_LOCATION_TYPE_SQL = "CASE WHEN json_valid(payload_snapshot_json) THEN json_type(payload_snapshot_json, '$.locationId') END";

function registeredDecideActionTypes(): string[] {
  return PERMISSION_KEYS
    .filter((key) => key.startsWith(APPROVAL_DECIDE_PERMISSION_PREFIX))
    .map((key) => key.slice(APPROVAL_DECIDE_PERMISSION_PREFIX.length));
}

interface QueueScopeDiscrimination {
  where: string;
  args: Array<string | number>;
}

/**
 * Decide-scope discrimination computed once per queue read and pushed into
 * the query layer. The location dimension follows the same enumeration
 * pattern as the operational read models: locations are small master data, so
 * the exact accessible set is computed through the authoritative
 * canAccessLocation semantics (user scope mode, selected scopes, device
 * location binding, existence) rather than re-derived approximately in SQL.
 * The action-type dimension probes every registered `approval.decide.*` key
 * at the actor's accessible locations and keeps the type when any probe
 * allows it. Under the current capability model the type dimension is
 * location-independent (grant/deny evaluation, PIN restriction, and
 * remote-restriction never vary by location; only canAccessLocation does), so
 * the first probe settles every type and the Cartesian filter (decidable
 * types × accessible locations) is an exact pre-filter for the authoritative
 * per-row canActorDecideRow check. The multi-location probe is deliberate
 * hardening: even if a future grant model became location-dependent, a
 * visible row always passes its own (type, location) probe pair, so the
 * pre-filter can never produce false negatives — at worst noise, which the
 * per-row check still rejects. Rows with unregistered or undecidable action
 * types, inaccessible or unproven payload locations, and malformed payload
 * locations are excluded in SQL before any row is scanned, so out-of-scope
 * volume can never consume scan budget.
 */
function queueScopeDiscrimination(db: DatabaseSync, actor: ActorContext): QueueScopeDiscrimination | null {
  const locationIds = (db.prepare('SELECT id FROM locations ORDER BY id ASC').all() as Array<{ id: number }>)
    .map((row) => Number(row.id))
    .filter((locationId) => canAccessLocation(db, actor, locationId));
  if (locationIds.length === 0) return null;
  const actionTypes = registeredDecideActionTypes()
    .filter((actionType) => locationIds.some((locationId) => requireCapability(db, actor, decideCapabilityKey(actionType), { locationId }).allowed));
  if (actionTypes.length === 0) return null;
  const typePlaceholders = actionTypes.map(() => '?').join(', ');
  const locationPlaceholders = locationIds.map(() => '?').join(', ');
  return {
    where: `(action_type IN (${typePlaceholders})) AND ((${QUEUE_LOCATION_TYPE_SQL}) = 'integer') AND ((${QUEUE_LOCATION_EXTRACT_SQL}) IN (${locationPlaceholders}))`,
    args: [...actionTypes, ...locationIds],
  };
}

function expireApprovalsBatch(db: DatabaseSync, limit: number, nowMs = Date.now()): number {
  return withinTransaction(db, () => {
    const candidates = db.prepare(`
      SELECT id, status, expires_at
      FROM approvals
      WHERE status IN ('pending', 'approved')
      ORDER BY expires_at ASC, id ASC
      LIMIT ?
    `).all(limit) as Array<Pick<ApprovalRow, 'id' | 'status' | 'expires_at'>>;
    let expired = 0;
    for (const candidate of candidates) {
      if (!isClockExpired(candidate.expires_at, nowMs)) break;
      const row = readApproval(db, candidate.id);
      if (row && transitionToExpired(db, row)) expired += 1;
    }
    return expired;
  });
}

function logicalQueueStatusWhere(status: ApprovalStatus | undefined, nowIso: string): { where: string; args: string[] } {
  if (status === undefined) return { where: '', args: [] };
  if (status === 'pending' || status === 'approved') {
    return { where: "status = ? AND expires_at > ?", args: [status, nowIso] };
  }
  if (status === 'expired') {
    return { where: "(status = 'expired' OR (status IN ('pending', 'approved') AND expires_at <= ?))", args: [nowIso] };
  }
  return { where: 'status = ?', args: [status] };
}

/**
 * Bounded operator worklist read. The first page is at most 100 visible rows
 * in FIFO `requested_at,id` order. Decide scope is discriminated inside the
 * query layer — the exact decidable action types and accessible locations are
 * filtered in SQL — so out-of-scope noise is never scanned at all: arbitrary
 * volumes of undecidable-action or inaccessible-location rows can neither
 * hide nor starve in-scope pending work. The scan still proceeds in bounded
 * 100-row keyset batches with the 500-row scan budget as defense in depth,
 * but that budget now binds only exact pre-filtered in-scope candidates,
 * which are visible almost without exception, so a page fills within one or
 * two batches. Lazy expiry on this read is likewise amortized in batches of
 * at most 100 transitions per sweep instead of turning one queue read into an
 * unbounded mass write.
 */
export function listApprovalQueue(
  db: DatabaseSync,
  actor: ActorContext,
  filter: ApprovalQueueFilter = {},
): ApprovalRecord[] {
  const normalizedFilter = assertApprovalQueueFilter(filter);
  actor = snapshotValidActor(actor);
  assertApprovalReadCapability(db, actor);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  expireApprovalsBatch(db, APPROVAL_QUEUE_EXPIRY_BATCH_SIZE, nowMs);

  const scope = queueScopeDiscrimination(db, actor);
  if (scope === null) return [];

  const logical = logicalQueueStatusWhere(normalizedFilter.status, nowIso);
  const visible: ApprovalRecord[] = [];
  let cursorRequestedAt: string | null = null;
  let cursorId: string | null = null;
  let scanned = 0;
  while (visible.length < APPROVAL_QUEUE_PAGE_SIZE && scanned < APPROVAL_QUEUE_MAX_SCAN_ROWS) {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (logical.where !== '') {
      clauses.push(`(${logical.where})`);
      args.push(...logical.args);
    }
    clauses.push(`(${scope.where})`);
    args.push(...scope.args);
    if (cursorRequestedAt !== null && cursorId !== null) {
      clauses.push('(requested_at > ? OR (requested_at = ? AND id > ?))');
      args.push(cursorRequestedAt, cursorRequestedAt, cursorId);
    }
    const rows = db.prepare(`
      SELECT * FROM approvals
      ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
      ORDER BY requested_at ASC, id ASC
      LIMIT ?
    `).all(...args, APPROVAL_QUEUE_SCAN_BATCH_SIZE) as unknown as ApprovalRow[];
    if (rows.length === 0) break;
    scanned += rows.length;
    for (const originalRow of rows) {
      let row = originalRow;
      if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, nowMs)) {
        // Expired reads can select clock-expired rows not yet reached by the
        // amortized sweep. Transition only the bounded scanned row atomically
        // with its lifecycle audit, then read the truthful representation.
        row = withinTransaction(db, () => {
          transitionToExpired(db, row);
          return readApproval(db, row.id) ?? row;
        });
      }
      if (visible.length < APPROVAL_QUEUE_PAGE_SIZE && canActorDecideRow(db, actor, row)) {
        visible.push(toRecord(row));
      }
    }
    const last = rows[rows.length - 1];
    cursorRequestedAt = last.requested_at;
    cursorId = last.id;
    if (rows.length < APPROVAL_QUEUE_SCAN_BATCH_SIZE) break;
  }
  return visible;
}

/**
 * Detail read for `approval.read` plus the same decide action/location scope
 * as the queue. Scope is evaluated before lazy expiry: an out-of-scope id is
 * externally identical to a missing id and cannot even cause lifecycle writes.
 */
export function readApprovalDetail(db: DatabaseSync, actor: ActorContext, approvalId: string): ApprovalRecord {
  assertApprovalIdInput(approvalId);
  actor = snapshotValidActor(actor);
  assertApprovalReadCapability(db, actor);
  let row = readApproval(db, approvalId);
  if (!row || !canActorDecideRow(db, actor, row)) throw new Error('approval not found');
  if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, Date.now())) {
    row = withinTransaction(db, () => {
      transitionToExpired(db, row as ApprovalRow);
      return readApproval(db, (row as ApprovalRow).id) ?? row;
    }) as ApprovalRow;
  }
  return toRecord(row);
}

/**
 * HTTP cancel surface orchestration. The wire endpoint is singular, but the
 * underlying lifecycle operation is requester-cancel for the requester and
 * capability-scoped revoke for everyone else. Branching before invoking either
 * transition prevents a revoker from first generating a false cancel_denied
 * audit merely because the endpoint shares one URL.
 */
export function cancelOrRevokeApproval(
  db: DatabaseSync,
  actor: ActorContext,
  approvalId: string,
  reason?: string,
): ApprovalRecord {
  assertApprovalIdInput(approvalId);
  actor = snapshotValidActor(actor);
  const row = readApproval(db, approvalId);
  if (!row) throw new Error('approval not found');
  if (row.requester_user_id === actor.userId) return cancelApproval(db, actor, approvalId);
  return revokeApproval(db, actor, approvalId, reason ?? '');
}

// ---------------------------------------------------------------------------
// consumption validation
// ---------------------------------------------------------------------------

interface NormalizedConsumeInput {
  approvalId: string;
  code: string;
  actionType: string;
  payload: unknown;
  actor: ActorContext;
  idempotencyKey: string;
}

function validateConsumeInputShape(input: ApprovalConsumeInput): NormalizedConsumeInput {
  if (typeof input !== 'object' || input === null) throw new TypeError('approval consume input must be an object');
  // Snapshot every caller-controlled scalar exactly once so the precise values
  // validated here are the values used for lookup, marker binding, persistence,
  // and audit correlation later.
  const approvalId = input.approvalId;
  const code = input.code;
  const actionType = input.actionType;
  const payload = input.payload;
  const idempotencyKey = input.idempotencyKey;
  assertApprovalIdInput(approvalId);
  // Consume V1 always requires the one-time numeric code; there is no same-device bypass.
  if (typeof code !== 'string') throw new TypeError('approval code must be a string');
  assertValidActionType(actionType);
  if (!isPlainObject(payload)) throw new TypeError('approval payload must be a plain object');
  if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
    throw new TypeError('consume idempotency key must be non-empty');
  }
  assertIdentifierLength(idempotencyKey, 'consume idempotency key');
  const actor = snapshotValidActor(input.actor);
  return {
    approvalId,
    code,
    actionType,
    payload,
    actor,
    idempotencyKey,
  };
}

type ConsumptionEvaluation =
  | { ok: true; row: ApprovalRow; payloadHash: string }
  | { ok: false; message: string; details?: Record<string, unknown>; presentedValidationMarker?: string };

// Validation proof state is deliberately database-persisted only. Consumption of
// the proof is part of the caller's business transaction: success atomically
// replaces it with the final consume idempotency record, while a committed failed
// consume clears it with its denial audit. If that caller transaction rolls back,
// neither the business effect nor the proof invalidation happened, so the same
// still-valid proof may authorize the exact retry. This preserves one-time
// committed consumption without process-local restart behavior.

function validationExpiryMs(row: ApprovalRow): number {
  return parseTime(row.code_expires_at ?? row.expires_at);
}

function validationExpiryText(expiresAtMs: number): string {
  return String(Math.trunc(expiresAtMs)).padStart(VALIDATION_MARKER_EXPIRY_LENGTH, '0');
}

function validationMarkerPrefixFor(payloadHash: string, input: NormalizedConsumeInput, expiresAtMs: number): string {
  // Every bound component is represented by a fixed-length digest so the marker is
  // compact, unambiguous, and does not duplicate session identifiers in the row.
  return [
    VALIDATION_MARKER_PREFIX,
    payloadHash,
    sha256Hex(input.idempotencyKey),
    sha256Hex(input.actor.userId),
    sha256Hex(input.actor.sessionId),
    validationExpiryText(expiresAtMs),
  ].join(':') + ':';
}

function newValidationMarker(payloadHash: string, input: NormalizedConsumeInput, expiresAtMs: number): string {
  // The marker is deliberately distinct from the final idempotency record. It binds
  // the immutable payload hash, caller consumption key, actor user/session, and
  // validation expiry, while the random nonce makes every successful preflight a
  // fresh proof.
  return `${validationMarkerPrefixFor(payloadHash, input, expiresAtMs)}${randomUUID()}`;
}

function validationMarkerMatches(row: ApprovalRow, input: NormalizedConsumeInput, payloadHash: string, nowMs: number): boolean {
  const marker = row.consume_idempotency_key;
  if (marker === null) return false;
  const expiresAtMs = validationExpiryMs(row);
  if (!(expiresAtMs > nowMs)) return false;
  const expectedPrefix = validationMarkerPrefixFor(payloadHash, input, expiresAtMs);
  return marker.startsWith(expectedPrefix)
    && marker.length === expectedPrefix.length + VALIDATION_MARKER_NONCE_LENGTH;
}

function invalidatePresentedValidationMarker(db: DatabaseSync, approvalId: string, marker: string | undefined): void {
  if (marker === undefined) return;
  db.prepare(`
    UPDATE approvals
    SET consume_idempotency_key = NULL
    WHERE id = ? AND status = 'approved' AND consumed_at IS NULL AND consume_idempotency_key = ?
  `).run(approvalId, marker);
}

// Consume audit events deliberately carry no correlation identifier and no
// key-derived payload facts. The consume idempotency key is caller-controlled
// operational material that can embed the presented approval code (a natural
// client key design), so any unkeyed fingerprint of it is a 1e6 brute-force
// oracle while the approval remains active — redacting only the presented
// fragment is cosmetic, because a wrong attempt leaves the embedded correct
// code inside the hashed input. The forensic record is the approval id,
// action, actor, and outcome here plus the approval row's own committed state
// transition; that transition, not code-derived audit material, is the
// consumption proof.
function auditConsumeDenied(
  db: DatabaseSync,
  input: NormalizedConsumeInput,
  reason: string,
  after: Record<string, unknown>,
): void {
  writeAuditEvent(db, {
    actor: input.actor,
    action: 'approval.consume_denied',
    objectType: 'approval',
    objectId: input.approvalId,
    outcome: 'denied',
    reason,
    approvalId: input.approvalId,
    after,
  });
}

function denialDetails(phase: 'validate' | 'consume', outcome: { details?: Record<string, unknown> }): Record<string, unknown> {
  return { phase, ...(outcome.details ?? {}) };
}

/**
 * Evaluates whether the consume input may proceed against the current row.
 * In `preflight` mode wrong-attempt increments and lazy expiry transitions are
 * written in the independent preflight transaction. In `inline` mode no code
 * comparison may even begin unless a matching committed preflight marker exists;
 * otherwise a caller transaction could use rollback as a free code oracle.
 * Denial audit writes are performed by the caller so exactly one denial event is
 * emitted for each validate/consume outcome.
 */
function evaluateConsumption(db: DatabaseSync, input: NormalizedConsumeInput, mode: 'preflight' | 'inline'): ConsumptionEvaluation {
  const access = requireCapability(db, input.actor, 'approval.request');
  if (!access.allowed) return { ok: false, message: ACCESS_DENIED_MESSAGE };

  const row = readApproval(db, input.approvalId);
  if (!row) return { ok: false, message: 'approval not found' };
  if (row.action_type !== input.actionType) return { ok: false, message: 'approval action type mismatch' };

  const nowMs = Date.now();
  if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, nowMs)) {
    if (mode === 'preflight') transitionToExpired(db, row);
    return { ok: false, message: 'approval expired' };
  }
  if (row.status === 'expired') return { ok: false, message: 'approval expired' };
  if (row.status === 'consumed') return { ok: false, message: 'approval already consumed' };
  if (row.status !== 'approved') return { ok: false, message: `approval cannot be consumed while ${row.status}` };

  if (row.payload_version !== CANONICAL_PAYLOAD_VERSION && row.payload_version !== EXACT_MONEY_PAYLOAD_VERSION) return { ok: false, message: 'approval payload version is unsupported' };
  const payloadHash = canonicalPayloadHash(input.payload);
  if (payloadHash !== row.payload_hash) {
    return { ok: false, message: 'approval payload mismatch', details: { attemptedPayloadHash: payloadHash } };
  }

  if (Number(row.wrong_attempts) >= maxWrongAttempts(db)) return { ok: false, message: 'approval code locked' };
  let presentedValidationMarker: string | undefined;
  if (mode === 'inline') {
    if (!validationMarkerMatches(row, input, payloadHash, nowMs)) {
      return { ok: false, message: 'approval consumption validation missing' };
    }
    presentedValidationMarker = row.consume_idempotency_key ?? undefined;
  }
  const proofSpentDetail = mode === 'inline' ? { validationProofSpent: true } : {};
  if (row.code_hash === null || row.code_salt === null) {
    return { ok: false, message: 'invalid approval code', details: proofSpentDetail, presentedValidationMarker };
  }
  if (row.code_expires_at !== null && isClockExpired(row.code_expires_at, nowMs)) {
    return { ok: false, message: 'approval expired', details: proofSpentDetail, presentedValidationMarker };
  }

  const candidateHash = sha256Hex(`${row.code_salt}:${input.code}`);
  if (!hashEquals(row.code_hash, candidateHash)) {
    let wrongAttempts: number | undefined;
    if (mode === 'preflight') {
      wrongAttempts = Number(row.wrong_attempts) + 1;
      db.prepare('UPDATE approvals SET wrong_attempts = wrong_attempts + 1 WHERE id = ?').run(row.id);
    }
    const details = wrongAttempts === undefined ? proofSpentDetail : { wrongAttempts };
    return { ok: false, message: 'invalid approval code', details, presentedValidationMarker };
  }
  return { ok: true, row, payloadHash };
}

/**
 * Preflight validation before the business transaction starts. Runs outside any
 * caller transaction so wrong-attempt counting, denial audits, and the persisted
 * validation proof commit independently even when the business posting never runs
 * or fails later. The marker is stored in `consume_idempotency_key` while
 * consumed_at and the consume actor columns remain NULL; a successful consume
 * atomically replaces it with the final consume metadata, so the proof cannot
 * produce two committed consumes.
 */
export function validateApprovalForConsumption(db: DatabaseSync, input: ApprovalConsumeInput): void {
  if (db.isTransaction) {
    throw new Error('validateApprovalForConsumption must not run inside a caller transaction: wrong-attempt counting must commit independently');
  }
  const normalized = validateConsumeInputShape(input);
  const outcome = withImmediateTransaction(db, (): ConsumptionEvaluation => {
    const evaluation = evaluateConsumption(db, normalized, 'preflight');
    if (!evaluation.ok) {
      auditConsumeDenied(db, normalized, evaluation.message, denialDetails('validate', evaluation));
      return evaluation;
    }

    const row = evaluation.row;
    const marker = newValidationMarker(evaluation.payloadHash, normalized, validationExpiryMs(row));
    const persisted = db.prepare(`
      UPDATE approvals
      SET consume_idempotency_key = ?
      WHERE id = ? AND status = 'approved' AND consumed_at IS NULL
    `).run(marker, row.id);
    if (Number(persisted.changes) !== 1) {
      const failure: ConsumptionEvaluation = { ok: false, message: 'approval consumption validation conflict' };
      auditConsumeDenied(db, normalized, failure.message, denialDetails('validate', failure));
      return failure;
    }
    writeAuditEvent(db, {
      actor: normalized.actor,
      action: 'approval.consume_validated',
      objectType: 'approval',
      objectId: row.id,
      outcome: 'success',
      approvalId: row.id,
      after: {
        phase: 'validate',
        payloadHash: evaluation.payloadHash,
        validatedBy: normalized.actor.userId,
        validationExpiresAt: row.code_expires_at ?? row.expires_at,
      },
    });
    return evaluation;
  });
  if (!outcome.ok) throw new Error(outcome.message);
}

/**
 * Conditional exactly-once consume. When called inside the business transaction
 * the consume, validation-marker invalidation, consume audit, and the business
 * posting commit or roll back together. When called standalone it performs the
 * independent-commit preflight first and then consumes in its own transaction.
 */
export function consumeApproval(db: DatabaseSync, input: ApprovalConsumeInput): ApprovalRecord {
  const normalized = validateConsumeInputShape(input);
  if (!db.isTransaction) {
    validateApprovalForConsumption(db, input);
  }
  const execution = withinTransaction(db, (): { error?: { message: string }; record?: ApprovalRecord } => {
    const outcome = evaluateConsumption(db, normalized, 'inline');
    if (!outcome.ok) {
      invalidatePresentedValidationMarker(db, normalized.approvalId, outcome.presentedValidationMarker);
      auditConsumeDenied(db, normalized, outcome.message, denialDetails('consume', outcome));
      return { error: { message: outcome.message } };
    }
    const row = outcome.row;
    const idempotencyConflict = db.prepare('SELECT id FROM approvals WHERE consume_idempotency_key = ?').get(normalized.idempotencyKey) as { id: string } | undefined;
    if (idempotencyConflict) {
      invalidatePresentedValidationMarker(db, row.id, row.consume_idempotency_key ?? undefined);
      const message = 'consume idempotency key conflict';
      auditConsumeDenied(db, normalized, message, { phase: 'consume', validationProofSpent: true });
      return { error: { message } };
    }
    const nowIso = new Date().toISOString();
    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'consumed', consumed_at = ?, consumed_by = ?, consumed_session_id = ?, consume_idempotency_key = ?
      WHERE id = ? AND status = 'approved' AND consumed_at IS NULL
        AND consume_idempotency_key = ?
    `).run(
      nowIso,
      normalized.actor.userId,
      normalized.actor.sessionId,
      normalized.idempotencyKey,
      row.id,
      row.consume_idempotency_key,
    );
    if (Number(updated.changes) !== 1) {
      const current = readApproval(db, row.id);
      let message = 'approval consumption validation missing';
      if (!current) message = 'approval not found';
      else if (current.status === 'consumed') message = 'approval already consumed';
      else if (current.status !== 'approved') message = `approval cannot be consumed while ${current.status}`;
      auditConsumeDenied(db, normalized, message, { phase: 'consume' });
      return { error: { message } };
    }
    writeAuditEvent(db, {
      actor: normalized.actor,
      action: 'approval.consumed',
      objectType: 'approval',
      objectId: row.id,
      outcome: 'success',
      approvalId: row.id,
      before: { status: 'approved' },
      after: { status: 'consumed', consumedBy: normalized.actor.userId },
    });
    const consumedRow = readApproval(db, row.id);
    if (!consumedRow) throw new Error('approval not found');
    return { record: toRecord(consumedRow) };
  });
  if (execution.error) throw new Error(execution.error.message);
  return execution.record as ApprovalRecord;
}

// ---------------------------------------------------------------------------
// cancellation, revocation, expiry
// ---------------------------------------------------------------------------

export function cancelApproval(db: DatabaseSync, actor: ActorContext, approvalId: string): ApprovalRecord {
  assertApprovalIdInput(approvalId);
  actor = snapshotValidActor(actor);
  const outcome = withinTransaction(db, (): { error?: string; record?: ApprovalRecord } => {
    const deny = (message: string, after?: Record<string, unknown>): { error: string } => {
      auditCancelDenied(db, actor, approvalId, message, after);
      return { error: message };
    };
    const row = readApproval(db, approvalId);
    if (!row) return deny('approval not found');
    // Lazy expiry precedes every lifecycle transition, exactly as in decide:
    // a row whose validity window has closed can only ever become expired —
    // cancelling or revoking it would falsify the audit trail with a
    // transition the timeline forbids.
    if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, Date.now())) {
      transitionToExpired(db, row);
      return deny('approval expired', { status: 'expired' });
    }
    const access = requireCapability(db, actor, 'approval.request');
    if (!access.allowed) return deny(ACCESS_DENIED_MESSAGE, { status: row.status });
    if (row.requester_user_id !== actor.userId) return deny('only the requester can cancel this approval', { status: row.status });
    if (row.status !== 'pending') return deny('approval is not pending', { status: row.status });
    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'cancelled'
      WHERE id = ? AND status = 'pending'
    `).run(row.id);
    if (Number(updated.changes) !== 1) return deny('approval is not pending');
    writeAuditEvent(db, {
      actor,
      action: 'approval.cancelled',
      objectType: 'approval',
      objectId: row.id,
      outcome: 'success',
      approvalId: row.id,
      before: { status: 'pending' },
      after: { status: 'cancelled' },
    });
    const cancelledRow = readApproval(db, row.id);
    if (!cancelledRow) return { error: 'approval not found' };
    return { record: toRecord(cancelledRow) };
  });
  if (outcome.error !== undefined) throw new Error(outcome.error);
  return outcome.record as ApprovalRecord;
}

export function revokeApproval(db: DatabaseSync, actor: ActorContext, approvalId: string, reason: string): ApprovalRecord {
  assertApprovalIdInput(approvalId);
  assertReasonInput(reason, 'approval revoke reason');
  actor = snapshotValidActor(actor);
  const normalizedReason = reason.trim();
  const outcome = withinTransaction(db, (): { error?: string; record?: ApprovalRecord } => {
    const deny = (message: string, after?: Record<string, unknown>): { error: string } => {
      auditRevokeDenied(db, actor, approvalId, message, after);
      return { error: message };
    };
    const denyHidden = (auditReason: string, after?: Record<string, unknown>): { error: string } => {
      auditRevokeDenied(db, actor, approvalId, auditReason, after);
      return { error: 'approval not found' };
    };
    const row = readApproval(db, approvalId);
    if (!row) return deny('approval not found');
    // Scope authorization is deliberately evaluated before expiry/status. The
    // internal row must be read to derive that scope, but malformed or
    // inaccessible scope is externally indistinguishable from a missing row
    // and cannot trigger lazy-expiry writes or lifecycle oracles.
    const payloadLocationId = payloadLocationScope(row);
    if (payloadLocationId === null) {
      return denyHidden('approval payload location is invalid', { status: row.status, actionType: row.action_type });
    }
    const access = requireCapability(db, actor, decideCapabilityKey(row.action_type), { locationId: payloadLocationId });
    if (!access.allowed) return denyHidden(ACCESS_DENIED_MESSAGE, { status: row.status, actionType: row.action_type });
    // Only inside the authorized scope does lifecycle state become visible:
    // an expired pending/approved row can only transition to expired, never
    // to revoked.
    if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, Date.now())) {
      transitionToExpired(db, row);
      return deny('approval expired', { status: 'expired' });
    }
    if (row.status !== 'pending' && row.status !== 'approved') return deny('approval is not pending or approved', { status: row.status });
    const nowIso = new Date().toISOString();
    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoke_reason = ?
      WHERE id = ? AND status IN ('pending', 'approved')
    `).run(nowIso, actor.userId, normalizedReason, row.id);
    if (Number(updated.changes) !== 1) return deny('approval is not pending or approved');
    writeAuditEvent(db, {
      actor,
      action: 'approval.revoked',
      objectType: 'approval',
      objectId: row.id,
      outcome: 'success',
      reason: normalizedReason,
      approvalId: row.id,
      before: { status: row.status },
      after: { status: 'revoked', revokedBy: actor.userId, revokeReason: normalizedReason },
    });
    const revokedRow = readApproval(db, row.id);
    if (!revokedRow) return { error: 'approval not found' };
    return { record: toRecord(revokedRow) };
  });
  if (outcome.error !== undefined) throw new Error(outcome.error);
  return outcome.record as ApprovalRecord;
}

/**
 * Lazy expiry sweep invoked on queue/read/consume paths. V1 needs no background
 * scheduler: expiry is always evaluated server-side against the current clock.
 */
export function expireApprovals(db: DatabaseSync, nowIso?: string): number {
  let nowMs = Date.now();
  if (nowIso !== undefined) {
    if (typeof nowIso !== 'string' || !Number.isFinite(Date.parse(nowIso))) {
      throw new TypeError('expireApprovals nowIso must parse as a date');
    }
    nowMs = Date.parse(nowIso);
  }
  return withinTransaction(db, () => {
    const candidates = db.prepare(`
      SELECT id, status, expires_at
      FROM approvals
      WHERE status IN ('pending', 'approved')
    `).all() as Array<Pick<ApprovalRow, 'id' | 'status' | 'expires_at'>>;
    let expired = 0;
    for (const candidate of candidates) {
      if (!isClockExpired(candidate.expires_at, nowMs)) continue;
      const row = readApproval(db, candidate.id);
      if (!row) continue;
      if (transitionToExpired(db, row)) expired += 1;
    }
    return expired;
  });
}
