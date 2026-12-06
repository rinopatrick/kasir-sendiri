import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { mkdirSync, rmSync, writeFileSync, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { createServer as createTcpServer } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { chooseBrowserExecutable } from './browser-discovery.ts';

interface QaEvent {
  kind: 'console-error' | 'page-error' | 'network-error' | 'request-failed';
  message: string;
  url?: string;
  status?: number;
}

interface AntiSlopFinding {
  severity: 'error' | 'warning';
  kind: string;
  message: string;
}

interface SurfaceResult {
  name: string;
  viewport: 'desktop' | 'mobile';
  screenshot: string;
  antiSlop: AntiSlopFinding[];
  focusVisible: boolean | 'not-testable';
  visibleText: string[];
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

function startApi(apiPort: number): ChildProcess {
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
  return child;
}

async function waitForHttp(url: string, timeoutMs = 15000): Promise<void> {
  const started = Date.now();
  let lastError: unknown = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error(`timed out waiting for ${url}: ${String(lastError)}`);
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

async function scanRenderedPage(page: Page): Promise<AntiSlopFinding[]> {
  return await page.evaluate(() => {
    type Finding = { severity: 'error' | 'warning'; kind: string; message: string };
    const findings: Finding[] = [];
    const visible = (element: Element): boolean => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      findings.push({
        severity: 'error',
        kind: 'horizontal-overflow',
        message: `document scrollWidth ${document.documentElement.scrollWidth}px exceeds viewport ${window.innerWidth}px`,
      });
      const offenders = Array.from(document.querySelectorAll('body *'))
        .filter((element) => visible(element))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return { element, right: rect.right, width: rect.width };
        })
        .filter((entry) => entry.right > window.innerWidth + 1);
      const offenderElements = new Set(offenders.map((entry) => entry.element));
      const leafOffenders = offenders.filter((entry) => !Array.from(entry.element.querySelectorAll('*')).some((child) => offenderElements.has(child)));
      const diagnosticOffenders = (leafOffenders.length > 0 ? leafOffenders : offenders)
        .sort((a, b) => b.right - a.right)
        .slice(0, 8);
      for (const offender of diagnosticOffenders) {
        const element = offender.element;
        const label = `${element.tagName.toLowerCase()}${element.className ? `.${String(element.className).trim().replaceAll(/\s+/g, '.')}` : ''}`;
        const text = (element.textContent ?? '').trim().replaceAll(/\s+/g, ' ').slice(0, 80);
        findings.push({
          severity: 'error',
          kind: 'horizontal-overflow-offender',
          message: `${label} right ${Math.round(offender.right)}px width ${Math.round(offender.width)}px: "${text}"`,
        });
      }
    }

    const textLeaves = Array.from(document.querySelectorAll('main *'))
      .filter((element) => element.children.length === 0 && visible(element) && (element.textContent ?? '').trim().length > 0)
      .slice(0, 350);
    const insidePositionedOverlay = (element: Element): boolean => {
      let current: Element | null = element;
      while (current) {
        const position = window.getComputedStyle(current).position;
        if (position === 'fixed' || position === 'sticky') return true;
        current = current.parentElement;
      }
      return false;
    };
    let overlapCount = 0;
    for (let leftIndex = 0; leftIndex < textLeaves.length && overlapCount < 8; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < textLeaves.length && overlapCount < 8; rightIndex += 1) {
        const left = textLeaves[leftIndex];
        const right = textLeaves[rightIndex];
        const intentionalOverlayPair = insidePositionedOverlay(left) !== insidePositionedOverlay(right);
        const a = left.getBoundingClientRect();
        const b = right.getBoundingClientRect();
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (!intentionalOverlayPair && x > 3 && y > 3) {
          overlapCount += 1;
          findings.push({
            severity: 'warning',
            kind: 'possible-text-overlap',
            message: `"${(left.textContent ?? '').trim().slice(0, 60)}" overlaps "${(right.textContent ?? '').trim().slice(0, 60)}"`,
          });
        }
      }
    }

    const parseColor = (value: string): [number, number, number, number] | null => {
      const match = /rgba?\(([^)]+)\)/.exec(value);
      if (!match) return null;
      const parts = match[1].split(',').map((part) => Number(part.trim()));
      if (parts.length < 3 || parts.slice(0, 3).some((part) => Number.isNaN(part))) return null;
      return [parts[0], parts[1], parts[2], parts[3] ?? 1];
    };
    const luminance = ([r, g, b]: [number, number, number, number]): number => {
      const channel = (value: number): number => {
        const normalized = value / 255;
        return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    for (const element of textLeaves.slice(0, 160)) {
      const style = getComputedStyle(element);
      const foreground = parseColor(style.color);
      if (foreground === null || foreground[3] === 0) continue;
      let background: [number, number, number, number] | null = null;
      let current: Element | null = element;
      while (current !== null) {
        const candidate = parseColor(getComputedStyle(current).backgroundColor);
        if (candidate !== null && candidate[3] > 0.75) {
          background = candidate;
          break;
        }
        current = current.parentElement;
      }
      if (background === null) continue;
      const lighter = Math.max(luminance(foreground), luminance(background));
      const darker = Math.min(luminance(foreground), luminance(background));
      const ratio = (lighter + 0.05) / (darker + 0.05);
      if (ratio < 3) {
        findings.push({
          severity: 'warning',
          kind: 'low-contrast',
          message: `"${(element.textContent ?? '').trim().slice(0, 60)}" contrast ratio ${ratio.toFixed(2)}:1`,
        });
      }
    }
    return findings;
  });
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
  await page.waitForFunction(() => !document.querySelector('.loading'), undefined, { timeout: 8000 }).catch(() => undefined);
}

