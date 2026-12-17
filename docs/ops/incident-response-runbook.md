# Runbook Respons Insiden Produksi — Operator Non-Teknis

**Status:** panduan incident-first untuk operator/owner non-teknis pada HEAD worktree ini, disusun 2026-12-16. Dokumen ini **bukan** izin restore, migration, cutover, rotasi key, atau perubahan data. Ia memilih jalur aman pada menit pertama insiden lalu merujuk runbook resmi yang lebih rinci.

**Batas implementasi:** implementation surface dianggap frozen. Bila implementasi berubah, semua referensi layar/CLI di dokumen ini harus diverifikasi ulang sebelum dipakai.

## 1. Prinsip pertama

1. **Keselamatan orang lebih penting daripada data.** Bila ada asap, bau terbakar, percikan, atau risiko sengatan, menjauh dan matikan listrik hanya bila aman.
2. **Satu `FAIL` berarti STOP.** Jangan mengulang command berkali-kali hanya untuk melihat apakah hasilnya berubah.
3. **Bekukan evidence.** Foto layar, catat jam, simpan output JSON/log apa adanya; jangan edit artifact yang sudah ada.
4. **Jangan memperbaiki database sendiri.** Dilarang copy/hapus/rename file `.sqlite`, `-wal`, `-shm`, `-journal`, backup, manifest, signature, receipt, atau artifact migration secara manual.
5. **Jangan input ulang transaksi yang statusnya tidak jelas.** Transaksi pertama mungkin sudah berhasil; input ulang dapat membuat transaksi ganda.
6. **Jangan menyebarkan secret atau screenshot sensitif.** Private key, password, device secret, data pelanggan, data karyawan, dan audit tidak boleh masuk chat umum, email, cloud notes, clipboard, repository, atau argument CLI.
7. **Owner memutuskan operasional; teknisi memutuskan prosedur recovery teknis.** Operator kasir tidak boleh berimprovisasi di luar dokumen resmi.
8. **Aplikasi sengaja fail-closed.** Startup berhenti, backup blocked, atau migration tidak bisa lanjut sering kali adalah perlindungan, bukan bug yang harus diakali.

## 2. Kontak dan log minimum

Aplikasi tidak menyediakan daftar kontak darurat di layar. Gunakan tabel kontak yang harus sudah diisi di [Panduan Darurat](../panduan-operator/panduan-darurat.md) bagian 1.

Saat menelepon owner/teknisi, siapkan minimum:

- tanggal/jam kejadian;
- nama toko/lokasi/perangkat;
- operator yang menemukan;
- pesan error persis atau foto layar;
- transaksi terakhir yang pasti berhasil;
- transaksi yang statusnya tidak jelas;
- backup ID terakhir yang verify pass, bila diketahui;
- label USB backup/key custody yang tersedia;
- command terakhir yang dijalankan, bila ada;
- tindakan yang sudah terlanjur dilakukan.

Evidence JSON, audit export, migration artifact, dan receipt USB bersifat immutable. Bila salah, buat evidence baru melalui jalur resmi; jangan menambal file lama.

## 3. Decision tree tekstual cepat

```text
MULAI INSIDEN
│
├─ Ada bahaya fisik/listrik?
│  ├─ YA → amankan orang dan listrik dulu → lanjut skenario 5 atau 6
│  └─ TIDAK → lanjut
│
├─ Migration exact-money sedang berjalan atau baru gagal/berhenti?
│  ├─ YA → STOP di step terakhir → freeze writer/POS → skenario 8
│  └─ TIDAK → lanjut
│
├─ Ada tanda database/file/audit berubah, rusak, atau tidak koheren?
│  ├─ YA → hentikan tulis baru → bekukan evidence → skenario 1
│  └─ TIDAK → lanjut
│
├─ Restore data dibutuhkan karena mesin/database hilang/rusak?
│  ├─ YA → jangan restore sendiri → amankan media → skenario 4
│  └─ TIDAK → lanjut
│
├─ Owner signing/recovery key hilang, tidak cocok, atau mungkin terbaca pihak lain?
│  ├─ YA → stop operasi key/backup/evidence/migration → skenario 7
│  └─ TIDAK → lanjut
│
├─ Temuan fraud termasuk emergency menurut Runbook Fraud?
│  ├─ YA → jangan konfrontasi/edit evidence → skenario 2
│  └─ TIDAK → lanjut
│
├─ Backup create/verify/copy/drill/USB rotation gagal?
│  ├─ YA → bekukan output → skenario 3
│  └─ TIDAK → lanjut
│
├─ Listrik mati atau transaksi terputus saat shift?
│  ├─ YA → jangan input ulang otomatis → skenario 5
│  └─ TIDAK → lanjut
│
└─ Komputer kasir rusak/tidak bisa dipakai?
   ├─ YA → hentikan perangkat → skenario 6
   └─ TIDAK → bila ragu, catat gejala dan hubungi owner.
```

