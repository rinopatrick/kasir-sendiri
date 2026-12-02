# Web POS Ketoko — Eksplorasi Behavioral (Read-Only)

**Tanggal:** 2026-12-02
**Target:** `https://pos.ketoko.co.id/` — web client POS versi browser (versi bundle 2.3.1.3)
**Metode:** analisis static bundle JS publik + navigasi read-only dengan kredensial owner
**Protokol:** READ-ONLY MUTLAK — tidak ada klik simpan/bayar/posting/hapus/submit; password tidak pernah tercatat; setiap form diperlakukan radioaktif.

---

## Bagian 1 — Analisis Static Bundle (tanpa login)

### 1.1 Arsitektur dan infrastruktur

Web POS adalah **Angular SPA** (webpack bundle, `main.js` 772KB, hash-versioned) memakai **DevExtreme** (dxcommon/dxstyle CSS — keluarga vendor DevExpress yang sama dengan desktop WPF). Semua asset dihosting di `pos.ketoko.co.id` — tidak ada artifact di install dir desktop, konsisten dengan temuan wave 3.

Endpoint infrastruktur yang diekstrak dari bundle:

| URL | Fungsi |
|---|---|
| `pos-swc.ketoko.co.id/api_url.php` | resolusi URL API dinamis (multi-server) |
| `mes-fbs-srv.ketoko.co.id/subscribe.php` | langganan/billing |
| `billing.ketoko.co.id` / `billing.inspirasi.biz` | portal billing SaaS |
| `ketoko-c26ba.firebaseio.com` | **Firebase Realtime Database** — sync realtime antar client |
| `ketoko.store` | domain etalase Ketoko Share |

Konfigurasi Firebase client tertanam di bundle (normal untuk arsitektur Firebase — apiKey client memang publik). Keberadaan Firebase Realtime Database berarti arsitektur cloud-native: data toko hidup di cloud vendor, dan client (desktop/web/mobile) adalah view ke data yang sama.

**Implikasi besar:** web POS bukan produk terpisah — ini wajah browser dari database cloud yang sama yang dipakai desktop. Versi bundle `2.3.1.3` sejajar dengan desktop `2.3.0.0` — keluarga fitur sama.

### 1.2 Peta fitur lengkap (dari 300+ route)

Web POS ternyata **bukan companion terbatas** — ini sistem POS+backoffice penuh di browser. Route diekstrak dari definisi routing Angular; sufiks: `ad`=add/baru, `ed`=edit, `list`=daftar.

**Kasir / penjualan:**
- `kasirad`, `kasiradmode2`, `kasiradmode3`, `kasiradmode4` (+ varian `ed` dan `kasirlist`, `kasirlistmode2`, `kasirlistservice`) — **EMPAT mode kasir** di web, padahal desktop terkonfirmasi memakai klasik+pending
- `pesanjual*`, `pesanmarketplace*` — pesanan penjualan dan **pesanan marketplace**
- `returjual*`, `returjualflex*` — retur standar DAN flex sama seperti desktop
- `pointpel`, `pointpenjualanlist` — poin pelanggan
- `terminalharga` — layar cek harga (price checker)
- `miniprinter` — pengaturan printer mini

**Pembelian / stok:**
- `beli*`, `pesanbeli*`, `returbeli*`( +flex), `itemmasuk*`, `itemkeluar*`, `itemtransfer*`, `pesanitemtransfer*` — transfer antar lokasi native
- `opnameae`, `imopname` — opname + import Excel
- `perbaikansaldo`, `perbaikanstokalokasi`, `perbaikannilaisaldoae` — jalur koreksi yang sama dengan desktop
- `prosesrakit*`, `pesanrakit*`, `perakitan` — perakitan/assembly penuh
- `kartustok`, `stokminimum`, `menulapstokalokasi`, `menulapmutasiitem`, `menulapitemtidaklaku`

