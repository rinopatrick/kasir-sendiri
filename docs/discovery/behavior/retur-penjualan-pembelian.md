# Behavioral teardown — Retur Penjualan dan Retur Pembelian

Status evidence: **static behavioral evidence kuat dari BAML; belum ada capture runtime baru**. Sumber utama: resource WPF/BAML `view/penjualan/returjual/returjualae.baml`, `returjualflexae.baml`, `returjuallist.baml`, `view/pembelian/returpembelian/returbeliae.baml`, `returbeliflexae.baml`, `returbelilist.baml`, plus metadata managed via REA. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: dokumentasi perilaku referensi, bukan spesifikasi implementasi. Validasi exact (pesan error, batas qty, permission per user) tidak terlihat static karena string terenkripsi; yang terbukti adalah struktur layar, editability kolom, dan jejak audit yang terekam di grid list.

## Inventory layar

### 1. Entry Retur Penjualan — `returjualae` (mode standar)

Header:

- `No Transaksi` — text edit binding `ReturJualHeader.NoTransaksi`.
- `Tanggal` — datetime `dd/MM/yyyy HH:mm:ss`, **read-only** (diisi sistem).
- `Pelanggan` — `KodeSupel` text edit + tombol lookup; ada text read-only `SupelInfo` menampilkan info pelanggan.
- `Masuk Ke` — combo `KantorDari` (gudang/dept tujuan barang retur masuk kembali), non-text-editable.
- `Sales` — `KodeSales` **read-only**, dengan dua tombol: `butSetSales` (icon edit) dan `butSales` (icon lookup).
- `PPN` — combo pajak dari `PajakSource`, non-text-editable.

Grid detail (`ReturJualDetail`), new-item-row di bottom:

| Kolom | Field | Editable | Catatan |
|---|---|---|---|
| NoBaris | `NoBaris` | tidak | nomor baris |
| Tipe | `Tipe` | tidak | tipe item |
| No Transaksi | `NoTrsRetur` | tidak | **referensi ke transaksi jual asal** |
| KodeItem | `KodeItem` | ya (Tag=2) | input item |
| DetInfo | `DetInfo` | ya | info detail/varian |
| Merek | `Merek` | tidak | |
| JmlJual | `JmlJual` | tidak | **qty yang dijual pada transaksi asal** — jangkar validasi |
| SatuanJual | `SatuanJual` | tidak | satuan pada transaksi asal |
| Jumlah | `Jumlah` | **ya** | qty yang diretur, mask digitJumlah |
| Satuan | `Satuan` | ya | satuan retur |
| Harga | `Harga` | tidak | harga asal, mask digitHarga |
| Pot. | `Potongan` | tidak | potongan asal |
| Total | `Total` | tidak | hasil kalkulasi |
| Tax | `Pajak` | **ya** (ReadOnly=True tapi AllowEditing=true — kontradiktif, kemungkinan edit lewat mekanisme khusus) | |
| Tgl Exp | `TglExpDt` | ya | tanggal kedaluwarsa batch |
| KodeProd | `KodeProd` | ya | kode produksi/batch |

Ada juga grid gambar (`GambarDetail`, collapsed lebar `0*` — panel gambar item yang bisa direntangkan) dan tombol `Detail Rakitan` yang **disabled** secara default (aktif hanya untuk item rakitan, inferensi).

Footer/tab Rincian:

- `Keterangan` text edit.
- `Sub Total`, `Potongan`, `Pajak` (dengan tombol `PrPajak` menampilkan persen pajak), `Biaya Lain` — masing-masing dengan tombol ber-icon.
- `Total Akhir`.
- **`Deposit`**, **`Tunai/DP`**, **`Pot Piutang`** — tiga kanal settlement uang retur.

Tombol aksi: `Tambah`, `Simpan`, `Batal`, `Hapus` (collapsed di mode entry — hapus dilakukan dari list), `Cetak`, `Tutup`, plus `Hapus Detail` untuk baris grid.

### 2. Entry Retur Penjualan — `returjualflexae` (mode flex)

Diff dari mode standar:

- **Menambah kolom `NamaItem`** (read-only).
- **Menghilangkan kolom `JmlJual` dan `SatuanJual`** — tidak ada lagi referensi qty terjual asal di grid.
- `Harga` menjadi **editable** (di standar read-only).
- `Potongan` menjadi **editable** (di standar read-only).
- Menambah tombol **`Potong Piutang`** (`ButPot`, lebar 200) di baris aksi bawah.

Interpretasi behavioral: mode flex adalah retur bebas yang tidak terikat ketat pada transaksi asal — harga dan potongan boleh diubah, dan pelunasan piutang dipromosikan jadi tombol eksplisit. Mode standar mengunci harga/potongan ke nilai transaksi asal.

### 3. List Retur Penjualan — `returjuallist`

Filter: `Kata Kunci` + tombol cari/clear, `Dept/Gudang` combo, `Periode` dari/sampai, `Urut Berdasar` combo, dan satu `ToggleSwitch` (fungsi tidak terlabeli static — kemungkinan arah urutan atau filter status).

Kolom grid (read-only, tidak sortable/filterable/movable):

- `NoTransaksi`, `Tanggal` (formatted), `Kode Pelanggan` (`KodeSupel`), `Nama`, `Keterangan`, **`Mode Retur` (`ModeRetur`)**, `TotalAkhir` (mask harga), `PPN`, **`User Buat` (`User1`)**, **`User Edit` (`User2`)**.

Aksi: context menu Edit/Hapus/Tambah; tombol `Tambah`, `Edit`, `Hapus`, **`Pilih Item`**, `Tutup`; paging Prev/Next + `PageInfo`.

Fakta penting: kolom `ModeRetur` membuktikan dua mode (standar vs flex) hidup dalam satu list dan tercatat per transaksi. `User1`/`User2` memisahkan pembuat dan pengeditor — jejak audit dua-user ada di permukaan UI.

### 4. Entry Retur Pembelian — `returbeliae`

Hampir simetris dengan retur jual, perbedaan:

- `Supplier` (`KodeSupel`) + lookup; **tidak ada field Sales**.
- `Dari` — combo `KantorTujuan` (gudang asal barang keluar).
- `Pajak` combo.
- Grid: `NamaItem` read-only selalu ada; `Jml Beli` (`JmlBeli`) dan `Sat Beli` (`SatuanBeli`) read-only sebagai jangkar qty pembelian asal; `Jumlah`/`Satuan` editable; `Harga` dan `Potongan` read-only; `Pajak` editable; `TglExpDt`, `KodeProd`.
- Footer: `Sub Total`, `Pajak`, `Biaya Lain`, `Total Akhir`, `Deposit`, **`Tunai`**, **`Pot. Hutang`** — tidak ada baris `Potongan` terpisah di footer (potongan hanya per-baris).
- Tidak ada tab `Detail Rakitan` yang terlihat; tombol `Hapus Detail` ada.

### 5. Entry Retur Pembelian flex — `returbeliflexae`

Diff searah dengan retur jual flex: `JmlBeli`/`SatuanBeli` hilang, `Harga` editable, `Potongan` editable, tambah tombol **`Potong Hutang`**.

### 6. List Retur Pembelian — `returbelilist`

Filter identik dengan list retur jual. Kolom menambahkan:

- `Dept/Gudang` (`KantorTujuan`), `Kode Supplier`, `Nama`, `Pajak` (`PPN`), `Total` (`TotalAkhir`), `Keterangan`, `ModeRetur`, `User Buat` (`User1`), `User Edit` (`User2`), **`Komputer` (`CompName`)**.

`CompName` adalah jejak audit tambahan yang di retur pembelian tampil di list: mesin kasir/komputer tempat transaksi dibuat.

## Alur kerja yang terlihat

### Retur penjualan (mode standar)

