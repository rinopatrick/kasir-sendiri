import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { formatMoneyMinorString, formatQuantityString, moneyMinorFromUnits, quantityFromUnits } from '../lib/exact-values.ts';
import {
  OPNAME_REASON_CODES,
  OpnameDomainError,
  adjustmentAmountMinor,
  allocateInventoryDocumentNumber,
  executeCanonicalMutation,
  opnameTransitionIdempotencyKey,
  parseOpnameCountQuantity,
  type OpnameCountMode,
  type OpnameReasonCode,
} from './primitives.ts';
import { exactBookQuantityAtHighwater, exactMovingAverageCostAtHighwater, maxMovementHighwaterId } from './stock.ts';

export interface OpnameLineView {
  id: string;
  itemId: number;
  lineNo: number;
  state: string;
  version: number;
  unitSnapshot: string;
  finalObservationId: string | null;
  varianceQty: string | null;
  unitCostMinor: string | null;
  varianceAmountMinor: string | null;
  reasonCode: string | null;
  reviewNote: string | null;
}

export interface OpnameSessionView {
  sessionId: string;
  documentNo: string;
  locationId: number;
  status: string;
  countMode: string;
  version: number;
  initialMovementHighwaterId: number;
  reviewPayloadHash: string | null;
  lines: OpnameLineView[];
}

interface SessionRow {
  id: string;
  document_no: string;
  location_id: number;
  status: string;
  count_mode: string;
  version: number | bigint;
  initial_movement_highwater_id: number | bigint;
  review_payload_hash: string | null;
}

interface LineRow {
  id: string;
  session_id: string;
  item_id: number;
  line_no: number;
  state: string;
  version: number | bigint;
  unit_snapshot: string;
  final_observation_id: string | null;
  final_variance_qty_scaled: number | bigint | null;
  final_unit_cost_minor: number | bigint | null;
  final_variance_amount_minor: number | bigint | null;
  reason_code: string | null;
  review_note: string | null;
}

