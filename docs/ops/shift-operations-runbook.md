# Runbook Operasi Shift Kasir — Harian, Mingguan, Bulanan

**Untuk:** kasir, operator toko, admin, dan owner yang tidak bekerja sebagai programmer.  
**Berlaku pada:** HEAD `cda1bab7543972058387e7589a914d3402a0e0d8` (`cda1bab`, 2026-12-16).  
**Dokumen pendamping:** `docs/panduan-operator/panduan-kasir.md`, `docs/panduan-operator/panduan-owner.md`, `docs/panduan-operator/panduan-darurat.md`, `docs/ops/backup-operations-runbook.md`, dan `docs/ops/fraud-operations-runbook.md`.

Runbook ini adalah prosedur kerja harian. Ia tidak menggantikan runbook backup/fraud yang lebih rinci. Bila layar berbeda dari dokumen ini, **berhenti dan laporkan ke owner/admin**; jangan mengarang langkah di luar aplikasi.

## Kamus singkat

- **HEAD**: versi aplikasi persis yang sedang dibahas.
- **Server lokal**: program KasirSendiri yang berjalan di mesin toko. Kasir tidak bisa menyimpan transaksi tanpa server ini.
- **Eskalasi**: laporkan ke owner/admin/teknisi yang berwenang. Jangan mencoba akun atau cara lain sendiri.
- **Posted immutable**: dokumen sudah tersimpan resmi dan tidak bisa diedit/dihapus dari layar kasir.
- **Reversal/retur**: cara resmi memperbaiki transaksi yang sudah tersimpan, bukan menghapus dokumen lama.
- **Settlement**: kepastian uang non-tunai benar-benar masuk ke bank/e-money. Bukti foto bukan settlement.
- **Mutasi**: daftar uang masuk/keluar dari bank atau e-money.
- **Provider**: penyedia layanan pembayaran, misalnya bank atau penyedia QRIS.
- **Approval**: persetujuan resmi dari owner/akun yang berwenang.
- **Scope**: batas pemakaian data, misalnya hanya untuk user/device/lokasi/sesi laci tertentu.
- **Draft**: isian kasir yang belum disimpan sebagai penjualan.
- **Variance/selisih**: perbedaan uang tunai fisik dengan jumlah yang menurut sistem seharusnya ada.
- **Fraud finding**: tanda mencurigakan yang ditemukan sistem. Ini bukan vonis bersalah.
- **Evidence**: bukti digital atau file pendukung.
- **Endpoint/API**: alamat teknis untuk operator/programmer. Kasir dan owner non-teknis tidak perlu menjalankannya.

Nama tombol, kolom, path, command, pesan error, dan nilai teknis ditulis exact agar sama dengan aplikasi. Gunakan kamus ini untuk artinya; jangan mengganti tulisan exact di layar.

## 1. Prinsip utama yang tidak boleh dilanggar

1. **Pakai akun masing-masing.** Menu dan tombol mengikuti izin akun. Jangan memakai akun orang lain.
2. **Server lokal harus hidup.** Pada HEAD ini tidak ada mode offline yang menyimpan penjualan untuk dikirim nanti. Bila server mati, berhenti dulu.
3. **Dokumen posted immutable.** Artinya penjualan dan retur yang sudah tersimpan tidak diedit/dihapus dari layar kasir. Koreksi memakai retur/reversal resmi.
4. **Tidak ada perbaikan database manual.** Jangan menyalin/mengedit/menghapus file `.sqlite`, `-wal`, `-shm`, `-journal`, backup, manifest, checksum, atau signature.
5. **Satu keraguan berarti berhenti.** Terutama bila koneksi putus tepat saat menyimpan, jangan input ulang sebelum owner/admin memeriksa riwayat.

## 2. Peta izin bawaan yang penting

Daftar ini adalah izin awal aplikasi. Owner dapat mengubahnya. Pada HEAD bawaan, isinya adalah:

| Pekerjaan | Cashier bawaan | Admin bawaan | Owner bawaan |
|---|---:|---:|---:|
| Membuka menu **Kasir** | Ya (`sale.create`/`drawer.*`) | Ya | Ya |
| **Buka Laci** / **Tutup Laci** milik sendiri | Ya (`drawer.open`, `drawer.close`) | Ya | Ya |
| Menutup laci orang lain | Tidak | Tidak | Ya (`drawer.close_other`) |
| Membuat penjualan normal | Ya (`sale.create`) | Ya | Ya |
| Membuka menu **Retur** dan membuat draft retur | Ya (`sales_return.read`, `sales_return.create`) | Hanya baca retur/klaim bawaan; tidak punya `sales_return.create` | Ya |
| Otoritas settlement refund cash/non-cash | **Tidak** (`sales_return.refund.cash/external` tidak ada) | Tidak | Ya |
| Meminta approval | Ya (`approval.request`) | Ya | Ya |
| Memutus approval retur | Tidak | Tidak kecuali izin ditambah | Ya (`approval.decide.sales_return.create`) |
| Membaca menu **Audit** | Tidak | Tidak bawaan | Ya (`audit.read`) |
| Memutus selisih kas di **Akuntansi** | Tidak | Tidak bawaan | Ya (`accounting.reconciliation.decide`) |
| Menu **Backup**, **Fraud**, export akuntansi | Tidak | Terbatas/tidak sesuai modul | Ya |

Artinya dalam praktik: **pada izin bawaan, retur oleh kasir hampir selalu memerlukan approval** karena kasir tidak memiliki izin settlement refund. Jika owner sudah mengubah permission, tetap server dan kebijakan approval yang menentukan.

## 3. Sebelum shift: buka toko dan buka laci

### 3.1 Masuk aplikasi

1. Buka aplikasi KasirSendiri di perangkat kasir.
2. Pada layar **Masuk ke toko**, isi **Username** dan **Password**, lalu tekan **Masuk**.
3. Bila bagian **PIN cepat kasir** tampil, kasir terdaftar dapat mengisi **Username** dan **PIN**, lalu tekan **Masuk dengan PIN**.
4. Bila muncul **Ganti password wajib**, selesaikan dulu; aplikasi tidak membuka modul lain sebelum password diganti.
5. Di bagian atas layar, periksa nama akun, jenis perangkat, ID perangkat, dan lokasi. Jika bukan akun/perangkat yang benar, tekan **Keluar** dan laporkan.

### 3.2 Verifikasi laci dan modal awal

1. Buka menu **Kasir**.
2. Periksa **Lokasi kerja**. Pilih lokasi lain hanya bila memang tersedia dan sesuai tempat Anda bekerja.
3. Lihat panel **Sesi laci**:
   - Bila sudah ada `Sesi laci #...`, periksa lokasi dan ID kasir pemilik sesi. Jangan memakai sesi yang tidak jelas.
   - Bila pemilik sesi bukan Anda dan layar hanya menjelaskan bahwa akun tidak punya izin menutup sesi, hubungi owner. Cashier/admin bawaan tidak punya `drawer.close_other`.
4. Bila belum ada sesi, hitung uang tunai fisik awal. Pisahkan bila perlu menurut kebijakan toko, tetapi aplikasi hanya meminta **total rupiah**; tidak ada form hitung per lembar/koin.
5. Cocokkan total dengan modal awal yang owner tetapkan di luar aplikasi. Bila tidak cocok, jangan buka shift dulu; laporkan owner.
6. Isi total pada **Modal awal**, lalu tekan **Buka Laci**.
7. Setelah berhasil, panel menampilkan `Sesi laci #...`, lokasi, kasir pemilik, dan **Modal awal**.

Jika muncul `Akun ini tidak punya izin membuka laci.` atau `Sesi laci tidak tersedia`, artinya akun/lokasi/perangkat tidak cocok dengan izin yang diberikan. Laporkan ke owner/admin. Jangan mencoba akun lain.

## 4. Selama shift: transaksi normal

### 4.1 Scan dan item

1. Pastikan sesi laci sudah terbuka.
2. Isi **Scan / kode item** dengan barcode/kode exact.
3. Periksa **Qty**. Qty dapat memakai titik atau koma desimal, maksimal 6 angka desimal.
4. Tekan **Tambah**.
5. Periksa tabel: **Kode**, **Item**, **Qty**, **Harga**, **Diskon %**, **Subtotal**.

