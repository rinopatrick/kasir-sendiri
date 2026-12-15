import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  accountingReportFromSearch,
  accountingReportServerExportPath,
  costAmountLabel,
  csvText,
  formatMinorUnits,
  journalChainLabel,
  journalReversalAvailable,
  selectKeyedReportState,
  serializeAccountingPeriod,
  visibleAccountingReports,
  drawerDecisionLabel,
  drawerVarianceDecisionSubmission,
} from '../src/client/screens/admin/accounting-model.ts';

test('minor-unit strings format exactly in rupiah without floating point arithmetic', () => {
  assert.equal(formatMinorUnits('0'), 'Rp0,00');
  assert.equal(formatMinorUnits('5'), 'Rp0,05');
  assert.equal(formatMinorUnits('123456789'), 'Rp1.234.567,89');
  assert.equal(formatMinorUnits('-9007199254740993'), '-Rp90.071.992.547.409,93');
});

test('formatMinorUnits fails closed for malformed exact minor input instead of rendering a placeholder number', () => {
  assert.throws(() => formatMinorUnits(''), /malformed/);
  assert.throws(() => formatMinorUnits('15.5'), /malformed/);
  assert.throws(() => formatMinorUnits('007'), /malformed/);
  assert.throws(() => formatMinorUnits('-0'), /negative zero/);
});

test('hidden cost values stay explicitly hidden instead of becoming zero', () => {
  assert.equal(costAmountLabel(null), 'Disembunyikan');
  assert.equal(costAmountLabel('12500'), 'Rp125,00');
});

test('report route parsing defaults to journal and ignores unknown report tabs', () => {
  assert.equal(accountingReportFromSearch(''), 'journal');
  assert.equal(accountingReportFromSearch('report=trial-balance'), 'trial-balance');
  assert.equal(accountingReportFromSearch('report=unexpected'), 'journal');
});

test('period serialization validates dates and requires account only for general ledger', () => {
  assert.deepEqual(serializeAccountingPeriod({ report: 'income-statement', from: '2026-01-01', to: '2026-01-31', locationId: '', accountId: '' }), {
    ok: true,
    query: 'from=2026-01-01&to=2026-01-31',
  });
  assert.deepEqual(serializeAccountingPeriod({ report: 'gl', from: '2026-02-01', to: '2026-01-01', locationId: '', accountId: '1' }).ok, false);
  assert.deepEqual(serializeAccountingPeriod({ report: 'gl', from: '', to: '', locationId: '', accountId: '' }).ok, false);
  assert.deepEqual(serializeAccountingPeriod({ report: 'gl', from: '', to: '', locationId: '2', accountId: '7' }), {
    ok: true,
    query: 'locationId=2&accountId=7',
  });
});

test('journal filter applies the same client period validation before calling the journal endpoint', () => {
  const screen = String(readFileSync(new URL('../src/client/screens/admin/AccountingScreen.tsx', import.meta.url), 'utf8'));
  const journalBranch = screen.match(/if \(activeReport === 'journal'\) \{([\s\S]*?)\n    \}/);
  assert.ok(journalBranch, 'journal branch must exist');
  assert.ok(journalBranch[1].includes('serializeAccountingPeriod'), 'journal filter must validate through the shared period serializer');
  assert.ok(journalBranch[1].includes('setFilterError(serialized.error)'), 'journal validation failure must surface the specific field error');
  assert.ok(journalBranch[1].includes("setJournals({ status: 'idle' })"), 'journal validation failure must not leave stale rows under invalid input');
});

test('visible report tabs follow accounting permissions while journal remains available to journal readers', () => {
  assert.deepEqual(visibleAccountingReports(['accounting.journal.read']).map((report) => report.key), [
    'journal', 'gl', 'trial-balance', 'income-statement', 'balance-sheet', 'cash-flow',
  ]);
  assert.deepEqual(visibleAccountingReports(['accounting.reconciliation.read']).map((report) => report.key), [
    'cash-position', 'inventory-valuation', 'clearing-aging',
  ]);
});

test('csv export escapes formula-leading text and commas without calculating amounts', () => {
  const lf = String.fromCharCode(10);
  const crlf = String.fromCharCode(13, 10);
  assert.equal(csvText([
    ['Akun', 'Nilai'],
    ['=HYPERLINK("x")', '1.234,56'],
    ['teks "kutip"', `baris${lf}baru`],
    ['Saldo negatif', '-4000000'],
    ['Catatan negatif', '-bukan angka'],
  ]), [
    'Akun,Nilai',
    `"'=HYPERLINK(""x"")","1.234,56"`,
    `"teks ""kutip""","baris${lf}baru"`,
    'Saldo negatif,-4000000',
    "Catatan negatif,'-bukan angka",
  ].join(crlf) + crlf);
});

