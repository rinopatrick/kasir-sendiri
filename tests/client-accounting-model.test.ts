import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accountingPermissionError,
  drawerVarianceDecisionSubmission,
  formatMinorString,
  journalReversalChainLabel,
} from '../src/client/screens/admin/accounting-model.ts';

test('minor string formatting is exact display-only decimal conversion', () => {
  assert.equal(formatMinorString('8000000'), 'Rp80.000,00');
  assert.equal(formatMinorString('-500'), '-Rp5,00');
  assert.equal(formatMinorString('7'), 'Rp0,07');
  assert.equal(formatMinorString('not-a-number'), '—');
  assert.equal(formatMinorString('9007199254740993123'), 'Rp90.071.992.547.409.931,23');
});

test('journal reversal chain label distinguishes original reversal correction and linked state', () => {
  assert.equal(journalReversalChainLabel({ reversalOf: null, correctionOf: null }), 'jurnal asli');
  assert.equal(journalReversalChainLabel({ reversalOf: 'jrn-1', correctionOf: null }), 'reversal dari jrn-1');
  assert.equal(journalReversalChainLabel({ reversalOf: null, correctionOf: 'jrn-2' }), 'koreksi dari jrn-2');
});

test('drawer variance decision submission validates exact sign reason and optional approval code shape', () => {
  assert.deepEqual(drawerVarianceDecisionSubmission({
    varianceMinor: '-500', decision: 'accept_short', reason: 'selisih hitung kasir', approvalCode: '', idempotencyKey: 'dec-1', cashSessionId: 7,
  }), {
    ok: true,
    body: { cashSessionId: 7, decision: 'accept_short', reason: 'selisih hitung kasir', idempotencyKey: 'dec-1' },
  });
  assert.deepEqual(drawerVarianceDecisionSubmission({
    varianceMinor: '-500', decision: 'accept_over', reason: 'salah arah', approvalCode: '', idempotencyKey: 'dec-2', cashSessionId: 7,
  }), { ok: false, error: 'Keputusan tidak cocok dengan tanda selisih kas.' });
  assert.deepEqual(drawerVarianceDecisionSubmission({
    varianceMinor: '-500', decision: 'accept_short', reason: ' ', approvalCode: '', idempotencyKey: 'dec-3', cashSessionId: 7,
  }), { ok: false, error: 'Alasan keputusan wajib diisi.' });
});

test('accounting permission error is explicit and does not expose clearing vocabulary to cashier copy', () => {
  assert.equal(accountingPermissionError({ status: 403, message: 'access denied' }), 'Akun ini tidak punya izin membaca accounting. Minta owner/admin memeriksa hak akses.');
  assert.equal(accountingPermissionError({ status: 500, message: 'boom' }), 'Gagal memuat data accounting.');
});
