import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { chooseBrowserExecutable } from '../../tests/browser-qa/browser-discovery.ts';

const root = process.cwd();
const outRoot = resolve(root, 'ops/browser-qa-r9/probe-evidence');
const runtimeRoot = resolve(root, 'artifacts/qa/r9-2026-12/probe-runtime');
const screenshotRoot = join(outRoot, 'screenshots');
const downloadRoot = join(outRoot, 'downloads');
const sourceArtifactRoot = resolve(root, 'artifacts/browser-qa/latest');
const sourceDb = join(sourceArtifactRoot, 'fixture.db');
const clientDist = resolve(root, 'artifacts/browser-qa/latest/client-dist');
const fixtureDb = join(runtimeRoot, 'fixture.db');
const backupRoot = join(runtimeRoot, 'backups');
const deviceSecret = 'browser-qa-r9-device-secret';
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
  console.log(`[r9-probe] ${pass ? 'PASS' : 'FAIL'} ${name}${details === undefined ? '' : ` — ${typeof details === 'string' ? details : JSON.stringify(details)}`}`);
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
  // Backup verification is file- and custody-dependent. Copy the disposable
  // fixture artifacts beside the copied database so the probe exercises the
  // same protected-backup control plane without touching the harness output.
  for (const directory of ['backups', 'backup-catalog', 'backup-key-custody']) {
    cpSync(join(sourceArtifactRoot, directory), join(runtimeRoot, directory), { recursive: true });
  }
  // The catalog jsonl is copied verbatim: anchors are pure signed metadata
  // without filesystem paths, and continuity validation reconciles the file
  // head against the DB mirror head. Filtering anchors here would be
  // indistinguishable from a catalog truncation attack and verification
  // must fail closed on it.
}

function probeBusinessCounts() {
  const db = new DatabaseSync(fixtureDb, { readOnly: true });
  try {
    const counts = {};
    for (const table of ['sale_documents', 'movements', 'payment_allocations', 'cash_sessions']) {
      counts[table] = Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count);
    }
    return counts;
  } finally {
    db.close();
  }
}

function fixtureRuntimePath(value) {
  let result = value;
  for (const sourceRoot of [sourceArtifactRoot, sourceArtifactRoot.replaceAll(String.fromCharCode(92), '/')]) {
    result = result.replaceAll(sourceRoot, runtimeRoot);
  }
  return result;
}

function isolateCopiedBackupPaths(db) {
  const inventoryRows = db.prepare('SELECT id,snapshot_path,manifest_path FROM backup_inventory').all();
  const updateInventory = db.prepare('UPDATE backup_inventory SET snapshot_path=?, manifest_path=? WHERE id=?');
  for (const row of inventoryRows) updateInventory.run(fixtureRuntimePath(row.snapshot_path), fixtureRuntimePath(row.manifest_path), row.id);
  const payloadRows = db.prepare('SELECT backup_id,payload_path FROM backup_payload_protection').all();
  const updatePayload = db.prepare('UPDATE backup_payload_protection SET payload_path=? WHERE backup_id=?');
  for (const row of payloadRows) updatePayload.run(fixtureRuntimePath(row.payload_path), row.backup_id);
  const runtimeCatalogPath = join(runtimeRoot, 'backup-catalog', 'catalog.jsonl');
  db.prepare('UPDATE backup_catalog_configs SET catalog_path=?').run(runtimeCatalogPath);
  db.prepare('UPDATE backup_catalog_anchors SET catalog_path=?').run(runtimeCatalogPath);
}

function patchFixtureCopy() {
  const db = new DatabaseSync(fixtureDb);
  isolateCopiedBackupPaths(db);
  const secretHash = createHash('sha256').update(deviceSecret, 'utf8').digest('hex');
  const deviceResult = db.prepare("UPDATE auth_devices SET secret_hash = ? WHERE name = 'QA browser backoffice' AND status = 'active'").run(secretHash);
  if (Number(deviceResult.changes) !== 1) throw new Error('expected exactly one active QA browser backoffice device in copied fixture');
  const customer = db.prepare("SELECT id, created_by_user_id FROM customers WHERE display_name = 'QA Piutang Sen'").get();
  if (customer === undefined) throw new Error('QA Piutang Sen customer missing in copied fixture');
  db.prepare(`INSERT INTO customer_contact_persons(
    id, customer_id, name, role_title, phone, email, is_primary, active, notes, created_by_user_id
  ) VALUES (?, ?, ?, ?, ?, NULL, 1, 1, ?, ?)`).run(
    'ctt-browser-qa-r9-whatsapp',
    customer.id,
    'QA WA Contact',
    'Pembelian',
    '0812 3456-7890',
    'Kontak utama untuk probe browser QA r9; hanya ditulis ke copy fixture',
    customer.created_by_user_id,
  );
  db.close();
}

