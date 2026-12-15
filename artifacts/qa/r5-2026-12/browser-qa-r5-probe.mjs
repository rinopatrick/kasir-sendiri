import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { chooseBrowserExecutable } from '../../../tests/browser-qa/browser-discovery.ts';

const root = process.cwd();
const outRoot = resolve(root, 'artifacts/qa/r5-2026-12/probe-evidence');
const runtimeRoot = resolve(root, 'artifacts/qa/r5-2026-12/probe-runtime');
const screenshotRoot = join(outRoot, 'screenshots');
const downloadRoot = join(outRoot, 'downloads');
const sourceDb = resolve(root, 'artifacts/browser-qa/latest/fixture.db');
const clientDist = resolve(root, 'artifacts/browser-qa/latest/client-dist');
const fixtureDb = join(runtimeRoot, 'fixture.db');
const backupRoot = join(runtimeRoot, 'backups');
const deviceSecret = 'browser-qa-r5-device-secret';
const ownerPassword = 'browser-qa-pass-1';
const evidence = {
  startedAt: new Date().toISOString(),
  assertions: [],
  failures: [],
  piutang: {},
  csv: {},
  mobileNav: { budgetPx: 180, routes: [] },
  consoleSweep: { errors: [], pageErrors: [], requestFailures: [], httpErrors: [] },
  artifacts: { screenshots: [], downloads: [] },
};
const consoleErrors = [];
const pageErrors = [];
const requestFailures = [];
const httpErrors = [];

function record(name, pass, details) {
  evidence.assertions.push({ name, pass, details });
  if (!pass) evidence.failures.push(`${name}: ${typeof details === 'string' ? details : JSON.stringify(details)}`);
  console.log(`[r5-probe] ${pass ? 'PASS' : 'FAIL'} ${name}${details === undefined ? '' : ` — ${typeof details === 'string' ? details : JSON.stringify(details)}`}`);
}

function fact(path, value) {
  const parts = path.split('.');
  let target = evidence;
  while (parts.length > 1) {
    const key = parts.shift();
    target[key] ??= {};
    target = target[key];
  }
  target[parts[0]] = value;
  return value;
}

async function freePort() {
  return await new Promise((resolvePort, rejectPort) => {
    const server = createTcpServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => port > 0 ? resolvePort(port) : rejectPort(new Error('no free port')));
    });
  });
}

function sqlPath(path) {
  return path.replaceAll(String.fromCharCode(92), '/').replaceAll("'", "''");
}

function consolidateFixture() {
  rmSync(runtimeRoot, { recursive: true, force: true });
  mkdirSync(runtimeRoot, { recursive: true });
  mkdirSync(backupRoot, { recursive: true });
  const source = new DatabaseSync(sourceDb);
  source.exec(`VACUUM INTO '${sqlPath(fixtureDb)}'`);
  source.close();
}

function patchFixtureCopy() {
  const db = new DatabaseSync(fixtureDb);
  const secretHash = createHash('sha256').update(deviceSecret, 'utf8').digest('hex');
  const deviceResult = db.prepare("UPDATE auth_devices SET secret_hash = ? WHERE name = 'QA browser backoffice' AND status = 'active'").run(secretHash);
  if (Number(deviceResult.changes) !== 1) throw new Error('expected exactly one active QA browser backoffice device in copied fixture');
  const customer = db.prepare("SELECT id, created_by_user_id FROM customers WHERE display_name = 'QA Piutang Sen'").get();
  if (customer === undefined) throw new Error('QA Piutang Sen customer missing in copied fixture');
  db.prepare(`INSERT INTO customer_contact_persons(
    id, customer_id, name, role_title, phone, email, is_primary, active, notes, created_by_user_id
  ) VALUES (?, ?, ?, ?, ?, NULL, 1, 1, ?, ?)`).run(
    'ctt-browser-qa-r5-whatsapp',
    customer.id,
    'QA WA Contact',
    'Pembelian',
    '0812 3456-7890',
    'Kontak utama untuk probe browser QA r5; hanya ditulis ke copy fixture',
    customer.created_by_user_id,
  );
  db.close();
}

