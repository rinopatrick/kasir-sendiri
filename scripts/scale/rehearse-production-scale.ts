import { request } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { createServer } from '../../src/server/http.ts';
import { deriveCsrfToken } from '../../src/server/router.ts';
import { decideApproval, requestApproval } from '../../src/identity/approvals.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { createEd25519Signer } from '../../src/backup/signing.ts';
import { assertLocalWorkingPath } from '../../src/lib/local-paths.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import { buildItemSkuLookup, findItemByScan } from '../../src/client/screens/kasir-model.ts';
import { ensureScaleLocations, seedProductionScale, PRODUCTION_SCALE_PROFILE, type ScaleSeedProfile, type ScaleSeedResult } from './seed-production-scale.ts';

export interface RehearsalThresholds {
  benchmarks: Record<string, number>;
  memoryRssGrowthBytes: number;
  backupDurationMs: number;
}

// Calibrated from the first full-scale measurement (100k sales, 524k journal
// lines, 280 MB database): bootstrap p50 577ms, piutang p50 128ms, kartu-stok
// p50 11ms, trial-balance p50 13.1s/max 14.4s, income-statement p50 7.0s/max
// 7.5s, backup 3.7s, RSS delta 13.6 MB. Thresholds are measured actual +50-300%
// headroom so the suite catches order-of-magnitude regressions, not machine noise.
export const REHEARSAL_THRESHOLDS: RehearsalThresholds = Object.freeze({
  benchmarks: Object.freeze({
    'kasir-scan-search': 10,
    'kasir-bootstrap-catalog': 1_500,
    'piutang-open-items': 400,
    'kartu-stok': 50,
    'report-trial-balance': 20_000,
    'report-income-statement': 11_000,
  }),
  memoryRssGrowthBytes: 128 * 1024 * 1024,
  backupDurationMs: 30_000,
});

export interface BenchmarkMeasurement {
  name: string;
  path: string;
  iterations: number;
  ms: { min: number; p50: number; p95: number; max: number; mean: number };
  rowsOrBytes: number;
  thresholdMs: number;
  withinThreshold: boolean;
}

export interface WriteOperationMeasurement {
  name: string;
  method: string;
  path: string;
  operations: number;
  successes: number;
  expectedRejections: number;
  durationMs: number;
  ms: { min: number; p50: number; p95: number; max: number; mean: number };
  details: Record<string, string | number | boolean | null>;
}

export interface ScaleRehearsalReport {
  generatedAt: string;
  profile: ScaleSeedProfile;
  seed: ScaleSeedResult;
  databaseBytes: number;
  benchmarks: BenchmarkMeasurement[];
  writeOperations: WriteOperationMeasurement[];
  backup: {
    durationMs: number;
    bytes: number;
    sha256: string;
    backupId: string;
    formatVersion: number;
    verifyDurationMs: number | null;
    verificationResult: string | null;
    drillDurationMs: number | null;
    drillResult: string | null;
    withinThreshold: boolean;
    thresholdMs: number;
  };
  memory: {
    rounds: number;
    samples: Array<{ round: number; rssBytes: number }>;
    rssDeltaMaxBytes: number;
    rssDeltaLastBytes: number;
    thresholdBytes: number;
    withinThreshold: boolean;
  };
  thresholds: RehearsalThresholds;
  verifyNotes: string[];
}

export interface ScaleRehearsalOptions {
  profile?: ScaleSeedProfile;
  artifactRoot: string;
  benchmarkIterations?: number;
  memoryRounds?: number;
  backupDrill?: boolean;
  writeRehearsal?: boolean;
  thresholds?: RehearsalThresholds;
}

function percentile(sorted: number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1));
  return sorted[index];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

interface HttpResult {
  status: number;
  text: string;
  durationMs: number;
}

function timedCall(port: number, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const started = performance.now();
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers },
    }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text, durationMs: performance.now() - started }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function sampleStats(samples: readonly number[]): { min: number; p50: number; p95: number; max: number; mean: number } {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    min: round(sorted[0] ?? 0),
    p50: round(percentile(sorted, 0.5)),
    p95: round(percentile(sorted, 0.95)),
    max: round(sorted[sorted.length - 1] ?? 0),
    mean: round(samples.length === 0 ? 0 : samples.reduce((sum, sample) => sum + sample, 0) / samples.length),
  };
}

function writeOperationMeasurement(
  name: string,
  method: string,
  path: string,
  results: readonly HttpResult[],
  wallDurationMs: number,
  details: Record<string, string | number | boolean | null>,
): WriteOperationMeasurement {
  const successes = results.filter((result) => result.status >= 200 && result.status < 300).length;
  return {
    name,
    method,
    path,
    operations: results.length,
    successes,
    expectedRejections: results.length - successes,
    durationMs: round(wallDurationMs),
    ms: sampleStats(results.map((result) => result.durationMs)),
    details: {
      status: results[0]?.status ?? 0,
      ...details,
    },
  };
}

