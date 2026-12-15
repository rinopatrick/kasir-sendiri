# Panduan Darurat

Panduan ini dipakai saat listrik mati, laptop rusak, aplikasi tidak mau start, atau backup USB dibutuhkan. Prinsipnya satu: **jangan memperbaiki file data sendiri**.

Yang tidak boleh dilakukan tanpa teknisi/owner teknis:

- menyalin atau menghapus file `.sqlite`, `-wal`, `-shm`, atau `-journal`;
- mengganti nama file database;
- mengedit file backup, manifest, signature, checksum, atau receipt USB;
- membuka isi paket backup protected dengan cara manual;
- menjalankan dua aplikasi KasirSendiri pada data yang sama;
- menginput ulang transaksi yang statusnya tidak jelas.

## 1. Nomor penting — isi sebelum toko beroperasi

Aplikasi tidak menyediakan daftar kontak darurat di layar. Owner harus mengisi tabel ini dan menempelkan versi cetaknya di dekat kasir.

| Peran | Nama | Nomor/chat | Catatan |
|---|---|---|---|
| Owner toko | [ISI OWNER] | [ISI NOMOR] | Keputusan akhir operasional |
| Admin toko | [ISI ADMIN] | [ISI NOMOR] | Bantuan akun, kasir, approval |
| Teknisi/implementer KasirSendiri | [ISI TEKNISI] | [ISI NOMOR] | Backup, restore, database, instalasi |
| Teknisi laptop/UPS/printer | [ISI VENDOR] | [ISI NOMOR] | Hardware |
| Kontak darurat lain | [ISI NAMA] | [ISI NOMOR] | [ISI CATATAN] |

Saat menelepon, siapkan:

1. nama toko/lokasi;
2. nama perangkat kasir;
3. jam kejadian;
4. pesan error persis di layar, difoto bila bisa;
5. transaksi terakhir yang pasti berhasil;
6. ID/waktu backup terakhir bila diketahui;
7. label USB backup yang tersedia.

## 2. Listrik mati

[SCREENSHOT: darurat-listrik-ups]

### Bila listrik mulai tidak stabil tetapi masih ada waktu

1. Hentikan transaksi baru.
2. Selesaikan hanya transaksi yang sudah aman dan jelas.
3. Catat nomor penjualan terakhir yang berhasil.
4. Tutup laci bila memang akhir shift dan kondisi aman.
5. Matikan laptop/PC dengan shutdown normal.
6. Jangan cabut listrik berulang-ulang untuk “mencoba”.

### Bila listrik mati mendadak

1. Jangan panik dan jangan menekan tombol power berkali-kali.
2. Bila memakai UPS, biarkan UPS bekerja; lakukan shutdown normal bila layar masih hidup.
3. Bila mesin langsung mati, catat jam mati dan transaksi yang sedang dikerjakan.
4. Setelah listrik stabil, nyalakan mesin sekali.
5. Buka aplikasi KasirSendiri sekali.
6. Bila aplikasi terbuka normal, jangan langsung mengulang transaksi yang tadi statusnya tidak jelas. Periksa dulu bersama owner/admin.
7. Bila aplikasi tidak terbuka atau menampilkan error startup, berhenti dan ikuti bagian 4.

### Bila listrik mati tepat saat menekan Simpan

Karena hasil simpan bisa tidak diketahui, transaksi itu harus dianggap **tidak jelas**.

1. Jangan input ulang otomatis. Input ulang dapat membuat transaksi ganda bila simpanan pertama sebenarnya berhasil.
2. Catat di kertas: kasir, jam, daftar item, qty, total, kanal pembayaran, dan uang/bukti pembayaran pelanggan.
3. Tahan penyelesaian transaksi sesuai keputusan owner.
4. Setelah aplikasi hidup, owner/admin atau teknisi harus memastikan apakah transaksi pertama tersimpan sebelum ada input baru.

## 3. Laptop/perangkat kasir rusak

[SCREENSHOT: darurat-laptop-rusak]

1. Hentikan pemakaian perangkat rusak.
2. Catat gejala: tidak menyala, layar mati, keyboard rusak, bunyi tidak normal, aplikasi macet, atau pesan error.
3. Jangan membuka casing, mencabut hard disk/SSD, atau menyalin database sendiri.
4. Jangan menginstal ulang Windows/aplikasi tanpa instruksi teknisi.
5. Amankan perangkat dan USB backup yang ada.
6. Hubungi owner dan teknisi/implementer dengan data pada bagian 1.