function startApi(port) {
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: root,
    env: { ...process.env, KASIR_DB: fixtureDb, KASIR_BACKUP_ROOT: backupRoot, PORT: String(port), KASIR_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = { stdout: '', stderr: '' };
  child.stdout.on('data', (chunk) => { logs.stdout = `${logs.stdout}${chunk}`.slice(-12000); });
  child.stderr.on('data', (chunk) => { logs.stderr = `${logs.stderr}${chunk}`.slice(-12000); });
  const ready = new Promise((resolveReady, rejectReady) => {
    const timer = setTimeout(() => rejectReady(new Error(`API readiness timeout; stderr=${logs.stderr}`)), 15000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString('utf8').includes('KasirSendiri API listening')) {
        clearTimeout(timer);
        resolveReady();
      }
    });
    child.once('exit', (code) => rejectReady(new Error(`API exited before readiness code=${code}; stderr=${logs.stderr}`)));
  });
  return { child, ready, logs };
}

async function stopApi(api) {
  if (api.child.exitCode !== null || api.child.signalCode !== null) return;
  const exited = new Promise((resolveExit) => api.child.once('exit', resolveExit));
  api.child.kill();
  await Promise.race([exited, new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5000))]);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

function readBody(input) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    input.on('data', (chunk) => chunks.push(chunk));
    input.on('end', () => resolveBody(Buffer.concat(chunks)));
    input.on('error', rejectBody);
  });
}