interface ObservationRow {
  id: string;
  line_id: string;
  attempt_no: number | bigint;
  counted_qty_scaled: number | bigint;
  book_qty_scaled: number | bigint;
  movement_highwater_id: number | bigint;
  valuation_unit_cost_minor: number | bigint | null;
  valuation_state: string;
  actor_user_id: string;
  counted_at: string;
  note: string | null;
  payload_hash: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function bigintValue(value: number | bigint | null): bigint | null {
  if (value === null) return null;
  return typeof value === 'bigint' ? value : BigInt(value);
}

function requireOpnameCapability(db: DatabaseSync, actor: ActorContext, permission: string, locationId: number, objectId?: string): void {
  const access = requireCapability(db, actor, permission, { locationId });
  if (!access.allowed) {
    writeAuditEvent(db, {
      actor,
      action: 'inventory.opname.access_denied',
      objectType: 'stock_opname_session',
      objectId,
      outcome: 'denied',
      reason: `${permission} denied`,
      after: { permission, locationId },
    });
    throw new OpnameDomainError('access_denied', 'access denied');
  }
}

function sessionRow(db: DatabaseSync, sessionId: string): SessionRow {
  const row = db.prepare('SELECT * FROM stock_opname_sessions WHERE id = ?').get(sessionId) as SessionRow | undefined;
  if (!row) throw new OpnameDomainError('session_not_found', 'stock opname session not found');
  return row;
}

function lineRows(db: DatabaseSync, sessionId: string): LineRow[] {
  return db.prepare('SELECT * FROM stock_opname_lines WHERE session_id = ? ORDER BY line_no').all(sessionId) as unknown as LineRow[];
}

function lineRow(db: DatabaseSync, sessionId: string, lineId: string): LineRow {
  const row = db.prepare('SELECT * FROM stock_opname_lines WHERE session_id = ? AND id = ?').get(sessionId, lineId) as LineRow | undefined;
  if (!row) throw new OpnameDomainError('line_not_found', 'stock opname line not found');
  return row;
}

function observationRow(db: DatabaseSync, observationId: string | null): ObservationRow | null {
  if (observationId === null) return null;
  return db.prepare('SELECT * FROM stock_opname_count_observations WHERE id = ?').get(observationId) as ObservationRow | undefined ?? null;
}

function toLineView(row: LineRow): OpnameLineView {
  const variance = bigintValue(row.final_variance_qty_scaled);
  const cost = bigintValue(row.final_unit_cost_minor);
  const amount = bigintValue(row.final_variance_amount_minor);
  return {
    id: row.id,
    itemId: row.item_id,
    lineNo: row.line_no,
    state: row.state,
    version: Number(row.version),
    unitSnapshot: row.unit_snapshot,
    finalObservationId: row.final_observation_id,
    varianceQty: variance === null ? null : formatQuantityString(quantityFromUnits(variance)),
    unitCostMinor: cost === null ? null : formatMoneyMinorString(moneyMinorFromUnits(cost)),
    varianceAmountMinor: amount === null ? null : formatMoneyMinorString(moneyMinorFromUnits(amount)),
    reasonCode: row.reason_code,
    reviewNote: row.review_note,
  };
}

function toSessionView(db: DatabaseSync, row: SessionRow): OpnameSessionView {
  return {
    sessionId: row.id,
    documentNo: row.document_no,
    locationId: row.location_id,
    status: row.status,
    countMode: row.count_mode,
    version: Number(row.version),
    initialMovementHighwaterId: Number(row.initial_movement_highwater_id),
    reviewPayloadHash: row.review_payload_hash,
    lines: lineRows(db, row.id).map(toLineView),
  };
}

function assertVersion(row: SessionRow, expected: number): void {
  if (!Number.isSafeInteger(expected) || expected <= 0) throw new OpnameDomainError('invalid_input', 'expected session version invalid');
  if (Number(row.version) !== expected) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
}

function audit(db: DatabaseSync, actor: ActorContext, action: string, sessionId: string, after: Record<string, unknown>): void {
  writeAuditEvent(db, { actor, action, objectType: 'stock_opname_session', objectId: sessionId, outcome: 'success', after });
}

export function getOpnameSession(db: DatabaseSync, actor: ActorContext, sessionId: string): OpnameSessionView {
  const row = sessionRow(db, sessionId);
  const access = requireCapability(db, actor, 'inventory.opname.read', { locationId: row.location_id });
  if (!access.allowed) {
    // Detail reads are non-enumerating: an out-of-scope existing session is
    // indistinguishable from an absent one, and the denial audit carries no object id.
    writeAuditEvent(db, {
      actor,
      action: 'inventory.opname.access_denied',
      objectType: 'stock_opname_session',
      outcome: 'denied',
      reason: 'inventory.opname.read denied',
      after: { permission: 'inventory.opname.read' },
    });
    throw new OpnameDomainError('session_not_found', 'stock opname session not found');
  }
  return toSessionView(db, row);
}

export function createOpnameSession(db: DatabaseSync, actor: ActorContext, input: { locationId: number; countMode: OpnameCountMode; itemIds: number[]; idempotencyKey: string }): OpnameSessionView {
  if (!Number.isSafeInteger(input.locationId) || input.locationId <= 0) throw new OpnameDomainError('invalid_input', 'location id invalid');
  if (input.countMode !== 'blind' && input.countMode !== 'visible') throw new OpnameDomainError('invalid_input', 'count mode invalid');
  if (!Array.isArray(input.itemIds) || input.itemIds.length === 0) throw new OpnameDomainError('invalid_input', 'at least one explicit item line is required');
  const seen = new Set<number>();
  for (const itemId of input.itemIds) {
    if (!Number.isSafeInteger(itemId) || itemId <= 0) throw new OpnameDomainError('invalid_input', 'item id invalid');
    if (seen.has(itemId)) throw new OpnameDomainError('opname_duplicate_item', 'duplicate item in opname session');
    seen.add(itemId);
  }
  if (typeof input.idempotencyKey !== 'string' || input.idempotencyKey.trim().length === 0) throw new OpnameDomainError('invalid_input', 'idempotency key required');
  const key = `opname:v1:session:create:${input.idempotencyKey}`;
  const payload = { actorUserId: actor.userId, countMode: input.countMode, itemIds: input.itemIds, locationId: input.locationId };
  return executeCanonicalMutation(db, key, payload, () => {
    requireOpnameCapability(db, actor, 'inventory.opname.create', input.locationId);
    const active = db.prepare("SELECT id FROM stock_opname_sessions WHERE location_id = ? AND status IN ('draft','counting','in_review','approved')").get(input.locationId) as { id: string } | undefined;
    if (active) throw new OpnameDomainError('opname_active_session_conflict', 'an active stock opname session already exists for this location');
    for (const itemId of input.itemIds) {
      if (!db.prepare('SELECT id FROM items WHERE id = ?').get(itemId)) throw new OpnameDomainError('invalid_input', 'item not found');
    }
    const id = `ops_${randomUUID()}`;
    const documentNo = allocateInventoryDocumentNumber(db, { documentKind: 'OPN', locationId: input.locationId, domainId: id });
    const timestamp = nowIso();
    const highwater = maxMovementHighwaterId(db);
    db.prepare(`
      INSERT INTO stock_opname_sessions(id, document_no, location_id, status, count_mode, version, initial_movement_highwater_id, created_by_user_id, created_by_device_id, created_at, updated_at)
      VALUES (?, ?, ?, 'draft', ?, 1, ?, ?, ?, ?, ?)
    `).run(id, documentNo, input.locationId, input.countMode, highwater, actor.userId, actor.deviceId, timestamp, timestamp);
    input.itemIds.forEach((itemId, index) => {
      const item = db.prepare('SELECT unit FROM items WHERE id = ?').get(itemId) as { unit: string };
      db.prepare(`
        INSERT INTO stock_opname_lines(id, session_id, item_id, line_no, state, version, unit_snapshot, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'pending', 1, ?, ?, ?)
      `).run(`opl_${randomUUID()}`, id, itemId, index + 1, item.unit, timestamp, timestamp);
    });
    audit(db, actor, 'inventory.opname.session_created', id, { documentNo, locationId: input.locationId, countMode: input.countMode, lineCount: input.itemIds.length, initialMovementHighwaterId: highwater });
    return toSessionView(db, sessionRow(db, id));
  });
}

function transitionKey(action: string, sessionId: string, version: number, actor: ActorContext, payload: unknown): string {
  return opnameTransitionIdempotencyKey({ action, sessionId, expectedSessionVersion: version, actorUserId: actor.userId, payload });
}

export function addOpnameLines(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number; itemIds: number[] }): OpnameSessionView {
  const key = transitionKey('add-lines', input.sessionId, input.expectedSessionVersion, actor, { itemIds: input.itemIds });
  return executeCanonicalMutation(db, key, { itemIds: input.itemIds, actorUserId: actor.userId }, () => {
    const row = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, 'inventory.opname.create', row.location_id, row.id);
    assertVersion(row, input.expectedSessionVersion);
    if (row.status !== 'draft') throw new OpnameDomainError('opname_invalid_state', 'lines can only be added while draft');
    if (input.itemIds.length === 0) return toSessionView(db, row);
    const existing = new Set(lineRows(db, row.id).map((line) => line.item_id));
    const seen = new Set<number>();
    for (const itemId of input.itemIds) {
      if (!Number.isSafeInteger(itemId) || itemId <= 0 || !db.prepare('SELECT id FROM items WHERE id = ?').get(itemId)) throw new OpnameDomainError('invalid_input', 'item id invalid');
      if (existing.has(itemId) || seen.has(itemId)) throw new OpnameDomainError('opname_duplicate_item', 'duplicate item in opname session');
      seen.add(itemId);
    }
    const timestamp = nowIso();
    let lineNo = Math.max(...lineRows(db, row.id).map((line) => line.line_no), 0);
    for (const itemId of input.itemIds) {
      lineNo += 1;
      const item = db.prepare('SELECT unit FROM items WHERE id = ?').get(itemId) as { unit: string };
      db.prepare('INSERT INTO stock_opname_lines(id, session_id, item_id, line_no, state, version, unit_snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)')
        .run(`opl_${randomUUID()}`, row.id, itemId, lineNo, 'pending', item.unit, timestamp, timestamp);
    }
    const updated = db.prepare('UPDATE stock_opname_sessions SET version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND status = ?').run(timestamp, row.id, input.expectedSessionVersion, row.status);
    if (Number(updated.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, 'inventory.opname.lines_added', row.id, { addedItemIds: input.itemIds });
    return toSessionView(db, sessionRow(db, row.id));
  });
}

