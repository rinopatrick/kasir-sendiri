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
    ['fraud', '#/fraud'],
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
    ['pelanggan', '#/pelanggan'],
    ['bukti', '#/admin/attachments'],
    ['backup-inventory', '#/admin/backup'],
  ]);
  for (const [name, hash] of expectedRoutes) {
    assert.ok(byName.has(name), `missing desktop capture for ${name}`);
    assert.equal(byName.get(name)![0]?.hash, hash, `${name} hash`);
    assert.ok(byName.get(name)!.some((capture) => capture.viewport === 'desktop'), `${name} desktop capture`);
  }
  const mobileNames = captures.filter((capture) => capture.viewport === 'mobile').map((capture) => capture.name);
  assert.deepEqual(mobileNames, ['kasir', 'stok', 'opname', 'opname-count', 'opname-approval-handoff', 'transfer', 'piutang', 'fraud', 'retur-kasir-empty', 'retur-admin-empty', 'pengguna', 'peran', 'kebijakan', 'perangkat', 'persetujuan', 'audit', 'akuntansi', 'backup-empty', 'pelanggan', 'bukti', 'backup-inventory']);
});


test('piutang smoke matrix requires populated outstanding nonzero-sen evidence', async () => {
  const { smokeSurfaceSpecs } = await import('./browser-qa/smoke-plan.ts');
  const piutang = smokeSurfaceSpecs.find((spec) => spec.name === 'piutang');
  assert.ok(piutang, 'piutang smoke surface exists');
  assert.ok(piutang.viewports.includes('desktop') && piutang.viewports.includes('mobile'), 'piutang evidence covers both viewports');
  assert.ok(piutang.visibleText.includes('QA Piutang Sen'), 'populated customer evidence is explicit');
  assert.ok(piutang.visibleText.includes('Rp5.000,06'), 'nonzero-sen outstanding amount evidence is explicit');
  assert.ok(piutang.visibleText.includes('H-7'), 'populated reminder bucket evidence is explicit');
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


test('customer manual-hold browser journey executes the approval-backed resubmission chain', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./browser-qa/run.ts', import.meta.url), 'utf8');
  assert.match(source, /qaapprover/, 'fixture must use a separate approver identity');
  assert.match(source, /approval\.decide\.customer\.credit_hold\.write/, 'approver fixture must carry the concrete decide permission');
  assert.match(source, /\/api\/approvals\/\$\{encodeURIComponent\(approvalId\)\}\/decision/, 'fixture must decide the approval through the HTTP decision seam');
  assert.match(source, /Approval ID \(setelah request dibuat\)/, 'browser journey must fill the existing Approval ID draft control');
  assert.match(source, /Kode approval satu kali/, 'browser journey must fill the existing one-time-code draft control');
});

test('browser QA runner avoids arbitrary sleeps for synchronization', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./browser-qa/run.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setTimeout\s*\(/, 'use explicit browser/application state waits instead of fixed sleeps');
});


test('muted design-system color does not retain the known sub-AA #605a50 on #d8d1c3 pair', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.equal(css.includes('#605a50'), false, 'the measured 4.495941:1 muted tone must be removed rather than rounded into a pass');
});

test('contrast scanner evaluates normal text against WCAG AA 4.5:1 and large text against 3:1', async () => {
  const { analyzeRenderedPage } = await import('./browser-qa/render-analysis.ts');
  const leaf = (overrides: Record<string, unknown>) => ({
    text: 'Nominal',
    rect: { left: 10, right: 100, top: 10, bottom: 30, width: 90, height: 20 },
    insidePositionedOverlay: false,
    foreground: [150, 150, 150, 1],
    background: [255, 255, 255, 1],
    ...overrides,
  });
  const contrastOf = (input: Record<string, unknown>) => analyzeRenderedPage({
    scrollWidth: 800,
    viewportWidth: 800,
    overflowOffenders: [],
    textLeaves: [leaf(input) as never],
  }).filter((finding) => finding.kind === 'low-contrast');

  // rgb(150) on white is ~2.96:1 — fails even the large-text bar
  assert.equal(contrastOf({ fontSizePx: 16, fontWeight: 400 }).length, 1, 'small low-contrast text must be flagged');
  assert.equal(contrastOf({ fontSizePx: 24, fontWeight: 400 }).length, 1, 'large text below 3:1 must be flagged');
  assert.equal(contrastOf({ fontSizePx: 16, fontWeight: 400, foreground: [117, 117, 117, 1] }).length, 0, 'ratio ~4.6:1 passes normal text');
  // #767676 on white is 4.54:1 — passes normal; anything between 3 and 4.5 must fail normal but pass large
  const midGray = [128, 128, 128, 1]; // ratio vs white ~3.95:1
  assert.equal(contrastOf({ fontSizePx: 16, fontWeight: 400, foreground: midGray }).length, 1, 'ratio ~4:1 fails WCAG AA normal text even though it passed the legacy <3 scanner');
  assert.equal(contrastOf({ fontSizePx: 24, fontWeight: 400, foreground: midGray }).length, 0, 'ratio ~4:1 passes large text (>=24px)');
  assert.equal(contrastOf({ fontSizePx: 19, fontWeight: 700, foreground: midGray }).length, 0, 'ratio ~4:1 passes bold large text (>=14pt bold)');
  assert.equal(contrastOf({ fontSizePx: 19, fontWeight: 400, foreground: midGray }).length, 1, 'non-bold 19px is still normal text');
  assert.equal(contrastOf({ fontSizePx: 23.9, fontWeight: 400, foreground: midGray }).length, 1, 'just below 24px non-bold is normal text');
  assert.equal(contrastOf({ foreground: midGray }).length, 1, 'leaves without font metrics are evaluated as normal text');
  const message = contrastOf({ fontSizePx: 16, fontWeight: 400, foreground: midGray })[0]?.message ?? '';
  assert.match(message, /4\.5/, 'finding message names the normal-text threshold');
});

