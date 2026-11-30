# Gate hands-on: Posting Engine drill-down

Tanggal: 2026-11-30
Database: `artifacts/posting-gate.db` (test fixture, tidak dicommit)
Skenario: purchase `gate-purchase` +10, sale `gate-sale` -3, reversal sale +3.

## Jawaban Patrick

1. Baris 2 tetap, tidak berubah — cuma dibatalkan oleh baris selanjutnya di baris 3.
2. Baris 3 — type reversal, reversal_of: 2, artinya dia membatalkan baris penjualan nomor 2.
3. 10 - 3 + 3 = 10. Pembelian masuk 10, penjualan keluar 3, pembatalan balikin 3 — stok akhirnya 10.

## Hasil

LOLOS. Patrick membaca rows nyata, mengidentifikasi immutable original row, menemukan reversal row dari `reversal_of`, dan menghitung stok dari signed movement rows.

Catatan proses: Patrick meminta reversal dijalankan sebelum sempat menulis prediksi awal. Setelah reversal, dia tetap membuktikan sendiri dari rows nyata. Untuk gate modul berikutnya, prediksi harus ditulis sebelum aksi dijalankan.
