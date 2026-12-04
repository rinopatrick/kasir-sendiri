import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from './authorization.ts';
import type { ActorContext, AuditEventInput, AuditEventRow } from './types.ts';

const REDACTED = '[redacted]';
const SENSITIVE_KEY_PARTS = ['password', 'pin', 'token', 'secret', 'session', 'csrf', 'code', 'verifier'];
export const AUDIT_PAYLOAD_MAX_DEPTH = 8;
export const AUDIT_PAYLOAD_MAX_BREADTH = 50;
export const AUDIT_PAYLOAD_MAX_STRING_LENGTH = 500;
export const AUDIT_PAYLOAD_MAX_SERIALIZED_BYTES = 4096;
const CLOCK_SKEW_TOLERANCE_MS = 2000;
const ACTION_PATTERN = /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/;
const RESERVED_ACTIONS = new Set(['audit.read', 'audit.export', 'security.clock_rollback_detected']);

export interface AuditReadFilter {
  action?: string;
  actionPrefix?: string;
  actorUserId?: string;
  objectType?: string;
  objectId?: string;
  outcome?: 'success' | 'denied' | 'error';
  occurredFrom?: string;
  occurredTo?: string;
  limit?: number;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function sensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_PARTS.some((part) => lower.includes(part));
}
function setExactKey(out: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
}
export function redactAuditPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => redactAuditPayload(entry));
  if (isObject(value)) {
    if (!isPlainObject(value)) throw new Error('audit payload objects must be plain objects');
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) setExactKey(out, key, sensitiveKey(key) ? REDACTED : redactAuditPayload(entry));
    return out;
  }
  return value;
}

function normalize(value: unknown, depth = 0, seen = new Set<object>()): unknown {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.length > AUDIT_PAYLOAD_MAX_STRING_LENGTH) throw new Error('audit payload string exceeds maximum length');
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('audit payload numbers must be finite');
    return value;
  }
  if (typeof value !== 'object') throw new Error('audit payload is not JSON serializable');
  if (seen.has(value)) throw new Error('audit payload must not be circular');
  if (depth >= AUDIT_PAYLOAD_MAX_DEPTH) throw new Error('audit payload exceeds maximum depth');
  seen.add(value);
  if (Array.isArray(value)) {
    if (value.length > AUDIT_PAYLOAD_MAX_BREADTH) throw new Error('audit payload array exceeds maximum breadth');
    const out = value.map((entry) => normalize(entry, depth + 1, seen));
    seen.delete(value);
    return out;
  }
  if (!isPlainObject(value)) throw new Error('audit payload objects must be plain objects');
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > AUDIT_PAYLOAD_MAX_BREADTH) throw new Error('audit payload object exceeds maximum breadth');
  const out: Record<string, unknown> = {};
  for (const [key, entry] of entries) setExactKey(out, key, sensitiveKey(key) ? REDACTED : normalize(entry, depth + 1, seen));
  seen.delete(value);
  return out;
}
function storedJsonText(normalized: unknown): string {
  let text = JSON.stringify(normalized);
  const bytes = Buffer.byteLength(text);
  if (bytes > AUDIT_PAYLOAD_MAX_SERIALIZED_BYTES) text = JSON.stringify({ truncated: true, originalBytes: bytes });
  return text;
}
function canonicalNumber(value: number): string {
  const text = value.toFixed(6).replace(/(?:\.0+|(\.\d*?)0+)$/, '$1').replace(/\.$/, '');
  return text === '-0' ? '0' : text;
}
function canonicalSerialize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') return canonicalNumber(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalSerialize(entry)).join(',')}]`;
  if (isObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalSerialize(value[key])}`).join(',')}}`;
  }
  throw new Error('audit payload is not JSON serializable');
}

function normalizedPayloadHash(beforeNormalized: unknown, afterNormalized: unknown): string | null {
  if (beforeNormalized === undefined && afterNormalized === undefined) return null;
  const canonical = {
    before: beforeNormalized === undefined ? null : beforeNormalized,
    after: afterNormalized === undefined ? null : afterNormalized,
  };
  return createHash('sha256').update(canonicalSerialize(canonical), 'utf8').digest('hex');
}

