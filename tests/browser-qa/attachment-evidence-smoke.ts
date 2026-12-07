/**
 * Task 7 browser smoke evidence for the owner payment-evidence surface.
 * Boots the real API in-process with a seeded evidence scenario (missing
 * allocation, duplicate blob across targets, unreviewed queue), builds the
 * production client, and captures desktop+mobile review flows in a real
 * browser. Artifacts land in artifacts/attachment-smoke/.
 */
import { createServer as createTcpServer } from 'node:net';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { applyMigrations } from '../../src/db/schema.ts';
import { createServer as createApiServer } from '../../src/server/http.ts';
import { ensureDevSeed } from '../../src/server/seed.ts';
import { chooseBrowserExecutable } from './browser-discovery.ts';

const root = process.cwd();
const artifactRoot = resolve(root, 'artifacts/attachment-smoke');
const clientDist = join(artifactRoot, 'client-dist');

// --- minimal valid PNG encoder (truecolor, no filtering) ---
const CRC_TABLE = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();
function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = (CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)) >>> 0;
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
function encodePng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel(x, y);
      raw[rowStart + 1 + x * 3] = r;
      raw[rowStart + 2 + x * 3] = g;
      raw[rowStart + 3 + x * 3] = b;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function evidenceImage(hue: 'amber' | 'teal'): string {
  const png = encodePng(240, 150, (x, y) => {
    if (hue === 'amber') {
      const band = y > 100 ? [92, 63, 16] : y > 30 ? [214, 158, 46] : [240, 214, 170];
      const digit = x > 30 && x < 210 && y > 45 && y < 95 && (x + y) % 7 < 3 ? [40, 32, 20] : band;
      return digit as [number, number, number];
    }
    const band = y > 100 ? [20, 60, 58] : y > 30 ? [45, 130, 120] : [200, 230, 222];
    const digit = x > 30 && x < 210 && y > 45 && y < 95 && (x - y) % 9 < 4 ? [24, 32, 30] : band;
    return digit as [number, number, number];
  });
  return png.toString('base64');
}

async function freePort(): Promise<number> {
  return await new Promise((resolvePort, rejectPort) => {
    const server = createTcpServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') { server.close(); rejectPort(new Error('no port')); return; }
      const port = address.port;
      server.close(() => resolvePort(port));
    });
  });
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

function serveClient(clientPort: number, apiPort: number): Server {
  const server = createServer((incoming, outgoing) => {
    if (incoming.url?.startsWith('/api/')) {
      const upstream = httpRequest({
        host: '127.0.0.1', port: apiPort, method: incoming.method, path: incoming.url,
        headers: { ...incoming.headers, host: `127.0.0.1:${apiPort}` },
      }, (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      });
      upstream.on('error', () => { outgoing.writeHead(502); outgoing.end(); });
      incoming.pipe(upstream);
      return;
    }
    const url = new URL(incoming.url ?? '/', 'http://fixture.local');
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const requested = resolve(clientDist, `.${pathname}`);
    const file = requested.startsWith(`${clientDist}${sep}`) && existsSync(requested) ? requested : join(clientDist, 'index.html');
    outgoing.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    outgoing.end(readFileSync(file));
  });
  server.listen(clientPort, '127.0.0.1');
  return server;
}

async function apiCall(port: number, method: string, path: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; json: any; setCookies: string[] }> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookies = typeof (response.headers as { getSetCookie?: () => string[] }).getSetCookie === 'function'
    ? (response.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
    : [];
  return { status: response.status, json: await response.json().catch(() => null), setCookies };
}

