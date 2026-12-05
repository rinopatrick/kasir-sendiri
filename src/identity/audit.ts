import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from './authorization.ts';
import type { ActorContext, AuditEventInput, AuditEventRow, AuditNetworkContext } from './types.ts';

const REDACTED = '[redacted]';
const CORRELATION_ID_HASH_PREFIX = 'sha256:';
const CORRELATION_ID_PATTERN = /^sha256:[0-9a-f]{64}$/;
const SENSITIVE_KEY_PARTS = ['password', 'pin', 'token', 'secret', 'session', 'csrf', 'code', 'verifier', 'authorization', 'cookie'];
// Exact-key exceptions for security facts that are booleans, counts, durations,
// or fixed reason enums — never credential material. Keys are compared after
// lowercasing and stripping every non-alphanumeric separator, so `pin.enabled`,
// `pinEnabled`, and `pin_enabled` are the same fact. The broad substring families
// above stay the fail-safe default: any key not curated here that merely contains
// a secret-material word still redacts, because mistaking a secret for a fact is
// far worse than redacting a fact. Facts ending in a secret noun (for example
// `mustChangePassword`) would collide with real secret keys under suffix rules,
// which is exactly why exceptions are exact whole keys rather than patterns.
const NON_SECRET_AUDIT_KEYS = new Set([
  // PIN configuration and credential-state booleans.
  'pinenabled',
  'pinlength',
  'pinchanged',
  'pincleared',
  // Password policy and credential-reset facts.
  'mustchangepassword',
  'passwordreset',
  'passwordchanged',
  'passwordminlength',
  // Session revocation outcomes: boolean flags, never tokens.
  'sessionsrevoked',
  'sessionrevocationreason',
  // Session timeout configuration durations.
  'sessioncounterabsoluteminutes',
  'sessioncounteridleminutes',
  'sessionremoteadminabsoluteminutes',
  'sessionremoteadminidleminutes',
  // Approval code policy dimensions (lengths/expiries, never codes).
  'approvalcodelength',
  'approvalcodeexpiryminutes',
]);

function normalizedFactKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}
export const AUDIT_PAYLOAD_MAX_DEPTH = 8;
export const AUDIT_PAYLOAD_MAX_BREADTH = 50;
export const AUDIT_PAYLOAD_MAX_STRING_LENGTH = 500;
export const AUDIT_PAYLOAD_MAX_SERIALIZED_BYTES = 4096;
export const AUDIT_PAYLOAD_MAX_NODES = 10000;
export const AUDIT_PAYLOAD_MAX_KEY_LENGTH = 256;
export const AUDIT_PAYLOAD_MAX_TOTAL_KEY_BYTES = 4096;
export const AUDIT_FILTER_MAX_STRING_LENGTH = 500;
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
  if (NON_SECRET_AUDIT_KEYS.has(normalizedFactKey(key))) return false;
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_PARTS.some((part) => lower.includes(part));
}
function setExactKey(out: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
}

function snapshotArrayLength(value: readonly unknown[]): number {
  let length: unknown;
  try {
    length = value.length;
  } catch (error) {
    throw new Error('audit payload array length access failed', { cause: error });
  }
  // Array-isArray proxies can report lengths that no real array may have. Validate the single
  // snapshot before allocating or looping so exotic lengths fail as audit validation errors
  // instead of raw RangeErrors, type coercion, or unbounded iteration.
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > 0xffffffff) {
    throw new Error('audit payload array length is invalid');
  }
  return length;
}

function readArrayElement(value: readonly unknown[], index: number, holesAsNull: boolean): unknown {
  try {
    if (holesAsNull && !(index in value)) return null;
    return value[index];
  } catch (error) {
    throw new Error('audit payload array element access failed', { cause: error });
  }
}

export function redactAuditPayload(value: unknown): unknown {
  return redactValue(value, new Set(), 0);
}

function redactValue(value: unknown, seen: Set<object>, depth: number): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new Error('audit payload must not be circular');
    if (depth >= AUDIT_PAYLOAD_MAX_DEPTH) throw new Error('audit payload exceeds maximum depth');
    seen.add(value);
    // Copy by numeric index iteration: invoking user-controlled value.map would let a patched
    // or subclassed array bypass redaction. Snapshot length once so getters/proxies cannot
    // extend the copy while it is running.
    const length = snapshotArrayLength(value);
    const out: unknown[] = new Array(length);
    for (let index = 0; index < length; index++) out[index] = redactValue(readArrayElement(value, index, false), seen, depth + 1);
    seen.delete(value);
    return out;
  }
  if (isObject(value)) {
    if (!isPlainObject(value)) throw new Error('audit payload objects must be plain objects');
    if (seen.has(value)) throw new Error('audit payload must not be circular');
    if (depth >= AUDIT_PAYLOAD_MAX_DEPTH) throw new Error('audit payload exceeds maximum depth');
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) setExactKey(out, key, sensitiveKey(key) ? REDACTED : redactValue(entry, seen, depth + 1));
    seen.delete(value);
    return out;
  }
  return value;
}

