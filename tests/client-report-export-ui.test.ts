import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../src/client/${relativePath}`, import.meta.url), 'utf8');
}

test('accounting report export uses authoritative server CSV for primary reports and BOM fallback for legacy reports', () => {
  const source = readSource('screens/admin/AccountingScreen.tsx');
  assert.ok(source.includes('accountingReportServerExportPath'), 'AccountingScreen must build primary-report server export URLs through the tested model helper');
  assert.ok(source.includes('window.location.assign(serverExportPath)'), 'primary accounting exports must download the server CSV endpoint');
  assert.ok(source.includes("new Blob([String.fromCharCode(0xfeff), csvText(rows)]"), 'legacy client-side fallback must still gain a UTF-8 BOM for Excel');
});

test('piutang screen exports the complete server aging CSV for the selected location and can print', () => {
  const source = readSource('screens/PiutangScreen.tsx');
  assert.ok(source.includes('/api/piutang/open-items/export?originLocationId='), 'piutang export must target the server aging CSV endpoint');
  assert.ok(source.includes('Export CSV'), 'piutang screen must expose an export button');
  assert.ok(source.includes('window.print()'), 'piutang screen must expose print');
  assert.ok(source.includes('piutang-actions-grid print-hidden'), 'print output must omit operational follow-up forms');
  assert.ok(source.includes('piutang-admin-grid print-hidden'), 'print output must omit reminder administration forms');
});

test('stock screen exports the scoped kartu stok server CSV and can print', () => {
  const source = readSource('screens/StockScreen.tsx');
  assert.ok(source.includes('/movements/export?'), 'stock screen must target the kartu stok export endpoint');
  assert.ok(source.includes("params.set('view', 'kartu-stok')"), 'stock export must preserve the kartu-stok view contract');
  assert.ok(source.includes('Export CSV'), 'stock screen must expose an export button');
  assert.ok(source.includes('window.print()'), 'stock screen must expose print');
  assert.ok(source.includes('<div className="print-hidden"><h1>Stok</h1>'), 'stock card print output must focus on the selected card rather than the navigation-like stock grid');
});

test('print controls stay scoped to a loaded report and print CSS suppresses mutation surfaces', () => {
  const accounting = readSource('screens/admin/AccountingScreen.tsx');
  const piutang = readSource('screens/PiutangScreen.tsx');
  const stock = readSource('screens/StockScreen.tsx');
  const styles = readSource('styles.css');

  assert.ok(accounting.includes('disabled={!exportable} onClick={() => window.print()}'), 'accounting print must be disabled unless a server-exportable report/filter is loaded');
  assert.ok(piutang.includes('disabled={effectiveLocationId === null} onClick={() => window.print()}'), 'piutang print must be disabled before an authoritative location scope exists');
  assert.ok(stock.includes('effectiveSelected && <div className="admin-button-row print-hidden">'), 'stock print control must exist only after a specific stock card is selected');
  assert.ok(styles.includes('@media print'), 'print-specific CSS contract must exist');
  assert.ok(styles.includes('.module-nav,.print-hidden,.error-banner,.admin-warning{display:none!important}'), 'print output must suppress navigation, mutation controls, and transient failure banners');
});