### Matriks “boleh lanjut jualan?”

| Keadaan | Default aman | Siapa memutuskan pengecualian |
| --- | --- | --- |
| Data corruption dicurigai | **Tidak**; stop tulis baru pada mesin/data itu | Owner + teknisi |
| Restore diperlukan | **Tidak pada data lama**; tidak ada restore operator | Owner + teknisi |
| Migration intermediate/dormant/abort | **Tidak**; state bukan operasional | Owner + teknisi migration |
| Backup harian gagal tetapi POS/DB tampak sehat | POS boleh lanjut hanya bila owner menilai tidak ada tanda corruption/tampering; backup valid pengganti tetap wajib dibuat secepatnya | Owner, dengan teknisi bila penyebab tidak jelas |
| Fraud emergency | Tergantung scope; owner dapat menghentikan shift/aktivitas/aktor tertentu | Owner; teknisi bila integritas sistem terlibat |
| Listrik mati saat simpan | Jangan input ulang; transaksi tidak jelas harus direkonsiliasi dulu | Owner/admin + teknisi bila perlu |
| Komputer kasir rusak | Jangan memakai perangkat itu; catatan manual hanya bila owner memutuskan tertulis | Owner + teknisi |
| Owner key hilang/compromise | Key compromise tidak membuktikan database corrupt, tetapi semua operasi key/backup/evidence/migration/restore berhenti sampai custody jelas | Owner + teknisi/security |

## 4. Skenario 1 — Data corruption terdeteksi atau dicurigai

### Tanda-tanda

- Startup gagal dengan pesan seperti `Preflight startup KasirSendiri gagal`, `schema_version_incoherent`, `exact_money_lane_incomplete`, `Schema database lebih baru daripada versi aplikasi`, atau `Data root ... tidak dapat ditulis`.
- `database_process_locked` muncul terus padahal tidak ada aplikasi lain yang sengaja dibuka. Pesan ini sendiri bukan bukti corruption; ia tetap sinyal berhenti-dulu karena writer ganda dapat merusak data.
- Preflight/drill/backup menunjukkan kegagalan `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, artifact malformed, payload hash mismatch, atau signature invalid.
- Nilai transaksi/stok/piutang berubah tanpa jejak operasional yang dapat dijelaskan, atau audit hash/lineage dilaporkan tidak cocok.
- File database/backup berubah di luar proses resmi, USB hilang, atau ada orang yang mengaku “memperbaiki” file secara manual.

### Langkah segera

1. **Stop tulis baru** pada mesin/data yang dicurigai. Jangan lanjutkan sale, refund, adjustment, opname, approval, migration, backup, atau restore di atas data yang belum jelas.
2. Jangan matikan berulang-ulang. Bila aplikasi masih menampilkan error, foto layar. Bila terminal menampilkan output JSON/error, simpan atau foto apa adanya.
3. Catat jam, operator, transaksi terakhir yang pasti berhasil, dan transaksi yang sedang berjalan.
4. Amankan mesin, USB backup, receipt rotasi, media key custody, catatan kertas, dan bukti pembayaran.
5. Hubungi owner dan teknisi/implementer. Bila ada tanda tampering atau kehilangan custody, perlakukan sebagai security incident.
6. Bila kegagalan muncul saat backup verify, lanjutkan melalui [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 10.
7. Bila kegagalan muncul saat migration, masuk skenario 8; jangan memakai prosedur umum untuk melanjutkan window.

### Yang DILARANG dilakukan

- Mengedit database dengan SQL, SQLite browser, spreadsheet, hex editor, atau tool “repair”.
- Menyalin/menimpa/menghapus `.sqlite`, `-wal`, `-shm`, `-journal`, backup, manifest, signature, receipt, artifact, atau log audit.
- Menjalankan dua instance KasirSendiri pada data yang sama.
- Menginput ulang transaksi yang statusnya tidak jelas sebelum rekonsiliasi.
- Menghapus file rusak; file itu dapat menjadi bukti forensik atau sumber rekonsiliasi.
- Melanjutkan migration/restore hanya karena sebagian check masih pass.

### Kapan eskalasi

Selalu eskalasi ke owner dan teknisi. Eskalasi menjadi **segera/darurat** bila integrity/FK check gagal; signature/hash/audit lineage tidak cocok; schema tidak koheren; ada indikasi tampering/key compromise/perangkat hilang/akses tidak sah; atau transaksi finansial tidak jelas sudah melibatkan uang pelanggan/laci.

### Dokumen yang dirujuk

- [Panduan Darurat](../panduan-operator/panduan-darurat.md) bagian 4, 6, 7, dan 8.
- [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 10.
- [Runbook Migrasi Produksi Exact-Money](exact-money-production-migration-runbook.md) bagian 9 dan 12.
- [Runbook Operasi Fraud](fraud-operations-runbook.md) bagian 10.
- [Crash-Integrity Audit](../reviews/crash-integrity-audit-2026-12.md) untuk teknisi, bukan prosedur kasir.

## 5. Skenario 2 — Fraud finding emergency

### Tanda-tanda

Menurut [Runbook Operasi Fraud](fraud-operations-runbook.md) bagian 10, anggap emergency bila ada:

- AF-06 critical, misalnya hash audit mismatch, reversal tanpa original, inverse mismatch, multiple reversals, atau cash closure inconsistent;
- `af04.clock_rollback`;
- `af04.sensitive_change` yang tidak dikenali owner;
- `security.fraud_policy_lineage_violation` di layar Audit;
- critical finansial yang sedang berlangsung/berulang, terutama `af01.cash_variance` atau `af07.refund_custody_correlation` critical;
- scan fraud gagal berulang saat ada indikasi fraud aktif;
- bukti tampering fisik/data, backup hilang, perangkat dipakai pihak tidak berwenang, atau kasir dipaksa/conflict of interest.

Layar nyata pada HEAD: menu **Fraud** membuka route `#/fraud` untuk akun dengan `fraud.read`; menu **Audit** membuka route `#/audit` untuk akun dengan `audit.read`.

