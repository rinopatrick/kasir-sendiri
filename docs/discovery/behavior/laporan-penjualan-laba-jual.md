# Behavioral teardown — Laporan Penjualan dan Laba Jual

Status evidence: **static behavioral evidence kuat; observasi runtime terbatas sudah ada dari eksplorasi produksi 30 Nov**. Sumber utama: resource WPF/BAML `view/report/laporanakutansi/laplabajual.baml`, `lapanalisalabajualdetail.baml`, `lapgrafiklabajual.baml`, `view/report/laporanpenjualan/lapdaftarpenjualan.baml`, `lapjualperitem.baml`, serta metadata managed yang diinspeksi lewat REA. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: ini dokumentasi perilaku referensi, bukan spesifikasi implementasi dan bukan salinan kode. Formula laba exact tidak terlihat sebagai SQL/string plaintext karena literal aplikasi terobfuscasi/terenkripsi; yang bisa dibuktikan static adalah input, binding, kolom output, dan shape alur. Observasi runtime yang dikutip berasal dari evidence eksplorasi Patrick yang sudah tercatat di discovery round 2, bukan capture baru pada sesi ini.

## Inventory layar

### 1. Laba Jual AVG — `laplabajual`

Layar ini adalah **filter report**, bukan grid hasil. Kontrol yang terlihat:

- `Periode` — dua `DateEdit`, binding `TanggalDari` dan `TanggalSampai`, mask `dd/MM/yyyy HH:mm:ss`.
- `No Transaksi` — range `NoTrsDari`/`NoTrsSampai`; masing-masing text edit + tombol lookup.
- `Pelanggan` — range `PelangganDari`/`PelangganSampai`; masing-masing text edit + tombol lookup.
- `Sales 1` — range `SalesDari`/`SalesSampai`; masing-masing text edit + tombol lookup.
- `Wilayah` — combo `Wilayah`, item source `WilayahSource`, display `Name`, value `ID`, tidak text-editable.
- `Sub Wilayah` — combo `SubWilayah`, item source `SubWilayahSource`, display `Name`, value `ID`, tidak text-editable.
- `Gudang` — combo `Kantor`, item source `KantorSource`, display `Name`, value `ID`, tidak text-editable.
- `User` — combo `User`, item source `UserSource`, display/value `ID`, tidak text-editable.

Tidak ada kontrol item, merek, jenis, ataupun grid hasil di resource ini. Output tampaknya report rekap yang dirender ke report viewer, bukan tabel drillable di layar filter.

### 2. Analisa Laba Jual Detail AVG — `lapanalisalabajualdetail`

Filter:

- `Periode` — `TglDari`/`TglSampai`, datetime `dd/MM/yyyy HH:mm:ss`.
- `No Transaksi` — satu input `NoTransaksi` (bukan range pada layar ini).
- `Kode Item` — satu input `KodeItem` + tombol lookup.
- Tombol `Proses`.

Grid hasil:

- `NoTransaksi` — width 150.
- `Tanggal` — width 150.
- `KodeItem` — width 100.
- `NamaItem` — width 250.
- `Hpp Dasar (AVG)` — field `Pokok`, numeric mask harga.
- `Pajak Keluaran (Include)` — field `Tax`, numeric mask harga.
- `Total` — field `Total`, numeric mask harga.
- `Laba Kotor` — field `Laba`, numeric mask harga.
- `Proc. Laba (%)` — field `Nil`, numeric mask harga.
- `GPM (Gross Profit Margin) (%)` — field `DprocGpm`, numeric mask harga.

Footer:

- paging `Prev`/`Next` dan label `PageInfo`.
- tombol `Cetak` dan `Tutup`.

Grid read-only; `AllowEditing=False`, navigation per row. Filtering kolom, sorting, dan moving semuanya dimatikan per kolom. Jadi grid adalah detail presentasi/paging, bukan analisis interaktif.

### 3. Grafik Laba Jual per Item AVG — `lapgrafiklabajual`

Filter:

- `Tanggal` — `TanggalDari`/`TanggalSampai`, datetime.
- `Merek` — combo `Merek`, source `MerekSource`, display `Name`, value `ID`, text-editable.
- `Jenis` — combo `Jenis`, source `JenisSource`, display `Name`, value `ID`, text-editable.
- `Sub Jenis` — combo `SubJenis`, source `SubJenisSource`, display `Name`, value `ID`, tidak text-editable.
- `Jumlah` — `SpinEdit` integer mask `f0`, binding `Jumlah`.

Tidak ada grid detail pada resource ini. Evidence runtime sebelumnya menunjukkan output berbentuk grafik/teks top-N, default sekitar 10 item.

### 4. Laporan penjualan umum — `lapdaftarpenjualan`

Filter utama:

- tanggal range,
- no transaksi range + lookup,
- pelanggan range + lookup,
- grup sales terpisah (`Sales 1`, `Sales 2`, `Sales 3`) masing-masing range,
- gudang combo,
- jenis/sub-jenis/merek combo,
- checkbox tipe item: `Barang`, `Jasa`, `Rakitan Proses`, `Rakitan Non Proses`, `Non Inventory`, `Varian`,
- `Urut Berdasar` combo dan toggle arah urutan.

Ini laporan transaksi penjualan, bukan laba per item; tidak ada kolom HPP/laba di resource filter.

### 5. Laporan penjualan per item — `lapjualperitem`

Filter mencakup range item + lookup, tanggal, pelanggan, sales, gudang, jenis/sub-jenis/merek, tipe item, dan urutan. Laporan ini menjawab penjualan per item, tetapi resource tidak menunjukkan HPP/laba — ia bukan pengganti analisa laba per item.

## Alur kerja yang terlihat

### Laba Jual AVG (rekap)