test('server export paths are available only for accountant primary accounting reports and preserve applied filters', () => {
  const filter = { from: '2026-01-01', to: '2026-01-31', locationId: 2 };
  assert.equal(
    accountingReportServerExportPath('trial-balance', filter),
    '/api/accounting/trial-balance/export?from=2026-01-01&to=2026-01-31&locationId=2',
  );
  assert.equal(
    accountingReportServerExportPath('income-statement', { from: null, to: null, locationId: null }),
    '/api/accounting/income-statement/export',
  );
  assert.equal(accountingReportServerExportPath('journal', filter), null);
  assert.equal(accountingReportServerExportPath('balance-sheet', filter), null);
});

test('journal chain label distinguishes original reversal and correction entries', () => {
  assert.equal(journalChainLabel({ reversalOf: null, correctionOf: null }), 'Jurnal asli');
  assert.equal(journalChainLabel({ reversalOf: 'j1', correctionOf: null }), 'Reversal dari j1');
  assert.equal(journalChainLabel({ reversalOf: null, correctionOf: 'j2' }), 'Koreksi dari j2');
});

test('stale keyed report data is hidden while the newly selected report loads', () => {
  const stale = { status: 'ready', reportKey: 'trial-balance', data: { rows: [] } } as const;
  assert.deepEqual(selectKeyedReportState(stale, 'income-statement'), {
    status: 'loading',
    reportKey: 'income-statement',
  });
  assert.equal(selectKeyedReportState(stale, 'trial-balance'), stale);
});

test('journal reversal form is available only for an unreversed original with permission', () => {
  assert.equal(journalReversalAvailable({ reversalOf: null, reversals: [] }, true), true);
  assert.equal(journalReversalAvailable({ reversalOf: null, reversals: [{ journalId: 'rev' }] }, true), false);
  assert.equal(journalReversalAvailable({ reversalOf: 'original', reversals: [] }, true), false);
  assert.equal(journalReversalAvailable({ reversalOf: null, reversals: [] }, false), false);
});

test('drawer variance submission validates sign reason and approval pairing before server submission', () => {
  const valid = drawerVarianceDecisionSubmission({
    cashSessionId: 7,
    varianceMinor: '-1234',
    decision: 'accept_short',
    reason: '  selisih diverifikasi owner  ',
    approvalCode: 'ABC123',
    approvalId: 'approval-1',
    idempotencyKey: 'drawer-ui-1',
  });
  assert.deepEqual(valid, {
    ok: true,
    body: {
      cashSessionId: 7,
      decision: 'accept_short',
      reason: 'selisih diverifikasi owner',
      idempotencyKey: 'drawer-ui-1',
      approval: { approvalId: 'approval-1', code: 'ABC123' },
    },
  });
  assert.equal(drawerVarianceDecisionSubmission({ cashSessionId: 7, varianceMinor: '-1234', decision: 'accept_over', reason: 'x', approvalCode: '', idempotencyKey: 'k' }).ok, false);
  assert.equal(drawerVarianceDecisionSubmission({ cashSessionId: 7, varianceMinor: '-1234', decision: 'no_variance', reason: 'x', approvalCode: '', idempotencyKey: 'k' }).ok, false);
  assert.equal(drawerVarianceDecisionSubmission({ cashSessionId: 7, varianceMinor: '0', decision: 'no_variance', reason: 'x', approvalCode: '', idempotencyKey: 'k' }).ok, true);
  assert.equal(drawerVarianceDecisionSubmission({ cashSessionId: 7, varianceMinor: '-1234', decision: 'accept_short', reason: ' ', approvalCode: '', idempotencyKey: 'k' }).ok, false);
  assert.equal(drawerVarianceDecisionSubmission({ cashSessionId: 7, varianceMinor: '-1234', decision: 'accept_short', reason: 'x', approvalCode: 'ABC123', idempotencyKey: 'k' }).ok, false);
});

test('drawer decision labels stay operational Indonesian', () => {
  assert.equal(drawerDecisionLabel('accept_short'), 'terima kekurangan kas');
  assert.equal(drawerDecisionLabel('accept_over'), 'terima kelebihan kas');
  assert.equal(drawerDecisionLabel('no_variance'), 'tidak ada selisih');
});