### Langkah segera

1. Foto/catat ID temuan, rule, severity, waktu, lokasi, actor scope, nilai, dan pesan error.
2. Jangan menuduh orang di depan pelanggan atau staf lain. Pisahkan orang dari evidence secara tenang.
3. Hubungi owner. Bila integritas audit/policy/sistem terlibat, hubungi juga teknisi/implementer.
4. Owner memutuskan apakah shift dilanjutkan, kasir dipindah, aktivitas tertentu dihentikan, atau permission dibatasi. Keputusan itu harus dicatat.
5. Reviewer yang tidak terimplikasi dan memiliki izin menyimpan disposition `escalated` dengan alasan singkat setelah aman dilakukan.
6. Amankan perangkat, USB backup, catatan kertas, bukti pembayaran, dan CCTV bila ada sesuai kebijakan toko.
7. Bila temuan berkaitan dengan piutang/refund/payment, jangan mengubah piutang atau pembayaran untuk “memperbaiki” temuan. Gunakan [Runbook Operasional Piutang](piutang-operations-runbook.md) hanya untuk memahami data operasional yang sah.

### Yang DILARANG dilakukan

- Menghapus, mengedit, reversal, refund, retur, adjustment, atau input ulang dokumen untuk menutupi evidence.
- Mengedit database/file aplikasi/audit artifact.
- Memakai akun orang lain.
- Membagikan screenshot berisi data pelanggan/karyawan/audit ke pihak yang tidak berkepentingan.
- Menganggap satu baris temuan sebagai vonis tanpa evidence source dan penjelasan operasional.
- Menandai `false-positive` hanya untuk membersihkan antrean.

### Kapan eskalasi

- **Owner:** selalu, untuk semua kondisi emergency di atas.
- **Teknisi/implementer:** bila audit/policy lineage, scan integrity, tampering data, key custody, backup, device, atau migration terlibat.
- **Pihak hukum/keamanan eksternal:** hanya atas keputusan owner dan jalur hukum toko; operator tidak boleh membuat tuduhan publik.

### Dokumen yang dirujuk

- [Runbook Operasi Fraud](fraud-operations-runbook.md) bagian 5–10.
- [Panduan Darurat](../panduan-operator/panduan-darurat.md) bagian 1.
- [Runbook Operasional Piutang](piutang-operations-runbook.md).
- [Runbook: Backup key custody](../runbooks/backup-key-custody.md) bila meluas ke key/tampering backup.

## 6. Skenario 3 — Backup gagal

### Tanda-tanda

- `verification.result` bukan `pass` pada verify backup.
- UI **Backup** (`#/admin/backup`) menampilkan hasil verifikasi gagal/terblokir, backup manual belum tersedia, atau dependensi protected backup belum siap.
- Pesan seperti `signatureValid=false`, `encrypted payload hash ... mismatch`, `catalog_configuration_required`, signing/recovery key unavailable, fingerprint mismatch, atau USB checksum mismatch.
- `scripts\ops\usb-rotate.cmd` menghasilkan baris `FAIL` atau exit non-zero.
- Restore drill menghasilkan `verification.status` bukan `pass`, `productionActivationAttempted` bukan `false`, atau `productionDataTouched` bukan `false`.

### Langkah segera

1. STOP pekerjaan backup/restore/rotation yang sedang dipegang. Jangan lanjut ke copy USB bila create/verify gagal.
2. Simpan output command/JSON atau foto layar. Catat `backup.id`, path backup root, USB/label media, jam, operator, dan pesan persis.
3. Bila Anda operator backup terlatih dan sedang berada di terminal PowerShell, bersihkan secret sementara meskipun command berhenti:

