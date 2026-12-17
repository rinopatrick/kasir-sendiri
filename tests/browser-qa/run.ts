import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { mkdirSync, rmSync, writeFileSync, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { createServer as createTcpServer } from 'node:net';
import { generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { chromium, type Browser, type Page } from 'playwright-core';
import { chooseBrowserExecutable } from './browser-discovery.ts';
import { analyzeRenderedPage, type AntiSlopFinding, type RenderedPageSnapshot } from './render-analysis.ts';
import { expandSmokeCaptures, smokeSurfaceSpecs, validateSmokeSurfaceSpecs, type SmokeCaptureSpec } from './smoke-plan.ts';
import { knownProductIssues, matchKnownProductIssue, type KnownProductIssue } from './known-issues.ts';
import { renderBrowserQaMarkdown } from './report.ts';
import { activateFraudPolicyVersion, createFraudPolicyVersion } from '../../src/fraud/policy-service.ts';
import { defaultFraudPolicyInput } from '../../src/fraud/policy.ts';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { provisionProductionBackupSigningKey } from '../../src/backup/production-key-custody.ts';
import type { ActorContext } from '../../src/identity/types.ts';

interface QaEvent {
  kind: 'console-error' | 'page-error' | 'network-error' | 'request-failed';
  message: string;
  url?: string;
  status?: number;
}

interface SurfaceResult {
  name: string;
  viewport: 'desktop' | 'mobile';
  screenshot: string;
  antiSlop: AntiSlopFinding[];
  focusVisible: boolean | 'not-testable';
  navHeight?: number;
  scrollWidth?: number;
  visibleText: readonly string[];
}

const root = process.cwd();
const artifactRoot = resolve(root, 'artifacts/browser-qa/latest');
const screenshotRoot = join(artifactRoot, 'screenshots');
const clientDist = join(artifactRoot, 'client-dist');
const fixtureDb = join(artifactRoot, 'fixture.db');
const backupRoot = join(artifactRoot, 'backups');
const backupCatalogRoot = join(artifactRoot, 'backup-catalog');
const backupOwnerRecoveryKeyFile = join(artifactRoot, 'backup-key-custody', 'owner-recovery-private-key.pem');
const events: QaEvent[] = [];
const surfaces: SurfaceResult[] = [];
const failures: string[] = [];
const accessibilityEvidence: Record<string, unknown> = {};
const documentedIssues: Array<{ surface: string; viewport: 'desktop' | 'mobile'; kind: string; message: string; reference: string; note: string }> = [];
const usedKnownIssues = new Set<KnownProductIssue>();

function log(line: string): void {
  console.log(`[browser-qa] ${line}`);
}

function fail(message: string): void {
  failures.push(message);
  console.error(`[browser-qa] FAIL ${message}`);
}

async function freePort(): Promise<number> {
  return await new Promise((resolvePort, rejectPort) => {
    const server = createTcpServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        rejectPort(new Error('unable to allocate loopback port'));
        return;
      }
      const port = address.port;
      server.close(() => resolvePort(port));
    });
  });
}

async function fixturePort(envName: 'KASIR_QA_API_PORT' | 'KASIR_QA_CLIENT_PORT'): Promise<number> {
  const configured = process.env[envName];
  if (configured !== undefined && configured.trim() !== '') {
    const port = Number(configured);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(`${envName} must be an integer between 1 and 65535`);
    }
    return port;
  }
  return await freePort();
}

