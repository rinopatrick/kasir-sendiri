# Panduan Kasir

Panduan ini untuk kasir yang memakai KasirSendiri di meja kasir. Bahasa dibuat sederhana. Ikuti layar apa adanya; jangan mengisi data di luar aplikasi bila layar tidak menyediakan langkahnya.

> Menu yang terlihat dapat berbeda untuk setiap akun. Jika menu atau tombol tidak terlihat, biasanya akun tidak punya izin. Hubungi owner/admin; jangan memakai akun orang lain.

## 1. Masuk ke aplikasi

[SCREENSHOT: login-kasir]

1. Buka aplikasi KasirSendiri di perangkat kasir.
2. Isi **Username** dan **Password**, lalu tekan **Masuk**.
3. Jika bagian **PIN cepat kasir** tampil, kasir yang sudah didaftarkan dapat memakai **Masuk dengan PIN** di perangkat kasir tersebut.
4. Jika diminta **Ganti password wajib**, ganti password dulu sebelum bekerja.
5. Setelah masuk, periksa nama Anda, perangkat, dan lokasi di bagian atas layar.

Aturan penting:

- Pakai akun masing-masing. Jangan berbagi akun.
- **Ganti pengguna** dipakai saat serah terima di perangkat kasir yang sama. Layar akan terkunci, tetapi isian yang belum selesai tetap disimpan di belakang layar.
- **Keluar** dipakai bila Anda selesai memakai perangkat.
- Jangan memilih **Keluar dan buang isian** kecuali memang ingin membuang isian yang belum disimpan.

## 2. Buka shift / laci kasir

[SCREENSHOT: kasir-buka-laci]

Sebelum mulai jualan, laci harus dibuka di aplikasi.

1. Buka menu **Kasir**.
2. Periksa **Lokasi kerja**. Ganti bila Anda bekerja di lokasi lain yang memang tersedia untuk akun Anda.
3. Hitung uang tunai awal di laci.
4. Isi jumlahnya di **Modal awal**.
5. Tekan **Buka Laci**.

Setelah laci terbuka, layar menampilkan nomor sesi laci, lokasi, dan kasir pemilik sesi.

Jika layar menampilkan pesan bahwa akun tidak punya izin membuka laci, hubungi owner/admin. Jangan menebak atau memakai akun lain tanpa izin.

## 3. Menjual barang

[SCREENSHOT: kasir-penjualan]

1. Pastikan sesi laci sudah terbuka.
2. Di kolom **Scan / kode item**, scan barcode atau ketik kode item persis sama.
3. Periksa **Qty**. Untuk qty pecahan, gunakan titik atau koma desimal dengan maksimal 6 angka di belakangnya. Contoh: `1.5` atau `1,5`.
4. Tekan **Tambah**.
5. Ulangi untuk item berikutnya.

Catatan penting:

- Bila item yang sama dimasukkan lagi, baris item itu diganti dengan qty terakhir yang Anda isi. Jadi isi **qty total** untuk item tersebut, bukan qty tambahan.
- Periksa tabel penjualan: kode, nama item, qty, harga, diskon, dan subtotal.
- Layar kasir saat ini tidak menyediakan tombol edit/hapus baris terpisah. Bila salah qty sebelum disimpan, masukkan item yang sama dengan qty total yang benar.
- Bila item yang salah sudah masuk daftar, layar tidak punya tombol untuk membuang baris itu. Jangan tekan **Simpan Penjualan**; hentikan transaksi dan minta owner/admin memutuskan langkah resmi.
- Bila transaksi sudah tersimpan, jangan mencoba menghapus; ikuti prosedur retur/koreksi resmi.

### Mengisi pembayaran

1. Di panel **Pembayaran**, isi nominal pada kanal yang dipakai pelanggan.
   - **Tunai** untuk uang cash.
   - **QRIS** untuk pembayaran QRIS.
   - **Transfer/Debit** untuk transfer bank atau debit.
2. Untuk QRIS atau Transfer/Debit, pilih **Bank / Settlement** yang benar.
3. Pembayaran dapat dibagi. Contoh: sebagian Tunai, sebagian Transfer/Debit.

   Batasan penting pada versi aplikasi saat ini: layar kasir tidak menampilkan kanal **Kredit/Piutang** dan tidak menyediakan pilihan customer/jatuh tempo untuk penjualan kredit. Jangan mencatat penjualan kredit sebagai Tunai, QRIS, atau Transfer/Debit. Bila pelanggan meminta kredit/piutang, hentikan transaksi dan eskalasikan ke owner/admin.
