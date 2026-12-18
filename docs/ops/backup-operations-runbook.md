# Runbook Operasi Backup Harian — Owner Non-Teknis

**Untuk siapa:** owner toko atau operator yang ditunjuk owner, tanpa latar teknis.  
**Tujuan:** memastikan backup harian benar-benar dibuat, diverifikasi, dibawa keluar toko, dan sesekali diuji restore tanpa menyentuh data produksi.  
**Berlaku untuk:** HEAD `91336ed263989056d485e85c03b55eb8452ab389`. Perintah di dokumen ini mengikuti CLI/script yang ada pada HEAD tersebut.  
**Dokumen pendamping wajib:** `docs/runbooks/backup-key-custody.md` untuk semua pekerjaan recovery key, signing key, rotasi key, dan respons compromise.

> **Batas penting:** dokumen ini bukan izin untuk melakukan production restore, production migration, atau aktivasi continuity. Production restore memang belum aktif. Semua drill di sini bersifat uji non-produksi atau drill hardware pada database terpisah.
>
> **Lifecycle/authority R1:** `LIVE-OPERATIONAL-NONMIGRATION`. ADR 0019 backup/restore adalah `APPROVED-PRECEDENT` pada `owner-decision-register-r1`; runbook ini menjalankan kontrol operasionalnya tetapi tidak memutus ulang owner choice, tidak membuka freeze, dan bukan migration approval. Bagian migration evidence/copy rehearsal tetap subordinate ke XG-17/XG-23/XG-27 dan register canonical.

## 1. Aturan paling penting

1. **Backup yang belum diverifikasi belum dianggap ada.** File yang hanya “terlihat ada” bukan bukti backup bisa dipakai.
2. **Backup yang belum pernah lulus restore drill belum membuktikan recoverability.** Drill mingguan wajib, bukan opsional.
3. **Jangan copy `.sqlite` dengan Explorer, robocopy, atau drag-and-drop.** USB hanya boleh diisi melalui `scripts\ops\usb-rotate.cmd`.
4. **Jangan memakai `copy` atau `verify-copy` dari backup CLI.** Pada HEAD kedua command itu sengaja retired/fail-closed.
5. **Jangan menaruh password, device secret, recovery private key, signing private key, seed phrase, atau passphrase sebagai argument command.** Password dan device secret hanya lewat environment variable sementara. Key handling mengikuti `docs/runbooks/backup-key-custody.md`.
6. **Satu `FAIL` berarti STOP.** Jangan patch file, jangan edit manifest, jangan hapus evidence, dan jangan mencoba berulang tanpa memperbaiki penyebab.
7. **Output JSON adalah sumber keputusan.** Untuk command `verify`, jangan menilai hanya dari exit code karena CLI dapat tetap exit `0` walaupun hasil verification bukan `pass`; baca field `verification.result`. Untuk `drill`, tetap baca `verification.status` walaupun HEAD sudah memberi exit nonzero untuk drill yang gagal.

## 2. Istilah dalam bahasa sederhana

| Istilah | Arti untuk owner |
| --- | --- |
| Protected backup | Paket backup resmi yang intinya berisi encrypted payload `.ksbrpkg`, signed manifest `.manifest.v2.json`, dan signature `.sig`; bila coverage attachment aktif, manifest juga mengikat evidence byte external artifact |
| Verify | Pemeriksaan bahwa paket backup tidak berubah, signature valid, dan catalog evidence cocok |
| Restore drill | Uji membuka backup ke folder scratch/sementara. Data produksi tidak diganti |
| Catalog | Catatan evidence backup yang disetujui owner dan terpisah/terlindungi menurut attestation owner |
| USB rotation | Penyalinan paket protected terbaru ke USB khusus melalui script resmi, lalu checksum diperiksa ulang |
| Recovery key | Kunci owner untuk membuka backup terenkripsi saat drill/restore. Private key tidak pernah masuk database atau repository |
| Signing key | Kunci untuk menandatangani manifest/evidence backup. Berbeda dari recovery key |

## 3. Yang tersedia dan tidak tersedia pada HEAD

### Tersedia dan boleh dipakai sesuai runbook ini

| Kebutuhan | Command/script nyata |
| --- | --- |
| Membuat protected backup manual | `node src/backup/cli.ts create` atau `npm run backup:operator -- create` |
| Melihat inventory backup | `node src/backup/cli.ts list` |
| Verify protected backup | `node src/backup/cli.ts verify` |
| Restore drill non-produksi | `node src/backup/cli.ts drill` |
| Review/rotasi retention lokal | `node src/backup/cli.ts retention` |
| Copy protected backup ke USB | `scripts\ops\usb-rotate.cmd` |
| Power-loss hardware drill | `scripts\ops\power-loss-drill.cmd` |

### Tidak tersedia atau sengaja tidak aktif pada HEAD

