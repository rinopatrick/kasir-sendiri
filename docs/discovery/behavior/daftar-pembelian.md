# Behavioral teardown — Daftar Pembelian

Status: static kuat, runtime belum terkonfirmasi. Sumber: BAML `view/pembelian/pembelian/beliae.baml`, `belilist.baml`, `pesanbeli*`, `returbeli*`, `bayarhutang*`, `historyhb.baml`.

## Inventory daftar

Filter: kata kunci, dept/gudang, periode tanggal dari/sampai, urutan + ASC/DESC. Kolom grid: `NoTransaksi`, tanggal, gudang tujuan, kode supplier, nama supplier, PPN, total akhir, keterangan, user buat/edit, komputer. Grid read-only multi-select; aksi tambah/edit/hapus, pagination, mode `Pilih Item`, tutup.

## Inventory purchase entry

Header: nomor transaksi; tanggal read-only; supplier + lookup; pesanan/PO read-only + lookup; gudang `Masuk Ke`; pajak.

Grid detail: `NoBaris`, `KodeItem` editable, nama item read-only, `DetInfo`, merek, `JmlPesan` read-only, `Jumlah` editable, satuan, harga, potongan, total read-only, pajak read-only, tanggal expired, kode produksi.

Aksi detail: hapus detail, detail item, info, dan `Harga Jual`. Footer: jatuh tempo tanggal + hari 0–300, keterangan, subtotal, potongan faktur, pajak, biaya lain, total akhir, DP/PO, deposit, tunai/DP, kredit. Tombol: tambah, simpan, batal, hapus (collapsed), cetak, cetak barcode, tutup.

## Workflow terlihat

1. Buat pembelian baru atau pilih PO lewat lookup.
2. Jika dari PO, qty order tampil sebagai `JmlPesan`; user memasukkan `Jumlah` aktual.
3. Isi supplier, warehouse tujuan, pajak, item/qty/satuan/harga/potongan/batch.
4. Sistem menghitung total baris dan total faktur.
5. Atur jatuh tempo serta alokasi DP/deposit/tunai/kredit.
6. Simpan/posting; cetak dokumen dan/atau barcode.
7. Modul lanjutan: bayar hutang, retur pembelian biasa/flex, histori harga beli.

## Validasi terlihat

Tanggal transaksi, PO, total, dan pajak baris read-only. Supplier dipilih lewat lookup. Warehouse/pajak combo non-text-editable. Hari jatuh tempo integer 0–300. Input qty/harga memakai editor numerik. `JmlPesan` tidak bisa diubah.

## Pertanyaan terbuka

- Apakah pembelian tanpa PO boleh; kemungkinan ya tetapi belum runtime-proof.
- Apakah qty boleh melebihi/sisa dari `JmlPesan`, dan bagaimana partial receipt/close PO.
- Apakah harga beli baru langsung memengaruhi HPP rata-rata/harga pokok.
- Apa fungsi exact tombol `Harga Jual`: melihat, mengubah, atau sinkronisasi harga jual.
- Perbedaan retur biasa vs flex dalam stok/hutang/harga beli.
- Apakah cetak barcode default memakai qty pembelian.

Runtime capture belum tersedia; Orca runtime tidak berjalan dan transaksi produksi berisiko bermutasi.
