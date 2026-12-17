# Validasi Backup/Restore at Scale — 2026-12

Lane: `validate-backup-at-scale-r2`  
Branch/worktree: `x/validate-backup-at-scale-r2` pada canonical `rinopatrick/kasir-sendiri`  
Tanggal evidence: 2026-12-17  
Fixture: `ops/scale-capacity-2026-12/fixtures/scale-500000.sqlite`

## Ringkasan eksekutif

Validasi executable pada fixture **500.000 sales** membuktikan chain protected backup database-only **berfungsi end-to-end** pada copy disposable: create, authenticity verification, USB-copy simulation, copy verification, decrypt/manual restore, `integrity_check`, dan official protected restore drill semuanya `pass`. Namun chain ini **tidak streaming dan tidak memory-safe untuk skala produksi 8–9 GiB**. Ini adalah blocker operasional yang lebih penting daripada wall-time mentah.

Temuan utama:

1. **Hipotesis r1 bahwa backup copy streaming ~11 detik/peak ~86 MiB terbantah.** Copy USB resmi memang `pass`, tetapi memerlukan **24,062 detik** dengan peak working set ter-sample **4.112,7 MiB** untuk payload 1,311 GiB. Kontrol `copyFileSync` mentah hanya 1,782 detik/~86,7 MiB; jadi implementation copy primitive OS streaming, tetapi wrapper backup-copy canonical tidak streaming karena hash membaca seluruh file ke memory.
2. **Protected backup create jauh dari memory-flat.** Create `pass` dalam **36,585 detik**, tetapi peak ter-sample **8.146,1 MiB** untuk snapshot 1,311 GiB (~6,1× payload). Ekstrapolasi linear ke 8–9 GiB memberi potensi peak sekitar **49–55 GiB**, di luar RAM POS umum dan hampir menyentuh RAM mesin validasi 56 GB.
3. **Restore benar-benar pass tetapi juga memory-berat.** Manual decrypt+write `pass` dalam **22,471 detik wall** dengan peak **5.456,4 MiB** (~4,1× payload). Official protected restore drill `pass` dalam **91,392 detik wall** dengan peak **5.464,6 MiB**, termasuk authenticity, decrypt, integrity/FK semantic checks, destination isolation, continuity enforcement, dan negative tamper rejection.
4. **`integrity_check` tidak seburuk estimasi 10–14 menit pada mesin validasi.** Untuk restored snapshot 1,311 GiB, `PRAGMA integrity_check` selesai **60,903 detik** dan `foreign_key_check` **6,321 detik**. Ekstrapolasi linear ke 8–9 GiB adalah **5,9–7,0 menit**, bukan 10–14 menit. Angka 10–14 menit tetap dapat dipakai sebagai margin konservatif hardware lambat, tetapi **bukan evidence-based point estimate** dari lane ini.
5. **Hipotesis pid-file restore self-kill terbantah sebagai klaim canonical.** Tidak ada implementasi restore normal berbasis pid file di canonical `src/backup`/`scripts/ops`. Satu-satunya pid-adjacent production gate adalah serial integration lock exact-money; probe executable dengan lock yang sudah ada gagal closed dengan error `serial integration lock already exists or cannot be acquired` dan proses tetap hidup. Tidak ada assignment ke `process.pid`, `process.kill(process.pid)`, atau `kill(process.pid)` pada file canonical yang discan.
6. **Hipotesis stale target files tidak terbukti untuk canonical restore drill.** Protected drill menulis ke scratch unik dengan `flag: 'wx'` dan selalu membersihkan scratch. Exact-money operator drill juga memakai scratch unik lalu menghapusnya. Production activation restore target memang belum implemented/fail-closed, jadi tidak ada “normal production target restore path” yang bisa dituduh meninggalkan stale files. Risiko stale sidecar tetap harus ditangani runbook/manual restore masa depan, tetapi bukan bug canonical yang terbukti di lane ini.
7. **USB 64 GB tidak cukup untuk interpretasi konservatif tujuh backup produksi resident pada satu media; 128 GB diperlukan.** Pada 7,6–9,0 GiB/payload, tujuh copy membutuhkan **53,2–63,0 GiB** sebelum filesystem overhead. USB nominal 64 GB hanya 59,6 GiB ideal dan usable nyata lebih kecil, sehingga tidak punya headroom dan tidak mencapai upper bound. USB nominal 128 GB (119,2 GiB ideal) cukup. Nuance penting: bila policy benar-benar A/B rotation sehingga tiap media hanya menyimpan 3–4 copy terbaru, kebutuhan tiap media hanya 22,8–36,0 GiB dan 64 GB secara geometris cukup. Keputusan kapasitas harus menyebut berapa copy yang wajib resident per media.

