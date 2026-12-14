import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';

const DENIED = 'fraud permission denied';
function assertReason(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error('review reason must be non-empty');
  if (value.length > 500) throw new Error('review reason must be at most 500 characters');
}

export interface FraudReviewResult {
  reviewId: number;
  findingId: number;
  previousReviewId: number | null;
  disposition: 'acknowledged' | 'investigating' | 'explained' | 'escalated' | 'reviewed' | 'false-positive';
  auditEventId: number;
}

export function addFraudFindingReview(db: DatabaseSync, input: {
  actorContext: ActorContext;
  findingId: number;
  expectedPreviousReviewId: number | null;
  disposition: 'acknowledged' | 'investigating' | 'explained' | 'escalated' | 'reviewed' | 'false-positive';
  reason: string;
}): FraudReviewResult {
  const access = requireCapability(db, input.actorContext, 'fraud.review');
  if (!access.allowed) throw new Error(DENIED);
  if (!Number.isSafeInteger(input.findingId) || input.findingId <= 0) throw new TypeError('findingId invalid');
  assertReason(input.reason);
  if (!['acknowledged', 'investigating', 'explained', 'escalated', 'reviewed', 'false-positive'].includes(input.disposition)) throw new Error('review disposition invalid');
  const storedDisposition = input.disposition === 'reviewed' ? 'acknowledged' : input.disposition === 'false-positive' ? 'explained' : input.disposition;

  db.exec('BEGIN IMMEDIATE');
  try {
    const finding = db.prepare('SELECT id, scope_actor_user_id, scope_location_id FROM fraud_findings WHERE id = ?').get(input.findingId) as { id: number; scope_actor_user_id: string | null; scope_location_id: number | null } | undefined;
    if (finding === undefined) throw new Error('fraud finding not found');
    if (finding.scope_location_id !== null && !canAccessLocation(db, input.actorContext, Number(finding.scope_location_id))) throw new Error(DENIED);
    if (finding.scope_actor_user_id === input.actorContext.userId) throw new Error('implicated actor conflict: cannot review own finding');
    const latest = db.prepare('SELECT id FROM fraud_finding_reviews WHERE finding_id = ? ORDER BY id DESC LIMIT 1').get(input.findingId) as { id: number } | undefined;
    const latestId = latest === undefined ? null : Number(latest.id);
    if (latestId !== input.expectedPreviousReviewId) throw new Error('stale review CAS: concurrent reviewer already updated finding');
    const auditId = writeAuditEvent(db, {
      actor: input.actorContext,
      action: 'fraud.review',
      objectType: 'fraud_finding',
      objectId: String(input.findingId),
      outcome: 'success',
      after: {
        findingId: input.findingId,
        disposition: input.disposition,
        previousReviewId: latestId,
        reasonLength: input.reason.length,
      },
    });
    const result = db.prepare(`INSERT INTO fraud_finding_reviews(
      finding_id, previous_review_id, disposition, reason, reviewer_user_id, reviewer_session_id, reviewer_device_id, reviewed_at, audit_event_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      input.findingId, latestId, storedDisposition, input.reason.trim(), input.actorContext.userId,
      input.actorContext.sessionId, input.actorContext.deviceId, new Date().toISOString(), auditId,
    );
    db.exec('COMMIT');
    return { reviewId: Number(result.lastInsertRowid), findingId: input.findingId, previousReviewId: latestId, disposition: input.disposition, auditEventId: auditId };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
