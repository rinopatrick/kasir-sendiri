import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { withSqliteBusyRetry } from '../db/durability.ts';
import { canonicalJson } from '../lib/canonical-json.ts';
import { BackupError } from './service.ts';

/**
 * Hash-chained backup custody evidence. Every lifecycle event for one backup —
 * creation, copy/hold/retirement transitions — is appended to the immutable
 * `backup_custody_events` table with `previous_event_hash` linkage, so removal,
 * reordering, or forgery of custody history is detectable. Verification is
 * read-only and reports the first break; it never repairs history.
 *
 * This module is evidence infrastructure only. It does not activate the closed
 * `retention_hold` or `write_approved_encrypted_copy` production capabilities,
 * and it never touches attachment source store bytes: custody covers the backup
 * package lifecycle only.
 */

export type BackupCustodyEventType =
  | 'package_created' | 'catalog_anchor_written' | 'copy_started' | 'copy_verified' | 'copy_failed'
  | 'media_rotated_in' | 'media_rotated_out' | 'write_protect_asserted' | 'retention_hold_applied'
  | 'retention_hold_released' | 'retirement_recommended' | 'retirement_executed' | 'catalog_anchor_verified';

const EVENT_TYPES: ReadonlySet<BackupCustodyEventType> = new Set([
  'package_created', 'catalog_anchor_written', 'copy_started', 'copy_verified', 'copy_failed',
  'media_rotated_in', 'media_rotated_out', 'write_protect_asserted', 'retention_hold_applied',
  'retention_hold_released', 'retirement_recommended', 'retirement_executed', 'catalog_anchor_verified',
]);
const ACTOR_KINDS: ReadonlySet<'human' | 'service' | 'system'> = new Set(['human', 'service', 'system']);
const HEX_64 = /^[0-9a-f]{64}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function fail(code: string, message: string): never {
  throw new BackupError(code, message);
}

function nowIso(): string {
  return new Date().toISOString();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface AppendBackupCustodyEventInput {
  backupId: string;
  copyPackageId?: string | null;
  eventType: BackupCustodyEventType;
  actorKind: 'human' | 'service' | 'system';
  actorId: string;
  occurredAt?: string;
  evidence: unknown;
}

export interface BackupCustodyEventAppendResult {
  id: number;
  eventHash: string;
  previousEventHash: string | null;
}

function custodyEventHash(input: {
  backupId: string;
  copyPackageId: string | null;
  eventType: BackupCustodyEventType;
  actorKind: 'human' | 'service' | 'system';
  actorId: string;
  occurredAt: string;
  previousEventHash: string | null;
  evidence: unknown;
}): string {
  return createHash('sha256').update(canonicalJson({
    backupId: input.backupId,
    copyPackageId: input.copyPackageId,
    eventType: input.eventType,
    actorKind: input.actorKind,
    actorId: input.actorId,
    occurredAt: input.occurredAt,
    previousEventHash: input.previousEventHash,
    evidence: input.evidence,
  }), 'utf8').digest('hex');
}

function assertBoundedText(value: unknown, noun: string, max = 512): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    fail('invalid_custody_event', `custody event ${noun} must be a non-empty bounded string`);
  }
  return value;
}

