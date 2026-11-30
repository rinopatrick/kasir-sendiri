# D7 — 100% parity katalog Ketoko + remote visibility

Status: diputuskan Patrick, 2026-11-30.

## Keputusan

Target akhir KasirSendiri adalah 100% parity katalog Ketoko sebagai reimplementasi independen, plus perbaikan pemilik: search fleksibel, offline darurat, drill-down angka, F1–F7, dan remote visibility lintas lokasi.

## Konteks

Tools internal satu toko keluarga; adopsi binary karena papa sudah menjelajahi semua fitur Ketoko. Patrick berada di Jogja sedangkan bisnis berada di Bengkulu, sehingga visibilitas live dari luar toko adalah kebutuhan kelas satu.

## Konsekuensi

- Tidak ada pemangkasan scope berdasarkan asumsi fitur tidak dipakai.
- Tetap tidak ada big bang: modul dikirim berurutan dalam irisan terverifikasi.
- Audit parity menjadi penentu urutan dan behavioral spec, bukan go/no-go atau pemangkas scope.
- Parity matrix master menjadi checklist `evidence -> spec -> built -> verified-in-store`.
- Remote visibility membutuhkan server otoritatif yang dapat diakses aman dari luar jaringan toko; topologi persisnya masih keputusan Patrick.

## Larangan

Evidence teardown/REA hanya menjawab APA dan KENAPA. Tidak boleh menyalin kode hasil decompile.
