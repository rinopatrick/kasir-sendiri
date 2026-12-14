import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Regression coverage for the Task 13 real-browser accessibility failures:
 * 1. axe color-contrast on `.admin-row-selected td .muted` (measured 4.456:1, below AA 4.5:1)
 * 2. axe scrollable-region-focusable on `.permission-matrix-scroll`
 * 3. approval wrong-password focus restoration lost to the disabled-busy race
 * No React DOM harness exists in this project, so component wiring is locked
 * with source-scanning assertions (project precedent) and the pure focus
 * verification logic is tested behaviorally.
 */

function readClientStyles(): string {
  return readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
}

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../src/client/${relativePath}`, import.meta.url), 'utf8');
}

function cssRuleBody(css: string, selector: string): string {
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1].trim() === selector) return match[2];
  }
  throw new Error(`selector ${selector} not found in stylesheet`);
}

function cssHexProperty(css: string, selector: string, property: 'color' | 'background'): string {
  const body = cssRuleBody(css, selector);
  const match = new RegExp(`${property}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(body);
  assert.ok(match !== null, `${selector} must declare ${property} as a six digit hex color`);
  return match[1].toLowerCase();
}

function channelLuminance(value: number): number {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  return 0.2126 * channelLuminance(Number.parseInt(hex.slice(1, 3), 16))
    + 0.7152 * channelLuminance(Number.parseInt(hex.slice(3, 5), 16))
    + 0.0722 * channelLuminance(Number.parseInt(hex.slice(5, 7), 16));
}

/** WCAG 2.x contrast ratio, the exact metric axe color-contrast evaluates. */
export function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function countMatches(source: string, pattern: RegExp): number {
  return (source.match(pattern) ?? []).length;
}

// ---------------------------------------------------------------------------
// 1. Color contrast of muted text (axe: color-contrast serious)
// ---------------------------------------------------------------------------

test('muted text meets WCAG AA 4.5:1 contrast on the selected admin row background', () => {
  const css = readClientStyles();
  const muted = cssHexProperty(css, '.muted', 'color');
  const selectedRowBackground = cssHexProperty(css, '.admin-row-selected td', 'background');
  const ratio = contrastRatio(muted, selectedRowBackground);
  assert.ok(
    ratio >= 4.5,
    `.muted ${muted} on selected row ${selectedRowBackground} contrasts ${ratio.toFixed(3)}:1, below WCAG AA 4.5:1 for small text`,
  );
});

test('muted text meets WCAG AA contrast on every light surface where muted annotations render', () => {
  const css = readClientStyles();
  const muted = cssHexProperty(css, '.muted', 'color');
  const surfaces: Array<[string, string]> = [
    ['.dense-table', 'user and permission matrix rows'],
    ['.permission-row-changed td', 'changed permission rows'],
    ['.admin-subpanel', 'admin subpanels'],
    ['.payment-panel', 'cashier payment panel'],
  ];
  for (const [selector, purpose] of surfaces) {
    const background = cssHexProperty(css, selector, 'background');
    const ratio = contrastRatio(muted, background);
    assert.ok(
      ratio >= 4.5,
      `.muted ${muted} on ${selector} (${purpose}) ${background} contrasts ${ratio.toFixed(3)}:1, below WCAG AA 4.5:1`,
    );
  }
});

test('contrast math reproduces the measured pre-fix evidence ratio as a control', () => {
  // The real-browser harness measured 4.456:1 for the pre-fix pair; this
  // control pins the WCAG math itself so the regression assertions above are
  // known to measure the same quantity axe measured.
  assert.equal(Number(contrastRatio('#6e675c', '#ece5d6').toFixed(3)), 4.456);
  assert.equal(Number(contrastRatio('#605a50', '#ece5d6').toFixed(3)), 5.444);
});

// ---------------------------------------------------------------------------
// 2. Keyboard-focusable scrollable permission matrix regions
//    (axe: scrollable-region-focusable serious)
// ---------------------------------------------------------------------------