function canonicalEvidence(evidence: unknown): { parsed: unknown; json: string } {
  if (!isObject(evidence)) fail('invalid_custody_event', 'custody event evidence must be a plain object');
  let json: string;
  try {
    json = canonicalJson(evidence);
  } catch (error) {
    fail('invalid_custody_event', `custody event evidence is not canonically serializable: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (json.includes('\0')) fail('invalid_custody_event', 'custody event evidence must not contain NUL');
  return { parsed: JSON.parse(json), json };
}

function withCustodyTransaction<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  return withSqliteBusyRetry(() => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });
}

/**
 * Append one hash-chained custody event for a backup. The chain linkage is read
 * and written in one transaction so concurrent writers cannot fork the chain.
 * The event is immutable once committed (schema triggers enforce append-only).
 */
export function appendBackupCustodyEvent(db: DatabaseSync, input: AppendBackupCustodyEventInput): BackupCustodyEventAppendResult {
  if (!db || typeof db.prepare !== 'function') fail('invalid_custody_event', 'an open database is required for custody evidence');
  const backupId = assertBoundedText(input?.backupId, 'backup id', 128);
  if (!EVENT_TYPES.has(input.eventType)) fail('invalid_custody_event', `unsupported custody event type: ${String(input.eventType)}`);
  if (!ACTOR_KINDS.has(input.actorKind)) fail('invalid_custody_event', `unsupported custody actor kind: ${String(input.actorKind)}`);
  const actorId = assertBoundedText(input.actorId, 'actor id', 256);
  const copyPackageId = input.copyPackageId === undefined || input.copyPackageId === null
    ? null
    : assertBoundedText(input.copyPackageId, 'copy package id', 128);
  const occurredAt = input.occurredAt === undefined ? nowIso() : input.occurredAt;
  if (typeof occurredAt !== 'string' || !ISO_TIME.test(occurredAt) || Number.isNaN(Date.parse(occurredAt))) {
    fail('invalid_custody_event', 'custody event occurredAt must be an exact UTC ISO timestamp');
  }
  const evidence = canonicalEvidence(input.evidence);

  return withCustodyTransaction(db, () => {
    const backup = db.prepare('SELECT id FROM backup_inventory WHERE id=?').get(backupId) as { id: string } | undefined;
    if (!backup) fail('backup_not_found', `custody evidence cannot reference a missing backup: ${backupId}`);
    const prior = db.prepare(`SELECT event_hash FROM backup_custody_events WHERE backup_id=? ORDER BY id DESC LIMIT 1`).get(backupId) as { event_hash: string } | undefined;
    const previousEventHash = prior === undefined ? null : prior.event_hash;
    const eventHash = custodyEventHash({
      backupId,
      copyPackageId,
      eventType: input.eventType,
      actorKind: input.actorKind,
      actorId,
      occurredAt,
      previousEventHash,
      evidence: evidence.parsed,
    });
    const result = db.prepare(`INSERT INTO backup_custody_events(
      backup_id, copy_package_id, event_type, actor_kind, actor_id, occurred_at, previous_event_hash, event_hash, evidence_json
    ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      backupId,
      copyPackageId,
      input.eventType,
      input.actorKind,
      actorId,
      occurredAt,
      previousEventHash,
      eventHash,
      evidence.json,
    );
    return { id: Number(result.lastInsertRowid), eventHash, previousEventHash };
  });
}

interface CustodyEventRow {
  id: number;
  backup_id: string;
  copy_package_id: string | null;
  event_type: string;
  actor_kind: string;
  actor_id: string;
  occurred_at: string;
  previous_event_hash: string | null;
  event_hash: string;
  evidence_json: string;
}

export interface BackupCustodyChainVerification {
  result: 'pass' | 'fail';
  eventCount: number;
  firstBreakEventId: number | null;
  reason: string | null;
}

function chainBreak(eventId: number, eventCount: number, reason: string): BackupCustodyChainVerification {
  return { result: 'fail', eventCount, firstBreakEventId: eventId, reason };
}

/**
 * Read-only verification of one backup custody chain. For every event in chain
 * order the stored hash is recomputed from the stored fields and the linkage to
 * the prior event is checked. The first break is reported exactly; history is
 * never repaired, trimmed, or rewritten.
 */
