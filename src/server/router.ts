import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { prepareCachedStatement } from '../lib/sqlite-statement-cache.ts';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import { PERMISSION_KEYS } from '../identity/permission-registry.ts';
import { resolveSession } from '../identity/session-service.ts';
import type { ActorContext, AuditNetworkContext } from '../identity/types.ts';
import { writeBoundedAuthenticatedAuthorizationDenial } from './authenticated-denial-audit.ts';
import { assertNoDuplicateJsonKeys } from './json-validation.ts';
import type { BackupSigner } from '../backup/signing.ts';
import { evaluateTransportSecurity, validateTrustedProxyIPs, type TransportSecurityOptions } from './transport-security.ts';
import { isLoopbackIp, parseIpAddress } from './ip-addresses.ts';

export const SESSION_COOKIE = 'ks_session';
export const DEVICE_COOKIE = 'ks_device';
export const CSRF_HEADER = 'x-csrf-token';

const MAX_JSON_BODY_BYTES = 1024 * 1024;
const MAX_COOKIE_HEADER_LENGTH = 8192;
const MAX_COOKIE_COUNT = 64;
const METHODS = new Set(['GET', 'POST', 'PATCH', 'DELETE']);
const PERMISSION_KEY_SET = new Set(PERMISSION_KEYS);

export type RouteAuthMode = 'public' | 'required';

export interface RouteCookie {
  name: string;
  value: string;
  maxAgeSeconds?: number;
  secure?: boolean;
}

export interface RouteContext {
  db: DatabaseSync;
  request: IncomingMessage;
  body: unknown;
  params: Readonly<Record<string, string>>;
  cookies: ReadonlyMap<string, string>;
  actor: ActorContext | null;
  networkContext: AuditNetworkContext;
  isRemote: boolean;
  sessionToken: string | null;
  deviceSecret: string | null;
  backupOperator?: {
    signer?: BackupSigner;
    ownerRecoveryPrivateKeyPem?: string;
    loadOwnerRecoveryPrivateKeyPem?: () => string;
  };
}

export interface RouteLocationInput {
  db: DatabaseSync;
  request: IncomingMessage;
  body: unknown;
  params: Readonly<Record<string, string>>;
  actor: ActorContext;
}

export type RouteLocationSelectorResult = number | null | undefined | readonly (number | null | undefined)[];
export type RouteLocationSelector = (input: RouteLocationInput) => RouteLocationSelectorResult;

function isLocationSelectorArray(value: RouteLocationSelectorResult): value is readonly (number | null | undefined)[] {
  return Array.isArray(value);
}

export interface RouteResult {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  cookies?: RouteCookie[];
  binaryBody?: Uint8Array;
}

export type RouteHandler = (context: RouteContext) => unknown | Promise<unknown>;