test('smoke matrix covers every client module route on desktop and mobile (parity guard incl. future fraud surfaces)', async () => {
  const { expandSmokeCaptures, smokeSurfaceSpecs } = await import('./browser-qa/smoke-plan.ts');
  const { CLIENT_MODULES } = await import('../src/client/auth.ts');
  const captures = expandSmokeCaptures(smokeSurfaceSpecs);
  const coveredHashes = (viewport: string) => new Set(
    captures.filter((capture) => capture.viewport === viewport).map((capture) => capture.hash ?? '#/kasir'),
  );
  for (const module of CLIENT_MODULES) {
    for (const viewport of ['desktop', 'mobile']) {
      assert.ok(
        coveredHashes(viewport).has(module.href),
        `module ${module.label} (${module.href}) has no ${viewport} capture in the smoke matrix — add one when the module exists`,
      );
    }
  }
});

test('known product issue matcher is narrow, viewport-aware, and kind-prefix scoped', async () => {
  const { matchKnownProductIssue } = await import('./browser-qa/known-issues.ts');
  const issues = [{
    surface: 'transfer',
    viewport: 'mobile' as const,
    kind: 'horizontal-overflow',
    messageIncludes: 'scrollWidth',
    reference: 'browser-qa-audit-2026-12 F3',
    note: 'dense-table overflows the mobile page',
  }];
  assert.ok(matchKnownProductIssue(issues, {
    surface: 'transfer', viewport: 'mobile', kind: 'horizontal-overflow', message: 'document scrollWidth 397px exceeds viewport 390px',
  }), 'exact surface/viewport/kind match');
  assert.ok(matchKnownProductIssue(issues, {
    surface: 'transfer', viewport: 'mobile', kind: 'horizontal-overflow-offender', message: 'table scrollWidth right edge',
  }), 'offender sub-findings share the parent kind prefix');
  assert.equal(matchKnownProductIssue(issues, {
    surface: 'transfer', viewport: 'desktop', kind: 'horizontal-overflow', message: 'document scrollWidth 1400px exceeds viewport 1366px',
  }), undefined, 'viewport mismatch must not match');
  assert.equal(matchKnownProductIssue(issues, {
    surface: 'stok', viewport: 'mobile', kind: 'horizontal-overflow', message: 'document scrollWidth 397px exceeds viewport 390px',
  }), undefined, 'surface mismatch must not match');
  assert.equal(matchKnownProductIssue(issues, {
    surface: 'transfer', viewport: 'mobile', kind: 'horizontal-overflow', message: 'something unrelated',
  }), undefined, 'message mismatch must not match');
});

test('known product issue registry entries are well-formed and reference audit evidence', async () => {
  const { knownProductIssues } = await import('./browser-qa/known-issues.ts');
  for (const issue of knownProductIssues) {
    assert.ok(issue.surface.length > 0, 'surface required');
    assert.ok(issue.messageIncludes.length >= 8, 'messageIncludes must be specific');
    assert.match(issue.reference, /browser-qa-audit-2026-12|F\d/, 'each entry cites its audit finding');
    assert.ok(issue.note.length > 0, 'note required');
  }
});

test('browser QA markdown report renders documented known product issues separately from failures', async () => {
  const { renderBrowserQaMarkdown } = await import('./browser-qa/report.ts');
  const markdown = renderBrowserQaMarkdown({
    browserExecutable: 'C:/Chrome/chrome.exe',
    baseUrl: 'http://127.0.0.1:1234/',
    apiPort: 4321,
    clientPort: 1234,
    fixtureDb: 'fixture.db',
    pass: true,
    failures: [],
    surfaces: [],
    networkAndRuntimeEvents: [],
    documentedIssues: [{
      surface: 'transfer',
      viewport: 'mobile',
      kind: 'horizontal-overflow',
      message: 'document scrollWidth 397px exceeds viewport 390px',
      reference: 'browser-qa-audit-2026-12 F3',
      note: 'dense-table overflows mobile page',
    }],
  });
  assert.match(markdown, /## Documented known product issues/);
  assert.match(markdown, /transfer\/mobile horizontal-overflow/);
  assert.match(markdown, /browser-qa-audit-2026-12 F3/);
  assert.match(markdown, /Pass: true/, 'documented issues must not flip the run to fail');
});

test('browser QA runner captures the 2026-12 critical/high accessibility regression evidence', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./browser-qa/run.ts', import.meta.url), 'utf8');
  for (const required of [
    'captureAccessibilityRegressionEvidence',
    'skipLinkFirstStop',
    'scanAnnouncement',
    'paymentShortageAnnouncement',
    'paymentSufficientAnnouncement',
    'piutangScrollRegions',
    'drawerOpenFocus',
    'drawerCloseFocus',
    'relockFocus',
    'controlContrast',
  ]) {
    assert.ok(source.includes(required), `missing browser accessibility evidence: ${required}`);
  }
  assert.match(source, /accessibility-regression\.json/, 'measured evidence must be persisted as an artifact');
});