1. **Tidak ada command owner yang menginstal Windows Task Scheduler/daemon backup, dan scheduler database default masih disabled.** Karena itu jadwal harian di dokumen ini adalah prosedur manual yang dijalankan owner/operator pada jam yang tetap. Jangan menganggap backup berjalan sendiri. Ini juga berarti runbook harian manual **tidak** memenuhi tier BR-G1 snapshot lokal per 60 menit; tier automated itu tetap gap produksi sampai scheduler resmi diaktifkan atau owner menulis keputusan risiko baru.
2. **Backup CLI `create` selalu membuat backup `kind='manual'`** ketika dijalankan manusia. Jangan memalsukan backup `scheduled`; capability scheduled memang service-only.
3. **Production restore tidak aktif.** Drill hanya membuktikan backup bisa dibuka di scratch/non-produksi.
4. **`copy` dan `verify-copy` plaintext retired.** Jalur resmi keluar mesin adalah `usb-rotate.cmd` untuk paket protected.
5. **USB rotation belum sah untuk backup yang mengklaim `database_plus_external_bytes`.** Bila error itu muncul, script sengaja menolak karena external artifact bytes belum portable/terenkripsi sebagai paket USB. Jangan copy folder `.artifacts` manual.
6. **Retention lokal tidak membersihkan USB.** Retention protected package lokal memakai policy 7 daily + 4 weekly + 12 monthly, tetapi USB copy adalah media custody terpisah dan tidak otomatis dipruning.

## 4. Persiapan sekali sebelum jadwal harian dimulai

Lakukan sekali, dengan tenang, di luar jam sibuk.

### 4.1 Pastikan key custody sudah benar

Ikuti `docs/runbooks/backup-key-custody.md`; jangan meringkas atau mengganti prosedur key dari dokumen ini. Minimum yang harus sudah benar sebelum backup harian:

- satu active signing key yang sah;
- untuk backup harian, host produksi harus memiliki OS-protected signing-key custody metadata yang cocok dengan active signing epoch; bila owner memakai external signing key tanpa custody host yang cocok, protected backup memang sengaja fail-closed;
- satu active recovery key yang sah;
- minimal dua custody copies recovery key yang terpisah secara fisik;
- fingerprint public key tercatat dalam evidence non-secret;
- private key tidak berada di repository, backup directory, chat, screenshot, cloud notes, atau clipboard manager.

Jika command backup nanti mengeluarkan error tentang signing key, recovery key, key epoch, fingerprint, zero-active key, atau compromise: **STOP dan kembali ke `backup-key-custody.md`**. Jangan membuat key baru berulang tanpa membaca status epoch.

### 4.2 Pastikan catalog backup sudah dikonfigurasi dengan benar

Protected backup membutuhkan **tepat satu** active owner-approved catalog configuration. Catalog adalah evidence anchor; owner menyatakan bahwa lokasinya owner-controlled, write-protected, dan separated/offsite. Software mencatat attestation itu, tetapi tidak dapat membuktikan sifat fisik media secara teknis.

Untuk operasi harian, owner cukup memastikan backup dan verify sudah pernah pass. Sebelum `create`, `verify`, atau `drill`, media/folder catalog yang dipilih saat konfigurasi harus terpasang pada **path yang sama** dengan path yang didaftarkan. Bila catalog berada di USB khusus dan Windows memberi huruf drive berbeda, STOP; jangan mendaftarkan path baru sebagai catalog kedua. Minta teknisi/owner mengembalikan huruf/path yang benar.

**Jangan** menjalankan `configure-catalog` berulang atau membuat catalog kedua untuk “mencoba”. Bila output error menyebut `catalog_configuration_required` atau `exactly one active owner-approved catalog configuration is required`, hentikan pekerjaan dan eskalasikan ke teknisi/owner yang memahami keputusan catalog. Membuat konfigurasi kedua dapat membuat backup berikutnya fail-closed.

### 4.3 Siapkan media dan label fisik

Siapkan:

1. **USB-A** — USB khusus backup, diberi label fisik `KASIR-A`.
2. **USB-B** — USB khusus backup kedua, diberi label fisik `KASIR-B`.
3. Satu folder kerja operasional, misalnya `D:\KasirOps`.
4. Satu buku/log operasional atau spreadsheet sederhana.

Aturan media:

- USB hanya untuk backup KasirSendiri; jangan dipakai file lain.
- Jangan memformat ulang atau menghapus folder backup lama sendiri. HEAD tidak menyediakan pruning USB otomatis.
- Bila USB hampir penuh atau copy gagal karena media penuh, STOP. Default aman: jadwalkan penggantian sepasang USB baru, beri label periode pada pasangan lama, dan simpan pasangan lama sebagai archival/offline copy sampai ada keputusan owner tertulis serta copy pengganti yang sudah verify pass. Jangan menghapus package secara asal untuk membuat ruang.