test('effective access viewer scroll region is keyboard focusable', () => {
  const source = readSource('screens/admin/EffectiveAccessViewer.tsx');
  assert.ok(
    source.includes('className="permission-matrix-scroll" tabIndex={0}'),
    'the effective access scroll region must reach the tab order so keyboard users can scroll it',
  );
});

test('permission matrix editor scroll region is keyboard focusable', () => {
  const source = readSource('screens/admin/PermissionMatrixEditor.tsx');
  assert.ok(
    source.includes('className="permission-matrix-scroll" tabIndex={0}'),
    'the permission matrix editor scroll region must reach the tab order so keyboard users can scroll it',
  );
});

test('scrollable permission matrix regions have a visible keyboard focus indicator', () => {
  const css = readClientStyles();
  assert.ok(
    /\.permission-matrix-scroll:focus-visible[^{}]*\{[^}]*outline/.test(css),
    'focusable scroll regions need the shared focus-visible outline so keyboard users can see focus',
  );
});

test('effective access viewer scroll region is a named landmark', () => {
  const source = readSource('screens/admin/EffectiveAccessViewer.tsx');
  const openingTag = /<div\s+className="permission-matrix-scroll"[^>]*>/.exec(source)?.[0];
  assert.ok(openingTag !== undefined, 'the effective access scroll region must exist');
  assert.match(openingTag, /role="region"/, 'a focusable scroll region without a name must not be an anonymous tab stop');
  assert.match(
    openingTag,
    /aria-label="Daftar effective access yang dapat digulir"/,
    'the viewer landmark needs a concise Indonesian accessible name describing the scrollable effective-access list',
  );
});

test('permission matrix editor scroll region is a named landmark', () => {
  const source = readSource('screens/admin/PermissionMatrixEditor.tsx');
  const openingTag = /<div\s+className="permission-matrix-scroll"[^>]*>/.exec(source)?.[0];
  assert.ok(openingTag !== undefined, 'the permission matrix editor scroll region must exist');
  assert.match(openingTag, /role="region"/, 'a focusable scroll region without a name must not be an anonymous tab stop');
  assert.match(
    openingTag,
    /aria-label="Daftar permission yang dapat digulir"/,
    'the editor landmark needs a concise Indonesian accessible name describing the scrollable permission list',
  );
});

test('device inventory scroll region is a named keyboard-focusable landmark', () => {
  const source = readSource('screens/admin/DevicesScreen.tsx');
  assert.ok(
    source.includes('className="table-scroll" role="region" aria-label="Daftar perangkat" tabIndex={0}'),
    'the wide device inventory table must be inside a named scroll region keyboard users can reach and scroll',
  );
});

test('backup inventory scroll region is a named keyboard-focusable landmark', () => {
  const source = readSource('screens/admin/BackupScreen.tsx');
  assert.ok(
    source.includes('className="table-scroll" role="region" aria-label="Inventaris backup manual" tabIndex={0}'),
    'the wide backup inventory table must be inside a named scroll region keyboard users can reach and scroll',
  );
});

test('focusable table scroll regions have a visible keyboard focus indicator', () => {
  const css = readClientStyles();
  assert.ok(
    /\.table-scroll:focus-visible[^{}]*\{[^}]*outline/.test(css),
    'focusable table scroll regions need the shared focus-visible outline so keyboard users can see focus',
  );
});




test('transfer history table is inside a named keyboard-focusable scroll region instead of overflowing the page', () => {
  const source = readSource('screens/TransferScreen.tsx');
  assert.ok(
    source.includes('<TableScrollRegion label="Riwayat transfer">'),
    'the wide transfer history table must scroll inside an accessible region on narrow mobile viewports',
  );
});

