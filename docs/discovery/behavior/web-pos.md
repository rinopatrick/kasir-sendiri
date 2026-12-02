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

---

*(Bagian 2 dst. menyusul — eksplorasi live read-only setelah kredensial tersedia.)*
