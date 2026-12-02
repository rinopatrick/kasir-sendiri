# Behavioral teardown — Piutang, Pelanggan, dan Penjualan Kredit

Status evidence: **static behavioral evidence kuat dari BAML; belum ada capture runtime baru**. Sumber: `view/master/pelanggan/pelangganae.baml`, `pelangganverifikasiae.baml`, `view/penjualan/bayarpiutang/bayarpiutangae.baml` + list, `view/akuntansi/saldoawal/saldoawalpiutang.baml`, `view/akuntansi/deposit/*`, `view/report/laporanpiutang/*` (8 report), `view/trxtools/bayartransaksi.baml` (kanal kredit kasir). Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: dokumentasi perilaku referensi. Enforcement exact (apa yang terjadi saat limit terlampaui — blokir/warning/override) tidak terlihat static karena string validasi terenkripsi.

## Inventory layar

### 1. Master Pelanggan (`pelangganae`) — kontrol kredit ada di sini

Tab Data Umum: Kode, Nama, Alamat, Kota, Kode Pos, Negara/Country, Telepon, Fax, Email, Kontak, Bank + No. Rek, Grup Pelanggan, Keterangan.

**Field kontrol kredit (plaintext, bukti langsung):**

- **`Limit Hari Piutang :`** — batas umur piutang dalam hari.
- **`Limit Jumlah Piutang :`** — batas jumlah (lembar/transaksi?) piutang beredar.
- **`Max Jml Kredit :`** — batas nominal kredit.
- **`Jatuh Tempo :`** — default hari jatuh tempo untuk pelanggan ini.

Tab Data Pendukung Pajak: NPWP, NIK, NITKU, Nama/Alamat NPWP, Paspor/ID dokumen lain (opsi `OTHER`/`PASSPORT`), Jenis Pajak, Nilai Pajak + "Nilai Pajak diset Dari" dengan default `Mengacu Pada Pengaturan`, `Menggunakan Pajak` — kepatuhan e-faktur Indonesia lengkap per pelanggan.

Artinya parameter kredit di Ketoko adalah **per-pelanggan**, tiga dimensi sekaligus: umur (hari), jumlah dokumen, dan nominal rupiah. Exact behavior saat terlampaui tidak terlihat static.

### 2. Verifikasi Pelanggan (`pelangganverifikasiae` + list)

Form ringkas: Kode, Nama, Alamat, Telepon, Email, **Grup Pelanggan**, **`Tipe Potongan`** (`TipePotSource` — tipe diskon pelanggan). Terpisah dari master penuh — kemungkinan alur verifikasi cepat di kasir atau approval data pelanggan baru; exact trigger tidak terlihat static. Keberadaannya membuktikan ada workflow verifikasi terpisah dari input master.

### 3. Piutang dari penjualan kredit (kanal kasir)

Di layar pembayaran kasir (modul kas wave 2), `Bayar Kredit` adalah satu dari 6 kanal — nominal kredit diisi di samping kanal lain, berarti **kredit bisa partial**: sebagian tunai/deposit, sisanya kredit/piutang dalam satu transaksi. Apakah kasir memaksa pelanggan terdaftar saat kanal kredit dipakai, dan apakah limit dicek saat itu — tidak terlihat static.

### 4. Bayar Piutang (`bayarpiutangae`) — pembayaran cicil (detail di dokumen kas wave 2)

Rekap struktur: pelanggan dipilih → dokumen piutang beredar ditarik lewat tombol `Piutang` (grid read-only No Transaksi/TanggalTrs/**TanggalJt**/Sisa/Potongan/Total/Jml Bayar) → alokasi manual per dokumen atau `Bayar Nominal`/`Bayar Semua`/`Kosongkan` → cara bayar + akun kas + nomor referensi → potongan per dokumen → checkbox `Lunas` manual → simpan/cetak.

Fakta behavioral untuk cicilan: grid menampilkan **Sisa** (`JmlKredit`) per dokumen dan `Jml Bayar` yang bisa diisi sebagian — cicilan partial per dokumen adalah native. Satu pembayaran bisa menjangkau banyak dokumen sekaligus (multi-invoice settlement). `TanggalJt` per dokumen berarti jatuh tempo dilacak per faktur, konsisten dengan default `Jatuh Tempo` di master pelanggan.

### 5. Saldo Awal Piutang (`saldoawalpiutang`)

Grid input opening balance per pelanggan: `No Transaksi`, `Tanggal`, **`Tanggal Jatuh Tempo`**, `Jumlah`, `JmlKredit`, **`MataUang`** (multi-currency!), **`Acc_Kredit`** (akun piutang yang dipakai), dengan `Import Excel` (template `Contoh/saldoawalpiutang.xlsx` ada di install dir). Artinya migrasi piutang beredar dari sistem lama adalah jalur resmi — penting untuk rencana migrasi KasirSendiri nanti.