## Fixture dan batas validasi

Fixture dibuat ulang canonical dengan `node ops/scale-capacity-2026-12/generate-fixture.ts 500000`:

| Properti | Nilai |
|---|---:|
| sales | 500.000 |
| database bytes fixture | 1.469.530.112 bytes (1,369 GiB) |
| snapshot vacuumed bytes | 1.407.942.656 bytes (1,311 GiB) |
| encrypted payload bytes | 1.407.943.657 bytes (1,311 GiB) |
| schema user_version | 25 |
| dataset hash | `9d99fe74076e615fd84e937df49f750f362a59b6460b3b9d49b73372c97c2549` |
| sale_documents/payment_allocations | 500.000/500.000 |
| movements | 739.973 |
| accounting journal entries/lines | 525.153/2.495.949 |

Semua operasi backup dilakukan pada `ops/backup-scale-validation-2026-12/runtime/working.sqlite`, yaitu copy disposable dari fixture. Fixture canonical tidak dimutasi. Backup keys, catalog, backup root, scratch, restored copy, dan USB root juga disposable/ignored di runtime. USB adalah direktori lokal pada NVMe yang mensimulasikan removable media; **bukan physical USB flash test**.

Harness executable: `ops/backup-scale-validation-2026-12/validate-backup-scale.ts`. Evidence mentah: `ops/backup-scale-validation-2026-12/evidence/run-manifest.json` dan `ops/backup-scale-validation-2026-12/evidence/operations/*.json`.

## Hasil measured 500k

| Operasi | Exit/status | Wall time | Peak working set ter-sample | Evidence |
|---|---:|---:|---:|---|
| prepare copy fixture control | exit 0 | 2,474 s external; copy internal 1,782 s | 86,7 MiB | `operations/prepare.json` |
| backup create protected | exit 0 | **36,585 s** | **8.146,1 MiB** | `operations/create.json` |
| authenticity verify | `pass` | **2,424 s** | **1.431,2 MiB** | `operations/verify.json` |
| USB copy protected package | `pass` | **24,062 s** | **4.112,7 MiB** | `operations/copy-usb.json` |
| verify USB copy | `pass` | **4,793 s** | **2.768,7 MiB** | `operations/verify-usb-copy.json` |
| manual decrypt+write restore | hash match | **22,471 s** wall; internal read+decrypt+write 17,841 s | **5.456,4 MiB** | `operations/manual-restore.json` |
| SQLite integrity/FK check | `ok`, FK rows 0 | total external **68,282 s**; integrity internal **60,903 s**, FK **6,321 s** | 90,9 MiB | `operations/integrity.json` |
| official protected restore drill | **`pass`** | **91,392 s** wall; internal drill 89,538 s | **5.464,6 MiB** | `operations/official-drill.json` |
| pid/lock probe | expected fail-closed, process alive | 0,854 s | n/a | `operations/pid-lock-probe.json` |
| static canonical scan | scan artifact written | 1,002 s | n/a | `operations/static-scan.json` |

Wall-time chain yang diminta — create + verify + official restore drill — adalah:

**36,585 + 2,424 + 91,392 = 130,401 detik ≈ 2,17 menit** untuk payload 1,311 GiB pada mesin validasi/NVMe.

Catatan metodologi memory: peak adalah external working-set sampling terhadap child process. Karena biaya sampling Windows/PowerShell, angka ini adalah lower-bound operasional yang cukup untuk membuktikan orde memory, bukan peak instrumen nanosecond. Ini tidak mengubah kesimpulan karena peak terukur sudah 3–6× payload.

Official drill evidence lengkap: `status=pass`, `authenticityResult=pass`, `scratchRestoreResult=pass`, `integrityCheckResult=pass`, `semanticSmokeResult=pass`, `artifactScanResult=pass`, `continuityEnforcementResult=pass`, `negativeTamperResult=pass`, `productionActivationAttempted=false`, `productionDataTouched=false`, `plaintextSha256Match=true`.

