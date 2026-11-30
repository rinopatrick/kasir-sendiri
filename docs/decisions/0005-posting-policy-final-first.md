# D8 — Posting policy final pertama

Status: diputuskan Patrick, 2026-11-30.

## Keputusan

1. Cost basis resmi pembukuan adalah moving average (AVG), parity dengan Ketoko. FIFO masuk backlog sebagai F8: view analitis alternatif untuk laporan laba.
2. Negative stock diblokir sebagai default. Admin override boleh dan tercatat lewat `actor_id`; jalur koreksi kasir proper dirancang nanti di modul kasir.
3. Discount tidak punya cap persentase. Floor tunggal adalah harga modal moving average. Price override tetap permission dan tercatat.
4. Nilai uang memakai nilai asli tanpa pembulatan. Pecahan rupiah dari diskon persen adalah known edge case yang boleh ditinjau ulang.
5. Gerbang drill-down bukan ujian hapalan. Bentuknya sesi hands-on: Patrick membaca rows nyata, memprediksi reversal sebelum dijalankan, lalu membuktikan dari rows.

## Konsekuensi

- `PostingPolicy.maxDiscountPercent` dihapus; validasi diskon hanya rentang 0–100 dan floor modal.
- Negative-stock override hanya efektif saat stock tidak cukup dan actor berperan admin.
- Moving-average cost harus diuji pada siklus jual habis lalu beli ulang.
- Merge PR posting engine menunggu catatan hasil sesi hands-on.
