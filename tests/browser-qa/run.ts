import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { mkdirSync, rmSync, writeFileSync, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { createServer as createTcpServer } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { DatabaseSync } from 'node:sqlite';
import { chooseBrowserExecutable } from './browser-discovery.ts';
import { analyzeRenderedPage, type AntiSlopFinding, type RenderedPageSnapshot } from './render-analysis.ts';
import { expandSmokeCaptures, smokeSurfaceSpecs, validateSmokeSurfaceSpecs, type SmokeCaptureSpec } from './smoke-plan.ts';
import { renderBrowserQaMarkdown } from './report.ts';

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
  visibleText: readonly string[];
}

const root = process.cwd();
const artifactRoot = resolve(root, 'artifacts/browser-qa/latest');
const screenshotRoot = join(artifactRoot, 'screenshots');
const clientDist = join(artifactRoot, 'client-dist');
const fixtureDb = join(artifactRoot, 'fixture.db');
const backupRoot = join(artifactRoot, 'backups');
const events: QaEvent[] = [];
const surfaces: SurfaceResult[] = [];
const failures: string[] = [];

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

function startApi(apiPort: number): { child: ChildProcess; ready: Promise<void> } {
  log(`starting API fixture on 127.0.0.1:${apiPort}`);
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: root,
    env: {
      ...process.env,
      KASIR_DB: fixtureDb,
      KASIR_BACKUP_ROOT: backupRoot,
      PORT: String(apiPort),
      KASIR_HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.pipe(createWriteStream(join(artifactRoot, 'api.stdout.log')));
  child.stderr?.pipe(createWriteStream(join(artifactRoot, 'api.stderr.log')));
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
      void response.text().then((body) => {
        events.push({ kind: 'network-error', message: `[${label}] HTTP ${response.status()} body: ${body.slice(0, 700)}`, url: response.url(), status: response.status() });
      }).catch(() => undefined);
    }
  });
  page.on('requestfailed', (request) => {
    events.push({ kind: 'request-failed', message: `[${label}] ${request.failure()?.errorText ?? 'request failed'}`, url: request.url() });
  });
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
        };
      });
    return {
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      overflowOffenders,
      textLeaves,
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

async function recordCurrentSurface(page: Page, input: {
  name: string;
  viewport: 'desktop' | 'mobile';
  visibleText: readonly string[];
  focusCheck?: boolean;
}): Promise<void> {
  await settle(page);
  for (const text of input.visibleText) {
    await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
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
    visibleText: input.visibleText,
  });
  for (const finding of antiSlop) {
    if (finding.severity === 'error') fail(`${input.name}/${input.viewport}: ${finding.kind}: ${finding.message}`);
  }
  if (focusVisible === false) fail(`${input.name}/${input.viewport}: keyboard focus has no visible outline or shadow`);
}

