import test from 'node:test';
import assert from 'node:assert/strict';
import { browserCandidates, chooseBrowserExecutable, formatBrowserDiscoveryError } from './browser-qa/browser-discovery.ts';

test('browser discovery prefers an explicit executable override', () => {
  const executable = chooseBrowserExecutable({
    env: { KASIR_QA_BROWSER: 'C:/Custom/chrome.exe' },
    platform: 'win32',
    exists: (candidate) => candidate === 'C:/Custom/chrome.exe',
  });
  assert.equal(executable, 'C:/Custom/chrome.exe');
});

test('browser discovery finds system Chrome or Edge candidates on Windows in deterministic order', () => {
  const candidates = browserCandidates('win32', { PROGRAMFILES: 'C:/Program Files' });
  assert.ok(candidates.some((candidate) => candidate.includes('chrome.exe')));
  assert.ok(candidates.some((candidate) => candidate.includes('msedge.exe')));
  const executable = chooseBrowserExecutable({
    env: { PROGRAMFILES: 'C:/Program Files' },
    platform: 'win32',
    exists: (candidate) => candidate.endsWith('msedge.exe'),
  });
  assert.ok(executable.endsWith('msedge.exe'));
});

test('browser discovery failure is actionable and does not suggest automatic download', () => {
  const message = formatBrowserDiscoveryError('win32', ['C:/missing/chrome.exe']);
  assert.match(message, /No system Chrome or Edge executable found/);
  assert.match(message, /KASIR_QA_BROWSER/);
  assert.doesNotMatch(message, /playwright install/i);
});

test('render analysis reports overlapping ordinary text but suppresses positioned-overlay pairs', async () => {
  const { analyzeRenderedPage } = await import('./browser-qa/render-analysis.ts');
  const ordinaryOverlap = analyzeRenderedPage({
    scrollWidth: 800,
    viewportWidth: 800,
    overflowOffenders: [],
    textLeaves: [
      {
        text: 'Nominal',
        rect: { left: 10, right: 100, top: 10, bottom: 30, width: 90, height: 20 },
        insidePositionedOverlay: false,
        foreground: null,
        background: null,
      },
      {
        text: 'Rp 12.000',
        rect: { left: 80, right: 180, top: 20, bottom: 40, width: 100, height: 20 },
        insidePositionedOverlay: false,
        foreground: null,
        background: null,
      },
    ],
  });
  assert.equal(ordinaryOverlap.filter((finding) => finding.kind === 'possible-text-overlap').length, 1);

  for (const overlayFlags of [[true, false], [false, true], [true, true]]) {
    const overlayFindings = analyzeRenderedPage({
      scrollWidth: 800,
      viewportWidth: 800,
      overflowOffenders: [],
      textLeaves: [
        {
          text: 'Filter status',
          rect: { left: 10, right: 100, top: 10, bottom: 30, width: 90, height: 20 },
          insidePositionedOverlay: overlayFlags[0],
          foreground: null,
          background: null,
        },
        {
          text: 'Konten tabel',
          rect: { left: 80, right: 180, top: 20, bottom: 40, width: 100, height: 20 },
          insidePositionedOverlay: overlayFlags[1],
          foreground: null,
          background: null,
        },
      ],
    });
    assert.equal(
      overlayFindings.filter((finding) => finding.kind === 'possible-text-overlap').length,
      0,
      `overlap involving sticky/fixed overlay must stay suppressed (${overlayFlags.join(',')})`,
    );
  }
});

test('smoke surface matrix covers deterministic owner surfaces with intentional viewport breadth', async () => {
  const { expandSmokeCaptures, smokeSurfaceSpecs, validateSmokeSurfaceSpecs } = await import('./browser-qa/smoke-plan.ts');
  assert.deepEqual(validateSmokeSurfaceSpecs(smokeSurfaceSpecs), []);
  const captures = expandSmokeCaptures(smokeSurfaceSpecs);
  const byName = new Map<string, Array<{ name: string; viewport: string; hash?: string }>>();
  for (const capture of captures) {
    if (!byName.has(capture.name)) byName.set(capture.name, []);
    byName.get(capture.name)?.push(capture);
  }
  const expectedRoutes = new Map([
    ['kasir', undefined],
    ['stok', '#/stok'],
    ['opname', '#/opname'],
    ['opname-count', '#/opname'],
    ['opname-approval-handoff', '#/opname'],
    ['transfer', '#/transfer'],
    ['piutang', '#/piutang'],
    ['retur-kasir-empty', '#/retur'],
    ['retur-admin-empty', '#/admin/retur'],
    ['pengguna', '#/admin/users'],
    ['peran', '#/admin/roles'],
    ['kebijakan', '#/admin/policies'],
    ['perangkat', '#/admin/devices'],
    ['persetujuan', '#/approvals'],
    ['audit', '#/audit'],
    ['akuntansi', '#/akuntansi'],
    ['backup-empty', '#/admin/backup'],
    ['backup-inventory', '#/admin/backup'],
  ]);
  for (const [name, hash] of expectedRoutes) {
    assert.ok(byName.has(name), `missing desktop capture for ${name}`);
    assert.equal(byName.get(name)![0]?.hash, hash, `${name} hash`);
    assert.ok(byName.get(name)!.some((capture) => capture.viewport === 'desktop'), `${name} desktop capture`);
  }
  const mobileNames = captures.filter((capture) => capture.viewport === 'mobile').map((capture) => capture.name);
  assert.deepEqual(mobileNames, ['kasir', 'opname', 'opname-count', 'opname-approval-handoff', 'transfer', 'retur-kasir-empty', 'retur-admin-empty', 'pengguna', 'perangkat', 'audit', 'akuntansi', 'backup-inventory']);
});

