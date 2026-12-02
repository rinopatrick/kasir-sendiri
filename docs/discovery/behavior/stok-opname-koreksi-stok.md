# Behavioral teardown — Stok Opname dan Koreksi Stok

Status evidence: **static behavioral evidence kuat dari BAML; belum ada capture runtime baru**. Sumber utama: `view/persediaan/opname/opnameae.baml`, `opnamelist.baml`, `view/trxtools/importopnameexcel.baml`, `view/persediaan/perbaikansaldo/perbaikansaldo.baml`, `perbaikannilaisaldo/perbaikannilaisaldo.baml`, `perbaikanstokalokasi/perbaikanstokalokasi.baml`. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: dokumentasi perilaku referensi. Efek jurnal exact, permission, dan pesan validasi tidak terlihat static. Yang terbukti: struktur layar, editability field, dan teks informasi yang tampil di layar.

## Inventory layar

### 1. Stok Opname entry — `opnameae`

Layout **per-item, satu item per simpan** — bukan sesi opname multi-item dengan count sheet:

- `Tanggal` — datetime `dd/MM/yyyy HH:mm:ss`, **read-only** (diisi sistem).
- `Kode Akun` — combo `OpnameHeader.Acc_Akun` dari `DaftarPerikiraan`, non-text-editable. Akun penampung selisih (HPP/penyesuaian) dipilih per record.
- `Gudang` — combo `KodeKantor` dari `KantorSource`, non-text-editable.
- `Kode Item` — input manual `KodeItem`; di sebelahnya text read-only `KodeBarcode` (barcode item terpilih); tombol **`Cari Item`** untuk lookup.
- `Nama Item` — read-only.
- `Satuan` — read-only.
- `Buku` — binding `JmlSebelum`, custom numeric editor **read-only** — stok menurut sistem saat itu.
- `Fisik` — binding `JmlFisik`, custom numeric editor **editable** dengan `EditValueChanged` handler (menghitung ulang selisih live), mask `digitJumlah`.
- `Selisih` — binding `JmlSelisih`, **read-only** — dihitung sistem.

Tombol: `Simpan`, **`Import Excel`**, `Tampil`, `Tutup`. Tidak ada tombol Tambah/Edit/Hapus/Batal/Cetak di form ini — shape-nya tool cepat hitung-dan-posting per item, bukan dokumen multi-baris.

### 2. Stok Opname list — `opnamelist`

Filter: `Kata Kunci` + cari, `Dept/Gudang`, `Periode` dari/sampai, `Urut Berdasar` + toggle.

Kolom grid (read-only): `KodeItem`, `NamaItem` (header berlabel `Keterangan`), `Satuan`, `Gudang` (`KodeKantor`), `Tanggal` (formatted), **`Buku` (`JmlSebelum`)**, **`Fisik` (`JmlFisik`)**, **`Selisih` (`JmlSelisih`)** — semua numeric mask harga.

Aksi: context menu **Hapus** saja; tombol **`Hapus`** dan `Tutup`; paging. **Tidak ada tombol Edit dan tidak ada tombol Tambah** — entry dilakukan dari form opname, koreksi atas kesalahan input opname tampaknya = hapus record lalu input ulang. Tidak ada kolom user/komputer di list — jejak audit opname tidak tampil di permukaan list.

### 3. Import Opname Excel — `importopnameexcel`

Dialog khusus:

- Judul `IMPORT DATA STOK OPNAME`; info read-only `InfoImport` (instruksi/format, lebar 520).
- `Nama File` — read-only text + tombol `Browse`.
- `Worksheet` — combo dari `WorkSheetSource` (sheet di dalam file).
- `Import Header` — checkbox (apakah baris pertama header).
- Tombol **`PROSES`**, **`Contoh File`**, `Tutup`.

Artinya opname massal difasilitasi: hitung fisik di spreadsheet, lalu import. Template resmi bisa diunduh lewat `Contoh File`. Kolom exact template tidak terlihat static, tetapi dari shape form opname minimal berisi kode item + qty fisik (inferensi).