export function assertAuditWriteAllowedForAction(action: string): void {
  if (typeof action !== 'string' || action.trim() !== action || action.length === 0 || action.length > 120 || !ACTION_PATTERN.test(action)) {
    throw new Error('invalid audit action format');
  }
  if (RESERVED_ACTIONS.has(action)) throw new Error(`reserved audit action: ${action}`);
}

function insertAudit(db: DatabaseSync, event: AuditEventInput, occurredAt: string, internal = false): number {
  if (!internal) assertAuditWriteAllowedForAction(event.action);
  // Each side is normalized exactly once; the same normalized representation feeds both the
  // stored JSON and the canonical payload hash, so the hash always commits to what is stored.
  const beforeNormalized = event.before === undefined ? undefined : normalize(event.before);
  const afterNormalized = event.after === undefined ? undefined : normalize(event.after);
  const result = db.prepare(`
    INSERT INTO audit_events(
      occurred_at, actor_user_id, actor_session_id, actor_device_id, location_id, is_remote,
      action, object_type, object_id, outcome, reason, before_json, after_json, payload_hash,
      approval_id, correlation_id, network_context_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    occurredAt,
    event.actor?.userId ?? null,
    event.actor?.sessionId ?? null,
    event.actor?.deviceId ?? null,
    event.actor?.locationId ?? null,
    event.actor ? (event.actor.isRemote ? 1 : 0) : null,
    event.action,
    event.objectType ?? null,
    event.objectId ?? null,
    event.outcome,
    event.reason ?? null,
    beforeNormalized === undefined ? null : storedJsonText(beforeNormalized),
    afterNormalized === undefined ? null : storedJsonText(afterNormalized),
    normalizedPayloadHash(beforeNormalized, afterNormalized),
    event.approvalId ?? null,
    event.correlationId ?? null,
  );
  return Number(result.lastInsertRowid);
}

export function writeAuditEvent(db: DatabaseSync, event: AuditEventInput): number {
  const work = (): number => {
    const now = new Date();
    const latest = db.prepare('SELECT MAX(occurred_at) AS maxAt FROM audit_events').get() as { maxAt: string | null };
    const skewMs = latest.maxAt ? Date.parse(latest.maxAt) - now.getTime() : 0;
    if (skewMs > CLOCK_SKEW_TOLERANCE_MS) {
      insertAudit(db, {
        actor: null,
        action: 'security.clock_rollback_detected',
        outcome: 'error',
        after: { latestAuditAt: latest.maxAt, observedAt: now.toISOString(), skewMs },
      }, now.toISOString(), true);
    }
    return insertAudit(db, event, now.toISOString());
  };
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try {
    const id = work();
    db.exec('COMMIT');
    return id;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
}
function redactedJsonText(text: string | null): string | null {
  const parsed = parseJson(text);
  return parsed === null ? null : JSON.stringify(redactAuditPayload(parsed));
}
function validDate(value: string): boolean {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function assertOptionalNonEmptyString(value: string | undefined, name: string): void {
  if (value !== undefined && (typeof value !== 'string' || value.trim().length === 0)) {
    throw new Error(`audit filter ${name} must be a non-empty string`);
  }
}

function sanitizedFilterSummary(filter: AuditReadFilter): Record<string, unknown> {
  const summary: Record<string, unknown> = {};
  if (filter.action !== undefined) summary.action = filter.action;
  if (filter.actionPrefix !== undefined) summary.actionPrefix = filter.actionPrefix;
  if (filter.actorUserId !== undefined) summary.actorUserId = filter.actorUserId;
  if (filter.objectType !== undefined) summary.objectType = filter.objectType;
  if (filter.objectId !== undefined) summary.objectId = filter.objectId;
  if (filter.outcome !== undefined) summary.outcome = filter.outcome;
  if (filter.occurredFrom !== undefined) summary.occurredFrom = filter.occurredFrom;
  if (filter.occurredTo !== undefined) summary.occurredTo = filter.occurredTo;
  if (filter.limit !== undefined) summary.limit = filter.limit;
  return summary;
}

export function readAuditEvents(db: DatabaseSync, actor: ActorContext, filter: AuditReadFilter = {}): AuditEventRow[] {
  if (db.isTransaction) {
    throw new Error('readAuditEvents must not run inside a caller transaction: the audit.read self-audit must commit in a separate transaction');
  }
  if (filter === null || typeof filter !== 'object' || Array.isArray(filter)) {
    throw new Error('audit filter must be a non-null object');
  }
  const access = requireCapability(db, actor, 'audit.read');
  if (!access.allowed) throw new Error('audit.read denied');
  if (filter.action !== undefined && filter.actionPrefix !== undefined) throw new Error('audit filter cannot combine action and actionPrefix');
  if (filter.occurredFrom !== undefined && !validDate(filter.occurredFrom)) throw new Error('occurredFrom must parse as a date');
  if (filter.occurredTo !== undefined && !validDate(filter.occurredTo)) throw new Error('occurredTo must parse as a date');
  if (filter.limit !== undefined && (typeof filter.limit !== 'number' || !Number.isInteger(filter.limit) || filter.limit <= 0)) {
    throw new Error('audit limit must be a positive integer');
  }
  const limit = Math.min(filter.limit ?? 50, 200);
  assertOptionalNonEmptyString(filter.action, 'action');
  assertOptionalNonEmptyString(filter.actionPrefix, 'actionPrefix');
  assertOptionalNonEmptyString(filter.actorUserId, 'actorUserId');
  assertOptionalNonEmptyString(filter.objectType, 'objectType');
  assertOptionalNonEmptyString(filter.objectId, 'objectId');
  if (filter.outcome !== undefined && !['success', 'denied', 'error'].includes(filter.outcome)) throw new Error('audit filter outcome is invalid');

  const where: string[] = [];
  const args: any[] = [];
  const exact = (column: string, value: string | undefined): void => {
    if (value !== undefined) { where.push(`${column} = ?`); args.push(value); }
  };
  exact('action', filter.action);
  exact('actor_user_id', filter.actorUserId);
  exact('object_type', filter.objectType);
  exact('object_id', filter.objectId);
  exact('outcome', filter.outcome);
  if (filter.actionPrefix !== undefined) {
    where.push("action LIKE ? ESCAPE '\\'");
    args.push(`${escapeLike(filter.actionPrefix)}%`);
  }
  if (filter.occurredFrom !== undefined) { where.push('occurred_at >= ?'); args.push(new Date(Date.parse(filter.occurredFrom)).toISOString()); }
  if (filter.occurredTo !== undefined) { where.push('occurred_at <= ?'); args.push(new Date(Date.parse(filter.occurredTo)).toISOString()); }

  const rows = db.prepare(`
    SELECT * FROM audit_events
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY occurred_at DESC, id DESC
    LIMIT ?
  `).all(...args, limit) as Array<Record<string, any>>;
  const mapped = rows.map((row) => ({
    id: Number(row.id),
    occurredAt: row.occurred_at,
    actorUserId: row.actor_user_id,
    actorSessionId: row.actor_session_id,
    actorDeviceId: row.actor_device_id,
    locationId: row.location_id,
    isRemote: row.is_remote === null || row.is_remote === undefined ? null : Number(row.is_remote) === 1,
    action: row.action,
    objectType: row.object_type,
    objectId: row.object_id,
    outcome: row.outcome,
    reason: row.reason,
    beforeJson: redactedJsonText(row.before_json),
    afterJson: redactedJsonText(row.after_json),
    approvalId: row.approval_id,
    correlationId: row.correlation_id,
  })) as AuditEventRow[];

  // Caller transactions are rejected up front, so this self-audit always commits in its own
  // separate transaction and cannot be silently rolled back by the caller.
  db.exec('BEGIN IMMEDIATE');
  try {
    insertAudit(db, {
      actor,
      action: 'audit.read',
      outcome: 'success',
      after: { rowCount: mapped.length, filter: sanitizedFilterSummary(filter) },
    }, new Date().toISOString(), true);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return mapped;
}
