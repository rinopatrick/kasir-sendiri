import type { DatabaseSync } from 'node:sqlite';
import { canAccessLocation } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import type { PostingAuditContext, PostingPolicy } from '../posting.ts';
import { computeReturnLineComputation, quantityText } from '../sales-returns/exact-math.ts';
import { getReturnableSale } from '../sales-returns/returnable.ts';
import { createSalesReturn } from '../sales-returns/service.ts';
import { reverseSalesReturn } from '../sales-returns/reversal.ts';
import { verifyRefundRepaymentClaim } from '../sales-returns/claims.ts';
import { getSalesReturnDetail, listRefundRepaymentClaims, listSalesReturns } from '../sales-returns/read-models.ts';
import type { CreateSalesReturnInput, ReturnCondition, ReturnReasonCategory, ReverseSalesReturnInput, VerifyRefundRepaymentClaimInput } from '../sales-returns/types.ts';
import { parseQuantityString } from '../lib/exact-values.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { ApiError, type RouteContext, type RouteDefinition, type RouteLocationSelector } from './router.ts';

const REASONS: readonly ReturnReasonCategory[] = ['customer_changed_mind', 'defective', 'wrong_item', 'pricing_error', 'expired', 'other'];
const CONDITIONS: readonly ReturnCondition[] = ['sellable', 'damaged'];

function actor(c: RouteContext): ActorContext {
  if (!c.actor) throw new ApiError(401, 'unauthenticated', 'authentication required');
  return c.actor;
}
function allLocationIds(db: DatabaseSync): number[] {
  return (db.prepare('SELECT id FROM locations WHERE id <> 0 ORDER BY id').all() as Array<{ id: number }>).map((row) => Number(row.id));
}
function readLocations(db: DatabaseSync, request: RouteContext['request'], a: ActorContext): number[] {
  const raw = new URL(request.url ?? '/', 'http://localhost').searchParams.get('locationId');
  if (raw !== null && /^\d+$/.test(raw)) return [Number(raw)];
  return allLocationIds(db).filter((locationId) => canAccessLocation(db, a, locationId));
}
function readPostingPolicy(db: DatabaseSync): PostingPolicy {
  const row = db.prepare('SELECT value_json FROM auth_config WHERE key = ?').get('inventory.allowNegativeStock') as { value_json: string } | undefined;
  if (row === undefined) return { allowNegativeStock: false };
  try { return { allowNegativeStock: JSON.parse(row.value_json) === true }; } catch { return { allowNegativeStock: false }; }
}
function auditContext(a: ActorContext, c: RouteContext): PostingAuditContext {
  return { locationId: a.locationId, isRemote: a.isRemote, networkContext: c.networkContext };
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${label} must be an object`);
  return value as Record<string, unknown>;
}
function exactKeys(row: Record<string, unknown>, allowed: readonly string[], label: string): void {
  for (const key of Object.keys(row)) if (!allowed.includes(key)) throw new TypeError(`${label} contains unknown key ${key}`);
}
function text(row: Record<string, unknown>, key: string, max = 500): string {
  const value = row[key];
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) throw new TypeError(`${key} must be non-empty bounded string`);
  return value;
}
function optionalText(row: Record<string, unknown>, key: string, max = 500): string | undefined {
  const value = row[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > max) throw new TypeError(`${key} must be bounded string`);
  return value;
}
function positiveInt(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${key} must be positive integer`);
  return value as number;
}
function optionalPositiveInt(row: Record<string, unknown>, key: string): number | undefined {
  const value = row[key];
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${key} must be positive integer`);
  return value as number;
}
function nullablePositiveInt(row: Record<string, unknown>, key: string): number | null | undefined {
  const value = row[key];
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${key} must be positive integer or null`);
  return value as number;
}
function quantityWire(value: unknown): string {
  if (typeof value !== 'string' || !/^\d+\.\d{6}$/.test(value) || BigInt(value.replace('.', '')) <= 0n) throw new TypeError('qty must be positive fixed scale-6 decimal string');
  return value;
}
function returnQuantityWire(line: Record<string, unknown>): string {
  const legacy = line.qty === undefined ? undefined : quantityWire(line.qty);
  const exact = line.qtyExact === undefined ? undefined : parseQuantityString(line.qtyExact);
  if (exact !== undefined && exact.units <= 0n) throw new TypeError('qtyExact must be positive scale-6 decimal string');
  const exactWire = exact === undefined ? undefined : quantityText(exact.units);
  if (legacy !== undefined && exactWire !== undefined && legacy !== exactWire) throw new Error('legacy and exact quantity inputs conflict');
  const resolved = exactWire ?? legacy;
  if (resolved === undefined) throw new TypeError('qty missing exact or legacy value');
  return resolved;
}
function approvalInput(value: unknown): { approvalId: string; code: string } | undefined {
  if (value === undefined) return undefined;
  const row = object(value, 'approval');
  exactKeys(row, ['approvalId', 'code'], 'approval');
  return { approvalId: text(row, 'approvalId', 128), code: text(row, 'code', 32) };
}