```powershell
Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET -ErrorAction SilentlyContinue
```

4. Jangan copy paket gagal ke USB. Pisahkan USB/media yang terlibat tanpa menghapus isinya.
5. Nilai penyebab dari pesan. Bila hanya media/USB gagal checksum tetapi database dan backup sumber valid, gunakan jalur rotasi resmi dengan media/port lain setelah owner setuju. Bila database integrity atau key custody terlibat, berhenti dan masuk skenario 1 atau 7.
6. Setelah penyebab diperbaiki owner/teknisi, buat backup protected baru melalui prosedur harian dan verify sampai `verification.result = pass`; jangan mengandalkan backup gagal lama.
7. Bila kegagalan menyangkut recoverability/key/custody, restore drill harus diulang sesuai runbook backup setelah jalur aman pulih.

### Yang DILARANG dilakukan

- Menghapus, rename, edit, atau memindahkan file backup yang gagal.
- Membuka paket protected manual atau menyalin plaintext `.sqlite` ke/dari USB.
- Memakai copy manual Explorer/robocopy sebagai pengganti `scripts\ops\usb-rotate.cmd`.
- Memakai backup yang pernah gagal authenticity untuk restore/drill.
- Menaruh password/device secret/private key di argument CLI, log, screenshot, chat, atau file.
- Membuat catalog/key kedua secara improvisasi.
- Menjalankan `node scripts/drill/run-drills.ts` sebagai pengganti drill mingguan; script itu untuk evidence internal/migration dengan binding khusus.

### Kapan eskalasi

- **Hari yang sama:** semua kegagalan backup production dilaporkan owner; jangan menunggu jadwal berikutnya tanpa backup valid.
- **Segera:** signature invalid, payload/hash mismatch, catalog/key mismatch, USB hilang, chain of custody tidak jelas, integrity/FK database gagal, atau indikasi tampering.
- **Teknisi wajib:** bila perlu mengubah catalog, key custody, media recovery, atau prosedur restore.

### Dokumen yang dirujuk