**Service / jasa:**
- `serviceorder*`, `unitservice*`, `listunitservice`, `menulapserviceorder`, `menulapteknisi`, `menulapbayarkomisiteknisi`, `bayarkomisikry*` — modul service order + komisi teknisi lengkap, `dashboardservice` — dashboard khusus service!

**Keuangan / akuntansi — INI YANG MENGEJUTKAN:**
- `dataperkiraan`, `jurnal*`, `bukubesar`, `menulapakunlabarugi`, `menulapakunlabarugiytd`, `menulapakunneraca`, `menulapakunneracalajur`, `menulapakunneracasaldo`, `menulapakunbukubesar`, `menulapakundatajurnal`, `menulapakundatajurnalanalisa` — **akuntansi penuh: jurnal, buku besar, neraca (3 varian), laba rugi + YTD**
- `dataaset*`, `prosespenyusutan`, `menulappenyusutan` — aset tetap + penyusutan
- `prosestahunan` — tutup buku tahunan
- `saldoawalperkiraan` — saldo awal akun

**Piutang/hutang/deposit:**
- `bayarpiutang*`, `bayarhutang*`, `stsbghutad`, `stsbgpiutad`, `importbyrhutang`, `importbyrpiutang`
- `deposit*`(pelanggan+supplier), `menulapumurpiutang`, `menulapumurhutang`, `menulapmutasipiutang`, `menulapmutasihutang`, `menulapbukubantupiutang/hutang`, `menulappiutangedar`(jatuh tempo!), `menulaphutangedar`

**Kas:**
- `kasmasuk*`, `kaskeluar*`, `kastransfer*`, `menulapgrafikkas`

**Master data:** item (3 generasi: `itemad`, `itemadmp/mp2`, `itemadv2` — varian marketplace dan v2), pelanggan (`listpelverifikasi` — verifikasi pelanggan!), supplier, sales, karyawan, jabatan, departemen, merek, jenis/subjenis, satuan, varian, wilayah/subwilayah, bank, e-money, ongkir, grup pelanggan, grup aset.

**Pengaturan / admin:**
- `listuser`, `userad/ed`, `aksesuser`, `aksesuserkelompok*` — manajemen user + hak akses per kelompok
- `pengaturanumum`, `pengaturanmp` (marketplace!), `pengaturanppob` (**PPOB — pulsa/produk digital!**), `pengaturanapisistem`, `pengaturanwa` (WhatsApp), `pengaturanwebsite`, `pengaturandb`
- `paymentgateway`, `infopayment` — payment gateway di web juga
- `logaktivitas` — **LOG AKTIVITAS — audit trail ada di web!**
- `listbackup`, `restorebackup` — backup/restore dari browser
- `modulterbuka`, `infosistem`, `settingnomortrs/sp`, `settingperkiraan`
- `eksporcsv` — ekspor CSV
- import masif: 13+ layar import (item, pelanggan, supplier, penjualan, saldo awal, opname, pembayaran)

**Ketoko Share (etalase online):** 20+ route `share*` — item, kategori, banner, blog, label, subscriber, top collection, special product/merek, service, content, info, `daftarketokoshare`. Manajemen etalase dari browser juga.

**Laporan:** ~75 route `menulap*` — rekap+detail penjualan/pembelian/retur/pesanan, laba jual + analisa detail + grafik per item, komisi sales/teknisi, kartu stok, mutasi, umur piutang/hutang, item tidak laku, serial history, stok alokasi, penjualan per kartu/e-money, point pelanggan, master data lengkap.

### 1.3 Indikator dashboard (string KPI di bundle)

- `Omzet Penjualan Per Tahun`
- **`Omzet Penjualan Pertahun Berdasarkan Cabang`** — perbandingan omzet multi-cabang di satu dashboard!
- `Penjualan Item Terbaik`, `Penjualan Terbaik 4 Bulan Terakhir`
- `Stok Fisik` / `Stok Tersedia` / `Stok Alokasi`
- `Kas Laci` + `Kas laci kosong. Apakah akan dilanjutkan?` — kas laci juga ada di web