function sha256Hex(value: string): string {
  // CSRF derivation mirrors src/server/router.ts deriveCsrfToken exactly.
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function main(): Promise<void> {
  rmSync(artifactRoot, { recursive: true, force: true });
  mkdirSync(join(artifactRoot, 'screenshots'), { recursive: true });
  const dataRoot = join(artifactRoot, 'data');
  mkdirSync(dataRoot, { recursive: true });
  process.env.KASIR_DATA_ROOT = dataRoot;

  // Build the production client once.
  const { spawnSync } = await import('node:child_process');
  const build = spawnSync(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', clientDist, '--emptyOutDir'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' },
  });
  writeFileSync(join(artifactRoot, 'client-build.log'), `${build.stdout ?? ''}\n${build.stderr ?? ''}`);
  if (build.status !== 0) throw new Error('vite build failed');

  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  ensureDevSeed(db);
  const api = createApiServer(db);
  const apiPort = await freePort();
  await new Promise<void>((resolveListen) => api.listen(apiPort, '127.0.0.1', resolveListen));

  // Bootstrap the owner over HTTP so seeded evidence can use exact credentials.
  const boot = await apiCall(apiPort, 'POST', '/api/auth/bootstrap-owner', {
    username: 'owner', displayName: 'Owner Bukti', password: 'owner smoke password', deviceName: 'backoffice owner', locationId: 1,
  }, {});
  if (boot.status !== 201) throw new Error(`bootstrap failed: ${JSON.stringify(boot.json)}`);
  const sessionCookie = boot.setCookies;

  // Seed three sales: allocation 91 stays without evidence (missing), 92 and 93
  // receive byte-identical evidence (duplicate across targets), 94 receives a
  // distinct image so the queue has a non-duplicate row as well.
  const ownerUser = boot.json.user.id as string;
  const ownerDevice = boot.json.device.id as string;
  db.prepare('INSERT INTO cash_sessions(id,location_id,cashier_id,opening_float,device_id,open_idempotency_key) VALUES (1,1,?,0,?,\'smoke-open\')').run(ownerUser, ownerDevice);
  const sales: Array<[string, number, number, string, number]> = [
    ['sale-smoke-missing', 91, 15750, 'qris', 11],
    ['sale-smoke-dup-a', 92, 8200, 'qris', 12],
    ['sale-smoke-dup-b', 93, 8200, 'transfer_debit', 13],
    ['sale-smoke-plain', 94, 46000, 'qris', 14],
  ];
  for (const [ref, allocation, amount, channel, minute] of sales) {
    db.prepare('INSERT INTO sale_documents(ref_id,idempotency_key,location_id,cash_session_id,total,total_paid,change_amount,actor_id,device_id,created_at) VALUES (?,?,1,1,?,?,0,?,?,?)')
      .run(ref, `sk-${ref}`, amount / 100, amount / 100, ownerUser, ownerDevice, `2026-01-05T09:${String(minute)}:00.000Z`);
    db.prepare('INSERT INTO payment_allocations(id,sale_ref,channel_code,bank_id,amount,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(allocation, ref, channel, null, amount / 100, `pa-${ref}`, `2026-01-05T09:${String(minute)}:01.000Z`);
  }

  // Uploads ride the real API with the bootstrapped session cookies.
  const cookieHeader = Array.isArray(sessionCookie) ? sessionCookie.map((c: string) => c.split(';')[0]).join('; ') : '';
  const sessionToken = /ks_session=([^;]+)/.exec(cookieHeader)?.[1] ?? '';
  const csrf = sha256Hex(`${sessionToken}:csrf`);
  const authHeaders = { cookie: cookieHeader, 'x-csrf-token': csrf };
  const duplicateBytes = evidenceImage('amber');
  const plainBytes = evidenceImage('teal');
  let uploadCount = 0;
  for (const [allocation, bytes] of [[92, duplicateBytes], [93, duplicateBytes], [94, plainBytes]] as Array<[number, string]>) {
    uploadCount += 1;
    const created = await apiCall(apiPort, 'POST', '/api/attachments', {
      idempotencyKey: `smoke-upload-${uploadCount}`,
      target: { type: 'payment_allocation', id: String(allocation) },
      purpose: 'payment_evidence',
      fileName: `bukti-${allocation}.png`,
      captureSource: 'mobile_camera',
      mimeType: 'image/png',
      bytesBase64: bytes,
    }, authHeaders);
    if (created.status !== 201) throw new Error(`upload for allocation ${allocation} failed: ${JSON.stringify(created.json)}`);
  }

  const clientPort = await freePort();
  const client = serveClient(clientPort, apiPort);
  await new Promise<void>((resolveListen) => client.once('listening', resolveListen));
  const baseUrl = `http://127.0.0.1:${clientPort}/`;
  const executable = chooseBrowserExecutable();
  const browser = await chromium.launch({ executablePath: executable, headless: true });
  const events: string[] = [];
  const failures: string[] = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    page.on('console', (message) => { if (message.type() === 'error') events.push(`console: ${message.text()}`); });
    page.on('pageerror', (error) => events.push(`pageerror: ${error.message}`));

    // Log in through the real UI: the owner already exists, so the shell shows login.
    // The bootstrap device cookie is bound to the API session, so reuse the API-side
    // cookie jar by injecting it into the browser context instead of re-logging in.
    await context.addCookies(
      cookieHeader.split('; ').filter(Boolean).map((pair) => {
        const [name, value] = pair.split('=');
        return { name: name!, value: value!, url: baseUrl };
      }),
    );

    await page.goto(`${baseUrl}#/admin/attachments`, { waitUntil: 'domcontentloaded' });
    await page.getByText('Bukti pembayaran', { exact: false }).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('sale-smoke-dup-a', { exact: false }).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    await page.screenshot({ path: join(artifactRoot, 'screenshots/queue-desktop.png'), fullPage: true });

    // Missing evidence section is operational exception copy, never fraud copy.
    await page.getByText('Bukti belum terlampir', { exact: false }).first().waitFor({ state: 'visible', timeout: 8000 });
    await page.getByText('sale-smoke-missing', { exact: false }).first().waitFor({ state: 'visible', timeout: 8000 });
    const pageText = await page.evaluate(() => document.body.innerText);
    if (/fraud verdict|terverifikasi|verified|settled\b/i.test(pageText)) failures.push('forbidden verified/settled/fraud vocabulary found on screen');
    if (!pageText.includes('bukan indikasi fraud')) failures.push('missing operational-exception copy absent');

    // Open the duplicate-flagged row: detail must show bytes image + duplicate warning.
    await page.getByRole('button', { name: /Review bukti/ }).first().click();
    await page.getByText('Byte identik juga terhubung', { exact: false }).first().waitFor({ state: 'visible', timeout: 8000 });
    const img = page.locator('img.attachment-evidence-image');
    await img.waitFor({ state: 'visible', timeout: 8000 });
    const imageLoaded = await img.evaluate((element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0);
    if (!imageLoaded) failures.push('evidence bytes image did not load in detail panel');
    const detailText = await page.evaluate(() => document.body.innerText);
    if (/verified|settled/i.test(detailText)) failures.push('exact verified/settled tokens present in review detail copy');
    await page.screenshot({ path: join(artifactRoot, 'screenshots/detail-desktop.png'), fullPage: true });

    // Exercise the review mutation with exact state vocabulary.
    await page.getByLabel('Alasan / catatan').fill('Bukti jelas terbaca');
    await page.getByRole('button', { name: 'Simpan review' }).click();
    await page.getByText('Review tersimpan sebagai accepted_as_evidence', { exact: false }).first().waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    await page.screenshot({ path: join(artifactRoot, 'screenshots/review-saved-desktop.png'), fullPage: true });

    // Mobile layout evidence.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByText('Antrean review', { exact: false }).first().waitFor({ state: 'visible', timeout: 8000 });
    await page.screenshot({ path: join(artifactRoot, 'screenshots/queue-mobile.png'), fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) failures.push('mobile viewport has horizontal overflow');

    await context.close();
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  } finally {
    await browser.close().catch(() => undefined);
    client.close();
    api.closeAllConnections();
    await new Promise<void>((resolveClose) => api.close(() => resolveClose()));
    db.close();
    delete process.env.KASIR_DATA_ROOT;
  }

  writeFileSync(join(artifactRoot, 'smoke-report.json'), `${JSON.stringify({ pass: failures.length === 0, failures, runtimeErrors: events }, null, 2)}\n`);
  if (failures.length > 0 || events.some((event) => event.startsWith('pageerror'))) {
    console.error(`[attachment-smoke] FAIL failures=${failures.join('; ') || '(none)'} runtimeErrors=${events.join('; ') || '(none)'}`);
    process.exit(1);
  }
  console.log(`[attachment-smoke] PASS artifacts: ${artifactRoot}`);
  process.exit(0);
}

await main();