### 4.4 Isi lembar path instalasi

Tulis path nyata toko pada lembar kerja ini. Jangan memakai contoh apa adanya bila instalasi berbeda.

| Variabel | Contoh | Nilai nyata toko |
| --- | --- | --- |
| Folder repo/aplikasi | `C:\kasir-sendiri` | `________________` |
| Database produksi `$Db` | `D:\KasirSendiriData\kasir.sqlite` | `________________` |
| Folder ops `$OpsRoot` | `D:\KasirOps` | `________________` |
| Folder backup `$BackupRoot` | `D:\KasirOps\backup` | `________________` |
| Folder scratch drill `$ScratchRoot` | `D:\KasirOps\drill-scratch` | `________________` |
| Media/path catalog yang sudah didaftarkan | `G:\kasir-backup-catalog\backup-catalog.jsonl` | `________________` |
| Username operator backup `$BackupUser` | `owner` | `________________` |
| Lokasi recovery private key saat drill | `E:\owner-recovery-private.pem` | `________________` |
| Label mesin kasir | `kasir-depan-01` | `________________` |
| Model UPS | `APC BX950` | `________________` |
| Umur baterai UPS dalam bulan | `18` | `________________` |
| Nama backup custodian | `________________` | `________________` |

## 5. Jadwal harian yang wajib

Jadwal minimum berikut mengikuti keputusan RPO owner: copy offline/offsite maksimal 24 jam/close-of-business. Pilih jam tetap dan jangan digeser tanpa catatan.

| Waktu | Pekerjaan | Bukti yang harus ada |
| --- | --- | --- |
| Setiap hari, setelah transaksi terakhir dan sebelum mesin dimatikan; target runbook ini 21.00 waktu lokal atau maksimal 30 menit setelah tutup, mana yang lebih ketat untuk toko | Buat backup protected, lalu verify | Output create dan verify tersimpan; `verification.result = pass` |
| Setiap hari, masih dalam window tutup toko | Copy backup terbaru ke USB-A dan USB-B dengan `usb-rotate.cmd` | Semua baris output `PASS`; dua evidence JSON rotation tersimpan |
| Setiap hari, sebelum semua orang pulang | USB-A dibawa owner ke lokasi terpisah; USB-B dibawa backup custodian ke lokasi berbeda | Nama pembawa, jam keluar, dan lokasi dicatat di log |
| Setiap minggu pada hari quiet yang ditetapkan owner | Restore drill memakai backup terbaru | `verification.status = pass`, drill run id tercatat |
| Sesuai bagian 9 | Power-loss hardware drill | `power-loss-physical-evidence.json` hasilnya `PASS` |

Bila ada transaksi setelah backup dibuat, transaksi itu **belum masuk backup tersebut**. Karena itu backup harian harus dilakukan setelah transaksi benar-benar selesai.

## 6. Prosedur harian: create + verify

### 6.1 Buka terminal dan isi variabel

Buka PowerShell, masuk ke folder aplikasi, lalu isi variabel sesuai lembar path toko. Jalankan ulang blok ini setiap kali memulai window backup agar nama evidence tidak menimpa hasil run sebelumnya. Contoh:

```powershell
cd C:\kasir-sendiri
node --version

$Db = 'D:\KasirSendiriData\kasir.sqlite'
$OpsRoot = 'D:\KasirOps'
$BackupRoot = 'D:\KasirOps\backup'
$ScratchRoot = 'D:\KasirOps\drill-scratch'
$BackupUser = 'owner'

$EvidenceDir = Join-Path $OpsRoot ('backup-evidence\' + (Get-Date -Format 'yyyy-MM-dd'))
New-Item -ItemType Directory -Force $EvidenceDir | Out-Null
$RunStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
```

`node --version` harus menunjukkan Node 26.x. Bila bukan 26.x, STOP; jangan menjalankan backup CLI.

### 6.2 Masukkan secret sementara

```powershell
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Password operator backup'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Device secret operator backup'
```

Jangan menulis nilai yang diketik ke log, screenshot, chat, atau file. Setelah selesai, kedua environment variable harus dibersihkan seperti di bagian 6.5.

### 6.3 Buat backup dan simpan output

```powershell
$CreateText = node src/backup/cli.ts create --db $Db --username $BackupUser --backup-root $BackupRoot | Out-String
if ($LASTEXITCODE -ne 0) { throw 'Backup gagal dibuat. STOP; ikuti bagian kegagalan.' }
$CreateText | Set-Content -Encoding utf8 (Join-Path $EvidenceDir "01-create-$RunStamp.json")
$Create = $CreateText | ConvertFrom-Json
$BackupId = [string]$Create.backup.id
if ($BackupId.Length -eq 0) { throw 'Output create tidak memuat backup.id. STOP.' }
Write-Host "Backup dibuat: $BackupId"
```

