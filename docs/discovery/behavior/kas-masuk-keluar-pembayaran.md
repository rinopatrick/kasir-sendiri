# Behavioral teardown — Kas Masuk, Kas Keluar, Transfer Kas, Pembayaran, dan Kas Laci

Status evidence: **static behavioral evidence kuat dari BAML; belum ada capture runtime baru**. Sumber utama: `view/akuntansi/kasmasuk/kasmasukae.baml` + list, `kaskeluar/kaskeluarae.baml` + list, `kastransfer/kastransferae.baml` + list, `view/penjualan/bayarpiutang/bayarpiutangae.baml`, `view/pembelian/bayarhutang/bayarhutangae.baml`, `view/trxtools/bayartransaksi.baml`, `view/popup/popupinputpembayaran.baml`, `view/trxtools/kaslaci/kaslaci.baml`, `kaslacilogin.baml`, `kaslaciambil.baml`, `kaslacilist.baml`, `kaslacipreview.baml`. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: dokumentasi perilaku referensi. Formula jurnal exact, permission per user, dan pesan validasi tidak terlihat static (string terenkripsi). Yang terbukti: struktur layar, field, editability, dan shape alur uang.

## Inventory layar

### 1. Kas Masuk — `kasmasukae`

Header:

- `No Transaksi` — `KasHeader.NoTransaksi`.
- `Tanggal` — datetime `dd/MM/yyyy HH:mm:ss`, **read-only** (diisi sistem).
- `Masuk ke Akun` — `LookUpEdit` binding `KasHeader.KodeAcc`, source `AkunSourceKas`, display `Name`/value `ID`, dengan search-lookup style. Ini **akun kas/bank penerima**.
- `Jumlah Kas` — label; nilai total.
- `Keterangan` — text edit lebar 355.

Grid detail (`KasDetail`), new-item-row bottom:

| Kolom | Field | Catatan |
|---|---|---|
| NoBaris | `NoBaris` | read-only |
| Kode Akun | `KodeAcc` | **LookUpEdit per baris** dari `AkunSource` — akun lawan (sumber uang: pendapatan, piutang, dll.) |
| Keterangan Rincian | `Keterangan` | free text per baris, lebar 250 |
| Jumlah | `Jumlah` | mask digitHarga |
| Status | `Status` | read-only, lebar 50 |

Footer: `Total` read-only (`KasHeader.SubTotal`), tombol `Hapus Detail`, `Tambah`, `Simpan`, `Hapus`, `Cetak`, `Tutup`. Perhatikan: **tombol `Hapus` (transaksi) aktif di form entry** — berbeda dari retur yang collapsed.

Struktur behavioral: satu transaksi kas masuk = satu akun kas penerima di header + N baris akun lawan dengan jumlah masing-masing. Ini pola jurnal sederhana "satu debit kas, banyak kredit lawan".

### 2. Kas Keluar — `kaskeluarae`

**Identik strukturnya dengan kas masuk**, hanya label `Masuk ke Akun` menjadi `Keluar dari Akun` — akun header adalah sumber uang keluar, baris detail adalah akun lawan (beban, hutang, dll.). Field, grid, tombol sama persis.

### 3. Transfer Kas — `kastransferae`

Modul terpisah yang lebih sederhana:

- `No Transaksi`, `Tanggal` (read-only), `Keterangan`.
- `Dari Akun` — `KasHeader.KodeAcc` lookup dari `AkunSourceKas`.
- `Transfer Ke` — `KasHeader.KodeAccTo` lookup dari source yang sama.
- `Jumlah Kas`.
- Tombol `Tambah`, `Simpan`, `Hapus`, `Cetak`, `Tutup`. **Tidak ada grid detail** — satu transfer = satu akun asal, satu akun tujuan, satu jumlah.

Artinya perpindahan antar kas/bank (misalnya setor tunai ke bank, atau pindah dari kasir ke kas besar) punya dokumen sendiri yang terpisah dari kas masuk/keluar.

### 4. List kas masuk/keluar/transfer