function createBody(body: unknown): CreateSalesReturnInput {
  const row = object(body, 'request body');
  exactKeys(row, ['idempotencyKey', 'receiptMode', 'referenceSaleRef', 'locationId', 'cashSessionId', 'reasonCategory', 'reasonNote', 'lines', 'refund', 'approval'], 'request body');
  const receiptMode = text(row, 'receiptMode', 32);
  if (receiptMode !== 'anchored' && receiptMode !== 'unanchored') throw new TypeError('receiptMode invalid');
  const reasonCategory = text(row, 'reasonCategory', 64) as ReturnReasonCategory;
  if (!REASONS.includes(reasonCategory)) throw new TypeError('reasonCategory invalid');
  if (!Array.isArray(row.lines) || row.lines.length === 0 || row.lines.length > 100) throw new TypeError('lines must be a non-empty bounded array');
  const lines = row.lines.map((value) => {
    const line = object(value, 'return line');
    exactKeys(line, ['originalMovementId', 'qty', 'qtyExact', 'condition', 'inspectionNote'], 'return line');
    const condition = text(line, 'condition', 32) as ReturnCondition;
    if (!CONDITIONS.includes(condition)) throw new TypeError('condition invalid');
    return {
      originalMovementId: positiveInt(line, 'originalMovementId'),
      qty: returnQuantityWire(line),
      condition,
      ...(optionalText(line, 'inspectionNote') !== undefined ? { inspectionNote: optionalText(line, 'inspectionNote') } : {}),
    };
  });
  const refund = object(row.refund, 'refund');
  exactKeys(refund, ['channelCode', 'bankId', 'originalPaymentAllocationId'], 'refund');
  return {
    idempotencyKey: text(row, 'idempotencyKey', 128),
    receiptMode: receiptMode as 'anchored',
    referenceSaleRef: text(row, 'referenceSaleRef', 200),
    locationId: positiveInt(row, 'locationId'),
    ...(optionalPositiveInt(row, 'cashSessionId') !== undefined ? { cashSessionId: optionalPositiveInt(row, 'cashSessionId') } : {}),
    reasonCategory,
    reasonNote: text(row, 'reasonNote'),
    lines,
    refund: {
      channelCode: text(refund, 'channelCode', 64),
      ...(nullablePositiveInt(refund, 'bankId') !== undefined ? { bankId: nullablePositiveInt(refund, 'bankId') } : {}),
      ...(optionalPositiveInt(refund, 'originalPaymentAllocationId') !== undefined ? { originalPaymentAllocationId: optionalPositiveInt(refund, 'originalPaymentAllocationId') } : {}),
    },
    ...(approvalInput(row.approval) ? { approval: approvalInput(row.approval) } : {}),
  };
}