test('shared table scroll region primitive is keyboard focusable and exposes an accessible region name', () => {
  const source = readSource('TableScrollRegion.tsx');
  assert.ok(source.includes('className="table-scroll"'), 'the primitive must preserve the existing horizontal-scroll styling');
  assert.ok(source.includes('role="region"'), 'the primitive must expose a region role');
  assert.ok(source.includes('aria-label={label}'), 'the primitive must require a caller-supplied accessible name');
  assert.ok(source.includes('tabIndex={0}'), 'the primitive must place horizontal-scroll tables in keyboard tab order');
});

test('piutang scrollable tables use shared named keyboard-focusable scroll regions', () => {
  const source = readSource('screens/PiutangScreen.tsx');
  for (const label of [
    'Prioritas follow-up piutang',
    'Dokumen dalam bucket piutang',
    'Recipient pengingat piutang',
  ]) {
    assert.ok(
      source.includes(`<TableScrollRegion label="${label}">`),
      `missing accessible scroll region: ${label}`,
    );
  }
  assert.equal(
    countMatches(source, /<div className="table-scroll">/g),
    0,
    'Piutang must not keep raw anonymous unfocusable horizontal-scroll table containers',
  );
});

test('audit event table uses a named keyboard-focusable scroll region', () => {
  const source = readSource('screens/admin/AuditScreen.tsx');
  assert.ok(
    source.includes('<TableScrollRegion label="Daftar event audit">'),
    'the wide audit event table must use the shared named scroll-region primitive',
  );
});

test('all populated payment-evidence tables use unique named keyboard-focusable scroll regions', () => {
  const source = readSource('screens/admin/AttachmentsScreen.tsx');
  for (const label of [
    'Antrean review bukti pembayaran',
    'Daftar alokasi non-tunai tanpa bukti',
    'Daftar penggunaan blob duplikat',
    'Daftar pengecualian integritas penyimpanan',
  ]) {
    assert.ok(
      source.includes(`<TableScrollRegion label="${label}">`),
      `missing accessible scroll region: ${label}`,
    );
  }
});

// ---------------------------------------------------------------------------
// 3. Admin summary long-identifier wrapping (page horizontal overflow)
// ---------------------------------------------------------------------------

test('admin summary grid items can shrink below long unbroken identifier content', () => {
  const css = readClientStyles();
  const body = cssRuleBody(css, '.admin-summary div');
  assert.match(
    body,
    /min-width\s*:\s*0(?:\s*;|\s*$)/,
    'grid items default to min-width:auto, so one unbroken hash or ID can force the whole admin page wider than the viewport',
  );
});

test('admin summary values wrap long unbroken identifiers instead of truncating them', () => {
  const css = readClientStyles();
  const body = cssRuleBody(css, '.admin-summary dd');
  assert.match(
    body,
    /overflow-wrap\s*:\s*anywhere(?:\s*;|\s*$)/,
    'hashes, device IDs, user IDs, approval IDs, and other unbroken values must wrap inside the summary cell and remain fully readable',
  );
  assert.doesNotMatch(body, /text-overflow\s*:\s*ellipsis/, 'long identifiers must not be truncated with ellipsis');
  assert.doesNotMatch(body, /overflow(?:-x|-y)?\s*:\s*hidden/, 'long identifiers must not be clipped');
});

// ---------------------------------------------------------------------------
// 4. Approval wrong-password focus restoration
// ---------------------------------------------------------------------------

test('focus verification reports true only when focus actually lands on the element', async () => {
  const { focusElementNow } = await import('../src/client/screens/admin/usePostCommitFocus.ts');
  assert.equal(focusElementNow(null), false);

  const enabledDocument: { activeElement: unknown } = { activeElement: null };
  const enabled = {
    ownerDocument: enabledDocument,
    focus() { enabledDocument.activeElement = enabled; },
  } as unknown as HTMLElement;
  assert.equal(focusElementNow(enabled), true);

  // Browsers silently swallow focus() on disabled controls; the verification
  // must detect the no-op instead of consuming the focus request.
  const disabledDocument: { activeElement: unknown } = { activeElement: null };
  const disabled = {
    ownerDocument: disabledDocument,
    focus() { /* silent no-op, matching disabled-control browser behavior */ },
  } as unknown as HTMLElement;
  assert.equal(focusElementNow(disabled), false);
});