## Verdict per hipotesis r1

### (a) “Backup copy streaming ~11 detik untuk 1,4 GiB, peak memory ~86 MiB” — **TERBANTAH**

Evidence executable:

- `copyProtectedBackupToUsb` pass dalam **24,062 detik**, peak ter-sample **4.112,7 MiB**.
- `verifyCopiedBackupPackage` pass dalam **4,793 detik**, peak **2.768,7 MiB**.
- Kontrol `copyFileSync` pada file fixture yang sama hanya **1,782 detik internal** dan peak sekitar **86,7 MiB**, jadi klaim ~86 MiB hanya masuk akal untuk primitive OS copy, bukan canonical backup-copy implementation.

Penyebab static canonical:

- `scripts/ops/lib/backup-copy.ts:71-73` — `hashFile` memakai `readFileSync(path)` sehingga seluruh payload masuk memory.
- `scripts/ops/lib/backup-copy.ts:164-172` — setelah `copyFileSync`, target dan source masing-masing di-hash ulang lewat `hashFile`, sehingga copy verification membaca file besar penuh lagi.
- `src/backup/protected-service.ts:980-982` — authenticity verification juga membaca seluruh package dengan `readFileSync`.
- `src/backup/service.ts:90-95` — snapshot creation membaca seluruh hasil `VACUUM INTO` kembali ke memory.
- `src/backup/protected-service.ts:291-307` — plaintext snapshot dienkripsi sebagai buffer utuh, lalu package dibentuk sebagai buffer utuh.

Kesimpulan: copy primitive OS dapat streaming, tetapi **backup chain canonical bukan streaming end-to-end**.

### (b) “Restore normal gagal deterministik saat pid file ada; assignment pid read-only menyebabkan restore membunuh dirinya sendiri” — **TERBANTAH sebagai klaim canonical**

Evidence static dan executable:

- Scan canonical tidak menemukan `process.pid =`, `process.kill(process.pid)`, atau `kill(process.pid)` pada `src/backup/service.ts`, `src/backup/protected-service.ts`, `src/backup/restore-drill.ts`, `src/db/exact-money-operator-entrypoint.ts`, `scripts/ops/lib/backup-copy.ts`, dan `scripts/ops/lib/backup-integrity.ts`.
- Yang ada hanya penulisan metadata lock `pid: process.pid` di `src/db/exact-money-operator-entrypoint.ts:305` dan staging name yang mengandung pid di `scripts/ops/lib/backup-copy.ts:216`; keduanya bukan assignment ke properti read-only dan bukan self-kill.
- Lock exact-money ditulis dengan `flag: 'wx'` di `src/db/exact-money-operator-entrypoint.ts:93-96`. Di `src/db/exact-money-operator-entrypoint.ts:305-308`, failure menulis lock ditangkap dan diubah menjadi error fail-closed `serial integration lock already exists or cannot be acquired`.
- Probe executable membuat lock tersebut terlebih dahulu. Hasil: error persis `exact-money operator entrypoint failed: serial integration lock already exists or cannot be acquired`, `processAliveAfterCatch=true`, dan lock tetap ada. Tidak ada self-kill.

Kesimpulan: tidak ada production bug “restore membunuh dirinya sendiri karena pid read-only” di canonical repo yang dapat diverifikasi. Klaim r1 kemungkinan artefak wrong-repo atau salah interpretasi lock.

### (c) “Restore tidak membersihkan stale target files” — **TIDAK TERBUKTI / tidak applicable pada canonical restore drill**

Evidence canonical:

- Protected restore drill menyalin package ke scratch unik, decrypt, lalu menulis restored database dengan `flag: 'wx'` di `src/backup/restore-drill.ts:184-196`. `wx` menolak overwrite file existing.
- Protected drill selalu membersihkan scratch di `src/backup/restore-drill.ts:126`; evidence drill lane ini pass.
- Exact-money operator drill membuat scratch `restore-${backupId}`, menyalin snapshot ke sana, lalu menghapus scratch di `src/db/exact-money-operator-entrypoint.ts:354-379`.
- Production restore activation masih fail-closed/continuity-controlled; tidak ada normal production file-target restore implementation yang berjalan di lane ini.

