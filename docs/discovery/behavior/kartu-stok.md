# Behavioral teardown — Kartu Stok

Status: static + IL flow kuat, runtime belum terkonfirmasi. Sumber: `view/master/kartustok/kartustok.baml` dan IL view-model.

## Inventory layar

Filter/input: `Kode Item` + lookup; nama item read-only; `Periode` combo bulan (`BulanSource`, display Name/value ID, non-text-editable); `Tahun` spin integer 2017–2050; `Gudang` combo kantor; tombol `Proses`.

Grid `KartuStokDetail`: `NoTransaksi`, `Kantor`, `Tanggal`, `TipeTrans` (`Tipe`), `Keterangan`, `Masuk`, `Keluar`, `Saldo`, `NamaSupel` (`Supplier/Pelanggan`). Numeric right-aligned. Grid read-only, row navigation/multi-select, grouping/menu disabled.

Footer: `Total Masuk`, `Saldo Awal`, `Total Keluar`, `Saldo Akhir` semua read-only; tombol `Buka Transaksi`, `Cetak`, `Tutup`.

## Evidence IL perilaku

Constructor default: bulan/tahun sekarang, semua total dan saldo nol, detail kosong. Method parsing payload menunjukkan pola running balance: bila nilai masuk > 0 saldo ditambah masuk; jika tidak saldo dikurangi keluar; saldo ditulis ke baris dan total masuk/keluar diagregasi. Ini evidence static kuat, tetapi key JSON masih terenkripsi/obfuscated.

## Workflow terlihat

1. User pilih item lewat kode/lookup.
2. User pilih bulan, tahun, gudang.
3. Tekan `Proses`.
4. Sistem memuat transaksi, menghitung saldo awal dan running balance per baris.
5. Grid menampilkan transaksi dan counterparty supplier/pelanggan.
6. User dapat `Buka Transaksi` untuk drill-down dokumen sumber atau `Cetak`.

## Validasi terlihat

Tahun dibatasi 2017–2050. Bulan/gudang dari combo. Grid dan ringkasan read-only. Nama item read-only. Screen adalah inquiry/report, bukan input transaksi.

## Pertanyaan terbuka

- Rumus saldo awal exact: transaksi sebelum periode, snapshot, atau saldo warehouse.
- Apakah filter gudang membatasi transaksi atau hanya konteks saldo.
- Daftar `Tipe` transaksi dan mana yang drillable.
- Apakah double-click row membuka transaksi atau hanya tombol.
- Perlakuan varian/batch (`IDDetailVarian` ada di view-model).
- Ordering running balance: tanggal+nomor atau insertion order.
- Perlakuan transfer masuk/keluar dan adjustment/opname.

Runtime capture belum tersedia; inquiry relatif aman tetapi Orca runtime tidak berjalan.