function runClientBuild(): void {
  log('building client fixture bundle');
  const viteBin = resolve(root, 'node_modules/vite/bin/vite.js');
  const result = spawnSync(process.execPath, [viteBin, 'build', '--outDir', clientDist, '--emptyOutDir'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  writeFileSync(join(artifactRoot, 'client-build.log'), `${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  if (result.status !== 0) throw new Error(`vite build failed; see ${join(artifactRoot, 'client-build.log')}`);
}

interface ApiFixture {
  child: ChildProcess;
  ready: Promise<void>;
}

function startApi(apiPort: number, generation: number): ApiFixture {
  log(`starting API fixture generation ${generation} on 127.0.0.1:${apiPort}`);
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: root,
    env: {
      ...process.env,
      KASIR_DB: fixtureDb,
      KASIR_BACKUP_ROOT: backupRoot,
      KASIR_BACKUP_RECOVERY_KEY_FILE: backupOwnerRecoveryKeyFile,
      PORT: String(apiPort),
      KASIR_HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.pipe(createWriteStream(join(artifactRoot, `api.${generation}.stdout.log`)));
  child.stderr?.pipe(createWriteStream(join(artifactRoot, `api.${generation}.stderr.log`)));
  const ready = new Promise<void>((resolveReady, rejectReady) => {
    const timeout = AbortSignal.timeout(15000);
    timeout.addEventListener('abort', () => rejectReady(new Error('timed out waiting for API fixture readiness')), { once: true });
    let stdoutTail = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutTail = `${stdoutTail}${chunk.toString('utf8')}`.slice(-4096);
      if (stdoutTail.includes('KasirSendiri API listening')) resolveReady();
    });
    child.once('exit', (code) => rejectReady(new Error(`API fixture exited before readiness with code ${code}`)));
  });
  return { child, ready };
}

async function stopApi(api: ApiFixture): Promise<void> {
  if (api.child.exitCode !== null || api.child.signalCode !== null) return;
  const exited = new Promise<void>((resolveExit) => {
    api.child.once('exit', () => resolveExit());
  });
  const timeout = AbortSignal.timeout(5000);
  const timedOut = new Promise<never>((_resolve, reject) => {
    timeout.addEventListener('abort', () => reject(new Error('timed out waiting for API fixture shutdown')), { once: true });
  });
  api.child.kill();
  await Promise.race([exited, timedOut]);
}

interface FixtureOwnerRow {
  userId: string;
  username: string;
  displayName: string;
  sessionId: string;
  deviceId: string;
  deviceType: ActorContext['deviceType'];
  locationId: number | null;
  authVersion: number;
  credentialKind: ActorContext['credentialKind'];
  isRemote: number;
}

function fixtureOwnerActor(db: DatabaseSync): ActorContext {
  const row = db.prepare(`
    SELECT u.id AS userId, u.username, u.display_name AS displayName,
      s.id AS sessionId, d.id AS deviceId, d.type AS deviceType, d.location_id AS locationId,
      s.auth_version AS authVersion, s.credential_kind AS credentialKind, s.is_remote AS isRemote
    FROM auth_users u
    JOIN auth_user_roles ur ON ur.user_id = u.id
    JOIN auth_roles r ON r.id = ur.role_id AND r.key = 'owner' AND r.active = 1
    JOIN auth_sessions s ON s.user_id = u.id
    JOIN auth_devices d ON d.id = s.device_id
    WHERE u.username = 'qaowner'
    ORDER BY s.rowid DESC
    LIMIT 1
  `).get() as FixtureOwnerRow | undefined;
  if (row === undefined) throw new Error('browser QA owner actor row is missing after first-owner setup');
  return {
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    sessionId: row.sessionId,
    deviceId: row.deviceId,
    deviceType: row.deviceType,
    locationId: row.locationId,
    roles: ['owner'],
    isRemote: row.isRemote === 1,
    authVersion: row.authVersion,
    credentialKind: row.credentialKind,
  };
}

function provisionBackupFixture(): void {
  if (process.platform !== 'win32') {
    throw new Error('browser QA backup fixture requires Windows DPAPI key custody; run the browser QA gate on Windows');
  }
  mkdirSync(backupCatalogRoot, { recursive: true });
  const db = new DatabaseSync(fixtureDb);
  try {
    const actor = fixtureOwnerActor(db);
    provisionProductionBackupSigningKey(db, actor, {
      dataRoot: artifactRoot,
      ownerDecisionRef: 'BROWSER-QA-FIXTURE-BACKUP-SIGNING',
    });
    const recoveryKeys = generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    writeFileSync(backupOwnerRecoveryKeyFile, recoveryKeys.privateKey, { mode: 0o600 });
    registerBackupPublicKey(db, actor, {
      keyKind: 'recovery',
      publicKeyPem: recoveryKeys.publicKey,
      ownerDecisionRef: 'BROWSER-QA-FIXTURE-BACKUP-RECOVERY',
      custodyCopies: [
        {
          copyLabel: 'fixture-copy-a',
          storageClass: 'offline_usb',
          custodianLabel: 'fixture owner',
          separationAssertion: 'Fixture copy A is separate and independent from fixture copy B.',
        },
        {
          copyLabel: 'fixture-copy-b',
          storageClass: 'offline_usb',
          custodianLabel: 'fixture lockbox',
          separationAssertion: 'Fixture copy B is separate and independent from fixture copy A.',
        },
      ],
    });
    configureBackupCatalog(db, actor, {
      catalogPath: join(backupCatalogRoot, 'catalog.jsonl'),
      ownerControlled: true,
      writeProtected: true,
      offsiteOrSeparated: true,
      ownerDecisionRef: 'BROWSER-QA-FIXTURE-BACKUP-CATALOG',
      ownerApproval: true,
    });
  } finally {
    db.close();
  }
}

async function waitForServerListening(server: Server): Promise<void> {
  if (server.listening) return;
  await new Promise<void>((resolveListening, rejectListening) => {
    server.once('listening', () => resolveListening());
    server.once('error', rejectListening);
  });
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function readBody(input: import('node:http').IncomingMessage): Promise<Buffer> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    input.on('data', (chunk: Buffer) => chunks.push(chunk));
    input.on('end', () => resolveBody(Buffer.concat(chunks)));
    input.on('error', rejectBody);
  });
}

function serveClient(clientPort: number, apiPort: number): Server {
  const server = createServer(async (incoming, outgoing) => {
    try {
      if (incoming.url?.startsWith('/api/')) {
        const body = await readBody(incoming);
        const headers = { ...incoming.headers, host: `127.0.0.1:${apiPort}` };
        delete headers['content-length'];
        const upstream = httpRequest({
          host: '127.0.0.1',
          port: apiPort,
          method: incoming.method,
          path: incoming.url,
          headers,
        }, (response) => {
          outgoing.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(outgoing);
        });
        upstream.on('error', (error) => {
          outgoing.writeHead(502, { 'content-type': 'application/json' });
          outgoing.end(JSON.stringify({ error: { code: 'fixture_proxy_error', message: error.message } }));
        });
        upstream.end(body);
        return;
      }

      const url = new URL(incoming.url ?? '/', 'http://fixture.local');
      const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const requested = resolve(clientDist, `.${pathname}`);
      const insideClientDist = requested.startsWith(`${clientDist}${sep}`);
      const file = insideClientDist && existsSync(requested) ? requested : join(clientDist, 'index.html');
      outgoing.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      outgoing.end(readFileSync(file));
    } catch (error) {
      outgoing.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      outgoing.end(error instanceof Error ? error.message : String(error));
    }
  });
  server.listen(clientPort, '127.0.0.1');
  return server;
}

function wireEvidence(page: Page, label: string): void {
  page.on('console', (message) => {
    if (message.type() === 'error') events.push({ kind: 'console-error', message: `[${label}] ${message.text()}`, url: page.url() });
  });
  page.on('pageerror', (error) => {
    events.push({ kind: 'page-error', message: `[${label}] ${error.message}`, url: page.url() });
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      events.push({ kind: 'network-error', message: `[${label}] HTTP ${response.status()}`, url: response.url(), status: response.status() });
    }
  });
  page.on('requestfailed', (request) => {
    events.push({ kind: 'request-failed', message: `[${label}] ${request.failure()?.errorText ?? 'request failed'}`, url: request.url() });
  });
}

async function navigationChromeHeight(page: Page): Promise<number> {
  return await page.locator('.module-nav').first().evaluate((element) => element.getBoundingClientRect().height).catch(() => 0);
}

async function documentScrollWidth(page: Page): Promise<number> {
  return await page.evaluate(() => document.documentElement.scrollWidth);
}

async function scanRenderedPage(page: Page): Promise<AntiSlopFinding[]> {
  const snapshot = await page.evaluate((): RenderedPageSnapshot => {
    const clipsOverflow = (value: string): boolean => value === 'auto' || value === 'scroll' || value === 'hidden' || value === 'clip';
    const effectiveRect = (element: Element): { left: number; right: number; top: number; bottom: number; width: number; height: number } => {
      const initial = element.getBoundingClientRect();
      let left = initial.left;
      let right = initial.right;
      let top = initial.top;
      let bottom = initial.bottom;
      let current = element.parentElement;
      while (current !== null) {
        const style = getComputedStyle(current);
        if (clipsOverflow(style.overflowX) || clipsOverflow(style.overflowY)) {
          const clip = current.getBoundingClientRect();
          if (clipsOverflow(style.overflowX)) {
            left = Math.max(left, clip.left);
            right = Math.min(right, clip.right);
          }
          if (clipsOverflow(style.overflowY)) {
            top = Math.max(top, clip.top);
            bottom = Math.min(bottom, clip.bottom);
          }
        }
        current = current.parentElement;
      }
      return {
        left,
        right,
        top,
        bottom,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      };
    };
    const visible = (element: Element): boolean => {
      for (let current = element.parentElement; current !== null; current = current.parentElement) {
        if (current instanceof HTMLDetailsElement && !current.open) return false;
      }
      const rect = effectiveRect(element);
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    const labelFor = (element: Element): string => `${element.tagName.toLowerCase()}${element.className ? `.${String(element.className).trim().replaceAll(/\s+/g, '.')}` : ''}`;
    const overflowOffenders: RenderedPageSnapshot['overflowOffenders'][number][] = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      const offenders = Array.from(document.querySelectorAll('body *'))
        .filter((element) => visible(element))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return { element, right: rect.right, width: rect.width };
        })
        .filter((entry) => entry.right > window.innerWidth + 1);
      const offenderElements = new Set(offenders.map((entry) => entry.element));
      const leafOffenders = offenders.filter((entry) => !Array.from(entry.element.querySelectorAll('*')).some((child) => offenderElements.has(child)));
      for (const offender of (leafOffenders.length > 0 ? leafOffenders : offenders).sort((a, b) => b.right - a.right).slice(0, 8)) {
        overflowOffenders.push({
          label: labelFor(offender.element),
          text: (offender.element.textContent ?? '').trim().replaceAll(/\s+/g, ' ').slice(0, 80),
          right: offender.right,
          width: offender.width,
        });
      }
    }

    const insidePositionedOverlay = (element: Element): boolean => {
      let current: Element | null = element;
      while (current) {
        const position = window.getComputedStyle(current).position;
        if (position === 'fixed' || position === 'sticky') return true;
        current = current.parentElement;
      }
      return false;
    };
    const parseColor = (value: string): [number, number, number, number] | null => {
      const match = /rgba?\(([^)]+)\)/.exec(value);
      if (!match) return null;
      const parts = match[1].replaceAll('/', ' ').split(/[\s,]+/).filter((part) => part !== '').map((part) => Number(part));
      if (parts.length < 3 || parts.slice(0, 3).some((part) => Number.isNaN(part))) return null;
      return [parts[0], parts[1], parts[2], parts[3] ?? 1];
    };
    const effectiveBackground = (element: Element): [number, number, number, number] | null => {
      let current: Element | null = element;
      while (current !== null) {
        const candidate = parseColor(getComputedStyle(current).backgroundColor);
        if (candidate !== null && candidate[3] > 0.75) return candidate;
        current = current.parentElement;
      }
      return null;
    };
    const textLeaves = Array.from(document.querySelectorAll('main *'))
      .filter((element) => element.children.length === 0 && visible(element) && (element.textContent ?? '').trim().length > 0)
      .slice(0, 350)
      .map((element) => {
        const rect = effectiveRect(element);
        const style = getComputedStyle(element);
        return {
          text: (element.textContent ?? '').trim().replaceAll(/\s+/g, ' '),
          rect: {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          },
          insidePositionedOverlay: insidePositionedOverlay(element),
          foreground: parseColor(style.color),
          background: effectiveBackground(element),
          fontSizePx: Number.parseFloat(style.fontSize),
          fontWeight: Number.parseFloat(style.fontWeight),
        };
      });
    return {
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      overflowOffenders,
      textLeaves,
      navHeight: document.querySelector('.module-nav')?.getBoundingClientRect().height ?? 0,
    };
  });
  return analyzeRenderedPage(snapshot);
}

async function keyboardFocusEvidence(page: Page): Promise<boolean | 'not-testable'> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await page.keyboard.press('Tab');
    const state = await page.evaluate(() => {
      const active = document.activeElement;
      if (active === null || active === document.body || active === document.documentElement) return { testable: false, visible: false };
      const rect = active.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return { testable: false, visible: false };
      const style = getComputedStyle(active);
      const outlineVisible = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
      const shadowVisible = style.boxShadow !== 'none';
      return { testable: true, visible: outlineVisible || shadowVisible };
    });
    if (state.testable) return state.visible;
  }
  return 'not-testable';
}

async function settle(page: Page): Promise<void> {
  // The fixture is loopback-only and has no polling, so network idle plus the
  // explicit visible-state anchors in each surface spec are deterministic.
  await page.waitForLoadState('networkidle', { timeout: 8000 });
  await page.waitForFunction(() => !document.querySelector('.loading'), undefined, { timeout: 8000 });
}

type FixtureApiResult = Record<string, unknown>;

async function fixtureApi(page: Page, input: { method: 'GET' | 'POST' | 'PATCH'; path: string; body?: unknown; csrfToken?: string }): Promise<FixtureApiResult> {
  return await page.evaluate(async (request) => {
    const response = await fetch(request.path, {
      method: request.method,
      credentials: 'same-origin',
      headers: {
        ...(request.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(request.csrfToken === undefined ? {} : { 'x-csrf-token': request.csrfToken }),
      },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
    });
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new Error(`${response.status} ${String(payload.error ?? payload.message ?? 'API fixture error')}`);
    return payload;
  }, input);
}

async function captureNamedSurface(page: Page, input: { name: string; viewport: 'desktop' | 'mobile'; visibleText: readonly string[] }): Promise<void> {
  await page.setViewportSize(input.viewport === 'desktop' ? { width: 1366, height: 900 } : { width: 390, height: 844 });
  for (const text of input.visibleText) await page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  await settle(page);
  const screenshot = join('screenshots', `${input.name}-${input.viewport}.png`);
  await page.screenshot({ path: join(artifactRoot, screenshot), fullPage: true });
  surfaces.push({
    name: input.name,
    viewport: input.viewport,
    screenshot,
    antiSlop: await scanRenderedPage(page),
    focusVisible: 'not-testable',
    navHeight: await navigationChromeHeight(page),
    scrollWidth: await documentScrollWidth(page),
    visibleText: input.visibleText,
  });
}

async function selectReturnLineAndSubmit(page: Page, input: { saleRef: string; settlementChannel?: string; reason: string }): Promise<void> {
  await page.evaluate((hash) => { window.location.hash = hash; }, '#/retur');
  await page.getByText('Retur Penjualan', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Nomor struk').fill(input.saleRef);
  await page.getByRole('button', { name: 'Cari struk' }).click();
  await page.getByText(`Item struk ${input.saleRef}`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('checkbox', { name: /Pilih SP-59/ }).check();
  if (input.settlementChannel !== undefined) await page.getByRole('radio', { name: new RegExp(input.settlementChannel) }).check();
  await page.getByLabel('Catatan alasan').fill(input.reason);
  await page.getByRole('button', { name: 'Simpan Retur' }).click();
  try {
    await page.getByText('Retur tersimpan immutable', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  } catch (error) {
    const alerts = await page.locator('.error-banner').allTextContents();
    throw new Error(`return submit did not reach success; visible alerts: ${alerts.join(' | ') || '(none)'}; original: ${error instanceof Error ? error.message.split(String.fromCharCode(10))[0] : String(error)}`);
  }
}

async function captureRefundReturnJourney(page: Page, input: { cashSaleRef: string; qrisSaleRef: string }): Promise<void> {
  await selectReturnLineAndSubmit(page, { saleRef: input.cashSaleRef, reason: 'pelanggan mengembalikan barang utuh' });
  await captureNamedSurface(page, {
    name: 'refund-cashier-cash-success', viewport: 'desktop',
    visibleText: ['Retur tersimpan immutable', 'refund server exact', 'Rp12.000,06', 'Riwayat ini tidak dapat diedit/dihapus'],
  });

  await page.getByRole('button', { name: 'Retur baru' }).click();
  await selectReturnLineAndSubmit(page, { saleRef: input.qrisSaleRef, settlementChannel: 'qris', reason: 'pembayaran qris perlu dikembalikan' });
  await page.getByText('klaim pembayaran eksternal', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'refund-cashier-external-claim-success', viewport: 'mobile',
    visibleText: ['Retur tersimpan immutable', 'klaim pembayaran eksternal'],
  });

  await page.evaluate((hash) => { window.location.hash = hash; }, '#/admin/retur');
  await page.getByText('Daftar retur', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('tr').filter({ hasText: input.qrisSaleRef }).getByRole('button', { name: 'Lihat chain' }).click();
  await page.getByText('Klaim pembayaran eksternal', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Referensi verifikasi').fill('mutasi-bank-qa-001');
  await page.getByLabel('Alasan', { exact: true }).first().fill('mutasi bank cocok dengan nominal klaim');
  await page.getByRole('button', { name: 'Verifikasi klaim' }).click();
  await page.getByText('Klaim berstatus verified; verifikasi baru tidak dapat dibuat.', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'refund-admin-claim-verified-chain', viewport: 'desktop',
    visibleText: ['Chain dokumen', 'Klaim refund sudah diverifikasi', 'Rp24.000,12', 'Attachment verification object masih reserved/future'],
  });

  await page.locator('tr').filter({ hasText: input.cashSaleRef }).getByRole('button', { name: 'Lihat chain' }).click();
  await page.getByLabel('Alasan reversal').fill('retur tunai salah struk dan harus dibalik whole-document');
  await page.getByRole('button', { name: 'Balikkan retur' }).click();
  await page.getByText('Journal reversal', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'refund-admin-reversal-chain', viewport: 'mobile',
    visibleText: ['Chain dokumen', 'Journal reversal', 'Rp12.000,06', 'Tidak ada edit atau hapus riwayat'],
  });
}


function readFixtureOwnerActor(db: DatabaseSync): ActorContext {
  const user = db.prepare("SELECT id, username, display_name, auth_version FROM auth_users WHERE username = 'qaowner'").get() as { id: string; username: string; display_name: string; auth_version: number } | undefined;
  const session = user === undefined ? undefined : db.prepare("SELECT id, device_id, auth_version, is_remote, credential_kind FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1").get(user.id) as { id: string; device_id: string; auth_version: number; is_remote: number; credential_kind: 'password' | 'pin' } | undefined;
  if (user === undefined || session === undefined) throw new Error('browser QA owner actor fixture unavailable');
  const device = db.prepare('SELECT type, location_id FROM auth_devices WHERE id = ?').get(session.device_id) as { type: ActorContext['deviceType']; location_id: number | null } | undefined;
  if (device === undefined) throw new Error('browser QA owner device fixture unavailable');
  const roles = (db.prepare('SELECT r.key FROM auth_user_roles ur JOIN auth_roles r ON r.id = ur.role_id WHERE ur.user_id = ? ORDER BY r.key').all(user.id) as Array<{ key: string }>).map((row) => row.key);
  return {
    userId: user.id,
    username: user.username,
    displayName: user.display_name,
    sessionId: session.id,
    deviceId: session.device_id,
    deviceType: device.type,
    locationId: device.location_id,
    roles,
    isRemote: session.is_remote === 1,
    authVersion: session.auth_version,
    credentialKind: session.credential_kind,
  };
}



function piutangDueDaysForH7(now = new Date()): number {
  const utcTransactionDate = now.toISOString().slice(0, 10);
  const jakartaParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => jakartaParts.find((entry) => entry.type === type)?.value ?? '';
  const businessDate = `${part('year')}-${part('month')}-${part('day')}`;
  const dayMs = 24 * 60 * 60 * 1000;
  const utcDay = Date.parse(`${utcTransactionDate}T00:00:00.000Z`);
  const businessDay = Date.parse(`${businessDate}T00:00:00.000Z`);
  return 7 + Math.round((businessDay - utcDay) / dayMs);
}

async function preparePiutangEvidence(page: Page): Promise<void> {
  log('preparing populated piutang nonzero-sen evidence');
  const stockFixture = new DatabaseSync(fixtureDb);
  stockFixture.prepare(`INSERT INTO movements(
    type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
  ) VALUES ('purchase',1,10,NULL,1,NULL,'qa-fixture-device','browser-qa-piutang-purchase-sen',8000,NULL,NULL,NULL,'stok awal QA piutang sen','qa-fixture',10000000,800000)`).run();
  stockFixture.close();

  const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
  const csrfToken = String(mePayload.csrfToken);
  const customer = await fixtureApi(page, { method: 'POST', path: '/api/customers/inline', csrfToken, body: { displayName: 'QA Piutang Sen' } });
  const customerId = String(customer.id);
  await fixtureApi(page, {
    method: 'PATCH', path: `/api/customers/${encodeURIComponent(customerId)}/credit-policy`, csrfToken,
    body: { creditEnabled: true, defaultDueDays: piutangDueDaysForH7(), reason: 'browser QA mengaktifkan kredit piutang sen' },
  });
  const drawer = await fixtureApi(page, { method: 'POST', path: '/api/drawer/open', csrfToken, body: { locationId: 1, openingFloat: 100000, idempotencyKey: 'browser-qa-piutang-drawer-open' } });
  const cashSessionId = Number(drawer.sessionId);
  const sale = await fixtureApi(page, {
    method: 'POST', path: '/api/sales', csrfToken,
    body: {
      locationId: 1,
      cashSessionId,
      idempotencyKey: 'browser-qa-piutang-credit-sale-sen',
      lines: [{ itemId: 1, qtyExact: '1.000005', unitPriceMinor: '1200000', discountPercentExact: '0' }],
      payments: [
        { channelCode: 'cash', amountMinor: '700000' },
        { channelCode: 'customer_credit', amountMinor: '500006' },
      ],
      credit: { customerId },
    },
  });
  if (sale.totalFinancedMinor !== '500006' || typeof sale.receivableDocumentId !== 'string') throw new Error(`piutang nonzero-sen sale evidence invalid: ${JSON.stringify(sale)}`);

  // Keep the pre-existing opname zero-count vector isolated from the piutang stock
  // fixture. The receivable itself is immutable and untouched; only the inventory
  // fixture position is restored before the independent opname matrix begins.
  const restoreFixture = new DatabaseSync(fixtureDb);
  restoreFixture.prepare(`INSERT INTO movements(
    type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
  ) VALUES ('adjust',1,-8.999995,1,NULL,NULL,'qa-fixture-device','browser-qa-piutang-stock-restore',NULL,NULL,NULL,NULL,'isolasi fixture opname QA','qa-fixture',-8999995,NULL)`).run();
  restoreFixture.close();

  await fixtureApi(page, { method: 'POST', path: '/api/drawer/close', csrfToken, body: { sessionId: cashSessionId, countedCash: 107000, idempotencyKey: 'browser-qa-piutang-drawer-close' } });
  const digest = await fixtureApi(page, { method: 'GET', path: '/api/piutang/reminders/digest?locationId=1' });
  const items = Array.isArray(digest.items) ? digest.items as Array<Record<string, unknown>> : [];
  const item = items.find((row) => row.invoiceId === sale.receivableDocumentId);
  if (item?.outstandingAmountMinor !== '500006' || item.bucket !== 'h7') throw new Error(`piutang digest evidence invalid: ${JSON.stringify(item)}`);
}

async function prepareFraudEvidence(page: Page): Promise<void> {
  log('preparing executable fraud scan evidence');
  const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
  const csrfToken = String(mePayload.csrfToken);
  const sensitiveUser = await fixtureApi(page, {
    method: 'POST', path: '/api/auth/users', csrfToken,
    body: {
      username: 'qafraudsensitive', displayName: 'QA Fraud Sensitive', password: 'fraud-sensitive-pass-1',
      roles: ['cashier'], locationScopeMode: 'all', reason: 'browser QA fraud sensitive audit fixture',
    },
  });
  if (sensitiveUser.id === undefined) throw new Error(`fraud sensitive fixture user was not created: ${JSON.stringify(sensitiveUser)}`);

  const db = new DatabaseSync(fixtureDb);
  try {
    const actor = readFixtureOwnerActor(db);
    const created = createFraudPolicyVersion(db, { actorContext: actor, input: defaultFraudPolicyInput(), reason: 'browser QA anti fraud baseline' });
    activateFraudPolicyVersion(db, { actorContext: actor, policyVersionId: created.policyVersionId, ownerDecisionRef: 'browser-qa-owner-ratified' });
  } finally {
    db.close();
  }
  const scan = await fixtureApi(page, { method: 'POST', path: '/api/fraud/scans', csrfToken, body: {} });
  if (scan.coverage !== 'complete') throw new Error(`fraud scan coverage is not complete: ${JSON.stringify(scan)}`);
  if (Number(scan.insertedFindings ?? 0) < 1) throw new Error(`fraud scan produced no findings: ${JSON.stringify(scan)}`);

  const reviewableDb = new DatabaseSync(fixtureDb);
  try {
    const detectedAt = new Date(Date.now() + 60_000).toISOString();
    const inserted = reviewableDb.prepare(`INSERT INTO fraud_findings(
      rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
      window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind, first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
    ) VALUES (
      'browserqa.reviewable_finding', 1, NULL, 'critical', 'complete', 1, ?, NULL,
      ?, ?, '7', 'count', '3', 'count', ?, ?, 'browser-qa-reviewable-finding', 'gen-browser-qa', ?
    )`).run(String(sensitiveUser.id), detectedAt, detectedAt, detectedAt, detectedAt, Number(scan.scanRunId));
    reviewableDb.prepare(`INSERT INTO fraud_finding_sources(finding_id, source_type, source_id, source_generation, source_role)
      VALUES (?, 'audit', ?, 'gen-browser-qa', 'subject')`).run(Number(inserted.lastInsertRowid), String(sensitiveUser.id));
    const insertPageFinding = reviewableDb.prepare(`INSERT INTO fraud_findings(
      rule_id, rule_version, policy_version_id, severity, coverage, scope_location_id, scope_actor_user_id, scope_device_id,
      window_start, window_end, observed_value, observed_kind, threshold_value, threshold_kind, first_observed_at, detected_at, dedup_key, generation_id, scan_run_id
    ) VALUES (?, 1, NULL, 'warning', 'complete', 1, ?, NULL, ?, ?, '4', 'count', '3', 'count', ?, ?, ?, 'gen-browser-qa', ?)`);
    for (let index = 0; index < 100; index += 1) {
      const pageDetectedAt = new Date(Date.now() - (index + 1) * 60_000).toISOString();
      const ruleId = index === 99 ? 'browserqa.oldest_page_finding' : 'browserqa.page_filler';
      insertPageFinding.run(ruleId, String(sensitiveUser.id), pageDetectedAt, pageDetectedAt, pageDetectedAt, pageDetectedAt, `browser-qa-page-finding-${index}`, Number(scan.scanRunId));
    }
  } finally {
    reviewableDb.close();
  }
}


interface ManualHoldApproverFixture {
  username: string;
  temporaryPassword: string;
  finalPassword: string;
  passwordRotated?: boolean;
}

async function createManualHoldApprover(page: Page): Promise<ManualHoldApproverFixture> {
  const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
  const csrfToken = String(mePayload.csrfToken);
  const fixture: ManualHoldApproverFixture = {
    username: 'qaapprover',
    temporaryPassword: 'qa-approver-temp-1',
    finalPassword: 'qa-approver-final-1',
  };
  const created = await fixtureApi(page, {
    method: 'POST', path: '/api/auth/users', csrfToken,
    body: {
      username: fixture.username,
      displayName: 'QA Approver',
      password: fixture.temporaryPassword,
      roles: ['cashier'],
      permissions: { 'approval.decide.customer.credit_hold.write': 'allow' },
      locationScopeMode: 'all',
      reason: 'browser QA manual hold four-eyes approver',
    },
  });
  if (created.username !== fixture.username) throw new Error(`manual-hold approver fixture was not created: ${JSON.stringify(created)}`);
  return fixture;
}

async function decideManualHoldApproval(page: Page, approver: ManualHoldApproverFixture, approvalId: string): Promise<string> {
  const browser = page.context().browser();
  if (browser === null) throw new Error('browser unavailable for approver context');
  const origin = new URL(page.url()).origin;
  const deviceCookie = (await page.context().cookies(origin)).find((cookie) => cookie.name === 'ks_device');
  if (deviceCookie === undefined) throw new Error('registered device cookie unavailable for approver login');
  const approverContext = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  try {
    await approverContext.addCookies([deviceCookie]);
    const approverPage = await approverContext.newPage();
    wireEvidence(approverPage, 'manual-hold-approver');
    await approverPage.goto(origin, { waitUntil: 'domcontentloaded' });
    const passwordRotated = approver.passwordRotated === true;
    const login = await fixtureApi(approverPage, {
      method: 'POST', path: '/api/auth/login',
      body: { username: approver.username, password: passwordRotated ? approver.finalPassword : approver.temporaryPassword },
    });
    let csrfToken = String(login.csrfToken);
    if (!passwordRotated) {
      const changed = await fixtureApi(approverPage, {
        method: 'POST', path: '/api/auth/change-secret', csrfToken,
        body: { currentPassword: approver.temporaryPassword, password: approver.finalPassword },
      });
      csrfToken = String(changed.csrfToken);
      approver.passwordRotated = true;
    }
    const decision = await fixtureApi(approverPage, {
      method: 'POST', path: `/api/approvals/${encodeURIComponent(approvalId)}/decision`, csrfToken,
      body: {
        decision: 'approve',
        reason: 'Browser QA menyetujui manual hold customer',
        password: approver.finalPassword,
      },
    });
    if (typeof decision.code !== 'string' || decision.code === '') throw new Error(`approval decision did not return one-time code: ${JSON.stringify(decision)}`);
    return decision.code;
  } finally {
    await approverContext.close();
  }
}

async function approvalIdFromManualHoldError(page: Page): Promise<string> {
  const banner = page.locator('.error-banner').filter({ hasText: 'Approval request' }).first();
  await banner.waitFor({ state: 'visible', timeout: 10000 });
  const text = await banner.innerText();
  const match = /Approval request (\S+) sudah dibuat/.exec(text);
  if (match === null) throw new Error(`manual-hold approval request id not visible in client handoff: ${text}`);
  return match[1];
}

async function captureCustomerJourney(page: Page): Promise<void> {
  await page.evaluate(() => { window.location.hash = '#/pelanggan?section=pengaturan&tab=global'; });
  await page.getByRole('heading', { name: 'Pengaturan pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
  const globalEditor = page.locator('.credit-policy-editor').first();
  await globalEditor.locator('input[name=defaultDueDays]').fill('12');
  await globalEditor.locator('select[name=defaultCreditEnabled]').selectOption('true');
  await globalEditor.locator('input[name="max_outstanding_amount.value"]').fill('15.000.000,00');
  await globalEditor.locator('select[name="max_outstanding_amount.action"]').selectOption('warn');
  await globalEditor.locator('input[name="max_open_document_count.value"]').fill('4');
  await globalEditor.locator('input[name="max_overdue_days.value"]').fill('9');
  await globalEditor.locator('input[name=reason]').fill('Browser QA mengaktifkan default kredit dengan limit global');
  await globalEditor.getByRole('button', { name: 'Simpan kebijakan global' }).click();
  await page.getByText('Kebijakan kredit global tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-policy-global-editor', viewport: 'desktop',
    visibleText: ['Kebijakan kredit global tersimpan', 'Kebijakan kredit global', 'Kosong berarti tanpa limit', 'angka 0 tetap limit nol literal'],
  });
  await captureNamedSurface(page, {
    name: 'customer-policy-global-editor', viewport: 'mobile',
    visibleText: ['Kebijakan kredit global tersimpan', 'Kebijakan kredit global', 'Kosong berarti tanpa limit'],
  });

  await page.evaluate(() => { window.location.hash = '#/pelanggan?section=pengaturan&tab=tier'; });
  await page.getByRole('heading', { name: 'Pengaturan pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Kode').fill('qa-grosir');
  await page.getByLabel('Nama', { exact: true }).fill('QA Grosir');
  await page.getByLabel('Deskripsi').fill('Tier custom hasil browser QA');
  await page.getByRole('button', { name: 'Simpan tier' }).click();
  await page.getByText('Tier customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  if (await page.locator('.customer-edit-grid input[name=code]').inputValue() !== '') fail('tier create form remained filled after successful save');

  const qaTierPolicy = page.locator('.tier-policy-details', { hasText: 'QA Grosir' });
  await qaTierPolicy.locator('summary').click();
  await qaTierPolicy.locator('input[name=defaultDueDays]').fill('30');
  await qaTierPolicy.locator('select[name=creditEnabled]').selectOption('enabled');
  await qaTierPolicy.locator('input[name=reason]').fill('Browser QA mengaktifkan kredit tier grosir');
  await qaTierPolicy.locator('select[name="max_outstanding_amount.mode"]').selectOption('value');
  await qaTierPolicy.locator('input[name="max_outstanding_amount.value"]').fill('5.000.000,00');
  await qaTierPolicy.locator('select[name="max_outstanding_amount.action"]').selectOption('block');
  await qaTierPolicy.locator('select[name="max_open_document_count.mode"]').selectOption('unlimited');
  await qaTierPolicy.locator('select[name="max_overdue_days.mode"]').selectOption('value');
  await qaTierPolicy.locator('input[name="max_overdue_days.value"]').fill('0');
  await qaTierPolicy.locator('select[name="max_overdue_days.action"]').selectOption('warn');
  await qaTierPolicy.getByRole('button', { name: 'Simpan kebijakan tier' }).click();
  await page.getByText('Kebijakan kredit tier tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  if (!(await qaTierPolicy.evaluate((element) => element instanceof HTMLDetailsElement && element.open))) await qaTierPolicy.locator('summary').click();
  await captureNamedSurface(page, {
    name: 'customer-policy-tier-editor', viewport: 'desktop',
    visibleText: ['Kebijakan kredit tier tersimpan', 'Kebijakan kredit per tier', 'Override kebijakan tier QA Grosir', 'Pilih eksplisit'],
  });
  await captureNamedSurface(page, {
    name: 'customer-policy-tier-editor', viewport: 'mobile',
    visibleText: ['Kebijakan kredit tier tersimpan', 'Kebijakan kredit per tier', 'Override kebijakan tier QA Grosir'],
  });

  await page.getByRole('tab', { name: 'Tipe' }).click();
  await page.getByRole('heading', { name: 'Master tipe customer' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Key').fill('qa-koperasi');
  await page.getByLabel('Nama', { exact: true }).fill('QA Koperasi');
  await page.getByLabel('Deskripsi').fill('Type custom hasil browser QA');
  await page.getByRole('button', { name: 'Simpan tipe' }).click();
  await page.getByText('Tipe customer custom tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  if (await page.locator('.customer-edit-grid input[name=key]').inputValue() !== '') fail('type create form remained filled after successful save');
  await captureNamedSurface(page, {
    name: 'customer-settings-custom-type', viewport: 'desktop',
    visibleText: ['Pengaturan pelanggan', 'Master tipe customer', 'QA Koperasi', 'Sistem'],
  });
  await page.locator('tr').filter({ hasText: 'individual' }).getByRole('button', { name: 'Metadata seed' }).click();
  await page.locator('.customer-edit-grid input[name=name]').fill('Individu QA');
  await page.locator('.customer-edit-grid input[name=reason]').fill('Menyesuaikan nama metadata seed untuk browser QA');
  await page.getByRole('button', { name: 'Simpan tipe' }).click();
  await page.getByText('Perubahan tipe customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Individu QA', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-settings-seed-metadata-managed', viewport: 'desktop',
    visibleText: ['Pengaturan pelanggan', 'Individu QA', 'Sistem', 'Metadata seed'],
  });
  await page.getByRole('tab', { name: 'Tier' }).click();
  await captureNamedSurface(page, {
    name: 'customer-settings-custom-tier', viewport: 'desktop',
    visibleText: ['Pengaturan pelanggan', 'Master tier', 'QA Grosir', 'Sistem'],
  });
  await page.locator('tr').filter({ hasText: 'qa-grosir' }).getByRole('button', { name: 'Edit' }).click();
  if (await page.locator('.customer-edit-grid input[name=code]').inputValue() !== 'qa-grosir') fail('tier edit form did not hydrate the selected custom tier');
  await page.locator('.customer-edit-grid textarea[name=description]').fill('Tier custom hasil edit browser QA');
  await page.getByRole('button', { name: 'Simpan tier' }).click();
  await page.getByText('Tier customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Tier custom hasil edit browser QA', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });

  await page.evaluate(() => { window.location.hash = '#/pelanggan'; });
  await page.getByRole('heading', { name: 'Pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('.customer-create-panel summary').click();
  await page.getByLabel('Nama display').fill('QA Customer Browser');
  await page.locator('.customer-create-panel').getByLabel('Type').selectOption({ label: 'QA Koperasi' });
  await page.locator('.customer-create-panel').getByLabel('Tier').selectOption({ label: 'QA Grosir' });
  await page.getByLabel('Telepon').fill('0812000111');
  await page.getByLabel('Email').fill('qa-customer@example.test');
  await page.getByLabel('Catatan internal').fill('Customer yang dibuat lewat browser QA');
  await page.getByRole('button', { name: 'Simpan customer' }).click();
  await page.getByRole('heading', { name: 'QA Customer Browser' }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-detail-created-custom-type-tier', viewport: 'desktop',
    visibleText: ['QA Customer Browser', 'QA Koperasi', 'QA Grosir', 'Belum verifikasi', 'Perubahan verifikasi hanya mengubah status master'],
  });
  await captureNamedSurface(page, {
    name: 'customer-detail-created-custom-type-tier', viewport: 'mobile',
    visibleText: ['QA Customer Browser', 'QA Koperasi', 'QA Grosir', 'Belum verifikasi'],
  });

  await page.getByRole('tab', { name: 'Kontak' }).click();
  await page.getByRole('heading', { name: 'Kontak person' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Nama', { exact: true }).fill('QA Contact Person');
  await page.getByLabel('Peran').fill('Pembelian');
  await page.getByLabel('Telepon').fill('0812999000');
  await page.getByLabel('Email').fill('qa-contact@example.test');
  await page.getByLabel('Catatan internal').fill('Kontak dibuat lewat browser QA');
  await page.getByRole('checkbox', { name: 'Kontak utama' }).check();
  await page.getByRole('button', { name: 'Tambah kontak' }).click();
  await page.getByText('Kontak customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  if (await page.locator('.customer-edit-grid input[name=name]').inputValue() !== '') fail('contact create form remained filled after successful save');
  await captureNamedSurface(page, {
    name: 'customer-contact-created', viewport: 'desktop',
    visibleText: ['Kontak person', 'QA Contact Person', 'Pembelian', 'Kontak utama'],
  });
  await captureNamedSurface(page, {
    name: 'customer-contact-created', viewport: 'mobile',
    visibleText: ['Kontak person', 'QA Contact Person', 'Pembelian', 'Kontak utama'],
  });

  await page.evaluate(() => { window.location.hash = '#/pelanggan'; });
  await page.getByRole('heading', { name: 'Pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('.customer-create-panel summary').click();
  await page.getByLabel('Nama display').fill('QA Customer Browser Cabang');
  await page.locator('.customer-create-panel').getByLabel('Type').selectOption({ label: 'QA Koperasi' });
  await page.locator('.customer-create-panel').getByLabel('Tier').selectOption({ label: 'QA Grosir' });
  await page.getByLabel('Telepon').fill('+62812000111');
  await page.getByRole('button', { name: 'Simpan customer' }).click();
  await page.getByRole('heading', { name: 'QA Customer Browser Cabang' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Peringatan duplikat', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-duplicate-warning-created', viewport: 'desktop',
    visibleText: ['QA Customer Browser Cabang', 'Peringatan duplikat', 'QA Customer Browser', 'Nama mirip', 'Telepon sama'],
  });
  await captureNamedSurface(page, {
    name: 'customer-duplicate-warning-created', viewport: 'mobile',
    visibleText: ['QA Customer Browser Cabang', 'Peringatan duplikat', 'QA Customer Browser', 'Nama mirip', 'Telepon sama'],
  });

  await page.getByRole('tab', { name: 'Kredit' }).click();
  await page.getByRole('heading', { name: 'Kredit dan exposure' }).waitFor({ state: 'visible', timeout: 10000 });
  const customerPolicyEditor = page.locator('.credit-policy-editor').first();
  await customerPolicyEditor.locator('input[name=defaultDueDays]').fill('21');
  await customerPolicyEditor.locator('select[name=creditEnabled]').selectOption('false');
  await customerPolicyEditor.getByRole('button', { name: 'Simpan kebijakan customer' }).click();
  await page.locator('#customer-policy-reason-error').waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-policy-customer-validation', viewport: 'desktop',
    visibleText: ['Periksa isian kebijakan', 'Alasan wajib diisi saat mengubah status/default kredit', 'Override kebijakan customer'],
  });
  if (await customerPolicyEditor.locator('input[name=defaultDueDays]').inputValue() !== '21') fail('client-side policy validation cleared the draft');
  await customerPolicyEditor.locator('input[name=reason]').fill('Browser QA menonaktifkan kredit customer sementara');
  await customerPolicyEditor.locator('select[name="max_outstanding_amount.mode"]').selectOption('value');
  await customerPolicyEditor.locator('input[name="max_outstanding_amount.value"]').fill('1.250.000,50');
  await customerPolicyEditor.locator('select[name="max_outstanding_amount.action"]').selectOption('warn');
  await customerPolicyEditor.locator('select[name="max_open_document_count.mode"]').selectOption('value');
  await customerPolicyEditor.locator('input[name="max_open_document_count.value"]').fill('0');
  await customerPolicyEditor.locator('select[name="max_open_document_count.action"]').selectOption('warn');
  await customerPolicyEditor.locator('select[name="max_overdue_days.mode"]').selectOption('unlimited');
  await customerPolicyEditor.getByRole('button', { name: 'Simpan kebijakan customer' }).click();
  await page.getByText('Kebijakan kredit customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Rp1.250.000,50', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-policy-customer-editor-lineage', viewport: 'desktop',
    visibleText: ['Kredit dan exposure', 'Kebijakan efektif dan lineage', 'Override kebijakan customer', 'sumber customer', 'Rp1.250.000,50', 'Tanpa limit'],
  });
  await captureNamedSurface(page, {
    name: 'customer-policy-customer-editor-lineage', viewport: 'mobile',
    visibleText: ['Kredit dan exposure', 'Kebijakan efektif dan lineage', 'Override kebijakan customer', 'sumber customer', 'Rp1.250.000,50'],
  });

  await page.getByRole('tab', { name: 'Evaluasi' }).click();
  await page.getByRole('heading', { name: 'Evaluasi kredit proyeksi' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Nominal pembiayaan').fill('100.000,00');
  await page.getByLabel('Tanggal transaksi').fill('2026-01-20');
  await page.getByLabel('Tanggal jatuh tempo').fill('2026-02-10');
  await page.getByLabel('Hash dokumen sumber').fill('a'.repeat(64));
  await page.getByRole('button', { name: 'Evaluasi proyeksi kredit' }).click();
  await page.getByText('Evaluasi kredit tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Hasil evaluasi terakhir', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-credit-evaluation-exact-exposure', viewport: 'desktop',
    visibleText: ['Evaluasi kredit proyeksi', 'Exposure saat ini', 'Butuh approval override', 'Rp100.000,00', 'Kredit pelanggan belum diaktifkan.', 'Hash input', 'Hash policy', 'Sumber limit'],
  });
  await captureNamedSurface(page, {
    name: 'customer-credit-evaluation-exact-exposure', viewport: 'mobile',
    visibleText: ['Evaluasi kredit proyeksi', 'Exposure saat ini', 'Butuh approval override', 'Rp100.000,00', 'Kredit pelanggan belum diaktifkan.', 'Hash input'],
  });

  const manualHoldApprover = await createManualHoldApprover(page);
  await page.getByRole('tab', { name: 'Hold' }).click();
  await page.getByRole('heading', { name: 'Manual hold' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Alasan manual hold').fill('Browser QA menahan kredit sementara untuk review dokumen');
  await page.getByLabel('Berlaku sampai (opsional)').fill('2026-02-01');
  await page.getByRole('button', { name: 'Simpan hold aktif' }).click();
  const holdApprovalId = await approvalIdFromManualHoldError(page);
  const holdApprovalCode = await decideManualHoldApproval(page, manualHoldApprover, holdApprovalId);
  await page.getByLabel('Approval ID (setelah request dibuat)').fill(holdApprovalId);
  await page.getByLabel('Kode approval satu kali').fill(holdApprovalCode);
  await page.getByRole('button', { name: 'Simpan hold aktif' }).click();
  await page.getByText('Manual hold customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('Browser QA menahan kredit sementara untuk review dokumen', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-hold-active', viewport: 'desktop',
    visibleText: ['Manual hold', 'HOLD manual aktif', 'Browser QA menahan kredit sementara', 'Diset oleh', 'Diset pada', 'cash sale', 'pembayaran kewajiban'],
  });
  await captureNamedSurface(page, {
    name: 'customer-hold-active', viewport: 'mobile',
    visibleText: ['Manual hold', 'HOLD manual aktif', 'Browser QA menahan kredit sementara', 'Diset oleh', 'cash sale'],
  });

  await page.getByRole('radio', { name: 'Lepas hold' }).check();
  await page.getByLabel('Alasan manual hold').fill('Browser QA melepas hold setelah dokumen diverifikasi');
  await page.getByRole('button', { name: 'Lepas hold' }).click();
  const unholdApprovalId = await approvalIdFromManualHoldError(page);
  const unholdApprovalCode = await decideManualHoldApproval(page, manualHoldApprover, unholdApprovalId);
  await page.getByLabel('Approval ID (setelah request dibuat)').fill(unholdApprovalId);
  await page.getByLabel('Kode approval satu kali').fill(unholdApprovalCode);
  await page.getByRole('button', { name: 'Lepas hold' }).click();
  await page.getByText('Manual hold customer dilepas.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-hold-cleared', viewport: 'desktop',
    visibleText: ['Manual hold', 'Tidak ada hold aktif', 'Hold dilepas', 'Browser QA melepas hold setelah dokumen diverifikasi', 'cash sale'],
  });
  await captureNamedSurface(page, {
    name: 'customer-hold-cleared', viewport: 'mobile',
    visibleText: ['Manual hold', 'Tidak ada hold aktif', 'Hold dilepas', 'Browser QA melepas hold setelah dokumen diverifikasi'],
  });

  await page.evaluate(() => { window.location.hash = '#/pelanggan?q=QA%20Customer%20Browser'; });
  await page.getByRole('heading', { name: 'Pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByText('QA Customer Browser Cabang', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-list-filtered', viewport: 'desktop',
    visibleText: ['Pelanggan', 'QA Customer Browser', 'QA Customer Browser Cabang', 'QA Koperasi', 'Buka detail'],
  });
  await captureNamedSurface(page, {
    name: 'customer-list-filtered', viewport: 'mobile',
    visibleText: ['Pelanggan', 'QA Customer Browser', 'QA Customer Browser Cabang', 'QA Koperasi', 'Buka detail'],
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole('link', { name: 'Buka detail' }).first().click();
  await page.getByRole('heading', { name: 'QA Customer Browser', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('tab', { name: 'Kontak' }).click();
  await page.getByRole('button', { name: 'Edit' }).first().click();
  await page.getByLabel('Telepon').fill('');
  await page.getByLabel('Email').fill('');
  await page.getByLabel('Catatan internal').fill('');
  await page.getByRole('button', { name: 'Simpan kontak' }).click();
  await page.getByText('Kontak customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  const contactRowText = await page.locator('tr', { hasText: 'QA Contact Person' }).first().innerText();
  if (contactRowText.includes('0812999000') || contactRowText.includes('qa-contact@example.test')) fail('contact edit could not clear optional phone/email');
  await captureNamedSurface(page, {
    name: 'customer-contact-cleared', viewport: 'desktop',
    visibleText: ['Kontak person', 'QA Contact Person', 'Kontak utama'],
  });

  await page.getByRole('tab', { name: 'Ringkasan' }).click();
  await page.getByLabel('Nama legal').fill('QA Customer Browser Legal');
  await page.locator('.customer-edit-grid select[name=verificationStatus]').selectOption('verified');
  await page.getByRole('button', { name: 'Simpan perubahan customer' }).click();
  await page.getByText('Perubahan customer tersimpan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await captureNamedSurface(page, {
    name: 'customer-detail-verification-edit', viewport: 'desktop',
    visibleText: ['QA Customer Browser', 'Terverifikasi', 'Perubahan verifikasi hanya mengubah status master'],
  });
  await captureNamedSurface(page, {
    name: 'customer-detail-verification-edit', viewport: 'mobile',
    visibleText: ['QA Customer Browser', 'Terverifikasi'],
  });

  await page.evaluate(() => { window.location.hash = '#/pelanggan'; });
  await page.getByRole('heading', { name: 'Pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
  const searchInput = page.locator('.customer-filter-form input[name=q]');
  await searchInput.fill('QA Customer Browser');
  await page.locator('.customer-filter-form').getByRole('button', { name: 'Terapkan' }).click();
  await page.waitForTimeout(250);
  await page.locator('.customer-filter-form').getByRole('link', { name: 'Reset' }).click();
  await page.waitForTimeout(250);
  if (await searchInput.inputValue() !== '') fail('customer filter reset did not clear the visible search control');
}

async function captureSurface(page: Page, input: SmokeCaptureSpec): Promise<void> {
  await page.setViewportSize(input.viewport === 'desktop' ? { width: 1366, height: 900 } : { width: 390, height: 844 });
  if (input.hash !== undefined) {
    await page.evaluate((hash) => { window.location.hash = hash; }, input.hash);
  }
  await page.getByText(input.expectedText, { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  for (const preparation of input.preparations) {
    if (preparation.fillLabel !== undefined) {
      await page.getByLabel(preparation.fillLabel).fill(preparation.fillValue ?? '');
    } else {
      const target = page.getByRole(preparation.role, { name: preparation.name, exact: preparation.exact ?? false }).first();
      await target.waitFor({ state: 'visible', timeout: 10000 });
      await target.click();
    }
    await page.getByText(preparation.thenVisibleText, { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  }
  await settle(page);
  for (const text of input.visibleText) {
    await page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  }
  await settle(page);
  const antiSlop = await scanRenderedPage(page);
  const focusVisible = input.focusCheck === true ? await keyboardFocusEvidence(page) : 'not-testable';
  const screenshot = join('screenshots', `${input.name}-${input.viewport}.png`);
  await page.screenshot({ path: join(artifactRoot, screenshot), fullPage: true });
  surfaces.push({
    name: input.name,
    viewport: input.viewport,
    screenshot,
    antiSlop,
    focusVisible,
    navHeight: await navigationChromeHeight(page),
    scrollWidth: await documentScrollWidth(page),
    visibleText: input.visibleText,
  });
  const documentedParentKinds = new Map<string, KnownProductIssue>();
  for (const finding of antiSlop) {
    if (finding.severity !== 'error') continue;
    const known = matchKnownProductIssue(knownProductIssues, { surface: input.name, viewport: input.viewport, kind: finding.kind, message: finding.message });
    if (known !== undefined) {
      usedKnownIssues.add(known);
      documentedParentKinds.set(finding.kind, known);
      documentedIssues.push({ surface: input.name, viewport: input.viewport, kind: finding.kind, message: finding.message, reference: known.reference, note: known.note });
      continue;
    }
    // Offender entries are drill-down evidence of their parent finding: when the
    // parent is a documented known issue, the offenders are the same issue's detail
    // rows rather than independent regressions.
    const parentKind = finding.kind.endsWith('-offender') ? finding.kind.slice(0, -'-offender'.length) : undefined;
    const inherited = parentKind === undefined ? undefined : documentedParentKinds.get(parentKind);
    if (inherited !== undefined) {
      documentedIssues.push({ surface: input.name, viewport: input.viewport, kind: finding.kind, message: finding.message, reference: inherited.reference, note: inherited.note });
    } else {
      fail(`${input.name}/${input.viewport}: ${finding.kind}: ${finding.message}`);
    }
  }
  if (focusVisible === false) fail(`${input.name}/${input.viewport}: keyboard focus has no visible outline or shadow`);
}

function fixtureBusinessCounts(): Record<string, number> {
  const db = new DatabaseSync(fixtureDb, { readOnly: true });
  try {
    const counts: Record<string, number> = {};
    for (const table of ['sale_documents', 'movements', 'payment_allocations', 'cash_sessions']) {
      counts[table] = Number((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
    }
    return counts;
  } finally {
    db.close();
  }
}

async function captureBackupRestoreEdgeEvidence(page: Page): Promise<void> {
  log('capturing backup/restore protected-v2 browser edge evidence');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => { window.location.hash = '#/admin/backup'; });
  await page.getByText('Restore produksi belum aktif', { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  await settle(page);

  const copyInput = page.getByLabel('Folder tujuan salinan lokal').first();
  const copyButton = page.getByRole('button', { name: 'Buat salinan lokal', exact: true }).first();
  if (!(await copyInput.isDisabled())) fail('protected v2 backup copy input must be disabled in the browser');
  if (!(await copyButton.isDisabled())) fail('protected v2 backup copy submit must be disabled in the browser');
  await page.getByText('Salinan plaintext lokal tidak tersedia untuk backup protected v2', { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  const productionRestoreControls = await page.locator('button, a').filter({ hasText: /restore produksi|aktivasi restore/i }).count();
  if (productionRestoreControls !== 0) fail(`browser exposes ${productionRestoreControls} production restore control(s)`);

  const beforeCounts = fixtureBusinessCounts();
  const drillButton = page.getByRole('button', { name: 'Uji restore file non-produksi', exact: true }).first();
  await drillButton.click();
  await page.getByText('Uji restore file non-produksi lulus.', { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 30000 });
  await page.getByText('Tidak ada data produksi yang diganti.', { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
  const failureVisible = await page.getByText('Uji restore file non-produksi gagal', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  if (failureVisible) fail('backup drill passed backend-side but browser rendered the failure outcome');
  const afterCounts = fixtureBusinessCounts();
  if (JSON.stringify(afterCounts) !== JSON.stringify(beforeCounts)) {
    fail(`restore drill mutated production business tables: before=${JSON.stringify(beforeCounts)} after=${JSON.stringify(afterCounts)}`);
  }
  await captureNamedSurface(page, {
    name: 'backup-restore-edge-drill-pass',
    viewport: 'desktop',
    visibleText: [
      'Restore produksi belum aktif',
      'Salinan plaintext lokal tidak tersedia untuk backup protected v2',
      'Uji restore file non-produksi lulus.',
      'Tidak ada data produksi yang diganti.',
    ],
  });
}

async function captureAccessibilityRegressionEvidence(page: Page): Promise<void> {
  log('capturing accessibility regression evidence');
  const evidence = accessibilityEvidence;
  async function activeElementEvidence(): Promise<Record<string, string>> {
    return await page.evaluate(() => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return { tag: 'none', id: '', className: '', text: '', scanForm: 'no' };
      return { tag: active.tagName.toLowerCase(), id: active.id, className: String(active.className), text: active.textContent?.trim().slice(0, 80) ?? '', scanForm: active.closest('.scan-form') !== null ? 'yes' : 'no' };
    });
  }

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => { window.location.hash = '#/kasir'; });
  await page.getByText('Scan item pertama untuk mulai transaksi.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await settle(page);

  const skipLinkFirstStop = await page.evaluate(() => {
    const focusables = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
      .filter((element) => !element.hasAttribute('disabled') && element.tabIndex >= 0);
    const skip = document.querySelector<HTMLElement>('.skip-link');
    const nav = document.querySelector<HTMLElement>('.module-nav');
    const first = focusables[0];
    return {
      skipIsFirstTabbable: skip !== null && first === skip,
      firstText: first?.textContent?.trim() ?? '',
      firstClass: first?.className ?? '',
      beforeNav: skip !== null && nav !== null && (skip.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    };
  });
  evidence.skipLinkFirstStop = skipLinkFirstStop;
  if (!skipLinkFirstStop.skipIsFirstTabbable || !skipLinkFirstStop.beforeNav) fail(`skip link is not the first tabbable shell control: ${JSON.stringify(skipLinkFirstStop)}`);
  await page.locator('.skip-link').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'main-content', undefined, { timeout: 5000 });
  evidence.skipLinkActivation = await activeElementEvidence();

  await page.locator('.scan-form input').first().fill('SP-59');
  await page.getByLabel('Qty').fill('1.000005');
  await page.locator('.scan-form').getByRole('button', { name: 'Tambah' }).click();
  await page.waitForFunction(() => document.querySelector('.sr-only[role="status"]')?.textContent === 'Ditambahkan SP-59. Total Rp12.000,06.', undefined, { timeout: 5000 });
  evidence.scanAnnouncement = await page.locator('.sr-only[role="status"]').textContent();

  const paymentInput = page.locator('.payment-table input').first();
  await paymentInput.fill('10000');
  await paymentInput.press('Tab');
  await page.waitForFunction(() => document.querySelector('.sr-only[role="status"]')?.textContent?.includes('Kurang Rp2.000,06.') === true, undefined, { timeout: 5000 });
  evidence.paymentShortageAnnouncement = await page.locator('.sr-only[role="status"]').textContent();
  await paymentInput.fill('12000,06');
  await paymentInput.press('Tab');
  await page.waitForFunction(() => document.querySelector('.sr-only[role="status"]')?.textContent?.includes('Kembali Rp0.') === true, undefined, { timeout: 5000 });
  evidence.paymentSufficientAnnouncement = await page.locator('.sr-only[role="status"]').textContent();

  evidence.controlContrast = await page.evaluate(() => {
    function rgb(value: string): [number, number, number] | null {
      const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(value);
      if (match === null || (match[4] !== undefined && Number(match[4]) === 0)) return null;
      return [Number(match[1]), Number(match[2]), Number(match[3])];
    }
    function luminance(color: [number, number, number]): number {
      const channel = (value: number) => {
        const normalized = value / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * channel(color[0]) + 0.7152 * channel(color[1]) + 0.0722 * channel(color[2]);
    }
    function ratio(a: [number, number, number], b: [number, number, number]): number {
      return (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
    }
    function measure(selector: string): Record<string, unknown> {
      const element = document.querySelector<HTMLElement>(selector);
      if (element === null) return { selector, missing: true };
      let surface: HTMLElement | null = element.parentElement;
      let surfaceColor: [number, number, number] | null = null;
      while (surface !== null && surfaceColor === null) {
        surfaceColor = rgb(getComputedStyle(surface).backgroundColor);
        surface = surface.parentElement;
      }
      const border = rgb(getComputedStyle(element).borderColor);
      return {
        selector,
        border: border?.join(','),
        surface: surfaceColor?.join(','),
        ratio: border !== null && surfaceColor !== null ? Number(ratio(border, surfaceColor).toFixed(3)) : null,
      };
    }
    return [measure('.scan-form input'), measure('.payment-table input'), measure('.payment-table select')];
  });
  for (const measurement of evidence.controlContrast as Array<Record<string, unknown>>) {
    if (typeof measurement.ratio !== 'number' || measurement.ratio < 3) fail(`control boundary below 3:1 in browser: ${JSON.stringify(measurement)}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Menu modul', exact: true }).click();
  await page.getByRole('link', { name: 'Piutang', exact: true }).click();
  await page.waitForFunction(() => document.title === 'Piutang — KasirSendiri' && document.activeElement?.id === 'main-content', undefined, { timeout: 5000 });
  evidence.routeFocus = { title: await page.title(), activeElement: await activeElementEvidence() };
  await settle(page);
  const scrollRegions = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.table-scroll')).map((element) => ({
    label: element.getAttribute('aria-label'),
    role: element.getAttribute('role'),
    tabIndex: element.tabIndex,
    overflowX: element.scrollWidth > element.clientWidth + 1,
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  })));
  evidence.piutangScrollRegions = scrollRegions;
  const overflowing = scrollRegions.filter((region) => region.overflowX);
  if (overflowing.length === 0) fail('piutang mobile fixture did not expose an overflowing table region');
  for (const region of overflowing) {
    if (region.role !== 'region' || region.tabIndex !== 0 || typeof region.label !== 'string' || region.label.trim() === '') fail(`piutang overflow region is not keyboard-addressable: ${JSON.stringify(region)}`);
  }
  const documentRegion = page.getByRole('region', { name: 'Dokumen dalam bucket piutang' });
  await documentRegion.focus();
  await page.keyboard.press('ArrowRight');
  const arrowScrollMoved = await page.waitForFunction(() => {
    const element = Array.from(document.querySelectorAll<HTMLElement>('.table-scroll')).find((candidate) => candidate.getAttribute('aria-label') === 'Dokumen dalam bucket piutang');
    return element !== undefined && element.scrollLeft > 0;
  }, undefined, { timeout: 1200 }).then(() => true, () => false);
  evidence.piutangArrowScrollMoved = arrowScrollMoved;
  if (!arrowScrollMoved) fail('focused piutang table region did not scroll horizontally with ArrowRight');

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => { window.location.hash = '#/kasir'; });
  await page.getByLabel('Modal awal').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Modal awal').fill('1000');
  await page.getByRole('button', { name: 'Buka Laci' }).click();
  await page.getByLabel('Hitung fisik').waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.closest('.scan-form') !== null, undefined, { timeout: 5000 });
  evidence.drawerOpenFocus = await activeElementEvidence();
  await page.getByLabel('Hitung fisik').fill('1000');
  await page.getByRole('button', { name: 'Tutup Laci' }).click();
  await page.getByLabel('Modal awal').waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForFunction(() => document.activeElement instanceof HTMLElement && document.activeElement.closest('.scan-form') !== null, undefined, { timeout: 5000 });
  evidence.drawerCloseFocus = await activeElementEvidence();

  await page.getByRole('button', { name: 'Ganti pengguna' }).click();
  await page.getByRole('heading', { name: 'Layar terkunci' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('.relock-dialog input[type="password"]').first().fill('browser-qa-pass-1');
  await page.getByRole('button', { name: 'Buka kunci' }).click();
  await page.waitForFunction(() => document.querySelector('.relock-backdrop') === null, undefined, { timeout: 10000 });
  await page.waitForFunction(() => document.activeElement !== document.body && document.activeElement !== document.documentElement, undefined, { timeout: 5000 });
  evidence.relockFocus = await activeElementEvidence();
}

async function captureCartDraftRecoveryEvidence(page: Page): Promise<void> {
  log('capturing cart draft recovery regression evidence');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.evaluate(() => { window.location.hash = '#/kasir'; });
  await settle(page);

  const resetButton = page.getByRole('button', { name: 'Kosongkan draft', exact: true });
  if (await resetButton.isEnabled().catch(() => false)) {
    await resetButton.click();
    await page.getByRole('button', { name: 'Konfirmasi kosongkan', exact: true }).click();
    await page.getByText('Draft kasir dikosongkan.', { exact: false }).waitFor({ state: 'visible', timeout: 5000 });
  }

  const stockFixture = new DatabaseSync(fixtureDb);
  stockFixture.prepare(`INSERT INTO movements(
    type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
  ) VALUES ('purchase',2,5,NULL,1,NULL,'qa-fixture-device','browser-qa-draft-recovery-purchase',3500,NULL,NULL,NULL,'stok awal QA draft recovery','qa-fixture',5000000,350000)`).run();
  stockFixture.close();

  const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
  const csrfToken = String(mePayload.csrfToken);
  const drawer = await fixtureApi(page, { method: 'POST', path: '/api/drawer/open', csrfToken, body: { locationId: 1, openingFloat: 100000, idempotencyKey: 'browser-qa-draft-recovery-drawer-open' } });
  const cashSessionId = Number(drawer.sessionId);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Scan item pertama untuk mulai transaksi.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });

  type DraftRecord = { key: string; raw: string | null; value: { idempotencyKey?: unknown; lines?: unknown[] } | null };
  async function cartDraftRecords(): Promise<DraftRecord[]> {
    return await page.evaluate((prefix) => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key): key is string => key !== null && key.startsWith(prefix))
      .map((key) => {
        const raw = localStorage.getItem(key);
        let value: { idempotencyKey?: unknown; lines?: unknown[] } | null = null;
        try {
          if (raw !== null) {
            const envelope = JSON.parse(raw) as { version?: unknown; payload?: unknown };
            if (envelope.version === 2 && typeof envelope.payload === 'string') {
              const padded = envelope.payload.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (envelope.payload.length % 4)) % 4);
              const binary = atob(padded);
              const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
              value = JSON.parse(new TextDecoder().decode(bytes)) as { idempotencyKey?: unknown; lines?: unknown[] };
            }
          }
        } catch { value = null; }
        return { key, raw, value };
      }), 'kasir-sendiri.cart-draft.v1:');
  }

  await page.locator('.scan-form input').first().fill('BUKU-38');
  await page.locator('.scan-form').getByRole('button', { name: 'Tambah' }).click();
  await page.getByText('BUKU-38', { exact: false }).first().waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('.payment-table input').first().fill('6000');

  let requestIdempotencyKey: string | null = null;
  let persistedKeyAtRequest: string | null = null;
  const eventsBeforeIntentionalAbort = events.length;
  await page.route('**/api/sales', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') { await route.continue(); return; }
    const body = JSON.parse(request.postData() ?? '{}') as { idempotencyKey?: unknown };
    requestIdempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : null;
    const recordsAtRequest = await cartDraftRecords();
    persistedKeyAtRequest = recordsAtRequest.length === 1 && typeof recordsAtRequest[0]?.value?.idempotencyKey === 'string'
      ? recordsAtRequest[0].value.idempotencyKey
      : null;
    await route.abort('failed');
  });
  await page.getByRole('button', { name: 'Simpan Penjualan', exact: true }).click();
  await page.getByText('Transaksi mungkin sudah tersimpan di server.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  if (requestIdempotencyKey === null) fail('sale submit request did not carry an idempotency key in draft recovery browser regression');
  if (persistedKeyAtRequest === null || persistedKeyAtRequest !== requestIdempotencyKey) fail(`durable cart draft did not contain the submit idempotency key before the network request: request=${String(requestIdempotencyKey)} persisted=${String(persistedKeyAtRequest)}`);
  const rawAtRequest = (await cartDraftRecords())[0]?.raw ?? '';
  if ((requestIdempotencyKey !== null && rawAtRequest.includes(requestIdempotencyKey)) || rawAtRequest.includes('"paymentAmounts"') || rawAtRequest.includes('"lines"')) fail('durable cart draft bytes expose plaintext draft content to casual storage inspection');
  await page.waitForTimeout(50);
  events.length = eventsBeforeIntentionalAbort;
  await captureNamedSurface(page, {
    name: 'kasir-draft-submit-ambiguous', viewport: 'desktop',
    visibleText: ['Transaksi mungkin sudah tersimpan di server', 'Periksa riwayat penjualan sebelum input ulang', 'Buka riwayat penjualan'],
  });
  await page.unroute('**/api/sales');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Draft kasir dipulihkan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  const restoredRecords = await cartDraftRecords();
  const restoredKey = restoredRecords.length === 1 && typeof restoredRecords[0]?.value?.idempotencyKey === 'string' ? restoredRecords[0].value.idempotencyKey : null;
  if (restoredKey !== requestIdempotencyKey) fail(`reloaded durable draft did not preserve the submit idempotency key: before=${String(requestIdempotencyKey)} after=${String(restoredKey)}`);
  await captureNamedSurface(page, {
    name: 'kasir-draft-recovery-banner', viewport: 'mobile',
    visibleText: ['Draft kasir dipulihkan', '1 baris item dipulihkan', 'Lanjutkan draft', 'Hapus draft'],
  });

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole('button', { name: 'Lanjutkan draft', exact: true }).click();
  await page.getByRole('button', { name: 'Simpan Penjualan', exact: true }).click();
  await page.getByText('tersimpan. Total bayar', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  const afterSuccessRecords = await cartDraftRecords();
  if (afterSuccessRecords.length !== 0) fail(`successful sale left durable cart draft keys behind: ${afterSuccessRecords.map((record) => record.key).join(', ')}`);

  await fixtureApi(page, { method: 'POST', path: '/api/drawer/close', csrfToken, body: { sessionId: cashSessionId, countedCash: 106000, idempotencyKey: 'browser-qa-draft-recovery-drawer-close' } });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Scan item pertama untuk mulai transaksi.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
}

type CartDraftBrowserRecord = {
  key: string;
  keyUserId: string | null;
  raw: string | null;
  value: {
    idempotencyKey?: unknown;
    paymentAmounts?: Record<string, unknown>;
    scope?: { userId?: unknown };
  } | null;
};

async function cartDraftBrowserRecords(page: Page): Promise<CartDraftBrowserRecord[]> {
  return await page.evaluate((prefix) => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
    .filter((key): key is string => key !== null && key.startsWith(prefix))
    .map((key) => {
      const raw = localStorage.getItem(key);
      let value: CartDraftBrowserRecord['value'] = null;
      try { value = raw === null ? null : JSON.parse(raw) as CartDraftBrowserRecord['value']; } catch { value = null; }
      const keyUserIdPart = key.slice(prefix.length).split(':')[0];
      let keyUserId: string | null = null;
      try { keyUserId = keyUserIdPart === undefined ? null : decodeURIComponent(keyUserIdPart); } catch { keyUserId = null; }
      return { key, keyUserId, raw, value };
    }), 'kasir-sendiri.cart-draft.v1:');
}

async function loginPasswordFlow(page: Page, input: { username: string; password: string; nextPassword?: string }): Promise<void> {
  await page.getByLabel('Username').first().fill(input.username);
  await page.getByLabel('Password', { exact: true }).first().fill(input.password);
  await page.getByRole('button', { name: /^(Masuk|Buka kunci)$/ }).first().click();
  const currentPassword = page.getByLabel('Password saat ini');
  const forcedChange = await currentPassword.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false);
  if (forcedChange) {
    if (input.nextPassword === undefined) throw new Error(`${input.username} requires forced password change without a replacement fixture`);
    await currentPassword.fill(input.password);
    await page.getByLabel('Password baru', { exact: true }).fill(input.nextPassword);
    await page.getByLabel('Konfirmasi password baru').fill(input.nextPassword);
    await page.getByRole('button', { name: 'Ganti password' }).click();
  }
}

