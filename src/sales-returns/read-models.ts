import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';

type Row = Record<string, unknown>;
const minor = (value: unknown, label: string) => exactSqliteBigInt(value, label).toString(10);
const text = (value: unknown, label: string): string => { if (typeof value !== 'string' || value === '') throw new TypeError(label); return value; };
const nullableText = (value: unknown, label: string): string | null => value === null || value === undefined ? null : text(value, label);
const nullableNumber = (value: unknown): number | null => value === null || value === undefined ? null : Number(value);
const bool = (value: unknown): boolean => Number(value) === 1;
function one(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): Row | undefined {
  const statement = db.prepare(sql); statement.setReadBigInts(true); return statement.get(...params) as Row | undefined;
}
function many(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): Row[] {
  const statement = db.prepare(sql); statement.setReadBigInts(true); return statement.all(...params) as Row[];
}
function allLocations(db: DatabaseSync): number[] {
  return (db.prepare('SELECT id FROM locations WHERE id <> 0 ORDER BY id').all() as Array<{ id: number }>).map((row) => Number(row.id));
}
function canRead(db: DatabaseSync, actor: ActorContext, locationId: number): boolean {
  return canAccessLocation(db, actor, locationId) && requireCapability(db, actor, 'sales_return.read', { locationId }).allowed;
}
function canReadClaims(db: DatabaseSync, actor: ActorContext, locationId: number): boolean {
  return canAccessLocation(db, actor, locationId) && requireCapability(db, actor, 'sales_return.claim.read', { locationId }).allowed;
}
export function salesReturnScopedLocations(db: DatabaseSync, actor: ActorContext, explicit?: number): number[] {
  if (explicit !== undefined) return canRead(db, actor, explicit) ? [explicit] : [];
  return allLocations(db).filter((locationId) => canRead(db, actor, locationId));
}

interface Cursor { createdAt: string; id: string }
function encodeCursor(row: Row): string {
  return Buffer.from(JSON.stringify({ createdAt: text(row.created_at, 'created_at'), id: text(row.id, 'id') }), 'utf8').toString('base64url');
}
function decodeCursor(value: unknown): Cursor | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 500) throw new TypeError('cursor invalid');
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof parsed.createdAt !== 'string' || typeof parsed.id !== 'string' || parsed.createdAt.length === 0 || parsed.id.length === 0) throw new Error('bad cursor');
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch { throw new TypeError('cursor invalid'); }
}
function keysetSql(cursor: Cursor | undefined, alias: string, params: SQLInputValue[]): string {
  if (!cursor) return '';
  params.push(cursor.createdAt, cursor.createdAt, cursor.id);
  return ` AND (${alias}.created_at < ? OR (${alias}.created_at = ? AND ${alias}.id < ?))`;
}
function positiveLimit(value: unknown): number {
  if (value === undefined) return 50;
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > 100) throw new TypeError('limit must be integer between 1 and 100');
  return value as number;
}

export interface SalesReturnListQuery {
  locationId?: number;
  status?: 'posted' | 'reversed';
  settlementKind?: 'drawer_cash_out' | 'external_repayment_claim';
  claimStatus?: 'unverified' | 'verified' | 'cancelled' | 'none';
  limit?: number;
  cursor?: string;
}
export interface SalesReturnListResult { items: Array<Record<string, unknown>>; nextCursor: string | null }
export function listSalesReturns(db: DatabaseSync, actor: ActorContext, query: SalesReturnListQuery = {}): SalesReturnListResult {
  const locations = salesReturnScopedLocations(db, actor, query.locationId);
  if (locations.length === 0) return { items: [], nextCursor: null };
  const limit = positiveLimit(query.limit);
  const params: SQLInputValue[] = [];
  const where: string[] = [`d.location_id IN (${locations.map(() => '?').join(',')})`];
  params.push(...locations);
  if (query.status === 'posted') where.push('rv.id IS NULL');
  if (query.status === 'reversed') where.push('rv.id IS NOT NULL');
  if (query.settlementKind) { where.push('a.settlement_kind = ?'); params.push(query.settlementKind); }
  if (query.claimStatus === 'none') where.push('c.id IS NULL');
  else if (query.claimStatus) { where.push('c.status = ?'); params.push(query.claimStatus); }
  const cursor = decodeCursor(query.cursor);
  const sql = `SELECT d.id,d.ref_id,d.reference_sale_ref,d.location_id,d.cash_session_id,d.reason_category,d.reason_note,d.refund_total_minor,d.actor_user_id,d.actor_device_id,d.created_at,
      a.settlement_kind,a.id AS allocation_id,c.id AS claim_id,c.status AS claim_status,rv.id AS reversal_id,rv.ref_id AS reversal_ref_id
    FROM sales_return_documents d
    JOIN refund_allocations a ON a.return_id = d.id
    LEFT JOIN refund_repayment_claims c ON c.refund_allocation_id = a.id
    LEFT JOIN sales_return_reversals rv ON rv.return_id = d.id
    WHERE ${where.join(' AND ')}${keysetSql(cursor, 'd', params)}
    ORDER BY d.created_at DESC,d.id DESC LIMIT ?`;
  params.push(limit + 1);
  const rows = many(db, sql, ...params);
  const page = rows.slice(0, limit);
  return {
    items: page.map((row) => Object.freeze({
      returnId: text(row.id, 'id'), refId: text(row.ref_id, 'ref_id'), referenceSaleRef: nullableText(row.reference_sale_ref, 'reference_sale_ref'),
      locationId: Number(row.location_id), cashSessionId: nullableNumber(row.cash_session_id), status: row.reversal_id ? 'reversed' : 'posted',
      reasonCategory: text(row.reason_category, 'reason_category'), reasonNote: text(row.reason_note, 'reason_note'), refundTotalMinor: minor(row.refund_total_minor, 'refund_total_minor'),
      settlementKind: text(row.settlement_kind, 'settlement_kind'), refundAllocationId: text(row.allocation_id, 'allocation_id'),
      claimId: nullableText(row.claim_id, 'claim_id'), claimStatus: nullableText(row.claim_status, 'claim_status'),
      reversalId: nullableText(row.reversal_id, 'reversal_id'), reversalRefId: nullableText(row.reversal_ref_id, 'reversal_ref_id'),
      actor: { userId: text(row.actor_user_id, 'actor_user_id'), deviceId: text(row.actor_device_id, 'actor_device_id') }, createdAt: text(row.created_at, 'created_at'),
    })),
    nextCursor: rows.length > limit && page.length > 0 ? encodeCursor(page[page.length - 1]) : null,
  };
}

