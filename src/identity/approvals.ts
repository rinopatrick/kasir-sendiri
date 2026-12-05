import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from './audit.ts';
import { requireCapability } from './authorization.ts';
import { CANONICAL_PAYLOAD_VERSION, canonicalJson, canonicalPayloadHash } from '../lib/canonical-json.ts';
import type { ActorContext, ApprovalConsumeInput, ApprovalRecord, ApprovalStatus } from './types.ts';

const APPROVAL_ID_PREFIX = 'apr_';
const CODE_DIGITS = 6;
const CODE_SPACE = 1_000_000;
const DEFAULT_CODE_EXPIRY_MINUTES = 10;
const MIN_CODE_EXPIRY_MINUTES = 5;
const MAX_CODE_EXPIRY_MINUTES = 15;
const DEFAULT_MAX_WRONG_ATTEMPTS = 5;
const MAX_WRONG_ATTEMPTS_BOUND = 10;
const ACTION_TYPE_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const ACCESS_DENIED_MESSAGE = 'access denied';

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

function isValidActionType(actionType: unknown): actionType is string {
  return typeof actionType === 'string' && ACTION_TYPE_PATTERN.test(actionType);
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

function toRecord(row: ApprovalRow): ApprovalRecord {
  return {
    id: row.id,
    actionType: row.action_type,
    status: row.status,
    payloadHash: row.payload_hash,
    payloadSummary: parseSummary(row.payload_summary_json),
    requesterUserId: row.requester_user_id,
    requestedAt: row.requested_at,
    expiresAt: row.expires_at,
    approverUserId: row.approver_user_id,
    wrongAttempts: Number(row.wrong_attempts),
    consumedAt: row.consumed_at,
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

function decideCapabilityKey(actionType: string): string {
  return `approval.decide.${actionType}`;
}

function assertCapability(db: DatabaseSync, actor: ActorContext, key: string): void {
  const access = requireCapability(db, actor, key);
  if (!access.allowed) throw new Error(ACCESS_DENIED_MESSAGE);
}

function assertValidActorShape(actor: unknown): asserts actor is ActorContext {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor must be an object');
  const candidate = actor as Partial<ActorContext>;
  if (typeof candidate.userId !== 'string' || typeof candidate.sessionId !== 'string' || typeof candidate.deviceId !== 'string') {
    throw new TypeError('actor context is incomplete');
  }
}

// ---------------------------------------------------------------------------
// requestApproval
// ---------------------------------------------------------------------------

export function requestApproval(db: DatabaseSync, actor: ActorContext, input: ApprovalRequestInput): ApprovalRecord {
  if (typeof input !== 'object' || input === null) throw new TypeError('approval request input must be an object');
  if (!isValidActionType(input.actionType)) throw new TypeError('approval action type is invalid');
  if (!isPlainObject(input.payload)) throw new TypeError('approval payload must be a plain object');
  if (typeof input.reason !== 'string' || input.reason.trim().length === 0) throw new TypeError('approval request reason must be non-empty');
  if (input.summary !== undefined && !isPlainObject(input.summary)) throw new TypeError('approval summary must be a plain object');
  assertValidActorShape(actor);
  assertCapability(db, actor, 'approval.request');

  const reason = input.reason.trim();
  const payloadSnapshot = canonicalJson(input.payload);
  const payloadHash = canonicalPayloadHash(input.payload);
  const payloadSummary = { ...(input.summary ?? {}), actionType: input.actionType, reason };

  return withinTransaction(db, () => {
    const id = `${APPROVAL_ID_PREFIX}${randomUUID()}`;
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
      input.actionType,
      CANONICAL_PAYLOAD_VERSION,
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
      after: { approvalId: id, actionType: input.actionType, status: 'pending', payloadHash, reason, expiresAt },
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

export function decideApproval(
  db: DatabaseSync,
  actor: ActorContext,
  approvalId: string,
  decision: 'approve' | 'reject',
  reason: string,
): { approval: ApprovalRecord; code?: string } {
  if (typeof approvalId !== 'string' || approvalId.trim().length === 0) throw new TypeError('approval id must be non-empty');
  if (decision !== 'approve' && decision !== 'reject') throw new TypeError('approval decision must be approve or reject');
  if (typeof reason !== 'string' || reason.trim().length === 0) throw new TypeError('approval decision reason must be non-empty');
  assertValidActorShape(actor);
  const normalizedReason = reason.trim();

  const outcome = withinTransaction(db, (): DecisionOutcome => {
    const row = readApproval(db, approvalId);
    if (!row) return { kind: 'error', message: 'approval not found' };
    if ((row.status === 'pending' || row.status === 'approved') && isClockExpired(row.expires_at, Date.now())) {
      transitionToExpired(db, row);
      return { kind: 'error', message: 'approval expired' };
    }
    if (row.status !== 'pending') return { kind: 'error', message: 'approval is not pending' };
    if (row.requester_user_id === actor.userId) {
      return { kind: 'error', message: 'requester cannot decide their own approval request' };
    }
    const access = requireCapability(db, actor, decideCapabilityKey(row.action_type));
    if (!access.allowed) return { kind: 'error', message: ACCESS_DENIED_MESSAGE };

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
  if (typeof input.approvalId !== 'string' || input.approvalId.trim().length === 0) throw new TypeError('approval id must be non-empty');
  // Consume V1 always requires the one-time numeric code; there is no same-device bypass.
  if (typeof input.code !== 'string') throw new TypeError('approval code must be a string');
  if (!isValidActionType(input.actionType)) throw new TypeError('approval action type is invalid');
  if (!isPlainObject(input.payload)) throw new TypeError('approval payload must be a plain object');
  if (typeof input.idempotencyKey !== 'string' || input.idempotencyKey.trim().length === 0) {
    throw new TypeError('consume idempotency key must be non-empty');
  }
  assertValidActorShape(input.actor);
  return {
    approvalId: input.approvalId,
    code: input.code,
    actionType: input.actionType,
    payload: input.payload,
    actor: input.actor,
    idempotencyKey: input.idempotencyKey,
  };
}

type ConsumptionEvaluation =
  | { ok: true; row: ApprovalRow }
  | { ok: false; message: string };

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
    correlationId: input.idempotencyKey,
  });
}

/**
 * Evaluates whether the consume input may proceed against the current row.
 * In `preflight` mode wrong-attempt increments, denial audits, and lazy expiry
 * transitions are written inside the caller's transaction scope; in `inline`
 * mode the evaluation is read-only because the business transaction owns
 * commit/rollback and preflight already accounted for any code failure.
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

  if (row.payload_version !== CANONICAL_PAYLOAD_VERSION) return { ok: false, message: 'approval payload version is unsupported' };
  const payloadHash = canonicalPayloadHash(input.payload);
  if (payloadHash !== row.payload_hash) {
    if (mode === 'preflight') {
      auditConsumeDenied(db, input, 'approval payload mismatch', { attemptedPayloadHash: payloadHash });
    }
    return { ok: false, message: 'approval payload mismatch' };
  }

  if (Number(row.wrong_attempts) >= maxWrongAttempts(db)) return { ok: false, message: 'approval code locked' };
  if (row.code_hash === null || row.code_salt === null) return { ok: false, message: 'invalid approval code' };
  if (row.code_expires_at !== null && isClockExpired(row.code_expires_at, nowMs)) {
    return { ok: false, message: 'approval expired' };
  }

  const candidateHash = sha256Hex(`${row.code_salt}:${input.code}`);
  if (!hashEquals(row.code_hash, candidateHash)) {
    if (mode === 'preflight') {
      db.prepare('UPDATE approvals SET wrong_attempts = wrong_attempts + 1 WHERE id = ?').run(row.id);
      auditConsumeDenied(db, input, 'invalid approval code', { wrongAttempts: Number(row.wrong_attempts) + 1 });
    }
    return { ok: false, message: 'invalid approval code' };
  }
  return { ok: true, row };
}

/**
 * Preflight validation before the business transaction starts. Runs outside any
 * caller transaction so wrong-attempt counting and denial audits commit
 * independently even when the business posting never runs or fails later.
 */
export function validateApprovalForConsumption(db: DatabaseSync, input: ApprovalConsumeInput): void {
  if (db.isTransaction) {
    throw new Error('validateApprovalForConsumption must not run inside a caller transaction: wrong-attempt counting must commit independently');
  }
  const normalized = validateConsumeInputShape(input);
  const outcome = withImmediateTransaction(db, () => evaluateConsumption(db, normalized, 'preflight'));
  if (!outcome.ok) throw new Error(outcome.message);
}

/**
 * Conditional exactly-once consume. When called inside the business transaction
 * the consume, its audit, and the business posting commit or roll back together.
 * When called standalone it performs the independent-commit preflight first and
 * then consumes in its own transaction.
 */
export function consumeApproval(db: DatabaseSync, input: ApprovalConsumeInput): ApprovalRecord {
  const normalized = validateConsumeInputShape(input);
  if (!db.isTransaction) {
    validateApprovalForConsumption(db, input);
  }
  return withinTransaction(db, () => {
    const outcome = evaluateConsumption(db, normalized, 'inline');
    if (!outcome.ok) throw new Error(outcome.message);
    const row = outcome.row;
    const nowIso = new Date().toISOString();
    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'consumed', consumed_at = ?, consumed_by = ?, consumed_session_id = ?, consume_idempotency_key = ?
      WHERE id = ? AND status = 'approved' AND consumed_at IS NULL
    `).run(nowIso, normalized.actor.userId, normalized.actor.sessionId, normalized.idempotencyKey, row.id);
    if (Number(updated.changes) !== 1) {
      const current = readApproval(db, row.id);
      if (!current) throw new Error('approval not found');
      if (current.status === 'consumed') throw new Error('approval already consumed');
      throw new Error(`approval cannot be consumed while ${current.status}`);
    }
    writeAuditEvent(db, {
      actor: normalized.actor,
      action: 'approval.consumed',
      objectType: 'approval',
      objectId: row.id,
      outcome: 'success',
      approvalId: row.id,
      before: { status: 'approved' },
      after: { status: 'consumed', consumedBy: normalized.actor.userId, consumeIdempotencyKey: normalized.idempotencyKey },
      correlationId: normalized.idempotencyKey,
    });
    const consumedRow = readApproval(db, row.id);
    if (!consumedRow) throw new Error('approval not found');
    return toRecord(consumedRow);
  });
}

// ---------------------------------------------------------------------------
// cancellation, revocation, expiry
// ---------------------------------------------------------------------------

export function cancelApproval(db: DatabaseSync, actor: ActorContext, approvalId: string): ApprovalRecord {
  if (typeof approvalId !== 'string' || approvalId.trim().length === 0) throw new TypeError('approval id must be non-empty');
  assertValidActorShape(actor);
  const outcome = withinTransaction(db, (): { error?: string; record?: ApprovalRecord } => {
    const row = readApproval(db, approvalId);
    if (!row) return { error: 'approval not found' };
    const access = requireCapability(db, actor, 'approval.request');
    if (!access.allowed) return { error: ACCESS_DENIED_MESSAGE };
    if (row.requester_user_id !== actor.userId) return { error: 'only the requester can cancel this approval' };
    if (row.status !== 'pending') return { error: 'approval is not pending' };
    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'cancelled'
      WHERE id = ? AND status = 'pending'
    `).run(row.id);
    if (Number(updated.changes) !== 1) return { error: 'approval is not pending' };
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
  if (typeof approvalId !== 'string' || approvalId.trim().length === 0) throw new TypeError('approval id must be non-empty');
  if (typeof reason !== 'string' || reason.trim().length === 0) throw new TypeError('approval revoke reason must be non-empty');
  assertValidActorShape(actor);
  const normalizedReason = reason.trim();
  const outcome = withinTransaction(db, (): { error?: string; record?: ApprovalRecord } => {
    const row = readApproval(db, approvalId);
    if (!row) return { error: 'approval not found' };
    const access = requireCapability(db, actor, decideCapabilityKey(row.action_type));
    if (!access.allowed) return { error: ACCESS_DENIED_MESSAGE };
    if (row.status !== 'pending' && row.status !== 'approved') return { error: 'approval is not pending or approved' };
    const nowIso = new Date().toISOString();
    const updated = db.prepare(`
      UPDATE approvals
      SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoke_reason = ?
      WHERE id = ? AND status IN ('pending', 'approved')
    `).run(nowIso, actor.userId, normalizedReason, row.id);
    if (Number(updated.changes) !== 1) return { error: 'approval is not pending or approved' };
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