function createPayload(input: CreateSalesReturnInput, refundTotalMinor: bigint): Record<string, unknown> {
  return {
    actionType: 'sales_return.create', version: 'sales-return-v1', referenceSaleRef: input.referenceSaleRef, locationId: input.locationId,
    cashSessionId: input.cashSessionId ?? null, reasonCategory: input.reasonCategory, reasonNote: input.reasonNote,
    lines: input.lines.map((line) => ({ originalMovementId: line.originalMovementId, qty: line.qty, condition: line.condition, inspectionNote: line.inspectionNote ?? null })),
    refund: { channelCode: input.refund.channelCode, bankId: input.refund.bankId ?? null, originalPaymentAllocationId: input.refund.originalPaymentAllocationId ?? null },
    refundTotalMinor: String(refundTotalMinor),
  };
}
function createApprovalRequest(db: DatabaseSync, input: CreateSalesReturnInput, a: ActorContext): Record<string, unknown> | undefined {
  try {
    const read = getReturnableSale(db, { referenceSaleRef: input.referenceSaleRef }, a);
    const byMovement = new Map(read.lines.map((line) => [line.originalMovementId, line]));
    let total = 0n;
    for (const line of input.lines) {
      const evidence = byMovement.get(line.originalMovementId);
      if (!evidence) return undefined;
      const qtyScaled = BigInt(line.qty.replace('.', ''));
      const calc = computeReturnLineComputation({ evidence, qtyBeforeScaled: evidence.returnedQtyScaled, qtyAfterScaled: evidence.returnedQtyScaled + qtyScaled, condition: line.condition });
      total += calc.refundMinor;
    }
    return { actionType: 'sales_return.create', reason: input.reasonNote, payload: createPayload(input, total) };
  } catch { return undefined; }
}

function snakeOrValidation(message: string): string {
  return /^[a-z][a-z0-9_]*$/.test(message) ? message : 'validation';
}
function domainError(error: unknown, approvalRequest?: Record<string, unknown>): never {
  if (error instanceof TypeError) throw new ApiError(400, 'validation', error.message.length < 180 ? error.message : 'invalid request');
  if (!(error instanceof Error)) throw error;
  const message = error.message;
  if (message === 'feature_disabled') throw new ApiError(403, 'feature_disabled', 'feature disabled');
  if (message === 'forbidden' || message === 'access denied') throw new ApiError(403, 'forbidden', 'access denied');
  if (message === 'policy denied') throw new ApiError(403, 'policy_denied', 'policy denied');
  if (message === 'approval required') throw new ApiError(403, 'APPROVAL_REQUIRED', 'approval required', approvalRequest ? { approvalRequest } : {});
  if (message === 'sale not found' || message === 'return not found' || message === 'claim not found') throw new ApiError(404, 'not_found', 'resource not found');
  if (message === 'idempotency key conflict') throw new ApiError(409, 'conflict', 'idempotency key conflict');
  if (message.startsWith('approval ') || message === 'invalid approval code') throw new ApiError(409, 'approval_invalid', message.length < 180 ? message : 'approval invalid');
  if (message.startsWith('sale not returnable') || message.startsWith('sale line not returnable')) throw new ApiError(409, 'sale_not_eligible', 'sale not eligible');
  if (message.includes('legacy_precision_unsupported')) throw new ApiError(409, 'legacy_precision_unsupported', 'legacy precision unsupported');
  if (message === 'payment channel not found or inactive') throw new ApiError(400, 'channel_inactive', 'payment channel not found or inactive');
  const conflictCodes = new Set(['return_qty_exceeded', 'refund_amount_zero', 'insufficient_drawer_cash', 'drawer_session_required', 'return already reversed', 'verified claim blocks reversal', 'return_reversal_session_closed', 'claim_not_unverified', 'negative stock would result']);
  if (conflictCodes.has(message)) throw new ApiError(409, message.replaceAll(' ', '_'), message);
  throw new ApiError(400, snakeOrValidation(message), message.length < 180 ? message : 'invalid request');
}

