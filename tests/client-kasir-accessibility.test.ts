import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paymentSettlementAnnouncement, scanAddedAnnouncement } from '../src/client/screens/kasir-announcements.ts';

test('scan success announcement names the item and the new sale total exactly once', () => {
  assert.equal(
    scanAddedAnnouncement({ sku: 'SP-59' }, '1200006'),
    'Ditambahkan SP-59. Total Rp12.000,06.',
  );
});

test('committed payment announcement states total paid and shortage without announcing empty payment', () => {
  assert.equal(paymentSettlementAnnouncement({ totalPaidMinor: '0', shortageMinor: '1200006', changeMinor: '0' }), null);
  assert.equal(
    paymentSettlementAnnouncement({ totalPaidMinor: '1000000', shortageMinor: '200006', changeMinor: '0' }),
    'Total bayar Rp10.000. Kurang Rp2.000,06.',
  );
});

test('committed sufficient payment announcement states total paid and change', () => {
  assert.equal(
    paymentSettlementAnnouncement({ totalPaidMinor: '1200006', shortageMinor: '0', changeMinor: '0' }),
    'Total bayar Rp12.000,06. Kembali Rp0.',
  );
  assert.equal(
    paymentSettlementAnnouncement({ totalPaidMinor: '1300000', shortageMinor: '0', changeMinor: '99994' }),
    'Total bayar Rp13.000. Kembali Rp999,94.',
  );
});

test('cashier screen wires scan and committed payment updates into one stable polite status region', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('role="status" aria-live="polite" aria-atomic="true"'), 'a stable polite atomic status region must exist');
  assert.ok(source.includes('className="sr-only"'), 'the transaction status region must be visually hidden rather than duplicating visible totals');
  assert.ok(source.includes('scanAddedAnnouncement(item, saleTotalMinor(nextLines))'), 'successful scans must announce the item and resulting total');
  assert.ok(source.includes('onBlur={announcePaymentCommitment}'), 'payment amounts must announce shortage/change only when committed by blur');
  assert.ok(source.includes('setStatusMessage(scanAddedAnnouncement'), 'scan announcements must write the stable status region');
  assert.ok(source.includes('setStatusMessage(announcement)'), 'payment announcements must write the stable status region');
});

test('successful sale status names total paid and change for keyboard Enter payment submission', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.match(
    source,
    /setNotice\(`Penjualan \$\{result\.refId\} tersimpan\. Total bayar \$\{rupiahExactMinor\(settlement\.totalPaidMinor\)\}\. Kembalian \$\{rupiahExactMinor\(result\.changeMinor\)\}\.`\)/,
    'the final success status must carry total paid and change when Enter submits directly from a payment input',
  );
});

test('payment blur announcements are deduplicated so unchanged focus movement is not noisy', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('paymentCommitFingerprint.current === fingerprint'), 'unchanged payment commits must return before writing the live region');
  assert.ok(source.includes('paymentCommitFingerprint.current = fingerprint'), 'a materially changed payment commitment must be recorded');
  assert.ok(source.includes("paymentCommitFingerprint.current = emptyPaymentFingerprint"), 'sale completion must reset the commitment baseline for the next transaction');
});

test('drawer open and close success hand focus back to the cashier workflow after refresh commits', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes("import { usePostCommitFocus } from './admin/usePostCommitFocus.ts'"), 'cashier must reuse the verified post-commit focus hook');
  assert.ok(source.includes('focusTargetSoon: focusScanSoon'), 'scan input must be the primary post-drawer target');
  assert.ok(source.includes('ref={scanInputRef}'), 'scan input must expose its focus target ref');
  assert.equal(
    (source.match(/onPosted\(\); focusAfterDrawerCommit\(\)/g) ?? []).length,
    2,
    'both drawer-open and drawer-close success paths must request focus restoration',
  );
  assert.ok(source.includes('focusLocationSoon'), 'cashiers without sale.create must still receive a deterministic non-body focus target');
});

test('scan entry errors are programmatically associated with the invalid input (A11Y-10)', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('id="scan-entry-error"'), 'the scan entry error element must carry a stable id');
  assert.match(source, /ref=\{scanInputRef\}[^>]*aria-invalid/, 'the scan input must expose aria-invalid');
  assert.match(source, /ref=\{scanInputRef\}[^>]*aria-describedby=\{[^}]*scan-entry-error/, 'the scan input must point at its error element');
  assert.ok(source.includes("setEntryError({ field: 'scan'"), 'scan failures must be tracked as scan-field errors');
  assert.ok(source.includes("setEntryError({ field: 'qty'"), 'qty failures must be tracked as qty-field errors');
});

test('keyboard focus returns to the scan input after add, scan error, and sale success (A11Y-06)', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('function refocusScanForNextEntry'), 'a dedicated scan refocus helper must exist');
  assert.match(source, /function refocusScanForNextEntry[\s\S]*?\.select\(\)/, 'the refocus helper must select the scan contents so the next scan overwrites them');
  const callSites = source.match(/refocusScanForNextEntry\(\);/g) ?? [];
  assert.ok(callSites.length >= 4, `scan refocus must cover add success, scan error paths, and sale success; found ${callSites.length} call sites`);
});
