# Panduan Owner

Panduan ini untuk owner/admin yang memeriksa approval, opname, piutang, fraud, dan backup harian. Ikuti data exact di layar. Jangan menyetujui angka yang tidak bisa Anda cocokkan.

> Menu dan tombol mengikuti izin akun. Bila tombol tidak terlihat atau pesan menyebut izin kurang, server memang menolak aksi itu untuk akun Anda. Jangan memakai akun orang lain.

## 1. Kebiasaan aman setiap hari

[SCREENSHOT: owner-beranda]

1. Masuk dengan akun owner/admin Anda sendiri.
2. Periksa nama pengguna, perangkat, dan lokasi di bagian atas layar.
3. Bekerjalah dari menu yang memang tersedia.
4. Untuk keputusan penting, baca payload/detail dulu. Jangan hanya membaca permintaan lisan kasir.
5. Setelah selesai, gunakan **Keluar** atau **Ganti pengguna** pada perangkat bersama.

## 2. Memeriksa dan memutuskan approval

[SCREENSHOT: owner-antrean-approval]

1. Buka menu **Persetujuan**.
2. Pada filter status, pilih **menunggu**. Filter lain yang tersedia adalah **disetujui**, **ditolak**, dan **kedaluwarsa**.
3. Tekan **Muat ulang** bila Anda baru saja diminta memeriksa approval.
4. Pada antrean, tekan **Detail** untuk approval yang dimaksud.

[SCREENSHOT: owner-detail-approval]

Periksa minimal:

- **Aksi** dan kode action type.
- **Peminta**, **perangkat peminta**, dan **lokasi peminta**.
- **Alasan permintaan**.
- **Kedaluwarsa**.
- **Hash payload**.
- Untuk `sale.price_override`, baca **Ringkasan override harga penjualan**: lokasi, sesi laci, item, qty, harga list, harga diminta, diskon, total selisih server, dan pembayaran yang terikat payload.

Layar hanya punya ringkasan khusus untuk `sale.price_override`. Untuk action type lain, layar menampilkan peringatan bahwa renderer ringkasan khusus belum ada. Dalam kondisi itu:

- minta peminta menunjukkan payload exact (rincian persis permintaan) dari layar asal;
- cocokkan nomor dokumen/sesi, versi, hash, jumlah baris, total variance, dan alasan bila tersedia;
- jika tidak bisa dicocokkan, jangan setujui.

Peminta tidak dapat memutuskan approvalnya sendiri. Form keputusan juga disembunyikan bila akun Anda tidak punya izin memutuskan action type tersebut.

### Menyimpan keputusan

[SCREENSHOT: owner-keputusan-approval]

1. Pilih **Setujui** atau **Tolak**.
2. Isi **Alasan keputusan**. Ini wajib.
3. Isi **Password Anda** untuk reautentikasi.
4. Tekan **Simpan keputusan**.

Bila Anda menyetujui, layar dapat menampilkan panel **Kode approval baru**.

[SCREENSHOT: owner-kode-approval]

- Kode tampil **hanya sekali** pada respons keputusan itu.
- Berikan kode hanya kepada peminta yang benar, segera.
- Detail approval tidak dapat membaca ulang kode setelah tampilan ditutup.
- Setelah kode diberikan, tekan **Sudah diberikan, hapus tampilan kode**.

Jangan meminta kasir melanjutkan transaksi dengan Approval ID/kode dari payload yang berbeda. Approval mengikat payload exact dan teraudit.

## 3. Menjalankan stock opname

[SCREENSHOT: owner-opname-daftar]

Opname berjalan bertahap: draft → hitung → review → disetujui → posting. Status dan tombol mengikuti izin akun.

### Membuat sesi

[SCREENSHOT: owner-opname-sesi-baru]