1. User membuka report filter Laba Jual.
2. User memilih periode dan opsional mempersempit no transaksi, pelanggan, sales, wilayah/sub-wilayah, gudang, atau user.
3. Sistem merakit parameter report dan menampilkan/mencetak rekap laba.
4. Drill per item tidak tersedia dari filter ini; input item bahkan tidak ada.

### Analisa Laba Jual Detail AVG

1. User memilih periode dan opsional mengisi satu no transaksi dan/atau satu kode item.
2. User menekan `Proses`.
3. Sistem mengisi grid per baris transaksi dengan HPP AVG, pajak include, total, laba kotor, dan dua rasio persen.
4. User memakai `Prev`/`Next` untuk berpindah halaman data.
5. User dapat `Cetak` atau menutup layar.
6. User tidak dapat sorting/filtering/grouping dari grid karena seluruh interaksi kolom dimatikan.

### Grafik Laba Jual per Item AVG

1. User memilih tanggal, merek/jenis/sub-jenis, dan jumlah item top-N.
2. Sistem menampilkan grafik/teks peringkat laba per item.
3. Tidak terlihat jalur drill ke semua baris transaksi atau tabel lengkap yang sortable.

## Perhitungan yang bisa dan tidak bisa dibuktikan

Yang terbukti dari UI:

- Satuan analisis detail adalah **baris transaksi**, bukan agregasi item.
- HPP yang dipakai berlabel eksplisit **AVG** / modal rata-rata (`Hpp Dasar (AVG)`), bukan FIFO.
- Output laba punya tiga bentuk angka: nominal `Laba Kotor`, `Proc. Laba (%)`, dan `GPM (%)`.
- Ada kolom `Pajak Keluaran (Include)`, sehingga pajak include merupakan komponen tersendiri dalam penjelasan baris.
- Item jasa dapat memiliki HPP nol dalam data riil; observasi runtime mencatat jasa print dengan HPP=0, sehingga seluruh penjualan terlihat sebagai margin.

Yang **belum** terbukti static:

- rumus nominal exact, misalnya apakah `Laba` selalu `Total - Tax - (qty * Pokok)` atau ada pembulatan/potongan tambahan,
- perbedaan exact `Proc. Laba` vs `GPM` — kemungkinan denominator berbeda (modal vs penjualan), tetapi belum boleh dianggap final,
- apakah retur penjualan dimasukkan sebagai baris negatif dalam analisa laba,
- bagaimana rakitan/proses, biaya lain, pembulatan, dan potongan faktur dialokasikan,
- kapan `Pokok` disnapshot pada transaksi vs dihitung ulang saat laporan dijalankan.

## Observasi runtime yang sudah tercatat

Eksplorasi produksi 30 Nov menemukan tiga varian Laba Jual, semuanya AVG:

1. **Laba Jual AVG** — rekap total/harian/per bulan, bukan per item; filter bahkan tidak punya item.
2. **Analisa Laba Jual Detail AVG** — berjalan, tetapi barisnya per transaction-line. Satu bulan menjadi sekitar 270 halaman; tidak ada agregasi per item.
3. **Grafik Laba Jual per Item AVG** — top-N (default 10), berbentuk grafik/teks, filter merek/jenis.

Konsekuensi penting: data laba ada, tetapi terfragmentasi. Detail terlalu granular; rekap terlalu agregat; grafik terlalu dangkal. Pertanyaan pemilik "item X total laba bulan ini, sortable dan lengkap" jatuh di antara ketiganya.

## Validasi dan batasan yang terlihat static

- Filter lookup tidak free-form sepenuhnya: pelanggan/sales/no transaksi memakai tombol lookup; wilayah, gudang, dan user adalah combo non-text-editable.
- Datetime filter memakai mask tanggal-jam, jadi report granularity mendukung jam walau output rekap menyebut harian/bulanan.
- Pada detail, grid tidak editable, sortable, filterable, atau movable; analisis interaktif efektif tidak disediakan.
- Detail memakai paging eksplisit, menandakan volume data besar.
- `Jumlah` pada grafik integer non-decimal; batas minimum/maksimum exact tidak terlihat static.

## Pertanyaan terbuka

- Formula nominal `Laba`, `Proc. Laba`, dan `GPM` exact, termasuk pajak include, pembulatan, potongan baris/faktur, dan biaya lain.
- Apakah HPP AVG diambil dari nilai historis saat transaksi atau moving-average saat report diproses.
- Perlakuan retur, service-order, rakitan, non-inventory, dan PPOB.
- Apakah pajak include dikeluarkan dari revenue sebelum laba atau hanya ditampilkan sebagai kolom referensi.
- Apakah ada permission khusus untuk melihat HPP/laba, dan apakah kolom bisa disembunyikan per user.
- Apakah report rekap punya drilldown pada level tanggal/bulan di output report viewer, atau benar-benar aggregate-only.
- Apakah export Excel/CSV tersedia dan mempertahankan seluruh baris detail.
- Bagaimana akurasi laba berubah setelah koreksi nilai persediaan atau edit harga beli historis.

## Runtime capture

Tidak ada capture runtime baru pada sesi ini; modul ini mengandalkan observasi produksi 30 Nov yang sudah tercatat di `docs/discovery/teardown-round2.md` plus evidence static BAML/managed. App produksi tidak dijalankan ulang dari sesi riset ini.

## Kesenjangan yang relevan untuk KasirSendiri

Jawaban yang dibutuhkan pemilik bukan "detail semua baris" dan bukan "top-10 chart", melainkan **laporan laba per item per periode yang teragregasi, lengkap, sortable, dan bisa drill ke transaction-lines pendukungnya**. Evidence ini membenarkan desain tersebut tanpa menyalin implementasi Ketoko.