Kesimpulan: canonical drill tidak menimpa target existing dan tidak meninggalkan scratch. Klaim “restore tidak membersihkan stale target files” tidak dapat diverifikasi sebagai bug canonical. Namun untuk manual disaster recovery masa depan, runbook tetap harus eksplisit mengkarantina/menghapus SQLite sidecars (`-wal`, `-shm`, `-journal`) dan file stale di target sebelum activation, karena substrate saat ini tidak menyediakan production activation cleanup otomatis.

### (d) “`integrity_check` estimasi 10–14 menit untuk 8–9 GiB” — **TERBANTAH sebagai point estimate; dapat dipertahankan hanya sebagai margin konservatif**

Evidence executable pada restored snapshot 1,311 GiB:

- `PRAGMA integrity_check`: **60,903 detik**, hasil `ok`.
- `PRAGMA foreign_key_check`: **6,321 detik**, 0 rows.
- Peak memory integrity child hanya **90,9 MiB**, jadi integrity check sendiri relatif memory-flat dibanding create/decrypt/copy.

Ekstrapolasi linear berdasarkan byte:

- 8,0 GiB: sekitar **6,2 menit**.
- 9,0 GiB: sekitar **7,0 menit**.

Karena mesin validasi memakai NVMe cepat dan cache besar, 10–14 menit masih masuk akal sebagai planning margin untuk POS hardware/USB/IO lambat. Tetapi evidence lane ini tidak mendukung 10–14 menit sebagai estimasi titik; evidence-based estimate adalah **sekitar 6–7 menit** untuk 8–9 GiB, plus margin hardware.

### (e) “USB 64 GB tidak cukup rotasi 7 hari, perlu 128 GB” — **TERVERIFIKASI dengan syarat retention-per-media**

Perhitungan evidence-based:

- Payload 500k terukur 1,311 GiB. Scaling linear 2,9 juta/500 ribu = 5,8× memberi payload sekitar **7,605 GiB**. Planning range produksi yang diminta **8–9 GiB** dipakai untuk conservative upper planning.
- Tujuh copy resident: **7 × 8–9 GiB = 56–63 GiB** (atau 53,2 GiB pada lower linear 7,6 GiB).
- USB nominal 64 GB = **59,6 GiB ideal** sebelum filesystem/flash translation/overhead; usable nyata lebih kecil. Jadi 64 GB tidak mencapai upper bound 63 GiB dan bahkan pada lower bound tidak menyisakan headroom aman.
- USB nominal 128 GB = **119,2 GiB ideal**, cukup untuk 7 copy 8–9 GiB dengan headroom besar.

Kesimpulan: untuk kebijakan “tujuh harian/copy harus resident pada satu media”, **64 GB tidak cukup; 128 GB adalah minimum rasional**. Tetapi bila desain rotation A/B berarti setiap media hanya menyimpan 3–4 copy terbaru, kebutuhan hanya **24–36 GiB/media** dan 64 GB secara geometris cukup. Owner decision/runbook harus menuliskan invariant retention per media, bukan hanya “rotasi 7 hari”.

## Ekstrapolasi evidence-based ke produksi ±2,9 juta sales / 8–9 GiB

Dasar scaling: 2,9 juta / 500 ribu = **5,8×**. Payload linear dari fixture adalah sekitar **7,605 GiB**; range planning 8–9 GiB mencakup variasi fragmentation/produksi. Semua angka berikut adalah **linear lower-bound pada NVMe mesin validasi**, bukan SLA hardware POS atau physical USB.

| Operasi | 500k measured | extrapolasi 8 GiB | extrapolasi 9 GiB | catatan |
|---|---:|---:|---:|---|
| protected backup create | 36,6 s | ~3,7 min | ~4,2 min | memory adalah blocker, bukan hanya waktu |
| authenticity verify | 2,4 s | ~0,25 min | ~0,28 min | reads full payload into memory |
| USB copy package (simulasi NVMe) | 24,1 s | ~2,5 min | ~2,8 min | physical USB flash bisa jauh lebih lambat |
| verify USB copy | 4,8 s | ~0,49 min | ~0,55 min | reads full payload multiple times |
| manual decrypt+write | 22,5 s wall | ~2,3 min | ~2,6 min | memory ~4× payload |
| `integrity_check` | 60,9 s | ~6,2 min | ~7,0 min | memory relatif flat |
| official protected restore drill | 91,4 s wall | ~9,1 min | ~10,2 min | includes decrypt+integrity+tamper negative |
| create+verify+official drill chain | 130,4 s | ~13,3 min | ~14,9 min | lower-bound; belum physical media/operator gates |

