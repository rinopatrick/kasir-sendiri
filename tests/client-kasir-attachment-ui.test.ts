import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function source(path: string): string {
  return readFileSync(new URL(`../src/client/${path}`, import.meta.url), 'utf8');
}

test('cashier sale response uses real payment allocation ids and renders evidence only when non-cash targets exist', () => {
  const kasir = source('screens/KasirScreen.tsx');
  const types = source('types.ts');
  assert.ok(types.includes('paymentAllocationIds: number[]'), 'sale response type must expose real allocation ids');
  assert.ok(kasir.includes('buildPaymentEvidenceTargets(payments, result.paymentAllocationIds, bootstrap.paymentChannels)'));
  assert.ok(kasir.includes('setEvidenceTargets(evidenceTargets)'));
  assert.ok(kasir.includes("{evidenceTargets.length > 0 && <AttachmentEvidencePanel"));
  assert.ok(kasir.includes('canUpload={me.permissions.includes(\'attachment.create\')}'));
  assert.ok(kasir.includes('csrfToken={me.csrfToken}'));
});

test('evidence panel provides desktop file picker and mobile camera capture without native dependencies', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  assert.match(panel, /type="file"/);
  assert.match(panel, /accept="image\/\*"/);
  assert.match(panel, /capture="environment"/);
  assert.ok(panel.includes('Pilih file'));
  assert.ok(panel.includes('Foto bukti'));
  assert.equal(panel.includes('react-native'), false);
  assert.equal(panel.includes('cordova'), false);
});

test('evidence panel preserves privacy warning and never calls evidence a settlement confirmation', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  assert.ok(panel.includes('Foto hanya area bukti pembayaran; hindari wajah/nomor HP yang tidak perlu.'));
  assert.ok(panel.includes('Bukti tersimpan — bukan konfirmasi settlement.'));
  assert.ok(panel.includes('Penjualan tetap tersimpan'));
  assert.equal(panel.includes('settlement terkonfirmasi'), false);
  assert.equal(panel.includes('pembayaran sudah diverifikasi'), false);
});

test('evidence panel exposes preview retake confirm upload retry and explicit discard states accessibly', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  assert.ok(panel.includes('Preview bukti'));
  assert.ok(panel.includes('Foto ulang'));
  assert.ok(panel.includes('Upload bukti'));
  assert.ok(panel.includes('Coba lagi'));
  assert.ok(panel.includes('Buang draft'));
  assert.ok(panel.includes('Ya, buang draft'));
  assert.ok(panel.includes('role="alert"'));
  assert.ok(panel.includes('role="status"'));
  assert.ok(panel.includes('aria-live="polite"'));
  assert.match(panel, /aria-label=\{`Pilih file bukti \$\{target\.channelName\}`\}/);
  assert.match(panel, /aria-label=\{`Foto bukti \$\{target\.channelName\}`\}/);
  assert.equal((panel.match(/className="visually-hidden"/g) ?? []).length, 2);
  assert.equal((panel.match(/tabIndex=\{-1\}/g) ?? []).length, 2, 'hidden file inputs must not become invisible keyboard tab stops');
  assert.equal((panel.match(/button type="button" disabled=\{disabled\} aria-label=/g) ?? []).length, 2, 'visible picker buttons need channel-scoped accessible names');
});

test('memory-only pending evidence warns on close and in-app navigation without persistent byte storage', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  assert.ok(panel.includes("window.addEventListener('beforeunload'"));
  assert.ok(panel.includes("document.addEventListener('click'"));
  assert.ok(panel.includes('Ada draft bukti pembayaran yang belum selesai'));
  assert.equal(panel.includes('IndexedDB'), false);
  assert.equal(panel.includes('indexedDB'), false);
  assert.equal(panel.includes('localStorage'), false);
  assert.equal(panel.includes('sessionStorage'), false);
  assert.equal(panel.includes('serviceWorker'), false);
});

test('evidence upload uses normalization facts and the same attachment API contract as the server', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  assert.ok(panel.includes('normalizeEvidenceImage'));
  assert.ok(panel.includes('browserEvidenceImageCodec'));
  assert.ok(panel.includes('reencoded: true'));
  assert.ok(panel.includes('exifStripped: true'));
  assert.ok(panel.includes('maxDimensionPx: state.normalized.maxDimensionPx'));
  assert.ok(panel.includes('quality: state.normalized.quality'));
  assert.ok(panel.includes("target: { type: 'payment_allocation', id: target.allocationId }"));
  assert.ok(panel.includes("purpose: 'payment_evidence'"));
  assert.ok(panel.includes('idempotencyKey: state.idempotencyKey'));
});

test('evidence panel uses local object URL lifecycle and permissioned byte thumbnail after upload', () => {
  const panel = source('screens/AttachmentEvidencePanel.tsx');
  assert.ok(panel.includes('URL.createObjectURL(file)'));
  assert.ok(panel.includes('URL.revokeObjectURL'));
  assert.ok(panel.includes('attachmentBytesUrl(state.attachmentId)'));
  assert.ok(panel.includes('unreviewed'));
});

test('evidence styles remain flat responsive cashier UI with visible focus and no generic card decoration', () => {
  const css = source('styles.css');
  assert.ok(css.includes('.attachment-evidence-panel'), 'panel selector missing');
  assert.ok(css.includes('.attachment-target-row'), 'target row selector missing');
  assert.ok(css.includes('.attachment-preview'), 'preview selector missing');
  assert.ok(css.includes('.visually-hidden'), 'visually hidden file inputs need accessible hidden treatment');
  assert.match(css, /@media\(max-width:760px\)\{[^{}]*(?:[^{}]|\{[^{}]*\})*\.attachment-target-row/, 'mobile evidence rows must collapse to one column');
  assert.equal(css.includes('linear-gradient('), false, 'cashier attachment UI must not introduce decorative gradients');
});
