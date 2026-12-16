import type { DatabaseSync } from 'node:sqlite';

/**
 * Seeds a structurally valid fraud.review audit event so schema/read-model fixtures can insert
 * review rows that satisfy the v25 lineage trigger. Only for fixture seeding in tests that do not
 * exercise the review service itself; service-level tests must use addFraudFindingReview.
 */
export function insertReviewAuditEvent(db: DatabaseSync, input: {
  findingId: number;
  disposition: string;
  previousReviewId: number | null;
  reviewerUserId: string;
  reviewerSessionId?: string | null;
  reviewerDeviceId?: string | null;
}): number {
  const result = db.prepare(`INSERT INTO audit_events(
    occurred_at, actor_user_id, actor_session_id, actor_device_id, action, object_type, object_id, outcome, after_json
  ) VALUES (?, ?, ?, ?, 'fraud.review', 'fraud_finding', ?, 'success', ?)`).run(
    new Date().toISOString(),
    input.reviewerUserId,
    input.reviewerSessionId ?? null,
    input.reviewerDeviceId ?? null,
    String(input.findingId),
    JSON.stringify({
      findingId: input.findingId,
      disposition: input.disposition,
      previousReviewId: input.previousReviewId,
      reasonLength: 10,
    }),
  );
  return Number(result.lastInsertRowid);
}
