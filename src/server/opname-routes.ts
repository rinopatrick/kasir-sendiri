import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { formatMoneyMinorString, formatQuantityString, moneyMinorFromUnits, multiplyMoneyMinorByQuantity, quantityFromUnits } from '../lib/exact-values.ts';
import { postOpnameSession } from '../opname/posting-service.ts';
import { classifyCanonicalMutation, OpnameDomainError, OPNAME_SESSION_STATUSES } from '../opname/primitives.ts';
import {
  activateOpnameSession,
  addOpnameLines,
  approveOpnameReview,
  cancelOpnameSession,
  createOpnameSession,
  decideOpnameLine,
  getOpnameSession,
  requestOpnameRecount,
  submitOpnameCount,
  submitOpnameReviewCoverage,
} from '../opname/session-service.ts';
import { exactCurrentStock } from '../opname/stock.ts';
import { ApiError, type RouteContext, type RouteDefinition, type RouteLocationSelector } from './router.ts';
import { assertNoDuplicateQueryKeys } from './query-validation.ts';

function actor(c: RouteContext): ActorContext {
  if (!c.actor) throw new ApiError(401, 'unauthenticated', 'authentication required');
  return c.actor;
}

function objectBody(body: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new TypeError('request body must be an object');
  const record = body as Record<string, unknown>;
  const whitelist = new Set(allowed);
  for (const key of Object.keys(record)) if (!whitelist.has(key)) throw new TypeError(`request body contains unknown key ${key}`);
  return record;
}

function requiredText(record: Record<string, unknown>, key: string, max = 500): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) throw new TypeError(`${key} must be non-empty string`);
  return value;
}

function optionalText(record: Record<string, unknown>, key: string, max = 500): string | undefined {
  const value = record[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || value.length > max || /data:image|base64/i.test(value)) throw new TypeError(`${key} must be string`);
  return value;
}