Batasan penting HEAD:

- Memasukkan item yang sama akan **mengganti qty lama dengan qty terakhir**, bukan menambah. Isi qty total item itu.
- Tidak ada tombol edit/hapus per baris.
- Jika salah item/qty sebelum disimpan, masukkan item yang sama dengan qty total yang benar, atau kosongkan seluruh draft.
- Untuk membatalkan seluruh draft, tekan **Kosongkan draft**, lalu tekan lagi **Konfirmasi kosongkan**.
- Kasir tidak dapat mengubah harga/diskon dari layar Kasir. Kolom harga/diskon tampil di tabel, tetapi nilai berasal dari katalog dan diskon draft adalah `0`. Jangan menjanjikan harga khusus. Hentikan transaksi dan panggil owner/admin.

### 4.2 Pembayaran

1. Pada panel **Pembayaran**, isi **Nominal** pada kanal yang benar. Kanal bawaan: **Tunai**, **QRIS**, dan **Transfer/Debit**.
2. Untuk kanal yang memerlukan settlement, pilih **Bank / Settlement** yang benar. Label pilihan kosong adalah `Pilih bank`.
3. Pembayaran boleh dibagi antar kanal, misalnya sebagian Tunai dan sebagian Transfer/Debit.
4. Periksa ringkasan:
   - **Total belanja**
   - **Total bayar**
   - **Kurang**
   - **Kembali**
5. Bila **Kurang** bukan nol, pembayaran belum cukup. Perbaiki sebelum menyimpan.
6. Tekan **Simpan Penjualan**.
7. Setelah berhasil, layar menampilkan `Penjualan ... tersimpan. Total bayar ... Kembalian ...` Berikan kembalian sesuai angka **Kembali**.

Batasan penting:

- Kanal **Kredit/Piutang** tidak ditampilkan sebagai kanal pembayaran kasir pada HEAD karena kanal pembiayaan tidak termasuk daftar pembayaran moneter kasir. Jangan mencatat kredit sebagai Tunai/QRIS/Transfer. Eskalasi owner/admin.
- Layar Kasir tidak menyediakan pemilihan pelanggan/jatuh tempo untuk penjualan kredit.

### 4.3 Bukti pembayaran non-tunai

Setelah penjualan berhasil dan ada pembayaran non-tunai, panel **Bukti pembayaran non-tunai** dapat muncul.

1. Tekan **Pilih file** atau **Foto bukti**.
2. Foto hanya area bukti pembayaran; hindari wajah/nomor HP yang tidak perlu.
3. Setelah preview siap, tekan **Upload bukti**.
4. Pesan **Bukti tersimpan — bukan konfirmasi settlement.** berarti file sudah terhubung, tetapi **bukan bukti uang benar-benar masuk bank/e-money**.

   Bahasa sederhananya: foto hanya bukti pendukung. Uang baru boleh dianggap masuk setelah owner/admin memeriksa mutasi atau laporan provider.
5. Bila upload gagal, gunakan **Coba lagi** bila tersedia. Jangan menganggap settlement valid hanya karena pelanggan menunjukkan layar berhasil.

## 5. Draft, parkir, refresh, dan ganti pengguna

### 5.1 Apa yang ada pada HEAD

Kasir memiliki **draft otomatis lokal**, bukan fitur parkir struk penuh.

- Draft menyimpan item, qty, nominal pembayaran mentah, pilihan bank, dan key submit. Draft itu hanya berlaku untuk scope `user/device/lokasi/sesi laci` yang sama. Dalam bahasa sederhana: draft milik satu akun, satu perangkat, satu lokasi, dan satu sesi laci.
- Tidak ada tombol `Parkir`, daftar banyak transaksi terparkir, nama pelanggan untuk draft, atau pemanggilan struk parkir dari server.
- Jadi jangan menjalankan prosedur “parkir struk” ala POS lain. Pada HEAD hanya ada satu draft aktif per scope. Draft itu dibuat untuk melanjutkan pekerjaan setelah gangguan, bukan untuk menyimpan banyak struk parkir.