test('post-commit focus hook retries across commits until focus verifiably lands', () => {
  const source = readSource('screens/admin/usePostCommitFocus.ts');
  assert.ok(source.includes('pendingRef.current = true'), 'focus requests must be recorded as pending');
  assert.ok(source.includes('useEffect'), 'a post-commit effect must complete pending requests');
  assert.ok(source.includes('window.setTimeout'), 'a zero timeout must cover interactions without a commit');
  assert.ok(
    countMatches(source, /focusElementNow\(targetRef\.current\)/g) >= 2,
    'both the post-commit effect and the timeout fallback must verify focus through focusElementNow',
  );
});

test('approval decision panel restores password focus through the post-commit focus hook', () => {
  const source = readSource('screens/admin/ApprovalsScreen.tsx');
  assert.ok(source.includes("import { usePostCommitFocus } from './usePostCommitFocus.ts'"));
  assert.ok(
    source.includes('focusTargetSoon: focusPasswordSoon'),
    'the password input must be wired to the post-commit focus hook',
  );
  assert.equal(
    countMatches(source, /focusPasswordSoon\(\)/g),
    2,
    'both the client validation failure and the server decision failure must request password focus',
  );
  assert.equal(
    source.includes('passwordRef.current?.focus()'),
    false,
    'the racy bare-timeout focus that loses against the disabled-busy commit must not remain',
  );
  assert.ok(source.includes('ref={passwordRef}'), 'the password input keeps its ref wiring');
  assert.ok(source.includes("setPassword('')"), 'password material is still cleared after the submit body is built');
});

test('approval decision panel clears password material immediately after the submit body is built', () => {
  const source = readSource('screens/admin/ApprovalsScreen.tsx');
  const decisionPanel = source.slice(source.indexOf('function DecisionPanel'), source.indexOf('function FreshApprovalCodePanel'));
  const bodyIndex = decisionPanel.indexOf('const body = submission.body');
  const clearIndex = decisionPanel.indexOf("setPassword('')");
  const awaitIndex = decisionPanel.indexOf('await decideApproval');
  assert.ok(bodyIndex !== -1 && clearIndex !== -1 && awaitIndex !== -1, 'DecisionPanel submit flow shape changed unexpectedly');
  assert.ok(
    bodyIndex < clearIndex && clearIndex < awaitIndex,
    'password material must be dropped from React state right after the request body is captured, before any await',
  );
});


function cssMediaBody(css: string, mediaQuery: string): string {
  const start = css.indexOf(`@media(${mediaQuery}){`);
  assert.ok(start >= 0, `missing media query ${mediaQuery}`);
  let depth = 1;
  for (let index = start + `@media(${mediaQuery}){`.length; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') depth -= 1;
    if (depth === 0) return css.slice(start, index + 1);
  }
  throw new Error(`unterminated media query ${mediaQuery}`);
}

test('mobile module navigation wraps all module links without internal horizontal scroll (A11Y-08)', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('className="module-nav-links"'), 'module links must keep their own container inside the navigation chrome');
  const mobile = cssMediaBody(readClientStyles(), 'max-width:760px');
  const links = cssRuleBody(mobile, '.module-nav-links');
  assert.match(links, /flex-wrap\s*:\s*wrap/, 'mobile module links must wrap so every module is visible without horizontal scrolling');
  assert.doesNotMatch(links, /overflow-x\s*:\s*auto/, 'mobile module links must not become an internal horizontal scroll region');
  assert.doesNotMatch(links, /flex-wrap\s*:\s*nowrap/, 'mobile module links must not be forced onto one strip');
});

