import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createServer as createTcpServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { chromium, type Browser, type Page } from 'playwright-core';
import { chooseBrowserExecutable } from '../../tests/browser-qa/browser-discovery.ts';

const root = process.cwd();
const artifactRoot = resolve(root, 'artifacts/qa/final-supplemental-evidence-2026-12-11');
const screenshotRoot = join(artifactRoot, 'screenshots');
const clientDist = resolve(root, 'artifacts/qa/run-matrix-final-pass1-2026-12-11/client-dist');
const fixtureDb = join(artifactRoot, 'fixture.db');
const backupRoot = join(artifactRoot, 'backups');

if (existsSync(artifactRoot)) throw new Error(`artifact root already exists: ${artifactRoot}`);
mkdirSync(screenshotRoot, { recursive: true });
mkdirSync(backupRoot, { recursive: true });

const evidence: Record<string, unknown> = {
  startedAt: new Date().toISOString(),
  purpose: 'supplemental audit evidence for exact-money cashier rendering, populated customer exposure, and backup create failure after the final matrix run',
  assertions: [] as Array<{ name: string; pass: boolean; detail: string }>,
  screenshots: [] as string[],
};

function assertEvidence(name: string, condition: boolean, detail: string): void {
  (evidence.assertions as Array<{ name: string; pass: boolean; detail: string }>).push({ name, pass: condition, detail });
  if (!condition) throw new Error(`${name}: ${detail}`);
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

function startApi(apiPort: number): { child: ChildProcess; ready: Promise<void> } {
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
    timeout.addEventListener('abort', () => rejectReady(new Error('timed out waiting for API readiness')), { once: true });
    let stdoutTail = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutTail = `${stdoutTail}${chunk.toString('utf8')}`.slice(-4096);
      if (stdoutTail.includes('KasirSendiri API listening')) resolveReady();
    });
    child.once('exit', (code) => rejectReady(new Error(`API exited before readiness with code ${code}`)));
  });
  return { child, ready };
}

function readBody(input: import('node:http').IncomingMessage): Promise<Buffer> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    input.on('data', (chunk: Buffer) => chunks.push(chunk));
    input.on('end', () => resolveBody(Buffer.concat(chunks)));
    input.on('error', rejectBody);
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
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveClient(clientPort: number, apiPort: number): Server {
  const server = createServer(async (incoming, outgoing) => {
    try {
      if (incoming.url?.startsWith('/api/')) {
        const body = await readBody(incoming);
        const proxy = httpRequest({
          hostname: '127.0.0.1',
          port: apiPort,
          path: incoming.url,
          method: incoming.method,
          headers: { ...incoming.headers, host: `127.0.0.1:${apiPort}`, 'content-length': String(body.length) },
        }, (response) => {
          outgoing.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(outgoing);
        });
        proxy.on('error', () => {
          if (!outgoing.headersSent) outgoing.writeHead(502);
          outgoing.end();
        });
        proxy.end(body);
        return;
      }
      const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/') pathname = '/index.html';
      const file = resolve(clientDist, `.${pathname}`);
      if (!file.startsWith(clientDist) || !existsSync(file)) {
        outgoing.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        outgoing.end('not found');
        return;
      }
      outgoing.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      outgoing.end(readFileSync(file));
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end();
    }
  });
  server.listen(clientPort, '127.0.0.1');
  return server;
}