### 5.2 Bila browser refresh atau aplikasi tertutup

1. Masuk lagi dengan akun yang sama pada perangkat/lokasi/sesi yang sama.
2. Bila draft cocok, banner **Draft kasir dipulihkan.** tampil.
3. Baca jumlah baris yang dipulihkan dan waktu `Disimpan ...`.
4. Pilih:
   - **Lanjutkan draft** setelah memeriksa item, total, dan pembayaran; atau
   - **Hapus draft** bila draft memang tidak boleh dipakai.
5. Periksa ulang sebelum menekan **Simpan Penjualan**. Harga preview mengikuti katalog terbaru; baris yang harga exact-nya tidak tersedia tidak dipulihkan dan dihitung sebagai baris yang terdrop.

### 5.3 Bila layar terkunci atau ganti pengguna

- **Ganti pengguna** mengunci layar untuk serah terima. Isian pemilik akun tetap berada di balik layar; masuk lagi dengan akun yang sama untuk melanjutkan.
- Akun lain membuka workspace bersih dan tidak dapat memulihkan draft milik orang lain.
- **Keluar** membersihkan durable draft kasir milik user pada perangkat itu.
- Pada layar terkunci, tombol **Keluar dan buang isian** berbahaya. Setelah ditekan sekali berubah menjadi `Isian akan dibuang. Klik lagi untuk keluar.` Jangan gunakan kecuali memang harus membuang isian.

## 6. Bila koneksi/server bermasalah — bukan mode offline

Pada HEAD tidak ada indikator “mode offline” dan tidak ada antrean penjualan offline. Setiap simpan tetap membutuhkan server lokal.

### 6.1 Server mati sebelum transaksi dikirim

1. Jika **Simpan Penjualan** gagal karena server tidak terhubung, jangan refresh dulu selama masih aman.
2. Biarkan draft tetap di layar.
3. Setelah server hidup, tekan **Simpan Penjualan** lagi pada draft yang sama.
4. Bila browser sudah refresh/mati, buka kembali Kasir dan periksa banner **Draft kasir dipulihkan.**

### 6.2 Koneksi putus saat menyimpan — status tidak jelas

Pesan HEAD dapat berbunyi:

> `Koneksi/timeout terputus sebelum status transaksi diketahui. Transaksi mungkin sudah tersimpan di server. Periksa riwayat penjualan sebelum input ulang; bila tidak ada catatan penjualan untuk draft ini, lanjutkan draft yang sama.`

Arti pesan itu sederhana: aplikasi tidak tahu apakah transaksi sudah tersimpan atau belum. Jangan membuat transaksi kedua sebelum riwayat diperiksa.

Ikuti persis:

1. **Jangan input ulang sebagai transaksi baru.**
2. Catat jam, item, total, nominal pembayaran, dan nama pelanggan bila ada di buku darurat.
3. Bila akun punya `audit.read`, tekan tautan **Buka riwayat penjualan**. Cashier bawaan tidak punya `audit.read`, jadi biasanya layar menyuruh meminta owner/admin.
4. Owner/admin memeriksa menu **Audit** dengan filter penjualan. Bila penjualan draft itu sudah ada, jangan simpan ulang; lanjutkan penyelesaian operasional berdasarkan dokumen yang ada.
5. Bila tidak ada penjualan yang cocok, lanjutkan **draft yang sama**. Key submit adalah bagian draft agar retry tidak menjadi transaksi ganda.
6. Bila listrik/perangkat bermasalah, ikuti `docs/panduan-operator/panduan-darurat.md`.

## 7. Retur dan refund dengan approval

### 7.1 Kapan retur dipakai

Gunakan menu **Retur** bila transaksi sudah tersimpan dan pelanggan mengembalikan barang atau refund harus dicatat. Retur tidak menghapus struk asal. Retur membuat dokumen immutable baru, yaitu catatan resmi baru yang tidak bisa diedit/dihapus.

### 7.2 Langkah kasir/operator

