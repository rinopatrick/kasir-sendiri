# 0006 — Transfer instan tanpa in-transit

Status: accepted, 2 Des 2026. Supersedes bagian workflow transfer/in-transit dari D10.

## Context

D10 awalnya menetapkan workflow `dikirim → diterima` dan pseudo-location global `in-transit`. Pada gerbang Kartu Stok, Patrick memberi evidence operasional baru: toko tidak pernah menanyakan status barang-di-jalan ke komputer. Pertanyaan seperti itu diselesaikan lewat telepon ke pemilik. Komputer toko berfungsi sebagai kaca spion/pencatatan belakangan, bukan instrumen live.

Risiko sistem berstatus dalam praktik ini: jika tidak ada yang menutup status terima, stok in-transit menumpuk menjadi fiksi permanen. Fitur yang bohong lebih buruk daripada fitur yang tidak ada.

## Decision

Transfer adalah satu langkah instan. Posting transfer memindahkan stok dari lokasi asal ke tujuan secara atomik. Tidak ada draft, status dikirim/diterima, atau pseudo-location in-transit.

Movement ledger tetap immutable. Baris transfer menyimpan tanggal, qty, ref, lane, actor, dan tidak bisa diedit/dihapus; koreksi tetap reversal.

## Consequences

- Matrix stok hanya menampilkan lokasi fisik.
- Kartu Stok tetap menampilkan transfer sebagai keluar di asal dan masuk di tujuan.
- Riwayat transfer diturunkan dari movement rows ber-`ref_id`; tidak ada transfer header/status terpisah.
- D10 lama tidak dihapus, tetapi ditandai superseded dengan rationale ini.