4. Periksa ringkasan:
   - **Total belanja**
   - **Total bayar**
   - **Kurang**
   - **Kembali**
5. Bila **Kurang** masih berisi nilai, pembayaran belum cukup.
6. Tekan **Simpan Penjualan**.

Setelah berhasil, layar menampilkan nomor penjualan, total bayar, dan kembalian. Berikan kembalian sesuai angka **Kembali**.

Jika tombol tidak aktif, biasanya laci belum dibuka, belum ada item, atau penjualan sedang disimpan.

## 4. Menerima pembayaran transfer / QRIS

[SCREENSHOT: kasir-pembayaran-transfer]

Pembayaran non-tunai harus dicek dengan hati-hati.

1. Pastikan pelanggan mengirim ke rekening/e-money toko yang benar.
2. Periksa dana masuk pada aplikasi bank/e-money atau bukti resmi yang Anda percaya. Layar KasirSendiri tidak menyatakan transfer sudah benar-benar masuk hanya karena bukti difoto.
3. Di panel **Pembayaran**, pilih bank/settlement pada kanal **Transfer/Debit** atau **QRIS**.
4. Isi nominal yang diterima.
5. Tekan **Simpan Penjualan** seperti biasa.

### Upload bukti pembayaran

[SCREENSHOT: kasir-bukti-transfer]

Setelah penjualan non-tunai tersimpan, panel **Bukti pembayaran non-tunai** dapat muncul.

1. Tekan **Pilih file** bila bukti sudah berupa file, atau **Foto bukti** bila memakai kamera.
2. Periksa preview. Foto hanya area bukti pembayaran; hindari wajah atau nomor HP yang tidak perlu.
3. Tekan **Upload bukti**.

Status pada layar dapat menyebut **Bukti tersimpan — bukan konfirmasi settlement**. Artinya file sudah tersimpan, tetapi itu bukan bukti otomatis bahwa uang sudah masuk. Verifikasi dana tetap tanggung jawab operasional toko.

Upload bukti bersifat opsional: penjualan tetap tersimpan meskipun bukti belum diupload atau upload gagal. Jika upload gagal, tekan **Coba lagi**. Bila tetap gagal, catat nomor penjualan dan laporkan ke owner.

Jika bank tujuan belum ada di daftar dan layar Anda menampilkan form **Bank / e-money**, tambahkan nama bank/e-money di situ. Jika form itu tidak terlihat, minta owner/admin menambahkannya.

## 5. Mencatat transfer stok antar lokasi

[SCREENSHOT: transfer-stok]

Menu **Transfer** di KasirSendiri berbeda dari pembayaran transfer bank. Menu ini untuk memindahkan stok barang antar lokasi toko.

Penting: pada versi aplikasi saat ini tidak ada proses terpisah **kirim** lalu **terima**. Saat Anda menekan **Catat Transfer**, stok langsung dianggap pindah dari lokasi asal ke lokasi tujuan. Sistem tidak menyimpan status “barang masih di jalan”. Karena itu catat hanya saat owner menetapkan barang boleh diakui di lokasi tujuan; bila ragu, tunggu barang benar-benar diterima fisik.

1. Buka menu **Transfer**.
2. Pilih **Item**.
3. Pilih lokasi asal di **Dari**. Pilihan dibatasi pada lokasi yang dapat dioperasikan akun Anda.
4. Pilih lokasi tujuan di **Ke**.
5. Isi **Qty** dengan titik atau koma desimal, maksimal 6 angka di belakangnya.
6. Isi **Note** dengan keterangan operasional, misalnya nama pengirim/penerima atau nomor surat jalan bila owner memintanya.
7. Periksa ulang item, arah lokasi, dan qty. Kesalahan arah dapat memindahkan stok ke lokasi yang salah.
8. Tekan **Catat Transfer**.
9. Periksa riwayat transfer di bawah form: Ref, item, qty, lane asal → tujuan, tanggal, aktor, dan keterangan.

Jika layar menampilkan “Akun ini tidak punya izin mencatat transfer”, hubungi owner/admin. Jangan memindahkan stok fisik tanpa mencatat transfer, dan jangan mencatat transfer untuk barang yang belum jelas status fisiknya.

## 6. Membuat retur penjualan

[SCREENSHOT: retur-penjualan]

Retur tidak menghapus struk lama. Retur membuat dokumen baru yang tidak dapat diedit atau dihapus.