function parseJsonObject(text: string): Record<string, unknown> {
  return JSON.parse(text) as Record<string, unknown>;
}

function assertHttpStatus(result: HttpResult, expected: number, label: string): void {
  if (result.status !== expected) throw new Error(`${label} failed ${result.status}: ${result.text.slice(0, 300)}`);
}

function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function scaleReviewerFixture(db: DatabaseSync): { actor: ActorContext; headers: Record<string, string> } {
  const role = db.prepare("SELECT id FROM auth_roles WHERE key = 'owner'").get() as { id: string } | undefined;
  if (role === undefined) throw new Error('owner role missing for scale opname reviewer');
  const userId = 'usr_scale_opname_reviewer';
  const deviceId = 'dev_scale_opname_reviewer';
  const sessionId = 'ses_scale_opname_reviewer';
  const sessionToken = randomBytes(32).toString('base64url');
  const deviceSecret = randomBytes(32).toString('base64url');
  db.prepare("INSERT INTO auth_users(id, username, display_name, status, password_verifier, location_scope_mode, auth_version) VALUES (?, ?, ?, 'active', 'scale-reviewer-verifier', 'all', 1)")
    .run(userId, 'scale-opname-reviewer', 'Scale Opname Reviewer');
  db.prepare('INSERT INTO auth_user_roles(user_id, role_id, assigned_by) VALUES (?, ?, ?)').run(userId, role.id, userId);
  db.prepare("INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by) VALUES (?, ?, 'backoffice', 1, 'active', ?, ?)")
    .run(deviceId, 'Scale opname reviewer device', sha256Text(deviceSecret), userId);
  db.prepare("INSERT INTO auth_sessions(id, user_id, device_id, token_hash, csrf_hash, auth_version, is_remote, credential_kind, expires_at, idle_expires_at) VALUES (?, ?, ?, ?, ?, 1, 0, 'password', '2099-01-01T00:00:00.000Z', '2099-01-01T00:30:00.000Z')")
    .run(sessionId, userId, deviceId, sha256Text(sessionToken), sha256Text(deriveCsrfToken(sessionToken)));
  return {
    actor: {
      userId,
      username: 'scale-opname-reviewer',
      displayName: 'Scale Opname Reviewer',
      sessionId,
      deviceId,
      deviceType: 'backoffice',
      locationId: 1,
      roles: ['owner'],
      isRemote: false,
      authVersion: 1,
      credentialKind: 'password',
    },
    headers: {
      cookie: `ks_session=${sessionToken}; ks_device=${deviceSecret}`,
      'x-csrf-token': deriveCsrfToken(sessionToken),
    },
  };
}

function formatScaledQuantity(units: bigint): string {
  const whole = units / 1_000_000n;
  const fraction = units % 1_000_000n;
  if (fraction === 0n) return whole.toString();
  return `${whole}.${fraction.toString().padStart(6, '0')}`.replace(/0+$/, '');
}

function countRows(db: DatabaseSync, table: string): number {
  return Number((db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get() as { count: number }).count);
}

function bigIntish(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
  throw new TypeError(`expected integer-compatible value, got ${String(value)}`);
}

async function benchmarkEndpoint(
  port: number,
  headers: Record<string, string>,
  name: string,
  path: string,
  iterations: number,
  thresholdMs: number,
  rowsOrBytesOf: (json: unknown, bytes: number) => number,
): Promise<BenchmarkMeasurement> {
  const warm = await timedCall(port, 'GET', path, headers);
  if (warm.status !== 200) throw new Error(`benchmark ${name} warmup failed ${warm.status}: ${warm.text.slice(0, 300)}`);
  const samples: number[] = [];
  let rowsOrBytes = 0;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const result = await timedCall(port, 'GET', path, headers);
    if (result.status !== 200) throw new Error(`benchmark ${name} failed ${result.status}: ${result.text.slice(0, 300)}`);
    samples.push(result.durationMs);
    rowsOrBytes = rowsOrBytesOf(JSON.parse(result.text), Buffer.byteLength(result.text));
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const p50 = percentile(sorted, 0.5);
  return {
    name,
    path,
    iterations,
    ms: {
      min: round(sorted[0]),
      p50: round(p50),
      p95: round(percentile(sorted, 0.95)),
      max: round(sorted[sorted.length - 1]),
      mean: round(samples.reduce((sum, sample) => sum + sample, 0) / samples.length),
    },
    rowsOrBytes,
    thresholdMs,
    withinThreshold: p50 <= thresholdMs,
  };
}

