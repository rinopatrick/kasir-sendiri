# Behavioral teardown — Transfer Item

Status: static kuat, runtime belum terkonfirmasi. Sumber: BAML `itemtransferae/list` dan `itempesanantransferae/list`.

## Temuan struktural

Transfer bukan satu form langsung. Ada dua pasangan layar: **pesanan transfer** (`PesanItTrf*`) dan **transfer aktual** (`ItTrf*`). View-model pesanan punya `StatusPesanSource` dan `ReadOnlyDiterima`; ini evidence kuat lifecycle request → fulfill/receive, bukan posting atomik tunggal.

## Inventory daftar

Filter kata kunci, dept/gudang, periode tanggal, urutan ASC/DESC. Kolom: nomor transaksi, tanggal, warehouse dari/tujuan, keterangan, nama device, user buat/edit. Grid read-only multi-select; aksi tambah/edit/hapus, pagination, picker item, tutup.

## Inventory transfer aktual

Header: nomor transaksi; `Keluar Dari` combo tetapi disabled; tanggal enabled; `Masuk Ke` combo enabled; `Pesanan` read-only + lookup; input cepat kode item dan label jumlah.

Grid: no baris, kode item editable, nama item ditampilkan sebagai `Keterangan`, detinfo, merek, jumlah editable, satuan, tanggal expired, kode produksi. Footer: hapus detail, keterangan, total item read-only, tambah/simpan/batal/hapus/cetak/tutup.

Pesanan transfer serupa tetapi berbasis `PesanItTrfHeader/Detail`; `ReadOnlyDiterima` mengindikasikan lock setelah status diterima/diproses.

## Workflow terlihat

1. User membuat pesanan transfer dari warehouse asal ke tujuan.
2. Pesanan memiliki status dan dapat menjadi read-only setelah diterima/diproses.
3. Saat barang dipindahkan, user membuat transfer aktual dan memilih pesanan lewat lookup.
4. Warehouse asal terkunci pada form aktual; user memilih tujuan, mengisi/validasi item/qty/satuan/batch.
5. Simpan/posting dan cetak. Daftar menyimpan audit user/device.

## Validasi terlihat

`Keluar Dari` disabled; `Masuk Ke` combo non-text-editable; pesanan readonly+lookup; qty numerik; grid daftar dan ringkasan readonly. `ReadOnlyDiterima` adalah validasi state eksplisit di level view-model.

## Pertanyaan keputusan terbuka

> Bukan spec dan bukan kesalahan implementasi. Kandidat keputusan D-series; diputuskan saat modul transfer diperdalam.

- Ketoko memakai lifecycle dua lapis (pesanan transfer → transfer aktual). KasirSendiri V1 memakai satu lifecycle (draft→dikirim→diterima). Adopsi dua-lapis atau pertahankan simplifikasi — diputuskan saat modul transfer diperdalam.

## Pertanyaan terbuka

- Status exact pesanan transfer dan transisi legalnya.
- Apakah transfer aktual wajib dari pesanan atau dapat direct.
- Partial fulfillment dan qty sisa.
- Kapan stok berpindah: simpan transfer atau saat diterima; apakah ada in-transit stock.
- Validasi stok tersedia/negative stock di warehouse asal.
- Mengapa tanggal transfer editable padahal kasir/pembelian readonly.

Runtime capture belum tersedia; mutasi stok produksi tidak aman dan Orca runtime tidak berjalan.
