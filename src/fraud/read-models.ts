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

export interface FraudFindingPage {
  findings: FraudFindingReadModel[];
  nextCursor: string | null;
  hasMore: boolean;
}

function encodeFindingCursor(row: Record<string, unknown>): string {
  return `${String(row.detected_at)}|${Number(row.id)}`;
}

function parseFindingCursor(cursor: string): { detectedAt: string; id: number } {
  const match = /^([^|]+)\|(\d+)$/.exec(cursor);
  if (match === null) throw new TypeError('finding cursor invalid');
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) throw new TypeError('finding cursor invalid');
  return { detectedAt: match[1], id };
}

/** Lists newest findings by keyset cursor without weakening location scope; immutable ordering makes every row reachable. */
export function listFraudFindingsPage(db: DatabaseSync, input: {
  actorContext: ActorContext;
  limit?: number;
  cursor?: string | null;
  unreviewed?: boolean;
}): FraudFindingPage {
  assertFraudRead(db, input.actorContext);
  const limit = input.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 500) throw new TypeError('finding limit invalid');
  const cursor = input.cursor === undefined || input.cursor === null || input.cursor === '' ? null : parseFindingCursor(input.cursor);
  writeAuditEvent(db, {
    actor: input.actorContext,
    action: 'fraud.read',
    objectType: 'fraud_finding_list',
    objectId: cursor === null ? 'latest' : 'cursor',
    outcome: 'success',
    after: { limit, cursor, unreviewed: input.unreviewed === true },
  });

  const batchSize = limit + 2;
  const visible: Array<Record<string, unknown>> = [];
  let scanCursor = cursor;
  let exhausted = false;
  while (visible.length < limit + 1 && !exhausted) {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (scanCursor !== null) {
      clauses.push('(detected_at < ? OR (detected_at = ? AND id < ?))');
      args.push(scanCursor.detectedAt, scanCursor.detectedAt, scanCursor.id);
    }
    if (input.unreviewed === true) clauses.push('NOT EXISTS (SELECT 1 FROM fraud_finding_reviews review_filter WHERE review_filter.finding_id = fraud_findings.id)');
    const where = clauses.length === 0 ? '' : ` WHERE ${clauses.join(' AND ')}`;
    const rows = db.prepare(`SELECT * FROM fraud_findings${where} ORDER BY detected_at DESC, id DESC LIMIT ?`).all(...args, batchSize) as Array<Record<string, unknown>>;
    if (rows.length === 0) {
      exhausted = true;
      break;
    }
    for (const row of rows) if (locationVisible(db, input.actorContext, row)) visible.push(row);
    const last = rows[rows.length - 1];
    scanCursor = { detectedAt: String(last.detected_at), id: Number(last.id) };
    if (rows.length < batchSize) exhausted = true;
  }

  const pageRows = visible.slice(0, limit);
  const lastIncluded = pageRows[pageRows.length - 1];
  const hasMore = visible.length > limit || !exhausted;
  return {
    findings: mapFindings(db, pageRows),
    nextCursor: hasMore && lastIncluded !== undefined ? encodeFindingCursor(lastIncluded) : null,
    hasMore,
  };
}

export function listFraudFindingsWithLatestReview(db: DatabaseSync, input: { actorContext: ActorContext; limit?: number; cursor?: string | null; unreviewed?: boolean }): FraudFindingReadModel[] {
  return listFraudFindingsPage(db, input).findings;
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