function positiveInt(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${key} must be positive integer`);
  return value as number;
}

function itemIds(record: Record<string, unknown>): number[] {
  const value = record.itemIds;
  if (!Array.isArray(value) || value.length === 0 || value.length > 1000) throw new TypeError('itemIds must be non-empty array');
  return value.map((item) => {
    if (!Number.isSafeInteger(item) || (item as number) <= 0) throw new TypeError('itemIds must contain positive integers');
    return item as number;
  });
}

function versioned(record: Record<string, unknown>): number {
  return positiveInt(record, 'expectedSessionVersion');
}

function quantityErrorCode(value: unknown): never {
  if (typeof value === 'string' && /^[0-9]+(?:\.[0-9]+)?$/.test(value) && value.includes('.') && value.split('.')[1].length > 6) {
    throw new ApiError(400, 'opname_count_scale_invalid', 'count quantity supports at most six fractional digits');
  }
  throw new ApiError(400, 'opname_count_invalid', 'count quantity must be canonical unsigned scale-6 decimal text');
}

function apiError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (error instanceof OpnameDomainError) {
    if (error.code === 'access_denied') throw new ApiError(403, 'forbidden', 'access denied');
    if (error.code === 'session_not_found' || error.code === 'line_not_found') throw new ApiError(404, 'not_found', 'not found');
    if (error.code === 'invalid_input' || error.code === 'invalid_reason_code' || error.code === 'invalid_adjustment_quantity') throw new ApiError(400, 'invalid_request', 'invalid request');
    if (error.code === 'invalid_count_quantity') throw new ApiError(400, 'opname_count_invalid', 'count quantity must be canonical unsigned scale-6 decimal text');
    if (error.code === 'approval_required') {
      const payload = error.details?.approvalPayload as Record<string, unknown> | undefined;
      throw new ApiError(409, 'approval_required', 'approval required', {
        approvalRequired: true,
        approvalRequest: {
          actionType: 'inventory.opname.post',
          reason: typeof payload?.reason === 'string' ? payload.reason : 'stock opname posting',
          payload: payload ?? {},
        },
      });
    }
    const code = error.code === 'opname_uncounted_lines' ? 'opname_incomplete_count' : error.code;
    throw new ApiError(409, code, error.message);
  }
  if (error instanceof TypeError) throw new ApiError(400, 'invalid_request', 'invalid request');
  if (error instanceof Error) {
    if (error.message === 'access denied' || error.message.includes('location scope mismatch')) throw new ApiError(403, 'forbidden', 'access denied');
    if (error.message.includes('approval payload mismatch')) throw new ApiError(409, 'approval_payload_mismatch', 'approval payload mismatch');
    if (error.message.startsWith('approval') || error.message.includes('approval ')) throw new ApiError(409, 'approval_invalid', error.message);
    if (error.message.includes('posting rule') || error.message.includes('account mapping')) throw new ApiError(409, 'posting_rule_missing', 'posting rule missing');
    throw new ApiError(400, 'invalid_request', 'invalid request');
  }
  throw error;
}

function mutation<T>(work: () => T): T {
  try { return work(); } catch (error) { apiError(error); }
}

function can(db: DatabaseSync, a: ActorContext, permission: string, locationId: number): boolean {
  return requireCapability(db, a, permission, { locationId }).allowed;
}

function bigintValue(value: number | bigint | null): bigint | null {
  if (value === null) return null;
  return typeof value === 'bigint' ? value : BigInt(value);
}

interface DetailLineRow {
  id: string; item_id: number; line_no: number; state: string; version: number | bigint; unit_snapshot: string;
  final_observation_id: string | null; final_variance_qty_scaled: number | bigint | null; final_unit_cost_minor: number | bigint | null;
  final_variance_amount_minor: number | bigint | null; reason_code: string | null; review_note: string | null;
  counted_qty_scaled: number | bigint | null; book_qty_scaled: number | bigint | null; valuation_unit_cost_minor: number | bigint | null;
}

function detailView(db: DatabaseSync, a: ActorContext, sessionId: string): Record<string, unknown> {
  const session = getOpnameSession(db, a, sessionId);
  const rows = db.prepare(`
    SELECT l.*, o.counted_qty_scaled, o.book_qty_scaled, o.valuation_unit_cost_minor
    FROM stock_opname_lines l
    LEFT JOIN stock_opname_count_observations o ON o.id = l.final_observation_id
    WHERE l.session_id = ? ORDER BY l.line_no
  `).all(sessionId) as unknown as DetailLineRow[];
  const review = can(db, a, 'inventory.opname.review', session.locationId);
  const stockRead = can(db, a, 'inventory.stock.read', session.locationId);
  const costRead = can(db, a, 'inventory.cost.read', session.locationId);
  const bookVisible = session.countMode === 'blind' ? review : stockRead;
  let totalAbsoluteVarianceMinor = 0n;
  const lines = rows.map((row) => {
    const counted = bigintValue(row.counted_qty_scaled);
    const book = bigintValue(row.book_qty_scaled);
    const variance = counted !== null && book !== null ? counted - book : bigintValue(row.final_variance_qty_scaled);
    const observedCost = bigintValue(row.valuation_unit_cost_minor) ?? bigintValue(row.final_unit_cost_minor);
    let amount = bigintValue(row.final_variance_amount_minor);
    if (amount === null && variance !== null && observedCost !== null) {
      amount = variance === 0n ? 0n : multiplyMoneyMinorByQuantity(moneyMinorFromUnits(observedCost), quantityFromUnits(variance < 0n ? -variance : variance), 'half-up').units;
    }
    if (variance !== null && variance !== 0n && amount !== null) {
      totalAbsoluteVarianceMinor += amount;
    }
    const result: Record<string, unknown> = {
      id: row.id,
      itemId: row.item_id,
      lineNo: row.line_no,
      state: row.state,
      version: Number(row.version),
      unitSnapshot: row.unit_snapshot,
      finalObservationId: row.final_observation_id,
      reasonCode: row.reason_code,
      reviewNote: row.review_note,
    };
    if (counted !== null) result.countedQty = formatQuantityString(quantityFromUnits(counted));
    if (bookVisible) {
      if (book !== null) result.bookQty = formatQuantityString(quantityFromUnits(book));
      if (variance !== null) result.varianceQty = formatQuantityString(quantityFromUnits(variance));
      result.currentStock = formatQuantityString(exactCurrentStock(db, { itemId: row.item_id, locationId: session.locationId }));
    }
    if (costRead) {
      if (observedCost !== null) result.unitCostMinor = formatMoneyMinorString(moneyMinorFromUnits(observedCost));
      if (amount !== null) result.varianceAmountMinor = formatMoneyMinorString(moneyMinorFromUnits(amount));
    }
    return result;
  });
  const response: Record<string, unknown> = {
    ...session,
    lines,
    lineCount: rows.length,
    countedLineCount: rows.filter((row) => row.state === 'counted' || row.state === 'accepted' || row.state === 'posted').length,
    acceptedLineCount: rows.filter((row) => row.state === 'accepted' || row.state === 'posted').length,
    excludedLineCount: rows.filter((row) => row.state === 'excluded').length,
  };
  if (costRead) response.totalAbsoluteVarianceMinor = totalAbsoluteVarianceMinor.toString(10);
  return response;
}

function redactCount<T extends Record<string, unknown>>(db: DatabaseSync, a: ActorContext, sessionId: string, result: T): T {
  const row = db.prepare('SELECT location_id, count_mode FROM stock_opname_sessions WHERE id = ?').get(sessionId) as { location_id: number; count_mode: string } | undefined;
  if (!row) return result;
  const review = can(db, a, 'inventory.opname.review', Number(row.location_id));
  const stockRead = can(db, a, 'inventory.stock.read', Number(row.location_id));
  const costRead = can(db, a, 'inventory.cost.read', Number(row.location_id));
  const copy = { ...result } as Record<string, unknown>;
  if (!(row.count_mode === 'blind' ? review : stockRead)) {
    delete copy.bookQty;
    delete copy.varianceQty;
  }
  if (!costRead) delete copy.unitCostMinor;
  return copy as T;
}

function createReplay(db: DatabaseSync, input: { locationId: number; countMode: string; itemIds: number[]; idempotencyKey: string }, a: ActorContext): boolean {
  return classifyCanonicalMutation(db, `opname:v1:session:create:${input.idempotencyKey}`, { actorUserId: a.userId, countMode: input.countMode, itemIds: input.itemIds, locationId: input.locationId }) === 'replay';
}

function countReplay(db: DatabaseSync, input: { sessionId: string; lineId: string; countedQty: string; note?: string; idempotencyKey: string; expectedSessionVersion: number }, a: ActorContext): boolean {
  return classifyCanonicalMutation(db, `opname:v1:count:${input.idempotencyKey}`, {
    sessionId: input.sessionId,
    lineId: input.lineId,
    countedQty: input.countedQty,
    note: input.note ?? null,
    actorUserId: a.userId,
    expectedSessionVersion: input.expectedSessionVersion,
  }) === 'replay';
}

function postReplay(db: DatabaseSync, input: { sessionId: string; expectedSessionVersion: number; idempotencyKey: string; reason: string }, a: ActorContext): boolean {
  return classifyCanonicalMutation(db, `opname:v1:post:${input.idempotencyKey}`, { actorUserId: a.userId, expectedSessionVersion: input.expectedSessionVersion, reason: input.reason, sessionId: input.sessionId }) === 'replay';
}

function createBody(body: unknown) {
  const record = objectBody(body, ['locationId', 'countMode', 'itemIds', 'idempotencyKey']);
  const countMode = requiredText(record, 'countMode', 20);
  if (countMode !== 'blind' && countMode !== 'visible') throw new TypeError('countMode invalid');
  return { locationId: positiveInt(record, 'locationId'), countMode: countMode as 'blind' | 'visible', itemIds: itemIds(record), idempotencyKey: requiredText(record, 'idempotencyKey', 200) };
}

function versionOnlyBody(body: unknown) {
  const record = objectBody(body, ['expectedSessionVersion']);
  return { expectedSessionVersion: versioned(record) };
}

function handleCreate(c: RouteContext) {
  return mutation(() => {
    const a = actor(c); const input = createBody(c.body); const replay = createReplay(c.db, input, a);
    return { status: replay ? 200 : 201, body: createOpnameSession(c.db, a, input) };
  });
}

function handleAddLines(c: RouteContext) {
  return mutation(() => {
    const record = objectBody(c.body, ['itemIds', 'expectedSessionVersion']);
    return addOpnameLines(c.db, actor(c), { sessionId: c.params.id!, itemIds: itemIds(record), expectedSessionVersion: versioned(record) });
  });
}

function handleCount(c: RouteContext) {
  return mutation(() => {
    const record = objectBody(c.body, ['lineId', 'countedQty', 'note', 'idempotencyKey', 'expectedSessionVersion']);
    if (typeof record.countedQty !== 'string' || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(record.countedQty)) quantityErrorCode(record.countedQty);
    const input = {
      sessionId: c.params.id!,
      lineId: requiredText(record, 'lineId', 120),
      countedQty: record.countedQty,
      ...(record.note === undefined ? {} : { note: optionalText(record, 'note') }),
      idempotencyKey: requiredText(record, 'idempotencyKey', 200),
      expectedSessionVersion: versioned(record),
    } as const;
    const a = actor(c); const replay = countReplay(c.db, input, a);
    const result = submitOpnameCount(c.db, a, input);
    return { status: replay ? 200 : 201, body: redactCount(c.db, a, input.sessionId, result as unknown as Record<string, unknown>) };
  });
}

function handleDecision(c: RouteContext) {
  return mutation(() => {
    const record = objectBody(c.body, ['decision', 'observationId', 'reasonCode', 'note', 'expectedSessionVersion']);
    const decision = requiredText(record, 'decision', 20);
    if (decision !== 'accept' && decision !== 'exclude') throw new TypeError('decision invalid');
    return decideOpnameLine(c.db, actor(c), {
      sessionId: c.params.id!, lineId: c.params.lineId!, decision,
      ...(record.observationId === undefined ? {} : { observationId: optionalText(record, 'observationId', 120) }),
      ...(record.reasonCode === undefined ? {} : { reasonCode: optionalText(record, 'reasonCode', 80) }),
      ...(record.note === undefined ? {} : { note: optionalText(record, 'note') }),
      expectedSessionVersion: versioned(record),
    });
  });
}

function handleRecount(c: RouteContext) {
  return mutation(() => {
    const record = objectBody(c.body, ['reason', 'expectedSessionVersion']);
    return requestOpnameRecount(c.db, actor(c), { sessionId: c.params.id!, lineId: c.params.lineId!, reason: requiredText(record, 'reason'), expectedSessionVersion: versioned(record) });
  });
}

function handleCancel(c: RouteContext) {
  return mutation(() => {
    const record = objectBody(c.body, ['reason', 'expectedSessionVersion']);
    return cancelOpnameSession(c.db, actor(c), { sessionId: c.params.id!, reason: requiredText(record, 'reason'), expectedSessionVersion: versioned(record) });
  });
}

function handlePost(c: RouteContext) {
  return mutation(() => {
    const record = objectBody(c.body, ['expectedSessionVersion', 'idempotencyKey', 'reason', 'approval']);
    let approval: { approvalId: string; code: string } | undefined;
    if (record.approval !== undefined) {
      const nested = objectBody(record.approval, ['approvalId', 'code']);
      approval = { approvalId: requiredText(nested, 'approvalId', 120), code: requiredText(nested, 'code', 20) };
    }
    const input = {
      sessionId: c.params.id!,
      expectedSessionVersion: versioned(record),
      idempotencyKey: requiredText(record, 'idempotencyKey', 200),
      reason: requiredText(record, 'reason'),
      ...(approval === undefined ? {} : { approval }),
    };
    const a = actor(c); const replay = postReplay(c.db, input, a);
    const result = postOpnameSession(c.db, a, input);
    return { status: replay ? 200 : 201, body: result };
  });
}

function query(c: RouteContext): URLSearchParams {
  const params = new URL(c.request.url ?? '/', 'http://localhost').searchParams;
  assertNoDuplicateQueryKeys(params);
  return params;
}

function queryLocation(params: URLSearchParams): number | undefined {
  const raw = params.get('locationId');
  if (raw === null) return undefined;
  if (!/^[1-9][0-9]*$/.test(raw)) throw new TypeError('locationId invalid');
  return Number(raw);
}

function handleList(c: RouteContext) {
  return mutation(() => {
    const a = actor(c); const params = query(c); const explicit = queryLocation(params);
    const locationId = explicit ?? a.locationId;
    if (locationId === null || locationId === undefined) throw new ApiError(400, 'invalid_request', 'locationId required');
    if (!can(c.db, a, 'inventory.opname.read', locationId)) throw new ApiError(403, 'forbidden', 'access denied');
    const status = params.get('status');
    if (status !== null && !OPNAME_SESSION_STATUSES.includes(status as never)) throw new TypeError('status invalid');
    const limitRaw = params.get('limit'); const limit = limitRaw === null ? 50 : Number(limitRaw);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('limit invalid');
    const clauses = ['location_id = ?']; const values: unknown[] = [locationId];
    if (status !== null) { clauses.push('status = ?'); values.push(status); }
    if (params.get('from') !== null) { clauses.push('created_at >= ?'); values.push(params.get('from')); }
    if (params.get('to') !== null) { clauses.push('created_at <= ?'); values.push(params.get('to')); }
    const cursor = params.get('cursor');
    if (cursor !== null) {
      const decoded = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
      if (decoded.length !== 2) throw new TypeError('cursor invalid');
      clauses.push('(created_at > ? OR (created_at = ? AND id > ?))'); values.push(decoded[0], decoded[0], decoded[1]);
    }
    const rows = c.db.prepare(`
      SELECT s.*, COUNT(l.id) AS line_count,
        SUM(CASE WHEN l.state IN ('counted','accepted','posted') THEN 1 ELSE 0 END) AS counted_line_count
      FROM stock_opname_sessions s LEFT JOIN stock_opname_lines l ON l.session_id = s.id
      WHERE ${clauses.join(' AND ')}
      GROUP BY s.id ORDER BY s.created_at, s.id LIMIT ?
    `).all(...values as never[], limit + 1) as Array<Record<string, unknown>>;
    const page = rows.slice(0, limit);
    const sessions = page.map((row) => ({
      sessionId: row.id,
      documentNo: row.document_no,
      locationId: row.location_id,
      status: row.status,
      countMode: row.count_mode,
      version: Number(row.version),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lineCount: Number(row.line_count ?? 0),
      countedLineCount: Number(row.counted_line_count ?? 0),
    }));
    const last = page.length === limit && rows.length > limit ? page[page.length - 1] : undefined;
    const nextCursor = last === undefined ? null : Buffer.from(`${last.created_at}|${last.id}`, 'utf8').toString('base64url');
    return { sessions, items: sessions, nextCursor };
  });
}

const bodyLocation: RouteLocationSelector = ({ body }) => {
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const value = (body as Record<string, unknown>).locationId;
    if (Number.isSafeInteger(value)) return value as number;
  }
  return undefined;
};

const sessionLocation: RouteLocationSelector = ({ db, params }) => {
  const row = db.prepare('SELECT location_id FROM stock_opname_sessions WHERE id = ?').get(params.id) as { location_id: number } | undefined;
  return row === undefined ? undefined : Number(row.location_id);
};

const listLocation: RouteLocationSelector = ({ request }) => {
  const params = new URL(request.url ?? '/', 'http://localhost').searchParams;
  assertNoDuplicateQueryKeys(params, ['locationId']);
  const raw = params.get('locationId');
  return raw !== null && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : undefined;
};

function route(method: RouteDefinition['method'], path: string, permission: string, csrf: boolean, handler: RouteDefinition['handler'], location?: RouteLocationSelector, alternativePermissions?: readonly string[]): RouteDefinition {
  return { method, path, permission, auth: 'required', csrf, handler, ...(location ? { location } : {}), ...(alternativePermissions ? { alternativePermissions } : {}) };
}

export function opnameRoutes(): RouteDefinition[] {
  return [
    route('POST', '/api/opname/sessions', 'inventory.opname.create', true, handleCreate, bodyLocation),
    route('GET', '/api/opname/sessions', 'inventory.opname.read', false, handleList, listLocation),
    {
      method: 'GET', path: '/api/opname/sessions/:id', permission: 'inventory.opname.read', auth: 'required', csrf: false,
      locationAuthorization: 'any-accessible', handler: (c) => mutation(() => detailView(c.db, actor(c), c.params.id!)),
    },
    route('POST', '/api/opname/sessions/:id/lines', 'inventory.opname.create', true, handleAddLines, sessionLocation),
    route('POST', '/api/opname/sessions/:id/activate', 'inventory.opname.create', true, (c) => mutation(() => activateOpnameSession(c.db, actor(c), { sessionId: c.params.id!, ...versionOnlyBody(c.body) })), sessionLocation),
    route('POST', '/api/opname/sessions/:id/counts', 'inventory.opname.count', true, handleCount, sessionLocation),
    route('POST', '/api/opname/sessions/:id/submit-review', 'inventory.opname.count', true, (c) => mutation(() => submitOpnameReviewCoverage(c.db, actor(c), { sessionId: c.params.id!, ...versionOnlyBody(c.body) })), sessionLocation, ['inventory.opname.review']),
    route('POST', '/api/opname/sessions/:id/lines/:lineId/recount', 'inventory.opname.review', true, handleRecount, sessionLocation),
    route('POST', '/api/opname/sessions/:id/lines/:lineId/decision', 'inventory.opname.review', true, handleDecision, sessionLocation),
    route('POST', '/api/opname/sessions/:id/approve-review', 'inventory.opname.review', true, (c) => mutation(() => approveOpnameReview(c.db, actor(c), { sessionId: c.params.id!, ...versionOnlyBody(c.body) })), sessionLocation),
    route('POST', '/api/opname/sessions/:id/post', 'inventory.opname.post', true, handlePost, sessionLocation),
    route('POST', '/api/opname/sessions/:id/cancel', 'inventory.opname.cancel', true, handleCancel, sessionLocation),
  ];
}