Yang benar: muncul JSON dengan `backup.id`. Catat `backup.id` di log harian.

### 6.4 Verify backup yang baru dibuat

```powershell
$VerifyText = node src/backup/cli.ts verify --db $Db --username $BackupUser --backup-id $BackupId | Out-String
$VerifyText | Set-Content -Encoding utf8 (Join-Path $EvidenceDir "02-verify-$RunStamp.json")
$Verify = $VerifyText | ConvertFrom-Json
if ($Verify.verification.result -ne 'pass') { throw "Backup gagal verify: $($Verify.verification.reason). STOP; ikuti bagian kegagalan." }
Write-Host "PASS verify: $BackupId"
```

Backup harian hanya boleh dianggap selesai bila output memuat:

```text
verification.result = pass
```

Jangan menganggap sukses hanya karena command selesai tanpa error. Untuk `verify`, hasil JSON adalah keputusan utama.

### 6.5 Bersihkan secret dari terminal

```powershell
Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET -ErrorAction SilentlyContinue
```

Setelah itu lanjutkan rotasi USB di bagian 7.

## 7. Rotasi USB offsite — keputusan operasional toko

Keputusan minimum yang dipakai runbook ini:

1. **Jumlah copy USB: dua copy aktif**, yaitu USB-A dan USB-B.
2. **Keduanya diperbarui setiap hari setelah backup verify pass.** Ini memenuhi target offsite/disaster copy maksimal 24 jam/close-of-business.
3. **USB-A dibawa owner** ke lokasi yang terpisah dari toko, misalnya brankas rumah owner.
4. **USB-B dibawa backup custodian** yang ditunjuk tertulis oleh owner, misalnya pasangan/keluarga owner atau manager terpercaya, ke lokasi yang berbeda dari lokasi USB-A.
5. **USB-A dan USB-B tidak boleh bermalam di tas, kendaraan, rumah, atau laci yang sama.** Tujuan dua copy adalah terpisahnya risiko fisik.
6. Rotasi tambahan wajib dilakukan sebelum migration window, sebelum update besar, dan setelah insiden yang mengharuskan backup baru.

Bila backup custodian tidak tersedia pada suatu malam, jangan diam-diam melewatkan USB-B. Catat deviasi di log, tetap amankan USB-A, dan owner memutuskan apakah USB-B diantar ke lokasi kedua keesokan pagi atau custodian cadangan dipakai. Deviasi berulang berarti jadwal/custodian harus ditinjau, bukan diam-diam diturunkan.

### 7.1 Jalankan rotation untuk USB-A

Pasang USB-A. Periksa huruf drive di Windows, misalnya `E:\`. Sesuaikan bila berbeda.

```powershell
scripts\ops\usb-rotate.cmd --backup-root $BackupRoot --usb-root "E:\" --backup-id $BackupId --operator-label "USB-A owner" --report (Join-Path $EvidenceDir "03-usb-A-$RunStamp.json")
if ($LASTEXITCODE -ne 0) { throw 'Rotasi USB-A gagal. STOP; jangan memakai copy manual.' }
```

Hasil yang sah:

- semua baris utama berawalan `PASS`;
- ada baris `verifikasi ulang checksum USB` dengan `manifest=true payload=true signature=true`;
- evidence JSON rotation ditulis;
- tidak ada file `.sqlite` plaintext di paket USB.

### 7.2 Jalankan rotation untuk USB-B

Lepas USB-A dengan aman, lalu pasang USB-B. Huruf drive dapat sama atau berbeda; periksa lagi di Windows. Contoh bila USB-B terbaca sebagai `F:\`:

```powershell
scripts\ops\usb-rotate.cmd --backup-root $BackupRoot --usb-root "F:\" --backup-id $BackupId --operator-label "USB-B backup custodian" --report (Join-Path $EvidenceDir "04-usb-B-$RunStamp.json")
if ($LASTEXITCODE -ne 0) { throw 'Rotasi USB-B gagal. STOP; jangan memakai copy manual.' }
```

Bila hanya satu port USB yang dipakai dan huruf drive tetap `E:\`, itu tidak masalah selama media fisik yang dipasang benar USB-B dan `--operator-label`/log mengatakan USB-B.

### 7.3 Catat custody sebelum meninggalkan toko

Isi log:

| Field | Isi |
| --- | --- |
| Tanggal/jam backup |  |
| Backup id |  |
| Verify result | `pass` / `fail` |
| USB-A rotation | `PASS` / `FAIL` |
| USB-B rotation | `PASS` / `FAIL` |
| USB-A dibawa oleh / ke mana |  |
| USB-B dibawa oleh / ke mana |  |
| Operator |  |
| Masalah/catatan |  |

Key custody dan recovery-copy custody tetap mengikuti `docs/runbooks/backup-key-custody.md`. USB backup adalah copy data; jangan menyamakannya dengan custody copy recovery key.

## 8. Restore drill berkala

### 8.1 Jadwal

- **Restore-file drill mingguan**: wajib. Pilih hari quiet yang tetap, misalnya Minggu setelah tutup atau Senin sebelum buka.
- **Setelah perubahan besar**: setelah update aplikasi, migration window, penggantian mesin, atau perbaikan storage, ulangi drill walaupun belum jadwal mingguan.
- **Guided restore non-produksi**: keputusan owner lama menargetkan bulanan pada awal lalu quarterly setelah stabil, tetapi pada HEAD tidak ada command owner yang sah untuk menjalankan guided restore semacam itu. Jangan berimprovisasi dengan mengganti database produksi. Catat ini sebagai gap implementasi/evidence, bukan sebagai drill yang sudah selesai.

Drill mingguan memakai backup terbaru yang sudah verify pass. Drill membuka copy di scratch, bukan data produksi.

### 8.2 Siapkan recovery key sementara

Recovery private key harus tetap berada pada media custody owner. Untuk drill, pasang media itu sementara dan isi path file pada variabel:

```powershell
$RecoveryKeyFile = 'E:\owner-recovery-private.pem'
```

Media recovery key **bukan** USB-A/USB-B backup dan tidak boleh disimpan atau dibawa bersama copy backup yang ia buka. Jangan copy recovery private key ke hard disk mesin kasir. Setelah drill selesai, lepas media dan kembalikan ke custody sesuai `docs/runbooks/backup-key-custody.md`.

### 8.3 Jalankan drill

Pastikan `$BackupId` adalah backup terbaru yang verify pass. Bila shell baru dibuka, ulangi dulu pengisian variabel dan evidence directory pada bagian 6.1, lalu ambil nilai backup id dari log/evidence create.

```powershell
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Password operator backup'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Device secret operator backup'

$DrillStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$DrillText = node src/backup/cli.ts drill --db $Db --username $BackupUser --backup-id $BackupId --scratch-root $ScratchRoot --recovery-key-file $RecoveryKeyFile | Out-String
$DrillText | Set-Content -Encoding utf8 (Join-Path $EvidenceDir "05-weekly-restore-drill-$DrillStamp.json")
$Drill = $DrillText | ConvertFrom-Json
if ($Drill.verification.status -ne 'pass') { throw "Restore drill gagal: $($Drill.verification.failureReason). STOP; ikuti bagian kegagalan." }
if ($Drill.verification.productionActivationAttempted -ne $false -or $Drill.verification.productionDataTouched -ne $false) { throw 'Boundary produksi drill tidak terbukti. STOP.' }
Write-Host "PASS restore drill: $($Drill.verification.drillRunId)"
```

Hasil yang sah:

```text
verification.status = pass
productionActivationAttempted = false
productionDataTouched = false
```

Catat `backup.id`, `drillRunId`, tanggal, operator, dan durasi di log. Bersihkan secret:

```powershell
Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET -ErrorAction SilentlyContinue
```

`node scripts/drill/run-drills.ts` adalah generator evidence internal/migration dengan binding khusus. Ia bukan prosedur mingguan owner. Jangan menjalankannya sebagai pengganti verification harian atau restore drill mingguan kecuali teknisi sedang menjalankan migration/evidence window resmi.

## 9. Power-loss hardware drill

Drill ini memakai database drill terpisah, bukan database produksi. Tujuannya membuktikan perilaku SQLite/durability dan melengkapi attestation fisik owner terhadap UPS/mesin nyata.

### 9.1 Kapan dilakukan

Minimum owner policy untuk operasi normal:

1. sebelum production migration/cutover pertama yang membutuhkan gate hardware;
2. setiap **6 bulan**;
3. setelah mengganti mesin POS, UPS, baterai UPS, disk, atau instalasi listrik toko;
4. setelah listrik padam nyata yang terjadi saat aplikasi berjalan;
5. bila restore drill atau integrity check menunjukkan masalah yang mencurigakan.

Cadence 6 bulan adalah keputusan operasional owner di runbook ini, bukan enforcement software. Bila owner memilih cadence lebih sering, itu boleh; jangan lebih jarang tanpa keputusan tertulis baru.

### 9.2 Fase A — prepare

Lakukan di luar jam operasional. Pilih workdir baru yang belum pernah dipakai; jangan memakai ulang workdir drill lama. Sebelum fase prepare, tutup transaksi dan pekerjaan lain di mesin itu karena listrik memang akan diputus secara fisik; jangan menjalankan drill saat update OS/aplikasi sedang berjalan.

```bat
scripts\ops\power-loss-drill.cmd --command prepare --work-dir D:\KasirOps\drill-power-loss-2026-01-10
```

Script akan mencetak instruksi fisik. Bacalah. Intinya:

1. ini harus mesin POS nyata pada maintenance window;
2. writer burst sudah berada pada batch in-flight;
3. **cabut listrik di input UPS secara fisik** — jangan shutdown rapi;
4. pulihkan listrik, boot mesin, catat jam cabut/pulih, model UPS, umur baterai, saksi, dan hasil smoke test.

### 9.3 Fase B — verify setelah boot ulang

Ganti semua nilai contoh dengan kejadian nyata. `--smoke-passed yes` hanya boleh diisi bila smoke test aplikasi memang pass.

```bat
scripts\ops\power-loss-drill.cmd --command verify --work-dir D:\KasirOps\drill-power-loss-2026-01-10 --machine-label "kasir-depan-01" --ups-model "APC BX950" --battery-age-months 18 --witness "Nama Saksi" --power-pulled-at "2026-01-10T21:05:00+07:00" --power-restored-at "2026-01-10T21:11:00+07:00" --smoke-passed yes
```

Hasil yang sah:

- semua item `PASS`;
- `HASIL AKHIR: PASS`;
- file `power-loss-physical-evidence.json` ada di workdir drill.

Script memeriksa integrity database drill, batch committed tetap utuh, batch in-flight tidak setengah muncul, dan evidence fisik owner lengkap. PASS adalah attestation owner atas kejadian fisik nyata; software tidak mensimulasikan UPS.

### 9.4 Bila drill hardware FAIL

1. Jangan klaim hardware/UPS siap.
2. Jangan mengulang di workdir yang sama; gunakan workdir baru setelah penyebab diperbaiki.
3. Periksa UPS, umur baterai, kabel/power supply, disk, dan apakah listrik benar-benar diputus saat writer in-flight.
4. Simpan `power-loss-physical-evidence.json` dan output terminal sebagai evidence kegagalan.
5. Ulangi drill sampai satu run PASS dengan evidence jujur. Jangan mengubah timestamp atau menyatakan smoke pass bila tidak pass.

### 9.5 Hardware restore drill di mesin cadangan — status HEAD

Owner decision packet legacy OP-D6 memang menandai kebutuhan hardware/restore drill fisik; pada routing R4 bagian migration evidence/backup/rehearsal-nya dipetakan ke XG-17/XG-23/XG-27 pada worksheet R4, sedangkan drill rutin di section ini tetap kontrol operasional non-migration. Pada HEAD ini, yang tersedia untuk owner adalah:

1. restore drill scratch-only pada mesin yang memiliki control-plane database, catalog, signing custody, dan recovery key yang cocok;
2. power-loss hardware drill pada database drill terpisah;
3. migration/evidence drill harness untuk window teknis, bukan recovery produksi.

**Belum ada prosedur owner-supported untuk mengambil USB backup, memasangnya di mesin cadangan, lalu mengaktifkan/restore produksi di mesin itu.** `usb-rotate.cmd` membuktikan checksum copy USB, tetapi bukan pembuktian recovery standalone di mesin cadangan. CLI `drill` juga membaca inventory/control-plane database yang disebut `--db`; ia bukan installer recovery di mesin kosong.

Karena itu:

- jangan berimprovisasi dengan copy `.sqlite`, edit database, atau memindahkan key custody ke mesin cadangan;
- jangan mengklaim disaster recovery mesin cadangan sudah siap hanya karena restore drill mingguan PASS;
- klaim production disaster recovery tetap harus menunggu production restore/continuity activation yang sah dan drill mesin cadangan yang divalidasi pada lane implementation terpisah.

## 10. Apa yang harus dilakukan bila backup gagal verify

Kegagalan verify adalah insiden backup, bukan sekadar error teknis. Ikuti urutan ini.

### 10.1 STOP dan bekukan bukti

1. Jangan hapus, rename, edit, atau memindahkan file backup yang gagal.
2. Jangan copy paket gagal ke USB.
3. Jangan mencoba restore produksi.
4. Jangan membuat backup “di atas” masalah sebelum evidence output disimpan.
5. Simpan output command/JSON atau foto layar bila perlu. Evidence JSON yang sudah ada jangan diedit.
6. Bersihkan secret terminal meskipun command berhenti di tengah:

```powershell
Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET -ErrorAction SilentlyContinue
```

Catat: tanggal/jam, operator, command yang dijalankan, `backup.id`, path backup root, path catalog bila diketahui, USB yang sedang dipakai, dan pesan exact.

### 10.2 Kenali pesan umum

| Pesan/gejala | Arti sederhana | Tindakan owner |
| --- | --- | --- |
| `encrypted payload hash, byte size, or protection metadata mismatch` | Isi encrypted payload berubah/rusak atau metadata tidak cocok | Anggap paket itu tidak usable. Jangan edit atau verify ulang berharap status berubah. Gunakan copy lain yang valid, investigasi media, lalu buat backup baru setelah penyebab diperbaiki |
| `signatureValid=false` atau pesan signature invalid | Tanda tangan backup tidak cocok | Perlakukan sebagai potensi tampering/kerusakan serius. Simpan evidence, jangan pakai paket, eskalasikan ke owner/teknisi |
| `catalog_configuration_required` atau exactly one active catalog required | Catalog evidence belum/ tidak lagi tepat satu | STOP. Jangan membuat catalog kedua sendiri. Ikuti keputusan catalog owner/teknisi |
| signing key unavailable / key custody unavailable / fingerprint mismatch | Signing key aktif tidak cocok atau tidak tersedia | STOP. Ikuti `docs/runbooks/backup-key-custody.md`; jangan import/copy private key sembarangan |
| recovery key does not match active recovery epoch saat drill | Media recovery key yang dipasang salah atau epoch sudah berotasi | STOP. Jangan coba file key lain secara acak. Verifikasi custody di `backup-key-custody.md` |
| backup tidak ditemukan / backup root kosong | Path salah atau backup belum pernah dibuat | Periksa `$Db` dan `$BackupRoot` pada lembar path; jangan copy file manual |
| USB checksum mismatch | Copy USB tidak sama dengan sumber | Anggap copy USB itu tidak usable. Coba media/port lain melalui `usb-rotate.cmd`; jangan pakai copy manual |
| error tentang `database_plus_external_bytes` saat USB rotation | Backup mengklaim external attachment bytes yang belum portable untuk USB pada HEAD | STOP. Jangan copy `.artifacts` manual. Eskalasi sebagai batasan implementasi yang terdokumentasi |
| database integrity/foreign key failure di preflight/drill | Database aktif atau drill rusak | STOP untuk migration/drill. Jangan memperbaiki database manual; eskalasi dengan evidence |

### 10.3 Buat jalur aman baru

Setelah penyebab teknis diperbaiki:

1. buat backup protected baru lewat prosedur harian;
2. verify sampai `verification.result = pass`;
3. jalankan restore drill bila kegagalan sebelumnya menyangkut recoverability/key/custody;
4. rotasikan backup baru ke USB-A dan USB-B;
5. catat di log bahwa backup gagal lama tidak digunakan dan backup pengganti baru sudah pass.

Bila penyebab belum jelas, jangan menunggu sampai tutup berikutnya tanpa backup valid. Prioritaskan pembuatan backup baru yang pass pada hari yang sama.

### 10.4 Bila kegagalan terlihat seperti tampering atau kehilangan key custody

Bila ada tanda file berubah di luar proses resmi, USB hilang, recovery/signing key berpotensi terbaca pihak lain, atau chain of custody tidak dapat dipertanggungjawabkan:

1. perlakukan sebagai security incident, bukan hanya error media;
2. jangan membuat operasi backup/restore baru selama key custody tidak pasti;
3. ikuti bagian rotation/compromise di `docs/runbooks/backup-key-custody.md`;
4. simpan evidence lama untuk investigasi; jangan menghapus artifact yang mencurigakan;
5. buat keputusan owner tertulis sebelum operasi normal dilanjutkan.

### 10.5 Jangan mengandalkan backup lama yang sudah gagal authenticity

Sistem sengaja fail-closed: prior authenticity failure tidak boleh “disapu” dengan verify ulang sampai tampak pass. Artifact yang sudah gagal authenticity tidak boleh dipilih untuk restore/drill. Jalan yang sah adalah menggunakan copy lain yang masih valid atau membuat backup baru setelah penyebab diperbaiki.

## 11. Retention lokal dan batas USB

Protected backup lokal memakai rotation policy **7 daily + 4 weekly + 12 monthly**, dengan floor interval 48 jam. Command retention selalu dry-run kecuali owner secara eksplisit menambahkan `--execute`.

Seperti command backup lain, isi dulu `KASIR_BACKUP_OPERATOR_PASSWORD` dan `KASIR_BACKUP_DEVICE_SECRET` lewat environment variable sementara, lalu bersihkan setelah selesai. Jangan menaruh secret sebagai argument CLI.

Review dry-run:

```powershell
node src/backup/cli.ts retention --db $Db --username $BackupUser --reason "KEPUTUSAN-OWNER-RETENTION-REVIEW"
```

Execute hanya setelah owner membaca dry-run dan memberi approval tertulis. Mode execute melakukan revalidation, sehingga media/path catalog juga harus tersedia seperti pada verify:

```powershell
node src/backup/cli.ts retention --db $Db --username $BackupUser --reason "KEPUTUSAN-OWNER-RETENTION-EXECUTE" --execute
```

Bila satu candidate berstatus blocked, STOP dan review evidence. Jangan retry buta. Retention tidak menyentuh USB; jumlah file di USB-A/USB-B tetap tanggung jawab custody owner.

## 12. Checklist cepat untuk ditempel dekat kasir

### Setiap tutup toko

- [ ] Semua transaksi selesai; tidak ada sale baru setelah backup dimulai.
- [ ] `node --version` adalah 26.x.
- [ ] Media/folder catalog terpasang pada path yang sama dengan konfigurasi.
- [ ] Backup create berhasil dan `backup.id` dicatat.
- [ ] Verify memuat `verification.result = pass`.
- [ ] USB-A rotation `PASS`.
- [ ] USB-B rotation `PASS`.
- [ ] USB-A dibawa owner ke lokasi terpisah.
- [ ] USB-B dibawa backup custodian ke lokasi berbeda.
- [ ] Password/device secret dibersihkan dari terminal.
- [ ] Log harian diisi.

### Setiap minggu

- [ ] Restore drill memakai backup terbaru.
- [ ] `verification.status = pass`.
- [ ] `productionActivationAttempted = false`.
- [ ] `productionDataTouched = false`.
- [ ] `drillRunId` dicatat.
- [ ] Recovery key media dilepas dan dikembalikan ke custody.

### Setiap 6 bulan / setelah hardware atau listrik bermasalah

- [ ] Power-loss drill `prepare` dijalankan di workdir baru.
- [ ] Listrik benar-benar dicabut di input UPS sesuai instruksi.
- [ ] Setelah boot ulang, `verify` menghasilkan `HASIL AKHIR: PASS`.
- [ ] `power-loss-physical-evidence.json` disimpan.
- [ ] Model UPS, umur baterai, saksi, dan waktu kejadian dicatat jujur.

## 13. Sumber teknis yang menjadi dasar dokumen ini

Dokumen ini sengaja tidak mengulang audit sebagai klaim current tanpa verifikasi. Audit berikut sudah diperiksa dan dijadikan konteks, sedangkan command di atas dicocokkan dengan implementasi HEAD `91336ed263989056d485e85c03b55eb8452ab389`:

- `src/backup/cli.ts` — command operator `create`, `list`, `verify`, `drill`, key custody commands, `configure-catalog`, dan `retention`; `copy`/`verify-copy` fail-closed retired.
- `scripts/ops/usb-rotate.ts` — copy protected package ke USB dengan staging, fsync, receipt checksum, dan verifikasi ulang; menolak plaintext `.sqlite` dan external-byte coverage yang belum portable.
- `scripts/ops/power-loss-drill.ts` — dua fase `prepare`/`verify` untuk power-loss hardware drill pada database drill terpisah.
- `src/backup/restore-drill.ts` — protected restore drill scratch-only, termasuk negative tamper case dan boundary `productionActivationAttempted=false`/`productionDataTouched=false`.
- `src/backup/retention-policy.ts` dan `docs/decisions/0028-backup-protected-retention-rotation.md` — policy 7 daily + 4 weekly + 12 monthly serta revalidation sebelum prune.
- `docs/decisions/0013-backup-restore-owner-decisions.md` — cadence owner untuk verification harian, restore-file drill mingguan, dan target guided restore non-produksi bulanan/quarterly; bagian guided restore tetap dicatat sebagai gap pada HEAD.
- `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md` — media floor owner: disk internal, rotasi minimal dua USB khusus, dan copy offline/offsite; RPO copy offline/offsite maksimal 24 jam/close-of-business.
- `docs/runbooks/backup-key-custody.md` — satu-satunya referensi untuk recovery key, signing key, custody copies, rotation, retirement, compromise, dan owner death/unavailability.
- `docs/runbooks/owner-migration-automation.md` — penggunaan owner-facing `usb-rotate.cmd` dan `power-loss-drill.cmd`.
- `docs/ops/owner-decision-packet-2026-12.md` — packet penjelas canonical R4. Legacy OP-D6 dibaca dua-layer: bagian migration evidence/backup/rehearsal dirutekan ke XG-17/XG-23/XG-27 pada `docs/reviews/owner-packet-r4-2026-12.md`, sedangkan USB rotation dan hardware/power drill rutin tetap kontrol operasional non-migration yang diisi runbook ini tanpa membuka freeze/implementation/cutover/GO.
- `docs/reviews/backup-restore-e2e-audit-2026-12.md` — audit historis terhadap backup/restore, corruption rejection, USB rotation, dan gap external-byte portability.
- `docs/reviews/legacy-restore-ui-validation-2026-12.md` — validasi historis permukaan operator legacy restore. Dokumen ini tidak menganggap gap lama otomatis sudah tertutup; karena itu prosedur owner tetap memakai CLI/script yang terbukti ada di HEAD dan membaca JSON/exact outcome, bukan asumsi UI atau exit code semata.

Bila ada perbedaan antara dokumen ini dan perilaku command aktual, anggap dokumentasi drift. STOP, simpan evidence, dan perbaiki dokumen pada lane docs; jangan menambal implementation yang frozen.