function simpleTransition(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number }, action: 'activate' | 'approve', permission: string, fromStatus: string, toStatus: string, auditAction: string): OpnameSessionView {
  const key = transitionKey(action, input.sessionId, input.expectedSessionVersion, actor, {});
  return executeCanonicalMutation(db, key, { actorUserId: actor.userId }, () => {
    const row = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, permission, row.location_id, row.id);
    assertVersion(row, input.expectedSessionVersion);
    if (row.status !== fromStatus) throw new OpnameDomainError('opname_invalid_state', `cannot ${action} while ${row.status}`);
    if (action === 'activate' && lineRows(db, row.id).filter((line) => line.state !== 'excluded').length === 0) throw new OpnameDomainError('invalid_input', 'at least one active line is required');
    if (action === 'approve') {
      const bad = lineRows(db, row.id).some((line) => line.state !== 'accepted' && line.state !== 'excluded');
      if (bad) throw new OpnameDomainError('opname_invalid_state', 'review contains undecided or recount lines');
    }
    const timestamp = nowIso();
    const reviewHash = action === 'approve' ? computeReviewPayloadHash(db, row.id) : null;
    const result = action === 'approve'
      ? db.prepare('UPDATE stock_opname_sessions SET status = ?, version = version + 1, review_payload_hash = ?, updated_at = ?, approved_by_user_id = ?, approved_at = ? WHERE id = ? AND version = ? AND status = ?').run(toStatus, reviewHash, timestamp, actor.userId, timestamp, row.id, input.expectedSessionVersion, fromStatus)
      : db.prepare('UPDATE stock_opname_sessions SET status = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND status = ?').run(toStatus, timestamp, row.id, input.expectedSessionVersion, fromStatus);
    if (Number(result.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, auditAction, row.id, { fromStatus, toStatus });
    return toSessionView(db, sessionRow(db, row.id));
  });
}

