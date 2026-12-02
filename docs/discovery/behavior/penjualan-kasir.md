# Behavioral teardown — Penjualan Kasir

Status evidence: **static behavioral evidence kuat, runtime belum terkonfirmasi**. Sumber utama: resource WPF/BAML `view/penjualan/kasir/kasirae.baml`, `kasiraemode2.baml`, `kasiraemode3.baml`, `kasiraemode4.baml`, `kasirlist.baml`, `kasirpending*.baml`, popup pembayaran, serta korelasi constructor IL ke view-model obfuscated. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: ini dokumentasi perilaku referensi, bukan spesifikasi implementasi dan bukan salinan kode. String pesan validasi terenkripsi/obfuscated, jadi validasi bisnis yang tidak terlihat di properti UI tetap menjadi pertanyaan terbuka.

## Inventory layar

### Varian layar entry

Ada **empat mode entry kasir**:

1. `kasirae` — form klasik header-detail dengan grid transaksi besar.
2. `kasiraemode2` — varian form dengan tombol pending/daftar pending di footer.
3. `kasiraemode3` — varian touch/visual: tab `Gambar`, tab `Library`, tab `Item`, tab `Pelanggan`, tombol Prev/Next item, input kata kunci, tombol `Bayar` besar, dan daftar pending.
4. `kasiraemode4` — varian service-oriented: header memuat `Service Order`, teknisi, ringkasan service, dan grid dikelompokkan berdasarkan `NamaTipe`.

Empat-empatnya memakai vocabulary data yang sama (`KasirHeader`, `KasirDetail`, `PaymentModel`, dsb.), sehingga mode tampak seperti layout/UX berbeda di atas alur transaksi yang sama, bukan empat modul bisnis terpisah.

### Header transaksi

- `No Transaksi` — text, binding `KasirHeader.NoTransaksi`.
- `Tanggal` — date-time, binding `TanggalDt`, **read-only**, format `dd/MM/yyyy HH:mm:ss`.
- `Pelanggan` — text kode + tombol lookup, binding `KodeSupel`; nama pelanggan tampil terpisah.
- `Sales` — text read-only + dua tombol aksi/lookup.
- `Pesanan` — read-only + lookup sales-order (`NoTrsOrder`).
- `Keluar Dari` — combo warehouse/departemen (`KantorDari`), tidak text-editable.
- `Pajak` — combo sumber pajak (`PPN`), tidak text-editable.
- `Kode Voucher` — read-only + lookup.
- Pada mode/service: `Service Order` read-only + lookup, `Teknisi` read-only + tombol set/lookup.
- Panel info pelanggan multiline read-only-ish (`SupelInfo`).

### Grid detail item

Kolom yang terlihat:

- `NoBaris`, `Tipe`, `TipePromo`, `IdServiceOrder` — non-editable, banyak yang kemungkinan internal/tersembunyi.
- `KodeItem` — editable dan menjadi jalur input scan/ketik item.
- `NamaItem`, `Merek` — read-only.
- `DetInfo` — editable/visible tergantung konfigurasi.
- `Jumlah` — editable numerik.
- `Satuan` — memakai template khusus; kemungkinan picker satuan per baris.
- `Harga` — editable hanya jika binding `allowEditHarga` mengizinkan.
- `Potongan`, `Potongan2`, `Potongan3`, `Potongan4` — editable hanya jika `allowEditPotongan` mengizinkan.
- `Total` — read-only.
- `Pajak` — read-only.
- `TglExpDt`, `KodeProd` — batch/expiry/production-code fields.

Grid memakai `NewItemRowPosition=Bottom`, jadi entry item baru kemungkinan dilakukan langsung pada baris baru di bawah. Editing/grouping grid dinonaktifkan kecuali kolom yang disebut di atas.

### Footer, total, pembayaran

Aksi detail/footer:

- `Hapus Detail`
- `Detail Item [F3]`
- `Detail Rakitan` — disabled secara default
- `PPOB`
- `Info`
- `Ambil Poin`
- `Buka Laci [F2]`
- `Tebus Murah (Total Belanja)` — collapsed default
- `Faktur Pajak`, `Kode Trx`, tombol detail pendukung pajak
- `Jatuh Tempo` date + spin hari **0–300**
- `Keterangan`, `No. Poin`

Total dan alokasi pembayaran:

- `Sub Total` (jumlah item dan nilai subtotal)
- `Potongan` persen/nominal faktur
- `Pajak` persen/nominal
- `Biaya Lain`
- `Pembulatan`
- `Total Akhir` read-only
- `DP/SO` read-only
- `Deposit`, `Tunai/DP`, `Kredit` editable numerik
- `Kembali/kurang` read-only, dengan label dinamis `TitleKurangAtauSisa`
- tombol `Tambah`, `Simpan`, `Batal`, `Hapus` (collapsed), `Cetak`, `Bayar [F12]`, `Tutup`

Popup/payment screens terpisah mencakup cara bayar online, input e-money, pembayaran umum, payment online dan semi-online. View-model juga memiliki sumber `Bank`, `EMoney`, `PaymentModel`, `InfoPayment`, `StatusBayar`, serta teks tombol tunai/deposit/kredit/debit/kartu-kredit/e-money. Ini menunjukkan pembayaran multi-metode, tetapi komposisi exact dan urutan popup masih perlu runtime.

## Alur kerja yang terlihat

Berdasarkan dependensi UI dan binding, alur yang paling masuk akal adalah:

1. Kasir membuat/melanjutkan transaksi. Nomor transaksi dan tanggal dibuat sistem.
2. Kasir dapat memilih pelanggan, sales, sales-order, warehouse keluar, pajak, voucher; pada mode service dapat memilih service-order dan teknisi.
3. Item dimasukkan lewat kolom `KodeItem` pada new-item-row. Scan barcode kemungkinan berakhir sebagai kode item/barcode di kolom itu, tetapi mekanisme scanner exact belum terbukti static.
4. Kasir mengatur qty di `Jumlah`; satuan dapat dipilih per baris; harga dan sampai empat level potongan hanya dapat diedit bila hak/konfigurasi mengizinkan.
5. Detail item [F3] membuka editor detail baris; `Info` memberi info item; rakitan dapat dilihat bila applicable.
6. Sistem menghitung total baris, subtotal, potongan faktur, pajak, biaya lain, pembulatan, total akhir, DP/SO, lalu kasir mengalokasikan deposit/tunai/kredit atau memakai popup bayar multi-metode.
7. `Bayar [F12]` membuka alur pembayaran; transaksi dapat disimpan dan/atau dicetak. `Buka Laci [F2]` tersedia independen.
8. Mode 2/3 menunjukkan transaksi dapat dipending dan dipilih kembali dari daftar pending.

## Validasi yang terlihat static

- Tanggal transaksi read-only; user tidak mengedit tanggal langsung pada layar utama.
- Sales, pesanan, voucher, service-order, teknisi bukan free-text: readonly + lookup/set action.
- Warehouse dan pajak adalah combo non-text-editable.
- Hari jatuh tempo numerik integer 0–300.
- Editor numerik memakai mask/format; kolom total selalu read-only.
- Editing harga/potongan barang dikontrol properti `allowEditHarga` dan `allowEditPotongan`, kemungkinan permission/config.
- Faktur pajak/detail pendukung pajak memiliki enablement terpisah (`ButNoFpEnabled`).
- Ada properti `IsTotalValid`, tetapi kondisi exact yang membuat total valid tidak terlihat tanpa runtime/deobfuscation.

## Pertanyaan terbuka

- Apakah scan barcode mencari `KodeBarcode`, `SKU`, atau keduanya, dan apa perilaku ambiguous/multiple-match?
- Bagaimana qty/satuan default dipilih bila item punya multi-satuan dan enam level harga?
- Apakah potongan bertingkat dihitung sequential atau paralel terhadap harga dasar?
- Urutan pasti popup `Bayar [F12]`, cara split payment, validasi kembalian, kredit/deposit negatif/overpayment.
- Kapan `Simpan` diperlukan vs transaksi otomatis tersimpan saat payment/print?
- Bagaimana pending transaction menyimpan state pembayaran/customer/discount?
- Bagaimana mode cashier dipilih per workstation/user?
- Apakah struk dicetak otomatis setelah pembayaran atau hanya via `Cetak`?
- Validasi service-order/teknisi dan kapan `Detail Rakitan` aktif.

## Runtime capture

Belum ada screenshot runtime. Orca runtime pada host tidak berjalan (`runtime_unavailable`), dan membuka transaksi kasir produksi berisiko mengubah data toko. Capture aman perlu akun/demo database dan hanya navigasi read-only.