export function verifyBackupCustodyChain(db: DatabaseSync, backupId: string): BackupCustodyChainVerification {
  const rows = db.prepare('SELECT * FROM backup_custody_events WHERE backup_id=? ORDER BY id ASC').all(backupId) as unknown as CustodyEventRow[];
  if (rows.length === 0) {
    return { result: 'fail', eventCount: 0, firstBreakEventId: null, reason: 'custody chain is missing its genesis evidence' };
  }
  let previousEventHash: string | null = null;
  for (const [index, row] of rows.entries()) {
    if (!HEX_64.test(row.event_hash)) {
      return chainBreak(row.id, rows.length, 'custody event hash is malformed');
    }
    if (row.previous_event_hash !== null && !HEX_64.test(row.previous_event_hash)) {
      return chainBreak(row.id, rows.length, 'custody event previous hash linkage is malformed');
    }
    if (row.previous_event_hash !== previousEventHash) {
      return chainBreak(row.id, rows.length, index === 0
        ? 'custody chain genesis event must not claim a previous event hash'
        : 'custody chain previous hash linkage does not match the preceding event; removal, reordering, or forgery is refused');
    }
    let evidence: unknown;
    try {
      evidence = JSON.parse(row.evidence_json);
    } catch {
      return chainBreak(row.id, rows.length, 'custody event evidence is not parseable JSON');
    }
    let recomputed: string;
    try {
      recomputed = custodyEventHash({
        backupId: row.backup_id,
        copyPackageId: row.copy_package_id,
        eventType: row.event_type as BackupCustodyEventType,
        actorKind: row.actor_kind as 'human' | 'service' | 'system',
        actorId: row.actor_id,
        occurredAt: row.occurred_at,
        previousEventHash: row.previous_event_hash,
        evidence,
      });
    } catch {
      return chainBreak(row.id, rows.length, 'custody event evidence cannot be canonically rehashed');
    }
    if (recomputed !== row.event_hash) {
      return chainBreak(row.id, rows.length, 'custody event hash does not match its stored fields; tampering is refused');
    }
    previousEventHash = row.event_hash;
  }
  return { result: 'pass', eventCount: rows.length, firstBreakEventId: null, reason: null };
}

export interface BackupCustodyHoldState {
  holdActive: boolean;
  lastHoldEventType: 'retention_hold_applied' | 'retention_hold_released' | null;
}

/**
 * Derive the retention-hold state of one backup from its custody chain. A hold
 * is active exactly when the most recent hold transition is `retention_hold_applied`.
 * This is evidence-derived state only; it does not activate the closed
 * production `retention_hold` capability.
 */
export function backupCustodyHoldState(db: DatabaseSync, backupId: string): BackupCustodyHoldState {
  const rows = db.prepare(`SELECT event_type FROM backup_custody_events
    WHERE backup_id=? AND event_type IN ('retention_hold_applied','retention_hold_released')
    ORDER BY id ASC`).all(backupId) as unknown as Array<{ event_type: string }>;
  const last = rows.length === 0 ? null : rows[rows.length - 1].event_type as 'retention_hold_applied' | 'retention_hold_released';
  return { holdActive: last === 'retention_hold_applied', lastHoldEventType: last };
}

export interface BackupCustodyLifecycleState {
  eventCount: number;
  holdActive: boolean;
  retirementExecuted: boolean;
}

/** Lifecycle summary derived from the custody chain alone; never from mutable claims. */
export function backupCustodyLifecycleState(db: DatabaseSync, backupId: string): BackupCustodyLifecycleState {
  const rows = db.prepare('SELECT event_type FROM backup_custody_events WHERE backup_id=? ORDER BY id ASC').all(backupId) as unknown as Array<{ event_type: string }>;
  let hold: 'retention_hold_applied' | 'retention_hold_released' | null = null;
  let retirementExecuted = false;
  for (const row of rows) {
    if (row.event_type === 'retention_hold_applied' || row.event_type === 'retention_hold_released') {
      hold = row.event_type;
    }
    if (row.event_type === 'retirement_executed') retirementExecuted = true;
  }
  return { eventCount: rows.length, holdActive: hold === 'retention_hold_applied', retirementExecuted };
}