### 1.4 Konfigurasi runtime — 169 key preferensi terpetakan

Bundle mengandung modul konfigurasi (cluster `CMP_NAMA`…) dengan 169 key. Temuan behavioral penting yang menjawab/mengubah asumsi dari analisis desktop:

**Costing & validasi stok — jawaban atas pertanyaan terbuka wave 2:**
- `METHOD_HPP` — metode HPP adalah **setting**, bukan hardcoded AVG. Varian nilai tidak terlihat static, tapi rekap laba desktop yang "semuanya AVG" mungkin karena toko memang diset AVG.
- `STOK_CEK_HABIS` + `TRS_KONFIRM_STOK_HABIS` — ada mekanisme cek stok habis dengan konfirmasi saat transaksi. Artinya **stok minus bisa ditolak atau diwarning** tergantung setting — enforcement-nya konfigurabel, bukan bawaan tetap.
- `MIN_PROFIT_JUAL` — ada pengaturan **profit minimum penjualan**! Enforcement (blokir/warning) tidak terlihat static.
- `PJKPPN_TO_HPP` — opsi PPN masuk ke HPP.

**Flag per user (permission granular):**
- `USR_APP_STSLOCKTGL` — kunci tanggal transaksi per user
- `USR_APP_AKTIFSNAP` / `USR_APP_AKTIFQRIS` — **Snap dan QRIS adalah flag terpisah** — memperkuat indikasi Midtrans Snap (wave 3) dan QRIS sebagai kanal berbeda
- `USR_APP_RESTOREDB` — restore database adalah permission per user!
- `USR_APP_OPSIEMONEY` / `OPSIKASIR`/`OPSIRAKIT` / `OPSISERVICE` — visibilitas modul per user
- `USR_LOGIN_DEP` — user terikat departemen/lokasi
- `SET_ALAMAT_LOGIN_KANTOR` — pembatasan alamat login kantor (kemungkinan pembatasan akses dari luar jaringan toko — **sangat relevan untuk visibilitas remote**: jika aktif, owner tidak bisa login dari luar!)

**Multi-cabang & infrastruktur:**
- `ID_TOKO`, `MULTI_SERVER`, `SH_SHARE`, `SH_ORDER` — arsitektur multi-toko/multi-server; online order punya toggle sendiri
- `MODE_INPUT_KASIR` — mode kasir adalah setting (jelaskan 4 mode kasir di web)
- `MODE_PEMBAYARAN`, `OPSI_PG_ECOMMERCE` — payment gateway e-commerce
- `MODE_MODUL_TERBUKA` — cocok dengan route `modulterbuka`; kemungkinan modul yang bisa beroperasi saat periode tutup/lock

