import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ApiError } from '../src/client/types.ts';
import { saleSubmitFailureKind } from '../src/client/screens/kasir-model.ts';

const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');

test('network or timeout submit failure is classified as ambiguous while a server rejection is not', () => {
  assert.equal(saleSubmitFailureKind(new TypeError('fetch failed')), 'ambiguous-network');
  assert.equal(saleSubmitFailureKind(new ApiError('payment total is less than sale total', 422, 'validation')), 'server-answered');
});

test('ambiguous sale submit copy warns that the transaction may already be saved and points to sale audit history', () => {
  assert.match(source, /mungkin sudah tersimpan/i, 'copy must use careful possibility language rather than claiming the sale committed');
  assert.match(source, /periksa riwayat penjualan/i, 'copy must direct the cashier to verify history before re-entering');
  assert.ok(source.includes('objectType=sale_document'), 'the quick action must deep-link to sale document history');
  assert.ok(source.includes('sale.document.posted'), 'the quick action must filter committed sale-posting audit rows');
});

test('restored cart draft is announced non-silently with explicit continue and delete actions', () => {
  assert.match(source, /Draft kasir dipulihkan/i);
  assert.ok(source.includes('role="status"'), 'the recovery banner must be programmatically announced');
  assert.match(source, /Lanjutkan draft/i);
  assert.match(source, /Hapus draft/i);
});

test('cashier has an explicit draft reset control whose action clears the durable draft', () => {
  assert.match(source, /Kosongkan draft/i);
  assert.ok(source.includes('clearPersistedCartDraft'), 'the explicit reset path must clear localStorage as well as React state');
  assert.ok(source.includes('saleIdempotencySession.finishCart()'), 'reset must retire the cart idempotency key');
});