function claimWire(row: Row): Record<string, unknown> {
  return Object.freeze({
    claimId: text(row.id, 'claim id'), refundAllocationId: text(row.refund_allocation_id, 'refund_allocation_id'), returnId: text(row.return_id, 'return_id'),
    returnRefId: text(row.return_ref_id, 'return_ref_id'), locationId: Number(row.location_id), status: text(row.status, 'status'), amountMinor: minor(row.amount_minor, 'amount_minor'),
    channelCode: text(row.channel_code, 'channel_code'), bankId: nullableNumber(row.bank_id), settlementKind: text(row.settlement_kind, 'settlement_kind'),
    verificationMethod: nullableText(row.verification_method, 'verification_method'), verificationReference: nullableText(row.verification_reference, 'verification_reference'),
    verificationReason: nullableText(row.verification_reason, 'verification_reason'), verifiedByUserId: nullableText(row.verified_by_user_id, 'verified_by_user_id'), verifiedAt: nullableText(row.verified_at, 'verified_at'),
    verificationJournalId: nullableText(row.verification_journal_id, 'verification_journal_id'), cancelledByUserId: nullableText(row.cancelled_by_user_id, 'cancelled_by_user_id'),
    cancelledAt: nullableText(row.cancelled_at, 'cancelled_at'), cancellationReason: nullableText(row.cancellation_reason, 'cancellation_reason'),
    createdAt: text(row.created_at, 'created_at'), updatedAt: text(row.updated_at, 'updated_at'),
  });
}