Bila toko masih harus melayani pelanggan sebelum perangkat diperbaiki, owner harus memutuskan kebijakan manual. Bila belum ada keputusan tertulis owner, hentikan transaksi baru. Bila owner mengizinkan catatan manual darurat, tulis transaksi di kertas sebagai **catatan darurat di luar aplikasi**; catatan itu bukan transaksi aplikasi sampai owner/teknisi melakukan rekonsiliasi resmi.

Jangan memakai laptop lain untuk “mencoba restore” hanya dengan menyalin file database. Restore produksi tidak sesederhana mengganti file.

## 4. Aplikasi tidak mau start setelah listrik mati atau laptop rusak

[SCREENSHOT: darurat-error-startup]

Baca pesan error persis. Jangan menghapus file apa pun.

| Pesan/gejala | Arti sederhana | Tindakan operator |
|---|---|---|
| `Sudah ada proses KasirSendiri yang memegang database ini` | Aplikasi lain masih berjalan atau belum tertutup | Tutup aplikasi yang terlihat. Bila tidak ada, restart mesin sekali lalu buka sekali. Bila tetap sama, hubungi teknisi. |
| `Schema database lebih baru daripada versi aplikasi` | Aplikasi yang dibuka terlalu lama/versi salah | Jangan downgrade atau edit database. Hubungi teknisi. |
| `Preflight startup KasirSendiri gagal` | Startup sengaja berhenti untuk melindungi data | Catat detail error, jangan coba berulang, hubungi teknisi. |
| `Data root ... tidak dapat ditulis` | Lokasi data tidak aman/tidak bisa ditulis | Jangan memindahkan folder data manual. Hubungi teknisi. |
| layar login tidak muncul sama sekali | Bisa masalah aplikasi, server lokal, browser, atau mesin | Catat gejala, coba restart sekali, lalu eskalasi bila tetap gagal. |

Setelah mesin hidup lagi, jangan menganggap data pasti benar hanya karena login muncul. Owner/admin tetap perlu memeriksa transaksi terakhir yang statusnya tidak jelas dan selisih laci.

## 5. USB backup: apa yang boleh dan tidak boleh

[SCREENSHOT: darurat-backup-usb]

Backup protected yang sah disalin melalui jalur resmi sebagai paket terenkripsi dan bertanda tangan, bersama receipt checksum. Paket itu bukan file database biasa yang boleh dibuka atau diganti manual.

Boleh dilakukan operator:

1. Simpan USB di tempat aman.
2. Beri label tanggal/rotasi sesuai kebijakan toko.
3. Bawa USB yang benar bila teknisi meminta.
4. Foto atau catat isi receipt bila diminta teknisi.
5. Laporkan USB hilang, rusak, atau tidak terbaca.

Tidak boleh dilakukan operator:

1. Membuka/mengubah isi paket backup.
2. Menghapus file di USB.
3. Menyalin file `.sqlite` manual ke atau dari USB.
4. Menjalankan file backup langsung.
5. Memakai USB orang lain atau backup yang sumbernya tidak jelas.

Layar **Backup** di aplikasi saat ini tidak menyediakan tombol copy protected ke USB. Kontrol salinan plaintext lokal sengaja dinonaktifkan untuk backup protected v2. Jangan mengisi celah itu dengan copy manual.

### Rotasi USB resmi

Rotasi USB bukan tugas kasir biasa. Hanya owner/teknisi yang sudah dilatih boleh menjalankan jalur resmi dari terminal, dari folder aplikasi yang berisi script ini:

```bat
scripts\ops\usb-rotate.cmd --backup-root <folder-backup-lokal> --usb-root <root-USB>
```

`<root-USB>` adalah lokasi USB yang terpasang, misalnya huruf drive USB pada Windows. Jalur resmi itu menyalin hanya paket protected (`.ksbrpkg`, `.manifest.v2.json`, dan `.sig`), menulis receipt checksum yang berakhiran `.rotation-receipt.json`, lalu memverifikasi ulang checksum setelah copy. Bila jalur gagal, berhenti; jangan “memperbaiki” dengan copy file manual. Kasir cukup mengamankan USB, label, dan receipt.

