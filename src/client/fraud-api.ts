import { apiGet, apiPost } from './api.ts';

export interface FraudHealth {
  state: 'never_run' | 'healthy' | 'stale' | 'failed';
  healthy: boolean;
  coverage: 'complete' | 'partial' | 'unavailable' | null;
  lastScanRunId: number | null;
  lastSuccessfulScanRunId: number | null;
  lastScanStatus: string | null;
  lastScanStartedAt: string | null;
  lastScanCompletedAt: string | null;
  staleAfterSeconds: number;
  errorSummary?: string;
}

export interface FraudFinding {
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

export interface FraudFindingPage {
  findings: FraudFinding[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FraudReviewResult {
  reviewId: number;
  findingId: number;
  previousReviewId: number | null;
  disposition: 'reviewed' | 'false-positive' | 'escalated';
  auditEventId: number;
}

export interface FraudScanResult {
  scanRunId: number;
  coverage: 'complete' | 'partial' | 'unavailable';
  coverageReason?: string;
  insertedFindings: number;
  duplicateFindings: number;
  checkpoint: {
    auditHighwaterId: number;
    movementHighwaterId: number;
    paymentAllocationHighwaterId: number;
    cashSessionHighwaterId: number;
  };
}

export function fetchFraudHealth(): Promise<FraudHealth> {
  return apiGet<FraudHealth>('/api/fraud/health');
}

export function fetchFraudFindings(options: { limit?: number; cursor?: string | null; unreviewed?: boolean } = {}): Promise<FraudFindingPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 100));
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.unreviewed === true) params.set('unreviewed', 'true');
  return apiGet<FraudFindingPage>(`/api/fraud/findings?${params.toString()}`);
}

export function postFraudFindingReview(csrfToken: string, findingId: number, input: {
  expectedPreviousReviewId: number | null;
  disposition: 'reviewed' | 'false-positive' | 'escalated';
  reason: string;
}): Promise<FraudReviewResult> {
  return apiPost<FraudReviewResult>(`/api/fraud/findings/${findingId}/reviews`, input, { csrfToken });
}

export function postFraudScan(csrfToken: string): Promise<FraudScanResult> {
  return apiPost<FraudScanResult>('/api/fraud/scans', {}, { csrfToken });
}