Pola sama: `Kata Kunci` + cari, `Periode` dari/sampai, `Urut Berdasar` + toggle. Kolom list kas masuk: `NoTransaksi` (250), `Tanggal` (formatted), `Keterangan` (200), `Kode Akun` (`KodeAcc`), `Nama Akun` (`NamaAcc`), `Total` (`SubTotal`, mask harga). Context menu Edit/Hapus/Tambah; tombol `Tambah`, `Edit`, `Hapus`, `Tutup`; paging Prev/Next. **Tidak ada kolom User Buat/User Edit di list kas** — berbeda dari retur yang menampilkannya. Jejak user di permukaan UI kas lebih tipis.

### 5. Bayar Piutang — `bayarpiutangae`

Header:

- `No Transaksi`, `Pelanggan` (`KodeSupel` + lookup), nama pelanggan read-only.
- `Kode Akun` — `BayarHeader.Acc_Bayar` lookup (akun kas/bank penerima pembayaran).
- `Cara Bayar` — combo dari `CaraBayarSource` (tunai/debit/kredit/emoney/deposit, inferensi dari vocab kasir).
- `Tanggal` — `DtTanggalBayar` datetime **read-only**.
- `Nomor` — text edit `BayarHeader.Nomor` (nomor referensi/giro/kartu).
- `Saldo` — read-only `SaldoDeposit` (saldo deposit pelanggan yang bisa dipakai).

Grid detail piutang (`BayarDetail`), **new-item-row None** — baris datang dari tombol `Piutang`/`TambahPiutang`, bukan ketik manual:

| Kolom | Field | Editable | Catatan |
|---|---|---|---|
| NoBaris | — | tidak | |
| Tipe | `Tipe` | tidak | tipe dokumen sumber (faktur jual / retur / saldo awal, inferensi) |
| No Transaksi | `NoTrsMasuk` | tidak | dokumen piutang |
| TanggalTrs | — | tidak | |
| TanggalJt | — | tidak | jatuh tempo |
| Sisa | `JmlKredit` | tidak | sisa tagihan |
| Potongan | `KrdJmlPot` | ya | potongan pembayaran per dokumen |
| Total | `KrdTotal` | tidak | |
| Bayar | `Bayar` | tidak | flag/kolom status |
| Jml Bayar | `KrdJmlByr` | ya implisit | alokasi bayar per dokumen |

Aksi alokasi: tombol `Piutang` (visibility terikat `ShowAddPiutang`) untuk menarik dokumen piutang, lalu **SplitButton `Bayar`** dengan tiga menu: **`Bayar Nominal`**, **`Bayar Semua`**, **`Kosongkan`**. Footer: `Keterangan`, `Total Potongan`, `Total Bayar`, dan checkbox **`Lunas`** yang **enabled** — user bisa menandai lunas manual. Tombol standar: `Tambah`, `Simpan`, `Batal`, `Hapus` (collapsed), `Cetak`, `Tutup`.

`bayarhutangae` (pembayaran hutang ke supplier) strukturnya simetris — ukuran resource 12.875 byte, pola header/detail yang sama dengan supplier dan dokumen hutang.

### 6. Layar pembayaran kasir — `bayartransaksi` (inti multi-metode)

Ini layar pembayaran transaksi jual — yang menjadi bahan bakar spec kasir:

- `Total` — total tagihan.
- `Bayar Tunai` — input + tombol isi-penuh (icon).
- `Bayar Deposit` — input + tombol.
- `Bayar Kredit` — input + tombol (kredit = piutang/tempo).
- `Kartu Debit` — input nominal + combo **`Bank`** (`Byr_Debit_Bank`, source `BankSource`, display `Kode`) + text **`No`** (`Byr_Debit_No`, lebar 180 — nomor kartu/approval).
- `Kartu Kredit` — pola sama: nominal + `Byr_Kk_Bank` + `Byr_Kk_No`.
- `E-Money` — nominal + combo **`Nama`** (`Prod_Emoney`, source `EMoneySource`, display `kodeprod`) + `No_Emoney`.
- `Total Bayar` — read-only `TotalPembayaran`.
- Label dinamis `TitleKurangAtauSisa` + read-only `TotalKurangSisa` — **label berubah antara "Kurang" dan "Sisa/Kembali"** tergantung arah selisih.

Tombol: **`Simpan + Cetak`**, `Simpan`, `Kembali`. Hint keyboard di layar: `[PageDown : Berpindah]` `[Enter : Validasi]` — bukti alur keyboard-first.