test('mobile module navigation starts collapsed behind an accessible disclosure control', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('className="module-nav-toggle"'), 'mobile module navigation must expose a disclosure control');
  assert.ok(app.includes('aria-controls="module-nav-links"'), 'the disclosure control must point at the module link container');
  assert.match(app, /aria-expanded=\{[^}]+\}/, 'the disclosure control must expose its expanded state');
  assert.ok(app.includes('id="module-nav-links"'), 'the module link container must be the controlled disclosure target');
  assert.ok(app.includes('data-open='), 'the module link container must carry the disclosure state needed by responsive CSS');

  const mobile = cssMediaBody(readClientStyles(), 'max-width:760px');
  const links = cssRuleBody(mobile, '.module-nav-links');
  assert.match(links, /display\s*:\s*none/, 'mobile module links must start out of the navigation chrome instead of forming a tall stack');
  const openLinks = cssRuleBody(mobile, '.module-nav-links[data-open=true]');
  assert.match(openLinks, /display\s*:\s*flex/, 'the opened disclosure must reveal the wrapping module links');
  const toggle = cssRuleBody(mobile, '.module-nav-toggle');
  const minHeight = /min-height\s*:\s*(\d+(?:\.\d+)?)px/.exec(toggle);
  assert.ok(minHeight !== null, 'the disclosure control must declare a touch-target height');
  assert.ok(Number.parseFloat(minHeight[1]) >= 24, `disclosure control must meet the WCAG 24px target floor, got ${minHeight[1]}px`);
});

test('mobile session menu is compacted within the navigation chrome', () => {
  const mobile = cssMediaBody(readClientStyles(), 'max-width:760px');
  const menu = cssRuleBody(mobile, '.user-menu');
  assert.match(menu, /gap\s*:\s*4px 8px/, 'session identity/actions should use compact mobile spacing');
  assert.match(menu, /padding-top\s*:\s*0/, 'session menu must not add a second large block of vertical chrome');
});

test('app shell provides a skip link before repeated navigation and limits main to module content', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('return <div className="app-shell">'), 'app shell must not claim the repeated nav is part of the main landmark');
  assert.ok(app.includes('className="skip-link" href="#main-content"'), 'first keyboard stop must be a bypass link to the module content');
  assert.ok(app.includes('<main id="main-content" className="app-main" tabIndex={-1}>'), 'module content must be the single focusable main landmark target');
  const skipIndex = app.indexOf('className="skip-link"');
  const navIndex = app.indexOf('<nav className="module-nav"');
  const mainIndex = app.indexOf('<main id="main-content"');
  assert.ok(skipIndex !== -1 && navIndex !== -1 && mainIndex !== -1, 'skip link, nav, and main must all exist');
  assert.ok(skipIndex < navIndex && navIndex < mainIndex, 'skip link must precede repeated nav and main must follow it');
});

test('skip link activation uses a deterministic focus handoff to main content', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('function focusMainContent'), 'skip link must have an explicit focus handoff rather than relying on inconsistent fragment-focus behavior');
  assert.ok(app.includes('onClick={focusMainContent}'), 'skip link activation must move focus into the content');
  assert.ok(app.includes("document.getElementById('main-content')"), 'the handoff must target the real main landmark');
});

test('route changes update the document title and move focus to the module main after initial load', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('activeModuleLabel'), 'the active module label must drive route-specific document titles');
  assert.ok(app.includes('document.title = `${activeModuleLabel} — KasirSendiri`'), 'every operational route must have a distinct document title');
  assert.ok(app.includes('initialRouteFocusRef'), 'initial cashier autofocus must not be stolen on first load');
  assert.ok(app.includes("document.getElementById('main-content')?.focus()"), 'subsequent route changes must move focus past repeated navigation');
});

