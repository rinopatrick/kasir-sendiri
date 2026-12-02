# Migrasi Data Keluar dari Ketoko — Jalur Ekspor/Impor

**Tanggal:** 2026-12-02
**Evidence:** template Excel fisik di install dir desktop (`Contoh/*.xlsx`), bundle web POS + chunk lazy-load spesifik (eksporcsv/import/backup/user — diunduh dari `pos.ketoko.co.id`, plaintext), binary desktop v2.3.0.0
**Metode:** static-only. Pertanyaan inti: saat toko pindah ke KasirSendiri, data apa yang bisa diekstrak, lewat apa, format apa — dan apa yang HILANG.

---

## Bagian 1 — Jalur IMPORT yang disediakan sistem (cermin schema data)

Sistem menyediakan import massal ber-template Excel. Template fisik ada di install dir (`Contoh/`) dan juga bisa diunduh publik dari `https://ketoko.co.id/extras/*.xlsx` — kedua fakta ini memudahkan persiapan migrasi dua arah.

### 1.1 Inventaris template (13 file, semua terbaca)

**Item — 6 varian template mengungkap kedalaman model harga:**

| Template | Kolom | Yang terungkap |
|---|---|---|
| `item_satu_harga.xlsx` | 24 | jalur sederhana: kode/barcode/nama/jenis/merek/satuan/HPP/harga jual/stok awal/stok min/tipe item/serial/rak/gudang/supplier/poin/komisi/konsinyasi/SKU/pajak |
| `berdasarkan_satuan.xlsx` | 49 | **4 satuan berjenjang** per item, masing-masing: barcode, konversi, HPP, harga jual, poin, komisi sales sendiri + SKU per satuan |
| `item_jumlah.xlsx` | **77** | **qty-break pricing**: 4 tingkat "jumlah sampai → harga" per satuan × 4 satuan — diskon bertingkat berdasar kuantitas |
| `item_level.xlsx` | 69 | **6 level harga jual** per satuan × 4 satuan — harga berbeda per level pelanggan |
| `item_varian_jumlah.xlsx` | 33 | varian = **UKURAN + WARNA saja** (dua dimensi tetap), qty-break per varian |
| `item_varian_level.xlsx` | 31 | varian + 6 level harga |

Semua template item berbagi: `MENGGUNAKAN SERIAL` (flag serial number), `KONSINYASI` (flag konsinyasi), `JENIS PAJAK`/`SISTEM PAJAK`, `KODE REF BRG JASA` + `OPSI BRG JASA` (distingsi barang/jasa — menjawab sebagian pertanyaan jasa wave 3), `KODE GUDANG-KANTOR` (multi-gudang), `TIPE ITEM`.

**Master lain:**

- `pelanggan.xlsx` (34 kolom): identitas lengkap + `WILAYAH`/`SUB WILAYAH`/`GRUP PEL.`/`KODE SALES`/`TIPE POTONGAN`, pajak: `SET PAJAK`/`OPSI`/`JENIS`/`NILAI`, dan **kepatuhan pajak Indonesia penuh**: `NPWP`, `NIK`, `NITKU`, `PASPOR`, `ID DOKUMEN LAIN`, `NAMA NPWP`, `ALAMAT NPWP` — siap e-Faktur.
- `supplier.xlsx` (19 kolom): serupa minus sales/wilayah.
- `sales.xlsx` (19 kolom): + `SISTEM KOMISI`/`PIL KOMISI`/`PERSENTASE`/`NOMINAL` — skema komisi per sales.
- `saldoawal.xlsx` (7 kolom): stok awal per item+gudang+satuan+ukuran+warna+harga — **opening stock dengan harga perolehan**.
- `saldoawalpiutang.xlsx` (6 kolom): `KODE PELANGGAN | NO TRS PENJUALAN | TANGGAL | TANGGAL JT | SISA | TIPE` — piutang pembuka per referensi faktur asli.
- `saldoawalhutang.xlsx` (6 kolom): serupa untuk supplier.
- `opname.xlsx` (5 kolom): `KODE ITEM | KODE GUDANG | UKURAN | WARNA | JUMLAH FISIK SATUAN DASAR` — count fisik, varian wajib diekspansi per kombinasi.

### 1.2 Aturan import (dari chunk lazy-load web)