// Node budget semantics: normalization treats the payload as an expanded tree. Every visit to
// a container or scalar leaf consumes one node; every object key consumes one additional node;
// and a sensitive value's serialized redaction marker consumes the leaf node its unredacted
// value would have consumed. Keys longer than 256 UTF-16 code units are rejected, and UTF-8
// key bytes are summed across every expansion into a 4096-byte budget (the same order as the
// serialized-byte cap). Shared references are re-expanded, so their nodes and key bytes are
// charged repeatedly. Together with the per-string cap, this keeps JSON.stringify work within
// a small constant factor of AUDIT_PAYLOAD_MAX_NODES before post-stringify truncation.
interface NormalizeState {
  remainingNodes: number;
  remainingKeyBytes: number;
}

function consumeNode(state: NormalizeState): void {
  state.remainingNodes -= 1;
  if (state.remainingNodes < 0) throw new Error('audit payload exceeds maximum node count');
}

function consumeKey(state: NormalizeState, key: string): void {
  consumeNode(state);
  if (key.length > AUDIT_PAYLOAD_MAX_KEY_LENGTH) throw new Error('audit payload object key exceeds maximum length');
  state.remainingKeyBytes -= Buffer.byteLength(key, 'utf8');
  if (state.remainingKeyBytes < 0) throw new Error('audit payload object key bytes exceed maximum total');
}

function normalizePayload(value: unknown): unknown {
  return normalize(value, 0, new Set(), {
    remainingNodes: AUDIT_PAYLOAD_MAX_NODES,
    remainingKeyBytes: AUDIT_PAYLOAD_MAX_TOTAL_KEY_BYTES,
  });
}

function normalize(value: unknown, depth: number, seen: Set<object>, state: NormalizeState): unknown {
  consumeNode(state);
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
    const length = snapshotArrayLength(value);
    if (length > AUDIT_PAYLOAD_MAX_BREADTH) throw new Error('audit payload array exceeds maximum breadth');
    // Copy by numeric index iteration: invoking user-controlled value.map would let a patched
    // or subclassed array bypass normalization and redaction. Snapshot length once so element
    // getters/proxies cannot extend the copy while it is running. Holes normalize to null,
    // matching how JSON.stringify would serialize them.
    const out: unknown[] = new Array(length);
    for (let index = 0; index < length; index++) {
      out[index] = normalize(readArrayElement(value, index, true), depth + 1, seen, state);
    }
    seen.delete(value);
    return out;
  }
  if (!isPlainObject(value)) throw new Error('audit payload objects must be plain objects');
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > AUDIT_PAYLOAD_MAX_BREADTH) throw new Error('audit payload object exceeds maximum breadth');
  // Keys are emitted in sorted order so the stored JSON text is canonical with respect to input
  // key ordering; payload_hash can then commit to the exact stored text while remaining
  // key-order insensitive. Object.entries has already materialized every value exactly once,
  // so sorting cannot trigger additional user-defined getter reads.
  entries.sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0));
  const out: Record<string, unknown> = {};
  for (const [key, entry] of entries) {
    consumeKey(state, key);
    if (sensitiveKey(key)) {
      consumeNode(state);
      setExactKey(out, key, REDACTED);
    } else {
      setExactKey(out, key, normalize(entry, depth + 1, seen, state));
    }
  }
  seen.delete(value);
  return out;
}
function storedJsonText(normalized: unknown): string {
  let text = JSON.stringify(normalized);
  const bytes = Buffer.byteLength(text);
  if (bytes > AUDIT_PAYLOAD_MAX_SERIALIZED_BYTES) text = JSON.stringify({ truncated: true, originalBytes: bytes });
  return text;
}
function storedPayloadHash(beforeText: string | null, afterText: string | null): string | null {
  if (beforeText === null && afterText === null) return null;
  // The hash commits to the exact stored before_json/after_json text so any stored row can
  // independently recompute and verify its own hash. Sides absent from storage contribute the
  // empty string. JSON.stringify output never contains raw control characters, so the '\n'
  // separator cannot appear inside either stored text and the split point is unambiguous.
  return createHash('sha256').update(`${beforeText ?? ''}\n${afterText ?? ''}`, 'utf8').digest('hex');
}