- [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 6, 7, 8, 10, 11, dan 12.
- [Runbook: Backup key custody](../runbooks/backup-key-custody.md).
- [Runbook Automasi Owner](../runbooks/owner-migration-automation.md) bagian 7.
- [Backup/Restore E2E Audit](../reviews/backup-restore-e2e-audit-2026-12.md).

## 7. Skenario 4 — Restore diperlukan

### Tanda-tanda

- Mesin utama rusak/hilang, database tidak dapat boot, file data rusak, atau migration abort memerlukan restore-only.
- Operator mulai berpikir “ambil backup USB lalu ganti database”. Itu sendiri tanda bahaya: restore produksi **bukan** prosedur operator.
- Layar **Backup** pada HEAD menyatakan **Restore produksi belum aktif** dan surface hanya untuk backup manual, inventaris, verifikasi snapshot/salinan, serta uji restore file non-produksi.

### Langkah segera

1. **Stop operasi pada mesin/data yang rusak atau dicurigai corrupt.** Jangan terus menulis transaksi baru ke state yang diragukan.
2. Amankan mesin, SSD/hard disk, USB backup, receipt rotasi, media key custody, catatan manual, dan bukti pembayaran.
3. Catat backup terakhir yang diketahui verify pass: `backup.id`, tanggal, label USB-A/USB-B, lokasi copy, dan evidence drill terakhir bila ada.
4. Hubungi owner dan teknisi/implementer. Owner memutuskan apakah toko tutup atau memakai catatan manual darurat. Catatan manual bukan transaksi aplikasi sampai rekonsiliasi resmi.
5. Tunggu teknisi memilih jalur recovery resmi yang berlaku saat itu. Pada HEAD tidak ada aktivasi produksi, replay/merge operator-facing, cloud restore, scheduler restore, atau restore produksi yang boleh dianggap aktif hanya karena drill file pass.
6. Setelah recovery teknis selesai, owner/teknisi harus melakukan rekonsiliasi transaksi tidak jelas, laci, approval menunggu, opname aktif, piutang, fraud, perangkat, dan backup terbaru sebelum operasi normal.

### Yang DILARANG dilakukan

- Mengembalikan atau menimpa database produksi sendiri.
- Menjalankan file backup langsung atau membuka paket protected manual.
- Menggunakan USB backup sebagai database siap pakai.
- Menginstall ulang/format mesin sebelum evidence diamankan.
- Menganggap restore selesai hanya karena login muncul.
- Menghapus database lama yang rusak; simpan sebagai bukti.
- Menggunakan plaintext copy/verify-copy; jalur plaintext memang retired.

### Kapan eskalasi

Selalu segera ke owner dan teknisi/implementer. Eskalasi menjadi security incident bila restore diperlukan karena tampering, key compromise, perangkat hilang/dicuri, atau perubahan file yang tidak sah.

### Dokumen yang dirujuk

- [Panduan Darurat](../panduan-operator/panduan-darurat.md) bagian 5 dan 6.
- [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 8 dan 10.
- [Validasi Restore Drill End-to-End](../reviews/restore-drill-validation-2026-12.md): drill backend pass, tetapi `PRODUCTION-RESTORE-NOT-ACTIVE` tetap scope boundary.
- [Runbook Migrasi Produksi Exact-Money](exact-money-production-migration-runbook.md) bagian 9.

## 8. Skenario 5 — Listrik mati saat shift

### Tanda-tanda

- UPS bunyi/alarm, layar berkedip, listrik tidak stabil, atau mesin mati mendadak.
- Browser/server POS berhenti saat checkout, response submit hilang, refresh/crash terjadi, atau operator tidak tahu apakah penjualan sudah tersimpan.
- Setelah listrik kembali, aplikasi tidak mau start atau transaksi terakhir tidak jelas.

### Langkah segera

1. Bila listrik masih tidak stabil tetapi ada waktu aman: hentikan transaksi baru, selesaikan hanya transaksi yang sudah jelas, catat nomor penjualan terakhir, tutup laci bila memang akhir shift, lalu shutdown normal.
2. Bila listrik mati mendadak: catat jam, kasir, item/qty/total, kanal pembayaran, bukti pembayaran pelanggan, dan apakah tombol simpan sempat ditekan.
3. Bila mati tepat saat simpan, anggap transaksi **tidak jelas**. Tahan penyelesaian sesuai keputusan owner; jangan input ulang otomatis.
4. Setelah listrik stabil, nyalakan mesin sekali dan buka aplikasi sekali. Bila normal, owner/admin memeriksa transaksi tidak jelas dan selisih laci sebelum input baru.
5. Bila startup error, masuk skenario 1 atau ikuti bagian 4 [Panduan Darurat](../panduan-operator/panduan-darurat.md).
6. Untuk pembayaran non-tunai, jangan menganggap QRIS/transfer masuk tanpa bukti resmi yang dapat diverifikasi owner/admin.

### Yang DILARANG dilakukan

- Menekan power atau mencabut listrik berulang-ulang untuk mencoba.
- Input ulang transaksi yang mungkin sudah tersimpan.
- Menyalin database untuk melanjutkan di laptop lain.
- Menjalankan dua instance aplikasi pada data yang sama.
- Mengabaikan selisih laci atau transaksi tidak jelas karena antrean pelanggan panjang.

### Kapan eskalasi

- **Owner/admin:** setiap transaksi tidak jelas, selisih laci, atau pembayaran non-tunai tanpa bukti.
- **Teknisi:** aplikasi tidak mau start, error startup berulang, integrity/corruption dicurigai, atau mesin/UPS rusak.
- **Vendor hardware/listrik:** bila UPS, listrik toko, atau perangkat fisik bermasalah.

### Dokumen yang dirujuk

- [Panduan Darurat](../panduan-operator/panduan-darurat.md) bagian 2, 4, 7, dan 8.
- [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 9 — power-loss hardware drill berkala, bukan prosedur di tengah insiden pelanggan.
- [Audit Resilience Disconnect POS](../reviews/pos-disconnect-resilience-2026-12.md) untuk teknisi.

## 9. Skenario 6 — Komputer kasir rusak

### Tanda-tanda

- Tidak menyala, layar mati, keyboard/touchscreen rusak, bunyi tidak normal, bau terbakar, baterai/UPS rusak, aplikasi macet total, atau error hardware/disk.
- Windows/aplikasi tidak boot, server lokal tidak hidup, atau browser tidak dapat membuka POS.
- Perangkat hilang/dicuri juga harus diperlakukan sebagai potensi security incident.

### Langkah segera

1. Hentikan pemakaian perangkat. Bila ada bahaya listrik/fisik, utamakan keselamatan dan jangan coba membuka perangkat.
2. Catat gejala persis dan foto error. Jangan restart berulang bila ada bunyi/bau/bahaya.
3. Amankan USB backup, media key custody, receipt, laci, catatan transaksi, dan bukti pembayaran. Jangan biarkan media key ikut hilang bersama perangkat.
4. Hubungi owner, teknisi/implementer, dan vendor hardware bila perlu.
5. Bila toko harus tetap melayani pelanggan, owner harus memutuskan tertulis apakah memakai catatan manual darurat atau perangkat cadangan. Catatan manual bukan transaksi aplikasi sampai rekonsiliasi resmi.
6. Perangkat cadangan hanya boleh dipakai melalui prosedur teknisi/owner; jangan copy database atau “coba restore” sendiri.
7. Bila perangkat hilang/dicuri atau key media ikut terdampak, lanjutkan juga skenario 7 dan tinjau akses/akun/perangkat bersama owner.

### Yang DILARANG dilakukan

- Membuka casing, mencabut hard disk/SSD, atau menyalin database sendiri.
- Menginstall ulang Windows/aplikasi tanpa instruksi teknisi.
- Memakai laptop lain untuk restore dengan copy file manual.
- Menghapus data lama atau membuang perangkat sebelum owner/teknisi menyatakan evidence selesai.
- Menyimpan recovery key dan backup yang ia buka pada satu tas/lokasi yang sama.

### Kapan eskalasi

- **Owner:** selalu.
- **Teknisi/implementer:** bila data/aplikasi tidak dapat diakses, restore dibutuhkan, atau ada tanda corruption.
- **Vendor hardware:** bila murni kerusakan fisik dan data tidak terdampak.
- **Security escalation:** bila perangkat hilang/dicuri, dipakai pihak tidak berwenang, atau media key/backup ikut tidak terkendali.

### Dokumen yang dirujuk

- [Panduan Darurat](../panduan-operator/panduan-darurat.md) bagian 3, 4, 5, dan 6.
- [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 7, 8, dan 10.
- [Runbook: Backup key custody](../runbooks/backup-key-custody.md) bagian 8–11.

## 10. Skenario 7 — Owner key hilang atau compromise

“Owner key” di sini berarti backup signing key Ed25519 dan recovery key RSA yang diatur pada [Runbook: Backup key custody](../runbooks/backup-key-custody.md). Ini **bukan** password login owner biasa.

### Tanda-tanda

- Media private key hilang, rusak, tertinggal di tempat tidak terkendali, atau chain of custody tidak dapat dijelaskan.
- Fingerprint tidak cocok, signing/recovery key unavailable, backup manual blocked, atau command evidence/migration menolak key.
- File private key muncul di repo, artifact, chat, email, cloud notes, clipboard, folder shared, atau output audit/log.
- Ada key epoch aktif/rotasi yang tidak dikenali owner.
- Satu custody copy hilang sehingga margin dua copy terpisah tidak lagi terbukti.
- Owner meninggal/tidak tersedia dan pihak lain meminta akses key tanpa jalur succession sah.

### Langkah segera

1. STOP semua operasi yang memakai atau membuktikan key: backup/create/copy/drill, evidence migration, migration, restore preparation, signing, dan rotation sampai owner menilai custody.
2. Jangan sentuh atau copy file key tambahan. Foto/catat lokasi temuan, nama file, waktu, orang yang mengetahui, dan bukti exposure tanpa menyalin isi key.
3. Amankan media custody yang masih sah dan pisahkan dari backup yang ia lindungi.
4. Hubungi owner dan teknisi/security pendamping segera. Bila owner tidak tersedia, ikuti jalur succession resmi pada custody runbook; jangan menyerahkan key kepada pihak yang tidak sah.
5. Owner/teknisi yang sudah dilatih memakai command lifecycle resmi `node src/backup/cli.ts` seperti `rotate-signing-key`, `retire-signing-key`, `rotate-recovery-key`, `retire-recovery-key`, atau `register-recovery-key` sesuai cabang prosedur di custody runbook. Operator non-teknis tidak boleh berimprovisasi menjalankannya tanpa owner/teknisi.
6. Bila compromise dicurigai, key lama tidak boleh dipakai lagi untuk signature/backup/evidence baru. Custody runbook mewajibkan clean key didaftarkan pada maintenance window yang sama; tidak boleh ada production/evidence operation selama gap zero-active.
7. Setelah incident, review audit, backup, catalog, device, credential, exposure window, dan semua plaintext copy yang mungkin terpapar.

### Yang DILARANG dilakukan

- Mengirim private key lewat chat/email/cloud atau menyalinnya ke clipboard/repository/artifact/log.
- Mengoper private key sebagai argument CLI; secret harus melalui mekanisme yang ditetapkan custody runbook.
- Membuat key pengganti diam-diam atau mengedit tabel key epoch manual.
- Menghapus public metadata epoch lama; metadata itu diperlukan untuk verifikasi historis dan investigasi.
- Menganggap copy hilang selalu aman atau selalu compromise; owner harus menilai chain of custody.
- Melanjutkan migration/evidence production saat key custody belum jelas.

### Kapan eskalasi

Selalu **segera** ke owner dan teknisi/security. Eskalasi succession/hukum diperlukan bila owner meninggal/tidak tersedia, sengketa kendali key muncul, atau pihak tidak sah meminta akses.

### Dokumen yang dirujuk

- [Runbook: Backup key custody](../runbooks/backup-key-custody.md) bagian 3–11.
- [Runbook Operasi Backup Harian](backup-operations-runbook.md) bagian 4.1 dan 10.4.
- [Validasi Backup Key Custody CLI](../reviews/key-custody-validation-2026-12.md).
- [Runbook Migrasi Produksi Exact-Money](exact-money-production-migration-runbook.md) bagian 12.

## 11. Skenario 8 — Migration abort, gagal, atau berhenti di tengah

> **STATUS: respons incident historis / pending-r2-program.** Skenario ini tetap dipakai bila ada migration monolitik lama yang terlanjur dimulai atau evidence lama harus diamankan, tetapi window monolitik baru tidak boleh dijadwalkan. Scaling evidence membuktikan chain current tidak feasible pada produksi ±2,9 juta sales.

### Tanda-tanda

- Preflight gagal, writer masih aktif, backup invalid/basi, disk kurang, artifact lama, adapter/input invalid, power/environment tidak stabil, atau waktu tidak cukup.
- USB rotation, drill, evidence generation, control DDL, activation, retirement, startup final, smoke POS, atau backup final gagal.
- Error seperti `exact_money_lane_incomplete`, `schema_version_incoherent`, artifact/hash/signature/fingerprint mismatch, `serial integration lock already exists`, `another SQLite writer is active`, atau report fail.
- Mesin crash/listrik mati saat window migration.
- Window monolitik lama mencapai hard checkpoint dan chain belum lengkap; untuk produksi current, scaling blocker EM-6/OOM sudah cukup menjadi alasan tidak membuka window sama sekali.

Tidak ada tombol “abort” migration untuk operator. “Abort” berarti **STOP forward progress, freeze writer, preserve evidence, lalu owner/teknisi memilih continue sah atau restore-only incident lane**.

### Langkah segera

1. STOP pada step terakhir. Jangan menjalankan step berikutnya, jangan skip, jangan reorder, dan jangan mencoba ulang berulang.
2. Freeze writer: POS server, backup writer, restore job, sync, dan SQLite writer lain tetap berhenti sampai owner/teknisi migration memutuskan lane.
3. Simpan persis output terminal/CLI, exit code, waktu, window ID, actor owner, artifact root, step/slice, schema bila diketahui, dan hash/report yang sudah dihasilkan.
4. Jangan edit evidence JSON/artifact/report/audit. Bila evidence salah, lane resmi yang menghasilkan evidence baru; file lama tetap disimpan.
5. Cabut/amankan private signing key dari mesin sesuai instruksi owner/teknisi bila window dibatalkan atau tidak sedang dipakai.
6. Owner + teknisi migration menentukan fase:
   - **pre-mutation abort:** belum ada mutation migration; dokumentasikan, cabut key, dan jadwalkan ulang/putuskan reopen;
   - **mutation/control/activation/retirement sudah dimulai:** state intermediate/dormant bukan operasional; rollback adalah restore-only dari protected backup pre-window yang verified dengan continuity/replay analysis bila ada write di luar freeze;
   - **post-migration sebelum reopen:** traffic tetap tertutup sampai startup, smoke POS, final backup, integrity/FK, dan custody evidence semuanya pass.
7. Jangan buka traffic POS hanya karena aplikasi tampak bisa login. Reopen adalah keputusan owner setelah evidence gate lengkap.

### Yang DILARANG dilakukan

- Reverse SQL rollback, edit `PRAGMA user_version`, table, trigger, view, marker, artifact, hash, report, atau audit manual.
- Menjalankan migration/evidence command pada database produksi hanya untuk “mencoba”; tidak ada dry-run aman end-to-end.
- Memakai artifact lama/beda window/beda owner/beda installation/beda process.
- Menambal artifact/hash/signature/fingerprint atau copy fingerprint dari artifact/database bila sumber independent hilang.
- Memakai plaintext backup copy sebagai jalur recovery.
- Memulai mutation baru setelah hard checkpoint bila chain belum lengkap.

### Kapan eskalasi

Selalu segera ke owner dan teknisi migration. Eskalasi paralel: skenario 1 bila corruption/integrity terlibat; skenario 4 bila restore diperlukan; skenario 5 bila power loss memicu abort; skenario 7 bila signing/recovery key atau fingerprint custody terlibat.

### Dokumen yang dirujuk

- [Runbook Migrasi Produksi Exact-Money](exact-money-production-migration-runbook.md) bagian 5.1, 6.1, 9, 10, 11, dan 12.
- [Rencana Menit-per-Menit Window Migrasi](migration-window-minute-by-minute.md) bagian 4, 5, dan 6.
- [Runbook Automasi Owner](../runbooks/owner-migration-automation.md).
- [Owner Decision Packet](owner-decision-packet-2026-12.md).

## 12. Setelah insiden dinyatakan selesai

Jangan langsung kembali normal hanya karena error hilang. Owner/teknisi harus menutup insiden dengan checklist:

1. Evidence awal lengkap: foto/error, output command, JSON, receipt, artifact, log manual, dan timeline.
2. Semua transaksi tidak jelas sudah direkonsiliasi atau diputuskan owner.
3. Laci, pembayaran non-tunai, approval menunggu, opname aktif, piutang, fraud, perangkat, dan stok yang terdampak sudah diperiksa.
4. Database final lulus integrity/FK atau teknisi menyatakan state operasional yang sah.
5. Backup protected baru dibuat setelah sistem sehat dan verify pass.
6. Rotasi USB-A/USB-B dilakukan melalui jalur resmi dan custody dicatat.
7. Bila key/backup/migration terlibat, evidence custody/rotation/compromise/incident decision lengkap.
8. Catatan insiden final berisi penyebab, kerugian/perbedaan, keputusan owner, tindakan perbaikan, dan pencegahan.
9. Evidence lama tidak dihapus sampai owner/teknisi menyatakan investigasi selesai.

## 13. Verifikasi referensi pada HEAD

Referensi berikut dicek terhadap tree saat dokumen ini ditulis:

| Referensi | Status pada HEAD |
| --- | --- |
| `docs/panduan-operator/panduan-darurat.md` | ada |
| `docs/ops/backup-operations-runbook.md` | ada |
| `docs/ops/fraud-operations-runbook.md` | ada |
| `docs/ops/piutang-operations-runbook.md` | ada |
| `docs/runbooks/backup-key-custody.md` | ada |
| `docs/runbooks/owner-migration-automation.md` | ada |
| `docs/ops/exact-money-production-migration-runbook.md` | ada |
| `docs/ops/migration-window-minute-by-minute.md` | ada |
| `docs/ops/owner-decision-packet-2026-12.md` | ada |
| `docs/reviews/backup-restore-e2e-audit-2026-12.md` | ada |
| `docs/reviews/crash-integrity-audit-2026-12.md` | ada |
| `docs/reviews/key-custody-validation-2026-12.md` | ada |
| `docs/reviews/pos-disconnect-resilience-2026-12.md` | ada |
| `docs/reviews/restore-drill-validation-2026-12.md` | ada |
| Menu **Fraud** route `#/fraud` permission `fraud.read` | ada di `src/client/auth.ts` dan `src/client/App.tsx` |
| Menu **Audit** route `#/audit` permission `audit.read` | ada di `src/client/auth.ts` dan `src/client/App.tsx` |
| Menu **Backup** route `#/admin/backup` permission `backup.read` | ada di `src/client/auth.ts` dan `src/client/App.tsx` |
| Menu **Piutang** route `#/piutang` permission `piutang.reminder.view`/`piutang.read` | ada di `src/client/auth.ts` dan `src/client/App.tsx` |
| Tombol **Buat backup manual**, **Verifikasi snapshot**, **Verifikasi salinan**, **Uji restore file non-produksi**, dan banner **Restore produksi belum aktif** | ada di `src/client/screens/admin/BackupScreen.tsx` |
| Tombol **Jalankan scan manual**, **Muat ulang**, checkbox **Hanya belum direview**, disposition `reviewed`/`false-positive`/`escalated` | ada di `src/client/screens/FraudScreen.tsx` |
| `node src/backup/cli.ts` subcommands `create`, `verify`, `drill`, signing/recovery key lifecycle | ada di `src/backup/cli.ts` |
| `scripts\ops\usb-rotate.cmd` | ada |
| `scripts\ops\preflight-check.cmd` | ada |
| `scripts\ops\power-loss-drill.cmd` | ada |
| `scripts\ops\post-migration-smoke.cmd` | ada |
| `scripts\drill\run-drills.ts` | ada; hanya untuk evidence internal/migration, bukan drill mingguan operator |

## 14. Sumber dan hubungan dokumen

Runbook ini sengaja tidak menduplikasi prosedur rinci yang sudah ada:

- detail backup harian/verify/USB/drill ada di [Runbook Operasi Backup Harian](backup-operations-runbook.md);
- detail fraud review/disposition ada di [Runbook Operasi Fraud](fraud-operations-runbook.md);
- detail penagihan/piutang ada di [Runbook Operasional Piutang](piutang-operations-runbook.md);
- detail key custody/compromise/rotation ada di [Runbook: Backup key custody](../runbooks/backup-key-custody.md);
- detail listrik/perangkat/startup/restore belum aktif ada di [Panduan Darurat](../panduan-operator/panduan-darurat.md);
- detail migration gate/rollback/continuity ada di [Runbook Migrasi Produksi Exact-Money](exact-money-production-migration-runbook.md) dan [Rencana Menit-per-Menit Window Migrasi](migration-window-minute-by-minute.md).

Bila dua dokumen tampak konflik saat insiden, pilih tindakan yang lebih konservatif/fail-closed, bekukan evidence, dan eskalasi; jangan memilih interpretasi yang lebih longgar hanya agar operasional dapat lanjut.
