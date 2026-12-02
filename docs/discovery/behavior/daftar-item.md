# Behavioral teardown — Daftar Item

Status evidence: static kuat, runtime belum terkonfirmasi. Sumber: BAML `view/master/item/masteritemlist*.baml`, `masteritemae.baml`, `masteritemaev2.baml`, lookup satuan/jenis/merek, dan view-model item edit. Target binary sama seperti dokumen kasir; evidence REA artifact `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

## Inventory layar daftar item

Filter/pencarian:

- `Kata Kunci` + dua tombol aksi search/reset (ikon tidak ter-decode dari BAML).
- Filter tipe item radio: `Barang`, `Jasa`, `Rakitan Proses`, `Rakitan Non Proses`, `Non Inventory`, `Biaya`, `Varian`, `Semua` (default checked).
- `Jenis`, `Merek` combo dengan incremental filtering/contains; `Rak` text; `Dept/Gudang` combo.
- Toggle `Tidak Dijual / Discontinued` ON/OFF.
- Panel supplier tertentu (`Kode Supplier`) collapsed default.
- `Urut Berdasar` combo + toggle ASC/DESC.
- Counter total record dan pagination Prev/Next.

Kolom grid:

- `KodeItem`, `KodeBarcode`, `SKU` — barcode/SKU visibility dikontrol binding.
- `NamaItem`
- `Stok Fisik`, `Stok Alokasi`, `Stok Tersedia` — visibility bergantung konfigurasi.
- `Satuan`, `Rak`, `Jenis`, `Merek`
- `HargaPokok`, `HPP Rata-rata (AVG)`, `HargaJual` — visibility bergantung konfigurasi/hak.
- `Tipe Item`, `Mata Uang`, `Stok Min`, `Keterangan`, `Dept`, `Supplier`

Grid read-only, row navigation, no grouping/filtering/moving. Aksi: `Edit`, `Duplikasi`, `Hapus`, `Tambah`, pagination, dan `Tutup`.

## Inventory layar tambah/edit item

Ada dua resource add/edit (`masteritemae` dan `masteritemaev2`); keduanya memakai view-model yang sama, sehingga tampak seperti versi layout lama/baru.

### Identitas dan klasifikasi

- Tipe item radio: `Barang`, `Jasa`, `Rakitan Proses`, `Rakitan Non Proses`, `Non Inventory`, `Biaya`.
- `Kode Item`, `Nama Item`
- `Jenis`, `Sub Jenis`, `Merek`, `Rak`
- `Satuan` utama dan `Kode Barcode`

### Harga, fisik, dan status

- `Harga Pokok`, `Proc %` (`PrHargaJual1`), `Harga Jual` — perubahan salah satu field memicu recalculation event.
- Dimensi: `Berat`, `Panjang`, `Lebar`, `Tinggi`.
- `Poin`, `Komisi Sales`.
- `Biaya`, `Stok Minimum` + satuan read-only.
- `Supplier` utama.
- `Keterangan` multiline.
- Status jual radio: `Masih dijual`, `Tidak dijual / discontinue`, `Bisa beli tidak dijual`.

### Rakitan

Tab `Rakitan` berisi tiga grid terpisah:

1. item barang rakitan,
2. biaya tenaga kerja,
3. biaya overhead.

Kolom umum: item rakitan, nama item/biaya, jumlah, satuan, harga, total. Masing-masing punya `Tambah Item` dan `Hapus Item`. Ada total rakitan read-only dan toggle `Perubahan Item tidak akan merubah Harga Jual`. Ini berarti rakitan bukan hanya daftar komponen; sistem membedakan komponen fisik, labor, dan overhead serta memiliki opsi apakah perubahan komponen memengaruhi harga jual.

### Potongan harga jual

Grid per `Grup Pelanggan` dengan `Potongan 1` sampai `Potongan 4`, plus aksi tambah/edit/hapus potongan. Ini konsisten dengan empat kolom potongan di kasir.

### Akunting

Mapping akun per item:

- Harga Pokok Penjualan
- Pendapatan Jual
- Pendapatan Jasa
- Persediaan
- Biaya Non Inventory
- Persediaan Lainnya / Bahan Baku
- Biaya Tenaga Kerja
- Biaya Overhead

Semua combo non-text-editable. Ini menunjukkan tipe item memengaruhi akun mana yang relevan, tetapi rules pasti belum terlihat.

### Gambar dan share item

- Maksimum upload **5 gambar**; user disarankan crop/resize bila file terlalu besar.
- Tab `Share Item`: toggle item dapat dishare, link share read-only/disabled, Youtube video id, kondisi barang, warehouse stok share, sub-keterangan dan keterangan panjang.
- Link share tampak dihasilkan sistem, bukan diisi manual.

### Data pendukung pajak

- Jenis pajak dan nilai pajak persen.
- `Kode Ref Barang` dengan instruksi maksimal 6 karakter dan harus sesuai referensi DJP.
- `Opsi Barang Jasa`.

## Satuan, barcode, harga bertingkat

Metadata identifier mengonfirmasi vocabulary `SatuanJual`, `ItemSatuan`, `HargaJual` sampai `HargaJual6` beserta sublevel. Layar utama hanya memperlihatkan satuan utama/harga jual utama; detail multi-satuan berada di resource `itemsatuan*`. Oleh karena itu behavior multi-unit pasti ada, tetapi mapping exact barcode-per-satuan dan enam level harga belum selesai terkonfirmasi runtime.

## Alur kerja yang terlihat

1. User mencari/filter item di daftar; bisa memilih tipe, kategori, merek, rak, gudang, status discontinued.
2. User membuka tambah/edit, memilih tipe item lalu mengisi identitas dan klasifikasi.
3. User mengatur satuan/barcode, harga pokok, markup/proc, harga jual, stok minimum, supplier, status jual.
4. Untuk rakitan, user membangun komposisi barang + tenaga kerja + overhead dan memutuskan apakah perubahan item mengubah harga jual.
5. User mengatur potongan per grup pelanggan, mapping akun, gambar, share item, dan data pajak bila relevan.
6. Simpan menutup/menulis item; duplikasi membuat item baru dari item existing.

## Validasi static yang terlihat

- Combo master data tidak text-editable untuk jenis/subjenis/merek/satuan/supplier/akun.
- Field numerik memakai mask numerik.
- Link share read-only/disabled.
- Maksimum gambar ditulis eksplisit di UI: 5.
- Kode referensi pajak diberi instruksi maksimal 6 karakter.
- Radio group memaksa satu tipe item dan satu status jual.

## Pertanyaan terbuka

- Validasi unik kode item/barcode/SKU, termasuk duplikasi barcode antar-satuan.
- Exact behavior enam level harga dan sublevel, serta relasinya ke grup pelanggan/departemen.
- Apakah barcode melekat pada item atau pada tiap satuan.
- Bagaimana jasa, non-inventory, dan biaya berbeda dalam stok/HPP/akunting saat dipakai di kasir dan pembelian.
- Apa perbedaan `Rakitan Proses` vs `Rakitan Non Proses` saat posting stok.
- Bagaimana duplikasi menyalin gambar, potongan, satuan, share metadata, dan data pajak.
- Apa konsekuensi menghapus item yang sudah dipakai transaksi.

## Runtime capture

Belum ada screenshot; Orca runtime tidak tersedia pada sesi ini dan master data produksi tidak boleh dimutasi tanpa arahan Patrick.