async function captureSurface(page: Page, input: {
  name: string;
  viewport: 'desktop' | 'mobile';
  hash?: string;
  expectedText: string;
  visibleText: string[];
}): Promise<void> {
  await page.setViewportSize(input.viewport === 'desktop' ? { width: 1366, height: 900 } : { width: 390, height: 844 });
  if (input.hash !== undefined) {
    await page.evaluate((hash) => { window.location.hash = hash; }, input.hash);
  }
  await page.getByText(input.expectedText, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  await settle(page);
  const antiSlop = await scanRenderedPage(page);
  const focusVisible = input.name === 'kasir' || input.name === 'akuntansi' ? await keyboardFocusEvidence(page) : 'not-testable';
  const screenshot = join('screenshots', `${input.name}-${input.viewport}.png`);
  await page.screenshot({ path: join(artifactRoot, screenshot), fullPage: true });
  surfaces.push({ ...input, screenshot, antiSlop, focusVisible });
  for (const finding of antiSlop) {
    if (finding.severity === 'error') fail(`${input.name}/${input.viewport}: ${finding.kind}: ${finding.message}`);
  }
  if (focusVisible === false) fail(`${input.name}/${input.viewport}: keyboard focus has no visible outline or shadow`);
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
  writeFileSync(join(artifactRoot, 'report.md'), [
    '# Browser QA report', '',
    `Pass: ${report.pass}`, `Browser: ${executable}`, `Client: ${baseUrl}`, '',
    '## Screenshots',
    ...report.screenshots.map((screenshot) => `- ${screenshot}`), '',
    '## Failures',
    ...(failures.length === 0 ? ['- none'] : failures.map((failure) => `- ${failure}`)), '',
    '## Network/runtime events',
    ...(events.length === 0 ? ['- none'] : events.map((event) => `- ${event.kind}: ${event.message} ${event.url ?? ''}`)), '',
  ].join('\n'));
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
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/auth/status`);
    clientServer = serveClient(clientPort, apiPort);
    await waitForHttp(baseUrl);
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

    await captureSurface(page, { name: 'kasir', viewport: 'desktop', expectedText: 'Scan item pertama', visibleText: ['Scan item pertama untuk mulai transaksi.', 'Pembayaran'] });
    await captureSurface(page, { name: 'kasir', viewport: 'mobile', expectedText: 'Scan item pertama', visibleText: ['Scan item pertama untuk mulai transaksi.', 'Pembayaran'] });
    await captureSurface(page, { name: 'stok', viewport: 'desktop', hash: '#/stok', expectedText: 'Kartu Stok', visibleText: ['Stok', 'Kartu Stok'] });
    await captureSurface(page, { name: 'akuntansi', viewport: 'desktop', hash: '#/akuntansi', expectedText: 'Laporan akuntansi', visibleText: ['Laporan akuntansi', 'Daftar jurnal', 'Pengecualian selisih kas'] });
    await captureSurface(page, { name: 'akuntansi', viewport: 'mobile', hash: '#/akuntansi', expectedText: 'Laporan akuntansi', visibleText: ['Laporan akuntansi', 'Daftar jurnal'] });
    await captureSurface(page, { name: 'piutang', viewport: 'desktop', hash: '#/piutang', expectedText: 'Piutang', visibleText: ['Piutang', 'Ringkasan bucket pengingat'] });
    await captureSurface(page, { name: 'backup', viewport: 'desktop', hash: '#/admin/backup', expectedText: 'Restore produksi belum aktif', visibleText: ['Backup', 'Restore produksi belum aktif', 'Belum ada backup manual'] });
    await context.close();

    const loginContext = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const loginPage = await loginContext.newPage();
    wireEvidence(loginPage, 'login-shell');
    await loginPage.route('**/api/auth/status', async (route) => {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
      await route.continue();
    });
    await loginPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await loginPage.getByText('Memeriksa sesi dan status toko').waitFor({ state: 'visible', timeout: 5000 });
    await loginPage.screenshot({ path: join(artifactRoot, 'screenshots/auth-loading.png'), fullPage: true });
    await loginPage.getByRole('heading', { name: 'Masuk ke toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await loginPage.getByLabel('Username').first().fill('qaowner');
    await loginPage.getByLabel('Password').first().fill('wrong-password-1');
    await loginPage.getByRole('button', { name: 'Masuk', exact: true }).click();
    await loginPage.getByRole('alert').first().waitFor({ state: 'visible', timeout: 10000 });
    await loginPage.screenshot({ path: join(artifactRoot, 'screenshots/auth-login-error.png'), fullPage: true });
    surfaces.push({
      name: 'auth-login-shell', viewport: 'desktop', screenshot: 'screenshots/auth-login-error.png',
      antiSlop: await scanRenderedPage(loginPage), focusVisible: 'not-testable', visibleText: ['Masuk ke toko', 'Login gagal'],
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
    api.kill();
  }
  log(failures.length === 0 ? `PASS artifacts: ${artifactRoot}` : `completed with ${failures.length} failure(s); artifacts: ${artifactRoot}`);
  process.exit(exitCode);
}

await main();