1. Buka menu **Retur**.
2. Isi **Nomor struk** persis, lalu periksa **Lokasi kerja**.
3. Tekan **Cari struk**.
4. Periksa ringkasan: **Tanggal struk**, **Total struk**, **Total dibayar**, **Lokasi struk**.
5. Pada tabel item, centang item yang diretur.
6. Isi **Qty retur** tidak melebihi kolom **Sisa**.
7. Pilih **Kondisi**:
   - `Layak jual` untuk barang yang dapat dijual lagi;
   - `Rusak` untuk barang tidak layak jual.
8. Isi **Inspeksi** bila perlu.
9. Pada **Settlement refund**, pilih **Kanal settlement** yang berasal dari pembayaran struk.
10. Isi **Kategori alasan** dan **Catatan alasan**. Catatan wajib.
11. Tekan **Simpan Retur**.

Bila struk tidak eligible, layar menjelaskan alasan. Berhenti; jangan mencatat retur manual di luar aplikasi.

### 7.3 Aturan settlement refund

- **Tunai dari laci** memerlukan sesi laci terbuka pada lokasi struk. Server memeriksa tiga hal: sesi itu milik akun yang sama, perangkat yang sama, dan saldo kas cukup. Jangan mencoba refund tunai dari sesi orang lain.
- **Non-tunai** menjadi `klaim pembayaran eksternal` sampai owner/admin memverifikasi pembayaran nyata. Ini bukan transfer otomatis ke pelanggan.
- Refund non-tunai harus ditindaklanjuti di **Retur Admin**, bukan dianggap selesai begitu retur tersimpan.

### 7.4 Bila muncul `Approval retur diperlukan`

1. Baca payload exact: struk asal, lokasi, sesi laci, total refund server, alasan, item, qty, kondisi, dan settlement.
2. Tekan **Buat permintaan approval**. Bila permintaan berhasil dibuat, **Approval ID** pada dialog kasir terisi otomatis.
3. Beri tahu owner/approver.
4. Owner membuka menu **Persetujuan**, memilih status **menunggu**, tekan **Detail**, dan memeriksa payload.
5. Bila setuju, owner memilih **Setujui**, mengisi **Alasan keputusan** dan **Password Anda**, lalu menekan **Simpan keputusan**.
6. Owner memberikan kode pada panel **Kode approval baru** kepada kasir. Kode hanya tampil sekali. Setelah diberikan, owner menekan **Sudah diberikan, hapus tampilan kode**. Bila **Approval ID** kosong, cocokkan ID permintaan pada detail approval; jangan menebak.
7. Kasir mengisi **Kode approval** (dan **Approval ID** bila belum terisi), lalu menekan **Simpan retur dengan approval**.
8. Jika isian perlu berubah, tekan **Kembali ke isian**, perbaiki, dan ulangi. Jangan memakai approval untuk payload berbeda.

Setelah sukses, layar menampilkan **Retur tersimpan immutable**, nomor referensi, total refund exact server, dan journal. Tekan **Retur baru** untuk retur berikutnya.

## 8. Menangani dispute pelanggan

Gunakan aturan aman berikut.

| Situasi | Yang boleh dilakukan | Yang tidak boleh |
|---|---|---|
| Salah item/qty **sebelum** simpan | Perbaiki dengan scan item sama dan qty total benar, atau **Kosongkan draft** → **Konfirmasi kosongkan** | Menekan **Simpan Penjualan** lalu berharap bisa edit |
| Harga/diskon dipersoalkan sebelum simpan | Hentikan transaksi, panggil owner/admin | Mengubah harga manual di luar aplikasi atau mencatat kanal yang salah |
| Transaksi sudah tersimpan | Gunakan **Retur** bila barang/refund harus dibalik | Menghapus/mengedit struk, membuat retur kertas sebagai pengganti aplikasi |
| Pelanggan tidak membawa nomor struk | Cari struk melalui owner/admin bila memungkinkan; retur UI memerlukan **Nomor struk** | Membuat retur tanpa struk. `sales_return.unanchored.create` masih reserved/future, bukan fitur operator |
| Bukti QRIS/transfer dipertanyakan | Ambil/upload bukti bila panel tersedia, lalu eskalasi owner untuk cek mutasi/provider | Menganggap foto bukti sebagai konfirmasi settlement |
| Pelanggan minta kredit/piutang | Hentikan dan eskalasi owner/admin | Mencatat sebagai Tunai/QRIS/Transfer agar transaksi selesai |
| Pelanggan minta refund non-tunai | Buat retur settlement non-tunai dengan approval, jelaskan bahwa klaim harus diverifikasi owner | Menjanjikan uang langsung kembali otomatis |

