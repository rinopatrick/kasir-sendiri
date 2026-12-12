import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';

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

function assertFraudRead(db: DatabaseSync, actor: ActorContext): void {
  const access = requireCapability(db, actor, 'fraud.read');
  if (!access.allowed) throw new Error('fraud permission denied');
}

function readFindingDetails(db: DatabaseSync, findingIds: number[]): {
  latestReviews: Map<number, Record<string, unknown>>;
  sources: Map<number, Array<Record<string, unknown>>>;
} {
  const latestReviews = new Map<number, Record<string, unknown>>();
  const sources = new Map<number, Array<Record<string, unknown>>>();
  if (findingIds.length === 0) return { latestReviews, sources };
  const placeholders = findingIds.map(() => '?').join(',');
  const reviewRows = db.prepare(`SELECT * FROM fraud_finding_reviews WHERE finding_id IN (${placeholders}) ORDER BY finding_id, id DESC`).all(...findingIds) as Array<Record<string, unknown>>;
  for (const review of reviewRows) {
    const findingId = Number(review.finding_id);
    if (!latestReviews.has(findingId)) latestReviews.set(findingId, review);
  }
  const sourceRows = db.prepare(`SELECT * FROM fraud_finding_sources WHERE finding_id IN (${placeholders}) ORDER BY finding_id, source_type, source_id`).all(...findingIds) as Array<Record<string, unknown>>;
  for (const source of sourceRows) {
    const findingId = Number(source.finding_id);
    const grouped = sources.get(findingId) ?? [];
    grouped.push(source);
    sources.set(findingId, grouped);
  }
  return { latestReviews, sources };
}

function mapFinding(row: Record<string, unknown>, review: Record<string, unknown> | undefined, sourceRows: Array<Record<string, unknown>>): FraudFindingReadModel {
  const findingId = Number(row.id);
  const sources = sourceRows.map((source) => ({
    sourceType: String(source.source_type), sourceId: String(source.source_id), sourceGeneration: String(source.source_generation), sourceRole: String(source.source_role),
  }));
  return {
    id: findingId, ruleId: String(row.rule_id), ruleVersion: Number(row.rule_version), severity: String(row.severity), coverage: String(row.coverage),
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

function mapFindings(db: DatabaseSync, rows: Array<Record<string, unknown>>): FraudFindingReadModel[] {
  const details = readFindingDetails(db, rows.map((row) => Number(row.id)));
  return rows.map((row) => {
    const findingId = Number(row.id);
    return mapFinding(row, details.latestReviews.get(findingId), details.sources.get(findingId) ?? []);
  });
}

function locationVisible(db: DatabaseSync, actor: ActorContext, row: Record<string, unknown>): boolean {
  return row.scope_location_id === null || canAccessLocation(db, actor, Number(row.scope_location_id));
}

/** Lists newest findings without weakening location scope; global findings have no location totals. */
export function listFraudFindingsWithLatestReview(db: DatabaseSync, input: { actorContext: ActorContext; limit?: number }): FraudFindingReadModel[] {
  assertFraudRead(db, input.actorContext);
  const limit = input.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 500) throw new TypeError('finding limit invalid');
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'fraud.read',
    objectType: 'fraud_finding_list',
    objectId: 'latest',
    outcome: 'success',
    after: { limit },
  });
  const rows = db.prepare('SELECT * FROM fraud_findings ORDER BY detected_at DESC, id DESC LIMIT ?').all(limit * 2) as Array<Record<string, unknown>>;
  return mapFindings(db, rows.filter((row) => locationVisible(db, input.actorContext, row)).slice(0, limit));
}

export function readFraudFindingWithLatestReview(db: DatabaseSync, input: { actorContext: ActorContext; findingId: number }): FraudFindingReadModel {
  assertFraudRead(db, input.actorContext);
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'fraud.read',
    objectType: 'fraud_finding',
    objectId: String(input.findingId),
    outcome: 'success',
    after: { findingId: input.findingId },
  });
  const row = db.prepare('SELECT * FROM fraud_findings WHERE id = ?').get(input.findingId) as Record<string, unknown> | undefined;
  if (row === undefined) throw new Error('fraud finding not found');
  if (!locationVisible(db, input.actorContext, row)) throw new Error('fraud finding not found');
  return mapFindings(db, [row])[0];
}