### Memory extrapolation yang lebih material

| Operasi | ratio peak/payload measured | proyeksi kasar pada 8–9 GiB | verdict produksi |
|---|---:|---:|---|
| create | 8.146 MiB / ~1.343 MiB ≈ **6,1×** | **49–55 GiB** | tidak aman untuk POS umum; bahkan marginal pada RAM 56 GB |
| USB copy | 4.113 MiB / ~1.343 MiB ≈ **3,1×** | **24–28 GiB** | tidak aman sebagai operasi rutin tanpa streaming |
| manual restore / official drill | 5.456–5.465 MiB / ~1.343 MiB ≈ **4,1×** | **33–37 GiB** | restore disaster recovery dapat gagal karena RAM sebelum IO selesai |
| authenticity verify | 1.431 MiB / ~1.343 MiB ≈ **1,1×** | **8,5–9,6 GiB** | masih terlalu besar untuk verify rutin di POS kecil |

Kesimpulan scaling: waktu backup/restore secara teori masih dalam belasan menit, tetapi **memory amplification implementation adalah blocker P0**. Pada POS dengan RAM 8–16 GB, create/verify/copy/restore production 8–9 GiB sangat mungkin OOM atau swapping berat jauh sebelum wall-time menjadi masalah.

## Rekomendasi evidence-based

1. **P0 — Jangan jadwalkan production backup/restore 8–9 GiB pada implementation saat ini.** Streaming/ketatkan memory terlebih dahulu: streaming SHA-256, streaming encryption/decryption ke file, hindari `readFileSync` payload penuh, dan hindari duplicate buffer plaintext/ciphertext/package.
2. **P0 — Tambahkan memory ceiling/regression gate sebelum migration production.** Target awal yang masuk akal: create/verify/copy/restore tidak boleh melebihi payload + overhead kecil, idealnya mendekati konstan untuk copy/hash. Regression scale 500k harus membuktikan peak yang jauh di bawah RAM POS target.
3. **P1 — Lakukan physical USB validation.** Evidence USB di lane ini adalah directory simulation pada NVMe. Physical USB 3.x flash dapat mengubah copy wall-time dari menit menjadi puluhan menit tergantung sustained write, flush/fsync, dan filesystem. Keputusan 64/128 GB harus digabung dengan measured write endurance/time.
4. **P1 — Tulis retention invariant per media.** Jangan hanya menyebut “rotasi 7 hari”. Tentukan apakah 7 copy resident pada satu media atau dibagi A/B. Untuk satu-media-7-copy, 128 GB minimum; untuk A/B 3–4 copy per media, 64 GB secara geometris cukup tetapi headroom tetap harus diputuskan.
5. **P1 — Perbarui runbook disaster recovery manual tentang sidecars.** Walaupun klaim stale-target canonical tidak terbukti, activation masa depan harus eksplisit mengkarantina target lama dan menghapus/mengisolasi `-wal`, `-shm`, `-journal`, serta artifact orphan sebelum file restored dipasang.
6. **P2 — Koreksi hipotesis r1 di program/adversarial notes.** Temuan wrong-repo yang valid adalah concern memory/integrity/USB capacity, tetapi angka streaming, pid self-kill, dan stale-target tidak boleh diteruskan sebagai fakta canonical.

## Kesimpulan akhir

Pada fixture 500k/1,311 GiB, protected backup database-only KasirSendiri **valid secara correctness**: create, verify, copy, copy verification, decrypt restore, integrity, semantic smoke, continuity enforcement, dan negative tamper semuanya pass.

Namun untuk produksi ±2,9 juta sales/8–9 GiB, lane ini memberi verdict **NO-GO untuk reliance operasional tanpa remediation memory/streaming**. Wall-time lower-bound masih dapat diterima (~13–15 menit untuk create+verify+official drill pada kelas NVMe validasi), tetapi memory footprint proyeksi puluhan GiB menjadikan chain tidak layak dijalankan pada POS production umum. `integrity_check` sendiri relatif cepat/memory-flat (~6–7 menit extrapolated), sedangkan bottleneck risiko utama berada di whole-file buffering pada backup create, protected verification, copy verification, encryption, dan decrypt restore.