export interface RefundClaimListQuery { locationId?: number; claimStatus?: 'unverified' | 'verified' | 'cancelled'; settlementKind?: 'external_repayment_claim'; limit?: number; cursor?: string }
export function listRefundRepaymentClaims(db: DatabaseSync, actor: ActorContext, query: RefundClaimListQuery = {}): SalesReturnListResult {
  const locations = (query.locationId !== undefined ? [query.locationId] : allLocations(db)).filter((locationId) => canReadClaims(db, actor, locationId));
  if (locations.length === 0) return { items: [], nextCursor: null };
  const limit = positiveLimit(query.limit);
  const params: SQLInputValue[] = [];
  const where: string[] = [`d.location_id IN (${locations.map(() => '?').join(',')})`];
  params.push(...locations);
  if (query.claimStatus) { where.push('c.status = ?'); params.push(query.claimStatus); }
  if (query.settlementKind) { where.push('a.settlement_kind = ?'); params.push(query.settlementKind); }
  const cursor = decodeCursor(query.cursor);
  const sql = `SELECT c.*,d.ref_id AS return_ref_id,d.location_id,a.channel_code,a.bank_id,a.settlement_kind
    FROM refund_repayment_claims c JOIN refund_allocations a ON a.id = c.refund_allocation_id JOIN sales_return_documents d ON d.id = c.return_id
    WHERE ${where.join(' AND ')}${keysetSql(cursor, 'c', params)} ORDER BY c.created_at DESC,c.id DESC LIMIT ?`;
  params.push(limit + 1);
  const rows = many(db, sql, ...params);
  const page = rows.slice(0, limit);
  return { items: page.map(claimWire), nextCursor: rows.length > limit && page.length > 0 ? encodeCursor(page[page.length - 1]) : null };
}
export function getSalesReturnDetail(db: DatabaseSync, actor: ActorContext, returnId: string): Record<string, unknown> {
  if (typeof returnId !== 'string' || returnId.trim() === '' || returnId.length > 128) throw new TypeError('return id invalid');
  const doc = one(db, 'SELECT * FROM sales_return_documents WHERE id = ?', returnId);
  if (!doc) throw new Error('return not found');
  const locationId = Number(doc.location_id);
  if (!canRead(db, actor, locationId)) throw new Error('return not found');
  const includeCost = requireCapability(db, actor, 'inventory.cost.read', { locationId }).allowed;
  const includeClaim = canReadClaims(db, actor, locationId);
  const allocation = one(db, 'SELECT * FROM refund_allocations WHERE return_id = ?', returnId);
  if (!allocation) throw new Error('return allocation missing');
  const claim = one(db, 'SELECT c.*,d.ref_id AS return_ref_id,d.location_id,a.channel_code,a.bank_id,a.settlement_kind FROM refund_repayment_claims c JOIN refund_allocations a ON a.id=c.refund_allocation_id JOIN sales_return_documents d ON d.id=c.return_id WHERE c.refund_allocation_id = ?', text(allocation.id, 'allocation id'));
  const reversal = one(db, 'SELECT * FROM sales_return_reversals WHERE return_id = ?', returnId);
  const lines = many(db, 'SELECT * FROM sales_return_lines WHERE return_id = ? ORDER BY line_no', returnId).map((line) => {
    const base: Record<string, unknown> = {
      lineId: text(line.id, 'line id'), lineNo: Number(line.line_no), originalMovementId: nullableNumber(line.original_movement_id), itemId: Number(line.item_id),
      qty: text(line.qty_text, 'qty_text'), unitPriceText: text(line.unit_price_text, 'unit_price_text'), discountPercentText: text(line.discount_percent_text, 'discount_percent_text'),
      grossReversalMinor: minor(line.gross_reversal_minor, 'gross_reversal_minor'), discountReversalMinor: minor(line.discount_reversal_minor, 'discount_reversal_minor'), refundMinor: minor(line.refund_minor, 'refund_minor'),
      condition: text(line.condition, 'condition'), inventoryMovementId: nullableNumber(line.inventory_movement_id), inspectionNote: nullableText(line.inspection_note, 'inspection_note'),
    };
    if (includeCost) {
      base.unitCostText = nullableText(line.unit_cost_text, 'unit_cost_text');
      base.costReversalMinor = minor(line.cost_reversal_minor, 'cost_reversal_minor');
    }
    return Object.freeze(base);
  });
  const body: Record<string, unknown> = {
    returnId, refId: text(doc.ref_id, 'ref_id'), status: reversal ? 'reversed' : 'posted', receiptMode: text(doc.receipt_mode, 'receipt_mode'), referenceSaleRef: nullableText(doc.reference_sale_ref, 'reference_sale_ref'),
    locationId, cashSessionId: nullableNumber(doc.cash_session_id), reasonCategory: text(doc.reason_category, 'reason_category'), reasonNote: text(doc.reason_note, 'reason_note'),
    refundTotalMinor: minor(doc.refund_total_minor, 'refund_total_minor'), journalId: text(doc.journal_id, 'journal_id'), approvalId: nullableText(doc.approval_id, 'approval_id'), createdAt: text(doc.created_at, 'created_at'),
    actor: { userId: text(doc.actor_user_id, 'actor_user_id'), deviceId: text(doc.actor_device_id, 'actor_device_id') },
    lines,
    refundAllocation: {
      id: text(allocation.id, 'allocation id'), allocationNo: Number(allocation.allocation_no), originalPaymentAllocationId: nullableNumber(allocation.original_payment_allocation_id),
      channelCode: text(allocation.channel_code, 'channel_code'), bankId: nullableNumber(allocation.bank_id), amountMinor: minor(allocation.amount_minor, 'amount_minor'), custodySnapshot: text(allocation.custody_snapshot, 'custody_snapshot'),
      affectsCashDrawerSnapshot: bool(allocation.affects_cash_drawer_snapshot), settlementKind: text(allocation.settlement_kind, 'settlement_kind'), cashSessionId: nullableNumber(allocation.cash_session_id), journalId: nullableText(allocation.journal_id, 'journal_id'), createdAt: text(allocation.created_at, 'created_at'),
    },
    claim: includeClaim && claim ? claimWire(claim) : null,
    reversal: reversal ? {
      reversalId: text(reversal.id, 'reversal id'), refId: text(reversal.ref_id, 'reversal ref'), reason: text(reversal.reason, 'reason'), journalId: text(reversal.journal_id, 'journal_id'), approvalId: nullableText(reversal.approval_id, 'approval_id'),
      actor: { userId: text(reversal.actor_user_id, 'actor_user_id'), deviceId: text(reversal.actor_device_id, 'actor_device_id') }, cashSessionId: nullableNumber(reversal.cash_session_id), createdAt: text(reversal.created_at, 'created_at'),
    } : null,
  };
  if (includeCost) body.inventoryCostTotalMinor = minor(doc.inventory_cost_total_minor, 'inventory_cost_total_minor');
  return Object.freeze(body);
}