async function benchmarkKasirScanSearch(
  port: number,
  headers: Record<string, string>,
  iterations: number,
  thresholdMs: number,
): Promise<BenchmarkMeasurement> {
  const warm = await timedCall(port, 'GET', '/api/bootstrap', headers);
  if (warm.status !== 200) throw new Error(`benchmark kasir-scan-search bootstrap failed ${warm.status}: ${warm.text.slice(0, 300)}`);
  const rawItems = parseJsonObject(warm.text).items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) throw new Error('benchmark kasir-scan-search requires bootstrap items');
  const items = rawItems as Parameters<typeof buildItemSkuLookup>[0];
  const scanNeedle = 'SKU-NOT-PRESENT';
  const lookupsPerSample = 10_000;
  const samples: number[] = [];
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const started = performance.now();
    const lookup = buildItemSkuLookup(items);
    for (let index = 0; index < lookupsPerSample; index += 1) findItemByScan(lookup, scanNeedle);
    samples.push(performance.now() - started);
  }
  return {
    name: 'kasir-scan-search',
    path: 'client:kasir-scan-search',
    iterations,
    ms: sampleStats(samples),
    rowsOrBytes: items.length,
    thresholdMs,
    withinThreshold: percentile([...samples].sort((a, b) => a - b), 0.5) <= thresholdMs,
  };
}