async function captureSurface(page: Page, input: SmokeCaptureSpec): Promise<void> {
  await page.setViewportSize(input.viewport === 'desktop' ? { width: 1366, height: 900 } : { width: 390, height: 844 });
  if (input.hash !== undefined) {
    await page.evaluate((hash) => { window.location.hash = hash; }, input.hash);
  }
  await page.getByText(input.expectedText, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  for (const preparation of input.preparations) {
    const target = page.getByRole(preparation.role, { name: preparation.name, exact: preparation.exact ?? false }).first();
    await target.waitFor({ state: 'visible', timeout: 10000 });
    await target.click();
    await page.getByText(preparation.thenVisibleText, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  }
  await recordCurrentSurface(page, input);
}

function seedInventoryFixture(): void {
  const db = new DatabaseSync(fixtureDb);
  try {
    const items = db.prepare("SELECT id, sku FROM items WHERE sku IN ('SP-59', 'BUKU-38') ORDER BY id").all() as Array<{ id: number; sku: string }>;
    if (items.length !== 2) throw new Error('browser QA inventory fixture items missing');
    for (const item of items) {
      db.prepare(`INSERT INTO movements(type, item_id, qty, from_loc, to_loc, ref_id, device_id, idempotency_key, unit_cost, actor_id, qty_scaled, unit_cost_minor)
        VALUES ('purchase', ?, 200, NULL, 1, ?, 'browser-qa-fixture', ?, 5000, 'browser-qa-fixture', 200000000, 500000)`)
        .run(item.id, `browser-qa-purchase-${item.sku}`, `browser-qa-purchase-${item.sku}`);
    }
  } finally {
    db.close();
  }
}

async function seedCreditCustomers(page: Page): Promise<void> {
  const seeded = await page.evaluate(async () => {
    const meResponse = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (!meResponse.ok) throw new Error(`auth/me failed with HTTP ${meResponse.status}`);
    const me = await meResponse.json() as { csrfToken?: string };
    if (typeof me.csrfToken !== 'string') throw new Error('auth/me did not provide a csrf token');
    const send = async (method: 'POST' | 'PATCH', path: string, body: unknown): Promise<Record<string, unknown>> => {
      const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': me.csrfToken! },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as Record<string, unknown>;
      if (!response.ok) throw new Error(`${method} ${path} failed with HTTP ${response.status}: ${String(payload.error ?? payload.code ?? 'unknown error')}`);
      return payload;
    };
    const dimensions = (action: 'warn' | 'block') => ({
      max_outstanding_amount: { limit: { mode: 'value', value: '10000000' }, action },
      max_open_document_count: { limit: { mode: 'unlimited', value: null }, action: 'allow' },
      max_overdue_days: { limit: { mode: 'unlimited', value: null }, action: 'allow' },
    });
    const create = async (code: string, displayName: string, action: 'warn' | 'block'): Promise<string> => {
      const customer = await send('POST', '/api/customers', { code, displayName });
      const customerId = String(customer.id);
      await send('PATCH', `/api/customers/${encodeURIComponent(customerId)}/credit-policy`, {
        creditEnabled: true,
        reason: 'browser QA credit fixture',
        dimensions: dimensions(action),
      });
      return customerId;
    };
    return {
      warnCustomerId: await create('QA-WARN', 'QA Warn Customer', 'warn'),
      blockCustomerId: await create('QA-BLOCK', 'QA Block Customer', 'block'),
    };
  });
  log(`credit fixture customers: warn=${seeded.warnCustomerId} block=${seeded.blockCustomerId}`);
}

async function openDrawerForCreditQa(page: Page): Promise<void> {
  await settle(page);
  const openButton = page.getByRole('button', { name: 'Buka Laci' });
  if ((await openButton.count()) === 0) return;
  await page.getByLabel('Modal awal').fill('0');
  await openButton.click();
  await page.getByText('Sesi laci', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
}

async function prepareCreditSale(page: Page, customerLabel: string): Promise<void> {
  await page.evaluate(() => { window.location.hash = '#/kasir'; });
  await page.getByLabel('Scan / kode item').waitFor({ state: 'visible', timeout: 10000 });
  await openDrawerForCreditQa(page);
  await page.getByLabel('Scan / kode item').fill('SP-59');
  await page.getByLabel('Qty').fill('10');
  await page.locator('.scan-form').getByRole('button', { name: 'Tambah' }).click();
  await page.getByText('rautan kenko besar SP-59').first().waitFor({ state: 'visible', timeout: 10000 });
  await page.getByLabel('Nominal Kredit').fill('120000');
  await page.getByLabel('Pelanggan kredit').selectOption({ label: customerLabel });
  await page.getByText('Default jatuh tempo', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
}

async function captureCreditSaleQa(page: Page): Promise<void> {
  log('capturing credit sale warning, receipt, block, and approval states');
  await page.setViewportSize({ width: 1366, height: 900 });
  await prepareCreditSale(page, 'QA Warn Customer · QA-WARN');
  await page.getByRole('button', { name: 'Evaluasi kredit' }).click();
  await page.getByText('Kredit dapat diposting, tetapi warning kebijakan akan tercatat.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await recordCurrentSurface(page, {
    name: 'kasir-credit-warning',
    viewport: 'desktop',
    visibleText: [
      'Kredit / membuat piutang — bukan uang masuk',
      'Kredit dapat diposting, tetapi warning kebijakan akan tercatat.',
      'Warning tidak memblokir',
      'Exposure global proyeksi',
      'dokumen terbuka lintas lokasi',
      'Sumber: global',
      'Rp120.000',
    ],
  });
  await page.getByRole('button', { name: 'Simpan Penjualan' }).click();
  await page.getByText('Hasil penjualan', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await recordCurrentSurface(page, {
    name: 'kasir-credit-receipt',
    viewport: 'desktop',
    visibleText: ['Hasil penjualan', 'Uang diterima', 'Dibiayai sebagai piutang', 'Kembalian', 'Dokumen piutang', 'Rp120.000'],
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await recordCurrentSurface(page, {
    name: 'kasir-credit-receipt',
    viewport: 'mobile',
    visibleText: ['Hasil penjualan', 'Uang diterima', 'Dibiayai sebagai piutang', 'Kembalian', 'Dokumen piutang', 'Rp120.000'],
  });

  await page.setViewportSize({ width: 1366, height: 900 });
  await prepareCreditSale(page, 'QA Block Customer · QA-BLOCK');
  await page.getByRole('button', { name: 'Evaluasi kredit' }).click();
  await page.getByText('Kredit melewati kebijakan pelanggan dan membutuhkan approval sebelum diposting.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await recordCurrentSurface(page, {
    name: 'kasir-credit-block-approval',
    viewport: 'desktop',
    visibleText: [
      'Kredit melewati kebijakan pelanggan dan membutuhkan approval sebelum diposting.',
      'Proyeksi total piutang melebihi limit outstanding pelanggan.',
      'Alasan permintaan approval',
      'Minta approval kredit',
    ],
  });
  await page.getByLabel('Alasan permintaan approval').fill('Browser QA: limit pelanggan sedang direview owner');
  await page.getByRole('button', { name: 'Minta approval kredit' }).click();
  await page.getByText('terkirim. Setelah approver menyetujui', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  await recordCurrentSurface(page, {
    name: 'kasir-credit-approval-requested',
    viewport: 'desktop',
    visibleText: ['terkirim. Setelah approver menyetujui', 'Approval ID', 'Kode approval'],
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await recordCurrentSurface(page, {
    name: 'kasir-credit-approval-requested',
    viewport: 'mobile',
    visibleText: ['terkirim. Setelah approver menyetujui', 'Approval ID', 'Kode approval'],
  });
  await page.setViewportSize({ width: 1366, height: 900 });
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
  };
  writeFileSync(join(artifactRoot, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(artifactRoot, 'report.md'), renderBrowserQaMarkdown(report));
}

async function main(): Promise<void> {
  rmSync(artifactRoot, { recursive: true, force: true });
  mkdirSync(screenshotRoot, { recursive: true });
  mkdirSync(backupRoot, { recursive: true });
  const executable = chooseBrowserExecutable();
  log(`browser executable: ${executable}`);
  runClientBuild();

  const apiPort = await freePort();
  const clientPort = await freePort();
  const api = startApi(apiPort);
  let clientServer: Server | null = null;
  let browser: Browser | null = null;
  let exitCode = 1;
  const baseUrl = `http://127.0.0.1:${clientPort}/`;

  try {
    await api.ready;
    seedInventoryFixture();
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
    await seedCreditCustomers(page);

    const specErrors = validateSmokeSurfaceSpecs(smokeSurfaceSpecs);
    if (specErrors.length > 0) throw new Error(`invalid browser QA smoke plan: ${specErrors.join('; ')}`);
    const captures = expandSmokeCaptures(smokeSurfaceSpecs);
    log(`capturing ${captures.length} deterministic surface/viewport smoke states`);
    for (const capture of captures) await captureSurface(page, capture);
    await captureCreditSaleQa(page);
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
      antiSlop: await scanRenderedPage(loginPage), focusVisible: 'not-testable', visibleText: ['Masuk ke toko', 'username atau password tidak cocok.'],
    });
    await loginContext.close();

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
    writeReport(executable, baseUrl, apiPort, clientPort);
    if (browser !== null) await browser.close().catch(() => undefined);
    if (clientServer !== null) await new Promise((resolveClose) => clientServer?.close(() => resolveClose(undefined)));
    api.child.kill();
  }
  log(failures.length === 0 ? `PASS artifacts: ${artifactRoot}` : `completed with ${failures.length} failure(s); artifacts: ${artifactRoot}`);
  process.exit(exitCode);
}

await main();