test('one-shot smoke preparation is attached only to the first expanded viewport capture', async () => {
  const { expandSmokeCaptures } = await import('./browser-qa/smoke-plan.ts');
  const captures = expandSmokeCaptures([{
    name: 'backup-inventory',
    hash: '#/admin/backup',
    expectedText: 'Backup',
    visibleText: ['Backup', 'Verifikasi snapshot'],
    viewports: ['desktop', 'mobile'],
    prepareOnce: true,
    preparations: [{ role: 'button', name: 'Buat backup manual', thenVisibleText: 'Verifikasi snapshot' }],
  }]);
  assert.equal(captures.length, 2);
  assert.equal(captures[0].preparations?.length, 1);
  assert.deepEqual(captures[1].preparations, []);
});

test('smoke surface validation rejects non-actionable or inconsistent specs', async () => {
  const { validateSmokeSurfaceSpecs } = await import('./browser-qa/smoke-plan.ts');
  const errors = validateSmokeSurfaceSpecs([
    {
      name: 'bad',
      hash: '#/audit',
      expectedText: 'Audit',
      visibleText: ['Audit'],
      viewports: [],
      preparations: [{ role: 'button', name: 'Detail', thenVisibleText: 'Missing outcome' }],
    },
    {
      name: 'blank',
      hash: '#/audit',
      expectedText: ' ',
      visibleText: [],
      viewports: ['desktop'],
    },
  ]);
  assert.ok(errors.some((error) => error.includes('bad: at least one viewport')));
  assert.ok(errors.some((error) => error.includes('thenVisibleText must also appear in visibleText')));
  assert.ok(errors.some((error) => error.includes('blank: expectedText must be non-empty')));
  assert.ok(errors.some((error) => error.includes('blank: visibleText must be non-empty')));
});

test('browser QA markdown report is actionable with per-surface coverage and warning context', async () => {
  const { renderBrowserQaMarkdown } = await import('./browser-qa/report.ts');
  const markdown = renderBrowserQaMarkdown({
    browserExecutable: 'C:/Chrome/chrome.exe',
    baseUrl: 'http://127.0.0.1:1234/',
    apiPort: 4321,
    clientPort: 1234,
    fixtureDb: 'fixture.db',
    pass: false,
    failures: ['audit/mobile: horizontal-overflow'],
    surfaces: [{
      name: 'audit',
      viewport: 'mobile',
      screenshot: 'screenshots/audit-mobile.png',
      focusVisible: false,
      navHeight: 140,
      scrollWidth: 390,
      visibleText: ['Audit', 'Event audit'],
      antiSlop: [
        { severity: 'error', kind: 'horizontal-overflow', message: 'document scrollWidth 420px exceeds viewport 390px' },
        { severity: 'warning', kind: 'low-contrast', message: '"muted" contrast ratio 2.90:1' },
      ],
    }],
    networkAndRuntimeEvents: [{ kind: 'network-error', message: '[audit] HTTP 500', url: 'http://fixture/api/audit', status: 500 }],
  });
  assert.match(markdown, /## Coverage/);
  assert.match(markdown, /\| audit \| mobile \| not visible \| 390 \| 140 \| 1 \| 1 \| screenshots\/audit-mobile\.png \|/);
  assert.match(markdown, /## Failures\n- audit\/mobile: horizontal-overflow/);
  assert.match(markdown, /## Anti-slop warnings\n- audit\/mobile low-contrast: "muted" contrast ratio 2\.90:1/);
  assert.match(markdown, /## Network\/runtime events\n- network-error: \[audit\] HTTP 500 http:\/\/fixture\/api\/audit/);
});

test('browser QA runner avoids arbitrary sleeps for synchronization', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./browser-qa/run.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setTimeout\s*\(/, 'use explicit browser/application state waits instead of fixed sleeps');
});


test('render analysis flags the audited 335px mobile navigation chrome but accepts a compact strip', async () => {
  const { analyzeRenderedPage } = await import('./browser-qa/render-analysis.ts');
  const base = { scrollWidth: 390, viewportWidth: 390, overflowOffenders: [], textLeaves: [] };
  const before = analyzeRenderedPage({ ...base, navHeight: 335 });
  assert.ok(before.some((finding) => finding.kind === 'mobile-nav-chrome-height' && finding.severity === 'error'));
  const after = analyzeRenderedPage({ ...base, navHeight: 140 });
  assert.equal(after.filter((finding) => finding.kind === 'mobile-nav-chrome-height').length, 0);
  const desktop = analyzeRenderedPage({ ...base, viewportWidth: 1366, scrollWidth: 1366, navHeight: 335 });
  assert.equal(desktop.filter((finding) => finding.kind === 'mobile-nav-chrome-height').length, 0);
});
