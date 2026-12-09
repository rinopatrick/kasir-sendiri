import { request } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { createServer } from '../../src/server/http.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { createEd25519Signer } from '../../src/backup/signing.ts';
import type { ActorContext } from '../../src/identity/types.ts';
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

export interface ScaleRehearsalReport {
  generatedAt: string;
  profile: ScaleSeedProfile;
  seed: ScaleSeedResult;
  databaseBytes: number;
  benchmarks: BenchmarkMeasurement[];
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

export async function runScaleRehearsal(options: ScaleRehearsalOptions): Promise<ScaleRehearsalReport> {
  const profile = options.profile ?? PRODUCTION_SCALE_PROFILE;
  const thresholds = options.thresholds ?? REHEARSAL_THRESHOLDS;
  const iterations = options.benchmarkIterations ?? 5;
  const memoryRounds = options.memoryRounds ?? 12;
  const backupDrill = options.backupDrill ?? true;
  mkdirSync(options.artifactRoot, { recursive: true });
  const backupRoot = join(options.artifactRoot, 'backups');
  process.env.KASIR_BACKUP_ROOT = backupRoot;
  process.env.KASIR_BACKUP_SCRATCH_ROOT = join(options.artifactRoot, 'drill-scratch');

  const databasePath = join(options.artifactRoot, 'scale-rehearsal.sqlite');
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
    const catalogDir = join(options.artifactRoot, 'catalog');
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
    writeFileSync(join(options.artifactRoot, 'scale-rehearsal-report.json'), JSON.stringify(report, null, 2));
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