### 6. Deposit pelanggan/supplier (`depositae` + `depositsaldo` + `lapdepositpelanggan/supplier`)

Jenis deposit dengan kode plaintext di layar: **`DBIN = Deposit Masuk (Kirim Ke Supplier)`**, **`DBOU = Deposit Keluar (Dikembalikan)`**. Field: supplier/pelanggan, akun kas sumber, akun deposit, jumlah, saldo berjalan read-only, keterangan. Deposit adalah entitas uang muka yang terpisah dari piutang dan bisa dipakai sebagai kanal pembayaran di kasir (`Bayar Deposit`) maupun settlement retur (modul retur wave 2).

### 7. Laporan piutang (`view/report/laporanpiutang/` — 8 report)

- **`lapumurpiutang`** — aging/umur piutang: filter pelanggan range, gudang, periode dengan opsi `Ganti ke range tanggal` (dua mode periode), `tampilkosong` (tampilkan yang nol). Bucket aging exact tidak terlihat static.
- `lapbayarpiutang` — histori pembayaran piutang.
- `lapbukubantupiutang` — buku pembantu piutang per pelanggan.
- `lapbukupiutangtrs` — buku piutang per transaksi.
- `lapmutasipiutang` — mutasi piutang per periode.
- `lappiutangedar` — piutang per gudang/edar (nama exact ambigu).
- `lappiutangsales` — piutang per sales (kontrol kredit per salesman!).
- `lappiutangwilayah` — piutang per wilayah.

Ada juga `poinpelanggan` (loyalti) dan report `lapjualpointpelanggan` — poin per pelanggan, di luar scope kredit tapi satu klaster.

## Alur kerja yang terlihat

1. Pelanggan didaftarkan di master dengan parameter kredit (limit hari/jumlah/nominal + jatuh tempo default); opsional lewat verifikasi ringkas.
2. Di kasir, pembayaran bisa sebagian/seluruh `Kredit` — transaksi terposting sebagai piutang dengan jatuh tempo dari default pelanggan (inferensi; tidak terbukti static).
3. Piutang beredar muncul saat penarikan di `bayarpiutang` — per dokumen dengan sisa dan jatuh tempo.
4. Pelanggan membayar cicil: satu sesi pembayaran mengalokasikan ke satu/banyak dokumen, partial atau penuh, dengan potongan opsional; kasir memilih cara bayar + akun kas.
5. Status lunas per dokumen dihitung dari alokasi; checkbox `Lunas` manual ada sebagai override.
6. Monitoring lewat umur piutang, mutasi, buku pembantu, per-sales, per-wilayah.
7. Piutang lama sistem lain masuk lewat saldo awal + import Excel.

## Validasi yang terlihat static

- Dokumen piutang tidak bisa diketik manual di pembayaran (new-item-row None) — anti piutang fiktif dari sisi pembayaran.
- Tanggal transaksi read-only di semua form.
- Akun kas dan akun piutang dibatasi lookup.
- `Lunas` override manual enabled — celah kontrol yang perlu permission.

## Pertanyaan terbuka

- **Apa yang terjadi saat limit hari/jumlah/nominal terlampaui di kasir** — blokir, warning, atau diam saja? Ini pertanyaan paling penting untuk spec kredit dan tidak bisa dijawab static.
- Apakah kanal `Bayar Kredit` kasir memaksa pelanggan terdaftar (tidak bisa kredit ke pelanggan umum/walk-in)?
- Apakah jatuh tempo dokumen = tanggal + `Jatuh Tempo` pelanggan, dan bisa diubah per transaksi?
- Bagaimana potongan pembayaran (`KrdJmlPot`) dijurnal — diskon pelunasan vs write-off?
- Apakah pembayaran piutang bisa memakai deposit pelanggan sebagai sumber dana?
- Apakah ada denda/bunga keterlambatan? Tidak ada field bunga di layar mana pun — kemungkinan tidak ada.
- Perbedaan `Limit Jumlah Piutang` (lembar vs rupiah) — nama ambigu.
- Apakah retur penjualan kredit otomatis mengurangi piutang beredar (mode potong piutang di retur) atau membuat dokumen negatif terpisah?

## Relevansi untuk spec iterasi kredit KasirSendiri

Model Ketoko: **limit tiga dimensi per pelanggan + jatuh tempo default + piutang per dokumen dengan sisa + cicilan multi-dokumen + aging report + kontrol per sales/wilayah**. Yang patut ditiru: piutang selalu per dokumen sumber (bukan saldo mengambang), cicilan partial native, penarikan dokumen anti-fiktif. Yang patut diperbaiki: enforcement limit harus eksplisit (blokir/warning/override-berpermission), checkbox `Lunas` manual harus berjejak audit, dan perlu alasan write-off untuk potongan pelunasan.

## Runtime capture

Belum ada capture runtime untuk modul ini; semua dari evidence static BAML/managed.
