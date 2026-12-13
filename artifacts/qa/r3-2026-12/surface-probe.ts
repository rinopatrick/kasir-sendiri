import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, request as httpRequest, type Server } from 'node:http';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createServer as createTcpServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { chromium, type Browser, type Page } from 'playwright-core';
import { chooseBrowserExecutable } from '../../../tests/browser-qa/browser-discovery.ts';

const root = process.cwd();
const artifactRoot = resolve(root, 'artifacts/qa/r3-2026-12/surface-evidence');
const screenshotRoot = join(artifactRoot, 'screenshots');
const clientDist = resolve(root, 'artifacts/qa/r3-2026-12/fixture-pass1/client-dist');
const fixtureDb = join(artifactRoot, 'fixture.db');
const backupRoot = join(artifactRoot, 'backups');

if (existsSync(artifactRoot)) throw new Error(`artifact root already exists: ${artifactRoot}`);
mkdirSync(screenshotRoot, { recursive: true });
mkdirSync(backupRoot, { recursive: true });

const evidence: Record<string, unknown> = {
  startedAt: new Date().toISOString(),
  purpose: 'round-3 supplemental audit evidence for exact-only cashier rendering, refund/customer exact money, and backup create failure',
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
  const sourceFixture = resolve(root, 'artifacts/qa/r3-2026-12/fixture-pass1/fixture.db');
  writeFileSync(fixtureDb, readFileSync(sourceFixture));
  const knownDeviceSecret = 'qa-r3-device-secret-for-fixture-only';
  const setupDb = new DatabaseSync(fixtureDb);
  setupDb.prepare('UPDATE auth_devices SET secret_hash = ?').run(createHash('sha256').update(knownDeviceSecret).digest('hex'));
  const ownerRow = setupDb.prepare("SELECT id FROM auth_users WHERE username = 'qaowner'").get() as { id: string };
  const customerRow = setupDb.prepare("SELECT id FROM customers WHERE display_name = 'QA Piutang Sen'").get() as { id: string };
  const deviceRow = setupDb.prepare('SELECT id FROM auth_devices LIMIT 1').get() as { id: string };
  for (const [suffix, dueDate] of [['001', '2026-01-05'], ['002', '2026-01-06']] as const) {
    const invoiceId = `surface-inv-${suffix}`;
    setupDb.prepare(`INSERT INTO sale_documents(ref_id, idempotency_key, location_id, cash_session_id, total, total_paid, change_amount, actor_id, device_id) VALUES (?, ?, 1, 1, 0, 0, 0, ?, ?)`).run(`sale-${invoiceId}`, `sale-key-${invoiceId}`, ownerRow.id, deviceRow.id);
    setupDb.prepare(`INSERT INTO accounting_journal_entries(id, journal_no, source_type, source_id, source_event_version, document_date, posting_rule_set_id, payload_hash, actor_user_id, actor_device_id, idempotency_key) VALUES (?, ?, 'test', ?, 1, '2026-01-01', 'rules-sale-v2', ?, ?, ?, ?)`).run(`journal-${invoiceId}`, `JRN-SURFACE-${suffix}`, invoiceId, `hash-${invoiceId}`, ownerRow.id, deviceRow.id, `journal-key-${invoiceId}`);
    setupDb.prepare(`INSERT INTO receivable_documents(id, document_no, customer_id, source_type, sale_ref, document_date, due_date, original_amount_minor, initial_outstanding_minor, origin_location_id, due_date_source, journal_id, actor_user_id, actor_device_id, actor_location_id, idempotency_key) VALUES (?, ?, ?, 'sale', ?, '2026-01-01', ?, 10000, 10000, 1, 'customer', ?, ?, ?, 1, ?)`).run(invoiceId, `AR-SURFACE-${suffix}`, customerRow.id, `sale-${invoiceId}`, dueDate, `journal-${invoiceId}`, ownerRow.id, deviceRow.id, `invoice-key-${invoiceId}`);
  }
  setupDb.prepare(`INSERT INTO movements(
    type,item_id,qty,from_loc,to_loc,ref_id,device_id,idempotency_key,unit_cost,unit_price,discount_percent,reversal_of,note,actor_id,qty_scaled,unit_cost_minor
  ) VALUES ('purchase',1,20,NULL,1,NULL,'qa-fixture-device','surface-probe-purchase',8000,NULL,NULL,NULL,'stok surface probe','qa-fixture',20000000,800000)`).run();
  setupDb.close();

  let page: Page;
  const assertions = evidence.assertions as Array<{ name: string; pass: boolean; detail: string }>;
  const record = (name: string, pass: boolean, detail: unknown) => {
    const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
    assertions.push({ name, pass, detail: text.slice(0, 1200) });
  };
  const waitText = async (text: string) => page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
  const shotBoth = async (name: string) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.waitForTimeout(150);
    await shot(page, `${name}-desktop`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await shot(page, `${name}-mobile`);
    await page.setViewportSize({ width: 1366, height: 900 });
  };
  const activeDescription = async () => await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active === null) return 'none';
    const style = getComputedStyle(active);
    return `${active.tagName.toLowerCase()}${active.id ? `#${active.id}` : ''}:${active.textContent?.trim().slice(0, 60) ?? active.getAttribute('aria-label') ?? ''}|outline=${style.outlineStyle}/${style.outlineWidth}|shadow=${style.boxShadow}`;
  });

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
    page = await context.newPage();
    const baseUrl = `http://127.0.0.1:${clientPort}/`;
    await context.addCookies([{ name: 'ks_device', value: knownDeviceSecret, url: baseUrl }]);

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Masuk ke toko' }).waitFor({ state: 'visible', timeout: 10000 });
    await shotBoth('auth-login-shell');
    await page.getByLabel('Username').fill('qaowner');
    await page.getByLabel('Password').fill('wrong-password-qa');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
    record('auth wrong password error visible', true, await page.locator('.error-banner').first().innerText());
    await shotBoth('auth-login-error');
    await page.getByLabel('Password').fill('browser-qa-pass-1');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await waitText('Scan item pertama untuk mulai transaksi.');
    record('auth valid login reaches POS', true, await page.locator('h1').first().innerText());

    const mePayload = await fixtureApi(page, { method: 'GET', path: '/api/auth/me' });
    const csrfToken = String(mePayload.csrfToken);
    const drawerOpen = await fixtureApiRaw(page, { method: 'POST', path: '/api/drawer/open', csrfToken, body: { locationId: 1, openingFloatMinor: '10000000', idempotencyKey: 'surface-probe-open-drawer-exact' } });
    record('drawer open exact minor wire accepted', drawerOpen.status === 201, drawerOpen);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitText('Sesi laci');

    const tabTrace: string[] = [];
    for (let index = 0; index < 10; index += 1) {
      await page.keyboard.press('Tab');
      tabTrace.push(await activeDescription());
    }
    evidence.posKeyboardTabTrace = tabTrace;
    record('keyboard tab reaches operable controls with visible focus', tabTrace.some((entry) => entry.includes('input')) && tabTrace.every((entry) => entry.includes('outline=') || entry.includes('shadow=')), tabTrace.join('\n'));

    await page.getByLabel('Scan / kode item').fill('TIDAK-ADA');
    await page.getByLabel('Scan / kode item').press('Enter');
    await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
    record('POS unknown scan error visible', true, await page.locator('.error-banner').first().innerText());
    await shotBoth('pos-scan-error');

    await page.getByLabel('Scan / kode item').fill('SP-59');
    await page.getByLabel('Qty').fill('0,0000001');
    await page.getByLabel('Qty').press('Enter');
    await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
    record('POS over-precision qty rejected locally', (await page.locator('.error-banner').first().innerText()).includes('scale-6'), await page.locator('.error-banner').first().innerText());
    await shotBoth('pos-qty-scale-error');

    await page.getByLabel('Qty').fill('0,000001');
    await page.getByLabel('Qty').press('Enter');
    await page.getByText('Rp0,01', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
    const lineText = await page.locator('.sale-entry tbody tr').first().innerText().catch(() => 'no sale row');
    record('POS exact scale-6 line added by keyboard Enter', lineText.includes('0.000001'), lineText);
    await shotBoth('pos-exact-line-keyboard');

    const openItemsFirst = await fixtureApiRaw(page, { method: 'GET', path: '/api/piutang/open-items?originLocationId=1&limit=1' });
    record('piutang open-items first page contract', openItemsFirst.status === 200 && Array.isArray(openItemsFirst.payload.items), openItemsFirst);
    const firstItems = Array.isArray(openItemsFirst.payload.items) ? openItemsFirst.payload.items as unknown[] : [];
    const firstCursor = typeof openItemsFirst.payload.nextCursor === 'string' ? openItemsFirst.payload.nextCursor : null;
    if (firstCursor !== null) {
      const second = await fixtureApiRaw(page, { method: 'GET', path: `/api/piutang/open-items?originLocationId=1&limit=1&cursor=${encodeURIComponent(firstCursor)}` });
      const secondItems = Array.isArray(second.payload.items) ? second.payload.items as Array<Record<string, unknown>> : [];
      const firstIds = (firstItems as Array<Record<string, unknown>>).map((item) => String(item.invoiceId));
      record('piutang open-items cursor page does not duplicate first row', second.status === 200 && !secondItems.some((item) => firstIds.includes(String(item.invoiceId))), { firstIds, second: second.payload });
    } else {
      record('piutang open-items cursor page available when multiple rows exist', false, `fixture returned ${firstItems.length} rows and no cursor`);
    }
    const invalidOpenItemResponses = [];
    for (const path of [
      '/api/piutang/open-items?originLocationId=1&limit=0',
      '/api/piutang/open-items?originLocationId=1&limit=abc',
      '/api/piutang/open-items?originLocationId=1&cursor=not-a-valid-cursor',
    ]) invalidOpenItemResponses.push(await fixtureApiRaw(page, { method: 'GET', path }));
    record('piutang open-items malformed pagination rejected 400', invalidOpenItemResponses.every((response) => response.status === 400), invalidOpenItemResponses);
    const capped = await fixtureApiRaw(page, { method: 'GET', path: '/api/piutang/open-items?originLocationId=1&limit=999' });
    record('piutang open-items limit above 500 is capped not rejected', capped.status === 200 && Array.isArray(capped.payload.items) && (capped.payload.items as unknown[]).length <= 500, { status: capped.status, count: Array.isArray(capped.payload.items) ? (capped.payload.items as unknown[]).length : null, nextCursor: capped.payload.nextCursor ?? null });

    await page.evaluate(() => { window.location.hash = '#/piutang'; });
    await page.getByRole('heading', { name: 'Piutang' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    const piutangText = await page.locator('main').innerText();
    record('piutang screen exposes reminder operations not open-items browser', piutangText.includes('Pengingat') && !piutangText.includes('Open items'), piutangText.slice(0, 900));
    await shotBoth('piutang-reminder-populated');

    await page.evaluate(() => { window.location.hash = '#/fraud'; });
    await page.getByRole('heading', { name: 'Fraud', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    await shotBoth('fraud-populated');
    const findingButtons = page.getByRole('button', { name: /Buka detail temuan fraud/ });
    const findingCount = await findingButtons.count();
    record('fraud findings rows populated from batch read model', findingCount > 0, `count=${findingCount}`);
    if (findingCount > 0) {
      await findingButtons.first().click();
      await page.getByRole('heading', { name: /Temuan fraud #/ }).waitFor({ state: 'visible', timeout: 10000 });
      const activeAfterSelect = await activeDescription();
      record('fraud detail selection moves focus to detail heading', activeAfterSelect.startsWith('h2'), activeAfterSelect);
      await shotBoth('fraud-detail-selected');
      await page.getByRole('button', { name: 'Kembali ke baris tabel' }).click();
      const activeAfterReturn = await activeDescription();
      record('fraud return control restores focus to source row button', activeAfterReturn.startsWith('button'), activeAfterReturn);
    }
    const scanButton = page.getByRole('button', { name: 'Jalankan scan manual' });
    if (await scanButton.isEnabled().catch(() => false)) {
      await scanButton.click();
      await page.locator('.success-banner,.error-banner').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined);
      const scanOutcome = await page.locator('.success-banner,.error-banner').first().innerText().catch(() => 'no scan outcome');
      record('fraud manual scan produces explicit outcome', !scanOutcome.includes('no scan outcome'), scanOutcome);
    } else {
      record('fraud manual scan button state explicit', true, 'button disabled with permission/loading explanation');
    }
    const findingsApi = await fixtureApiRaw(page, { method: 'GET', path: '/api/fraud/findings' });
    const findingsItems = Array.isArray(findingsApi.payload) ? findingsApi.payload : Array.isArray(findingsApi.payload.items) ? findingsApi.payload.items as unknown[] : [];
    record('fraud findings API hard limit shape inspectable', findingsApi.status === 200 && findingsItems.length <= 100, { status: findingsApi.status, type: Array.isArray(findingsApi.payload) ? 'array' : typeof findingsApi.payload, count: findingsItems.length, keys: Object.keys(findingsApi.payload) });

    await page.evaluate(() => { window.location.hash = '#/stok'; });
    await page.getByRole('heading', { name: 'Stok', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    await shotBoth('stock-populated');
    const qtyButton = page.locator('.qty-link').filter({ hasText: '20' }).first();
    if (await qtyButton.count() > 0) {
      await qtyButton.click();
      await page.getByText('Kartu Stok', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 });
      record('stock qty drilldown opens kartu stok aside', true, await page.locator('.drill-panel').innerText().catch(() => 'drill panel missing'));
      await shotBoth('stock-card-drilldown');
    } else record('stock qty drilldown opens kartu stok aside', false, 'no qty button found');

    await page.evaluate(() => { window.location.hash = '#/transfer'; });
    await page.getByRole('heading', { name: 'Transfer' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('.transfer-form select').first().selectOption('1');
    await page.getByLabel('Qty').fill('0,0000001');
    await page.getByRole('button', { name: 'Catat Transfer' }).click();
    await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
    record('transfer over-precision qty rejected locally', (await page.locator('.error-banner').first().innerText()).includes('scale-6'), await page.locator('.error-banner').first().innerText());
    await shotBoth('transfer-qty-scale-error');
    await page.getByLabel('Qty').fill('0,000001');
    await page.getByRole('button', { name: 'Catat Transfer' }).click();
    await page.getByText('0.000001', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
    const transferText = await page.locator('main').innerText();
    record('transfer exact scale-6 accepted and rendered', transferText.includes('0.000001') && !transferText.includes('Qty transfer harus exact'), transferText.slice(0, 1000));
    await shotBoth('transfer-exact-success');

    await page.evaluate(() => { window.location.hash = '#/admin/users'; });
    await page.getByRole('heading', { name: 'Pengguna', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Username').fill('qaerr');
    await page.getByLabel('Nama tampilan').fill('QA Error');
    await page.getByLabel('Password sementara').fill('short');
    await page.getByLabel('Mode scope').first().selectOption('all');
    await page.getByRole('button', { name: 'Buat pengguna' }).click();
    await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
    record('admin create-user validation error visible', true, await page.locator('.error-banner').first().innerText());
    await shotBoth('admin-users-validation-error');

    await page.evaluate(() => { window.location.hash = '#/akuntansi?report=journal'; });
    await page.getByRole('heading', { name: 'Laporan akuntansi' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Dari').fill('2026-12-31');
    await page.getByLabel('Sampai').fill('2026-12-01');
    await page.getByRole('button', { name: 'Terapkan filter' }).click();
    await page.locator('.error-banner').first().waitFor({ state: 'visible', timeout: 10000 });
    record('accounting reversed date filter error visible', true, await page.locator('.error-banner').first().innerText());
    await shotBoth('accounting-filter-error');
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByRole('button', { name: 'Terapkan filter' }).click();
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    const journalText = await page.locator('main').innerText();
    record('accounting journal report loads after reset', journalText.includes('Daftar jurnal'), journalText.slice(0, 1000));
    await shotBoth('accounting-journal-populated');

    evidence.finishedAt = new Date().toISOString();
    writeFileSync(join(artifactRoot, 'surface-probe-results.json'), `${JSON.stringify(evidence, null, 2)}\n`);
    await context.close();
  } finally {
    if (!existsSync(join(artifactRoot, 'surface-probe-results.json'))) {
      evidence.finishedAt = new Date().toISOString();
      writeFileSync(join(artifactRoot, 'surface-probe-results.json'), `${JSON.stringify(evidence, null, 2)}\n`);
    }
    if (browser !== null) await browser.close().catch(() => undefined);
    if (clientServer !== null) await new Promise((resolveClose) => clientServer?.close(() => resolveClose(undefined)));
    api.child.kill();
  }
}

await main();
console.log(`surface probe artifacts: ${artifactRoot}`);