1. Dari list, user menekan `Tambah` (atau `Pilih Item` untuk memulai dari pemilihan item/transaksi — tombol ini ada di list dan entry punya referensi `NoTrsRetur` per baris).
2. Header: pelanggan dipilih lewat lookup; tanggal diisi sistem (read-only); gudang tujuan `Masuk Ke` dipilih; sales terisi dan hanya bisa diubah lewat tombol set/lookup; tipe PPN dipilih.
3. Per baris: item dipilih dengan referensi ke transaksi jual asal (`NoTrsRetur` read-only); sistem menampilkan `JmlJual`/`SatuanJual` sebagai acuan; user mengisi `Jumlah` retur dan `Satuan`; harga/potongan terkunci ke nilai asal; `Total` terhitung.
4. Opsional: `Tgl Exp`/`KodeProd` untuk batch; `Detail Rakitan` untuk item rakitan.
5. Footer: user mengisi keterangan; sistem menjumlahkan Sub Total/Potongan/Pajak/Biaya Lain menjadi Total Akhir.
6. User memilih kanal settlement: kembalikan sebagai **Deposit** pelanggan, bayar kembali **Tunai/DP**, atau **Pot Piutang** pelanggan (tombol khusus di mode flex).
7. `Simpan` menyimpan; `Cetak` mencetak bukti retur; `Batal` membatalkan entry.
8. Di list, transaksi bisa di-`Edit` atau `Hapus` — dengan `User2` merekam editor terakhir.

### Retur pembelian

Simetris: supplier dipilih, barang keluar dari gudang `Dari`, qty retur diisi per baris dengan `JmlBeli` sebagai jangkar, settlement lewat `Deposit` supplier, `Tunai` (uang kembali dari supplier), atau `Pot. Hutang` (mengurangi hutang ke supplier).

## Validasi yang terlihat static

- Tanggal selalu read-only di entry — user tidak bisa backdate lewat UI normal; penomoran/tanggal diatur sistem.
- Harga dan potongan **terkunci** di mode standar, **terbuka** di mode flex — artinya kontrol harga retur bergantung pada mode yang dipilih user, bukan pada permission yang terlihat.
- `JmlJual`/`JmlBeli` tampil sebagai acuan visual, tetapi **tidak ada bukti static** bahwa qty retur dibatasi ≤ qty asal; tidak ada string validasi plaintext yang bisa dikonfirmasi.
- Grid list read-only; editing hanya lewat form entry.
- `Pajak` per baris editable pada keempat varian — celah penyesuaian pajak manual ada di UI.

## Temuan paling relevan untuk investigasi fraud

1. **Edit dan Hapus retur yang sudah tersimpan tersedia langsung dari list** tanpa jejak approval yang terlihat di UI. Audit yang ada hanya `User1`/`User2` (dan `CompName` di pembelian) — tidak ada kolom alasan edit, tidak ada jejak nilai-sebelum di permukaan.
2. **Mode flex melepas jangkar ke transaksi asal**: harga editable, potongan editable, referensi qty asal hilang dari grid. Jika mode ini bisa dipilih bebas, retur fiktif dengan harga semaunya secara struktural dimungkinkan oleh UI — kontrolnya harus ada di permission/approval, yang tidak terlihat static.
3. Settlement retur punya tiga kanal (tunai, deposit, potong piutang/hutang) — artinya retur bisa mengeluarkan uang tunai dari laci tanpa barang benar-benar kembali, dan rekonsiliasinya bergantung pada kecocokan stok + kas, bukan pada satu dokumen terpadu.
4. `KodeProd`/`TglExp` per baris menunjukkan retur bisa ditargetkan ke batch tertentu — relevan untuk farmasi/inventory batch, dan berarti stok batch harus ikut diverifikasi saat investigasi.

## Pertanyaan terbuka

- Apakah qty retur divalidasi ≤ qty transaksi asal (static tidak membuktikan)?
- Siapa yang boleh memakai mode flex, dan apakah ada permission terpisah untuk edit/hapus retur posted?
- Apakah hapus retur benar-benar menghapus atau soft-delete/void dengan jejak?
- Bagaimana retur mempengaruhi HPP AVG — apakah barang retur masuk kembali dengan harga beli/hpp asal atau nilai lain?
- Apakah `Pilih Item` di list berarti retur bisa dibuat dengan memilih dari histori transaksi jual pelanggan (alur pick-from-invoice)?
- Apakah potong piutang lewat retur membuat dokumen terpisah di modul piutang atau hanya flag di header?
- Pesan validasi exact apa yang muncul (semua terenkripsi)?

## Runtime capture

Belum ada capture runtime untuk modul ini; semua temuan dari evidence static BAML/managed. Menjalankan app produksi untuk mengisi validasi exact adalah kandidat follow-up.