function handleCreate(c: RouteContext) {
  const a = actor(c);
  let input: CreateSalesReturnInput | undefined;
  try {
    input = createBody(c.body);
    const result = createSalesReturn(c.db, input, readPostingPolicy(c.db), a, auditContext(a, c));
    return { status: result.idempotentReplay ? 200 : 201, body: result };
  } catch (error) {
    domainError(error, input ? createApprovalRequest(c.db, input, a) : undefined);
  }
}
function reverseBody(body: unknown): ReverseSalesReturnInput {
  const row = object(body, 'request body');
  exactKeys(row, ['idempotencyKey', 'reason', 'approval'], 'request body');
  return {
    idempotencyKey: text(row, 'idempotencyKey', 128),
    reason: text(row, 'reason'),
    ...(approvalInput(row.approval) ? { approval: approvalInput(row.approval) } : {}),
  };
}
function opaqueId(value: string | undefined, prefix: string, label: string): string {
  if (typeof value !== 'string' || !value.startsWith(prefix) || value.length < prefix.length + 8 || value.length > 128 || value.includes('/')) throw new TypeError(`${label} must be opaque internal id`);
  return value;
}
function reverseApprovalRequest(db: DatabaseSync, returnId: string, input: ReverseSalesReturnInput): Record<string, unknown> | undefined {
  try {
    const documentStatement = db.prepare('SELECT * FROM sales_return_documents WHERE id = ?');
    documentStatement.setReadBigInts(true);
    const doc = documentStatement.get(returnId) as Record<string, unknown> | undefined;
    if (!doc) return undefined;
    const allocation = db.prepare('SELECT * FROM refund_allocations WHERE return_id = ?').get(returnId) as Record<string, unknown> | undefined;
    const amountMinor = exactSqliteBigInt(doc.refund_total_minor, 'sales_return_documents.refund_total_minor');
    const cashSessionId = allocation?.settlement_kind === 'drawer_cash_out' && allocation.cash_session_id !== null ? Number(allocation.cash_session_id) : null;
    return { actionType: 'sales_return.reverse', reason: input.reason, payload: {
      actionType: 'sales_return.reverse', version: 'sales-return-reversal-v1', returnId, returnRefId: String(doc.ref_id), refundTotalMinor: amountMinor.toString(10), reason: input.reason, cashSessionId,
    } };
  } catch { return undefined; }
}
function handleReverse(c: RouteContext) {
  const a = actor(c);
  let input: ReverseSalesReturnInput | undefined;
  try {
    const returnId = opaqueId(c.params.id, 'srt_', 'return id');
    input = reverseBody(c.body);
    const result = reverseSalesReturn(c.db, returnId, input, readPostingPolicy(c.db), a, auditContext(a, c));
    return { status: result.idempotentReplay ? 200 : 201, body: result };
  } catch (error) {
    domainError(error, input && c.params.id ? reverseApprovalRequest(c.db, c.params.id, input) : undefined);
  }
}

function verifyBody(body: unknown): VerifyRefundRepaymentClaimInput {
  const row = object(body, 'request body');
  exactKeys(row, ['idempotencyKey', 'verificationMethod', 'verificationReference', 'reason', 'attachmentId', 'approval'], 'request body');
  const method = text(row, 'verificationMethod', 64);
  if (!['owner_attestation', 'bank_mutation_reference', 'provider_export_reference'].includes(method)) throw new TypeError('verificationMethod invalid');
  const attachment = row.attachmentId;
  if (attachment !== undefined && attachment !== null && (typeof attachment !== 'string' || attachment.length > 128)) throw new TypeError('attachmentId invalid');
  return {
    idempotencyKey: text(row, 'idempotencyKey', 128),
    verificationMethod: method as VerifyRefundRepaymentClaimInput['verificationMethod'],
    verificationReference: text(row, 'verificationReference'),
    reason: text(row, 'reason'),
    ...(attachment !== undefined ? { attachmentId: attachment as string | null } : {}),
    ...(approvalInput(row.approval) ? { approval: approvalInput(row.approval) } : {}),
  };
}
function verifyApprovalRequest(db: DatabaseSync, claimId: string, input: VerifyRefundRepaymentClaimInput): Record<string, unknown> | undefined {
  try {
    const claimStatement = db.prepare(`SELECT c.*,d.ref_id AS return_ref_id FROM refund_repayment_claims c JOIN sales_return_documents d ON d.id=c.return_id WHERE c.id = ?`);
    claimStatement.setReadBigInts(true);
    const row = claimStatement.get(claimId) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    const amountMinor = exactSqliteBigInt(row.amount_minor, 'refund_repayment_claims.amount_minor');
    return { actionType: 'sales_return.claim.verify', reason: input.reason, payload: {
      actionType: 'sales_return.claim.verify', version: 'refund-claim-verify-v1', claimId, refundAllocationId: String(row.refund_allocation_id), returnRefId: String(row.return_ref_id), amountMinor: amountMinor.toString(10),
      verificationMethod: input.verificationMethod, verificationReference: input.verificationReference, reason: input.reason,
    } };
  } catch { return undefined; }
}
function handleVerifyClaim(c: RouteContext) {
  const a = actor(c);
  let input: VerifyRefundRepaymentClaimInput | undefined;
  try {
    const claimId = opaqueId(c.params.id, 'rfc_', 'claim id');
    input = verifyBody(c.body);
    const result = verifyRefundRepaymentClaim(c.db, claimId, input, readPostingPolicy(c.db), a, auditContext(a, c));
    return { status: result.idempotentReplay ? 200 : 201, body: result };
  } catch (error) {
    domainError(error, input && c.params.id ? verifyApprovalRequest(c.db, c.params.id, input) : undefined);
  }
}