export async function runScaleRehearsal(options: ScaleRehearsalOptions): Promise<ScaleRehearsalReport> {
  const profile = options.profile ?? PRODUCTION_SCALE_PROFILE;
  const thresholds = options.thresholds ?? REHEARSAL_THRESHOLDS;
  const iterations = options.benchmarkIterations ?? 5;
  const memoryRounds = options.memoryRounds ?? 12;
  const backupDrill = options.backupDrill ?? true;
  const writeRehearsal = options.writeRehearsal ?? true;
  const artifactRoot = assertLocalWorkingPath(options.artifactRoot, { noun: 'scale rehearsal artifact' });
  mkdirSync(artifactRoot, { recursive: true });
  const backupRoot = join(artifactRoot, 'backups');
  process.env.KASIR_BACKUP_ROOT = backupRoot;
  process.env.KASIR_BACKUP_SCRATCH_ROOT = join(artifactRoot, 'drill-scratch');

  const databasePath = join(artifactRoot, 'scale-rehearsal.sqlite');
  const db = new DatabaseSync(databasePath);
  let server: Server | null = null;
  try {
    applyMigrations(db);
    ensureScaleLocations(db);
    const owner = bootstrapOwner(db, {
      username: 'owner',
      displayName: 'Owner',
      password: 'scale rehearsal password',
      deviceName: 'scale rehearsal device',
      locationId: 1,
    });
    const seed = seedProductionScale(db, {
      actorUserId: owner.userId,
      actorSessionId: owner.session.sessionId,
      actorDeviceId: owner.deviceId,
      profile,
    });

    const backupActor: ActorContext = {
      userId: owner.userId,
      username: 'owner',
      displayName: 'Owner',
      sessionId: owner.session.sessionId,
      deviceId: owner.deviceId,
      deviceType: 'backoffice',
      locationId: 1,
      roles: ['owner'],
      isRemote: false,
      authVersion: 1,
      credentialKind: 'password',
    };
    const recoveryKeys = generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const signingKeys = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    registerBackupPublicKey(db, backupActor, {
      keyKind: 'recovery',
      publicKeyPem: recoveryKeys.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G4',
      custodyCopies: [
        {
          copyLabel: 'scale-owner-safe-usb-a',
          storageClass: 'offline_usb',
          custodianLabel: 'owner',
          separationAssertion: 'Scale rehearsal attestation: owner safe copy is physically separated from the rehearsal machine.',
        },
        {
          copyLabel: 'scale-shop-lockbox-usb-b',
          storageClass: 'offline_usb',
          custodianLabel: 'shop-lockbox',
          separationAssertion: 'Scale rehearsal attestation: shop lockbox copy is physically separated from the owner safe copy.',
        },
      ],
    });
    const signingEpoch = registerBackupPublicKey(db, backupActor, {
      keyKind: 'signing',
      publicKeyPem: signingKeys.publicKey,
      ownerDecisionRef: 'ADR-0019-BR-G18',
    });
    const catalogDir = join(artifactRoot, 'catalog');
    mkdirSync(catalogDir, { recursive: true });
    const catalogPath = join(catalogDir, 'backup-catalog.jsonl');
    configureBackupCatalog(db, backupActor, {
      catalogPath,
      ownerControlled: true,
      writeProtected: true,
      offsiteOrSeparated: true,
      ownerDecisionRef: 'ADR-0019-BR-G18',
      ownerApproval: true,
    });
    const signer = createEd25519Signer({ privateKeyPem: signingKeys.privateKey, keyEpochId: signingEpoch.id });

    server = createServer(db, {
      backupOperator: {
        signer,
        ownerRecoveryPrivateKeyPem: recoveryKeys.privateKey,
      },
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const csrf = (owner.session as unknown as { csrfToken?: string }).csrfToken ?? '';
    const headers: Record<string, string> = {
      cookie: `ks_session=${owner.session.sessionToken}; ks_device=${owner.deviceSecret}`,
      'x-csrf-token': csrf,
    };

    const endDate = seedEndDate(profile);
    const benchmarks: BenchmarkMeasurement[] = [];
    benchmarks.push(await benchmarkKasirScanSearch(
      port, headers, iterations, thresholds.benchmarks['kasir-scan-search'] ?? Number.POSITIVE_INFINITY,
    ));
    benchmarks.push(await benchmarkEndpoint(
      port, headers, 'kasir-bootstrap-catalog', '/api/bootstrap', iterations, thresholds.benchmarks['kasir-bootstrap-catalog'] ?? Number.POSITIVE_INFINITY,
      (json) => Array.isArray((json as { items?: unknown[] }).items) ? (json as { items: unknown[] }).items.length : 0,
    ));
    benchmarks.push(await benchmarkEndpoint(
      port, headers, 'piutang-open-items', `/api/piutang/open-items?asOfDate=${endDate}`, iterations, thresholds.benchmarks['piutang-open-items'] ?? Number.POSITIVE_INFINITY,
      (json) => Array.isArray((json as { items?: unknown[] }).items) ? (json as { items: unknown[] }).items.length : 0,
    ));
    benchmarks.push(await benchmarkEndpoint(
      port, headers, 'kartu-stok', `/api/items/${seed.ids.benchmarkItemId}/movements?view=kartu-stok`, iterations, thresholds.benchmarks['kartu-stok'] ?? Number.POSITIVE_INFINITY,
      (json, bytes) => bytes,
    ));
    benchmarks.push(await benchmarkEndpoint(
      port, headers, 'report-trial-balance', `/api/accounting/trial-balance?asOf=${endDate}`, iterations, thresholds.benchmarks['report-trial-balance'] ?? Number.POSITIVE_INFINITY,
      (json, bytes) => bytes,
    ));
    benchmarks.push(await benchmarkEndpoint(
      port, headers, 'report-income-statement', `/api/accounting/income-statement?from=${profile.startDate}&to=${endDate}`, iterations, thresholds.benchmarks['report-income-statement'] ?? Number.POSITIVE_INFINITY,
      (json, bytes) => bytes,
    ));

    const memorySamples: Array<{ round: number; rssBytes: number }> = [];
    for (let roundIndex = 0; roundIndex < memoryRounds; roundIndex += 1) {
      await timedCall(port, 'GET', `/api/items/${seed.ids.benchmarkItemId}/movements?view=kartu-stok`, headers);
      await timedCall(port, 'GET', `/api/piutang/open-items?asOfDate=${endDate}`, headers);
      memorySamples.push({ round: roundIndex + 1, rssBytes: process.memoryUsage().rss });
    }
    const rssValues = memorySamples.map((sample) => sample.rssBytes);
    const rssDeltaMax = Math.max(...rssValues) - rssValues[0];
    const rssDeltaLast = rssValues[rssValues.length - 1] - rssValues[0];

    const writeOperations: WriteOperationMeasurement[] = [];
    if (writeRehearsal) {
      const writePrefix = `scale-write:${profile.seed}`;
      const stockItem = db.prepare(`
        SELECT i.id AS item_id, i.price AS price, s.qty_scaled AS qty_scaled
        FROM movement_stock_exact s
        JOIN items i ON i.id = s.item_id
        WHERE s.location_id = 1 AND s.qty_scaled >= 2000000
        ORDER BY i.id
        LIMIT 1
      `).get() as { item_id: number; price: number; qty_scaled: number | bigint } | undefined;
      if (stockItem === undefined) throw new Error('write rehearsal requires a seeded item with at least two units at location 1');
      const writeItemId = Number(stockItem.item_id);
      const writePriceMinor = BigInt(stockItem.price) * 100n;

      let writeWallStart = performance.now();
      const drawerOpenBody = {
        locationId: 1,
        openingFloatMinor: '10000000',
        idempotencyKey: `${writePrefix}:drawer-open`,
      };
      const drawerOpen = await timedCall(port, 'POST', '/api/drawer/open', headers, drawerOpenBody);
      writeOperations.push(writeOperationMeasurement('drawer-open-exact', 'POST', '/api/drawer/open', [drawerOpen], performance.now() - writeWallStart, {
        sessionId: typeof parseJsonObject(drawerOpen.text).sessionId === 'number' ? Number(parseJsonObject(drawerOpen.text).sessionId) : null,
      }));
      assertHttpStatus(drawerOpen, 201, 'exact drawer open write rehearsal');
      const writeSessionId = Number(parseJsonObject(drawerOpen.text).sessionId);

      const exactCashSaleBody = {
        locationId: 1,
        cashSessionId: writeSessionId,
        idempotencyKey: `${writePrefix}:sale-cash`,
        lines: [{ itemId: writeItemId, qtyExact: '1', unitPriceMinor: writePriceMinor.toString() }],
        payments: [{ channelCode: 'cash', amountMinor: writePriceMinor.toString() }],
      };
      writeWallStart = performance.now();
      const exactCashSale = await timedCall(port, 'POST', '/api/sales', headers, exactCashSaleBody);
      const exactCashSaleJson = parseJsonObject(exactCashSale.text);
      writeOperations.push(writeOperationMeasurement('sale-exact-cash', 'POST', '/api/sales', [exactCashSale], performance.now() - writeWallStart, {
        refId: typeof exactCashSaleJson.refId === 'string' ? exactCashSaleJson.refId : null,
        exactStatus: typeof exactCashSaleJson.exactStatus === 'string' ? exactCashSaleJson.exactStatus : null,
      }));
      assertHttpStatus(exactCashSale, 201, 'exact cash sale write rehearsal');

      const mixedCashMinor = writePriceMinor / 2n;
      const mixedCreditMinor = writePriceMinor - mixedCashMinor;
      const exactMixedSaleBody = {
        locationId: 1,
        cashSessionId: writeSessionId,
        idempotencyKey: `${writePrefix}:sale-mixed-credit`,
        lines: [{ itemId: writeItemId, qtyExact: '1', unitPriceMinor: writePriceMinor.toString() }],
        payments: [
          { channelCode: 'cash', amountMinor: mixedCashMinor.toString() },
          { channelCode: 'customer_credit', amountMinor: mixedCreditMinor.toString() },
        ],
        credit: { customerId: seed.ids.benchmarkCustomerId },
      };
      writeWallStart = performance.now();
      const exactMixedSale = await timedCall(port, 'POST', '/api/sales', headers, exactMixedSaleBody);
      const exactMixedSaleJson = parseJsonObject(exactMixedSale.text);
      writeOperations.push(writeOperationMeasurement('sale-exact-mixed-credit', 'POST', '/api/sales', [exactMixedSale], performance.now() - writeWallStart, {
        refId: typeof exactMixedSaleJson.refId === 'string' ? exactMixedSaleJson.refId : null,
        receivableDocumentId: typeof exactMixedSaleJson.receivableDocumentId === 'string' ? exactMixedSaleJson.receivableDocumentId : null,
        totalFinancedMinor: typeof exactMixedSaleJson.totalFinancedMinor === 'string' ? exactMixedSaleJson.totalFinancedMinor : null,
      }));
      assertHttpStatus(exactMixedSale, 201, 'exact mixed cash/credit sale write rehearsal');

      writeWallStart = performance.now();
      const exactMixedReplay = await timedCall(port, 'POST', '/api/sales', headers, exactMixedSaleBody);
      const exactMixedReplayJson = parseJsonObject(exactMixedReplay.text);
      writeOperations.push(writeOperationMeasurement('sale-idempotent-replay', 'POST', '/api/sales', [exactMixedReplay], performance.now() - writeWallStart, {
        refId: typeof exactMixedReplayJson.refId === 'string' ? exactMixedReplayJson.refId : null,
        sameRefId: exactMixedReplayJson.refId === exactMixedSaleJson.refId,
        sameReceivableDocumentId: exactMixedReplayJson.receivableDocumentId === exactMixedSaleJson.receivableDocumentId,
      }));
      assertHttpStatus(exactMixedReplay, 201, 'exact sale idempotent replay rehearsal');

      const salesBeforeConflict = countRows(db, 'sale_documents');
      const conflictBody = {
        ...exactMixedSaleBody,
        payments: [
          { channelCode: 'cash', amountMinor: (mixedCashMinor + 1n).toString() },
          { channelCode: 'customer_credit', amountMinor: mixedCreditMinor.toString() },
        ],
      };
      writeWallStart = performance.now();
      const exactMixedConflict = await timedCall(port, 'POST', '/api/sales', headers, conflictBody);
      const salesAfterConflict = countRows(db, 'sale_documents');
      writeOperations.push(writeOperationMeasurement('sale-idempotency-conflict', 'POST', '/api/sales', [exactMixedConflict], performance.now() - writeWallStart, {
        noPartialWrite: salesAfterConflict === salesBeforeConflict,
        saleRowsBefore: salesBeforeConflict,
        saleRowsAfter: salesAfterConflict,
      }));
      assertHttpStatus(exactMixedConflict, 409, 'exact sale idempotency conflict rehearsal');

      const openItemsResponse = await timedCall(port, 'GET', `/api/piutang/open-items?asOfDate=${endDate}`, headers);
      assertHttpStatus(openItemsResponse, 200, 'open receivable lookup for write rehearsal');
      const openItemsValue = parseJsonObject(openItemsResponse.text).items;
      if (!Array.isArray(openItemsValue) || openItemsValue.length === 0) throw new Error('write rehearsal requires at least one open receivable');
      const openItem = (openItemsValue as Array<Record<string, unknown>>).find((item) => Number(item.originLocationId) === 1) ?? (openItemsValue as Array<Record<string, unknown>>)[0];
      const outstandingMinor = bigIntish(openItem.outstandingAmountMinor);
      const paymentMinor = outstandingMinor < 100000n ? outstandingMinor : 100000n;
      if (paymentMinor <= 0n) throw new Error('write rehearsal open receivable has no positive outstanding amount');
      const receivablePaymentBody = {
        customerId: String(openItem.customerId),
        collectionContext: 'backoffice',
        locationId: 1,
        deviceId: owner.deviceId,
        cashSessionId: null,
        receivedAt: new Date().toISOString().slice(0, 10),
        tenders: [{ channelCode: 'qris', grossMinor: paymentMinor.toString(), changeMinor: '0', bankId: 1, settlementReference: `${writePrefix}:receivable-payment` }],
        allocations: [{ receivableId: String(openItem.invoiceId), amountMinor: paymentMinor.toString() }],
        idempotencyKey: `${writePrefix}:receivable-payment`,
      };
      writeWallStart = performance.now();
      const receivablePayment = await timedCall(port, 'POST', '/api/piutang/payments', headers, receivablePaymentBody);
      const receivablePaymentJson = parseJsonObject(receivablePayment.text);
      writeOperations.push(writeOperationMeasurement('receivable-payment-exact-backoffice', 'POST', '/api/piutang/payments', [receivablePayment], performance.now() - writeWallStart, {
        paymentId: typeof receivablePaymentJson.paymentId === 'string' ? receivablePaymentJson.paymentId : null,
        invoiceId: String(openItem.invoiceId),
        amountMinor: paymentMinor.toString(),
      }));
      assertHttpStatus(receivablePayment, 201, 'exact receivable payment write rehearsal');

      const transferItems = db.prepare(`
        SELECT item_id AS itemId
        FROM movement_stock_exact
        WHERE location_id = 1 AND qty_scaled >= 2000000
        ORDER BY item_id
        LIMIT 4
      `).all() as Array<{ itemId: number }>;
      if (transferItems.length < 4) throw new Error('write rehearsal requires four seeded items with transferable stock');
      const movementsBeforeTransfers = countRows(db, 'movements');
      writeWallStart = performance.now();
      const transferResults = await Promise.all(transferItems.map((item, index) => timedCall(port, 'POST', '/api/transfers', headers, {
        itemId: Number(item.itemId),
        fromLoc: 1,
        toLoc: 2,
        qtyExact: '1',
        idempotencyKey: `${writePrefix}:transfer:${index}`,
        note: 'scale concurrent transfer rehearsal',
      })));
      const transferWallMs = performance.now() - writeWallStart;
      const movementsAfterTransfers = countRows(db, 'movements');
      const transferSuccesses = transferResults.filter((result) => result.status === 201).length;
      writeOperations.push(writeOperationMeasurement('transfer-concurrent-batch', 'POST', '/api/transfers', transferResults, transferWallMs, {
        concurrentSuccesses: transferSuccesses,
        movementRowsDelta: movementsAfterTransfers - movementsBeforeTransfers,
      }));
      if (transferSuccesses !== transferResults.length) throw new Error(`concurrent transfer rehearsal failed: ${transferResults.map((result) => `${result.status}:${result.text.slice(0, 80)}`).join('; ')}`);
      if (movementsAfterTransfers - movementsBeforeTransfers !== transferResults.length * 2) throw new Error('concurrent transfer rehearsal did not write exactly one movement pair per transfer');

      const reviewerFixture = scaleReviewerFixture(db);
      const opnameStock = db.prepare(`
        SELECT s.item_id AS itemId, s.qty_scaled AS qtyScaled
        FROM movement_stock_exact s
        JOIN items i ON i.id = s.item_id
        WHERE s.location_id = 1 AND s.qty_scaled >= 5000000 AND i.unit = 'pcs'
        ORDER BY s.item_id
        LIMIT 1
      `).get() as { itemId: number; qtyScaled: number | bigint } | undefined;
      if (opnameStock === undefined) throw new Error('write rehearsal requires a pcs item with stock for opname posting');
      const opnameCountedQty = formatScaledQuantity(bigIntish(opnameStock.qtyScaled) - 1_000_000n);
      const adjustmentsBeforeOpname = countRows(db, 'inventory_adjustments');
      const opnameResults: HttpResult[] = [];
      writeWallStart = performance.now();
      const opnameCreate = await timedCall(port, 'POST', '/api/opname/sessions', headers, {
        locationId: 1,
        countMode: 'blind',
        itemIds: [Number(opnameStock.itemId)],
        idempotencyKey: `${writePrefix}:opname:create`,
      });
      opnameResults.push(opnameCreate);
      assertHttpStatus(opnameCreate, 201, 'opname create write rehearsal');
      const opnameCreateJson = parseJsonObject(opnameCreate.text);
      const opnameSessionId = String(opnameCreateJson.sessionId);
      const opnameActivate = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/activate`, headers, {
        expectedSessionVersion: Number(opnameCreateJson.version),
      });
      opnameResults.push(opnameActivate);
      assertHttpStatus(opnameActivate, 200, 'opname activate write rehearsal');
      const opnameActiveJson = parseJsonObject(opnameActivate.text);
      const opnameLines = opnameActiveJson.lines as Array<Record<string, unknown>>;
      const opnameLineId = String(opnameLines[0].id);
      const opnameCount = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/counts`, headers, {
        lineId: opnameLineId,
        countedQty: opnameCountedQty,
        note: 'scale physical count',
        idempotencyKey: `${writePrefix}:opname:count`,
        expectedSessionVersion: Number(opnameActiveJson.version),
      });
      opnameResults.push(opnameCount);
      assertHttpStatus(opnameCount, 201, 'opname count write rehearsal');
      const opnameSubmit = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/submit-review`, headers, {
        expectedSessionVersion: Number(opnameActiveJson.version),
      });
      opnameResults.push(opnameSubmit);
      assertHttpStatus(opnameSubmit, 200, 'opname submit review write rehearsal');
      const opnameSubmitJson = parseJsonObject(opnameSubmit.text);
      const opnameDecision = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/lines/${encodeURIComponent(opnameLineId)}/decision`, reviewerFixture.headers, {
        decision: 'accept',
        expectedSessionVersion: Number(opnameSubmitJson.version),
      });
      opnameResults.push(opnameDecision);
      assertHttpStatus(opnameDecision, 200, 'opname review decision write rehearsal');
      const opnameDecisionJson = parseJsonObject(opnameDecision.text);
      const opnameApproveReview = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/approve-review`, reviewerFixture.headers, {
        expectedSessionVersion: Number(opnameDecisionJson.version),
      });
      opnameResults.push(opnameApproveReview);
      assertHttpStatus(opnameApproveReview, 200, 'opname approve review write rehearsal');
      const opnameApprovedJson = parseJsonObject(opnameApproveReview.text);
      const opnamePostBody = {
        expectedSessionVersion: Number(opnameApprovedJson.version),
        idempotencyKey: `${writePrefix}:opname:post`,
        reason: 'posting opname scale rehearsal',
      };
      const opnameApprovalRequired = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/post`, headers, opnamePostBody);
      opnameResults.push(opnameApprovalRequired);
      assertHttpStatus(opnameApprovalRequired, 409, 'opname approval-required checkpoint rehearsal');
      const approvalRequestPayload = (parseJsonObject(opnameApprovalRequired.text).approvalRequest as Record<string, unknown>).payload as Record<string, unknown>;
      const opnameApproval = requestApproval(db, backupActor, {
        actionType: 'inventory.opname.post',
        payload: approvalRequestPayload,
        reason: opnamePostBody.reason,
      });
      const opnameApprovalDecision = decideApproval(db, reviewerFixture.actor, opnameApproval.id, 'approve', 'setuju posting opname scale rehearsal');
      const opnamePost = await timedCall(port, 'POST', `/api/opname/sessions/${encodeURIComponent(opnameSessionId)}/post`, headers, {
        ...opnamePostBody,
        approval: { approvalId: opnameApproval.id, code: opnameApprovalDecision.code },
      });
      opnameResults.push(opnamePost);
      assertHttpStatus(opnamePost, 201, 'opname approval-backed posting write rehearsal');
      const opnamePostJson = parseJsonObject(opnamePost.text);
      const adjustmentsAfterOpname = countRows(db, 'inventory_adjustments');
      writeOperations.push(writeOperationMeasurement('opname-approval-backed-posting', 'POST', '/api/opname/sessions/*', opnameResults, performance.now() - writeWallStart, {
        sessionId: opnameSessionId,
        approvalRequired: parseJsonObject(opnameApprovalRequired.text).code === 'approval_required',
        approvalId: opnameApproval.id,
        posted: opnamePostJson.status === 'posted',
        adjustmentRowsDelta: adjustmentsAfterOpname - adjustmentsBeforeOpname,
        countedQty: opnameCountedQty,
      }));
      if (adjustmentsAfterOpname - adjustmentsBeforeOpname !== 1) throw new Error('opname posting rehearsal did not write exactly one inventory adjustment');

      const expectedCountedMinor = 10_000_000n + writePriceMinor + mixedCashMinor;
      writeWallStart = performance.now();
      const drawerClose = await timedCall(port, 'POST', '/api/drawer/close', headers, {
        sessionId: writeSessionId,
        countedCashMinor: expectedCountedMinor.toString(),
        idempotencyKey: `${writePrefix}:drawer-close`,
        note: 'scale write rehearsal close',
      });
      writeOperations.push(writeOperationMeasurement('drawer-close-exact', 'POST', '/api/drawer/close', [drawerClose], performance.now() - writeWallStart, {
        sessionId: writeSessionId,
        expectedCountedMinor: expectedCountedMinor.toString(),
      }));
      assertHttpStatus(drawerClose, 201, 'exact drawer close write rehearsal');

    }

    const backupStart = performance.now();
    const backupResponse = await timedCall(port, 'POST', '/api/backups', headers, {});
    const backupDurationMs = round(performance.now() - backupStart);
    if (backupResponse.status !== 201) throw new Error(`backup creation failed ${backupResponse.status}: ${backupResponse.text.slice(0, 300)}`);
    const backupBody = JSON.parse(backupResponse.text) as { backup: { id: string; snapshotBytes: number; snapshotSha256: string; manifestJson: string } };
    const backupManifest = JSON.parse(backupBody.backup.manifestJson) as { formatVersion?: number };
    const verifyStart = performance.now();
    const verifyResponse = await timedCall(port, 'POST', `/api/backups/${encodeURIComponent(backupBody.backup.id)}/verify`, headers, {});
    const verifyDurationMs = round(performance.now() - verifyStart);
    if (verifyResponse.status !== 200) throw new Error(`protected backup verification failed ${verifyResponse.status}: ${verifyResponse.text.slice(0, 300)}`);
    const verificationResult = String((JSON.parse(verifyResponse.text) as { verification?: { result?: string } }).verification?.result ?? 'unknown');
    if (verificationResult !== 'pass') throw new Error(`protected backup verification did not pass: ${verificationResult}`);
    let drillDurationMs: number | null = null;
    let drillResult: string | null = null;
    if (backupDrill) {
      const drillStart = performance.now();
      const drillResponse = await timedCall(port, 'POST', `/api/backups/${encodeURIComponent(backupBody.backup.id)}/drill`, headers, {});
      drillDurationMs = round(performance.now() - drillStart);
      if (drillResponse.status !== 200) throw new Error(`protected backup drill failed ${drillResponse.status}: ${drillResponse.text.slice(0, 300)}`);
      drillResult = String((JSON.parse(drillResponse.text) as { verification?: { status?: string } }).verification?.status ?? 'unknown');
      if (drillResult !== 'pass') throw new Error(`protected backup drill did not pass: ${drillResult}`);
    }

    const databaseBytes = dbFileBytes(databasePath);
    const report: ScaleRehearsalReport = {
      generatedAt: new Date().toISOString(),
      profile,
      seed,
      databaseBytes,
      benchmarks,
      writeOperations,
      backup: {
        durationMs: backupDurationMs,
        bytes: backupBody.backup.snapshotBytes,
        sha256: backupBody.backup.snapshotSha256,
        backupId: backupBody.backup.id,
        formatVersion: Number(backupManifest.formatVersion ?? 0),
        verifyDurationMs,
        verificationResult,
        drillDurationMs,
        drillResult,
        withinThreshold: backupDurationMs <= thresholds.backupDurationMs,
        thresholdMs: thresholds.backupDurationMs,
      },
      memory: {
        rounds: memoryRounds,
        samples: memorySamples,
        rssDeltaMaxBytes: rssDeltaMax,
        rssDeltaLastBytes: rssDeltaLast,
        thresholdBytes: thresholds.memoryRssGrowthBytes,
        withinThreshold: rssDeltaMax <= thresholds.memoryRssGrowthBytes,
      },
      thresholds,
      verifyNotes: [
        'scale tests live outside tests/*.test.ts glob and run through node --test tests/scale/ with optional env gate',
        `backup root isolated at ${backupRoot}`,
      ],
    };
    writeFileSync(join(artifactRoot, 'scale-rehearsal-report.json'), JSON.stringify(report, null, 2));
    return report;
  } finally {
    if (server !== null) await closeServer(server);
    db.close();
  }
}

function seedEndDate(profile: ScaleSeedProfile): string {
  const time = Date.parse(`${profile.startDate}T00:00:00Z`) + (profile.days - 1) * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

function dbFileBytes(databasePath: string): number {
  try {
    return statSync(databasePath).size;
  } catch {
    return 0;
  }
}
