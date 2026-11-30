# Feature ideas — lahir dari pemilik, bukan dari teardown

Ide-ide ini muncul dari mulut Patrick sendiri saat wawancara/diskusi — bukan dari binary Ketoko.
Status default: BACKLOG. Jangan dikerjakan sebelum fase yang ditentukan, biar Phase 1 kelar.

## F1 — Pencarian item fleksibel (dari pain #2)
Cari "kenko SP-59" tetap ketemu "rautan kenko besar SP-59" — token nggak harus berurutan/bersebelahan.
Dua mode: pencarian biasa (persis Ketoko) + fleksibel. Keputusan D-something belum ada.

## F2 — Modul tutup kasir pengganti Excel sore (dari ritual sore)
Input harian: uang tukar, penjualan per kasir, penjualan luar POS (listrik/token/PDAM),
uang keluar (ekspedisi dll) -> hitung ekspektasi uang di laci -> cocokin hitungan fisik.
Ini evolusi modul kas M4 — naik prioritas karena pain-nya harian.

## F3 — Inventory aging / barang ngendap (ide Patrick sendiri)
Item dibeli kapan terakhir, stok sisa berapa -> umur stok. Barang ngendap = modal tidur di rak.

## F4 — Dashboard widget penjawab pertanyaan bisnis (dari pain #6)
Bukan drag-drop builder. 6-8 widget: penjualan hari ini vs kemarin, item terlaris,
laba per item per bulan, stok mau habis, barang ngendap, posisi kas. Rearrange-able per user.

## F5 — Reorder planning per supplier (ide Patrick, 30 Nov)
Stok mau habis -> kelompokkan per supplier terakhir/tersering -> satu rencana pembelian per supplier.
"Produk X dan Y biasanya beli dari toko yang sama — biar bisa jadi bahan perencanaan."
Murah di movement architecture: semua jawaban adalah query di atas movement pembelian.

## F6 — Cek stok lintas lokasi dari layar kasir (ide Patrick, 30 Nov)
Skenario: pesanan di toko A mau beli produk X 5 biji, stok A tinggal 3.
Ada button buat cek stok di toko B / gudang -> kasir langsung bisa jawab pelanggan.
Catatan arsitektur: query lintas lokasi butuh online (konsisten dengan D1);
di mode darurat jawabannya "tidak tahu" secara eksplisit.

## F7 — Search penemu fitur/laporan (ide Patrick, 30 Nov)
Masalah yang diserang: 66 laporan ada tapi kekubur — user nggak tahu laporan mana yang
jawab pertanyaannya (kasus nyata: Laba Jual nggak pernah ditemukan).
Solusinya: satu search box, user ketik niat ("barang ngendap") -> muncul kandidat
laporan/fitur paling cocok (Laporan Item Tidak Laku, aging, dll).
Catatan arsitektur: ringan by design — index cuma puluhan/hundreds entri + keyword/sinonim
tulis tangan, pencocokan token, nol AI, jalan offline, instan. Biaya sebenarnya bukan
komputasi tapi authoring sinonim — dan itu harus ditulis orang yang tahu bahasa user (Patrick).
Satu mesin search yang sama dengan F1 (token fleksibel) — satu filosofi search box.

## F8 - FIFO sebagai view analitis alternatif (keputusan Patrick, 30 Nov)

Moving average (AVG) adalah metode resmi pembukuan, parity dengan Ketoko dan penting untuk shadow pilot.
Tetapi ledger menyimpan kebenaran mentah, jadi nanti tambahkan FIFO sebagai view analitis alternatif di laporan.
User bisa memilih melihat laba versi AVG atau FIFO. Ini bukan pengganti pembukuan resmi; ini lensa analisis.