**Hardware kasir:** cluster `PRT_*` — printer via IP/USB/**Bluetooth**, autocutter, cash drawer, ukuran kertas, jumlah print nota, logo nota. Web client bisa print struk langsung ke printer kasir.

**Lainnya:** `TRS_BATCHEXP` (batch/expiry), `TRS_JUAL_KONFIRM_HP` (konfirmasi penjualan via HP), integrasi **Facebook/Instagram catalog** (`FB_ACCESS_TOKEN`, `FB_CATALOG_ID`, `FB_IG_BISNIS_ID`), `FLAG_TIMBANGAN` (timbangan digital), `TIME_ZONE`, format angka/tanggal granular (`JML_DIGIT_HARGA` dll).

### 1.5 Perbandingan desktop vs web (dari static)

| Area | Desktop WPF | Web POS |
|---|---|---|
| Kasir | klasik+pending (toko), mode lain ada | **4 mode** eksplisit (`kasirad` + mode2/3/4) |
| Retur flex | ada | ada (`returjualflex`, `returbeliflex`) |
| Laporan | rekap/detail/grafik per modul | ~75 route laporan — setara/lebih lengkap |
| Akuntansi | hampir tak terlihat di evidence desktop (1 layar jurnal jujur) | **penuh**: jurnal, buku besar, neraca 3 varian, laba rugi + YTD, aset+penyusutan, tutup buku tahunan |
| Service order | ada (tersembunyi) | ada + **`dashboardservice`** khusus |
| Marketplace | tidak terlihat | **pesanan marketplace + pengaturan + item versi mp** |
| PPOB | tidak terlihat | **ada** (`pengaturanppob` + callback URL) |
| Log aktivitas | tidak terlihat | **ada** (`logaktivitas`) |
| Backup/restore | tidak terlihat di evidence | **ada di browser** (`listbackup`, `restorebackup`) |
| Verifikasi pelanggan | tidak terlihat | ada (`listpelverifikasi`) |
| Price checker | tidak terlihat | ada (`terminalharga`) |
| Ketoko Share | 22 layar di desktop | ada juga di web (20+ route `share*`) |

Implikasi: web POS dalam beberapa hal **lebih lengkap** dari yang berhasil dipetakan di desktop (akuntansi penuh, marketplace, PPOB, log aktivitas). Dua kemungkinan: (a) desktop memang punya tapi tersembunyi di balik encrypted resources/permission, atau (b) fitur-fitur itu cloud-only. Ini pertanyaan terbuka penting.

---

## Bagian 2 — Penilaian Visibilitas Remote (evidence static)

Ini jawaban sementara untuk pain owner "tidak bisa mantau dari jauh", berdasar evidence static. Verifikasi live menyusul.

**Evidence bahwa visibilitas remote adalah fitur inti produk:**

1. **Halaman login sendiri memasarkannya**: "Analitik & Laporan Keuangan **Real-time**", "Integrasi Omnichannel & **Multi-Cabang**", "cloud ERP" — [login-form.png](../ui-reference/web-pos/login-form.png).
2. **Arsitektur cloud-native**: data di cloud vendor + **Firebase Realtime Database** — client manapun (desktop/web/mobile) adalah view ke data yang sama. Realtime sync adalah bawaan arsitektur, bukan fitur tambahan.
3. **Dashboard multi-cabang**: string `Omzet Penjualan Pertahun Berdasarkan Cabang` — perbandingan omzet antar cabang dalam satu dashboard. Plus `Omzet Penjualan Per Tahun`, `Penjualan Item Terbaik`, `Penjualan Terbaik 4 Bulan Terakhir`, stok fisik/tersedia/alokasi.
4. **~75 route laporan** — seluruh laporan desktop (penjualan, laba, stok, piutang/hutang umur + jatuh tempo, kas, komisi, item tidak laku, mutasi) bisa dibuka dari browser di mana saja.
5. **`logaktivitas`** — audit trail aktivitas user terlihat remote.
6. **`paymentgateway`/`infopayment`** — status pembayaran online terlihat remote.
7. **Ketoko Shop mobile** (Play Store/App Store, wave 3) — kemungkinan client ketiga ke data yang sama.

**Satu-satunya penjaga potensial: `SET_ALAMAT_LOGIN_KANTOR`.** Jika setting ini membatasi login hanya dari jaringan/alamat toko, visibilitas remote secara fitur terkunci oleh konfigurasi, bukan oleh ketiadaan kapabilitas. Ini harus diverifikasi live — pertanyaan terbuka nomor satu untuk sesi berikutnya.

**Hipotesis untuk pain owner:** kapabilitas monitoring remote kemungkinan besar **sudah ada dan aktif** di langganan toko — yang hilang adalah (a) pengetahuan bahwa web client ini ada dan bisa dipakai owner sendiri, (b) akun user khusus owner dengan hak akses laporan, atau (c) setting `SET_ALAMAT_LOGIN_KANTOR` perlu disesuaikan. Verifikasi live akan memastikan yang mana.

## Bagian 3 — Status eksplorasi live

**TERBLOKIR menunggu kredensial.** Dua permintaan `request_secret` (3 field: ID Perusahaan, User ID, Password — sesuai form login aktual) diajukan 2026-12-02 dan keduanya kedaluwarsa tanpa respons; transport long-poll bridge hanya bertahan ~5 menit per sesi tunggu.

**Untuk melanjutkan** (sesi berikutnya):
1. Owner mengisi prompt `request_secret` saat sesi agen aktif menunggu (jendela ~5 menit), atau menyampaikan lewat jalur yang disepakati.
2. Rute eksplorasi terencana (read-only, tanpa satu klik mutasi):
   - `/home` — dashboard: KPI apa yang live, apakah multi-cabang terlihat, seberapa realtime
   - struktur menu sidebar aktual (permission-driven, tidak bisa diekstrak static)
   - `/menulaporan` + satu laporan penjualan — filter/granularitas/kecepatan
   - `/logaktivitas` — apa yang tercatat, apakah cukup untuk investigasi fraud
   - `/kasirlist` — list transaksi kasir (aman, read-only) — jangan pernah buka `kasirad*`
   - `/listitem` + `/kartustok` — visibilitas stok remote
   - verifikasi `SET_ALAMAT_LOGIN_KANTOR` aktif atau tidak (faktanya sederhana: bisakah login dari luar toko sama sekali)
3. Screenshot ke `docs/discovery/ui-reference/web-pos/`; jika password/data sensitif tampil di capture, screenshot dibuang.

## Pertanyaan terbuka (gabungan)

1. Apakah login dari luar jaringan toko dimungkinkan (`SET_ALAMAT_LOGIN_KANTOR`)? — penentu utama visibilitas remote.
2. Apakah akuntansi penuh/marketplace/PPOB/log-aktivitas juga ada di desktop (tersembunyi/permission) atau cloud-only?
3. Nilai-nilai `METHOD_HPP` yang tersedia dan apa yang dipakai toko.
4. Enforcement `MIN_PROFIT_JUAL` dan `STOK_CEK_HABIS` — blokir atau warning.
5. Apa yang disync Firebase realtime — data transaksi, notifikasi, atau status saja.
6. Empat mode kasir web vs klasik+pending di desktop toko — mapping dan perbedaan persisnya.
7. `modulterbuka`/`MODE_MODUL_TERBUKA` — modul apa yang tetap beroperasi saat periode terkunci.
8. Apakah user permission (`aksesuser`/`aksesuserkelompok`) bisa membuat akun view-only untuk owner — relevan untuk pemakaian monitoring sehari-hari.

## Temuan paling mengejutkan (sementara, static)

1. **Web POS bukan companion — ini sistem penuh** (300+ route): akuntansi lengkap (neraca, laba-rugi YTD, penyusutan aset, tutup buku) yang di desktop hampir tak terlihat, marketplace, PPOB, price checker, backup/restore dari browser.
2. **Pain "tidak bisa mantau remote" kemungkinan bukan karena fitur tidak ada** — vendor memasarkan "Analitik & Laporan Keuangan Real-time" tepat di halaman login produk yang sudah dilanggan toko.
3. **`METHOD_HPP`, `STOK_CEK_HABIS`, `MIN_PROFIT_JUAL` semuanya setting konfigurabel** — banyak "keterbatasan" yang terlihat di desktop toko mungkin pilihan konfigurasi, bukan batas produk.
4. **Snap dan QRIS flag terpisah** (`USR_APP_AKTIFSNAP`/`USR_APP_AKTIFQRIS`) — dua kanal payment gateway berbeda, memperkuat indikasi Midtrans Snap.
5. **Integrasi Facebook/Instagram catalog + timbangan digital + printer Bluetooth** ada di permukaan konfigurasi web client.
