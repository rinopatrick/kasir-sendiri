import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import type { ActorContext } from '../identity/types.ts';
import { canReadFraudFindingScope, hasFraudReadCapability } from './access.ts';

export interface FraudFindingReadModel {
  id: number;
  ruleId: string;
  ruleVersion: number;
  severity: string;
  coverage: string;
  scopeLocationId: number | null;
  scopeActorUserId: string | null;
  windowStart: string;
  windowEnd: string;
  observedValue: string;
  observedKind: string;
  thresholdValue: string | null;
  thresholdKind: string | null;
  firstObservedAt: string;
  detectedAt: string;
  generationId: string;
  sources: Array<{ sourceType: string; sourceId: string; sourceGeneration: string; sourceRole: string }>;
  latestReview: null | {
    id: number;
    disposition: string;
    reason: string;
    reviewerUserId: string;
    reviewedAt: string;
    previousReviewId: number | null;
  };
}

export function readFraudFindingWithLatestReview(db: DatabaseSync, input: { actorContext: ActorContext; findingId: number }): FraudFindingReadModel {
  if (!hasFraudReadCapability(db, input.actorContext)) throw new Error('fraud permission denied');
  const row = db.prepare('SELECT * FROM fraud_findings WHERE id = ?').get(input.findingId) as Record<string, unknown> | undefined;
  if (row === undefined) throw new Error('fraud finding not found');
  const scopeLocationId = row.scope_location_id === null ? null : Number(row.scope_location_id);
  if (!canReadFraudFindingScope(db, input.actorContext, scopeLocationId)) throw new Error('fraud finding not found');
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'fraud.read',
    objectType: 'fraud_finding',
    objectId: String(input.findingId),
    outcome: 'success',
    after: { findingId: input.findingId },
  });
  const review = db.prepare('SELECT * FROM fraud_finding_reviews WHERE finding_id = ? ORDER BY id DESC LIMIT 1').get(input.findingId) as Record<string, unknown> | undefined;
  const sources = (db.prepare('SELECT * FROM fraud_finding_sources WHERE finding_id = ? ORDER BY source_type, source_id').all(input.findingId) as Array<Record<string, unknown>>).map((source) => ({
    sourceType: String(source.source_type), sourceId: String(source.source_id), sourceGeneration: String(source.source_generation), sourceRole: String(source.source_role),
  }));
  return {
    id: Number(row.id), ruleId: String(row.rule_id), ruleVersion: Number(row.rule_version), severity: String(row.severity), coverage: String(row.coverage),
    scopeLocationId: row.scope_location_id === null ? null : Number(row.scope_location_id), scopeActorUserId: row.scope_actor_user_id === null ? null : String(row.scope_actor_user_id),
    windowStart: String(row.window_start), windowEnd: String(row.window_end), observedValue: String(row.observed_value), observedKind: String(row.observed_kind),
    thresholdValue: row.threshold_value === null ? null : String(row.threshold_value), thresholdKind: row.threshold_kind === null ? null : String(row.threshold_kind),
    firstObservedAt: String(row.first_observed_at), detectedAt: String(row.detected_at), generationId: String(row.generation_id), sources,
    latestReview: review === undefined ? null : {
      id: Number(review.id), disposition: String(review.disposition), reason: String(review.reason), reviewerUserId: String(review.reviewer_user_id),
      reviewedAt: String(review.reviewed_at), previousReviewId: review.previous_review_id === null ? null : Number(review.previous_review_id),
    },
  };
}