export function assertAuditWriteAllowedForAction(action: string): void {
  if (typeof action !== 'string' || action.trim() !== action || action.length === 0 || action.length > 120 || !ACTION_PATTERN.test(action)) {
    throw new Error('invalid audit action format');
  }
  if (RESERVED_ACTIONS.has(action)) throw new Error(`reserved audit action: ${action}`);
}

const AUDIT_NETWORK_REMOTE_ADDRESS_MAX_LENGTH = 128;

function optionalNetworkText(value: string | null | undefined, name: string, maximum: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new TypeError(`audit network context ${name} must be a string or null`);
  // Network metadata is diagnostic context, not a credential or exact forensic
  // payload. Truncate client-controlled values so a large header cannot make
  // fail-closed audit insertion itself fail.
  return value.length > maximum ? value.slice(0, maximum) : value;
}

/**
 * Serializes the small server-observed network context shape stored beside an
 * audit event. This is not credential material and must never be derived from
 * client-supplied actor, device, or forwarding assertions.
 */
export function serializeAuditNetworkContext(context: AuditNetworkContext | undefined): string | null {
  if (context === undefined) return null;
  if (typeof context !== 'object' || context === null || Array.isArray(context)) {
    throw new TypeError('audit network context must be an object');
  }
  const serialized: Record<string, unknown> = {};
  const remoteAddress = optionalNetworkText(context.remoteAddress, 'remoteAddress', AUDIT_NETWORK_REMOTE_ADDRESS_MAX_LENGTH);
  const userAgent = optionalNetworkText(context.userAgent, 'userAgent', AUDIT_PAYLOAD_MAX_STRING_LENGTH);
  if (remoteAddress !== null) serialized.remoteAddress = remoteAddress;
  if (userAgent !== null) serialized.userAgent = userAgent;
  if (context.isLoopback !== undefined && context.isLoopback !== null) {
    if (typeof context.isLoopback !== 'boolean') throw new TypeError('audit network context isLoopback must be boolean or null');
    serialized.isLoopback = context.isLoopback;
  }
  if (context.transport !== undefined && context.transport !== null) {
    if (context.transport !== 'http' && context.transport !== 'https') throw new TypeError('audit network context transport must be http or https');
    serialized.transport = context.transport;
  }
  return Object.keys(serialized).length === 0 ? null : JSON.stringify(serialized);
}

/**
 * Correlation values are operational identifiers supplied by callers and may
 * embed transport secrets (for example a sale key containing an approval
 * code). They remain useful as exact join/correlation tokens when replaced by
 * a deterministic domain-separated digest, while plaintext never persists in
 * or exports from audit. Already-normalized values are kept idempotently;
 * legacy plaintext rows are normalized again at readback.
 */
/**
 * Remove caller-controlled fragments that are known secret material before a
 * correlation token is fingerprinted. Redaction happens before hashing because
 * an unkeyed digest of a string containing a six-digit approval code would
 * remain trivially brute-forceable; deleting the fragment destroys that search
 * space while preserving the non-secret correlation context.
 */
export function redactCorrelationFragments(value: string, fragments: readonly (string | null | undefined)[] = []): string {
  let redacted = value;
  for (const fragment of fragments) {
    if (typeof fragment !== 'string' || fragment.length === 0) continue;
    redacted = redacted.split(fragment).join('[redacted]');
  }
  return redacted;
}

export function auditCorrelationIdForStorage(value: string): string {
  if (CORRELATION_ID_PATTERN.test(value)) return value;
  return `${CORRELATION_ID_HASH_PREFIX}${createHash('sha256').update(`audit-correlation\0${value}`, 'utf8').digest('hex')}`;
}

function auditCorrelationIdOrNull(value: string | null | undefined): string | null {
  return value === undefined || value === null ? null : auditCorrelationIdForStorage(value);
}