function serveClient(clientPort, apiPort) {
  const server = createServer(async (incoming, outgoing) => {
    try {
      if (incoming.url?.startsWith('/api/')) {
        const body = await readBody(incoming);
        const headers = { ...incoming.headers, host: `127.0.0.1:${apiPort}` };
        delete headers['content-length'];
        const upstream = httpRequest({ host: '127.0.0.1', port: apiPort, method: incoming.method, path: incoming.url, headers }, (response) => {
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
      const file = requested.startsWith(`${clientDist}${sep}`) && existsSync(requested) ? requested : join(clientDist, 'index.html');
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

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
  await page.waitForFunction(() => !document.querySelector('.loading'), undefined, { timeout: 5000 }).catch(() => undefined);
}

async function navHeight(page) {
  return await page.locator('.module-nav').first().evaluate((element) => element.getBoundingClientRect().height).catch(() => 0);
}

async function documentOverflow(page) {
  return await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflow: document.documentElement.scrollWidth - window.innerWidth }));
}

async function shot(page, name) {
  const file = join(screenshotRoot, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  evidence.artifacts.screenshots.push(file);
}

function validateCsvBytes(file, expectations) {
  const bytes = readFileSync(file);
  const text = bytes.toString('utf8');
  const lines = text.trimEnd().split(/\r?\n/);
  const checks = {
    hasUtf8Bom: bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
    usesCrlf: text.includes('\r\n'),
    rowCount: lines.length,
    contains: Object.fromEntries(expectations.contains.map((needle) => [needle, text.includes(needle)])),
    firstLine: lines[0]?.replace(/^\uFEFF/, ''),
  };
  return { bytes: bytes.length, ...checks, valid: checks.hasUtf8Bom && checks.usesCrlf && checks.rowCount >= expectations.minimumRows && Object.values(checks.contains).every(Boolean) && checks.firstLine === expectations.firstLine };
}

async function downloadFromCurrentPage(page, button, filename) {
  const downloadPromise = page.waitForEvent('download', { timeout: 10000 });
  await button.click();
  const download = await downloadPromise;
  const target = join(downloadRoot, filename);
  await download.saveAs(target);
  evidence.artifacts.downloads.push(target);
  return { download, target, suggestedFilename: download.suggestedFilename() };
}

async function main() {
  if (!existsSync(sourceDb)) throw new Error('run npm run test:browser first; harness fixture is missing');
  mkdirSync(screenshotRoot, { recursive: true });
  mkdirSync(downloadRoot, { recursive: true });
  consolidateFixture();
  patchFixtureCopy();

  const apiPort = await freePort();
  const clientPort = await freePort();
  const api = startApi(apiPort);
  let browser;
  let clientServer;
  try {
    await api.ready;
    clientServer = serveClient(clientPort, apiPort);
    await new Promise((resolveListen, rejectListen) => {
      clientServer.once('listening', resolveListen);
      clientServer.once('error', rejectListen);
    });
    const executable = chooseBrowserExecutable();
    fact('browserExecutable', executable);
    browser = await chromium.launch({ executablePath: executable, headless: true });
    const baseUrl = `http://127.0.0.1:${clientPort}/`;
    fact('baseUrl', baseUrl);
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      acceptDownloads: true,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await context.route('https://wa.me/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>wa.me intercepted by QA</title>' });
    });
    await context.addCookies([{ name: 'ks_device', value: deviceSecret, url: baseUrl, httpOnly: true, sameSite: 'Strict' }]);
    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push({ text: message.text(), url: page.url() });
    });
    page.on('pageerror', (error) => pageErrors.push({ text: error.message, url: page.url() }));
    page.on('requestfailed', (request) => requestFailures.push({ text: request.failure()?.errorText ?? 'request failed', url: request.url() }));
    page.on('response', (response) => {
      if (response.status() >= 400) httpErrors.push({ status: response.status(), url: response.url(), page: page.url() });
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Masuk ke toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Username').first().fill('qaowner');
    await page.getByLabel('Password').first().fill(ownerPassword);
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.getByText('Scan item pertama', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    record('owner login on copied fixture', true, 'qaowner authenticated using patched copy-only device secret');

    consoleErrors.length = 0;
    pageErrors.length = 0;
    requestFailures.length = 0;
    httpErrors.length = 0;

    await page.setViewportSize({ width: 1366, height: 900 });
    await page.evaluate(() => { window.location.hash = '#/piutang'; });
    await page.getByText('Dokumen dalam bucket', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByText('QA Piutang Sen', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const docsRegion = page.getByRole('region', { name: 'Dokumen dalam bucket piutang' });
    const waRow = docsRegion.locator('tr').filter({ hasText: 'QA Piutang Sen' }).first();
    const rowText = await waRow.innerText();
    fact('piutang.rowText', rowText);
    record('piutang WhatsApp contact column visible', rowText.includes('QA WA Contact') && rowText.includes('+6281234567890'), rowText.replaceAll('\n', ' | '));
    const waLink = waRow.getByRole('link', { name: 'WhatsApp' });
    const href = await waLink.getAttribute('href');
    fact('piutang.deepLinkHref', href);
    const deepLinkValid = typeof href === 'string' && href.startsWith('https://wa.me/6281234567890?text=');
    record('wa.me deep-link recipient and encoding', deepLinkValid, href);
    const encodedMessage = deepLinkValid ? href.split('?text=')[1] : '';
    const decodedMessage = decodeURIComponent(encodedMessage);
    fact('piutang.decodedMessage', decodedMessage);
    record('wa.me message content exact facts', decodedMessage.includes('QA Piutang Sen') && decodedMessage.includes('Rp5.000,06') && decodedMessage.includes('akan jatuh tempo'), decodedMessage);

    const popupPromise = page.waitForEvent('popup', { timeout: 10000 });
    await waLink.click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => undefined);
    fact('piutang.popupUrl', popup.url());
    record('wa.me click opens deep-link target', popup.url().startsWith('https://wa.me/6281234567890?text='), popup.url());
    await popup.close();
    await page.getByText('WhatsApp manual disiapkan', { exact: false }).waitFor({ state: 'visible', timeout: 5000 });
    record('deep-link click gives honest manual-send feedback', true, 'WhatsApp manual disiapkan visible');

    await waRow.getByRole('button', { name: 'Salin pesan' }).click();
    await page.getByText('Pesan WhatsApp disalin', { exact: false }).waitFor({ state: 'visible', timeout: 5000 });
    const clipboardText = await page.evaluate(async () => await navigator.clipboard.readText());
    fact('piutang.clipboardText', clipboardText);
    record('copy message writes exact reminder to clipboard', clipboardText.replaceAll('\r\n', '\n') === decodedMessage, { clipboardLength: clipboardText.length, decodedLength: decodedMessage.length, note: 'Windows clipboard normalizes LF to CRLF; comparison normalizes line endings only' });

    const followupResponsePromise = page.waitForResponse((response) => response.url().includes('/api/piutang/followups') && response.request().method() === 'POST', { timeout: 10000 });
    await waRow.getByRole('button', { name: 'Catat WA terkirim' }).click();
    const followupResponse = await followupResponsePromise;
    const followupStatus = followupResponse.status();
    const followupRequestBody = followupResponse.request().postData() ?? '';
    await page.getByText('Pengiriman manual WhatsApp tercatat sebagai follow-up', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    fact('piutang.followup', { status: followupStatus, requestBody: followupRequestBody });
    record('mark WhatsApp sent posts follow-up successfully', (followupStatus === 200 || followupStatus === 201) && followupRequestBody.includes('"outcome":"contacted"') && followupRequestBody.includes('QA WA Contact'), { status: followupStatus, requestBody: followupRequestBody });
    const desktopOverflow = await documentOverflow(page);
    fact('piutang.desktopOverflow', desktopOverflow);
    fact('piutang.desktopNavHeight', await navHeight(page));
    record('piutang desktop document has no horizontal overflow', desktopOverflow.overflow <= 1, desktopOverflow);
    await shot(page, 'piutang-whatsapp-desktop');

    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    const mobileOverflow = await documentOverflow(page);
    fact('piutang.mobileOverflow', mobileOverflow);
    fact('piutang.mobileNavHeightClosed', await navHeight(page));
    record('piutang mobile document has no horizontal overflow', mobileOverflow.overflow <= 1, mobileOverflow);
    const tableMetrics = await page.evaluate(() => {
      const element = Array.from(document.querySelectorAll('.table-scroll')).find((candidate) => candidate.getAttribute('aria-label') === 'Dokumen dalam bucket piutang');
      if (!(element instanceof HTMLElement)) return null;
      element.scrollLeft = element.scrollWidth;
      return { scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, scrollLeft: element.scrollLeft, tabIndex: element.tabIndex, role: element.getAttribute('role'), label: element.getAttribute('aria-label') };
    });
    fact('piutang.mobileTableMetrics', tableMetrics);
    record('piutang mobile table remains inside scrollable region', tableMetrics !== null && tableMetrics.scrollWidth > tableMetrics.clientWidth && tableMetrics.scrollLeft > 0 && tableMetrics.tabIndex === 0, tableMetrics);
    const waButtonBox = await waRow.getByRole('button', { name: 'Salin pesan' }).boundingBox();
    fact('piutang.mobileCopyButtonBoxAfterInternalScroll', waButtonBox);
    record('piutang mobile WhatsApp actions reachable by internal horizontal scroll', waButtonBox !== null && waButtonBox.x >= 0 && waButtonBox.x + waButtonBox.width <= 390, waButtonBox);
    await shot(page, 'piutang-whatsapp-mobile-scrolled');

    await page.setViewportSize({ width: 1366, height: 900 });
    await settle(page);
    const piutangExportResponsePromise = page.waitForResponse((response) => response.url().includes('/api/piutang/open-items/export'), { timeout: 10000 });
    const piutangCsv = await downloadFromCurrentPage(page, page.getByRole('button', { name: 'Export CSV' }).first(), 'piutang-aging.csv');
    const piutangExportResponse = await piutangExportResponsePromise;
    const piutangCsvValidation = validateCsvBytes(piutangCsv.target, {
      firstLine: 'ID Invoice,Nomor Dokumen,ID Pelanggan,Nama Pelanggan,Tanggal Dokumen,Jatuh Tempo,Hari Keterlambatan,Nilai Dokumen (minor),Nilai Dokumen Tidak Diketahui,Piutang Awal (minor),Sisa Piutang (minor),Status,Lokasi Asal,Sumber,Pembayaran Terakhir',
      minimumRows: 3,
      contains: ['QA Piutang Sen', '500006', 'TOTAL'],
    });
    fact('csv.piutang', { status: piutangExportResponse.status(), contentType: piutangExportResponse.headers()['content-type'], contentDisposition: piutangExportResponse.headers()['content-disposition'], suggestedFilename: piutangCsv.suggestedFilename, validation: piutangCsvValidation });
    record('piutang aging CSV button downloads valid server CSV', piutangExportResponse.status() === 200 && piutangCsvValidation.valid && /^attachment; filename="piutang-aging-\d{4}-\d{2}-\d{2}\.csv"$/.test(piutangExportResponse.headers()['content-disposition'] ?? ''), evidence.csv.piutang);

    for (const spec of [
      { key: 'trial-balance', hash: '#/akuntansi?report=trial-balance', filename: 'neraca-saldo.csv', endpoint: '/api/accounting/trial-balance/export', firstLine: 'Kode Akun,Nama Akun,Tipe Akun,Saldo Normal,Debit (minor),Kredit (minor),Saldo (minor)', contains: ['TOTAL'] },
      { key: 'income-statement', hash: '#/akuntansi?report=income-statement', filename: 'laba-rugi.csv', endpoint: '/api/accounting/income-statement/export', firstLine: 'Bagian,Kode Akun,Nama Akun,Nilai (minor)', contains: ['LABA BERSIH'] },
    ]) {
      await page.evaluate((hash) => { window.location.hash = hash; }, spec.hash);
      await page.getByText('Laporan akuntansi', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
      await settle(page);
      await page.waitForFunction(() => {
        const element = Array.from(document.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === 'Export CSV');
        return element instanceof HTMLButtonElement && !element.disabled;
      }, undefined, { timeout: 10000 });
      const responsePromise = page.waitForResponse((response) => response.url().includes(spec.endpoint), { timeout: 10000 });
      const result = await downloadFromCurrentPage(page, page.getByRole('button', { name: 'Export CSV' }), spec.filename);
      const response = await responsePromise;
      const validation = validateCsvBytes(result.target, { firstLine: spec.firstLine, minimumRows: 2, contains: spec.contains });
      const details = { status: response.status(), contentType: response.headers()['content-type'], contentDisposition: response.headers()['content-disposition'], suggestedFilename: result.suggestedFilename, validation };
      fact(`csv.${spec.key}`, details);
      record(`${spec.key} CSV button downloads valid server CSV`, response.status() === 200 && validation.valid && (response.headers()['content-disposition'] ?? '').startsWith('attachment; filename="'), details);
    }

    await page.evaluate(() => { window.location.hash = '#/stok'; });
    await page.getByText('Kartu Stok', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: /drill down SP-59/ }).first().click();
    await page.getByText('Rekonsiliasi:', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const stockResponsePromise = page.waitForResponse((response) => response.url().includes('/api/items/1/movements/export'), { timeout: 10000 });
    const stockCsv = await downloadFromCurrentPage(page, page.getByRole('button', { name: 'Export CSV' }), 'kartu-stok.csv');
    const stockResponse = await stockResponsePromise;
    const stockValidation = validateCsvBytes(stockCsv.target, { firstLine: 'Tanggal,Kantor,Jenis,No/Ref,Keterangan,Masuk,Keluar,Saldo,Status Kuantitas,Biaya Satuan (minor),Harga Jual (minor),Diskon (%)', minimumRows: 4, contains: ['RINGKASAN', 'Saldo akhir'] });
    fact('csv.stockCard', { status: stockResponse.status(), contentType: stockResponse.headers()['content-type'], contentDisposition: stockResponse.headers()['content-disposition'], suggestedFilename: stockCsv.suggestedFilename, validation: stockValidation });
    record('stock card CSV button downloads valid server CSV', stockResponse.status() === 200 && stockValidation.valid && (stockResponse.headers()['content-disposition'] ?? '').includes('kartu-stok-item-1-lokasi-1'), evidence.csv.stockCard);

    await page.setViewportSize({ width: 390, height: 844 });
    const moduleHrefs = await page.locator('.module-nav-links a').evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute('href')).filter(Boolean));
    fact('mobileNav.moduleHrefs', moduleHrefs);
    for (const href of moduleHrefs) {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      requestFailures.length = 0;
      httpErrors.length = 0;
      await page.evaluate((hash) => { window.location.hash = hash; }, href);
      await page.waitForTimeout(150);
      await settle(page);
      await page.waitForFunction(() => (document.querySelector('main')?.textContent ?? '').trim().length > 20, undefined, { timeout: 10000 });
      const closedHeight = await navHeight(page);
      const overflow = await documentOverflow(page);
      const toggle = page.getByRole('button', { name: 'Menu modul' });
      let expandedHeight = null;
      if (await toggle.isVisible().catch(() => false)) {
        await toggle.click();
        await page.waitForTimeout(80);
        expandedHeight = await navHeight(page);
        await toggle.click();
      }
      const routeEvidence = {
        href,
        closedHeight,
        expandedHeight,
        overflow,
        withinClosedBudget: closedHeight <= evidence.mobileNav.budgetPx,
        consoleErrors: [...consoleErrors],
        pageErrors: [...pageErrors],
        requestFailures: [...requestFailures],
        httpErrors: [...httpErrors],
      };
      evidence.mobileNav.routes.push(routeEvidence);
      record(`mobile nav closed within budget on ${href}`, routeEvidence.withinClosedBudget, { closedHeight, budget: evidence.mobileNav.budgetPx });
      record(`mobile document no horizontal overflow on ${href}`, overflow.overflow <= 1, overflow);
    }
    evidence.consoleSweep.errors = evidence.mobileNav.routes.flatMap((route) => route.consoleErrors.map((entry) => ({ ...entry, route: route.href })));
    evidence.consoleSweep.pageErrors = evidence.mobileNav.routes.flatMap((route) => route.pageErrors.map((entry) => ({ ...entry, route: route.href })));
    evidence.consoleSweep.requestFailures = evidence.mobileNav.routes.flatMap((route) => route.requestFailures.map((entry) => ({ ...entry, route: route.href })));
    evidence.consoleSweep.httpErrors = evidence.mobileNav.routes.flatMap((route) => route.httpErrors.map((entry) => ({ ...entry, route: route.href })));
    record('no post-login console/page/request failure across main-page sweep', evidence.consoleSweep.errors.length === 0 && evidence.consoleSweep.pageErrors.length === 0 && evidence.consoleSweep.requestFailures.length === 0, evidence.consoleSweep);

    await context.close();
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (clientServer) await new Promise((resolveClose) => clientServer.close(() => resolveClose(undefined)));
    await stopApi(api);
  }

  evidence.finishedAt = new Date().toISOString();
  evidence.pass = evidence.failures.length === 0;
  writeFileSync(join(outRoot, 'probe-results.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  writeFileSync(join(outRoot, 'api-stdout.log'), api.logs.stdout);
  writeFileSync(join(outRoot, 'api-stderr.log'), api.logs.stderr);
  console.log(`[r5-probe] ${evidence.pass ? 'PASS' : 'FAIL'} evidence: ${outRoot}`);
  process.exit(evidence.pass ? 0 : 1);
}

main().catch((error) => {
  evidence.finishedAt = new Date().toISOString();
  evidence.pass = false;
  evidence.failures.push(error instanceof Error ? error.stack ?? error.message : String(error));
  mkdirSync(outRoot, { recursive: true });
  writeFileSync(join(outRoot, 'probe-results.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.error(error);
  process.exit(1);
});