function startApi(port) {
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: root,
    env: { ...process.env, KASIR_DB: fixtureDb, KASIR_BACKUP_ROOT: backupRoot, KASIR_BACKUP_RECOVERY_KEY_FILE: join(runtimeRoot, 'backup-key-custody', 'owner-recovery-private-key.pem'), PORT: String(port), KASIR_HOST: '127.0.0.1' },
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
    const invoiceId = (await waRow.locator('td').first().innerText()).trim();
    fact('piutang.invoiceId', invoiceId);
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
    // Round-8 probes for operator surfaces documented after round-7: open-item detail,
    // follow-up draft recovery/promise-to-pay, and snooze semantics.
    const openItemsRegion = page.getByRole('region', { name: 'Open items piutang' });
    const openItemButton = openItemsRegion.locator('tbody button').first();
    const openItemDocumentNo = (await openItemButton.innerText()).trim();
    fact('piutang.openItemDocumentNo', openItemDocumentNo);
    await openItemButton.click();
    await page.getByText('Alokasi pembayaran', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const openItemsText = await page.locator('.piutang-open-items').innerText();
    const openItemDetailText = await page.locator('.open-items-detail').innerText();
    fact('piutang.openItemDetailText', openItemDetailText);
    record('open item invoice detail opens with source/outstanding/allocation facts', openItemDetailText.includes(invoiceId) && openItemDetailText.includes('Sisa piutang') && openItemDetailText.includes('QA Piutang Sen') && openItemDetailText.includes('Belum ada pembayaran yang terealokasi'), { openItemDocumentNo, detailExcerpt: openItemDetailText.slice(0, 500) });
    record('open items stay read-only and expose no payment-posting form', openItemsText.includes('read-only') && !/Catat pembayaran|Mark as paid/.test(openItemsText), openItemsText.slice(0, 500));

    const followupForm = page.locator('form[aria-labelledby="followup-title"]');
    const promiseDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const followupNote = 'Browser QA r9: janji bayar setelah kontak WhatsApp manual.';
    await followupForm.locator('select').first().selectOption(invoiceId);
    await followupForm.locator('select').nth(1).selectOption('promise_to_pay');
    await followupForm.getByLabel('Tanggal janji bayar').fill(promiseDate);
    await followupForm.getByLabel('Catatan').fill(followupNote);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Dokumen dalam bucket', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    await page.getByText('Draft piutang dipulihkan', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const restoredFollowupForm = page.locator('form[aria-labelledby="followup-title"]');
    const restoredFollowup = {
      invoiceId: await restoredFollowupForm.locator('select').first().inputValue(),
      outcome: await restoredFollowupForm.locator('select').nth(1).inputValue(),
      promiseDate: await restoredFollowupForm.getByLabel('Tanggal janji bayar').inputValue(),
      note: await restoredFollowupForm.getByLabel('Catatan').inputValue(),
      storageKeys: await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('kasir-sendiri.piutang-followup-draft.v1:'))),
    };
    fact('piutang.followupDraftRecovery', restoredFollowup);
    record('piutang follow-up draft survives reload scoped and intact', restoredFollowup.invoiceId === invoiceId && restoredFollowup.outcome === 'promise_to_pay' && restoredFollowup.promiseDate === promiseDate && restoredFollowup.note === followupNote && restoredFollowup.storageKeys.length === 1, restoredFollowup);
    await page.getByRole('button', { name: 'Lanjutkan draft' }).click();
    const promiseFollowupResponsePromise = page.waitForResponse((response) => response.url().includes('/api/piutang/followups') && response.request().method() === 'POST', { timeout: 10000 });
    await restoredFollowupForm.getByRole('button', { name: 'Catat follow-up' }).click();
    const promiseFollowupResponse = await promiseFollowupResponsePromise;
    const promiseFollowupBody = promiseFollowupResponse.request().postData() ?? '';
    await page.getByText('Tindak lanjut piutang tercatat', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    fact('piutang.promiseFollowup', { status: promiseFollowupResponse.status(), requestBody: promiseFollowupBody });
    record('promise-to-pay follow-up submits exact outcome/date after recovery', (promiseFollowupResponse.status() === 200 || promiseFollowupResponse.status() === 201) && promiseFollowupBody.includes('"outcome":"promise_to_pay"') && promiseFollowupBody.includes(`"promiseDate":"${promiseDate}"`), evidence.piutang.promiseFollowup);

    const snoozeDate = new Date().toISOString().slice(0, 10);
    const snoozeReason = 'Browser QA r9: invoice sedang diproses pelanggan, validasi snooze inklusif.';
    const snoozeForm = page.locator('form[aria-labelledby="snooze-title"]');
    await snoozeForm.getByLabel('ID target').fill(invoiceId);
    await snoozeForm.getByLabel('Snooze sampai').fill(snoozeDate);
    await snoozeForm.getByLabel('Alasan').fill(snoozeReason);
    const snoozeResponsePromise = page.waitForResponse((response) => response.url().includes('/api/piutang/reminders/snoozes') && response.request().method() === 'POST', { timeout: 10000 });
    await snoozeForm.getByRole('button', { name: 'Simpan snooze' }).click();
    const snoozeResponse = await snoozeResponsePromise;
    const snoozeBody = snoozeResponse.request().postData() ?? '';
    await page.getByText('Pengingat ditunda sesuai target', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const digestRegionsAfterSnooze = page.getByRole('region', { name: 'Dokumen dalam bucket piutang' });
    const digestTextAfterSnooze = await digestRegionsAfterSnooze.count() > 0 ? await digestRegionsAfterSnooze.first().innerText() : '';
    const snoozeDetails = { status: snoozeResponse.status(), requestBody: snoozeBody, snoozeDate, digestRegionCount: await digestRegionsAfterSnooze.count(), digestContainsInvoice: digestTextAfterSnooze.includes(invoiceId) };
    fact('piutang.snooze', snoozeDetails);
    record('invoice snooze posts and hides target from digest inclusively on business date', (snoozeResponse.status() === 200 || snoozeResponse.status() === 201) && snoozeBody.includes(`"targetId":"${invoiceId}"`) && snoozeBody.includes(`"snoozedUntil":"${snoozeDate}"`) && !snoozeDetails.digestContainsInvoice, snoozeDetails);
    await shot(page, 'piutang-r8-followup-snooze-desktop');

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


    // Round-9 archive-cutoff current-state probes. These probes are read-only:
    // they establish what the browser/API do today; they do not assert the
    // future archive-cutoff bridge design as already implemented.
    async function apiGetProbe(path) {
      return await page.evaluate(async (probePath) => {
        const response = await fetch(probePath, { credentials: 'same-origin', cache: 'no-store' });
        const text = await response.text();
        let json = null;
        try { json = JSON.parse(text); } catch { }
        return {
          status: response.status,
          contentType: response.headers.get('content-type'),
          contentDisposition: response.headers.get('content-disposition'),
          text: text.slice(0, 6000),
          textLength: text.length,
          json,
        };
      }, path);
    }
    function summarizeInventoryProbe(probe) {
      return {
        status: probe.status,
        filter: probe.json?.filter ?? null,
        reportStatus: probe.json?.status ?? null,
        rowCount: Array.isArray(probe.json?.rows) ? probe.json.rows.length : null,
        totals: probe.json?.totals ?? null,
        firstRows: Array.isArray(probe.json?.rows) ? probe.json.rows.slice(0, 4) : [],
      };
    }
    function inventoryCanonical(probe) {
      return JSON.stringify({ status: probe.json?.status ?? null, rows: probe.json?.rows ?? null, totals: probe.json?.totals ?? null });
    }
    function summarizeStockProbe(probe) {
      return {
        status: probe.status,
        rowCount: Array.isArray(probe.json?.rows) ? probe.json.rows.length : null,
        saldoAwal: probe.json?.saldoAwal ?? null,
        totalMasuk: probe.json?.totalMasuk ?? null,
        totalKeluar: probe.json?.totalKeluar ?? null,
        saldoAkhir: probe.json?.saldoAkhir ?? null,
        firstRowDates: Array.isArray(probe.json?.rows) ? probe.json.rows.slice(0, 4).map((row) => row.createdAt) : [],
        errorText: probe.status >= 400 ? probe.text.slice(0, 300) : null,
      };
    }
    function summarizeAccountingProbe(probe) {
      const json = probe.json ?? {};
      return {
        status: probe.status,
        filter: json.filter ?? null,
        rowCount: Array.isArray(json.rows) ? json.rows.length : null,
        totals: json.totals ?? null,
        openingBalanceMinor: json.openingBalanceMinor ?? null,
        closingBalanceMinor: json.closingBalanceMinor ?? null,
        sectionCounts: json.sections ? Object.fromEntries(Object.entries(json.sections).map(([key, rows]) => [key, Array.isArray(rows) ? rows.length : null])) : null,
        errorText: probe.status >= 400 ? probe.text.slice(0, 300) : null,
      };
    }
    function summarizeCsvProbe(probe) {
      const lines = probe.text.replace(/^﻿/, '').trimEnd().split(/\r?\n/);
      return {
        status: probe.status,
        contentType: probe.contentType,
        contentDisposition: probe.contentDisposition,
        bytesApprox: probe.textLength,
        rowCount: probe.status === 200 ? lines.length : null,
        firstLine: lines[0] ?? '',
        containsBoundaryManifest: /boundaryManifest|sourceBoundary|archiveProjection|cutoff/i.test(probe.text),
        errorText: probe.status >= 400 ? probe.text.slice(0, 300) : null,
      };
    }
    function summarizeOpenItemsProbe(probe, targetInvoiceId) {
      const items = Array.isArray(probe.json?.items) ? probe.json.items : [];
      const target = items.find((item) => item.invoiceId === targetInvoiceId) ?? null;
      return {
        status: probe.status,
        asOfDate: probe.json?.asOfDate ?? null,
        itemCount: items.length,
        nextCursor: probe.json?.nextCursor ?? null,
        containsTargetInvoice: target !== null,
        target: target === null ? null : {
          documentDate: target.documentDate,
          dueDate: target.dueDate,
          outstandingAmountMinor: target.outstandingAmountMinor,
          daysOverdue: target.daysOverdue,
          status: target.status,
        },
        errorText: probe.status >= 400 ? probe.text.slice(0, 300) : null,
      };
    }

    const routeValidation = {
      staticFallback: await page.evaluate(async () => {
        const response = await fetch('/definitely-not-a-module', { cache: 'no-store' });
        const text = await response.text();
        return { status: response.status, contentType: response.headers.get('content-type'), hasSpaRoot: text.includes('id="root"'), bytes: text.length };
      }),
      validRoutes: [],
    };
    for (const spec of [
      { hash: '#/stok', proof: 'Kartu Stok' },
      { hash: '#/akuntansi?report=inventory-valuation', proof: 'Valuasi memakai moving-average cost company-wide' },
      { hash: '#/akuntansi?report=trial-balance', proof: 'Neraca saldo' },
      { hash: '#/piutang', proof: 'Open items piutang' },
    ]) {
      await page.evaluate((hash) => { window.location.hash = hash; }, spec.hash);
      await page.getByText(spec.proof, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
      await settle(page);
      routeValidation.validRoutes.push({
        hash: spec.hash,
        finalHash: await page.evaluate(() => window.location.hash),
        title: await page.title(),
        proofVisible: true,
      });
    }
    await page.evaluate(() => { window.location.hash = '#/definitely-not-a-module'; });
    await page.waitForFunction(() => window.location.hash === '#/kasir', undefined, { timeout: 10000 });
    routeValidation.invalidHashFinalHash = await page.evaluate(() => window.location.hash);
    routeValidation.invalidHashProof = await page.getByText('Scan item pertama', { exact: false }).first().isVisible().catch(() => false);
    fact('routeValidation', routeValidation);
    record('client hash routes render real module content and unknown hash falls back instead of being a real route', routeValidation.staticFallback.status === 200 && routeValidation.staticFallback.hasSpaRoot && routeValidation.validRoutes.length === 4 && routeValidation.validRoutes.every((route) => route.proofVisible) && routeValidation.invalidHashFinalHash === '#/kasir' && routeValidation.invalidHashProof, routeValidation);

    const inventoryApi = {};
    for (const [key, probePath] of Object.entries({
      baseline: '/api/accounting/reconciliation/inventory',
      toPast: '/api/accounting/reconciliation/inventory?to=2026-12-16',
      asOfPast: '/api/accounting/reconciliation/inventory?asOf=2026-12-16',
      wideRange: '/api/accounting/reconciliation/inventory?from=2016-01-01&to=2026-12-17',
    })) inventoryApi[key] = summarizeInventoryProbe(await apiGetProbe(probePath));
    const inventoryBaselineProbe = await apiGetProbe('/api/accounting/reconciliation/inventory');
    const inventoryDateProbe = await apiGetProbe('/api/accounting/reconciliation/inventory?to=2026-12-16');
    const inventoryExportRouteProbe = await apiGetProbe('/api/accounting/reconciliation/inventory/export');
    const inventoryApiEvidence = {
      probes: inventoryApi,
      canonicalBaselineEqualsToPast: inventoryCanonical(inventoryBaselineProbe) === inventoryCanonical(inventoryDateProbe),
      exportRoute: summarizeCsvProbe(inventoryExportRouteProbe),
    };
    fact('archiveCutoff.inventoryValuation.api', inventoryApiEvidence);
    record('inventory valuation API accepts date-looking query keys but current response is date-blind and equivalent', inventoryApi.baseline.status === 200 && inventoryApi.toPast.status === 200 && inventoryApi.asOfPast.status === 200 && inventoryApiEvidence.canonicalBaselineEqualsToPast && inventoryApi.toPast.filter !== null && !('to' in (inventoryApi.toPast.filter ?? {})) && !('asOf' in (inventoryApi.asOfPast.filter ?? {})), inventoryApiEvidence);
    record('inventory valuation has no authoritative server CSV export route today', inventoryExportRouteProbe.status === 404, inventoryApiEvidence.exportRoute);

    await page.evaluate(() => { window.location.hash = '#/akuntansi?report=inventory-valuation'; });
    await page.getByText('Valuasi memakai moving-average cost company-wide', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const inventoryDateInput = page.locator('.accounting-filter input[type="date"]').first();
    const inventoryDefaultDate = await inventoryDateInput.inputValue();
    const inventoryTableBefore = await page.locator('.accounting-screen .table-scroll').first().innerText();
    await inventoryDateInput.fill('2026-12-16');
    const inventoryFilteredResponsePromise = page.waitForResponse((response) => response.url().includes('/api/accounting/reconciliation/inventory?'), { timeout: 10000 });
    await page.getByRole('button', { name: 'Terapkan filter' }).click();
    const inventoryFilteredResponse = await inventoryFilteredResponsePromise;
    await settle(page);
    const inventoryTableAfter = await page.locator('.accounting-screen .table-scroll').first().innerText();
    const inventoryUiEvidence = {
      defaultDate: inventoryDefaultDate,
      filteredStatus: inventoryFilteredResponse.status(),
      filteredRequestUrl: inventoryFilteredResponse.url(),
      tableUnchangedAfterPastAsOf: inventoryTableBefore === inventoryTableAfter,
      tableExcerpt: inventoryTableAfter.slice(0, 1200),
    };
    fact('archiveCutoff.inventoryValuation.ui', inventoryUiEvidence);
    record('inventory valuation UI exposes Per tanggal but applying a past date leaves current valuation rows unchanged', inventoryUiEvidence.filteredStatus === 200 && inventoryUiEvidence.filteredRequestUrl.includes('to=2026-12-16') && inventoryUiEvidence.tableUnchangedAfterPastAsOf, inventoryUiEvidence);
    const inventoryClientCsv = await downloadFromCurrentPage(page, page.getByRole('button', { name: 'Export CSV' }), 'inventory-valuation-client.csv');
    const inventoryClientCsvValidation = validateCsvBytes(inventoryClientCsv.target, {
      firstLine: 'SKU,Item,Lokasi,Qty,HPP minor,Valuasi minor,Jurnal minor,Selisih minor,Status',
      minimumRows: 2,
      contains: [],
    });
    const inventoryClientCsvEvidence = { suggestedFilename: inventoryClientCsv.suggestedFilename, validation: inventoryClientCsvValidation };
    fact('archiveCutoff.inventoryValuation.clientCsv', inventoryClientCsvEvidence);
    record('inventory valuation Export CSV is a client-generated fallback file, not a server manifest-bearing export', inventoryClientCsvEvidence.suggestedFilename.startsWith('kasirsendiri-inventory-valuation-') && inventoryClientCsvValidation.valid, inventoryClientCsvEvidence);
    await shot(page, 'akuntansi-r9-inventory-valuation-date-blind');

    const stockApi = {};
    for (const [key, probePath] of Object.entries({
      baseline: '/api/items/1/movements?view=kartu-stok&locationId=1',
      currentMonth: '/api/items/1/movements?view=kartu-stok&locationId=1&from=2026-12-01&to=2026-12-31',
      pastMonth: '/api/items/1/movements?view=kartu-stok&locationId=1&from=2026-11-01&to=2026-11-30',
      futureMonth: '/api/items/1/movements?view=kartu-stok&locationId=1&from=2027-01-01&to=2027-01-31',
      malformedFrom: '/api/items/1/movements?view=kartu-stok&locationId=1&from=not-a-date&to=2026-12-31',
      malformedTo: '/api/items/1/movements?view=kartu-stok&locationId=1&from=2026-12-01&to=not-a-date',
      reversedRange: '/api/items/1/movements?view=kartu-stok&locationId=1&from=2026-12-31&to=2026-12-01',
    })) stockApi[key] = summarizeStockProbe(await apiGetProbe(probePath));
    const stockWideCsvProbe = await apiGetProbe('/api/items/1/movements/export?view=kartu-stok&locationId=1&from=2016-01-01&to=2026-12-17');
    const stockApiEvidence = { probes: stockApi, wideCsv: summarizeCsvProbe(stockWideCsvProbe) };
    fact('archiveCutoff.stockCard.api', stockApiEvidence);
    record('stock card API applies textual month range and computes opening balance only from rows before from', stockApi.currentMonth.status === 200 && stockApi.currentMonth.rowCount > 0 && stockApi.pastMonth.status === 200 && stockApi.pastMonth.rowCount === 0 && stockApi.pastMonth.saldoAwal === 0 && stockApi.futureMonth.status === 200 && stockApi.futureMonth.rowCount === 0 && stockApi.futureMonth.saldoAwal !== 0, stockApiEvidence);
    record('stock card API currently accepts malformed or reversed date text without validation', stockApi.malformedFrom.status === 200 && stockApi.malformedFrom.rowCount === 0 && stockApi.malformedTo.status === 200 && stockApi.malformedTo.rowCount === stockApi.currentMonth.rowCount && stockApi.reversedRange.status === 200, stockApiEvidence);
    record('stock card server CSV accepts arbitrary wide range but carries no archive boundary or provenance manifest', stockApiEvidence.wideCsv.status === 200 && stockApiEvidence.wideCsv.rowCount > 3 && stockApiEvidence.wideCsv.containsBoundaryManifest === false, stockApiEvidence.wideCsv);
    await page.evaluate(() => { window.location.hash = '#/stok'; });
    await page.getByText('Kartu Stok', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: /drill down SP-59/ }).first().click();
    await page.getByText('Rekonsiliasi:', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const stockFilterText = await page.locator('.card-filter').innerText().catch(() => '');
    const stockControlEvidence = {
      filterText: stockFilterText,
      dateInputCount: await page.locator('.card-filter input[type="date"]').count(),
      hasArbitraryRangeLabels: /Dari|Sampai|Per tanggal/.test(stockFilterText),
    };
    fact('archiveCutoff.stockCard.controls', stockControlEvidence);
    record('stock card UI offers month and year controls only, not arbitrary archive-aware from or to dates', stockControlEvidence.filterText.includes('Bulan') && stockControlEvidence.filterText.includes('Tahun') && stockControlEvidence.dateInputCount === 0 && !stockControlEvidence.hasArbitraryRangeLabels, stockControlEvidence);

    const accountingApi = {};
    for (const [key, probePath] of Object.entries({
      trialCurrentMonth: '/api/accounting/trial-balance?from=2026-12-01&to=2026-12-17',
      trialWideTenYear: '/api/accounting/trial-balance?from=2016-01-01&to=2026-12-17',
      trialPastOnly: '/api/accounting/trial-balance?from=2016-01-01&to=2016-12-31',
      trialReversed: '/api/accounting/trial-balance?from=2026-12-31&to=2026-12-01',
      incomeWideTenYear: '/api/accounting/income-statement?from=2016-01-01&to=2026-12-17',
      incomePastOnly: '/api/accounting/income-statement?from=2016-01-01&to=2016-12-31',
      balancePast: '/api/accounting/balance-sheet?asOf=2016-12-31',
      balanceCurrent: '/api/accounting/balance-sheet?asOf=2026-12-17',
    })) accountingApi[key] = summarizeAccountingProbe(await apiGetProbe(probePath));
    const accountingAccountsProbe = await apiGetProbe('/api/accounting/accounts');
    const firstAccount = Array.isArray(accountingAccountsProbe.json?.accounts) ? (accountingAccountsProbe.json.accounts.find((account) => account.code === '1000') ?? accountingAccountsProbe.json.accounts[0]) : null;
    if (firstAccount !== null && firstAccount !== undefined) {
      accountingApi.glWideTenYear = summarizeAccountingProbe(await apiGetProbe(`/api/accounting/gl?accountId=${firstAccount.id}&from=2016-01-01&to=2026-12-17`));
      accountingApi.glFutureOpening = summarizeAccountingProbe(await apiGetProbe(`/api/accounting/gl?accountId=${firstAccount.id}&from=2027-01-01&to=2027-01-31`));
    }
    const accountingCsvEvidence = {
      trialWide: summarizeCsvProbe(await apiGetProbe('/api/accounting/trial-balance/export?from=2016-01-01&to=2026-12-17')),
      incomeWide: summarizeCsvProbe(await apiGetProbe('/api/accounting/income-statement/export?from=2016-01-01&to=2026-12-17')),
    };
    const accountingApiEvidence = { probes: accountingApi, accountUsedForGl: firstAccount === null ? null : { id: firstAccount.id, code: firstAccount.code, name: firstAccount.name }, csv: accountingCsvEvidence };
    fact('archiveCutoff.accountingReports.api', accountingApiEvidence);
    record('accounting reports accept arbitrary ten year ranges directly and derive answers solely from current journal tables', accountingApi.trialWideTenYear.status === 200 && accountingApi.incomeWideTenYear.status === 200 && accountingApi.trialPastOnly.status === 200 && accountingApi.balancePast.status === 200 && accountingApi.trialWideTenYear.totals?.debitMinor === accountingApi.trialCurrentMonth.totals?.debitMinor && accountingApi.trialPastOnly.totals?.debitMinor === '0', accountingApiEvidence);
    record('accounting report API validates reversed ranges while stock card API does not', accountingApi.trialReversed.status === 400 && stockApi.reversedRange.status === 200, { trialReversed: accountingApi.trialReversed, stockReversed: stockApi.reversedRange });
    record('accounting server CSV exports accept wide ranges but contain no archive-cutoff provenance manifest', accountingCsvEvidence.trialWide.status === 200 && accountingCsvEvidence.incomeWide.status === 200 && accountingCsvEvidence.trialWide.containsBoundaryManifest === false && accountingCsvEvidence.incomeWide.containsBoundaryManifest === false, accountingCsvEvidence);

    const piutangApi = {};
    for (const [key, probePath] of Object.entries({
      currentAsOf: '/api/piutang/open-items?originLocationId=1&limit=500&asOfDate=2026-12-17',
      beforeDocumentAsOf: '/api/piutang/open-items?originLocationId=1&limit=500&asOfDate=2026-12-16',
      futureAsOf: '/api/piutang/open-items?originLocationId=1&limit=500&asOfDate=2027-01-15',
      malformedAsOf: '/api/piutang/open-items?originLocationId=1&limit=500&asOfDate=not-a-date',
    })) piutangApi[key] = summarizeOpenItemsProbe(await apiGetProbe(probePath), invoiceId);
    const piutangHistoricalExportProbe = await apiGetProbe('/api/piutang/open-items/export?originLocationId=1&asOfDate=2026-12-16');
    const piutangApiEvidence = { probes: piutangApi, historicalExport: summarizeCsvProbe(piutangHistoricalExportProbe) };
    fact('archiveCutoff.piutangAging.api', piutangApiEvidence);
    record('piutang aging asOfDate re-ages current open items but does not reconstruct historical documents or outstanding state', piutangApi.currentAsOf.status === 200 && piutangApi.beforeDocumentAsOf.status === 200 && piutangApi.beforeDocumentAsOf.containsTargetInvoice === true && piutangApi.beforeDocumentAsOf.target !== null && piutangApi.currentAsOf.target !== null && piutangApi.beforeDocumentAsOf.target.outstandingAmountMinor === piutangApi.currentAsOf.target.outstandingAmountMinor && piutangApi.futureAsOf.status === 200 && piutangApi.futureAsOf.target !== null && piutangApi.futureAsOf.target.daysOverdue > piutangApi.currentAsOf.target.daysOverdue, piutangApiEvidence);
    record('piutang aging malformed asOfDate is rejected by API validation', piutangApi.malformedAsOf.status === 400, piutangApi.malformedAsOf);
    record('piutang aging historical export filename honors asOfDate but rows remain current-projection rows without boundary manifest', piutangApiEvidence.historicalExport.status === 200 && (piutangApiEvidence.historicalExport.contentDisposition ?? '').includes('piutang-aging-2026-12-16.csv') && piutangApiEvidence.historicalExport.containsBoundaryManifest === false, piutangApiEvidence.historicalExport);
    await page.evaluate(() => { window.location.hash = '#/piutang'; });
    await page.getByText('Open items piutang', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const piutangControlEvidence = {
      openItemsHeadingText: await page.locator('.open-items-heading').innerText().catch(() => ''),
      openItemsDateControlCount: await page.locator('.piutang-open-items input[type="date"]').count(),
      openItemsSelectControlCount: await page.locator('.piutang-open-items select').count(),
    };
    fact('archiveCutoff.piutangAging.controls', piutangControlEvidence);
    record('piutang aging UI exposes no operator as-of or range control; only server API accepts asOfDate', piutangControlEvidence.openItemsHeadingText.includes('Open items piutang') && piutangControlEvidence.openItemsDateControlCount === 0 && piutangControlEvidence.openItemsSelectControlCount === 0, piutangControlEvidence);
    await shot(page, 'piutang-r9-aging-current-state');

    // Round-8 probes for fraud, shift-close, and backup operator surfaces documented after round-7.
    await page.evaluate(() => { window.location.hash = '#/fraud'; });
    await page.getByText('Kesehatan scan', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const manualScanResponsePromise = page.waitForResponse((response) => response.url().includes('/api/fraud/scans') && response.request().method() === 'POST', { timeout: 30000 });
    await page.getByRole('button', { name: 'Jalankan scan manual' }).click();
    const manualScanResponse = await manualScanResponsePromise;
    await page.getByText('Scan manual selesai: coverage', { exact: false }).waitFor({ state: 'visible', timeout: 30000 });
    const manualScanMessage = await page.getByText('Scan manual selesai: coverage', { exact: false }).innerText();
    const manualScanDetails = { status: manualScanResponse.status(), message: manualScanMessage };
    fact('fraud.manualScan', manualScanDetails);
    record('fraud manual scan button posts scan and reports honest coverage outcome', (manualScanResponse.status() === 200 || manualScanResponse.status() === 201) && /coverage (complete|partial|unavailable)/.test(manualScanMessage) && /finding baru/.test(manualScanMessage) && /duplicate terdedup/.test(manualScanMessage), manualScanDetails);
    await shot(page, 'fraud-r8-manual-scan-desktop');

    await page.evaluate(() => { window.location.hash = '#/kasir'; });
    await settle(page);
    // The copied main-harness fixture intentionally ends with an open draft-isolation
    // cashier drawer. The owner close-other path is therefore the honest UI surface here;
    // the main harness already covers the open-form path interactively.
    await page.getByLabel('Hitung fisik').waitFor({ state: 'visible', timeout: 10000 });
    const drawerFormText = await page.locator('.drawer-form').innerText();
    const sessionMatch = drawerFormText.match(/Sesi laci\s+#(\d+)/);
    if (sessionMatch === null) throw new Error(`r8 probe could not parse drawer session id from: ${drawerFormText}`);
    const drawerSessionId = Number(sessionMatch[1]);
    await page.getByLabel('Hitung fisik').fill('100001');
    const drawerCloseResponsePromise = page.waitForResponse((response) => response.url().includes('/api/drawer/close') && response.request().method() === 'POST', { timeout: 10000 });
    await page.getByRole('button', { name: 'Tutup Laci' }).click();
    const drawerCloseResponse = await drawerCloseResponsePromise;
    await page.locator('.close-report').waitFor({ state: 'visible', timeout: 10000 });
    const closeReportText = await page.locator('.close-report').innerText();
    const drawerCloseDetails = { closeStatus: drawerCloseResponse.status(), drawerSessionId, closeReportText };
    fact('drawer.closeReport', drawerCloseDetails);
    record('owner close-other drawer workflow renders exact close evidence', (drawerCloseResponse.status() === 200 || drawerCloseResponse.status() === 201) && closeReportText.includes(`Laci #${drawerSessionId} tutup`) && closeReportText.includes('seharusnya') && closeReportText.includes('hitung fisik') && closeReportText.includes('selisih'), { closeStatus: drawerCloseResponse.status(), drawerSessionId, closeReportText });
    await shot(page, 'kasir-r8-drawer-close-desktop');

    await page.evaluate(() => { window.location.hash = '#/akuntansi'; });
    await page.getByText('Pengecualian selisih kas', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const exceptionSection = page.locator('section[aria-labelledby="drawer-exception-title"]');
    const exceptionRow = exceptionSection.locator(`xpath=.//tbody/tr[normalize-space(td[1])="${drawerSessionId}"]`);
    await exceptionRow.waitFor({ state: 'visible', timeout: 10000 });
    const exceptionRowText = await exceptionRow.innerText();
    await exceptionRow.getByRole('button', { name: 'Putuskan' }).click();
    const decisionForm = page.locator('form[aria-labelledby="drawer-decision-form-title"]');
    await decisionForm.waitFor({ state: 'visible', timeout: 10000 });
    await decisionForm.locator('select').selectOption('accept_over');
    await decisionForm.getByLabel('Alasan').fill('Browser QA r9: kelebihan kas kecil diterima sebagai pendapatan lain-lain.');
    const drawerDecisionResponsePromise = page.waitForResponse((response) => response.url().includes('/api/accounting/drawer-exceptions/decision') && response.request().method() === 'POST', { timeout: 10000 });
    await decisionForm.getByRole('button', { name: 'Simpan keputusan' }).click();
    const drawerDecisionResponse = await drawerDecisionResponsePromise;
    await page.getByText('Keputusan tersimpan', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const decisionNotice = await page.getByText('Keputusan tersimpan', { exact: false }).innerText();
    const remainingTargetRows = await exceptionSection.locator(`xpath=.//tbody/tr[normalize-space(td[1])="${drawerSessionId}"]`).count();
    const drawerDecisionDetails = { status: drawerDecisionResponse.status(), drawerSessionId, exceptionRowText, decisionNotice, remainingTargetRows };
    fact('drawer.varianceDecision', drawerDecisionDetails);
    record('owner drawer variance decision posts and clears exception queue row', (drawerDecisionResponse.status() === 200 || drawerDecisionResponse.status() === 201) && decisionNotice.includes('Keputusan tersimpan') && decisionNotice.includes('jurnal') && remainingTargetRows === 0, drawerDecisionDetails);
    await shot(page, 'akuntansi-r8-drawer-decision-desktop');

    await page.evaluate(() => { window.location.hash = '#/admin/backup'; });
    await page.getByText('Restore produksi belum aktif', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    await settle(page);
    const copyButton = page.getByRole('button', { name: 'Buat salinan lokal' }).first();
    const backupCopyHonesty = {
      copyButtonCount: await page.getByRole('button', { name: 'Buat salinan lokal' }).count(),
      firstDisabled: await copyButton.isDisabled().catch(() => null),
      blockerVisible: await page.getByText('Salinan plaintext lokal tidak tersedia untuk backup protected v2', { exact: false }).isVisible().catch(() => false),
    };
    fact('backup.copyHonesty', backupCopyHonesty);
    record('protected v2 backup copy action is disabled with honest plaintext-copy explanation', backupCopyHonesty.copyButtonCount > 0 && backupCopyHonesty.firstDisabled === true && backupCopyHonesty.blockerVisible === true, backupCopyHonesty);

    const verifySnapshotResponsePromise = page.waitForResponse((response) => /\/api\/backups\/[^/]+\/verify$/.test(new URL(response.url()).pathname) && response.request().method() === 'POST', { timeout: 20000 });
    await page.getByRole('button', { name: 'Verifikasi snapshot' }).first().click();
    const verifySnapshotResponse = await verifySnapshotResponsePromise;
    await page.getByText('Verifikasi snapshot lulus', { exact: false }).waitFor({ state: 'visible', timeout: 20000 });
    const verifySnapshotNotice = await page.getByText('Verifikasi snapshot lulus', { exact: false }).innerText();
    const productionRestoreControlCount = await page.locator('button, a').filter({ hasText: /restore produksi|aktivasi restore/i }).count();
    const drillBeforeCounts = probeBusinessCounts();
    const drillResponsePromise = page.waitForResponse((response) => /\/api\/backups\/[^/]+\/drill$/.test(new URL(response.url()).pathname) && response.request().method() === 'POST', { timeout: 30000 });
    await page.getByRole('button', { name: 'Uji restore file non-produksi' }).first().click();
    const drillResponse = await drillResponsePromise;
    const drillResponseBody = await drillResponse.text();
    await page.getByText('Uji restore file non-produksi lulus.', { exact: false }).waitFor({ state: 'visible', timeout: 30000 });
    await page.getByText('Tidak ada data produksi yang diganti.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const drillNotice = await page.getByText('Uji restore file non-produksi lulus.', { exact: false }).innerText();
    const drillAfterCounts = probeBusinessCounts();
    const backupVerificationDetails = { verifyStatus: verifySnapshotResponse.status(), verifySnapshotNotice, drillStatus: drillResponse.status(), drillNotice, drillResponseBody, productionRestoreControlCount, drillBeforeCounts, drillAfterCounts };
    fact('backup.verifyAndDrill', backupVerificationDetails);
    // Round-9 current state: the fixture provisions the owner recovery private
    // key exactly like the main harness, so the protected drill passes
    // positively here. The r8 negative fail-closed path (drill without the key)
    // is no longer the exercised operator path; the round-9 report documents
    // that delta explicitly.
    record('protected v2 verification passes and non-production drill passes without production restore controls or business mutation', (verifySnapshotResponse.status() === 200 || verifySnapshotResponse.status() === 201) && verifySnapshotNotice.includes('Evidence append-only') && (drillResponse.status() === 200 || drillResponse.status() === 201) && drillNotice.includes('Tidak ada data produksi yang diganti.') && productionRestoreControlCount === 0 && JSON.stringify(drillBeforeCounts) === JSON.stringify(drillAfterCounts), backupVerificationDetails);
    await shot(page, 'backup-r9-verify-drill-pass-desktop');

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
  console.log(`[r9-probe] ${evidence.pass ? 'PASS' : 'FAIL'} evidence: ${outRoot}`);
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