## 6. Restore dari USB — status sebenarnya pada versi aplikasi saat ini

[SCREENSHOT: darurat-restore-belum-aktif]

Layar **Backup** menyatakan dengan jelas: **Restore produksi belum aktif**.

Artinya:

- belum ada prosedur operator di aplikasi untuk memulihkan data produksi dari USB;
- uji restore file non-produksi tidak sama dengan restore produksi;
- tidak ada aktivasi produksi, replay/merge, atau pemulihan cloud/scheduler yang boleh dianggap aktif;
- file USB tidak boleh diperlakukan sebagai database siap pakai.

### Yang harus dilakukan saat restore dibutuhkan

1. **Stop operasi pada mesin yang rusak/curiga corrupt.** Jangan terus menulis transaksi baru ke data yang diragukan.
2. Amankan mesin, hard disk/SSD, USB backup, receipt rotasi, dan catatan transaksi manual.
3. Jangan install ulang atau format mesin.
4. Hubungi owner dan teknisi/implementer.
5. Berikan informasi:
   - jam kejadian;
   - gejala/error persis;
   - transaksi terakhir yang diyakini berhasil;
   - backup terbaru yang pernah lulus verifikasi;
   - label USB dan backup ID bila ada;
   - perubahan manual apa pun yang sudah terlanjur dilakukan.
6. Tunggu instruksi teknisi. Teknisi harus memakai prosedur recovery resmi yang berlaku saat itu dan memeriksa evidence, bukan copy file manual. Sampai restore produksi diaktifkan, tidak ada jalur operator yang sah untuk mengembalikan data produksi.

### Yang tidak boleh dilakukan

- Jangan mengembalikan file database ke folder data sendiri.
- Jangan menimpa database yang masih ada.
- Jangan menghapus database lama yang rusak; itu dapat menjadi bukti forensik atau sumber rekonsiliasi.
- Jangan membuka aplikasi lama berulang-ulang bila startup sudah gagal.
- Jangan menganggap restore selesai hanya karena aplikasi bisa login. Rekonsiliasi transaksi, perangkat, approval, dan backup harus dipastikan oleh owner/teknisi.

Bila teknisi belum tersedia dan toko harus tetap berjalan, owner harus membuat keputusan tertulis untuk catatan manual darurat. Catatan manual itu bukan restore dan bukan transaksi aplikasi.

## 7. Setelah keadaan darurat selesai

[SCREENSHOT: darurat-checklist-selesai]

1. Kumpulkan semua catatan kertas, bukti pembayaran, foto error, dan nomor transaksi terakhir.
2. Owner memeriksa selisih laci dan transaksi yang statusnya tidak jelas.
3. Owner memeriksa approval menunggu, opname aktif, piutang, fraud, dan backup terbaru.
4. Buat backup manual baru hanya setelah sistem dinyatakan sehat oleh owner/teknisi.
5. Verifikasi snapshot backup baru sampai lulus.
6. Catat kejadian, kerugian/perbedaan, keputusan owner, dan tindakan lanjutan.
7. Jangan menghapus evidence lama sampai owner/teknisi menyatakan investigasi selesai.

## 8. Kartu keputusan cepat

| Situasi | Boleh lanjut jualan? | Siapa memutuskan? |
|---|---|---|
| Listrik mati sebelum transaksi dimulai | Boleh setelah aplikasi normal dan laci jelas | Owner/admin |
| Listrik mati saat simpan, hasil tidak jelas | Jangan input ulang dulu | Owner/admin + teknisi bila perlu |
| Laptop rusak, data belum jelas | Jangan restore sendiri | Owner + teknisi |
| Backup harian gagal verifikasi | Jangan anggap backup aman | Owner + teknisi |
| Restore dari USB dibutuhkan | Bukan prosedur operator | Teknisi/implementer dengan keputusan owner |
| Internet/remote access mati tetapi aplikasi dan server lokal normal | Penjualan lokal dapat berjalan hanya bila owner menilai pembayaran tetap dapat diverifikasi; jangan anggap QRIS/transfer masuk tanpa bukti resmi | Owner/admin |