- **Batas keras 1000 baris per file import** — "Maaf, maksimum total data yang bisa di import adalah 1000". Migrasi data besar harus dipecah batch.
- Marker `**new` — konvensi penanda record baru (terlihat di import saldo awal hutang/piutang untuk akun perkiraan).
- Validasi file-dipilih dan feedback "Import data berhasil" / "GAGAL Import data, Pesan Error : …".
- Import berjalan server-side (file diupload, diproses di cloud).
- `importdatapenjualan` — **import transaksi penjualan historis** dengan struktur lengkap: tanggal, pelanggan, 4 kode sales, kode kantor, PPN, potongan faktur, pembayaran split (tunai/kredit/deposit), baris item (qty/satuan/harga/potongan/pajak include-exclude). Artinya migrasi histori transaksi SECARA TEORI bisa masuk — tetapi ini jalur import, bukan ekspor.
- Ada juga (dari peta route wave 4): `importbyrhutang`/`importbyrpiutang` (import pembayaran!), `importdatasales/pelanggan/supplier`, `imdatasheet`, `imsapoin` (import saldo poin!).

---

## Bagian 2 — Jalur EKSPOR keluar (yang tersedia untuk migrasi)

### 2.1 `eksporcsv` — ekspor e-Faktur pajak (satu-satunya ekspor data terstruktur native)

Dari chunk 219 (EksporCSVModule): judul layar **"Ekspor CSV/XML Faktur Pajak Keluaran"**, dengan pilihan `TrxCode`, `GoodServiceOpt` (opsi barang/jasa), dan format (`retail` terlihat sebagai salah satu nilai). Ini adalah ekspor kepatuhan pajak Indonesia (CSV/XML untuk aplikasi e-Faktur DJP) — **hanya mencakup faktur penjualan kena pajak**, periode tertentu, dengan schema pajak — bukan ekspor data umum. Route ini tidak punya `nameaccess` (lihat dokumen permission) — tanpa gerbang hak akses eksplisit di route.

**Nilai migrasi:** terbatas namun nyata — daftar faktur penjualan historis dengan detail pajak bisa keluar dalam CSV/XML terstruktur. Tapi hanya subset penjualan (yang berfaktur pajak), tanpa stok/harga/item-master.

### 2.2 Laporan — jalur ekstraksi visual, bukan data

- **Web POS: tidak ada ekspor grid.** Nol konfigurasi `exportDataGrid`/`onExporting`/export-excel di bundle — laporan web adalah view-only di layar (plus print/PDF lewat alur server `filerep`/`modsql`). FileSaver ada di vendor bundle tapi tidak terbukti dipakai untuk ekspor data grid.
- **Desktop: infrastruktur ekspor ada.** Binary mengandung `ExportToXlsx`, `ExportTypeCsvFile`, `ExportTypeExcelFile`, `ExportTypePdfFile` — kemampuan ekspor grid/report DevExpress. **Jalur ekstraksi paling realistis untuk master data: buka tiap layar list/laporan di desktop → ekspor Excel per modul.** Kualitas hasil mengikuti kolom grid yang tampil, belum tentu selengkap schema import (mis. harga level/qty-break belum tentu tampil di grid standar — pertanyaan terbuka).

### 2.3 Backup/restore — bukan jalur migrasi

Dari chunk 352 (ListBackupModule): list backup berupa snapshot bertanggal dengan tombol **"Restore Data"** — backup cloud vendor yang hanya bisa di-restore ke sistem Ketoko itu sendiri. Tidak ada unduhan file backup, tidak ada format portabel. Restore digerbang flag `USR_APP_RESTOREDB` di client (meski route tidak punya `nameaccess`). **Backup tidak berguna untuk migrasi keluar** — ketergantungan vendor by design.

### 2.4 Jalur parsial lain

- Struk/nota PDF per transaksi via WhatsApp (`SendBuktiPDFWA`) — manual per dokumen, tidak massal.
- `datasheet`/`imdatasheet` — datasheet item; seberapa lengkap ekspornya belum terpetakan (pertanyaan terbuka).
- Kartu stok/laporan detail bisa di-print — ekstraksi semi-manual.

## Bagian 3 — Matriks kelengkapan data untuk cutover

| Data | Bisa keluar? | Jalur terbaik | Catatan kualitas |
|---|---|---|---|
| Master item (kode/nama/jenis/merek/satuan) | **ya, parsial** | ekspor grid desktop / laporan master item | kolom grid belum tentu lengkap |
| Harga level (6 tingkat) + qty-break (4×4) | **risiko tinggi** | laporan master item full (`menulapmasteritemfull`!) | ada route laporan khusus full — perlu verifikasi kelengkapan kolom |
| Stok terkini per gudang | ya | laporan stok/alokasi | angka saat cutover — time-sensitive |
| HPP/metode costing historis | parsial | laporan kartu stok | riwayat pergerakan bisa direkonstruksi kasar |
| Pelanggan + limit kredit | ya-parsial | ekspor grid/laporan master pelanggan | field NPWP/dokumen pajak mungkin tidak semua tampil di grid |
| Supplier | ya-parsial | idem |
| **Piutang berjalan (sisa per faktur)** | **ya** | laporan piutang (`menulappiutangbukutrs`/umur) — lalu masuk KasirSendiri lewat padanan `saldoawalpiutang` | jalur resmi ini sudah disiapkan sistem — polanya sama |
| Hutang berjalan | ya | idem `saldoawalhutang` |
| Deposit pelanggan/supplier | ya-parsial | laporan deposit |
| Histori transaksi penjualan | **risiko tinggi** | e-Faktur CSV (hanya yang kena pajak) + laporan penjualan detail (semi-visual) | tidak ada ekspor massal terstruktur — **kehilangan terbesar** |
| Histori pembelian | risiko tinggi | laporan saja |
| Serial number terdaftar | risiko tinggi | laporan serial (`menulapitemserial`/history) |
| Piutang poin pelanggan | parsial | `imsapoin` adalah jalur masuk; keluar lewat laporan point |
| Akuntansi (COA, jurnal, saldo) | parsial | laporan akuntansi; saldo awal masuk lewat `saldoawalperkiraan` |
| Template/design laporan custom | **hilang** | tidak ada ekspor |
| Konfigurasi/setting toko | hilang | tidak ada ekspor — dokumentasi manual |
| User + permission | hilang | tidak ada ekspor — petakan ulang manual |

