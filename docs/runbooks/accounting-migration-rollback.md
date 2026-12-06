# Accounting migration rollback

Sebelum menjalankan migrasi accounting pada instalasi produksi, owner/admin wajib membuat backup file SQLite dan konfigurasi instalasi pada media yang berada di bawah kontrol owner. Migrasi accounting bersifat additive dan tidak memiliki down migration: rollback yang sah adalah menghentikan aplikasi, mengganti file database dengan backup pre-migration, lalu menjalankan versi aplikasi yang cocok dengan backup tersebut.

Jangan menjalankan rollback dengan mengedit atau menghapus tabel/jurnal accounting secara manual. Jurnal bersifat immutable evidence; rollback operasional setelah posting harus memakai reversal/correction journal, bukan mutasi database.

Checklist minimum:

1. Hentikan sesi operasional dan pastikan tidak ada posting sedang berjalan.
2. Salin file database SQLite beserta file pendamping WAL/SHM bila ada saat database tertutup konsisten.
3. Simpan backup terenkripsi/terkontrol owner beserta versi aplikasi dan timestamp migrasi.
4. Jalankan migrasi, lalu verifikasi `npm run verify` atau smoke deployment yang ditetapkan.
5. Bila rollback diperlukan sebelum transaksi baru: tutup aplikasi, restore backup pre-migration, start versi aplikasi pre-migration, dan catat keputusan di audit operasional owner.
6. Bila transaksi sudah terjadi setelah migrasi, jangan restore backup tanpa keputusan owner karena transaksi tersebut akan hilang; gunakan reversal/correction atau recovery plan khusus.