1. Buka menu **Opname**.
2. Tekan **Sesi baru**.
3. Pilih **Lokasi**.
4. Pilih **Mode**:
   - **Blind count**: penghitung tanpa izin review tidak melihat qty buku.
   - **Visible count**: qty buku dapat terlihat sesuai izin.
5. Centang item yang akan dihitung. Bila tidak ada item yang dipilih, sesi mencakup semua item.
6. Tekan **Buat draft**.
7. Buka dokumen sesi, lalu tekan **Aktifkan** bila masih berstatus draft.

### Mengisi hitungan

[SCREENSHOT: owner-opname-hitung]

1. Pada setiap baris item, isi qty fisik di kolom **Hitung**.
2. Format qty memakai titik desimal, bukan koma, dengan maksimal 6 angka di belakang titik. Contoh: `1.5` atau `0.125`.
3. Ingat: **kosong bukan nol**. Bila qty fisik benar-benar nol, centang **benar-benar nol**.
4. Isi **Catatan** bila ada temuan.
5. Tekan **Simpan** pada baris tersebut.
6. Jika hasil jaringan tidak diketahui, jangan mengisi ulang qty baru. Tekan **Simpan ulang** agar kunci anti-duplikat yang sama dipakai dan hitungan tidak tercatat ganda.
7. Pastikan progress sesi menunjukkan semua baris sudah dihitung, misalnya `20/20`.
8. Tekan **Kirim review**.

### Review selisih

[SCREENSHOT: owner-opname-review]

1. Pada status `in_review`, periksa baris satu per satu.
2. Kolom **Buku**, **Variance**, dan **Nilai** dapat tersembunyi atau tidak tersedia tergantung mode dan izin.
3. Untuk setiap baris, pilih tindakan yang benar:
   - **Terima** bila hitungan diterima.
   - **Exclude** bila baris dikeluarkan dari penyesuaian.
   - **Recount** bila item harus dihitung ulang. Recount memerlukan catatan/alasan.
4. Pilih **Alasan review** yang sesuai: **Selisih opname**, **Rusak**, **Hilang**, **Expired**, **Koreksi admin**, atau **Lainnya**. Isi **Catatan/alasan review** bila perlu; untuk **Recount**, catatan ini wajib.
5. Setelah review selesai, tekan **Setujui review**.

### Posting opname

[SCREENSHOT: owner-opname-posting]

1. Pastikan status sesi `approved`.
2. Isi **Alasan posting/pembatalan**. Ini wajib.
3. Periksa kembali total variance dan daftar baris.
4. Tekan **Posting**.

Bila server meminta approval:

[SCREENSHOT: owner-opname-approval]

1. Layar opname menampilkan payload approval: dokumen, sesi, versi sesi, hash review, jumlah baris, jumlah penyesuaian nonzero, total variance, dan alasan.
2. Buka tautan **Buka approval di UX Persetujuan** bila tautan itu tersedia. Bila tidak tersedia, baca pesan pada panel; akun mungkin tidak punya hak membuat permintaan approval atau permintaan belum terkonfirmasi server. Serahkan payload exact yang sama ke approver/teknisi; jangan membuat payload berbeda.
3. Putuskan approval hanya bila payload exact cocok.
4. Setelah disetujui, kembali ke opname.
5. Isi **Approval ID** dan **Kode approval**.
6. Tekan **Posting** lagi.

Untuk membatalkan sesi, isi alasan lalu tekan **Batalkan**. Tombol berubah menjadi **Konfirmasi batalkan**; tekan sekali lagi hanya bila benar-benar ingin membatalkan.

## 4. Memantau dan menindaklanjuti piutang

[SCREENSHOT: owner-piutang-digest]

Buka menu **Piutang**.

Layar ini adalah permukaan pengingat dan tindak lanjut. Kalimat di layar menyatakan bahwa layar ini **tidak mengisi atau mengubah saldo piutang**; dokumen sumber tetap dikelola modul piutang inti.

Batasan penting pada versi aplikasi saat ini:

- Tidak ada form kasir untuk membuat penjualan kredit/piutang pada versi aplikasi saat ini.
- Tidak ada form kasir/backoffice untuk menerima pembayaran piutang dari layar ini.
- Tidak ada form reversal pembayaran piutang dari layar ini.
- Jangan menganggap pembayaran piutang sudah tercatat hanya karena follow-up ditulis.
- Bila pelanggan membayar piutang, catat tindakan nyata sesuai prosedur implementasi yang sah. Bila belum ada layar operasional untuk itu, eskalasikan ke teknisi/implementer; jangan mengarang jurnal manual.

### Membaca digest

1. Pilih **Lokasi**.
2. Periksa ringkasan bucket: H-7, H-1, jatuh tempo, dan overdue.
3. Baca bagian **Prioritas follow-up** untuk pelanggan dengan nominal dan overdue tertua.
4. Baca **Dokumen dalam bucket** untuk invoice, pelanggan, jatuh tempo, sisa, dan status.
5. Bila muncul **Sumber piutang belum tersedia**, jangan menganggap piutang kosong. Integrasi sumber belum siap; angka dokumen menunggu sumber.

### Mencatat tindak lanjut

[SCREENSHOT: owner-piutang-followup]

1. Pada form **Catat tindak lanjut**, pilih invoice.
2. Pilih outcome exact yang sesuai: **Sudah dihubungi**, **Janji bayar**, **Minta invoice**, **Sengketa**, **Tidak ada respons**, atau **Lainnya**.
3. Bila memilih janji bayar, isi **Tanggal janji bayar**.
4. Isi catatan.
5. Tekan **Catat follow-up**.

### Menunda pengingat

1. Pada form **Tunda pengingat**, pilih target **Invoice** atau **Pelanggan**.
2. Isi ID target dari daftar yang tersedia.
3. Isi **Snooze sampai** dan **Alasan**.
4. Tekan **Simpan snooze**.

### Konfigurasi dan recipient

[SCREENSHOT: owner-piutang-konfigurasi]

Bila akun Anda punya izin konfigurasi:

- Atur zona waktu, jam kirim, privacy, dan bucket aktif, lalu tekan **Simpan konfigurasi**.
- Layar menyatakan jam kirim hanya tersimpan sebagai konfigurasi; bagian aplikasi ini tidak membuat atau mengubah Windows Task Scheduler. Penjadwalan aktual tetap mengikuti task/CLI yang disiapkan operator teknis.
- **Jalankan pengingat sekarang** mengirim Telegram nyata bila token server tersedia. Tombol meminta konfirmasi: tekan **Konfirmasi kirim sekarang** hanya bila memang ingin mengirim.

Untuk recipient, isi nama, privacy, scope lokasi, dan chat ID Telegram manual. **Cabut** recipient hanya setelah yakin; layar meminta **Konfirmasi cabut**. Histori recipient tetap tersimpan.

## 5. Review fraud

[SCREENSHOT: owner-fraud-kesehatan]

1. Buka menu **Fraud**.
2. Baca bagian **Kesehatan scan**:
   - `never_run`: belum ada scan.
   - `healthy`: scan terakhir selesai dan coverage terbaca.
   - `failed`: scan terakhir gagal.
   - `stale`: scan sudah kedaluwarsa atau belum pernah berhasil.
3. Bila perlu dan akun punya izin `fraud.scan`, tekan **Jalankan scan manual**.
4. Tunggu pesan hasil scan. Bila scan gagal, jangan memakai temuan lama seolah-olah evidence terbaru.

[SCREENSHOT: owner-fraud-daftar]

5. Pada daftar **Temuan fraud**, centang **Hanya belum direview** bila ingin fokus pada pekerjaan baru.
6. Tekan **Detail** pada temuan.
7. Baca rule, severity, coverage, observed value, threshold, window waktu, lokasi, actor scope, dan evidence source.
8. Tekan **Muat 100 temuan berikutnya** bila daftar masih memiliki halaman berikutnya.