## 9. Tutup shift: hitung laci, variance, handover

### 9.1 Persiapan sebelum tutup

1. Selesaikan atau batalkan transaksi yang masih di draft. Draft terikat pada `user/device/lokasi/sesi laci`; setelah sesi ditutup, draft lama tidak menjadi draft shift baru.
2. Pastikan refund/retur yang sedang berjalan sudah selesai atau jelas status approvalnya.
3. Pastikan upload bukti pembayaran penting sudah selesai. Pending upload bukti memicu peringatan saat meninggalkan halaman.

### 9.2 Tutup laci

1. Hitung seluruh uang tunai fisik di laci. Jangan memasukkan saldo QRIS/transfer ke hitungan cash.
2. Di menu **Kasir**, isi jumlah itu pada **Hitung fisik**.
3. Tekan **Tutup Laci**.
4. Baca laporan:
   - `seharusnya` = uang cash yang menurut sistem harus ada;
   - `hitung fisik` = jumlah yang Anda hitung;
   - `selisih` = hitung fisik dikurangi seharusnya.
5. Selisih negatif berarti cash kurang; selisih positif berarti cash lebih.
6. Catat nomor sesi dan tiga angka tersebut di buku shift sebelum meninggalkan layar. Pada HEAD tidak ada tombol print/Z-report khusus di panel tutup laci.
7. Jika selisih bukan nol, laporkan ke owner sebelum pulang. Jangan menutupi dengan uang pribadi atau menyesuaikan angka hitungan.

### 9.3 Handover

- Untuk serah terima di perangkat yang sama, tekan **Ganti pengguna**.
- Untuk benar-benar selesai, tekan **Keluar**. Ingat: **Keluar** membersihkan durable draft kasir user itu pada perangkat.
- Jangan memakai **Keluar dan buang isian** kecuali memang disuruh owner dan isian boleh dibuang.
- Serahkan catatan: nomor sesi laci, modal awal, hitung fisik, selisih, refund/approval yang masih menunggu, gangguan koneksi, dan transaksi status tidak jelas.

## 10. Owner/admin: variance check setelah tutup shift

Owner bawaan membuka menu **Akuntansi**.

1. Periksa panel **Pengecualian selisih kas**. Daftar menampilkan sesi kas yang sudah tutup dan belum punya keputusan aktif; kolomnya **Sesi kas**, **Lokasi**, **Ekspektasi**, **Hitung**, **Selisih**, **Ditutup**.
2. Tekan **Putuskan** pada sesi yang diperiksa.
3. Cocokkan angka dengan catatan handover kasir.
4. Pada **Keputusan**, pilih sesuai tanda:
   - `terima kekurangan kas` untuk selisih negatif;
   - `terima kelebihan kas` untuk selisih positif;
   - `tidak ada selisih` untuk nol.
5. Isi **Alasan** yang spesifik, misalnya hasil hitung ulang, kesalahan kembalian yang ditemukan, atau keputusan investigasi. Alasan wajib.
6. Bila kebijakan meminta, isi **Approval ID (bila diminta kebijakan)** dan **Kode approval**.
7. Tekan **Simpan keputusan**.
8. Jangan memilih `tidak ada selisih` untuk membuat antrean hilang. Server menolak keputusan yang tidak cocok dengan tanda selisih, tetapi alasan tetap tanggung jawab owner.

Cashier bawaan tidak dapat melakukan langkah ini. Admin bawaan juga tidak memiliki izin keputusan rekonsiliasi kecuali owner menambahkannya.

## 11. Tugas owner mingguan

Jadwal persis mengikuti keputusan toko; minimum aman berikut mengacu runbook backup/fraud.

### 11.1 Backup dan restore drill — mingguan