function query(c: RouteContext): URLSearchParams {
  return new URL(c.request.url ?? '/', 'http://localhost').searchParams;
}
function assertQueryKeys(params: URLSearchParams, allowed: readonly string[]): void {
  for (const key of params.keys()) if (!allowed.includes(key)) throw new TypeError(`query contains unknown key ${key}`);
  for (const key of allowed) if (params.getAll(key).length > 1) throw new TypeError(`query key ${key} must not be repeated`);
}
function serializeReturnable(read: ReturnType<typeof getReturnableSale>) {
  return {
    sale: read.sale,
    lines: read.lines.map((line) => {
      const { originalQtyScaled: _originalQtyScaled, returnedQtyScaled: _returnedQtyScaled, remainingQtyScaled: _remainingQtyScaled, ...wire } = line;
      return wire;
    }),
  };
}
function handleReturnable(c: RouteContext) {
  const a = actor(c);
  try {
    const params = query(c);
    assertQueryKeys(params, ['refId']);
    const refId = params.get('refId');
    if (refId === null || refId.trim() === '' || refId.length > 200) throw new TypeError('refId must be non-empty bounded string');
    return { status: 200, body: serializeReturnable(getReturnableSale(c.db, { referenceSaleRef: refId }, a)) };
  } catch (error) {
    domainError(error);
  }
}

