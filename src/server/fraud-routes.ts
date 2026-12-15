import { readFraudHealth } from '../fraud/health.ts';
import { readActiveFraudPolicy } from '../fraud/policy-service.ts';
import { listFraudFindingsPage } from '../fraud/read-models.ts';
import { addFraudFindingReview } from '../fraud/review-service.ts';
import { runManualFraudScan } from '../fraud/scheduler.ts';
import { ApiError, type RouteContext, type RouteDefinition } from './router.ts';
import { assertNoDuplicateQueryKeys } from './query-validation.ts';

function actor(c: RouteContext) {
  if (!c.actor) throw new ApiError(401, 'unauthenticated', 'authentication required');
  return c.actor;
}

function scanBody(body: unknown): { from?: string; to?: string } {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'validation', 'request body must be an object');
  const value = body as Record<string, unknown>;
  for (const key of Object.keys(value)) if (!['from', 'to'].includes(key)) throw new ApiError(400, 'validation', `request body contains unknown key ${key}`);
  for (const key of ['from', 'to'] as const) {
    if (value[key] !== undefined && (typeof value[key] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value[key] as string))) {
      throw new ApiError(400, 'validation', `${key} must be YYYY-MM-DD`);
    }
  }
  return {
    ...(value.from === undefined ? {} : { from: value.from as string }),
    ...(value.to === undefined ? {} : { to: value.to as string }),
  };
}

function reviewBody(body: unknown): { expectedPreviousReviewId: number | null; disposition: 'reviewed' | 'false-positive' | 'escalated'; reason: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new ApiError(400, 'validation', 'request body must be an object');
  const value = body as Record<string, unknown>;
  for (const key of Object.keys(value)) if (!['expectedPreviousReviewId', 'disposition', 'reason'].includes(key)) throw new ApiError(400, 'validation', `request body contains unknown key ${key}`);
  if (!(value.expectedPreviousReviewId === null || (typeof value.expectedPreviousReviewId === 'number' && Number.isSafeInteger(value.expectedPreviousReviewId) && value.expectedPreviousReviewId > 0))) {
    throw new ApiError(400, 'validation', 'expectedPreviousReviewId must be null or a positive integer');
  }
  if (value.disposition !== 'reviewed' && value.disposition !== 'false-positive' && value.disposition !== 'escalated') throw new ApiError(400, 'validation', 'disposition must be reviewed, false-positive, or escalated');
  if (typeof value.reason !== 'string') throw new ApiError(400, 'validation', 'reason must be a string');
  return { expectedPreviousReviewId: value.expectedPreviousReviewId, disposition: value.disposition, reason: value.reason };
}

function canonicalFindingPage(page: ReturnType<typeof listFraudFindingsPage>): ReturnType<typeof listFraudFindingsPage> {
  return {
    ...page,
    findings: page.findings.map((finding) => {
      if (finding.latestReview === null) return finding;
      const disposition = finding.latestReview.disposition === 'acknowledged' ? 'reviewed' : finding.latestReview.disposition === 'explained' ? 'false-positive' : finding.latestReview.disposition;
      return { ...finding, latestReview: { ...finding.latestReview, disposition } };
    }),
  };
}

function handleRouteError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  if (error instanceof Error) {
    if (error.message === 'fraud permission denied') throw new ApiError(403, 'forbidden', 'access denied');
    if (error.message.startsWith('stale review CAS:')) throw new ApiError(409, 'review_conflict', error.message);
    if (error.message === 'fraud finding not found') throw new ApiError(404, 'not_found', 'resource not found');
    if (error.message.startsWith('implicated actor conflict:')) throw new ApiError(403, 'forbidden', error.message);
    if (error.message.includes('historical scan')) throw new ApiError(400, 'validation', error.message);
    throw new ApiError(400, 'validation', error.message.length < 160 ? error.message : 'invalid request');
  }
  throw error;
}

export function fraudRoutes(): RouteDefinition[] {
  return [
    {
      method: 'GET', path: '/api/fraud/health', permission: 'fraud.read', auth: 'required', csrf: false,
      handler: (c) => {
        actor(c);
        return readFraudHealth(c.db, { serviceRunning: false });
      },
    },
    {
      method: 'GET', path: '/api/fraud/findings', permission: 'fraud.read', auth: 'required', csrf: false,
      handler: (c) => {
        try {
          const url = new URL(c.request.url ?? '/', 'http://localhost');
          assertNoDuplicateQueryKeys(url.searchParams);
          const limitText = url.searchParams.get('limit');
          const limit = limitText === null ? 100 : Number(limitText);
          const cursor = url.searchParams.get('cursor');
          const unreviewed = url.searchParams.get('unreviewed');
          if (unreviewed !== null && unreviewed !== 'true' && unreviewed !== 'false') throw new ApiError(400, 'validation', 'unreviewed must be true or false');
          return canonicalFindingPage(listFraudFindingsPage(c.db, { actorContext: actor(c), limit, cursor, unreviewed: unreviewed === 'true' }));
        } catch (error) {
          handleRouteError(error);
        }
      },
    },
    {
      method: 'POST', path: '/api/fraud/findings/:id/reviews', permission: 'fraud.review', auth: 'required', csrf: true,
      handler: (c) => {
        try {
          const findingId = Number(c.params.id);
          const input = reviewBody(c.body);
          const result = addFraudFindingReview(c.db, { actorContext: actor(c), findingId, ...input });
          return { status: 201, body: result };
        } catch (error) {
          handleRouteError(error);
        }
      },
    },
    {
      method: 'POST', path: '/api/fraud/scans', permission: 'fraud.scan', auth: 'required', csrf: true,
      handler: (c) => {
        try {
          const input = scanBody(c.body);
          const active = readActiveFraudPolicy(c.db);
          if (active === null) throw new ApiError(409, 'fraud_policy_inactive', 'active fraud policy is required before manual scan');
          const result = runManualFraudScan(c.db, actor(c), { policy: active.policy, ...input });
          return { status: 201, body: result };
        } catch (error) {
          handleRouteError(error);
        }
      },
    },
  ];
}