[SCREENSHOT: owner-fraud-review]

9. Setelah investigasi, pilih disposition:
   - `reviewed` bila sudah ditinjau dan memang perlu ditindaklanjuti.
   - `false-positive` bila temuan bukan masalah nyata.
   - `escalated` bila harus dinaikkan ke owner/penyelidik lain.
10. Isi **Alasan review**. Ini wajib.
11. Tekan **Simpan disposition**.

Review fraud bersifat immutable: setelah tersimpan, review tidak dapat diedit atau dihapus. Layar tidak mengubah dokumen sumber; ia menambah event review dan audit. Jangan menandai false-positive hanya untuk membersihkan antrean.

## 6. Backup harian

[SCREENSHOT: owner-backup-inventaris]

Buka menu **Backup**.

Layar saat ini menyatakan:

- backup baru memakai paket protected v2 yang terenkripsi dan bertanda tangan;
- restore produksi **belum aktif**;
- tidak ada cloud, scheduler, aktivasi, replay/merge, atau restore produksi di surface ini;
- surface dipakai untuk backup manual, inventaris, verifikasi, dan uji restore file non-produksi.

### Prosedur harian yang aman di UI saat ini

1. Pastikan laptop/PC kasir menyala normal dan media lokal yang aman tersedia.
2. Buka **Backup**.
3. Jika tombol **Buat backup manual** tidak aktif dan muncul pesan kunci penandatanganan/dependensi proteksi belum siap, berhenti. Aplikasi sengaja menolak demi keamanan. Selesaikan penyiapan kunci penandatanganan bersama teknisi/implementer; jangan mencoba menyalin database manual.
4. Tekan **Buat backup manual**.
5. Tunggu sampai backup baru muncul di inventaris.
6. Catat waktu dan ID backup pada buku/checklist harian toko.
7. Pada backup terbaru, tekan **Verifikasi snapshot**.
8. Pastikan pesan hasil menyebut **Verifikasi snapshot lulus**. Bila gagal atau terblokir, backup itu tidak boleh dianggap aman.
9. Secara berkala, bila dijadwalkan owner, tekan **Uji restore file non-produksi**. Ini hanya uji file di luar produksi; tidak ada data produksi yang diganti.

### Hal yang tidak boleh dilakukan

[SCREENSHOT: owner-backup-batasan]

- Jangan menyalin file `.sqlite`, `-wal`, `-shm`, atau `-journal` secara manual.
- Jangan mengedit isi backup, manifest, signature, atau checksum.
- Jangan menganggap backup aman hanya karena file terlihat ada.
- Bila tombol/form **Buat salinan lokal** nonaktif untuk backup protected v2, jangan mencari cara copy manual; layar memang menolak salinan plaintext lokal.
- Jangan menganggap uji restore non-produksi sebagai bukti restore produksi sudah aktif.

Untuk rotasi USB dan keadaan darurat, ikuti `panduan-darurat.md`. Jika layar tidak menyediakan langkah yang Anda butuhkan, berhenti dan eskalasikan; jangan berimprovisasi pada file data.

## 7. Checklist akhir hari owner

[SCREENSHOT: owner-checklist-harian]

1. Semua selisih laci kasir sudah dicatat dan ditindaklanjuti.
2. Approval status **menunggu** sudah diperiksa.
3. Opname yang sedang berjalan tidak berhenti tanpa alasan.
4. Digest piutang sudah dibaca; follow-up penting sudah dicatat.
5. Fraud scan tidak dalam keadaan `failed` atau `stale` tanpa tindakan.
6. Backup manual terbaru dibuat dan verifikasi snapshot **lulus**.
7. Masalah yang belum selesai dicatat untuk eskalasi, bukan diselesaikan dengan mengubah data di luar aplikasi.
