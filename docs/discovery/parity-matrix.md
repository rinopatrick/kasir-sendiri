# Feature Parity Matrix — Ketoko vs KasirSendiri

**Tujuan:** Memastikan "menggantikan Ketoko" berarti toko tetap jalan, bukan berarti menulis ulang 10 tahun produk dalam 2 minggu.

**Cara isi:** Tandai kolom `Dipakai?` dengan:
- ✅ = dipakai tiap hari / tiap minggu
- ⚠️ = kadang-kadang, bisa dipakai kalau ada kebutuhan khusus
- ❌ = nggak pernah dipakai di toko kita

**Aturan phase:** Phase 1 = semua ✅. Phase 2 = ⚠️. Phase 3 = ❌ yang benar-benar perlu. Kalau ada ✅ yang nggak masuk Phase 1, project ini gagal menggantikan Ketoko — dan itu harus dibicarakan sebelum kode ditulis.

Sumber: [`ketoko.co.id`](https://ketoko.co.id/) (halaman fitur + FAQ + pricing), [`billing.ketoko.co.id/paket`](https://billing.ketoko.co.id/paket), dan hasil REA statis pada `KetokoD.exe`.

| # | Fitur Ketoko | Sumber | Dipakai? | Phase | Catatan |
|---|---|---|---|---|---|
| 1 | Aplikasi Desktop (Windows) | situs resmi | ? | — | Yang sekarang dipakai di PC toko |
| 2 | Aplikasi Web (browser) | situs resmi | ? | — | Alternatif client ringan untuk PC 4GB |
| 3 | Aplikasi Mobile Android/iOS | situs resmi | ? | — | Berat buat scope satu orang |
| 4 | Master Data: barang | situs resmi | ? | — | Wajib kalau ada barang |
| 5 | Master Data: supplier | situs resmi | ? | — | Perlu untuk pembelian |
| 6 | Master Data: pelanggan | situs resmi | ? | — | Perlu untuk penjualan |
| 7 | Master Data: sales | situs resmi | ? | — | Kemungkinan nggak relevan di toko keluarga |
| 8 | Pembelian | paket berbayar | ? | — | Stok masuk dari supplier |
| 9 | Penjualan / Kasir | situs resmi | ? | — | Inti transaksi harian |
| 10 | Persediaan / manajemen stok | paket berbayar | ? | — | Termasuk stok per gudang |
| 11 | Akuntansi | paket berbayar | ? | — | Modul besar; kemungkinan ❌ |
| 12 | Laporan | situs resmi | ? | — | Perlu ditanya: laporan apa saja |
| 13 | Cetak barcode | situs resmi | ? | — | Bisa masuk Phase 2 |
| 14 | Share produk online | situs resmi | ? | — | Kemungkinan ❌ |
| 15 | Multi-user / hak akses | paket (15/50 user) | ? | — | Toko keluarga mungkin 1 user per lokasi |
| 16 | Multi-gudang / multi-lokasi | paket (5/15 gudang) | ✅ | 1 | 3 lokasi: utama, cabang, gudang |
| 17 | Fitur rakitan / bundle | paket Silver | ? | — | ATK bisa dijadiin paket? |
| 18 | Offline + auto sync | FAQ Ketoko | ✅ | 1 | Internet bisa putus di Bengkulu |
| 19 | Custom UI / tombol | keluhan Patrick | ✅ | 1 | Ini alasan utama bikin ulang |
| 20 | Request fitur ke vendor | keluhan Patrick | ❌ | — | Yang ingin dihilangkan |
| 21 | Tagihan tahunan | keluhan Patrick | ❌ | — | Rp1.320.000/tahun → Rp0 |

## Pertanyaan yang harus dijawab Patrick

1. Dari 21 baris di atas, mana saja yang ✅? (Tulis nomornya.)
2. Modul **Akuntansi** — pernah dibuka? Atau cuma laporan penjualan yang dipakai?
3. Laporan apa yang benar-benar dibaca tiap hari/pekan? (omzet, stok, laba, piutang, dll.)
4. Barcode: dicetak atau barang sudah ada barcode dari supplier?
5. Berapa orang yang login ke Kasir dalam sehari?
6. Temuan teardown: Ketoko punya empat mode layar kasir (form klasik, mode dengan pending, mode touch/visual library, dan mode service-oriented). Mode mana yang benar-benar dipakai/dikenal pemilik dan kasir di toko? Apakah pemilihan mode dilakukan per workstation, per user, atau tidak pernah disadari? Jawaban ini menentukan baseline familiarity-first untuk layar kasir KasirSendiri.

## Keputusan yang mengikuti

- Kalau ✅ ≤ 8 fitur → Phase 1 realistis untuk 30 hari.
- Kalau ✅ > 12 fitur → target 30 hari harus diubah; ini bukan lagi demo, tapi produk.
- Big-bang full parity → bukan project 30 hari. Perlu timeline sendiri dan kemungkinan besar jadi Borelia versi kasir.

**Peringatan:** Mengisi matrix ini harus berdasarkan observasimu sendiri — kamu yang jaga toko, jadi kamu yang tahu. Jangan pakai AI untuk menebak. Itu bagian dari latihan measure.