Fakta struktural penting: **enam kanal pembayaran bisa diisi sekaligus dalam satu transaksi** (tunai + deposit + kredit + debit + kredit card + emoney) — split payment multi-metode adalah native, dan sisa/kembali dihitung dari total gabungan.

### 7. Popup input pembayaran — `popupinputpembayaran`

Popup generik: label dinamis `TextInfo`, input `Nominal`, combo bank (`cKDebit`/`cKK` — dua combo terpisah untuk debit vs kartu kredit, kemungkinan visibility bergantian), input `Nomor`, tombol `Ok`/`Batal`. Dipakai untuk mengisi nominal per kanal atau pembayaran di konteks lain.

### 8. Kas Laci — `kaslaci` + `kaslacilogin` + `kaslaciambil` + `kaslacilist` + `kaslacipreview`

**Login sesi (`kaslacilogin`)**: satu prompt `Masukkan Jumlah Kas Laci :` + tombol `Mulai Sesi`. Kasir membuka shift dengan mendeklarasikan modal laci (cash float).

**Panel sesi aktif (`kaslaci`)**:

- `Komputer` — editable `KasLaciData.CompName` (!), `Kasir` read-only `UserID`, `Tanggal` read-only `WaktuMulai`, `Shift` read-only.
- Angka read-only: `Saldo Awal`, `Masuk`, `Keluar`, `Saldo Akhir`.
- Tombol: **`Akhiri Sesi`**, **`Ambil Kas`**, **`Tampil Data`**, `Preview`, `Cetak`, `Tutup`.

**Ambil Kas (`kaslaciambil`)**: input `Jumlah`, `Nama` (`NamaPengambil`), `Keterangan`, tombol `Simpan`. Ini jalur uang keluar laci di luar transaksi penjualan — penarikan kas dengan nama pengambil tercatat.

**List sesi (`kaslacilist`)**: filter periode; kolom `WktMulai`, `WktAkhir`, `KetMerek` (keterangan), `NamaUser`, `Shift`, `KasAwal`, `KasMasuk`, `KasKeluar`, `KasAkhir` (semua mask harga), `CompName`, `NoTransaksi`, **`LoginFlag` (Status Aktif)**. Aksi: context menu **Hapus**, tombol `Hapus`, `Cetak`, `Tutup`, paging. Fakta mengejutkan: **sesi kas laci bisa dihapus dari list** — tidak terlihat ada kunci bahwa sesi yang sudah berisi transaksi tidak boleh dihapus (belum terbukti either way static).

## Alur kerja yang terlihat

### Siklus kas laci harian

1. Kasir login/memulai shift → prompt modal laci → `Mulai Sesi` mencatat `KasAwal`, user, komputer, shift, waktu mulai.
2. Selama sesi: penjualan tunai menambah `Masuk`; kembalian/retur tunai/pengambilan menambah `Keluar`.
3. `Ambil Kas` mencatat penarikan uang dari laci dengan nama pengambil + keterangan (misalnya setoran ke pemilik/ke bank).
4. `Akhiri Sesi` menutup dengan `Saldo Akhir` terhitung; `Preview`/`Cetak` menghasilkan laporan sesi.
5. List sesi memberi histori per komputer/user/shift dengan kas awal/masuk/keluar/akhir — rekonsiliasi shift terhadap kas fisik difasilitasi, tetapi **tidak terlihat input hitung fisik (cash count) di UI** — saldo akhir tampaknya murni saldo sistem.

### Pembayaran penjualan multi-metode

1. Dari transaksi kasir, layar `bayartransaksi` menampilkan total.
2. Kasir mengisi satu atau beberapa kanal: tunai, deposit pelanggan, kredit (tempo), kartu debit (+bank+nomor), kartu kredit (+bank+nomor), e-money (+provider+nomor).
3. Sistem menjumlahkan `TotalPembayaran` dan menampilkan selisih — label berubah antara kurang dan sisa/kembali.
4. `Enter` memvalidasi, `Simpan`/`Simpan + Cetak` menyelesaikan transaksi.

### Kas masuk/keluar manual