### 4. Perbaikan Nilai Saldo — `perbaikannilaisaldo`

Form koreksi **nilai** (bukan qty) per item:

- `Tanggal` read-only, `Kode Akun` combo (`Acc_Akun`), `Gudang` combo, `Kode Item` + barcode + `Cari Item`, `Nama Item`/`Satuan` read-only — pola sama dengan opname.
- `Stok Akhir` — binding `Akhir` read-only.
- `Nilai Laporan` — binding `NilaiSebelum` read-only.
- `Nilai Koreksi` — binding editable (nilai yang seharusnya).
- `Nilai Selisih` — read-only terhitung.
- `Keterangan` — text edit.
- Tombol: `Simpan`, `Tampil`, `Tutup`.

**Teks INFORMASI tercetak langsung di layar** (plaintext, bukti kuat intent):

1. Fitur ini berfungsi untuk menghilangkan **"Nilai Menggantung"** pada laporan mutasi di mana stok barang sudah habis (0), namun masih memiliki sisa nilai.
2. Gunakan fitur ini hanya jika pada Laporan Mutasi muncul angka nilai persediaan padahal stok fisik dan sistem sudah 0.
3. Sistem akan **membuat record penyesuaian dan jurnal**. Nilai ini terakumulasi di Laporan Mutasi untuk menyeimbangkan saldo akhir menjadi 0.
4. Jika laporan mutasi sudah benar, disarankan **tidak** menggunakan fitur ini karena akan memunculkan nilai penyesuaian yang tidak perlu.

Ini satu-satunya layar koreksi yang dokumentasinya inline: developer sadar fitur ini berbahaya jika dipakai sembarangan, dan efeknya eksplisit — record penyesuaian + jurnal akuntansi.

### 5. Perbaikan Saldo — `perbaikansaldo`

Sangat minimalis:

- Label `Keterangan :` + label dinamis `tDeskripsi` (default `-`, diisi sistem — kemungkinan penjelasan hasil/progress).
- `Kode Kantor:` — combo gudang.
- Satu tombol **`Proses`**.

Tidak ada input item, tidak ada grid, tidak ada konfirmasi yang terlihat static. Ini **operasi batch per gudang** — repair/recalculate saldo stok, dijalankan satu klik. Efek persisnya tidak terlihat static.

### 6. Perbaikan Stok Alokasi — `perbaikanstokalokasi`

Shape identik dengan `perbaikansaldo`: keterangan dinamis + combo gudang + tombol `Proses`. Bedanya target: alokasi stok (reservasi/alokasi per gudang atau per dokumen, inferensi dari nama) — sekali lagi operasi batch satu-klik tanpa preview yang terlihat.

## Alur kerja yang terlihat

### Opname per item (manual)

1. Buka form opname; tanggal diisi sistem.
2. Pilih akun penampung selisih dan gudang.
3. Ketik kode item atau `Cari Item` → nama/barcode/satuan terisi, `Buku` menampilkan stok sistem saat itu.
4. Isi `Fisik` hasil hitung → `Selisih` terhitung live.
5. `Simpan` memposting record opname (inferensi kuat: sekaligus penyesuaian stok, karena list langsung menampilkan Buku/Fisik/Selisih sebagai record final).
6. Ulangi item berikutnya — atau gunakan `Import Excel` untuk massal.
7. `Tampil` membuka list; kesalahan input dikoreksi dengan `Hapus` + input ulang (tidak ada edit).

### Opname massal via Excel

1. Unduh `Contoh File`, isi hitung fisik di spreadsheet.
2. `Browse` file, pilih worksheet, tentukan ada header/tidak.
3. `PROSES` mengimpor batch — validasi baris exact tidak terlihat static.

### Koreksi nilai menggantung

