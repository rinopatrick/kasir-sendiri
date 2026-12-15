import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';

const root = process.cwd();
const artifactRoot = resolve(root, 'artifacts/browser-qa-r6/targeted');
const shotRoot = join(artifactRoot, 'screenshots');
const dbPath = join(artifactRoot, 'probe.db');
const clientDist = resolve(root, 'artifacts/browser-qa/latest/client-dist');
const evidence: any = { startedAt: new Date().toISOString(), checks: [], screenshots: [], consoleEvents: [] };
let currentLabel = 'setup';

function log(message: string): void { console.log(`[probe-r6] ${message}`); }
function record(area: string, id: string, pass: boolean, details: unknown): void {
  evidence.checks.push({ area, id, pass, details, at: new Date().toISOString() });
  log(`${pass ? 'PASS' : 'FAIL'} ${area}/${id}: ${typeof details === 'string' ? details : JSON.stringify(details)}`);
}
function check(area: string, id: string, pass: boolean, details: unknown): boolean { record(area, id, pass, details); return pass; }
async function shot(page: any, name: string): Promise<string> {
  const rel = `screenshots/${name}.png`;
  await page.screenshot({ path: join(artifactRoot, rel), fullPage: true });
  evidence.screenshots.push(rel);
  return rel;
}
function wire(page: any): void {
  page.on('console', (message: any) => {
    if (message.type() === 'error') evidence.consoleEvents.push({ label: currentLabel, kind: 'console-error', message: message.text(), url: page.url() });
  });
  page.on('pageerror', (error: Error) => evidence.consoleEvents.push({ label: currentLabel, kind: 'page-error', message: error.message, url: page.url() }));
  page.on('response', (response: any) => {
    if (response.status() >= 500) evidence.consoleEvents.push({ label: currentLabel, kind: 'http-5xx', message: `HTTP ${response.status()}`, url: response.url() });
  });
  page.on('requestfailed', (request: any) => evidence.consoleEvents.push({ label: currentLabel, kind: 'request-failed', message: request.failure()?.errorText ?? 'request failed', url: request.url() }));
}
async function freePort(): Promise<number> {
  return await new Promise((resolvePort, rejectPort) => {
    const server = createTcpServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') { server.close(); rejectPort(new Error('no loopback port')); return; }
      const port = address.port;
      server.close(() => resolvePort(port));
    });
  });
}
function startApi(port: number): { child: ChildProcess; ready: Promise<void> } {
  const child = spawn(process.execPath, ['src/server/index.ts'], {
    cwd: root,
    env: { ...process.env, KASIR_DB: dbPath, KASIR_BACKUP_ROOT: join(artifactRoot, 'backups'), PORT: String(port), KASIR_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const out = join(artifactRoot, 'api.stdout.log'); const err = join(artifactRoot, 'api.stderr.log');
  child.stdout?.on('data', (chunk) => writeFileSync(out, `${existsSync(out) ? readFileSync(out, 'utf8') : ''}${chunk}`));
  child.stderr?.on('data', (chunk) => writeFileSync(err, `${existsSync(err) ? readFileSync(err, 'utf8') : ''}${chunk}`));
  const ready = new Promise<void>((resolveReady, rejectReady) => {
    const timer = setTimeout(() => rejectReady(new Error('API readiness timeout')), 15000);
    child.stdout?.on('data', (chunk: Buffer) => {
      if (chunk.toString('utf8').includes('KasirSendiri API listening')) { clearTimeout(timer); resolveReady(); }
    });
    child.once('exit', (code) => { clearTimeout(timer); rejectReady(new Error(`API exited early: ${code}`)); });
  });
  return { child, ready };
}
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
function serveClient(port: number, apiPort: number): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/')) {
      const proxy = httpRequest({ hostname: '127.0.0.1', port: apiPort, path: `${url.pathname}${url.search}`, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${apiPort}` } }, (upstream) => {
        res.writeHead(upstream.statusCode ?? 502, upstream.headers);
        upstream.pipe(res);
      });
      proxy.on('error', () => { res.writeHead(502); res.end('api proxy error'); });
      req.pipe(proxy);
      return;
    }
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = resolve(clientDist, `.${pathname}`);
    try {
      if (!file.startsWith(clientDist)) throw new Error('bad path');
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      const body = readFileSync(join(clientDist, 'index.html'));
      res.writeHead(200, { 'content-type': MIME['.html'] });
      res.end(body);
    }
  });
}
async function listen(server: Server, port: number): Promise<void> { await new Promise<void>((resolveListen) => server.listen(port, '127.0.0.1', () => resolveListen())); }
async function fixtureApi(page: any, input: { method: string; path: string; body?: unknown; csrfToken?: string }): Promise<any> {
  return await page.evaluate(async ({ method, path, body, csrfToken }: any) => {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let payload: any = null;
    try { payload = text === '' ? null : JSON.parse(text); } catch { payload = { raw: text }; }
    if (!response.ok) throw new Error(`${response.status} ${text}`);
    return payload;
  }, input);
}
async function meCsrf(page: any): Promise<string> { const me = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' }); return String(me.csrfToken); }
async function settle(page: any, ms = 450): Promise<void> { await page.waitForTimeout(ms); }
async function visible(page: any, text: string): Promise<boolean> { return await page.getByText(text, { exact: false }).first().isVisible().catch(() => false); }
async function loginPassword(page: any, username: string, password: string, nextPassword?: string): Promise<void> {
  await page.getByLabel('Username').first().fill(username);
  await page.getByLabel('Password', { exact: true }).first().fill(password);
  await page.getByRole('button', { name: /^(Masuk|Buka kunci)$/ }).first().click();
  await page.waitForTimeout(1000);
  const current = page.getByLabel('Password saat ini');
  if (await current.isVisible().catch(() => false)) {
    if (nextPassword === undefined) throw new Error(`${username} requires forced password change but no replacement was supplied`);
    await current.fill(password);
    await page.getByLabel('Password baru', { exact: true }).fill(nextPassword);
    await page.getByLabel('Konfirmasi password baru').fill(nextPassword);
    await page.getByRole('button', { name: 'Ganti password' }).click();
  }
  await page.waitForTimeout(900);
}
async function logout(page: any): Promise<void> {
  await page.locator('.user-menu button').filter({ hasText: 'Keluar' }).click();
  await page.getByRole('heading', { name: 'Masuk ke toko' }).waitFor({ state: 'visible', timeout: 10000 });
}
async function storageKeys(page: any, prefix: string): Promise<any[]> {
  return await page.evaluate((prefixArg) => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
    .filter((key): key is string => key !== null && key.startsWith(prefixArg))
    .map((key) => { const raw = localStorage.getItem(key); let parsed: unknown = null; try { parsed = raw === null ? null : JSON.parse(raw); } catch {} return { key, value: parsed }; }), prefix);
}
function insertMovement(idem: string, itemId: number, qty: number, qtyScaled: number, unitCostMinor: number): void {
  const db = new DatabaseSync(dbPath);
  db.prepare(`INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor)
    VALUES ('purchase',?,?,NULL,1,NULL,'qa-probe-device',?,? / 100.0,NULL,NULL,NULL,'stok awal probe r6','qa-probe',?,?)`).run(itemId, qty, idem, unitCostMinor, qtyScaled, unitCostMinor);
  db.close();
}
function updateCustomerPhone(customerId: string): void {
  const db = new DatabaseSync(dbPath);
  db.prepare('UPDATE customers SET phone = ? WHERE id = ?').run('081234567890', customerId);
  db.close();
}
function piutangDueDaysForH7(now = new Date()): number {
  const utcTransactionDate = now.toISOString().slice(0, 10);
  const jakartaParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => jakartaParts.find((entry) => entry.type === type)?.value ?? '';
  const businessDate = `${part('year')}-${part('month')}-${part('day')}`;
  return 7 + Math.round((Date.parse(`${businessDate}T00:00:00.000Z`) - Date.parse(`${utcTransactionDate}T00:00:00.000Z`)) / 86400000);
}
async function openCashierDrawer(page: any): Promise<void> {
  if (await page.getByLabel('Modal awal').isVisible().catch(() => false)) {
    await page.getByLabel('Modal awal').fill('100000');
    await page.getByRole('button', { name: 'Buka Laci' }).click();
    await page.getByText('Sesi laci', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
  }
}
async function addSp59ToCart(page: any, qty = '1', pay = '12000'): Promise<void> {
  await page.getByLabel('Scan / kode item').fill('SP-59');
  await page.getByLabel('Qty').fill(qty);
  await page.getByRole('button', { name: 'Tambah' }).click();
  await page.getByText('rautan kenko besar SP-59', { exact: false }).waitFor({ state: 'visible', timeout: 5000 });
  await page.getByLabel('Nominal Tunai').fill(pay);
  await settle(page, 350);
}
async function main(): Promise<void> {
  rmSync(artifactRoot, { recursive: true, force: true });
  mkdirSync(shotRoot, { recursive: true });
  if (!existsSync(join(clientDist, 'index.html'))) throw new Error('client-dist missing; run npm run test:browser first');
  const apiPort = await freePort(); const clientPort = await freePort();
  const api = startApi(apiPort);
  const client = serveClient(clientPort, apiPort);
  let browser: any = null;
  let exitCode = 0;
  try {
    await api.ready; await listen(client, clientPort);
    const baseUrl = `http://127.0.0.1:${clientPort}/`;
    evidence.baseUrl = baseUrl; evidence.apiPort = apiPort; evidence.clientPort = clientPort;
    const executable = process.env.KASIR_QA_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    browser = await chromium.launch({ executablePath: executable, headless: true });
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    wire(page);

    currentLabel = 'bootstrap-owner';
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Buat akun owner toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Username').fill('qaowner');
    await page.getByLabel('Nama tampilan').fill('QA Owner');
    await page.getByLabel('Password', { exact: true }).fill('browser-qa-pass-1');
    await page.getByLabel('Konfirmasi password').fill('browser-qa-pass-1');
    await page.getByLabel('Nama perangkat').fill('QA probe device');
    await page.getByLabel('ID lokasi').fill('1');
    await page.getByRole('button', { name: 'Buat owner pertama' }).click();
    await page.getByText('Scan item pertama untuk mulai transaksi.').waitFor({ state: 'visible', timeout: 10000 });

    insertMovement('probe-r6-purchase-sp59', 1, 30, 30000000, 800000);
    insertMovement('probe-r6-purchase-buku', 2, 10, 10000000, 350000);
    let csrf = await meCsrf(page);
    const userA = await fixtureApi(page, { method: 'POST', path: '/api/auth/users', csrfToken: csrf, body: { username: 'qacashiera', displayName: 'QA Cashier A', password: 'cashier-a-temp-1', roles: ['cashier'], locationScopeMode: 'all', reason: 'browser QA r6 multi-user fixture' } });
    const userB = await fixtureApi(page, { method: 'POST', path: '/api/auth/users', csrfToken: csrf, body: { username: 'qacashierb', displayName: 'QA Cashier B', password: 'cashier-b-temp-1', roles: ['cashier'], locationScopeMode: 'all', reason: 'browser QA r6 multi-user fixture' } });
    evidence.users = { userA, userB };

    currentLabel = 'fixture-piutang';
    const customer = await fixtureApi(page, { method: 'POST', path: '/api/customers/inline', csrfToken: csrf, body: { displayName: 'QA WA Piutang' } });
    const customerId = String(customer.id);
    updateCustomerPhone(customerId);
    await fixtureApi(page, { method: 'PATCH', path: `/api/customers/${encodeURIComponent(customerId)}/credit-policy`, csrfToken: csrf, body: { creditEnabled: true, defaultDueDays: piutangDueDaysForH7(), reason: 'browser QA r6 mengaktifkan kredit piutang WA' } });
    const drawer = await fixtureApi(page, { method: 'POST', path: '/api/drawer/open', csrfToken: csrf, body: { locationId: 1, openingFloat: 100000, idempotencyKey: 'probe-r6-piutang-drawer-open' } });
    const ownerSale = await fixtureApi(page, { method: 'POST', path: '/api/sales', csrfToken: csrf, body: { locationId: 1, cashSessionId: Number(drawer.sessionId), idempotencyKey: 'probe-r6-piutang-credit-sale', lines: [{ itemId: 1, qtyExact: '1.000005', unitPriceMinor: '1200000', discountPercentExact: '0' }], payments: [{ channelCode: 'cash', amountMinor: '700000' }, { channelCode: 'customer_credit', amountMinor: '500006' }], credit: { customerId } } });
    await fixtureApi(page, { method: 'POST', path: '/api/drawer/close', csrfToken: csrf, body: { sessionId: Number(drawer.sessionId), countedCash: 107000, idempotencyKey: 'probe-r6-piutang-drawer-close' } });
    evidence.piutangFixture = { customerId, invoiceId: ownerSale.receivableDocumentId, saleRef: ownerSale.refId };

    currentLabel = 'login-cashier-a';
    await logout(page);
    await loginPassword(page, 'qacashiera', 'cashier-a-temp-1', 'cashier-a-final-1');
    await page.getByText('Scan item pertama untuk mulai transaksi.').waitFor({ state: 'visible', timeout: 10000 });
    await openCashierDrawer(page);

    currentLabel = 'kasir-draft-recovery-success';
    await addSp59ToCart(page, '1', '12000');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Draft kasir dipulihkan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const recoveryShot = await shot(page, '01-kasir-draft-recovery-banner');
    check('kasir', 'draft-restore-after-refresh', await visible(page, '1 baris item dipulihkan') && await visible(page, 'rautan kenko besar SP-59'), { screenshot: recoveryShot });
    await page.getByRole('button', { name: 'Lanjutkan draft', exact: true }).click();
    await page.getByRole('button', { name: 'Simpan Penjualan', exact: true }).click();
    await page.getByText('tersimpan. Total bayar', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const keysAfterSuccess = await storageKeys(page, 'kasir-sendiri.cart-draft.v1');
    check('kasir', 'successful-submit-clears-draft', keysAfterSuccess.length === 0, { keysAfterSuccess });

    currentLabel = 'kasir-submit-ambiguous-intentional-abort';
    await addSp59ToCart(page, '1', '12000');
    await page.route('**/api/sales', async (route: any) => { await route.abort('failed'); });
    await page.getByRole('button', { name: 'Simpan Penjualan', exact: true }).click();
    await page.getByText('Transaksi mungkin sudah tersimpan di server.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const ambiguousTextPresent = await visible(page, 'Periksa riwayat penjualan sebelum input ulang');
    const historyGuidancePresent = await visible(page, 'riwayat penjualan');
    const ambiguousShot = await shot(page, '02-kasir-submit-ambiguous-cashier');
    check('kasir', 'failed-submit-guides-history-check', ambiguousTextPresent && historyGuidancePresent, { screenshot: ambiguousShot, cashierSeesDirectAuditLink: await visible(page, 'Buka riwayat penjualan') });
    await page.unroute('**/api/sales');

    currentLabel = 'multi-user-switch';
    const keysBeforeSwitch = await storageKeys(page, 'kasir-sendiri.cart-draft.v1');
    await page.getByRole('button', { name: 'Ganti pengguna' }).click();
    await page.getByRole('heading', { name: 'Layar terkunci' }).waitFor({ state: 'visible', timeout: 10000 });
    await loginPassword(page, 'qacashierb', 'cashier-b-temp-1', 'cashier-b-final-1');
    await page.waitForTimeout(1500);
    const bSeesSp59 = await visible(page, 'rautan kenko besar SP-59');
    const bSeesRecoveryBanner = await visible(page, 'Draft kasir dipulihkan');
    const switchShot = await shot(page, '03-multiuser-after-switch-b');
    const keysAfterSwitch = await storageKeys(page, 'kasir-sendiri.cart-draft.v1');
    check('multi-user', 'switch-user-does-not-leak-cart', !bSeesSp59 && !bSeesRecoveryBanner, { screenshot: switchShot, bSeesSp59, bSeesRecoveryBanner, keysBeforeSwitch, keysAfterSwitch });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const reloadBSeesSp59 = await visible(page, 'rautan kenko besar SP-59');
    const reloadBSeesRecoveryBanner = await visible(page, 'Draft kasir dipulihkan');
    check('multi-user', 'fresh-reload-user-b-does-not-restore-user-a-draft', !reloadBSeesSp59 && !reloadBSeesRecoveryBanner, { reloadBSeesSp59, reloadBSeesRecoveryBanner, keys: await storageKeys(page, 'kasir-sendiri.cart-draft.v1') });

    currentLabel = 'piutang-draft-whatsapp';
    await logout(page);
    await loginPassword(page, 'qaowner', 'browser-qa-pass-1');
    await page.evaluate(() => { window.location.hash = '#/piutang'; });
    await page.getByText('Dokumen dalam bucket', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const waLink = page.getByRole('link', { name: 'WhatsApp', exact: true }).first();
    const waHref = await waLink.getAttribute('href');
    const waUrl = waHref === null ? null : new URL(waHref);
    const waMessage = waUrl === null ? null : decodeURIComponent(waUrl.searchParams.get('text') ?? '');
    const waPass = waUrl !== null
      && waUrl.origin === 'https://wa.me'
      && waUrl.pathname === '/6281234567890'
      && (waMessage ?? '').includes('QA WA Piutang')
      && (waMessage ?? '').includes(String(evidence.piutangFixture.invoiceId));
    evidence.whatsapp = { href: waHref, decodedMessage: waMessage };
    check('piutang', 'whatsapp-deep-link-format', waPass, evidence.whatsapp);
    await page.locator('form[aria-labelledby="followup-title"] select').first().selectOption(String(evidence.piutangFixture.invoiceId));
    await page.getByLabel('Catatan').fill('catatan follow-up R6 belum submit');
    await settle(page, 450);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Draft piutang dipulihkan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const noteValue = await page.getByLabel('Catatan').inputValue();
    const invoiceValue = await page.locator('form[aria-labelledby="followup-title"] select').first().inputValue();
    const piutangShot = await shot(page, '04-piutang-draft-recovery');
    check('piutang', 'followup-draft-restored-after-refresh', noteValue === 'catatan follow-up R6 belum submit' && invoiceValue === String(evidence.piutangFixture.invoiceId), { screenshot: piutangShot, noteValue, invoiceValue, keys: await storageKeys(page, 'kasir-sendiri.piutang-followup-draft.v1') });

    currentLabel = 'opname-draft';
    await page.evaluate(() => { window.location.hash = '#/opname'; });
    await page.getByText('Stock Opname', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: 'Sesi baru' }).click();
    await page.getByRole('button', { name: 'Buat draft', exact: true }).click();
    await page.getByRole('button', { name: 'Aktifkan', exact: true }).click();
    await page.getByLabel('Qty hitung SP-59').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Qty hitung SP-59').fill('7');
    await page.getByLabel('Catatan hitung SP-59').fill('draft opname R6');
    await settle(page, 500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('button.qty-link').first().click();
    await page.getByText('Draft opname dipulihkan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const restoredQty = await page.getByLabel('Qty hitung SP-59').inputValue();
    const restoredNote = await page.getByLabel('Catatan hitung SP-59').inputValue();
    const opnameRestoreShot = await shot(page, '05-opname-draft-recovery');
    check('opname', 'unsaved-count-survives-refresh', restoredQty === '7' && restoredNote === 'draft opname R6', { screenshot: opnameRestoreShot, restoredQty, restoredNote, keys: await storageKeys(page, 'kasir-sendiri.opname-count-draft.v1') });

    currentLabel = 'opname-staleness';
    csrf = await meCsrf(page);
    const sessions = await fixtureApi(page, { method: 'GET', path: '/api/opname/sessions?locationId=1' });
    const sessionId = String(sessions.sessions[0].sessionId);
    const detail = await fixtureApi(page, { method: 'GET', path: `/api/opname/sessions/${encodeURIComponent(sessionId)}` });
    const line = detail.lines.find((candidate: any) => Number(candidate.itemId) === 1);
    await fixtureApi(page, { method: 'POST', path: `/api/opname/sessions/${encodeURIComponent(sessionId)}/counts`, csrfToken: csrf, body: { lineId: line.id, countedQty: '3', note: 'server lebih baru R6', idempotencyKey: 'probe-r6-server-newer-count', expectedSessionVersion: detail.version } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('button.qty-link').first().click();
    await page.getByText('Draft opname dipulihkan.', { exact: false }).waitFor({ state: 'visible', timeout: 10000 });
    const staleQty = await page.getByLabel('Qty hitung SP-59').inputValue();
    const staleVisible = await visible(page, 'draft basi dihapus');
    const serverCountVisible = await visible(page, 'terkirim 3');
    const opnameStaleShot = await shot(page, '06-opname-stale-draft-dropped');
    check('opname', 'stale-draft-does-not-overwrite-newer-server-data', staleQty === '' && staleVisible && serverCountVisible, { screenshot: opnameStaleShot, staleQty, staleVisible, serverCountVisible, keys: await storageKeys(page, 'kasir-sendiri.opname-count-draft.v1') });

    currentLabel = 'mobile-nav';
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { window.location.hash = '#/kasir'; });
    await settle(page, 800);
    const navClosedHeight = await page.locator('.module-nav').first().evaluate((el: HTMLElement) => el.getBoundingClientRect().height);
    await page.getByRole('button', { name: 'Menu modul' }).click();
    await settle(page, 250);
    const mobileLinks = await page.locator('.module-nav-links a').evaluateAll((els) => els.map((el) => ({ text: el.textContent, href: el.getAttribute('href'), visible: !!(el as HTMLElement).offsetWidth || !!(el as HTMLElement).offsetHeight })));
    const navOpenHeight = await page.locator('.module-nav').first().evaluate((el: HTMLElement) => el.getBoundingClientRect().height);
    const mobileNavShot = await shot(page, '07-mobile-nav-open-18-routes');
    evidence.mobileNav = { navClosedHeight, navOpenHeight, linkCount: mobileLinks.length, links: mobileLinks, budgetPx: 180, screenshot: mobileNavShot };
    check('mobile-nav', '18-routes-collapsed-within-height-budget', navClosedHeight <= 180 && mobileLinks.length === 18 && mobileLinks.every((link: any) => link.visible), evidence.mobileNav);
    await page.setViewportSize({ width: 1366, height: 900 });

    currentLabel = 'console-sweep';
    const sweepStart = evidence.consoleEvents.length;
    const routes = ['#/kasir','#/stok','#/opname','#/transfer','#/piutang','#/fraud','#/pelanggan','#/retur','#/admin/retur','#/admin/users','#/admin/roles','#/admin/policies','#/admin/devices','#/approvals','#/audit','#/akuntansi','#/admin/backup','#/admin/attachments'];
    const sweep: any[] = [];
    for (const hash of routes) {
      await page.evaluate((nextHash) => { window.location.hash = nextHash; }, hash);
      await settle(page, 900);
      sweep.push({ hash, title: await page.title(), h1: await page.locator('h1').first().textContent().catch(() => null) });
    }
    const sweepEvents = evidence.consoleEvents.slice(sweepStart);
    evidence.consoleSweep = { routes, sweep, events: sweepEvents };
    check('console', 'all-routes-zero-console-errors', sweepEvents.length === 0, { eventCount: sweepEvents.length, events: sweepEvents, routes: sweep });

    evidence.finishedAt = new Date().toISOString();
    writeFileSync(join(artifactRoot, 'targeted-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  } catch (error) {
    exitCode = 1;
    evidence.fatal = error instanceof Error ? error.stack ?? error.message : String(error);
    writeFileSync(join(artifactRoot, 'targeted-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
    console.error(error);
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    await new Promise((resolveClose) => client.close(() => resolveClose(undefined)));
    if (api.child.exitCode === null && api.child.signalCode === null) api.child.kill();
  }
  process.exit(exitCode);
}

await main();