async function fixtureApi(page: Page, input: { method: 'GET' | 'POST' | 'PATCH'; path: string; body?: unknown; csrfToken?: string }): Promise<Record<string, unknown>> {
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
    if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(payload)}`);
    return payload;
  }, input);
}

async function fixtureApiRaw(page: Page, input: { method: 'GET' | 'POST' | 'PATCH'; path: string; body?: unknown; csrfToken?: string }): Promise<{ status: number; payload: Record<string, unknown> }> {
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
    return { status: response.status, payload };
  }, input);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(200);
  const file = join('screenshots', `${name}.png`);
  await page.screenshot({ path: join(artifactRoot, file), fullPage: true });
  (evidence.screenshots as string[]).push(file);
}

async function main(): Promise<void> {
  if (!existsSync(join(clientDist, 'index.html'))) throw new Error(`client-dist missing; run browser QA build first: ${clientDist}`);
  const apiPort = await freePort();
  const clientPort = await freePort();
  const api = startApi(apiPort);
  let clientServer: Server | null = null;
  let browser: Browser | null = null;
  try {
    await api.ready;
    clientServer = serveClient(clientPort, apiPort);
    await new Promise<void>((resolveListening, rejectListening) => {
      if (clientServer?.listening) return resolveListening();
      clientServer?.once('listening', () => resolveListening());
      clientServer?.once('error', rejectListening);
    });
    browser = await chromium.launch({ executablePath: chooseBrowserExecutable(), headless: true });
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    const baseUrl = `http://127.0.0.1:${clientPort}/`;
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Buat akun owner toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Username').fill('qaowner');
    await page.getByLabel('Nama tampilan').fill('QA Owner');
    await page.getByLabel('Password', { exact: true }).fill('browser-qa-pass-1');
    await page.getByLabel('Konfirmasi password').fill('browser-qa-pass-1');
    await page.getByLabel('Nama perangkat').fill('QA supplemental browser');
    await page.getByLabel('ID lokasi').fill('1');
    await page.getByRole('button', { name: 'Buat owner pertama' }).click();
    await page.getByText('Scan item pertama untuk mulai transaksi.').waitFor({ state: 'visible', timeout: 10000 });

    const stockFixture = new DatabaseSync(fixtureDb);
    stockFixture.prepare(`INSERT INTO movements(
      type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
    ) VALUES ('purchase',1,20,NULL,1,NULL,'qa-fixture-device','supplemental-pos-purchase',8000,NULL,NULL,NULL,'stok awal QA supplemental','qa-fixture',20000000,800000)`).run();
    stockFixture.close();

    await page.getByLabel('Modal awal').fill('100.000');
    await page.getByRole('button', { name: 'Buka Laci' }).click();
    await page.getByText('Sesi laci', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });

    await page.getByLabel('Scan / kode item').fill('SP-59');
    await page.getByLabel('Qty').fill('1,000005');
    await page.locator('.scan-form').getByRole('button', { name: 'Tambah' }).click();
    await page.getByText('Rp12.000,06', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Nominal Tunai').fill('12.100');
    await page.getByText('Rp99,94', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    const saleLineText = await page.locator('.sale-entry tbody tr').first().innerText();
    const paymentSummaryText = await page.locator('.payment-summary').innerText();
    evidence.cashierBeforeSubmit = { saleLineText, paymentSummaryText };
    assertEvidence('retail unit price hides trailing zero sen', saleLineText.includes('Rp12.000') && !saleLineText.includes('Rp12.000,00'), saleLineText);
    assertEvidence('retail nonzero sen subtotal visible', saleLineText.includes('Rp12.000,06'), saleLineText);
    assertEvidence('retail nonzero sen change visible', paymentSummaryText.includes('Rp99,94'), paymentSummaryText);
    assertEvidence('retail trailing zero payment hidden', paymentSummaryText.includes('Rp12.100') && !paymentSummaryText.includes('Rp12.100,00'), paymentSummaryText);
    await shot(page, 'cashier-exact-money-presubmit-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'cashier-exact-money-presubmit-mobile');
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.getByRole('button', { name: 'Simpan Penjualan' }).click();
    await page.getByText('Kembalian Rp99,94', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const saleNotice = await page.locator('.success-banner').first().innerText();
    evidence.cashierSaleNotice = saleNotice;
    assertEvidence('cashier sale success keeps nonzero sen change', saleNotice.includes('Kembalian Rp99,94'), saleNotice);
    await shot(page, 'cashier-exact-money-sale-success-desktop');
    const saleRef = /Penjualan (\S+) tersimpan/.exec(saleNotice)?.[1];
    if (saleRef === undefined) throw new Error(`sale ref missing from notice: ${saleNotice}`);

    await page.evaluate((hash) => { window.location.hash = hash; }, '#/retur');
    await page.getByText('Retur Penjualan', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Nomor struk').fill(saleRef);
    await page.getByRole('button', { name: 'Cari struk' }).click();
    await page.getByText(`Item struk ${saleRef}`, { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('checkbox', { name: /Pilih SP-59/ }).check();
    await page.getByLabel('Catatan alasan').fill('supplemental audit exact refund sen');
    await page.getByRole('button', { name: 'Simpan Retur' }).click();
    await page.getByText('Retur tersimpan immutable', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const refundText = await page.locator('body').innerText();
    evidence.refundSuccessContainsSen = refundText.includes('Rp12.000,06');
    assertEvidence('cashier refund exact nonzero sen visible', refundText.includes('Rp12.000,06'), 'body contains Rp12.000,06');
    await shot(page, 'refund-cashier-exact-sen-success-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'refund-cashier-exact-sen-success-mobile');
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.evaluate(() => { window.location.hash = '#/admin/retur'; });
    await page.getByText('Daftar retur', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('tr').filter({ hasText: saleRef }).getByRole('button', { name: 'Lihat chain' }).click();
    await page.getByText('Chain dokumen', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('Rp12.000,06', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await shot(page, 'refund-admin-chain-exact-sen-desktop');

    const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
    const csrfToken = String(mePayload.csrfToken);
    const customer = await fixtureApi(page, { method: 'POST', path: '/api/customers/inline', csrfToken, body: { displayName: 'QA Exposure Sen' } });
    const customerId = String(customer.id);
    await fixtureApi(page, {
      method: 'PATCH', path: `/api/customers/${encodeURIComponent(customerId)}/credit-policy`, csrfToken,
      body: { creditEnabled: true, defaultDueDays: 7, reason: 'supplemental audit mengaktifkan kredit exposure sen' },
    });
    const creditSale = await fixtureApi(page, {
      method: 'POST', path: '/api/sales', csrfToken,
      body: {
        locationId: 1,
        cashSessionId: 1,
        idempotencyKey: 'supplemental-credit-sale-sen',
        lines: [{ itemId: 1, qtyExact: '1.000005', unitPriceMinor: '1200000', discountPercentExact: '0' }],
        payments: [
          { channelCode: 'cash', amountMinor: '700000' },
          { channelCode: 'customer_credit', amountMinor: '500006' },
        ],
        credit: { customerId },
      },
    });
    evidence.creditSale = creditSale;
    assertEvidence('credit sale exact financed minor', creditSale.totalFinancedMinor === '500006', JSON.stringify(creditSale));

    await page.evaluate(() => { window.location.hash = '#/pelanggan?q=QA%20Exposure%20Sen'; });
    await page.getByRole('heading', { name: 'Pelanggan' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('QA Exposure Sen', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('link', { name: 'Buka detail' }).first().click();
    await page.getByRole('heading', { name: 'QA Exposure Sen', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('tab', { name: 'Kredit' }).click();
    await page.getByRole('heading', { name: 'Kredit dan exposure' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('Rp5.000,06', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    const customerFacts = await page.locator('.customer-facts').first().innerText();
    evidence.customerCreditFacts = customerFacts;
    assertEvidence('customer credit tab populated exposure exact nonzero sen', customerFacts.includes('Exposure') && customerFacts.includes('Rp5.000,06'), customerFacts);
    await shot(page, 'customer-exposure-populated-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'customer-exposure-populated-mobile');
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.getByRole('tab', { name: 'Evaluasi' }).click();
    await page.getByRole('heading', { name: 'Evaluasi kredit proyeksi' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('Rp5.000,06', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    const evaluationText = await page.locator('body').innerText();
    evidence.customerEvaluationExposureVisible = evaluationText.includes('Exposure saat ini') && evaluationText.includes('Rp5.000,06');
    assertEvidence('customer evaluation exposure exact nonzero sen', evaluationText.includes('Exposure saat ini') && evaluationText.includes('Rp5.000,06'), 'evaluation tab exposure');
    await shot(page, 'customer-evaluation-exposure-populated-desktop');

    await page.evaluate(() => { window.location.hash = '#/admin/backup'; });
    await page.getByRole('heading', { name: 'Backup' }).waitFor({ state: 'visible', timeout: 10000 });
    const backupProbe = await fixtureApiRaw(page, { method: 'POST', path: '/api/backups', csrfToken, body: {} });
    evidence.backupCreateProbe = backupProbe;
    await page.getByRole('button', { name: 'Buat backup manual' }).click();
    if (backupProbe.status >= 400) {
      await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
      evidence.backupUiError = await page.locator('.error-banner').first().innerText();
    } else {
      await page.locator('.success-banner').first().waitFor({ state: 'visible', timeout: 10000 });
      evidence.backupUiSuccess = await page.locator('.success-banner').first().innerText();
    }
    await shot(page, 'backup-manual-create-result-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'backup-manual-create-result-mobile');

    evidence.finishedAt = new Date().toISOString();
    writeFileSync(join(artifactRoot, 'probe-results.json'), `${JSON.stringify(evidence, null, 2)}\n`);
    await context.close();
  } finally {
    if (!existsSync(join(artifactRoot, 'probe-results.json'))) {
      evidence.finishedAt = new Date().toISOString();
      writeFileSync(join(artifactRoot, 'probe-results.json'), `${JSON.stringify(evidence, null, 2)}\n`);
    }
    if (browser !== null) await browser.close().catch(() => undefined);
    if (clientServer !== null) await new Promise((resolveClose) => clientServer?.close(() => resolveClose(undefined)));
    api.child.kill();
  }
}

await main();
console.log(`supplemental probe artifacts: ${artifactRoot}`);