test('relock unlock restores the pre-lock control or falls back to scan then main content', () => {
  const app = readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes('rememberOperationalFocus'), 'the shell must capture the pre-lock control before the overlay autofocuses credentials');
  assert.equal((app.match(/rememberOperationalFocus\(\)/g) ?? []).length >= 2, true, 'both session-invalidation and deliberate user-switch lock paths must capture focus');
  assert.ok(app.includes('restoreOperationalFocus'), 'unlock must use a deterministic restoration helper');
  assert.ok(app.includes("querySelector<HTMLElement>('.scan-form input')"), 'cashier fallback must prefer the scan input');
  assert.ok(app.includes("getElementById('main-content')"), 'non-cashier fallback must be the focusable main landmark');
});

test('primary input and select boundaries meet WCAG non-text contrast on beige and admin panels', () => {
  const css = readClientStyles();
  const boundary = '#77705f';
  for (const [surface, minimum] of [['#e7e2d8', 3.8], ['#eeeae1', 4.0]] as const) {
    assert.ok(
      contrastRatio(boundary, surface) >= minimum,
      `${boundary} on ${surface} must remain at least ${minimum}:1`,
    );
  }
  for (const selector of [
    '.scan-form input,.scan-form select',
    '.payment-table input',
    '.payment-table select',
    '.admin-form input,.admin-form select,.admin-form textarea,.admin-filter-form input',
    '.accounting-filter input,.accounting-filter select',
  ]) {
    assert.ok(
      cssRuleBody(css, selector).includes(`border:1px solid ${boundary}`),
      `${selector} must use the measured 3:1 boundary color`,
    );
  }
});

test('document title follows the active hash route instead of staying static (A11Y-07)', () => {
  const source = readSource('App.tsx');
  assert.match(source, /document\.title\s*=\s*`\$\{activeModuleLabel\}/, 'the route lifecycle must update document.title with the active module label');
});

test('mobile module navigation wraps instead of forcing horizontal scroll (A11Y-08)', () => {
  const css = readClientStyles();
  const bodies = [...css.matchAll(/\.module-nav-links\{([^{}]*)\}/g)].map((match) => match[1]);
  assert.ok(bodies.length > 0, 'module-nav-links rules must exist');
  for (const body of bodies) {
    assert.ok(!body.includes('flex-wrap:nowrap'), 'no module-nav-links rule may force a single nowrap row');
    assert.ok(!/overflow-x\s*:\s*auto/.test(body), 'no module-nav-links rule may force horizontal scrolling');
  }
  assert.ok(bodies.some((body) => /flex-wrap\s*:\s*wrap/.test(body)), 'the mobile navigation must wrap its links');
});

test('aria-label on generic div containers is backed by a semantic role (A11Y-09)', () => {
  const cases = [
    ['screens/AuthScreens.tsx', 'user-menu'],
    ['screens/PiutangScreen.tsx', 'piutang-summary'],
    ['screens/PiutangScreen.tsx', 'admin-action-block'],
    ['screens/admin/AttachmentsScreen.tsx', 'attachment-report-controls'],
  ] as const;
  for (const [path, className] of cases) {
    const source = readSource(path);
    const tag = source.match(new RegExp(`<div[^>]*className="[^"]*${className}[^"]*"[^>]*`));
    assert.ok(tag !== null, `${className} container must exist in ${path}`);
    assert.ok(/aria-label/.test(tag[0]), `${className} must keep its accessible name`);
    assert.ok(/role="(group|region)"/.test(tag[0]), `${className} must pair the label with a role in ${path}`);
  }
});

test('admin and piutang checkbox rows meet the minimum 24px target height (A11Y-11)', () => {
  const css = readClientStyles();
  const body = cssRuleBody(css, '.admin-check-grid label,.admin-check-inline');
  const minHeight = /min-height\s*:\s*(\d+(?:\.\d+)?)px/.exec(body);
  assert.ok(minHeight !== null, 'checkbox rows must declare a min-height');
  assert.ok(Number.parseFloat(minHeight[1]) >= 24, `checkbox rows must reach at least the WCAG 2.5.8 minimum 24px, got ${minHeight[1]}px`);
});