**Kesimpulan cutover:** master data + saldo pembuka (stok/piutang/hutang/deposit) bisa dimigrasikan dengan kualitas baik lewat kombinasi ekspor grid desktop + laporan, mengikuti schema template import yang sudah terpetakan lengkap. **Histori transaksi adalah kerugian terbesar** — tidak ada jalur ekspor massal terstruktur; keputusan yang harus diambil owner: (a) terima kehilangan histori detail, arsipkan laporan PDF sebagai referensi read-only; (b) ekstraksi semi-manual dari laporan detail per periode; atau (c) minta ekspor data langsung ke vendor (di luar jalur produk — pertanyaan terbuka apakah vendor melayani).

## Bagian 4 — Rekomendasi untuk KasirSendiri

1. **Bangun import yang schema-compatible dengan template Ketoko.** 13 template sudah terpetakan lengkap di dokumen ini — jika KasirSendiri menerima format kolom yang sama (atau menyediakan mapper), proses migrasi toko menjadi: ekspor/salin data ke bentuk template → import. Bonus: template Ketoko sudah familier untuk owner.
2. **Ekspor data umum adalah diferensiasi.** Ketoko hampir tidak punya ekspor data keluar (lock-in by design). KasirSendiri yang menyediakan ekspor CSV/JSON lengkap kapan pun menjawab ketakutan lock-in — selling point nyata untuk owner yang baru saja merasakan sakitnya.
3. **Batas 1000 baris/batch Ketoko** jadi patokan minimal — impor KasirSendiri harus menangani batch besar dengan chunking otomatis.
4. **Siapkan tool ekstraksi pendamping** untuk fase cutover toko ini: script yang membaca hasil ekspor grid/laporan Ketoko (Excel) dan mengonversi ke schema import KasirSendiri — termasuk pemecahan >1000 baris dan ekspansi varian UKURAN×WARNA.

## Pertanyaan terbuka

1. Apakah `menulapmasteritemfull` menampilkan seluruh kolom harga level/qty-break/SKU — penentu kualitas ekstraksi harga kompleks.
2. Apakah ekspor grid desktop tersedia di semua layar list atau hanya sebagian (perlu runtime check satu layar).
3. Kolom exact CSV/XML e-Faktur — schema publik DJP, tapi perlu sampel nyata untuk verifikasi kelengkapan referensi faktur.
4. Apakah `datasheet` adalah ekspor/impor item format penuh vendor — berpotensi jalur terlengkap, belum terpetakan.
5. Apakah vendor melayani permintaan ekspor data manual (di luar produk).
6. Format exact backup cloud (murni informatif — tidak untuk migrasi).

## Temuan paling mengejutkan

1. **Asimetri sengaja: import melimpah, ekspor nyaris nihil.** 13+ layar import dengan template rapi versus satu-satunya ekspor terstruktur yang berupa kepatuhan pajak (e-Faktur). Lock-in vendor bukan efek samping — ini desain.
2. **Template import adalah Rosetta Stone migrasi** — tersedia publik tanpa login di `ketoko.co.id/extras/*.xlsx`, lengkap dengan 6 level harga, qty-break 4×4 per satuan, dan distingsi barang/jasa. Model data terdalam Ketoko terbaca dari template impornya sendiri.
3. **Batas 1000 baris per import** — constraint konkret yang memengaruhi desain cutover.
4. **Backup cloud tidak bisa diunduh** — restore-only, terkunci ke sistem vendor; bukan jalur migrasi dan bukan jaminan portabilitas data.
5. **Histori transaksi adalah data paling rentan hilang** dalam migrasi — justru data yang paling dibutuhkan untuk analisa. Owner harus membuat keputusan eksplisit soal ini sebelum cutover.