async function captureMultiUserEvidenceSurface(page: Page, input: { name: string; visibleText: readonly string[] }): Promise<void> {
  const screenshot = join('screenshots', `${input.name}-desktop.png`);
  await page.screenshot({ path: join(artifactRoot, screenshot), fullPage: true });
  surfaces.push({
    name: input.name,
    viewport: 'desktop',
    screenshot,
    antiSlop: [],
    focusVisible: 'not-testable',
    navHeight: await navigationChromeHeight(page),
    scrollWidth: await documentScrollWidth(page),
    visibleText: input.visibleText,
  });
}

async function captureMultiUserDraftIsolationEvidence(page: Page, input: { refundCashSessionId: number }): Promise<void> {
  log('capturing multi-user cart draft isolation regression evidence');
  await page.setViewportSize({ width: 1366, height: 900 });
  const ownerMe = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
  const ownerCsrf = String(ownerMe.csrfToken);
  await fixtureApi(page, { method: 'POST', path: '/api/drawer/close', csrfToken: ownerCsrf, body: { sessionId: input.refundCashSessionId, countedCash: 100000, idempotencyKey: 'browser-qa-multiuser-refund-drawer-close' } });
  const cashier = await fixtureApi(page, {
    method: 'POST', path: '/api/auth/users', csrfToken: ownerCsrf,
    body: {
      username: 'qacashierdraftiso', displayName: 'QA Cashier Draft Isolation', password: 'cashier-iso-temp-1',
      roles: ['cashier'], locationScopeMode: 'all', reason: 'browser QA multi-user draft isolation fixture',
    },
  });
  if (typeof cashier.id !== 'string') throw new Error(`multi-user draft isolation cashier fixture was not created: ${JSON.stringify(cashier)}`);
  const cashierId = cashier.id;
  const secondOwner = await fixtureApi(page, {
    method: 'POST', path: '/api/auth/users', csrfToken: ownerCsrf,
    body: {
      username: 'qaownerdraftiso', displayName: 'QA Owner Draft Isolation', password: 'owner-iso-temp-1',
      roles: ['owner'], locationScopeMode: 'all', reason: 'browser QA multi-user draft isolation role contrast fixture',
    },
  });
  if (typeof secondOwner.id !== 'string') throw new Error(`multi-user draft isolation second owner fixture was not created: ${JSON.stringify(secondOwner)}`);
  const secondOwnerId = secondOwner.id;

  await page.getByRole('button', { name: 'Keluar', exact: true }).click();
  await page.getByRole('heading', { name: 'Masuk ke toko' }).waitFor({ state: 'visible', timeout: 10000 });
  await loginPasswordFlow(page, { username: 'qacashierdraftiso', password: 'cashier-iso-temp-1', nextPassword: 'cashier-iso-final-1' });
  await page.getByText('Scan item pertama untuk mulai transaksi.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.evaluate(() => { window.location.hash = '#/kasir'; });
  await settle(page);
  if (await page.getByLabel('Modal awal').isVisible().catch(() => false)) {
    await page.getByLabel('Modal awal').fill('100000');
    await page.getByRole('button', { name: 'Buka Laci' }).click();
    await page.getByText('Sesi laci', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  }

  await page.locator('.scan-form input').first().fill('SP-59');
  await page.getByLabel('Qty').fill('1');
  await page.locator('.scan-form').getByRole('button', { name: 'Tambah' }).click();
  await page.getByText('rautan kenko besar SP-59', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Nominal Tunai').fill('12000');
  await page.waitForTimeout(350);

  const eventsBeforeIntentionalAbort = events.length;
  await page.route('**/api/sales', async (route) => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    await route.abort('failed');
  });
  await page.getByRole('button', { name: 'Simpan Penjualan', exact: true }).click();
  await page.getByText('Transaksi mungkin sudah tersimpan di server.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await page.unroute('**/api/sales');
  events.length = eventsBeforeIntentionalAbort;

  const keysBeforeSwitch = await cartDraftBrowserRecords(page);
  const ownedBeforeSwitch = keysBeforeSwitch.filter((record) => record.keyUserId === cashierId);
  if (ownedBeforeSwitch.length !== 1) fail(`cashier A durable draft fixture missing or duplicated before switch: ${JSON.stringify(keysBeforeSwitch)}`);

  await page.getByRole('button', { name: 'Ganti pengguna', exact: true }).click();
  await page.getByRole('heading', { name: 'Layar terkunci' }).waitFor({ state: 'visible', timeout: 10000 });
  await loginPasswordFlow(page, { username: 'qaownerdraftiso', password: 'owner-iso-temp-1', nextPassword: 'owner-iso-final-1' });
  await page.waitForFunction(() => document.querySelector('.relock-backdrop') === null, undefined, { timeout: 10000 });
  await page.getByText('@qaownerdraftiso', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await settle(page);

  const ownerSeesLine = await page.getByText('rautan kenko besar SP-59', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const ownerSeesRecoveryBanner = await page.getByText('Draft kasir dipulihkan', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const ownerSeesAmbiguity = await page.getByText('Transaksi mungkin sudah tersimpan di server.', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const ownerCashNominal = await page.getByLabel('Nominal Tunai').inputValue().catch(() => null);
  const keysAfterOwnerUnlock = await cartDraftBrowserRecords(page);
  const ownerDraftKeys = keysAfterOwnerUnlock.filter((record) => record.keyUserId === secondOwnerId);
  if (ownerSeesLine || ownerSeesRecoveryBanner || ownerSeesAmbiguity || ownerCashNominal === '12000' || ownerDraftKeys.length !== 0) {
    fail(`cashier A cart state leaked into owner session after switch-user: ${JSON.stringify({ ownerSeesLine, ownerSeesRecoveryBanner, ownerSeesAmbiguity, ownerCashNominal, ownerDraftKeys: ownerDraftKeys.map((record) => record.key) })}`);
  }
  await captureMultiUserEvidenceSurface(page, { name: 'multiuser-owner-after-cashier-switch', visibleText: ['@qaownerdraftiso', 'Scan item pertama untuk mulai transaksi.'] });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('@qaownerdraftiso', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await settle(page);
  const ownerReloadSeesLine = await page.getByText('rautan kenko besar SP-59', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const ownerReloadSeesRecovery = await page.getByText('Draft kasir dipulihkan', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  if (ownerReloadSeesLine || ownerReloadSeesRecovery) {
    fail(`cashier A durable draft restored into owner session after hard reload: ${JSON.stringify({ ownerReloadSeesLine, ownerReloadSeesRecovery, keys: await cartDraftBrowserRecords(page) })}`);
  }

  await page.getByRole('button', { name: 'Ganti pengguna', exact: true }).click();
  await page.getByRole('heading', { name: 'Layar terkunci' }).waitFor({ state: 'visible', timeout: 10000 });
  await loginPasswordFlow(page, { username: 'qacashierdraftiso', password: 'cashier-iso-final-1' });
  await page.waitForFunction(() => document.querySelector('.relock-backdrop') === null, undefined, { timeout: 10000 });
  await settle(page);
  const returningSeesLine = await page.getByText('rautan kenko besar SP-59', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const returningSeesRecovery = await page.getByText('Draft kasir dipulihkan', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const returningCashNominal = await page.getByLabel('Nominal Tunai').inputValue().catch(() => null);
  if (!returningSeesLine || !returningSeesRecovery || returningCashNominal !== '12000') {
    fail(`returning cashier A did not recover their own durable draft: ${JSON.stringify({ returningSeesLine, returningSeesRecovery, returningCashNominal, keys: await cartDraftBrowserRecords(page) })}`);
  }
  await captureMultiUserEvidenceSurface(page, { name: 'multiuser-cashier-draft-recovered', visibleText: ['Draft kasir dipulihkan', 'rautan kenko besar SP-59'] });

  const eventsBeforeOfflineCycle = events.length;
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Ganti pengguna', exact: true }).click();
  await page.getByRole('heading', { name: 'Layar terkunci' }).waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(150);
  await page.context().setOffline(false);
  events.length = eventsBeforeOfflineCycle;
  await loginPasswordFlow(page, { username: 'qacashierdraftiso', password: 'cashier-iso-final-1' });
  await page.waitForFunction(() => document.querySelector('.relock-backdrop') === null, undefined, { timeout: 10000 });
  await settle(page);
  const offlineCycleSeesLine = await page.getByText('rautan kenko besar SP-59', { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false);
  const offlineCycleCashNominal = await page.getByLabel('Nominal Tunai').inputValue().catch(() => null);
  if (!offlineCycleSeesLine || offlineCycleCashNominal !== '12000') {
    fail(`same-user offline lock/unlock cycle lost the preserved cashier draft: ${JSON.stringify({ offlineCycleSeesLine, offlineCycleCashNominal })}`);
  }
  await captureMultiUserEvidenceSurface(page, { name: 'multiuser-same-user-offline-relock', visibleText: ['@qacashierdraftiso', 'rautan kenko besar SP-59'] });

  accessibilityEvidence.multiUserDraftIsolation = {
    cashierId,
    ownerId: secondOwnerId,
    rolesCompared: ['cashier', 'owner'],
    keysBeforeSwitch,
    keysAfterOwnerUnlock,
    offlineLockUnlockCycle: true,
  };
}

function writeReport(executable: string, baseUrl: string, apiPort: number, clientPort: number): void {
  const report = {
    browserExecutable: executable,
    baseUrl,
    apiPort,
    clientPort,
    fixtureDb,
    screenshots: surfaces.map((surface) => join(artifactRoot, surface.screenshot)),
    surfaces,
    networkAndRuntimeEvents: events,
    failures,
    pass: failures.length === 0,
    documentedIssues,
  };
  writeFileSync(join(artifactRoot, 'report.json'), `${JSON.stringify({ ...report, accessibilityEvidence }, null, 2)}
`);
  writeFileSync(join(artifactRoot, 'accessibility-regression.json'), `${JSON.stringify(accessibilityEvidence, null, 2)}
`);
  writeFileSync(join(artifactRoot, 'report.md'), renderBrowserQaMarkdown(report));
}

async function main(): Promise<void> {
  rmSync(artifactRoot, { recursive: true, force: true });
  mkdirSync(screenshotRoot, { recursive: true });
  mkdirSync(backupRoot, { recursive: true });
  let executable = 'browser-not-started';
  let apiPort = 0;
  let clientPort = 0;
  let baseUrl = 'http://127.0.0.1:0/';
  let api: ApiFixture | null = null;
  let clientServer: Server | null = null;
  let browser: Browser | null = null;
  let exitCode = 1;

  try {
    executable = chooseBrowserExecutable();
    log(`browser executable: ${executable}`);
    runClientBuild();

    apiPort = await fixturePort('KASIR_QA_API_PORT');
    clientPort = await fixturePort('KASIR_QA_CLIENT_PORT');
    if (apiPort === clientPort) throw new Error('browser QA API and client ports must be distinct');
    baseUrl = `http://127.0.0.1:${clientPort}/`;
    api = startApi(apiPort, 1);
    await api.ready;
    clientServer = serveClient(clientPort, apiPort);
    await waitForServerListening(clientServer);
    browser = await chromium.launch({ executablePath: executable, headless: true });

    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    wireEvidence(page, 'setup-and-smoke');
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Buat akun owner toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.screenshot({ path: join(artifactRoot, 'screenshots/auth-setup.png'), fullPage: true });
    await page.getByLabel('Username').fill('qaowner');
    await page.getByLabel('Nama tampilan').fill('QA Owner');
    await page.getByLabel('Password', { exact: true }).fill('browser-qa-pass-1');
    await page.getByLabel('Konfirmasi password').fill('browser-qa-pass-1');
    await page.getByLabel('Nama perangkat').fill('QA browser backoffice');
    await page.getByLabel('ID lokasi').fill('1');
    await page.getByRole('button', { name: 'Buat owner pertama' }).click();
    await page.getByText('Scan item pertama untuk mulai transaksi.').waitFor({ state: 'visible', timeout: 10000 });

    log('provisioning ephemeral backup control-plane fixture');
    await stopApi(api);
    provisionBackupFixture();
    api = startApi(apiPort, 2);
    await api.ready;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Scan item pertama untuk mulai transaksi.').waitFor({ state: 'visible', timeout: 10000 });

    // Exact-money fixture: seed a purchase cost layer with non-zero sen so opname
    // valuation evidence can prove exact minor formatting end-to-end. ten units of
    // BUKU-38 at Rp5.500,55/unit (550055 minor) — inventory-side only, no sale.
    const opnameFixture = new DatabaseSync(fixtureDb);
    opnameFixture.prepare(`INSERT INTO movements(
      type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
    ) VALUES ('purchase',2,10,NULL,1,NULL,'qa-fixture-device','browser-qa-opname-purchase-sen',5500.55,NULL,NULL,NULL,'stok awal QA opname sen','qa-fixture',10000000,550055)`).run();
    opnameFixture.close();

    log('capturing interactive customer master/type/tier/contact journey');
    await captureCustomerJourney(page);
    await prepareFraudEvidence(page);
    await preparePiutangEvidence(page);
    await page.evaluate(() => { window.location.hash = '#/kasir'; });
    await page.getByText('Scan item pertama untuk mulai transaksi.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });

    const specErrors = validateSmokeSurfaceSpecs(smokeSurfaceSpecs);
    if (specErrors.length > 0) throw new Error(`invalid browser QA smoke plan: ${specErrors.join('; ')}`);
    const captures = expandSmokeCaptures(smokeSurfaceSpecs);
    log(`capturing ${captures.length} deterministic surface/viewport smoke states`);
    for (const capture of captures) await captureSurface(page, capture);

    await captureBackupRestoreEdgeEvidence(page);
    await captureAccessibilityRegressionEvidence(page);
    await captureCartDraftRecoveryEvidence(page);

    log('capturing interactive refund return journey');
    const fixture = new DatabaseSync(fixtureDb);
    fixture.prepare(`INSERT INTO movements(
      type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
    ) VALUES ('purchase',1,20,NULL,1,NULL,'qa-fixture-device','browser-qa-refund-purchase',8000,NULL,NULL,NULL,'stok awal QA refund','qa-fixture',20000000,800000)`).run();
    fixture.close();
    const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
    const csrfToken = String(mePayload.csrfToken);
    const drawer = await fixtureApi(page, { method: 'POST', path: '/api/drawer/open', csrfToken, body: { locationId: 1, openingFloat: 100000, idempotencyKey: 'browser-qa-refund-drawer-open' } });
    const cashSessionId = Number(drawer.sessionId);
    async function postSale(kind: 'cash' | 'qris'): Promise<string> {
      // Fractional scale-6 quantities at list price produce exact whole-sen
      // totals without needing a price-override approval — sale totals must be
      // minor-exact or the exact-money returnable contract rejects the struk.
      // cash 12000 x 1.000005 = 1200006 minor (Rp12.000,06) and qris
      // 12000 x 2.00001 = 2400012 minor (Rp24.000,12) are exact in both decimal
      // and float arithmetic, and the browser fixture posts the exact wire contract end to end.
      const sen = kind === 'cash'
        ? { qtyExact: '1.000005', amountMinor: '1200006' }
        : { qtyExact: '2.00001', amountMinor: '2400012' };
      const result = await fixtureApi(page, {
        method: 'POST', path: '/api/sales', csrfToken,
        body: {
          locationId: 1,
          cashSessionId,
          idempotencyKey: `browser-qa-refund-sale-${kind}`,
          lines: [{ itemId: 1, qtyExact: sen.qtyExact, unitPriceMinor: '1200000', discountPercentExact: '0' }],
          payments: [{ channelCode: kind, amountMinor: sen.amountMinor, ...(kind === 'qris' ? { bankId: 1 } : {}) }],
        },
      });
      return String(result.refId);
    }
    const cashSaleRef = await postSale('cash');
    const qrisSaleRef = await postSale('qris');
    await page.evaluate(() => { window.location.hash = '#/kasir'; });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Scan item pertama untuk mulai transaksi.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await captureRefundReturnJourney(page, { cashSaleRef, qrisSaleRef });
    await captureMultiUserDraftIsolationEvidence(page, { refundCashSessionId: cashSessionId });
    await context.close();

    const loginContext = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const loginPage = await loginContext.newPage();
    wireEvidence(loginPage, 'login-shell');
    let releaseAuthStatus!: () => void;
    const authStatusGate = new Promise<void>((resolveGate) => { releaseAuthStatus = resolveGate; });
    await loginPage.route('**/api/auth/status', async (route) => {
      await authStatusGate;
      await route.continue();
    });
    await loginPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await loginPage.getByText('Memeriksa sesi dan status toko').waitFor({ state: 'visible', timeout: 5000 });
    await loginPage.screenshot({ path: join(artifactRoot, 'screenshots/auth-loading.png'), fullPage: true });
    releaseAuthStatus();
    await loginPage.getByRole('heading', { name: 'Masuk ke toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await loginPage.getByLabel('Username').first().fill('qaowner');
    await loginPage.getByLabel('Password').first().fill('wrong-password-1');
    await loginPage.getByRole('button', { name: 'Masuk', exact: true }).click();
    await loginPage.getByRole('alert').first().waitFor({ state: 'visible', timeout: 10000 });
    await loginPage.getByText('username atau password tidak cocok.', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await loginPage.screenshot({ path: join(artifactRoot, 'screenshots/auth-login-error.png'), fullPage: true });
    surfaces.push({
      name: 'auth-login-shell', viewport: 'desktop', screenshot: 'screenshots/auth-login-error.png',
      antiSlop: await scanRenderedPage(loginPage), focusVisible: 'not-testable', navHeight: await navigationChromeHeight(loginPage), scrollWidth: await documentScrollWidth(loginPage), visibleText: ['Masuk ke toko', 'username atau password tidak cocok.'],
    });
    await loginContext.close();

    for (const issue of knownProductIssues) {
      if (!usedKnownIssues.has(issue)) {
        fail(`stale known product issue entry: ${issue.surface}/${issue.viewport} ${issue.kind} (${issue.reference}) did not reproduce — remove or refresh the registry entry`);
      }
    }
    const fatalEvents = events.filter((event) =>
      event.kind === 'page-error'
      || (event.kind === 'console-error' && !event.message.includes('Failed to load resource: the server responded with a status of'))
      || event.kind === 'request-failed'
      || (event.kind === 'network-error' && (event.status ?? 0) >= 500));
    for (const event of fatalEvents) fail(`${event.kind}: ${event.message} ${event.url ?? ''}`.trim());
    const warningCount = surfaces.flatMap((surface) => surface.antiSlop).filter((finding) => finding.severity === 'warning').length;
    if (warningCount > 0) log(`anti-slop warnings recorded: ${warningCount}`);
    exitCode = failures.length === 0 ? 0 : 1;
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    writeFileSync(join(artifactRoot, 'fatal-error.txt'), `${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    if (clientServer !== null) await new Promise((resolveClose) => clientServer?.close(() => resolveClose(undefined)));
    try {
      if (api !== null) await stopApi(api);
    } catch (error) {
      exitCode = 1;
      fail(error instanceof Error ? error.message : String(error));
    }
    writeReport(executable, baseUrl, apiPort, clientPort);
  }
  log(failures.length === 0 ? `PASS artifacts: ${artifactRoot}` : `completed with ${failures.length} failure(s); artifacts: ${artifactRoot}`);
  process.exit(exitCode);
}

await main();