export interface RouteDefinition {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  permission?: string;
  /**
   * Additional permissions accepted as alternatives to the primary permission.
   * This models lifecycle endpoints whose correct actor depends on request
   * state (for example requester-cancel versus approver-revoke). The union is
   * only a route gate; the service layer remains authoritative for state and
   * target scope. Every listed key must still be a compile-time registry key.
   */
  alternativePermissions?: readonly string[];
  auth: RouteAuthMode;
  csrf: boolean;
  handler: RouteHandler;
  /**
   * Optional server-side extraction of the operational location target(s).
   * The extracted value is only a selector: requireCapability still validates it
   * against the authoritative session/device/user location scope before the
   * handler can execute.
   */
  location?: RouteLocationSelector;
  /**
   * `any-accessible` is reserved for non-enumerating detail reads whose service
   * authoritatively checks the object location. The router still requires the
   * actor to hold the route permission at at least one valid location before
   * entering that service boundary.
   */
  locationAuthorization?: 'target' | 'any-accessible';
  maxBodyBytes?: number;
  bodyTooLargeCode?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface CompiledRoute extends RouteDefinition {
  segments: readonly string[];
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function deriveCsrfToken(sessionToken: string): string {
  return createHash('sha256').update(`${sessionToken}:csrf`, 'utf8').digest('hex');
}

function assertValidRoute(route: RouteDefinition, seen: Set<string>): void {
  if (typeof route !== 'object' || route === null) throw new TypeError('route definition must be an object');
  if (!METHODS.has(route.method)) throw new TypeError(`invalid route method: ${String(route.method)}`);
  if (typeof route.path !== 'string' || !route.path.startsWith('/') || route.path.length > 300 || /[\s?#]/.test(route.path)) {
    throw new TypeError(`invalid route path: ${String(route.path)}`);
  }
  const segments = route.path.split('/').slice(1);
  if (segments.some((segment) => segment.length === 0 || !/^(:[A-Za-z][A-Za-z0-9_]*|[A-Za-z0-9._-]+)$/.test(segment))) {
    throw new TypeError(`invalid route path segment: ${route.path}`);
  }
  if (route.auth !== 'public' && route.auth !== 'required') throw new TypeError('route auth must be public or required');
  if (route.auth === 'public' && route.permission !== undefined) throw new TypeError('public routes must not carry a permission');
  if (route.auth === 'required' && (route.permission === undefined || !PERMISSION_KEY_SET.has(route.permission))) {
    throw new TypeError(`invalid route permission: ${String(route.permission)}`);
  }
  if (route.auth === 'required' && route.method !== 'GET' && mutationPermissionClass(route.permission!) === null) {
    throw new TypeError(`unclassified mutation permission: ${route.permission}`);
  }
  if (route.alternativePermissions !== undefined) {
    if (route.auth !== 'required') throw new TypeError('public routes cannot declare alternative permissions');
    if (!Array.isArray(route.alternativePermissions)) throw new TypeError('route alternative permissions must be an array');
    const seenPermissions = new Set<string>([route.permission!]);
    for (const permission of route.alternativePermissions) {
      if (typeof permission !== 'string' || !PERMISSION_KEY_SET.has(permission)) throw new TypeError(`invalid route alternative permission: ${String(permission)}`);
      if (seenPermissions.has(permission)) throw new TypeError(`duplicate route permission alternative: ${permission}`);
      seenPermissions.add(permission);
    }
  }
  if (typeof route.csrf !== 'boolean') throw new TypeError('route csrf must be boolean');
  if (route.csrf && route.auth !== 'required') throw new TypeError('public routes cannot require CSRF');
  if (typeof route.handler !== 'function') throw new TypeError('route handler must be a function');
  if (route.location !== undefined && typeof route.location !== 'function') throw new TypeError('route location selector must be a function');
  if (route.locationAuthorization !== undefined && !['target', 'any-accessible'].includes(route.locationAuthorization)) throw new TypeError('route locationAuthorization invalid');
  if (route.location !== undefined && route.auth !== 'required') throw new TypeError('public routes cannot declare location selectors');
  if (route.maxBodyBytes !== undefined && (!Number.isSafeInteger(route.maxBodyBytes) || route.maxBodyBytes < 1 || route.maxBodyBytes > 4 * 1024 * 1024)) throw new TypeError('route maxBodyBytes must be an integer up to 4 MiB');
  if (route.bodyTooLargeCode !== undefined && !/^[a-z0-9_]+$/.test(route.bodyTooLargeCode)) throw new TypeError('route bodyTooLargeCode must be a safe error code');
  const key = `${route.method} ${route.path}`;
  if (seen.has(key)) throw new TypeError(`duplicate route: ${key}`);
  seen.add(key);
}

function compileRoutes(routes: readonly RouteDefinition[]): CompiledRoute[] {
  if (!Array.isArray(routes)) throw new TypeError('routes must be an array');
  const seen = new Set<string>();
  return routes.map((route) => {
    assertValidRoute(route, seen);
    return Object.freeze({
      ...route,
      method: route.method,
      segments: Object.freeze(route.path.split('/').slice(1)),
    }) as CompiledRoute;
  });
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new ApiError(400, 'malformed_path', 'malformed path encoding');
  }
}

function matchRoute(routes: readonly CompiledRoute[], method: string, pathname: string): { route: CompiledRoute; params: Record<string, string> } | null {
  const pathSegments = pathname.split('/').slice(1).map((segment) => decodePathSegment(segment));
  for (const route of routes) {
    if (route.method !== method || route.segments.length !== pathSegments.length) continue;
    const params: Record<string, string> = {};
    let matches = true;
    for (let index = 0; index < route.segments.length; index += 1) {
      const expected = route.segments[index];
      const actual = pathSegments[index];
      if (expected.startsWith(':')) {
        if (actual.length === 0) { matches = false; break; }
        params[expected.slice(1)] = actual;
      } else if (expected !== actual) {
        matches = false;
        break;
      }
    }
    if (matches) return { route, params };
  }
  return null;
}

function isLoopbackAddress(remoteAddress: string | null): boolean {
  if (remoteAddress === null) return false;
  if (remoteAddress.trim().toLowerCase() === 'localhost') return true;
  const parsed = parseIpAddress(remoteAddress);
  return parsed !== null && isLoopbackIp(parsed);
}

export function networkContextForRequest(request: IncomingMessage): AuditNetworkContext {
  const remoteAddress = request.socket.remoteAddress ?? null;
  const userAgentHeader = request.headers['user-agent'];
  const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;
  const encrypted = (request.socket as unknown as { encrypted?: boolean }).encrypted === true;
  return {
    remoteAddress,
    userAgent,
    isLoopback: isLoopbackAddress(remoteAddress),
    transport: encrypted ? 'https' : 'http',
  };
}

function parseCookies(request: IncomingMessage): Map<string, string> {
  const header = request.headers.cookie;
  const cookies = new Map<string, string>();
  if (typeof header !== 'string' || header.length === 0 || header.length > MAX_COOKIE_HEADER_LENGTH) return cookies;
  const parts = header.split(';');
  if (parts.length > MAX_COOKIE_COUNT) return cookies;
  for (const part of parts) {
    const equals = part.indexOf('=');
    if (equals <= 0) continue;
    const name = part.slice(0, equals).trim();
    const value = part.slice(equals + 1).trim();
    if (!/^[A-Za-z0-9_-]+$/.test(name) || value.length > 4096 || cookies.has(name)) continue;
    cookies.set(name, value);
  }
  return cookies;
}

async function readJsonBody(request: IncomingMessage, maxBytes = MAX_JSON_BODY_BYTES, tooLargeCode = 'request_too_large'): Promise<unknown> {
  const declared = headerValue(request.headers['content-length']);
  if (declared !== null && /^[0-9]+$/.test(declared) && Number(declared) > maxBytes) throw new ApiError(413, tooLargeCode, 'request body too large');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new ApiError(413, tooLargeCode, 'request body too large');
    chunks.push(buffer);
  }
  if (size === 0) return undefined;
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    const parsed = JSON.parse(text) as unknown;
    assertNoDuplicateJsonKeys(text);
    return parsed;
  } catch {
    throw new ApiError(400, 'invalid_request', 'invalid JSON body');
  }
}