1. Buka menu **Backup**.
2. Tekan **Muat ulang** dan pastikan ada backup terbaru.
3. Pada backup terbaru tekan **Verifikasi snapshot**. Hasil harus berbunyi `Verifikasi snapshot lulus`. Bila gagal/terblokir, backup itu tidak boleh dianggap aman.
4. Jalankan **Uji restore file non-produksi** sesuai jadwal owner. Hasil harus lulus. Ini tidak mengganti data produksi, tetapi juga bukan bukti restore produksi sudah aktif.
5. Periksa rotasi USB/offsite mengikuti `docs/ops/backup-operations-runbook.md`. UI **Backup** pada HEAD tidak menyediakan copy protected ke USB/offsite. Tombol **Buat salinan lokal** dapat nonaktif untuk protected v2 karena salinan plaintext memang ditolak. Bahasa sederhananya: aplikasi sengaja melarang copy yang tidak terlindungi. Jangan copy database/package manual.
6. Bila tombol **Buat backup manual** nonaktif karena kunci/dependensi belum siap, berhenti dan selesaikan key custody dengan teknisi/implementer.

### 11.2 Fraud review — mingguan, lebih cepat bila critical

1. Buka menu **Fraud**.
2. Baca **Kesehatan scan**: **State**, **Coverage**, **Scan terakhir**, **Status terakhir**, **Mulai**, **Selesai**.
3. Jangan menyimpulkan “bersih” bila state `failed`, `stale`, atau coverage tidak lengkap.
4. Bila berwenang, tekan **Jalankan scan manual**. Tidak ada bukti scheduler fraud otomatis berjalan pada HEAD.
5. Centang **Hanya belum direview**.
6. Untuk setiap temuan, tekan **Detail** dan baca **Rule**, **Severity**, **Observed**, **Threshold**, **Window**, **Evidence source**, dan **Review terakhir**. Arti cepatnya: aturan apa yang bunyi, seberapa berat, apa yang dilihat sistem, batasnya apa, pada rentang waktu apa, dari bukti apa, dan siapa terakhir meninjaunya.
7. Isi **Disposition review** dengan `reviewed`, `false-positive`, atau `escalated`; isi **Alasan review** spesifik; tekan **Simpan disposition**.
8. Ingat: **Hanya belum direview** hanya berarti belum pernah punya review. Temuan yang sudah `escalated` hilang dari filter itu meskipun kasus belum selesai. Untuk eskalasi, gunakan daftar tanpa filter/audit dan catatan follow-up.
9. Ikuti detail dan jebakan pada `docs/ops/fraud-operations-runbook.md`; jangan menjadikan finding sebagai vonis tanpa evidence.

### 11.3 Klaim refund non-tunai — mingguan atau lebih sering bila ada retur

1. Buka menu **Retur Admin**.
2. Pilih tab **Klaim terbuka**.
3. Pada klaim yang relevan tekan **Review & verifikasi**.
4. Cocokkan nominal dengan mutasi bank/export provider/bukti owner.
5. Pada detail retur, isi **Metode verifikasi**, **Referensi verifikasi**, dan **Alasan**.
6. Tekan **Verifikasi klaim**. Bila approval diminta, pakai approval untuk payload exact.
7. Jangan memverifikasi hanya karena ada foto; layar sendiri menyatakan bukti tidak otomatis memverifikasi klaim.

## 12. Tugas owner bulanan

### 12.1 Export laporan akuntansi

1. Buka menu **Akuntansi**.
2. Pilih laporan yang dibutuhkan, misalnya **Jurnal**, **Buku besar**, **Neraca saldo**, **Laba rugi**, **Neraca**, **Arus kas**, **Posisi kas/bank**, **Valuasi persediaan**, atau **Aging clearing** sesuai izin.
3. Isi periode/filter lalu tekan **Terapkan filter**.
4. Setelah data tampil, tekan **Export CSV** untuk arsip/akuntan. Tombol **Print** tersedia untuk cetak.
5. Simpan CSV di folder arsip owner yang terkendali. Jangan mengirim file berisi data toko/pelanggan ke pihak yang tidak berkepentingan.