export function activateOpnameSession(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number }): OpnameSessionView {
  return simpleTransition(db, actor, input, 'activate', 'inventory.opname.create', 'draft', 'counting', 'inventory.opname.session_activated');
}

export function approveOpnameReview(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number }): OpnameSessionView {
  return simpleTransition(db, actor, input, 'approve', 'inventory.opname.review', 'in_review', 'approved', 'inventory.opname.review_approved');
}

export function cancelOpnameSession(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number; reason: string }): OpnameSessionView {
  if (typeof input.reason !== 'string' || input.reason.trim().length === 0 || input.reason.length > 500) throw new OpnameDomainError('invalid_input', 'cancel reason invalid');
  const key = transitionKey('cancel', input.sessionId, input.expectedSessionVersion, actor, { reason: input.reason });
  return executeCanonicalMutation(db, key, { actorUserId: actor.userId, reason: input.reason }, () => {
    const row = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, 'inventory.opname.cancel', row.location_id, row.id);
    assertVersion(row, input.expectedSessionVersion);
    if (!['draft', 'counting', 'in_review', 'approved'].includes(row.status)) throw new OpnameDomainError('opname_invalid_state', `cannot cancel while ${row.status}`);
    const timestamp = nowIso();
    const result = db.prepare("UPDATE stock_opname_sessions SET status = 'cancelled', version = version + 1, updated_at = ?, cancelled_at = ?, cancelled_by_user_id = ?, cancel_reason = ? WHERE id = ? AND version = ? AND status = ?")
      .run(timestamp, timestamp, actor.userId, input.reason, row.id, input.expectedSessionVersion, row.status);
    if (Number(result.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, 'inventory.opname.session_cancelled', row.id, { reason: input.reason });
    return toSessionView(db, sessionRow(db, row.id));
  });
}

export interface CountObservationView {
  observationId: string;
  lineId: string;
  attemptNo: number;
  countedQty: string;
  bookQty: string;
  movementHighwaterId: number;
  valuationState: string;
  unitCostMinor: string | null;
  payloadHash: string;
}