function headerValue(value: string | string[] | undefined): string | null {
  return typeof value === 'string' ? value : null;
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'utf8');
  const rightBuffer = Buffer.from(right, 'utf8');
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function serializeCookie(cookie: RouteCookie, transport: AuditNetworkContext['transport']): string {
  if (!/^[A-Za-z0-9_-]+$/.test(cookie.name) || !/^[A-Za-z0-9._~-]*$/.test(cookie.value)) {
    throw new TypeError('invalid cookie name or value');
  }
  const parts = [`${cookie.name}=${cookie.value}`, 'HttpOnly', 'SameSite=Strict', 'Path=/'];
  if (cookie.maxAgeSeconds !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(cookie.maxAgeSeconds))}`);
  if (cookie.secure === true || transport === 'https') parts.push('Secure');
  return parts.join('; ');
}

const BASELINE_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
});
const ROUTE_FORBIDDEN_RESPONSE_HEADERS = new Set([
  'set-cookie',
  'content-length',
  'strict-transport-security',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'proxy-connection',
  'trailer',
  'upgrade',
]);
function centralizedResponseHeaders(
  headers: Record<string, string> = {},
  transport: AuditNetworkContext['transport'],
): Record<string, string> {
  const securityHeaders: Record<string, string> = { ...BASELINE_SECURITY_HEADERS, 'cache-control': 'no-store' };
  const routeHeaders: Record<string, string> = {};
  let sandboxed = false;
  for (const [key, value] of Object.entries(headers)) {
    const normalized = key.toLowerCase();
    if (ROUTE_FORBIDDEN_RESPONSE_HEADERS.has(normalized)) continue;
    if (normalized === 'content-security-policy') {
      if (value.trim().toLowerCase() === 'sandbox') sandboxed = true;
      continue;
    }
    if (normalized === 'cache-control') {
      const directives = value.split(',').map((directive) => directive.trim().toLowerCase());
      if (directives.includes('no-store')) {
        securityHeaders['cache-control'] = directives.includes('private') ? 'private, no-store' : 'no-store';
      }
      continue;
    }
    if (normalized in BASELINE_SECURITY_HEADERS) continue;
    routeHeaders[normalized] = value;
  }
  if (sandboxed) securityHeaders['content-security-policy'] = `${securityHeaders['content-security-policy']}; sandbox`;
  return {
    ...securityHeaders,
    ...(transport === 'https' ? { 'strict-transport-security': 'max-age=31536000' } : {}),
    ...routeHeaders,
  };
}

function writeJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
  headers: Record<string, string> = {},
  cookies: string[] = [],
  transport: AuditNetworkContext['transport'] = 'http',
): void {
  if (response.writableEnded) return;
  const body = JSON.stringify(payload ?? {});
  response.writeHead(status, {
    ...centralizedResponseHeaders(headers, transport),
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    ...(cookies.length > 0 ? { 'set-cookie': cookies } : {}),
  });
  response.end(body);
}

function errorPayload(error: ApiError): Record<string, unknown> {
  // Structured details (for example the approval request draft of an
  // APPROVAL_REQUIRED denial) are merged below the canonical error/code keys,
  // which always win so detail content cannot redefine the error envelope.
  return { ...(error.details ?? {}), error: error.message, code: error.code };
}

const UNAUTHENTICATED_AUDIT_WINDOW_MS = 60_000;
const UNAUTHENTICATED_AUDIT_MAX_KEYS = 1024;
const UNAUTHENTICATED_AUDIT_GLOBAL_MAX_PER_WINDOW = 32;

interface UnauthenticatedAuditBucket {
  windowStartedAtMs: number;
}

interface UnauthenticatedAuditDecision {
  audit: boolean;
  suppressedCount: number;
}

type UnauthenticatedAuditLimiter = (key: string, nowMs: number) => UnauthenticatedAuditDecision;

/**
 * Per-source sampler plus process-wide rolling ceiling for unauthenticated
 * rejection noise. The first rejection for one source/action in a fixed source
 * window is a candidate audit row, but at most thirty-two candidates across
 * all sources/actions are written in any rolling sixty-second window. Every
 * unaudited rejection increments one process-wide counter, carried into the
 * next written audit row. The rolling timestamps and counter are independent
 * of the bounded key map, so source rotation or key eviction cannot re-arm
 * audit growth. Authenticated actor events never use this limiter.
 */
function createUnauthenticatedAuditLimiter(): UnauthenticatedAuditLimiter {
  const buckets = new Map<string, UnauthenticatedAuditBucket>();
  const rollingAuditTimesMs: number[] = [];
  let suppressedSinceLastAudit = 0;

  const evictExpiredOrOldest = (nowMs: number): void => {
    for (const [key, bucket] of buckets) {
      if (nowMs - bucket.windowStartedAtMs >= UNAUTHENTICATED_AUDIT_WINDOW_MS) buckets.delete(key);
    }
    if (buckets.size < UNAUTHENTICATED_AUDIT_MAX_KEYS) return;
    let oldestKey: string | null = null;
    let oldestStart = Number.POSITIVE_INFINITY;
    for (const [key, bucket] of buckets) {
      if (bucket.windowStartedAtMs < oldestStart) {
        oldestKey = key;
        oldestStart = bucket.windowStartedAtMs;
      }
    }
    if (oldestKey !== null) buckets.delete(oldestKey);
  };

  const suppress = (): UnauthenticatedAuditDecision => {
    suppressedSinceLastAudit += 1;
    return { audit: false, suppressedCount: suppressedSinceLastAudit };
  };

  return (key, nowMs) => {
    while (rollingAuditTimesMs.length > 0 && nowMs - rollingAuditTimesMs[0] >= UNAUTHENTICATED_AUDIT_WINDOW_MS) {
      rollingAuditTimesMs.shift();
    }

    const existing = buckets.get(key);
    if (existing !== undefined && nowMs - existing.windowStartedAtMs < UNAUTHENTICATED_AUDIT_WINDOW_MS) {
      return suppress();
    }
    if (rollingAuditTimesMs.length >= UNAUTHENTICATED_AUDIT_GLOBAL_MAX_PER_WINDOW) {
      return suppress();
    }

    if (existing === undefined && buckets.size >= UNAUTHENTICATED_AUDIT_MAX_KEYS) evictExpiredOrOldest(nowMs);
    buckets.set(key, { windowStartedAtMs: nowMs });
    rollingAuditTimesMs.push(nowMs);
    const suppressedCount = suppressedSinceLastAudit;
    suppressedSinceLastAudit = 0;
    return { audit: true, suppressedCount };
  };
}

interface BoundedUnauthenticatedAuditInput {
  action: string;
  objectType?: string;
  objectId?: string;
  reason: string;
  after?: unknown;
}

function unauthenticatedAuditKey(action: string, networkContext: AuditNetworkContext): string {
  return `${action}|${networkContext.remoteAddress ?? 'unknown-remote'}`;
}

function writeBoundedUnauthenticatedAudit(
  db: DatabaseSync,
  limiter: UnauthenticatedAuditLimiter,
  networkContext: AuditNetworkContext,
  input: BoundedUnauthenticatedAuditInput,
): void {
  const decision = limiter(unauthenticatedAuditKey(input.action, networkContext), Date.now());
  if (!decision.audit) return;
  const baseAfter = typeof input.after === 'object' && input.after !== null && !Array.isArray(input.after)
    ? input.after as Record<string, unknown>
    : {};
  writeAuditEvent(db, {
    actor: null,
    action: input.action,
    objectType: input.objectType,
    objectId: input.objectId,
    outcome: 'denied',
    reason: input.reason,
    after: {
      ...baseAfter,
      suppressedUnauthenticatedRejections: decision.suppressedCount,
    },
    networkContext,
  });
}

function auditSessionRejection(
  db: DatabaseSync,
  sessionToken: string,
  deviceSecret: string,
  networkContext: AuditNetworkContext,
  limiter: UnauthenticatedAuditLimiter,
): void {
  const row = db.prepare(`
    SELECT s.id, s.expires_at, s.idle_expires_at, s.revoked_at
    FROM auth_sessions s
    JOIN auth_devices d ON d.id = s.device_id
    WHERE s.token_hash = ? AND d.secret_hash = ?
  `).get(sha256Hex(sessionToken), sha256Hex(deviceSecret)) as { id: string; expires_at: string; idle_expires_at: string; revoked_at: string | null } | undefined;
  const nowMs = Date.now();
  const expired = row !== undefined && (Date.parse(row.expires_at) <= nowMs || Date.parse(row.idle_expires_at) <= nowMs);
  const revoked = row !== undefined && row.revoked_at !== null;
  const action = revoked ? 'auth.session.revoked' : expired ? 'auth.session.expired' : 'auth.session.rejected';
  const reason = revoked ? 'session revoked' : expired ? 'session expired' : 'invalid session';
  writeBoundedUnauthenticatedAudit(db, limiter, networkContext, {
    action,
    objectType: 'auth_session',
    objectId: row?.id,
    reason,
  });
}

function isJsonMediaType(contentType: string | null): boolean {
  if (contentType === null) return false;
  return contentType.split(';', 1)[0].trim().toLowerCase() === 'application/json';
}

/**
 * Pre-auth transport gates for mutation methods. A cross-origin HTML form can
 * post text/plain or form-encoded bodies with a JSON-looking payload but can
 * never produce an application/json content type without a preflight this
 * server never answers, so requiring the exact JSON media type on every
 * mutation closes the loopback-CSRF shape before the body is parsed. Browser
 * fetch metadata (sec-fetch-site) is enforced only when present: cross-site
 * mutations are never legitimate for this same-origin POS, while non-browser
 * local clients simply carry no metadata. Both rejections are bounded audit
 * noise, never handler input.
 */
function enforceMutationTransportGates(
  db: DatabaseSync,
  route: CompiledRoute,
  request: IncomingMessage,
  networkContext: AuditNetworkContext,
  limiter: UnauthenticatedAuditLimiter,
): void {
  if (route.method === 'GET') return;
  const fetchSite = headerValue(request.headers['sec-fetch-site']);
  if (fetchSite === 'cross-site') {
    writeBoundedUnauthenticatedAudit(db, limiter, networkContext, {
      action: 'http.mutation.rejected',
      objectType: 'http_route',
      objectId: route.path,
      reason: 'cross-site browser mutation rejected',
    });
    throw new ApiError(403, 'cross_site_request', 'cross-site requests are not allowed');
  }
  if (!isJsonMediaType(headerValue(request.headers['content-type']))) {
    writeBoundedUnauthenticatedAudit(db, limiter, networkContext, {
      action: 'http.mutation.rejected',
      objectType: 'http_route',
      objectId: route.path,
      reason: 'mutation requires content-type application/json',
    });
    throw new ApiError(415, 'unsupported_media_type', 'content-type application/json required');
  }
}

function normalizeHandlerResult(result: unknown): Required<Pick<RouteResult, 'status'>> & Omit<RouteResult, 'status'> {
  if (typeof result === 'object' && result !== null) {
    const candidate = result as RouteResult;
    if (typeof candidate.status === 'number' || 'body' in candidate || 'headers' in candidate || 'cookies' in candidate) {
      return {
        status: candidate.status ?? 200,
        body: candidate.body,
        headers: candidate.headers,
        cookies: candidate.cookies,
        binaryBody: candidate.binaryBody,
      };
    }
  }
  return { status: 200, body: result };
}

function writeBinary(
  response: ServerResponse,
  status: number,
  bytes: Uint8Array,
  headers: Record<string, string> = {},
  cookies: string[] = [],
  transport: AuditNetworkContext['transport'] = 'http',
): void {
  if (response.writableEnded) return;
  response.writeHead(status, {
    ...centralizedResponseHeaders(headers, transport),
    'content-length': bytes.byteLength,
    ...(cookies.length > 0 ? { 'set-cookie': cookies } : {}),
  });
  response.end(Buffer.from(bytes));
}

function sendError(response: ServerResponse, error: unknown, transport: AuditNetworkContext['transport'] = 'http'): void {
  if (error instanceof ApiError) {
    writeJson(response, error.status, errorPayload(error), undefined, [], transport);
    return;
  }
  if (error instanceof TypeError) {
    writeJson(response, 400, errorPayload(new ApiError(400, 'invalid_request', 'invalid request')), undefined, [], transport);
    return;
  }
  writeJson(response, 500, errorPayload(new ApiError(500, 'internal_error', 'internal server error')), undefined, [], transport);
}

// Mutation throttling is deliberately process-local and bounded: KasirSendiri runs as
// one local POS server process, and restart-resetting both quota and replay memory is
// coherent for that deployment model. The replay cache below is not domain idempotency;
// it only recognizes exactly equivalent parsed JSON payloads carrying the same idempotency key.
type MutationPermissionClass = 'financial' | 'operational' | 'administrative';

interface MutationRateLimitRule {
  sustainedPerMinute: number;
  burstTokens: number;
}

const MUTATION_RATE_LIMIT_WINDOW_MS = 60_000;
const MUTATION_RATE_LIMIT_MAX_BUCKETS = 4096;
const MUTATION_REPLAY_MAX_ENTRIES = 8192;
const MUTATION_REPLAY_SWEEP_INTERVAL_MS = 1000;
const MUTATION_RATE_LIMIT_RULES: Readonly<Record<MutationPermissionClass, MutationRateLimitRule>> = Object.freeze({
  financial: Object.freeze({ sustainedPerMinute: 60, burstTokens: 20 }),
  operational: Object.freeze({ sustainedPerMinute: 120, burstTokens: 30 }),
  administrative: Object.freeze({ sustainedPerMinute: 30, burstTokens: 8 }),
});

function mutationPermissionClass(permission: string): MutationPermissionClass | null {
  if (
    permission.startsWith('sale.')
    || permission.startsWith('sales_return.')
    || permission.startsWith('drawer.')
    || permission.startsWith('payment.')
    || permission.startsWith('piutang.payment.')
    || permission === 'piutang.opening.import'
    || permission === 'piutang.followup.create'
    || permission.startsWith('accounting.')
    || permission.startsWith('customer.credit')
    || permission === 'customer.merge.write'
  ) return 'financial';
  if (
    permission.startsWith('inventory.')
    || permission.startsWith('attachment.')
    || permission === 'customer.write'
    || permission === 'customer.inline_create'
    || permission.startsWith('piutang.reminder.')
    || permission.startsWith('auth.')
    || permission.startsWith('backup.')
    || permission.startsWith('fraud.')
  ) return 'operational';
  if (permission.startsWith('approval.')) return 'administrative';
  return null;
}

interface MutationRateBucket {
  tokens: number;
  updatedAtMs: number;
}

interface MutationRateLimitDecision {
  allowed: boolean;
  retryAfterSeconds?: number;
}

interface MutationRateLimiter {
  consume(userId: string, permissionClass: MutationPermissionClass, nowMs: number): MutationRateLimitDecision;
}

interface MutationTargetRateLimiter {
  consume(targetKeys: readonly string[], nowMs: number): MutationRateLimitDecision;
}

interface MutationTokenBucketLimiter {
  consumeMany(keys: readonly string[], rule: MutationRateLimitRule, nowMs: number): MutationRateLimitDecision;
}

function createMutationTokenBucketLimiter(): MutationTokenBucketLimiter {
  const buckets = new Map<string, MutationRateBucket>();

  const evictForNewBucket = (nowMs: number): void => {
    if (buckets.size < MUTATION_RATE_LIMIT_MAX_BUCKETS) return;
    for (const [key, bucket] of buckets) {
      if (nowMs - bucket.updatedAtMs >= MUTATION_RATE_LIMIT_WINDOW_MS) buckets.delete(key);
    }
    if (buckets.size < MUTATION_RATE_LIMIT_MAX_BUCKETS) return;
    let oldestKey: string | null = null;
    let oldestUpdatedAtMs = Number.POSITIVE_INFINITY;
    for (const [key, bucket] of buckets) {
      if (bucket.updatedAtMs < oldestUpdatedAtMs) {
        oldestKey = key;
        oldestUpdatedAtMs = bucket.updatedAtMs;
      }
    }
    if (oldestKey !== null) buckets.delete(oldestKey);
  };

  return {
    consumeMany(keys, rule, nowMs) {
      const selected: MutationRateBucket[] = [];
      let retryAfterSeconds = 1;
      for (const key of new Set(keys)) {
        let bucket = buckets.get(key);
        if (bucket === undefined) {
          evictForNewBucket(nowMs);
          bucket = { tokens: rule.burstTokens, updatedAtMs: nowMs };
          buckets.set(key, bucket);
        }
        const elapsedMs = Math.max(0, nowMs - bucket.updatedAtMs);
        bucket.tokens = Math.min(rule.burstTokens, bucket.tokens + elapsedMs * (rule.sustainedPerMinute / MUTATION_RATE_LIMIT_WINDOW_MS));
        bucket.updatedAtMs = nowMs;
        selected.push(bucket);
        if (bucket.tokens < 1) {
          const refillTokensPerMs = rule.sustainedPerMinute / MUTATION_RATE_LIMIT_WINDOW_MS;
          retryAfterSeconds = Math.max(retryAfterSeconds, Math.max(1, Math.ceil((1 - bucket.tokens) / refillTokensPerMs / 1000)));
        }
      }
      if (selected.some((bucket) => bucket.tokens < 1)) return { allowed: false, retryAfterSeconds };
      for (const bucket of selected) bucket.tokens -= 1;
      return { allowed: true };
    },
  };
}

function createMutationRateLimiter(): MutationRateLimiter {
  const limiter = createMutationTokenBucketLimiter();
  return {
    consume(userId, permissionClass, nowMs) {
      return limiter.consumeMany([`${userId}|${permissionClass}`], MUTATION_RATE_LIMIT_RULES[permissionClass], nowMs);
    },
  };
}

// Per-target throttling is deliberately independent of actor identity. Thirty mutations
// against one business object in a minute is far above normal cashier workflows (including
// repeated payment attempts, follow-up notes, snoozes, or attachment uploads for the same
// document), while still stopping sustained two-account throughput multiplication.
const MUTATION_TARGET_RATE_LIMIT_RULE: MutationRateLimitRule = Object.freeze({ sustainedPerMinute: 30, burstTokens: 30 });

function createMutationTargetRateLimiter(): MutationTargetRateLimiter {
  const limiter = createMutationTokenBucketLimiter();
  return {
    consume(targetKeys, nowMs) {
      if (targetKeys.length === 0) return { allowed: true };
      return limiter.consumeMany(targetKeys, MUTATION_TARGET_RATE_LIMIT_RULE, nowMs);
    },
  };
}

function mutationTargetKey(targetType: string, targetId: string): string {
  return `target|${sha256Hex(`${targetType}\0${targetId}`)}`;
}

function mutationTargetKeys(method: string, routePath: string, params: Readonly<Record<string, string>>, body: unknown): readonly string[] {
  if (method === 'GET') return [];
  const targets: Array<[string, string]> = [];
  const addTarget = (targetType: unknown, targetId: unknown): void => {
    if (typeof targetType !== 'string' || targetType.trim() === '' || typeof targetId !== 'string' || targetId.trim() === '') return;
    targets.push([targetType, targetId]);
  };
  const routeKey = `${method} ${routePath}`;
  const record = typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : null;

  if (record !== null && routeKey === 'POST /api/attachments') {
    const target = typeof record.target === 'object' && record.target !== null && !Array.isArray(record.target)
      ? record.target as Record<string, unknown>
      : null;
    if (target !== null) addTarget(target.type, target.id);
  }
  if (record !== null && routeKey === 'POST /api/piutang/followups') addTarget('invoice', record.invoiceId);
  if (record !== null && routeKey === 'POST /api/piutang/reminders/snoozes') addTarget(record.targetType, record.targetId);
  if (record !== null && routeKey === 'POST /api/piutang/payments' && Array.isArray(record.allocations)) {
    for (const allocation of record.allocations) {
      if (typeof allocation === 'object' && allocation !== null && !Array.isArray(allocation)) {
        addTarget('invoice', (allocation as Record<string, unknown>).receivableId);
      }
    }
  }
  if (routeKey === 'POST /api/piutang/payments/:id/reverse') addTarget('receivable_payment', params.id);
  if (
    routeKey === 'POST /api/attachments/:id/review'
    || routeKey === 'POST /api/attachments/:id/tombstone'
    || routeKey === 'POST /api/attachments/:id/quarantine'
  ) addTarget('attachment', params.id);

  return [...new Set(targets.map(([targetType, targetId]) => mutationTargetKey(targetType, targetId)))];
}

function stableMutationJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((item) => stableMutationJson(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableMutationJson(record[key])}`).join(',')}}`;
}

interface MutationReplayEntry {
  bodyHash: string;
  committed: boolean;
  expiresAtMs: number;
}

interface MutationReplayLease {
  key: string;
  bodyHash: string;
  replay: boolean;
  tracked: boolean;
}

interface MutationReplayTracker {
  begin(input: {
    actorUserId: string;
    method: string;
    routePath: string;
    params: Readonly<Record<string, string>>;
    body: unknown;
    nowMs: number;
  }): MutationReplayLease | null;
  finish(lease: MutationReplayLease | null, successful: boolean, nowMs: number): void;
}

function createMutationReplayTracker(): MutationReplayTracker {
  // Successful exact mutations remain recognizable until bounded capacity eviction,
  // not merely for one refill window; otherwise continuous legitimate traffic could
  // keep a bucket empty and lock out an old retry. In-flight duplicates are treated
  // as the same retry because business mutations in this router are key-idempotent;
  // failed first attempts are removed before they can create a lasting exemption.
  const entries = new Map<string, MutationReplayEntry>();
  let lastSweepMs = Number.NEGATIVE_INFINITY;

  const sweep = (nowMs: number): void => {
    if (nowMs - lastSweepMs < MUTATION_REPLAY_SWEEP_INTERVAL_MS) return;
    lastSweepMs = nowMs;
    for (const [key, entry] of entries) {
      if (!entry.committed && entry.expiresAtMs <= nowMs) entries.delete(key);
    }
  };

  const evictForNewEntry = (): void => {
    if (entries.size < MUTATION_REPLAY_MAX_ENTRIES) return;
    let oldestKey: string | null = null;
    let oldestExpiry = Number.POSITIVE_INFINITY;
    for (const [key, entry] of entries) {
      if (entry.expiresAtMs < oldestExpiry) {
        oldestKey = key;
        oldestExpiry = entry.expiresAtMs;
      }
    }
    if (oldestKey === null) oldestKey = entries.keys().next().value ?? null;
    if (oldestKey !== null) entries.delete(oldestKey);
  };

  return {
    begin({ actorUserId, method, routePath, params, body, nowMs }) {
      if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
      const idempotencyKey = (body as Record<string, unknown>).idempotencyKey;
      if (typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '' || idempotencyKey.length > 512) return null;
      sweep(nowMs);
      const bodyHash = sha256Hex(stableMutationJson(body));
      const scope = `${method}\0${routePath}\0${stableMutationJson(params)}`;
      const key = sha256Hex(`${actorUserId}\0${scope}\0${idempotencyKey}`);
      const existing = entries.get(key);
      if (existing !== undefined) {
        if (!existing.committed && existing.expiresAtMs <= nowMs) {
          entries.delete(key);
        } else if (existing.bodyHash === bodyHash) {
          return { key, bodyHash, replay: true, tracked: false };
        }
      }
      const current = entries.get(key);
      if (current !== undefined) return { key, bodyHash, replay: false, tracked: false };
      evictForNewEntry();
      entries.set(key, { bodyHash, committed: false, expiresAtMs: nowMs + MUTATION_RATE_LIMIT_WINDOW_MS });
      return { key, bodyHash, replay: false, tracked: true };
    },
    finish(lease, successful, nowMs) {
      if (lease === null) return;
      if (successful) {
        const existing = entries.get(lease.key);
        if (existing === undefined || existing.bodyHash === lease.bodyHash) {
          entries.set(lease.key, { bodyHash: lease.bodyHash, committed: true, expiresAtMs: Number.POSITIVE_INFINITY });
        }
        return;
      }
      const existing = entries.get(lease.key);
      if (lease.tracked && existing !== undefined && !existing.committed && existing.bodyHash === lease.bodyHash) {
        entries.delete(lease.key);
      }
    },
  };
}

/**
 * Creates the default-deny HTTP router. Authentication, effective permission
 * authorization, CSRF validation, cookie parsing, body limits, and network
 * audit context are middleware concerns here; route handlers never execute
 * before all required checks pass.
 */
export function createRouter(db: DatabaseSync, routes: readonly RouteDefinition[], options: TransportSecurityOptions = {}): Server {
  const compiledRoutes = compileRoutes(routes);
  const trustedProxyIPs = validateTrustedProxyIPs(options.trustedProxyIPs ?? []);
  const unauthenticatedAuditLimiter = createUnauthenticatedAuditLimiter();
  const mutationRateLimiter = createMutationRateLimiter();
  const mutationTargetRateLimiter = createMutationTargetRateLimiter();
  const mutationReplayTracker = createMutationReplayTracker();
  return createServer((request, response) => {
    const networkContext = networkContextForRequest(request);
    void (async () => {
      const transportDecision = evaluateTransportSecurity(request, trustedProxyIPs);
      networkContext.transport = transportDecision.transport;
      if (transportDecision.trustedProxy) networkContext.isLoopback = false;
      if (transportDecision.rejectReason !== null) {
        throw new ApiError(400, 'transport_security_rejected', transportDecision.rejectReason);
      }
      const url = new URL(request.url ?? '/', 'http://localhost');
      const method = request.method ?? '';
      const matched = matchRoute(compiledRoutes, method, url.pathname);
      if (!matched) {
        writeJson(response, 404, errorPayload(new ApiError(404, 'not_found', 'not found')), undefined, [], networkContext.transport);
        return;
      }
      const { route, params } = matched;
      enforceMutationTransportGates(db, route, request, networkContext, unauthenticatedAuditLimiter);
      const body = await readJsonBody(request, route.maxBodyBytes ?? MAX_JSON_BODY_BYTES, route.bodyTooLargeCode ?? 'request_too_large');
      const cookies = parseCookies(request);
      const sessionToken = cookies.get(SESSION_COOKIE) ?? null;
      const deviceSecret = cookies.get(DEVICE_COOKIE) ?? null;
      const isRemote = networkContext.isLoopback !== true;
      let actor: ActorContext | null = null;
      let mutationReplayLease: MutationReplayLease | null = null;

      if (route.auth === 'required') {
        if (sessionToken === null || deviceSecret === null) {
          writeBoundedUnauthenticatedAudit(db, unauthenticatedAuditLimiter, networkContext, {
            action: 'auth.authentication.required',
            objectType: 'http_route',
            objectId: route.path,
            reason: 'authentication required',
          });
          throw new ApiError(401, 'unauthenticated', 'authentication required');
        }
        try {
          actor = resolveSession(db, sessionToken, deviceSecret);
        } catch (error) {
          if (error instanceof Error && error.message === 'invalid session') {
            auditSessionRejection(db, sessionToken, deviceSecret, networkContext, unauthenticatedAuditLimiter);
          }
          throw new ApiError(401, 'unauthenticated', 'authentication required');
        }

        const credentialState = prepareCachedStatement(db, 'SELECT must_change_password FROM auth_users WHERE id = ?')
          .get(actor.userId) as { must_change_password: number } | undefined;
        const forcedCredentialChange = credentialState !== undefined && Number(credentialState.must_change_password) === 1;
        const allowedDuringForcedChange = (route.method === 'GET' && route.path === '/api/auth/me')
          || (route.method === 'POST' && route.path === '/api/auth/change-secret')
          || (route.method === 'POST' && route.path === '/api/auth/logout');
        if (forcedCredentialChange && !allowedDuringForcedChange) {
          writeBoundedAuthenticatedAuthorizationDenial(db, {
            actor,
            permissionKey: route.permission!,
            objectType: 'http_route',
            objectId: route.path,
            reason: 'password change required before other access',
            after: { permission: route.permission, method: route.method, passwordChangeRequired: true },
            networkContext,
          });
          throw new ApiError(403, 'password_change_required', 'password change required');
        }

        if (route.csrf) {
          const presented = headerValue(request.headers[CSRF_HEADER]);
          const expected = deriveCsrfToken(sessionToken);
          if (presented === null || !safeEqual(presented, expected)) {
            writeBoundedAuthenticatedAuthorizationDenial(db, {
              actor,
              permissionKey: route.permission!,
              objectType: 'http_route',
              objectId: route.path,
              reason: 'invalid csrf token',
              after: { permission: route.permission, method: route.method, csrfInvalid: true },
              networkContext,
            });
            throw new ApiError(403, 'invalid_csrf', 'invalid csrf token');
          }
        }

        const selected = route.location === undefined
          ? undefined
          : route.location({ db, request, body, params, actor: actor! });
        const selectedValues: readonly (number | null | undefined)[] = isLocationSelectorArray(selected)
          ? selected
          : [selected];
        const effectiveValues = selectedValues.length === 0 ? [undefined] : selectedValues;
        const anyAccessible = route.locationAuthorization === 'any-accessible';
        const requestedLocationIds = anyAccessible
          ? (db.prepare('SELECT id FROM locations WHERE id <> 0 ORDER BY id').all() as Array<{ id: number }>).map((row) => Number(row.id))
          : effectiveValues.map((value) => value === undefined ? actor!.locationId : value);
        const permissionCandidates = [route.permission!, ...(route.alternativePermissions ?? [])];
        let deniedAccess: ReturnType<typeof requireCapability> | null = null;
        let anyLocationAllowed = false;
        for (const locationId of requestedLocationIds) {
          let locationAllowed = false;
          let lastDenied: ReturnType<typeof requireCapability> | null = null;
          for (const permission of permissionCandidates) {
            const access = requireCapability(db, actor, permission, { locationId });
            if (access.allowed) {
              locationAllowed = true;
              break;
            }
            lastDenied = access;
          }
          if (locationAllowed) {
            anyLocationAllowed = true;
            if (anyAccessible) break;
          } else if (!anyAccessible) {
            deniedAccess = lastDenied;
            break;
          } else {
            deniedAccess = lastDenied;
          }
        }
        if (anyAccessible && anyLocationAllowed) deniedAccess = null;
        if (deniedAccess !== null) {
          writeBoundedAuthenticatedAuthorizationDenial(db, {
            actor,
            permissionKey: route.permission!,
            objectType: 'http_route',
            objectId: route.path,
            reason: deniedAccess.reason,
            after: { permission: route.permission, alternativePermissions: route.alternativePermissions ?? [], method: route.method, requestedLocationIds },
            networkContext,
          });
          throw new ApiError(403, 'forbidden', 'access denied');
        }

        const mutationClass = route.method === 'GET' ? null : mutationPermissionClass(route.permission!);
        if (mutationClass !== null) {
          const nowMs = Date.now();
          mutationReplayLease = mutationReplayTracker.begin({
            actorUserId: actor!.userId,
            method: route.method,
            routePath: route.path,
            params,
            body,
            nowMs,
          });
          if (mutationReplayLease?.replay !== true) {
            const userDecision = mutationRateLimiter.consume(actor!.userId, mutationClass, nowMs);
            if (!userDecision.allowed) {
              mutationReplayTracker.finish(mutationReplayLease, false, nowMs);
              throw new ApiError(429, 'mutation_rate_limited', 'mutation rate limit exceeded', {
                retryAfterSeconds: userDecision.retryAfterSeconds,
              });
            }
            const targetDecision = mutationTargetRateLimiter.consume(mutationTargetKeys(route.method, route.path, params, body), nowMs);
            if (!targetDecision.allowed) {
              mutationReplayTracker.finish(mutationReplayLease, false, nowMs);
              throw new ApiError(429, 'mutation_rate_limited', 'mutation rate limit exceeded', {
                retryAfterSeconds: targetDecision.retryAfterSeconds,
              });
            }
          }
        }
      }

      let result: ReturnType<typeof normalizeHandlerResult>;
      try {
        result = normalizeHandlerResult(await route.handler({
          db,
          request,
          body,
          params: Object.freeze(params),
          cookies,
          actor,
          networkContext,
          isRemote,
          sessionToken,
          deviceSecret,
        }));
      } catch (error) {
        mutationReplayTracker.finish(mutationReplayLease, false, Date.now());
        throw error;
      }
      mutationReplayTracker.finish(mutationReplayLease, result.status >= 200 && result.status < 300, Date.now());
      const serializedCookies = (result.cookies ?? []).map((cookie) => serializeCookie(cookie, networkContext.transport));
      if (result.binaryBody !== undefined) writeBinary(response, result.status, result.binaryBody, result.headers, serializedCookies, networkContext.transport);
      else writeJson(response, result.status, result.body, result.headers, serializedCookies, networkContext.transport);
    })().catch((error) => {
      sendError(response, error, networkContext.transport);
    });
  });
}