1. Buka menu **Retur**.
2. Isi atau scan **Nomor struk** pada kolom yang tersedia.
3. Periksa **Lokasi kerja**.
4. Tekan **Cari struk**.
5. Baca ringkasan struk: tanggal, total, total dibayar, dan lokasi struk.
6. Pada daftar item, centang item yang diretur.
7. Isi **Qty retur** dengan titik atau koma desimal, maksimal 6 angka di belakangnya. Jangan melebihi sisa qty yang boleh diretur.
8. Pilih kondisi:
   - **Layak jual** bila barang dapat dijual kembali.
   - **Rusak** bila barang tidak layak jual.
9. Isi catatan inspeksi bila perlu.
10. Pilih **Kanal settlement** refund. Pilihan mengikuti pembayaran asal pada struk.
11. Isi **Kategori alasan** dan **Catatan alasan**. Catatan wajib.
12. Tekan **Simpan Retur**.

Untuk refund tunai, sesi laci pada lokasi struk harus terbuka. Untuk refund non-tunai, sistem mencatat klaim pembayaran eksternal sampai admin/owner memverifikasi pembayaran nyata.

Jika struk tidak eligible, layar menampilkan alasannya, misalnya qty sudah habis diretur atau bukti penjualan lama tidak cukup exact. Berhenti di situ; jangan membuat retur manual di luar aplikasi.

### Bila retur meminta approval

[SCREENSHOT: retur-approval]

Kadang server menolak retur langsung dan membuka dialog **Approval retur diperlukan**.

1. Periksa payload exact yang tampil. Artinya rincian persis permintaan retur: struk asal, lokasi, sesi laci, total refund, alasan, item, qty, kondisi, dan settlement.
2. Tekan **Buat permintaan approval**.
3. Beri tahu owner/approver bahwa ada permintaan approval untuk payload exact tersebut.
4. Setelah approver menyetujui, Anda menerima **Approval ID** dan **Kode approval** sekali pakai.
5. Isi keduanya di dialog.
6. Tekan **Simpan retur dengan approval**.

Jangan meminta approver menyetujui payload yang berbeda. Jika isian retur perlu diubah, tekan **Kembali ke isian**, perbaiki, lalu ulangi proses.

Setelah berhasil, layar menampilkan **Retur tersimpan immutable** beserta nomor referensi, total refund, dan journal. Tekan **Retur baru** untuk transaksi retur berikutnya.

## 7. Tutup shift / laci kasir

[SCREENSHOT: kasir-tutup-laci]

Lakukan ini di akhir shift atau saat serah terima akhir hari.

1. Hitung seluruh uang tunai fisik di laci.
2. Buka menu **Kasir**.
3. Pada bagian sesi laci, isi jumlah hitungan di **Hitung fisik**.
4. Tekan **Tutup Laci**.
5. Baca laporan penutupan:
   - **seharusnya**: kas tunai yang menurut sistem harus ada.
   - **hitung fisik**: jumlah yang Anda hitung.
   - **selisih**: perbedaan keduanya.
6. Jika selisih tidak nol, jangan menutupi. Catat jumlahnya dan laporkan ke owner sebelum meninggalkan toko.

Setelah laci ditutup, gunakan **Ganti pengguna** untuk serah terima di perangkat yang sama, atau **Keluar** bila selesai.

## 8. Masalah umum di kasir

| Masalah di layar | Artinya | Yang harus dilakukan |
|---|---|---|
| `Item tidak ditemukan` | Kode/scan tidak sama persis dengan data item | Periksa barcode/kode, lalu scan ulang. Jika tetap gagal, laporkan owner/admin. |
| `Buka sesi laci dulu` | Penjualan belum boleh disimpan | Buka laci sesuai bagian 2. |
| `Pembayaran kurang ...` | Total bayar lebih kecil dari total belanja | Tambah nominal pembayaran atau perbaiki kanal pembayaran. |
| `Bank settlement wajib dipilih` | QRIS/Transfer/Debit belum memilih bank | Pilih bank/settlement yang benar. |
| `Akun ini tidak punya izin` | Hak akses akun tidak cukup | Hubungi owner/admin. Jangan memakai akun orang lain. |
| `Sesi laci tidak tersedia` | Akun/perangkat tidak punya lokasi kerja yang dapat dipakai | Hubungi owner/admin untuk memeriksa scope lokasi atau penugasan perangkat. |

Untuk listrik mati, laptop rusak, atau restore backup, jangan berimprovisasi. Ikuti `panduan-darurat.md`.