function insertAudit(db: DatabaseSync, event: AuditEventInput, occurredAt: string, internal = false): number {
  if (!internal) assertAuditWriteAllowedForAction(event.action);
  // Each side is normalized exactly once, so user-defined getters are read exactly once. The
  // stored JSON text is derived from that single normalization and payload_hash commits to the
  // exact stored before_json/after_json text (post-truncation), so a stored row can always
  // independently recompute and verify its own hash. An explicit null top-level payload is
  // stored as absent: the read model has always exposed both as null, so the distinction was
  // never observable, and the hash must not diverge for rows that read identically.
  const beforeNormalized = event.before == null ? undefined : normalizePayload(event.before);
  const afterNormalized = event.after == null ? undefined : normalizePayload(event.after);
  const beforeText = beforeNormalized === undefined ? null : storedJsonText(beforeNormalized);
  const afterText = afterNormalized === undefined ? null : storedJsonText(afterNormalized);
  const networkContextText = serializeAuditNetworkContext(event.networkContext);
  const isRemote = event.actor?.isRemote;
  const result = db.prepare(`
    INSERT INTO audit_events(
      occurred_at, actor_user_id, actor_session_id, actor_device_id, location_id, is_remote,
      action, object_type, object_id, outcome, reason, before_json, after_json, payload_hash,
      approval_id, correlation_id, network_context_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    occurredAt,
    event.actor?.userId ?? null,
    event.actor?.sessionId ?? null,
    event.actor?.deviceId ?? null,
    event.actor?.locationId ?? null,
    event.actor === null || isRemote === undefined || isRemote === null ? null : (isRemote ? 1 : 0),
    event.action,
    event.objectType ?? null,
    event.objectId ?? null,
    event.outcome,
    event.reason ?? null,
    beforeText,
    afterText,
    storedPayloadHash(beforeText, afterText),
    event.approvalId ?? null,
    auditCorrelationIdOrNull(event.correlationId),
    networkContextText,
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

function mapAuditRows(rows: Array<Record<string, any>>): AuditEventRow[] {
  return rows.map((row) => ({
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
    correlationId: auditCorrelationIdOrNull(row.correlation_id),
  })) as AuditEventRow[];
}

function assertOptionalNonEmptyString(value: string | undefined, name: string): void {
  if (value !== undefined && (typeof value !== 'string' || value.trim().length === 0)) {
    throw new Error(`audit filter ${name} must be a non-empty string`);
  }
  if (typeof value === 'string' && value.length > AUDIT_FILTER_MAX_STRING_LENGTH) {
    throw new Error(`audit filter ${name} must be at most ${AUDIT_FILTER_MAX_STRING_LENGTH} characters`);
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

function snapshotAuditFilter(filter: AuditReadFilter): AuditReadFilter {
  if (filter === null || typeof filter !== 'object' || Array.isArray(filter)) {
    throw new Error('audit filter must be a non-null object');
  }
  // Snapshot every filter field exactly once up front. Mutable getters/proxies
  // must not be able to present different values to validation, querying, and
  // self-audit summaries.
  return {
    action: filter.action,
    actionPrefix: filter.actionPrefix,
    actorUserId: filter.actorUserId,
    objectType: filter.objectType,
    objectId: filter.objectId,
    outcome: filter.outcome,
    occurredFrom: filter.occurredFrom,
    occurredTo: filter.occurredTo,
    limit: filter.limit,
  };
}

function validateAuditFilter(f: AuditReadFilter, validateLimit: () => void): void {
  if (f.action !== undefined && f.actionPrefix !== undefined) throw new Error('audit filter cannot combine action and actionPrefix');
  if (f.occurredFrom !== undefined && !validDate(f.occurredFrom)) throw new Error('occurredFrom must parse as a date');
  if (f.occurredTo !== undefined && !validDate(f.occurredTo)) throw new Error('occurredTo must parse as a date');
  validateLimit();
  assertOptionalNonEmptyString(f.action, 'action');
  assertOptionalNonEmptyString(f.actionPrefix, 'actionPrefix');
  assertOptionalNonEmptyString(f.actorUserId, 'actorUserId');
  assertOptionalNonEmptyString(f.objectType, 'objectType');
  assertOptionalNonEmptyString(f.objectId, 'objectId');
  assertOptionalNonEmptyString(f.occurredFrom, 'occurredFrom');
  assertOptionalNonEmptyString(f.occurredTo, 'occurredTo');
  if (f.outcome !== undefined && !['success', 'denied', 'error'].includes(f.outcome)) throw new Error('audit filter outcome is invalid');
}

function auditFilterWhere(f: AuditReadFilter): { where: string[]; args: any[] } {
  const where: string[] = [];
  const args: any[] = [];
  const exact = (column: string, value: string | undefined): void => {
    if (value !== undefined) { where.push(`${column} = ?`); args.push(value); }
  };
  exact('action', f.action);
  exact('actor_user_id', f.actorUserId);
  exact('object_type', f.objectType);
  exact('object_id', f.objectId);
  exact('outcome', f.outcome);
  if (f.actionPrefix !== undefined) {
    where.push("action LIKE ? ESCAPE '\\'");
    args.push(`${escapeLike(f.actionPrefix)}%`);
  }
  if (f.occurredFrom !== undefined) { where.push('occurred_at >= ?'); args.push(new Date(Date.parse(f.occurredFrom)).toISOString()); }
  if (f.occurredTo !== undefined) { where.push('occurred_at <= ?'); args.push(new Date(Date.parse(f.occurredTo)).toISOString()); }
  return { where, args };
}

export function readAuditEvents(db: DatabaseSync, actor: ActorContext, filter: AuditReadFilter = {}, networkContext?: AuditNetworkContext): AuditEventRow[] {
  if (db.isTransaction) {
    throw new Error('readAuditEvents must not run inside a caller transaction: the audit.read self-audit must commit in a separate transaction');
  }
  const f = snapshotAuditFilter(filter);
  const access = requireCapability(db, actor, 'audit.read');
  if (!access.allowed) throw new Error('audit.read denied');
  validateAuditFilter(f, () => {
    if (f.limit !== undefined && (typeof f.limit !== 'number' || !Number.isInteger(f.limit) || f.limit <= 0)) {
      throw new Error('audit limit must be a positive integer');
    }
  });
  const limit = Math.min(f.limit ?? 50, 200);
  const { where, args } = auditFilterWhere(f);

  const rows = db.prepare(`
    SELECT * FROM audit_events
    ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY occurred_at DESC, id DESC
    LIMIT ?
  `).all(...args, limit) as Array<Record<string, any>>;
  const mapped = mapAuditRows(rows);

  // Caller transactions are rejected up front, so this self-audit always commits in its own
  // separate transaction and cannot be silently rolled back by the caller.
  db.exec('BEGIN IMMEDIATE');
  try {
    insertAudit(db, {
      actor,
      action: 'audit.read',
      outcome: 'success',
      after: { rowCount: mapped.length, filter: sanitizedFilterSummary(f) },
      networkContext,
    }, new Date().toISOString(), true);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return mapped;
}

export interface AuditExportResult {
  rows: AuditEventRow[];
  auditEventId: number;
  capped: boolean;
}

/**
 * Exports the same redacted read-model rows as readAuditEvents under the
 * separate, exact audit.export capability. The interactive read endpoint keeps
 * a small page ceiling (200); export instead follows the owner contract: an
 * otherwise unbounded initial export is capped at 10,000 rows, while an
 * explicit occurredFrom/occurredTo range is an intentional bounded export and
 * may exceed that initial cap. Rows are selected and the reserved audit.export
 * event is inserted in one IMMEDIATE transaction, so failure to write the
 * export fact atomically prevents the export from being represented as success.
 */
export function exportAuditEvents(db: DatabaseSync, actor: ActorContext, filter: AuditReadFilter = {}, networkContext?: AuditNetworkContext): AuditExportResult {
  if (db.isTransaction) {
    throw new Error('exportAuditEvents must not run inside a caller transaction: export rows and audit.export must commit atomically');
  }
  const f = snapshotAuditFilter(filter);
  const access = requireCapability(db, actor, 'audit.export');
  if (!access.allowed) throw new Error('audit.export denied');
  validateAuditFilter(f, () => {
    if (f.limit !== undefined) throw new Error('audit export limit is controlled by the server');
  });
  const { where, args } = auditFilterWhere(f);
  // "Explicit date range" means both endpoints are intentional. A one-sided
  // filter still uses the initial-export cap so a single lower bound cannot
  // become an unbounded export by another name.
  const explicitlyRanged = f.occurredFrom !== undefined && f.occurredTo !== undefined;
  const exportLimit = explicitlyRanged ? undefined : 10000;

  db.exec('BEGIN IMMEDIATE');
  try {
    const rows = db.prepare(`
      SELECT * FROM audit_events
      ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY occurred_at DESC, id DESC
      ${exportLimit === undefined ? '' : 'LIMIT ?'}
    `).all(...(exportLimit === undefined ? args : [...args, exportLimit])) as Array<Record<string, any>>;
    const mapped = mapAuditRows(rows);
    // Materialize the response representation before committing the audit fact.
    // JSON cannot be made atomic with the network itself, but preparation plus
    // audit insertion are atomic here: if either cannot be produced, neither is
    // committed as a successful export.
    JSON.stringify(mapped);
    const auditEventId = insertAudit(db, {
      actor,
      action: 'audit.export',
      outcome: 'success',
      after: {
        rowCount: mapped.length,
        capped: exportLimit !== undefined && mapped.length === exportLimit,
        explicitlyRanged,
        filter: sanitizedFilterSummary(f),
      },
      networkContext,
    }, new Date().toISOString(), true);
    db.exec('COMMIT');
    return { rows: mapped, auditEventId, capped: exportLimit !== undefined && mapped.length === exportLimit };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