1. `Tambah` di list → form dengan tanggal sistem.
2. User memilih akun kas/bank header, lalu per baris memilih akun lawan + keterangan + jumlah.
3. `Simpan`; dokumen bisa dicetak, nantinya bisa di-`Edit`/`Hapus` dari list maupun dari form (kas masuk/keluar punya `Hapus` aktif di entry).

### Pembayaran piutang/hutang

1. Pilih pelanggan/supplier → sistem menampilkan saldo deposit.
2. `Piutang` menarik dokumen piutang beredar (no transaksi, tanggal, jatuh tempo, sisa).
3. User mengalokasikan pembayaran per dokumen: manual per baris, `Bayar Nominal`, atau `Bayar Semua`; `Kosongkan` membersihkan alokasi.
4. Pilih cara bayar + akun kas + nomor referensi; potongan per dokumen bisa diisi; checkbox `Lunas` bisa menandai pelunasan.
5. `Simpan` mencatat pembayaran dan (inferensi) menjurnal ke kas.

## Validasi yang terlihat static

- Tanggal transaksi selalu read-only — backdating tidak lewat UI normal.
- Nominal semua memakai mask `digitHarga` — format angka konsisten pengaturan global.
- Akun kas/bank dibatasi lookup `AkunSourceKas` (subset akun), akun lawan memakai lookup akun penuh — tidak free-text.
- Dokumen piutang/hutang tidak bisa diketik manual (new-item-row None) — harus ditarik dari dokumen beredar.
- Checkbox `Lunas` enabled manual — user bisa override status lunas; validasi apakah wajib sesuai total tidak terlihat.
- Total bayar kasir read-only dan dihitung; selisih ditampilkan dua arah (kurang/sisa).

## Temuan paling relevan untuk spec kasir berikutnya

1. **Split payment 6 kanal native dalam satu layar** — bukan transaksi terpisah per metode. Spec KasirSendiri harus memodelkan pembayaran sebagai kumpulan alokasi, bukan satu metode tunggal.
2. **Kas laci adalah entitas sesi dengan siklus buka/tutup** dan akun sendiri: modal awal dideklarasikan, mutasi masuk/keluar dihitung sistem, penarikan tunai (`Ambil Kas`) adalah dokumen bernama + berketerangan. Namun tidak ada hitung fisik/blind count — selisih kasir tidak bisa dihitung oleh sistem, hanya dibandingkan manual.
3. **`Hapus` tersedia di mana-mana**: kas masuk/keluar (bahkan dari form entry), transfer, sesi laci, pembayaran. Tanpa approval trail yang terlihat, integritas jejak audit uang tunai bergantung pada permission belakang-layar yang tidak bisa dibuktikan static.
4. **Transfer kas adalah dokumen kelas-satu** — perpindahan antar akun kas tidak dihack lewat kas keluar+masuk berpasangan; ini pola yang layak ditiru.
5. `CompName` pada sesi laci **editable** di panel — anomali kecil tapi nyata: identitas komputer sesi bisa ditulis tangan.

## Pertanyaan terbuka

- Apakah ada validasi total pembayaran kasir (misalnya tunai tidak boleh negatif, total harus ≥ tagihan kecuali kredit)?
- Bagaimana kembalian dihitung/dibulatkan — apakah ada pembulatan denominasi?
- Apakah `Bayar Kredit` memaksa pelanggan terdaftar + limit kredit?
- Apakah kas masuk/keluar membuat jurnal ganda penuh atau hanya catatan kas?
- Apakah hapus dokumen kas membalik jurnal atau menghapus fisik?
- Permission: siapa boleh `Ambil Kas`, menghapus sesi laci, menghapus pembayaran piutang?
- Apakah sesi laci mengikat transaksi kasir ke shift (inferensi kuat dari laporan kasir ber-filter Shift, tapi tidak terbukti di layar ini)?
- Apakah `SaldoDeposit` bisa dipakai sebagian dan bagaimana deposit dibuat awalnya?

## Runtime capture

Belum ada capture runtime untuk modul ini; semua dari evidence static BAML/managed. Layar `infopayment.baml`, `popupcarabayaronline.baml`, `bayartransaksijualsemionline.baml`, dan payment gateway ada di inventory tetapi belum dianalisis mendalam — kandidat follow-up untuk jalur pembayaran online/QRIS.