export function submitOpnameCount(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; lineId: string; countedQty: string; note?: string; idempotencyKey: string; expectedSessionVersion: number }): CountObservationView {
  const countedQty = parseOpnameCountQuantity(input.countedQty);
  if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 500 || /data:image|base64/i.test(input.note))) throw new OpnameDomainError('invalid_input', 'count note invalid');
  const hashPayload = { sessionId: input.sessionId, lineId: input.lineId, countedQty: input.countedQty, note: input.note ?? null };
  const key = `opname:v1:count:${input.idempotencyKey}`;
  return executeCanonicalMutation(db, key, { ...hashPayload, actorUserId: actor.userId, expectedSessionVersion: input.expectedSessionVersion }, () => {
    const session = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, 'inventory.opname.count', session.location_id, session.id);
    assertVersion(session, input.expectedSessionVersion);
    if (session.status !== 'counting') throw new OpnameDomainError('opname_invalid_state', `cannot count while ${session.status}`);
    const line = lineRow(db, session.id, input.lineId);
    if (!['pending', 'recount_requested'].includes(line.state)) throw new OpnameDomainError('opname_invalid_state', `cannot count line while ${line.state}`);
    const highwater = maxMovementHighwaterId(db);
    const bookQty = exactBookQuantityAtHighwater(db, { itemId: line.item_id, locationId: session.location_id, highwaterId: highwater });
    let costUnits: bigint | null = null;
    try {
      costUnits = exactMovingAverageCostAtHighwater(db, { itemId: line.item_id, highwaterId: highwater }).units;
    } catch (error) {
      if (!(error instanceof OpnameDomainError && error.code === 'opname_cost_unavailable')) throw error;
    }
    const observationId = `opc_${randomUUID()}`;
    const lastAttempt = db.prepare('SELECT COALESCE(MAX(attempt_no), 0) AS attempt FROM stock_opname_count_observations WHERE line_id = ?').get(line.id) as { attempt: number | bigint };
    const timestamp = nowIso();
    const payloadHash = canonicalPayloadHash(hashPayload);
    db.prepare(`
      INSERT INTO stock_opname_count_observations(
        id, line_id, attempt_no, counted_qty_scaled, book_qty_scaled, movement_highwater_id,
        valuation_unit_cost_minor, valuation_state, actor_user_id, actor_device_id, actor_session_id,
        counted_at, note, idempotency_key, payload_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      observationId, line.id, Number(lastAttempt.attempt) + 1, countedQty.units, bookQty.units, highwater,
      costUnits, costUnits === null ? 'unavailable' : 'valued', actor.userId, actor.deviceId, actor.sessionId,
      timestamp, input.note ?? null, input.idempotencyKey, payloadHash, timestamp,
    );
    db.prepare("UPDATE stock_opname_lines SET state = 'counted', version = version + 1, final_observation_id = ?, updated_at = ? WHERE id = ?")
      .run(observationId, timestamp, line.id);
    audit(db, actor, 'inventory.opname.count_submitted', session.id, { lineId: line.id, observationId, itemId: line.item_id, countedQty: input.countedQty, bookQty: formatQuantityString(bookQty), movementHighwaterId: highwater, valuationState: costUnits === null ? 'unavailable' : 'valued' });
    return {
      observationId,
      lineId: line.id,
      attemptNo: Number(lastAttempt.attempt) + 1,
      countedQty: input.countedQty,
      bookQty: formatQuantityString(bookQty),
      movementHighwaterId: highwater,
      valuationState: costUnits === null ? 'unavailable' : 'valued',
      unitCostMinor: costUnits === null ? null : costUnits.toString(10),
      payloadHash,
    };
  });
}

function validateReasonCode(value: unknown): OpnameReasonCode {
  if (typeof value !== 'string' || !OPNAME_REASON_CODES.includes(value as OpnameReasonCode)) throw new OpnameDomainError('invalid_reason_code', 'reason code invalid');
  return value as OpnameReasonCode;
}

function scanInterimMovements(db: DatabaseSync, session: SessionRow, line: LineRow, observation: ObservationRow, phase: 'review' | 'posting'): void {
  const rows = db.prepare(`
    SELECT id, type FROM movements
    WHERE item_id = ? AND id > ? AND (from_loc = ? OR to_loc = ?)
    ORDER BY id
  `).all(line.item_id, Number(observation.movement_highwater_id), session.location_id, session.location_id) as Array<{ id: number | bigint; type: string }>;
  for (const movement of rows) {
    if (movement.type === 'adjust' || movement.type === 'reversal') throw new OpnameDomainError('opname_movement_conflict', 'manual adjustment or reversal movement conflicts with active opname session');
    db.prepare('INSERT OR IGNORE INTO stock_opname_interim_movements(line_id, movement_id, detection_phase, detected_at) VALUES (?, ?, ?, ?)')
      .run(line.id, Number(movement.id), phase, nowIso());
  }
}

export function computeReviewPayloadHash(db: DatabaseSync, sessionId: string): string {
  const entries: Array<Record<string, unknown>> = [];
  for (const line of lineRows(db, sessionId)) {
    if (line.state === 'excluded') continue;
    const observation = observationRow(db, line.final_observation_id);
    if (!observation) throw new OpnameDomainError('opname_uncounted_lines', 'included opname line has no final count observation');
    entries.push({
      lineId: line.id,
      itemId: line.item_id,
      countedQty: formatQuantityString(quantityFromUnits(bigintValue(observation.counted_qty_scaled) ?? 0n)),
      bookQty: formatQuantityString(quantityFromUnits(bigintValue(observation.book_qty_scaled) ?? 0n)),
      varianceQty: line.final_variance_qty_scaled === null ? null : formatQuantityString(quantityFromUnits(bigintValue(line.final_variance_qty_scaled) ?? 0n)),
      unitCostMinor: line.final_unit_cost_minor === null ? null : String(bigintValue(line.final_unit_cost_minor)),
      varianceAmountMinor: line.final_variance_amount_minor === null ? null : String(bigintValue(line.final_variance_amount_minor)),
      reasonCode: line.reason_code,
      reviewNote: line.review_note,
    });
  }
  entries.sort((left, right) => String(left.lineId) < String(right.lineId) ? -1 : 1);
  return canonicalPayloadHash({ version: 'opname-review-v1', sessionId, lines: entries });
}

export function submitOpnameReview(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number; decisions: Array<{ lineId: string; action: 'accept' | 'exclude' | 'recount'; reasonCode?: string; note?: string }> }): OpnameSessionView {
  if (!Array.isArray(input.decisions) || input.decisions.length === 0) throw new OpnameDomainError('invalid_input', 'review decisions required');
  const key = transitionKey('submit-review', input.sessionId, input.expectedSessionVersion, actor, { decisions: input.decisions });
  return executeCanonicalMutation(db, key, { actorUserId: actor.userId, decisions: input.decisions }, () => {
    const session = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, 'inventory.opname.review', session.location_id, session.id);
    assertVersion(session, input.expectedSessionVersion);
    if (!['counting', 'in_review'].includes(session.status)) throw new OpnameDomainError('opname_invalid_state', `cannot review while ${session.status}`);
    const lines = lineRows(db, session.id);
    const byId = new Map(lines.map((line) => [line.id, line]));
    const seen = new Set<string>();
    for (const decision of input.decisions) {
      if (!byId.has(decision.lineId)) throw new OpnameDomainError('line_not_found', 'stock opname line not found');
      if (seen.has(decision.lineId)) throw new OpnameDomainError('invalid_input', 'duplicate review decision');
      seen.add(decision.lineId);
    }
    const timestamp = nowIso();
    let recount = false;
    for (const line of lines) {
      const decision = input.decisions.find((entry) => entry.lineId === line.id);
      if (!decision) throw new OpnameDomainError('invalid_input', 'review decisions must cover every line');
      const observation = observationRow(db, line.final_observation_id);
      if (decision.action === 'exclude') {
        db.prepare("UPDATE stock_opname_lines SET state = 'excluded', version = version + 1, review_note = ?, updated_at = ? WHERE id = ?").run(decision.note ?? null, timestamp, line.id);
        continue;
      }
      if (!observation) throw new OpnameDomainError('opname_uncounted_lines', 'all non-excluded lines must be counted');
      scanInterimMovements(db, session, line, observation, 'review');
      if (decision.action === 'recount') {
        recount = true;
        db.prepare("UPDATE stock_opname_lines SET state = 'recount_requested', version = version + 1, review_note = ?, updated_at = ? WHERE id = ?").run(decision.note ?? null, timestamp, line.id);
        continue;
      }
      const varianceUnits = (bigintValue(observation.counted_qty_scaled) ?? 0n) - (bigintValue(observation.book_qty_scaled) ?? 0n);
      let cost: ReturnType<typeof moneyMinorFromUnits> | null = null;
      let amount: ReturnType<typeof moneyMinorFromUnits> | null = null;
      let reasonCode: OpnameReasonCode | null = null;
      if (varianceUnits !== 0n) {
        if (observation.actor_user_id === actor.userId) throw new OpnameDomainError('access_denied', 'counter cannot review nonzero variance');
        if (observation.valuation_unit_cost_minor === null) throw new OpnameDomainError('opname_cost_unavailable', 'canonical valuation unavailable for nonzero variance');
        cost = moneyMinorFromUnits(bigintValue(observation.valuation_unit_cost_minor) ?? 0n);
        amount = adjustmentAmountMinor(quantityFromUnits(varianceUnits), cost);
        reasonCode = decision.reasonCode === undefined ? 'selisih_opname' : validateReasonCode(decision.reasonCode);
      } else if (decision.reasonCode !== undefined) {
        reasonCode = validateReasonCode(decision.reasonCode);
      }
      db.prepare(`
        UPDATE stock_opname_lines
        SET state = 'accepted', version = version + 1, final_variance_qty_scaled = ?, final_unit_cost_minor = ?, final_variance_amount_minor = ?, reason_code = ?, review_note = ?, updated_at = ?
        WHERE id = ?
      `).run(varianceUnits, cost?.units ?? null, amount?.units ?? null, reasonCode, decision.note ?? null, timestamp, line.id);
    }
    const status = recount ? 'counting' : 'in_review';
    const provisional = { ...session, status };
    const reviewHash = recount ? null : computeReviewPayloadHash(db, session.id);
    const result = db.prepare('UPDATE stock_opname_sessions SET status = ?, version = version + 1, review_payload_hash = ?, updated_at = ? WHERE id = ? AND version = ?')
      .run(status, reviewHash, timestamp, session.id, input.expectedSessionVersion);
    void provisional;
    if (Number(result.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, 'inventory.opname.review_submitted', session.id, { status, decisionCount: input.decisions.length, reviewPayloadHash: reviewHash });
    return toSessionView(db, sessionRow(db, session.id));
  });
}

export function scanPostingInterimMovements(db: DatabaseSync, session: SessionRow, line: LineRow, observation: ObservationRow): void {
  scanInterimMovements(db, session, line, observation, 'posting');
}

function requireCountOrReviewCapability(db: DatabaseSync, actor: ActorContext, locationId: number, sessionId: string): void {
  const countAccess = requireCapability(db, actor, 'inventory.opname.count', { locationId });
  const reviewAccess = requireCapability(db, actor, 'inventory.opname.review', { locationId });
  if (!countAccess.allowed && !reviewAccess.allowed) {
    writeAuditEvent(db, { actor, action: 'inventory.opname.access_denied', objectType: 'stock_opname_session', objectId: sessionId, outcome: 'denied', reason: 'inventory.opname.count/review denied', after: { locationId } });
    throw new OpnameDomainError('access_denied', 'access denied');
  }
}

export function submitOpnameReviewCoverage(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; expectedSessionVersion: number }): OpnameSessionView {
  const key = transitionKey('submit-review-coverage', input.sessionId, input.expectedSessionVersion, actor, {});
  return executeCanonicalMutation(db, key, { actorUserId: actor.userId }, () => {
    const session = sessionRow(db, input.sessionId);
    requireCountOrReviewCapability(db, actor, session.location_id, session.id);
    assertVersion(session, input.expectedSessionVersion);
    if (session.status !== 'counting') throw new OpnameDomainError('opname_invalid_state', `cannot submit review while ${session.status}`);
    const lines = lineRows(db, session.id);
    for (const line of lines) {
      if (line.state === 'excluded') continue;
      if (line.state !== 'counted' && line.state !== 'accepted') throw new OpnameDomainError('opname_incomplete_count', 'all included opname lines must be counted before review');
      const observation = observationRow(db, line.final_observation_id);
      if (!observation) throw new OpnameDomainError('opname_incomplete_count', 'all included opname lines must be counted before review');
      scanInterimMovements(db, session, line, observation, 'review');
    }
    const timestamp = nowIso();
    const result = db.prepare("UPDATE stock_opname_sessions SET status = 'in_review', version = version + 1, review_payload_hash = NULL, updated_at = ? WHERE id = ? AND version = ? AND status = 'counting'")
      .run(timestamp, session.id, input.expectedSessionVersion);
    if (Number(result.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, 'inventory.opname.review_submitted', session.id, { coverageComplete: true });
    return toSessionView(db, sessionRow(db, session.id));
  });
}

export function requestOpnameRecount(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; lineId: string; reason: string; expectedSessionVersion: number }): OpnameSessionView {
  if (typeof input.reason !== 'string' || input.reason.trim().length === 0 || input.reason.length > 500) throw new OpnameDomainError('invalid_input', 'recount reason invalid');
  const key = transitionKey('recount', input.sessionId, input.expectedSessionVersion, actor, { lineId: input.lineId, reason: input.reason });
  return executeCanonicalMutation(db, key, { actorUserId: actor.userId, lineId: input.lineId, reason: input.reason }, () => {
    const session = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, 'inventory.opname.review', session.location_id, session.id);
    assertVersion(session, input.expectedSessionVersion);
    if (session.status !== 'in_review') throw new OpnameDomainError('opname_invalid_state', `cannot request recount while ${session.status}`);
    const line = lineRow(db, session.id, input.lineId);
    if (!['counted', 'accepted'].includes(line.state)) throw new OpnameDomainError('opname_invalid_state', `cannot recount line while ${line.state}`);
    const timestamp = nowIso();
    db.prepare("UPDATE stock_opname_lines SET state = 'recount_requested', version = version + 1, final_variance_qty_scaled = NULL, final_unit_cost_minor = NULL, final_variance_amount_minor = NULL, reason_code = NULL, review_note = ?, updated_at = ? WHERE id = ?")
      .run(input.reason, timestamp, line.id);
    const result = db.prepare("UPDATE stock_opname_sessions SET status = 'counting', version = version + 1, review_payload_hash = NULL, updated_at = ? WHERE id = ? AND version = ? AND status = 'in_review'")
      .run(timestamp, session.id, input.expectedSessionVersion);
    if (Number(result.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, 'inventory.opname.recount_requested', session.id, { lineId: line.id, reason: input.reason });
    return toSessionView(db, sessionRow(db, session.id));
  });
}

export function decideOpnameLine(db: DatabaseSync, actor: ActorContext, input: { sessionId: string; lineId: string; decision: 'accept' | 'exclude'; observationId?: string; reasonCode?: string; note?: string; expectedSessionVersion: number }): OpnameSessionView {
  if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 500)) throw new OpnameDomainError('invalid_input', 'review note invalid');
  const key = transitionKey('line-decision', input.sessionId, input.expectedSessionVersion, actor, input);
  return executeCanonicalMutation(db, key, { actorUserId: actor.userId, ...input }, () => {
    const session = sessionRow(db, input.sessionId);
    requireOpnameCapability(db, actor, 'inventory.opname.review', session.location_id, session.id);
    assertVersion(session, input.expectedSessionVersion);
    const line = lineRow(db, session.id, input.lineId);
    const timestamp = nowIso();
    if (input.decision === 'exclude') {
      if (!['draft', 'in_review'].includes(session.status)) throw new OpnameDomainError('opname_invalid_state', `cannot exclude line while ${session.status}`);
      if (line.state === 'posted') throw new OpnameDomainError('opname_invalid_state', 'posted line cannot be excluded');
      db.prepare("UPDATE stock_opname_lines SET state = 'excluded', version = version + 1, final_variance_qty_scaled = NULL, final_unit_cost_minor = NULL, final_variance_amount_minor = NULL, reason_code = NULL, review_note = ?, updated_at = ? WHERE id = ?")
        .run(input.note ?? null, timestamp, line.id);
    } else if (input.decision === 'accept') {
      if (session.status !== 'in_review') throw new OpnameDomainError('opname_invalid_state', `cannot accept line while ${session.status}`);
      if (line.state !== 'counted') throw new OpnameDomainError('opname_invalid_state', `cannot accept line while ${line.state}`);
      const observation = observationRow(db, line.final_observation_id);
      if (!observation) throw new OpnameDomainError('opname_uncounted_lines', 'accepted line is missing count evidence');
      if (input.observationId !== undefined && input.observationId !== observation.id) throw new OpnameDomainError('opname_invalid_state', 'observation does not match final line count');
      scanInterimMovements(db, session, line, observation, 'review');
      const varianceUnits = (bigintValue(observation.counted_qty_scaled) ?? 0n) - (bigintValue(observation.book_qty_scaled) ?? 0n);
      let cost: ReturnType<typeof moneyMinorFromUnits> | null = null;
      let amount: ReturnType<typeof moneyMinorFromUnits> | null = null;
      let reasonCode: OpnameReasonCode | null = null;
      if (varianceUnits !== 0n) {
        if (observation.actor_user_id === actor.userId) throw new OpnameDomainError('access_denied', 'counter cannot review nonzero variance');
        if (observation.valuation_unit_cost_minor === null) throw new OpnameDomainError('opname_cost_unavailable', 'canonical valuation unavailable for nonzero variance');
        cost = moneyMinorFromUnits(bigintValue(observation.valuation_unit_cost_minor) ?? 0n);
        amount = adjustmentAmountMinor(quantityFromUnits(varianceUnits), cost);
        reasonCode = input.reasonCode === undefined ? 'selisih_opname' : validateReasonCode(input.reasonCode);
      } else if (input.reasonCode !== undefined) reasonCode = validateReasonCode(input.reasonCode);
      db.prepare(`UPDATE stock_opname_lines SET state = 'accepted', version = version + 1, final_variance_qty_scaled = ?, final_unit_cost_minor = ?, final_variance_amount_minor = ?, reason_code = ?, review_note = ?, updated_at = ? WHERE id = ?`)
        .run(varianceUnits, cost?.units ?? null, amount?.units ?? null, reasonCode, input.note ?? null, timestamp, line.id);
    } else throw new OpnameDomainError('invalid_input', 'line decision invalid');
    const result = db.prepare('UPDATE stock_opname_sessions SET version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND status = ?')
      .run(timestamp, session.id, input.expectedSessionVersion, session.status);
    if (Number(result.changes) !== 1) throw new OpnameDomainError('opname_stale_version', 'stock opname session version is stale');
    audit(db, actor, 'inventory.opname.line_decision_changed', session.id, { lineId: line.id, decision: input.decision });
    return toSessionView(db, sessionRow(db, session.id));
  });
}

export function readOpnameSessionRow(db: DatabaseSync, sessionId: string): SessionRow {
  return sessionRow(db, sessionId);
}

export function readOpnameLineRows(db: DatabaseSync, sessionId: string): LineRow[] {
  return lineRows(db, sessionId);
}

export function readObservationRow(db: DatabaseSync, observationId: string | null): ObservationRow | null {
  return observationRow(db, observationId);
}
