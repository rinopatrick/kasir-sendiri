import test from 'node:test';
import assert from 'node:assert/strict';
import { stockCardCsvRows } from '../src/server/report-csv.ts';

test('stock card csv labels dirty legacy quantity projections instead of pretending they are exact', () => {
  const rows = stockCardCsvRows({
    saldoAwal: 0.30000000000000004,
    totalMasuk: 0.30000000000000004,
    totalKeluar: 0,
    saldoAkhir: 0.6000000000000001,
    rows: [{
      createdAt: '2026-01-01T10:00:00', type: 'adjust', refId: null, note: null,
      masuk: 0.30000000000000004, keluar: 0, saldo: 0.6000000000000001,
      exactStatus: { qtyExact: 'dirty_legacy' },
    }],
  }, { itemId: 1, locationName: 'utama' });
  assert.equal(rows[1][5], 'legacy dirty — exact tidak tersedia');
  assert.equal(rows[1][7], 'legacy dirty — exact tidak tersedia');
  assert.deepEqual(rows.at(-4), ['Saldo awal', 'legacy dirty — exact tidak tersedia']);
  assert.deepEqual(rows.at(-1), ['Saldo akhir', 'legacy dirty — exact tidak tersedia']);
});

test('stock card csv uses signed exact quantity magnitude for outgoing movements', () => {
  const rows = stockCardCsvRows({
    saldoAwal: 5,
    totalMasuk: 0,
    totalKeluar: 2.5,
    saldoAkhir: 2.5,
    rows: [{
      createdAt: '2026-01-01T10:00:00', type: 'sale', refId: null, note: null,
      masuk: 0, keluar: 2.5, saldo: 2.5,
      qtyExact: '-2.5', exactStatus: { qtyExact: 'exact' },
    }],
  }, { itemId: 1, locationName: 'utama' });
  assert.equal(rows[1][5], '');
  assert.equal(rows[1][6], '2.5');
});