function queryPositiveInt(params: URLSearchParams, key: string): number | undefined {
  const value = params.get(key);
  if (value === null) return undefined;
  if (!/^\d+$/.test(value) || Number(value) <= 0) throw new TypeError(`${key} must be positive integer`);
  return Number(value);
}
function queryEnum<T extends string>(params: URLSearchParams, key: string, values: readonly T[]): T | undefined {
  const value = params.get(key);
  if (value === null) return undefined;
  if (!values.includes(value as T)) throw new TypeError(`${key} invalid`);
  return value as T;
}
function queryLimit(params: URLSearchParams): number | undefined {
  const value = params.get('limit');
  if (value === null) return undefined;
  if (!/^\d+$/.test(value)) throw new TypeError('limit must be integer between 1 and 100');
  const limit = Number(value);
  if (limit < 1 || limit > 100) throw new TypeError('limit must be integer between 1 and 100');
  return limit;
}
function queryCursor(params: URLSearchParams): string | undefined {
  const value = params.get('cursor');
  if (value === null) return undefined;
  if (value.length === 0 || value.length > 500) throw new TypeError('cursor invalid');
  return value;
}
function handleListReturns(c: RouteContext) {
  const a = actor(c);
  try {
    const params = query(c);
    assertQueryKeys(params, ['locationId', 'status', 'settlementKind', 'claimStatus', 'limit', 'cursor']);
    const locationId = queryPositiveInt(params, 'locationId');
    const status = queryEnum(params, 'status', ['posted', 'reversed'] as const);
    const settlementKind = queryEnum(params, 'settlementKind', ['drawer_cash_out', 'external_repayment_claim'] as const);
    const claimStatus = queryEnum(params, 'claimStatus', ['unverified', 'verified', 'cancelled', 'none'] as const);
    const limit = queryLimit(params);
    const cursor = queryCursor(params);
    return { status: 200, body: listSalesReturns(c.db, a, {
      ...(locationId !== undefined ? { locationId } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(settlementKind !== undefined ? { settlementKind } : {}),
      ...(claimStatus !== undefined ? { claimStatus } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(cursor !== undefined ? { cursor } : {}),
    }) };
  } catch (error) { domainError(error); }
}
function handleReturnDetail(c: RouteContext) {
  const a = actor(c);
  try { return { status: 200, body: getSalesReturnDetail(c.db, a, c.params.id ?? '') }; } catch (error) { domainError(error); }
}
function handleListClaims(c: RouteContext) {
  const a = actor(c);
  try {
    const params = query(c);
    assertQueryKeys(params, ['locationId', 'claimStatus', 'settlementKind', 'limit', 'cursor']);
    const locationId = queryPositiveInt(params, 'locationId');
    const claimStatus = queryEnum(params, 'claimStatus', ['unverified', 'verified', 'cancelled'] as const);
    const settlementKind = queryEnum(params, 'settlementKind', ['external_repayment_claim'] as const);
    const limit = queryLimit(params);
    const cursor = queryCursor(params);
    return { status: 200, body: listRefundRepaymentClaims(c.db, a, {
      ...(locationId !== undefined ? { locationId } : {}),
      ...(claimStatus !== undefined ? { claimStatus } : {}),
      ...(settlementKind !== undefined ? { settlementKind } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(cursor !== undefined ? { cursor } : {}),
    }) };
  } catch (error) { domainError(error); }
}

const readLocationSelector: RouteLocationSelector = ({ db, request, actor: a }) => readLocations(db, request, a);
const createLocationSelector: RouteLocationSelector = ({ body }) => {
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const value = (body as Record<string, unknown>).locationId;
    if (Number.isSafeInteger(value)) return value as number;
  }
  return undefined;
};
const returnLocationSelector: RouteLocationSelector = ({ db, params }) => {
  const row = db.prepare('SELECT location_id FROM sales_return_documents WHERE id = ?').get(params.id) as { location_id: number } | undefined;
  return row ? Number(row.location_id) : undefined;
};
const claimLocationSelector: RouteLocationSelector = ({ db, params }) => {
  const row = db.prepare('SELECT d.location_id FROM refund_repayment_claims c JOIN sales_return_documents d ON d.id = c.return_id WHERE c.id = ?').get(params.id) as { location_id: number } | undefined;
  return row ? Number(row.location_id) : undefined;
};
const returnableLocationSelector: RouteLocationSelector = ({ db, request }) => {
  const refId = new URL(request.url ?? '/', 'http://localhost').searchParams.get('refId');
  if (refId === null) return undefined;
  const row = db.prepare('SELECT location_id FROM sale_documents WHERE ref_id = ?').get(refId) as { location_id: number } | undefined;
  return row ? Number(row.location_id) : undefined;
};

export function refundRoutes(): RouteDefinition[] {
  return [
    { method: 'GET', path: '/api/sales/returnable', permission: 'sales_return.read', auth: 'required', csrf: false, location: returnableLocationSelector, handler: handleReturnable },
    { method: 'POST', path: '/api/sales-returns', permission: 'sales_return.create', auth: 'required', csrf: true, location: createLocationSelector, handler: handleCreate },
    { method: 'GET', path: '/api/sales-returns', permission: 'sales_return.read', auth: 'required', csrf: false, location: readLocationSelector, handler: handleListReturns },
    { method: 'GET', path: '/api/sales-returns/:id', permission: 'sales_return.read', auth: 'required', csrf: false, location: returnLocationSelector, handler: handleReturnDetail },
    { method: 'POST', path: '/api/sales-returns/:id/reversal', permission: 'sales_return.reverse', auth: 'required', csrf: true, location: returnLocationSelector, handler: handleReverse },
    { method: 'GET', path: '/api/refund-repayment-claims', permission: 'sales_return.claim.read', auth: 'required', csrf: false, location: readLocationSelector, handler: handleListClaims },
    { method: 'POST', path: '/api/refund-repayment-claims/:id/verify', permission: 'sales_return.claim.verify', auth: 'required', csrf: true, location: claimLocationSelector, handler: handleVerifyClaim },
  ];
}