Catatan grounding HEAD: export server authoritative tersedia untuk **Neraca saldo** dan **Laba rugi**; laporan lain masih dapat memakai export CSV sisi layar. Dari sisi operator cukup gunakan tombol **Export CSV** setelah laporan benar-benar tampil.

### 12.2 Export operasional lain bila dibutuhkan

- Menu **Piutang** menyediakan **Export CSV** untuk aging/open items sesuai filter lokasi.
- Menu **Stok** menyediakan **Export CSV** pada **Kartu Stok** setelah item/lokasi dipilih.
- Menu **Audit** pada HEAD memiliki filter dan detail, tetapi tidak ada tombol export di layar. Endpoint `GET /api/audit/export` memang ada untuk izin `audit.export`; itu bagian teknis. Operator non-teknis tidak perlu memakai endpoint manual. Bila owner membutuhkan export audit bulanan, minta teknisi menggunakan jalur resmi dan simpan output sebagai evidence.
- `backup.export` masih `reserved-future`; jangan mencoba “export backup” di luar prosedur backup runbook.

### 12.3 Rekap bulanan minimum owner

1. Semua sesi kas bulan itu punya keputusan selisih yang benar di **Akuntansi**.
2. Semua klaim refund non-tunai sudah `terverifikasi` atau punya alasan terbuka yang jelas.
3. Review fraud tidak menumpuk; eskalasi punya tindak lanjut tertulis.
4. Backup terbaru lulus verifikasi, restore-file drill terbaru lulus, dan media/offsite sesuai runbook backup.
5. Export CSV bulanan tersimpan di lokasi arsip yang disepakati.
6. Masalah berulang dicatat untuk perbaikan proses, bukan dikoreksi diam-diam di database.

## 13. Batas implementasi HEAD yang disengaja didokumentasikan, bukan diperbaiki di lane ini

1. Tidak ada fitur parkir struk multi-transaksi; hanya draft kasir lokal otomatis.
2. Tidak ada mode offline/queue penjualan.
3. Tidak ada edit/hapus baris item terpisah di Kasir.
4. Tidak ada input override harga/diskon di layar Kasir, walau permission/action approval `sale.price_override` dan renderer approval backend sudah ada.
5. Tidak ada retur tanpa struk untuk operator; `sales_return.unanchored.create` masih reserved/future.
6. Panel tutup laci tidak menyediakan print/Z-report.
7. Layar **Audit** tidak menyediakan tombol export meskipun endpoint `audit.export` ada.
8. UI **Backup** tidak menyediakan restore produksi atau copy protected ke perangkat lain; runbook backup menjelaskan jalur aman yang tersedia.
9. Draft kasir adalah hardening/continuity lokal, bukan enkripsi kuat. Jangan menyimpan rahasia di catatan pembayaran/draft.
10. Review fraud immutable; kesalahan disposition dikoreksi dengan review baru, bukan edit.

## 14. Checklist cepat untuk ditempel di kasir

### Buka shift

- [ ] Login dengan akun sendiri.
- [ ] Periksa nama, perangkat, lokasi.
- [ ] Hitung cash awal fisik.
- [ ] Isi **Modal awal**.
- [ ] Tekan **Buka Laci**.
- [ ] Pastikan `Sesi laci #...` benar.

### Selama shift

- [ ] Scan/kode exact, periksa qty total.
- [ ] Periksa **Total belanja**, **Total bayar**, **Kurang**, **Kembali**.
- [ ] Jangan simpan bila pembayaran kurang.
- [ ] Draft hanya recovery; bukan parkir multi-struk.
- [ ] Koneksi putus saat simpan = jangan input ulang; cek riwayat dulu.
- [ ] Retur/refund memakai menu **Retur** dan approval bila diminta.

### Tutup shift

- [ ] Selesaikan/kosongkan draft secara sadar.
- [ ] Hitung cash fisik.
- [ ] Isi **Hitung fisik**.
- [ ] Tekan **Tutup Laci**.
- [ ] Catat `seharusnya`, `hitung fisik`, `selisih`.
- [ ] Laporkan selisih/approval/dispute/gangguan koneksi.
- [ ] **Ganti pengguna** untuk handover atau **Keluar** bila selesai.
