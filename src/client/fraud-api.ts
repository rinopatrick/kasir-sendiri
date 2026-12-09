import { apiGet, apiPost } from './api.ts';

export type FraudCoverageState = 'complete' | 'partial' | 'unavailable';
export type FraudSeverity = 'warning' | 'critical';
export type FraudExactKind = 'money_minor' | 'quantity' | 'percent' | 'count' | 'timestamp' | 'duration_ms' | 'text';
export type FraudReviewDisposition = 'acknowledged' | 'investigating' | 'explained' | 'escalated';

export interface FraudFindingReview {
  id: number;
  previousReviewId: number | null;
  disposition: FraudReviewDisposition;
  reason: string;
  reviewerUserId: string;
  reviewedAt: string;
}

export interface FraudFindingListItem {
  id: number;
  ruleId: string;
  ruleVersion: number;
  severity: FraudSeverity;
  coverage: FraudCoverageState;
  coverageReason?: string | null;
  scopeLocationId: number | null;
  scopeActorUserId: string | null;
  scopeDeviceId: string | null;
  windowStart: string;
  windowEnd: string;
  observedValue: string;
  observedKind: FraudExactKind;
  thresholdValue: string | null;
  thresholdKind: FraudExactKind | null;
  firstObservedAt: string;
  detectedAt: string;
  generationId: string;
  policyVersion?: number | null;
  latestReview?: FraudFindingReview | null;
}

export interface FraudFindingListResponse {
  items: FraudFindingListItem[];
  nextCursor: string | null;
  summary?: { criticalOpen?: number; warningOpen?: number };
}

export type FraudSourceAccess = 'allowed' | 'redacted' | 'unavailable';

export interface FraudFindingSource {
  sourceType: string;
  sourceId: string;
  sourceGeneration: string;
  sourceRole: string;
  access?: FraudSourceAccess;
  redactionReason?: string;
  href?: string;
}

export interface FraudAuditTimelineEntry {
  id: number;
  occurredAt: string;
  action: string;
  outcome: string;
  actorUserId?: string | null;
  reason?: string | null;
}

export interface FraudFindingDetail extends FraudFindingListItem {
  sources: FraudFindingSource[];
  reviews: FraudFindingReview[];
  auditTimeline?: FraudAuditTimelineEntry[];
  approvalRefs?: Array<{ approvalId: string; actionType?: string; access?: FraudSourceAccess }>;
}

export interface FraudDigest {
  date: string;
  completeness: 'complete' | 'incomplete';
  coverage: FraudCoverageState;
  summary: string;
  totals: { warning: number; critical: number; findings: number };
  byRule: Record<string, number>;
  findings: Array<{
    id: number;
    ruleId: string;
    severity: FraudSeverity;
    firstObservedAt: string;
    detectedAt: string;
    scopeLocationId: number | null;
    scopeActorUserId: string | null;
  }>;
  nonCashClaims: { state: 'unverified_external_claim'; rowCount: number; amountMinor: string };
  scanRunId: number | null;
}

export interface FraudHealth {
  state: 'never_run' | 'healthy' | 'stale' | 'failed';
  healthy: boolean;
  coverage: FraudCoverageState | null;
  lastScanRunId: number | null;
  lastSuccessfulScanRunId: number | null;
  lastScanStatus: string | null;
  lastScanStartedAt: string | null;
  lastScanCompletedAt: string | null;
  staleAfterSeconds: number;
  errorSummary?: string;
}

export interface FraudPolicyVersion {
  id: number;
  version: number;
  status: 'draft' | 'preview' | 'active' | 'superseded' | 'disabled';
  effectiveAt: string;
  authorUserId: string;
  reason: string;
  rulesHash: string;
  rulesJson?: unknown;
  activationAuditId?: number | null;
}

export interface FraudPolicyResponse {
  activePolicyVersionId: number | null;
  versions: FraudPolicyVersion[];
}

export interface FraudFindingFilter {
  severity?: FraudSeverity;
  ruleId?: string;
  actorUserId?: string;
  locationId?: number;
  deviceId?: string;
  sourceType?: string;
  sourceId?: string;
  date?: string;
  cursor?: string;
  limit?: number;
}

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
}

export async function listFraudFindings(filter: FraudFindingFilter = {}): Promise<FraudFindingListResponse> {
  const params = new URLSearchParams();
  if (filter.severity !== undefined) params.set('severity', filter.severity);
  if (filter.ruleId !== undefined && filter.ruleId !== '') params.set('ruleId', filter.ruleId);
  if (filter.actorUserId !== undefined && filter.actorUserId !== '') params.set('actorUserId', filter.actorUserId);
  if (filter.locationId !== undefined) params.set('locationId', String(filter.locationId));
  if (filter.deviceId !== undefined && filter.deviceId !== '') params.set('deviceId', filter.deviceId);
  if (filter.sourceType !== undefined && filter.sourceType !== '') params.set('sourceType', filter.sourceType);
  if (filter.sourceId !== undefined && filter.sourceId !== '') params.set('sourceId', filter.sourceId);
  if (filter.date !== undefined && filter.date !== '') params.set('date', filter.date);
  if (filter.cursor !== undefined && filter.cursor !== '') params.set('cursor', filter.cursor);
  if (filter.limit !== undefined) params.set('limit', String(filter.limit));
  return await apiGet<FraudFindingListResponse>(withQuery('/api/fraud/findings', params));
}

export async function getFraudFinding(id: number): Promise<FraudFindingDetail> {
  return await apiGet<FraudFindingDetail>(`/api/fraud/findings/${encodeURIComponent(String(id))}`);
}

export async function getFraudDigest(date: string): Promise<FraudDigest> {
  const params = new URLSearchParams();
  params.set('date', date);
  return await apiGet<FraudDigest>(withQuery('/api/fraud/digest', params));
}

export async function getFraudHealth(): Promise<FraudHealth> {
  return await apiGet<FraudHealth>('/api/fraud/health');
}

export async function runManualFraudScan(input: { from?: string; to?: string }, csrfToken: string): Promise<{ scanRunId?: number }> {
  return await apiPost<{ scanRunId?: number }>('/api/fraud/scans', input, { csrfToken });
}

export interface FraudReviewInput {
  disposition: FraudReviewDisposition;
  reason: string;
  expectedPreviousReviewId: number | null;
}

export async function addFraudFindingReview(id: number, input: FraudReviewInput, csrfToken: string): Promise<{ reviewId: number }> {
  return await apiPost<{ reviewId: number }>(`/api/fraud/findings/${encodeURIComponent(String(id))}/reviews`, input, { csrfToken });
}

export async function getFraudPolicy(): Promise<FraudPolicyResponse> {
  return await apiGet<FraudPolicyResponse>('/api/fraud/policy');
}

export async function createFraudPolicyVersion(input: { input: unknown; reason: string; effectiveAt?: string }, csrfToken: string): Promise<{ policyVersionId: number; version?: number; status?: string; rulesHash?: string }> {
  return await apiPost('/api/fraud/policy-versions', input, { csrfToken });
}

export async function activateFraudPolicyVersion(policyVersionId: number, ownerDecisionRef: string, csrfToken: string): Promise<{ activePolicyVersionId: number; previousActivePolicyVersionId?: number | null; activationAuditId?: number }> {
  return await apiPost(`/api/fraud/policy-versions/${encodeURIComponent(String(policyVersionId))}/activate`, { ownerDecisionRef }, { csrfToken });
}