1. Dari Laporan Mutasi, user menemukan item stok 0 tapi nilai ≠ 0.
2. Buka perbaikan nilai saldo, pilih item+gudang+akun.
3. Sistem menampilkan `Nilai Laporan` (nilai tersisa); user mengisi `Nilai Koreksi` (umumnya 0).
4. `Simpan` → sistem membuat record penyesuaian **dan jurnal**; saldo nilai kembali 0 di laporan mutasi.

### Perbaikan batch saldo/alokasi

1. Pilih gudang, tekan `Proses` — sistem memperbaiki saldo (atau alokasi) secara batch; hasil/penjelasan muncul di label `tDeskripsi`.

## Validasi yang terlihat static

- Tanggal selalu read-only — tidak ada backdate lewat UI.
- `Buku` dan `Selisih` read-only — user tidak bisa mengarang selisih; hanya qty fisik yang diinput.
- Item harus valid dari master (lookup + nama read-only).
- Akun penyesuaian dibatasi combo dari daftar perkiraan.
- Tidak ada bukti static adanya approval, second-user, atau password override untuk opname/hapus opname/perbaikan.

## Temuan paling relevan untuk jalur koreksi jujur

1. **Opname di Ketoko bukan sesi berlapis** (tidak ada count sheet, freeze, variance review, approval) — melainkan posting cepat per item atau import Excel. Tidak ada jejak user di list. Ini menjelaskan mengapa opname bukan alat investigasi yang kuat di Ketoko, dan mengapa pemilik selama ini memakai fake barang-masuk: **jalur koreksi yang benar tidak punya kategori alasan sama sekali** — tidak ada field "alasan selisih" (rusak/hilang/expired/koreksi admin) di form opname maupun di perbaikan nilai.
2. **Hapus record opname tersedia tanpa edit** — integritas histori hitung fisik bergantung pada permission backend yang tidak terlihat.
3. **Perbaikan saldo dan alokasi adalah tombol batch satu-klik tanpa preview** — operasi maintenance berbahaya yang di UI tidak menunjukkan apa yang akan berubah sebelum dijalankan.
4. **Koreksi nilai adalah satu-satunya jalur yang jujur soal efek akuntansinya** — teks inline mengakui pembuatan jurnal. Pelajaran desain untuk KasirSendiri: jalur koreksi harus (a) berkategori alasan, (b) menampilkan preview dampak qty+nilai+jurnal, (c) mencatat user, dan (d) idealnya approval terpisah untuk penyesuaian di atas ambang.
5. Akun penampung selisih dipilih manual per record — artinya beban selisih opname bisa diarahkan ke akun berbeda-beda, mempersulit analisis shrinkage terpusat.

## Pertanyaan terbuka

- Apakah opname memposting penyesuaian stok langsung saat `Simpan`, atau menunggu proses lain?
- Bagaimana nilai selisih opname dihitung (qty selisih × HPP AVG saat itu?) dan ke akun mana jurnalnya?
- Apakah hapus record opname membalik penyesuaian stoknya?
- Apa exact yang dihitung ulang `perbaikansaldo` dan `perbaikanstokalokasi` — dan apakah ada log perubahannya?
- Kolom template Excel exact apa saja, dan bagaimana baris tidak valid ditangani (skip/gagal total)?
- Apakah ada permission terpisah untuk opname vs import vs perbaikan vs hapus?
- Apakah `Tampil` membuka list terfilter gudang/akun yang sedang dipilih?
- Bagaimana opname memperlakukan item batch (`KodeProd`/`TglExp`) — form opname tidak menampilkan field batch sama sekali, padahal retur dan penjualan punya; apakah selisih batch tidak bisa dikoreksi lewat opname?

## Runtime capture

Belum ada capture runtime untuk modul ini; semua dari evidence static BAML/managed. `lapitemopname.baml` (laporan opname), `saldoawal`, dan `stokminimum` ada di inventory sebagai layar terkait tetapi di luar scope dokumen ini — kandidat follow-up.
