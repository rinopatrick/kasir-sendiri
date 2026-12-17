# Validasi Backup Retention End-to-End — 2026-12

- Lane: `validate-backup-retention-drill`
- Branch kerja: `x/validate-backup-retention-drill`
- Tanggal evidence: 2026-12-16 UTC
- Sifat lane: validation-only; implementation surface **tidak diubah**.

## Ringkasan eksekutif

**Verdict keseluruhan: PASS untuk perilaku backup retention yang divalidasi pada fixture disposable lokal.**

Pada HEAD `cda1bab7543972058387e7589a914d3402a0e0d8`, validasi end-to-end membuktikan bahwa policy protected-backup retention berperilaku sesuai kontrak operator di `docs/ops/backup-operations-runbook.md` dan keputusan retention canonical `0028` (`docs/decisions/0028-backup-protected-retention-rotation.md`; saat evidence awal ditulis sempat bernomor `0023`) untuk skenario yang dieksekusi:

1. Policy aktif persis **48 jam interval + 7 daily + 4 weekly + 12 monthly**.
2. `retention` tanpa `--execute` adalah dry-run murni: `executed=false`, `retiredCount=0`, `blockedCount=0`, tidak ada byte paket yang hilang, dan tidak ada custody/audit `retirement_executed` yang dibuat.
3. `retention --execute` owner-approved memang hanya kandidat `outside_policy`, menulis custody evidence terminal dan audit per paket, serta menghapus seluruh anggota paket lokal kandidat.
4. Retention bersifat union atas restore point aktual, bukan kalender kosong: backup redundant dalam bucket bulan/minggu/hari yang sama dapat diprune bila ada representative yang lebih baru dan successor verified yang konsisten.
5. Kapasitas lokal terbukti bounded pada fixture: **29 paket / 108.591.204 byte** menjadi **22 paket / 82.836.592 byte**; penurunan logical bytes **25.754.612 byte** sama persis dengan total `removedBytes` custody/result evidence.
6. USB copy yang dibuat lewat lane resmi tidak berubah sama sekali selama retention lokal: file count tetap **4** dan digest tree SHA-256 tetap `718999991da040dac8b95b564bf4f37a3c3f69271e01695890b52e1928645065`.
7. Newest verified successor tetap `verify=pass` dan protected restore drill `pass` setelah pruning; `productionActivationAttempted=false`, `productionDataTouched=false`.
8. Successor yang byte-nya tidak konsisten mem-block pruning sebelum penghapusan (`exitCode=1`); paket lama tetap utuh dan tidak ada terminal custody evidence.
9. Rollback catalog successor menyebabkan fresh verification sebelum pruning gagal (`catalog head continuity mismatch`), pruning diblokir, dan tidak ada penghapusan/evidence palsu.
10. Race/TOCTOU yang dimodelkan setelah fresh verification successor tetapi sebelum commit evidence diblokir oleh revalidasi final di dalam write epoch; tidak ada partial deletion, terminal custody evidence, atau audit sukses.
11. Failure kapasitas volume yang diinjeksikan pada pembuatan staging retirement menunjukkan ordering evidence-first yang benar: custody terminal commit lebih dulu, byte tetap ada saat cleanup gagal, dan primitive rekonsiliasi dapat menyelesaikan cleanup secara eksplisit.

Tidak ada production data yang disentuh. Semua database, key custody, catalog, backup root, scratch root, dan USB root berada di temporary workroot yang dihapus setelah evidence dikumpulkan (`temporaryWorkRootRemoved=true`).

## Evidence artifact

Evidence machine-readable dan transcript CLI:

- `ops/backup-retention-validation-2026-12/backup-retention-validation-evidence.json` — evidence utama lintas skenario.
- `ops/backup-retention-validation-2026-12/run-validation.mjs` — harness validasi disposable di area `ops/`.
- `ops/backup-retention-validation-2026-12/transcripts/` — stdout/stderr CLI dan child-process evidence untuk command yang dieksekusi.
- `ops/backup-retention-validation-2026-12/toctou-retention-child.mjs` — harness race/TOCTOU terkontrol.
- `ops/backup-retention-validation-2026-12/enospc-retention-child.mjs`, `enospc-loader.mjs`, `fs-enospc-wrapper.mjs` — harness fault-injection volume-full.

Reproduksi lokal dari root repo:

```sh
node ops/backup-retention-validation-2026-12/run-validation.mjs
```

Run final:

| Bukti | Nilai |
|---|---|
| status harness | `pass` |
| full validation wall-clock | **23.530 ms** |
| Node | `v26.12.1` |
| platform | `win32` |
| app version | `0.1.0` |
| runbook SHA-256 | `97bc8d31ff392044459e9d9b95fc2eb2272f845204108fe6a363a7639448b8a3` |
| cleanup temporary workroot | `true` |

## Metodologi dan batas fixture

Validation menggunakan environment disposable yang dibuat dari implementation primitives tanpa mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

Yang nyata/end-to-end:

1. Database SQLite file-backed bermigrasi penuh.
2. Owner user/device valid untuk CLI, plus session setup valid untuk pembuatan fixture direct.
3. Production-style key custody signing melalui DPAPI sandbox pada data root disposable.
4. RSA recovery key dan Ed25519 signing key terdaftar melalui primitives implementation.
5. Catalog owner-approved/write-protected/separated di path disposable.
6. Protected backup packages nyata: plaintext snapshot `.sqlite`, encrypted payload `.ksbrpkg`, signed manifest `.manifest.v2.json`, dan `.sig`.
7. Setiap backup fixture diverifikasi `pass` sebelum retention.
8. Retention dry-run/execute/verify/drill dijalankan melalui CLI implementation `node src/backup/cli.ts` dengan secret hanya lewat environment variable proses, bukan argumen command line.
9. USB rotation dijalankan melalui script resmi `scripts/ops/usb-rotate.ts`.
10. Negative executor/TOCTOU/ENOSPC memakai seam implementation langsung agar injeksi deterministic; ini diungkapkan eksplisit sebagai controlled harness, bukan claim hardware failure nyata.

Kontrol waktu fixture:

- Backup berumur berbeda dibuat sebagai paket protected nyata terlebih dahulu, lalu hanya `backup_inventory.created_at` di database disposable yang ditulis ulang untuk mereproduksi sejarah backup 13 bulan.
- Manifest/signature tidak diubah setelah signing. Ini cukup untuk memvalidasi planner/executor atas inventory age, tetapi **bukan** bukti bahwa timestamp inventory production tidak dapat dimanipulasi oleh pemilik database. Batas ini dicatat sebagai `RETENTION-AGE-FIXTURE-BOUNDARY`.
- Untuk negative/TOCTOU/ENOSPC, bucket bulan yang bukan fokus skenario diisi oleh synthetic inventory rows terverifikasi seperti test suite agar kandidat lama benar-benar keluar dari policy count; kandidat dan successor yang dieksekusi tetap paket protected nyata.

## Skenario 1 — backup berumur berbeda, dry-run default, execute, USB, dan kapasitas logis

### Matriks umur dan coverage

29 backup protected nyata dibuat dalam satu installation. Setiap backup diverifikasi `pass` sebelum usianya dikontrol. Tabel berikut adalah hasil planner final:

| Seq | Label fixture | Controlled date | Coverage akhir | Action |
|---:|---|---|---|---|
| 1 | outside-13-months | 2025-11-15 | `outside_policy` | `recommend_retire` |
| 2 | outside-12-months | 2025-12-15 | `outside_policy` | `recommend_retire` |
| 3 | month11-duplicate-older | 2026-01-10 | `outside_policy` | `recommend_retire` |
| 4 | month11-representative | 2026-01-20 | `monthly` | `retain` |
| 5 | month10-representative | 2026-02-15 | `monthly` | `retain` |
| 6 | month9-representative | 2026-03-15 | `monthly` | `retain` |
| 7 | month8-representative | 2026-04-15 | `monthly` | `retain` |
| 8 | month7-representative | 2026-05-15 | `monthly` | `retain` |
| 9 | month6-representative | 2026-06-15 | `monthly` | `retain` |
| 10 | month5-representative | 2026-07-15 | `monthly` | `retain` |
| 11 | month4-representative | 2026-08-15 | `monthly` | `retain` |
| 12 | month3-representative | 2026-09-15 | `monthly` | `retain` |
| 13 | month2-representative | 2026-10-15 | `monthly` | `retain` |
| 14 | month1-representative | 2026-11-15 | `outside_policy` | `recommend_retire` |
| 15 | week4-representative | 2026-11-24 | `weekly,monthly` | `retain` |
| 16 | week3-representative | 2026-12-01 | `weekly` | `retain` |
| 17 | week2-duplicate-older | 2026-12-08 | `outside_policy` | `recommend_retire` |
| 18 | daily-6-representative | 2026-12-10 | `daily` | `retain` |
| 19 | daily-5-representative | 2026-12-11 | `daily` | `retain` |
| 20 | daily-4-representative | 2026-12-12 | `daily` | `retain` |
| 21 | daily-3-duplicate-oldest | 2026-12-13 | `outside_policy` | `recommend_retire` |
| 22 | daily-3-duplicate-middle | 2026-12-13 | `outside_policy` | `recommend_retire` |
| 23 | daily-3-representative | 2026-12-13 | `daily,weekly` | `retain` |
| 24 | interval-47h | 2026-12-14 | `interval` | `retain` |
| 25 | daily-2-representative | 2026-12-14 | `interval,daily` | `retain` |
| 26 | daily-1-representative | 2026-12-15 | `interval,daily` | `retain` |
| 27 | interval-6h | 2026-12-16 | `interval` | `retain` |
| 28 | interval-2h | 2026-12-16 | `interval` | `retain` |
| 29 | newest-verified-successor | 2026-12-16 | `interval,daily,weekly,monthly` | `retain` |

Dua hasil yang terlihat counter-intuitive tetapi **sesuai policy union over actual restore points**:

- `month1-representative` 2026-11-15 diprune karena backup 2026-11-24 adalah restore point lebih baru dalam bulan yang sama dan menjadi representative monthly November.
- `week2-duplicate-older` 2026-12-08 diprune karena backup 2026-12-13 adalah restore point lebih baru dalam ISO week yang sama dan menjadi representative weekly minggu itu.

Ini bukti penting bahwa implementasi tidak mempertahankan backup hanya karena label umur fixture terlihat masuk hitungan kasar; representative bucket dipilih dari restore point aktual dan count dihitung union-aware.

### CLI dan dry-run default

| Command lane | Exit | Wall-clock | Evidence |
|---|---:|---:|---|
| USB rotate before retention | 0 | 6.756,969 ms | `transcripts/happy-usb-rotate-before-retention.stdout.txt` |
| `retention` dry-run | 0 | 1.205,580 ms | `transcripts/happy-retention-dry-run.stdout.txt` |
| `retention --execute` | 0 | 2.114,026 ms | `transcripts/happy-retention-execute.stdout.txt` |
| `verify` newest after retention | 0 | 1.194,925 ms | `transcripts/happy-verify-newest-after-retention.stdout.txt` |
| `drill` newest after retention | 0 | 1.241,365 ms | `transcripts/happy-drill-newest-after-retention.stdout.txt` |

Dry-run output:

| Field | Nilai |
|---|---|
| `retentionPlan.dryRun` | `true` |
| `retentionPlan.policy` | `{intervalHours:48,daily:7,weekly:4,monthly:12}` |
| `retentionRotation.executed` | `false` |
| `retentionRotation.retiredCount` | `0` |
| `retentionRotation.blockedCount` | `0` |
| candidate result rows | 7, semuanya dry-run/eligible |
| package files berubah | tidak |
| terminal custody evidence baru | tidak |

### Execute dan byte accounting

`retention --execute` menghasilkan:

| Metrik | Nilai |
|---|---:|
| candidate retired | **7** |
| candidate blocked | **0** |
| custody `retirement_executed` | **7** |
| audit `backup.package_retired` success rows | **7** |
| package count before | **29** |
| package count after | **22** |
| backup-root file count before | **116** |
| backup-root file count after | **88** |
| logical bytes before | **108.591.204** |
| logical bytes after | **82.836.592** |
| logical bytes freed | **25.754.612** |
| sum `removedBytes` | **25.754.612** |
| exact byte accounting match | **true** |

Tidak ada penghapusan selective file: setiap kandidat berubah dari 4 anggota paket menjadi 0, sedangkan setiap retained package tetap memiliki 4 anggota paket.

Contoh custody evidence pertama:

| Field | Nilai |
|---|---|
| reason | `KEPUTUSAN-OWNER-RETENTION-EXECUTE` |
| packageBytes | `3.852.433` |
| packageFileCount | `4` |
| artifactBytes | `0` |
| retiredAt | `2026-12-16T09:11:13.342Z` |

Total `packageBytes` pada tujuh custody rows juga **25.754.612 byte**, cocok dengan `removedBytes` dan filesystem delta.

### USB dan successor health setelah pruning

USB copy dibuat sebelum retention melalui lane resmi. Retention lokal tidak menyentuhnya:

| Check | Before | After | Hasil |
|---|---:|---:|---|
| USB file count | 4 | 4 | unchanged |
| USB tree SHA-256 | `718999991da040dac8b95b564bf4f37a3c3f69271e01695890b52e1928645065` | sama | unchanged |

Successor newest setelah pruning:

| Check | Hasil |
|---|---|
| CLI verify newest | `pass` |
| protected restore drill newest | `pass` |
| production activation attempted | `false` |
| production data touched | `false` |

## Skenario 2 — successor validation sebelum prune: package bytes tidak konsisten

Injeksi: satu byte-string ditambahkan ke encrypted payload successor setelah historical verification, sebelum `retention --execute`. Ini membuat metadata/byte package successor tidak konsisten tanpa mengubah kandidat lama.

Hasil:

| Bukti | Nilai |
|---|---|
| CLI exit | **1** |
| candidate action | `blocked` |
| block reason | `no newer verified successor with consistent package members exists; local package cannot be pruned` |
| package files before/after | 4 → 4 |
| terminal custody evidence | 0 |
| `custodyEventId` / `removedBytes` | `null` / `null` |

Ini membuktikan executor tidak mempercayai rekomendasi planner basi dan tidak menghapus backup lokal hanya karena successor pernah verified di masa lalu.

## Skenario 3 — successor validation sebelum prune: catalog rollback

Injeksi: file catalog dikembalikan ke byte state sebelum anchor successor ditulis, setelah successor sempat diverifikasi. Planner masih dapat melihat inventory successor sebagai verified historically, tetapi fresh verification di executor harus membuktikan anchor catalog saat ini.

Hasil:

| Bukti | Nilai |
|---|---|
| CLI exit | **1** |
| candidate action | `blocked` |
| block reason | `fresh verification before pruning did not pass: catalog head continuity mismatch; rollback, truncation, or unreconciled fork is refused` |
| fresh verification result successor | `fail` |
| `catalog_anchor_valid` | `0` |
| package files before/after | 4 → 4 |
| terminal custody evidence | 0 |

Ini membuktikan verification tepat sebelum deletion bukan formalitas: continuity rollback catalog terdeteksi dan pruning berhenti.

## Skenario 4 — TOCTOU window yang sudah di-fix

Race yang dimodelkan deterministic:

1. Planner sudah merekomendasikan kandidat lama.
2. Executor memulai fresh verification successor.
3. Setelah verification successor dimulai/berhasil tetapi sebelum custody evidence retirement commit, successor diturunkan menjadi `authenticity_status='unverified'`.
4. `preCommitInvariant` di dalam `retireBackupPackage` harus membaca ulang prune safety pada state final.

Hasil:

| Bukti | Nilai |
|---|---|
| executor result | `executed=true`, `retiredCount=0`, `blockedCount=1` |
| block reason | `final prune safety revalidation failed inside the retirement write epoch: newest verified backup package is never pruned` |
| successor authenticity setelah mutasi | `unverified` |
| candidate inventory status | tetap `created` |
| package files before/after | 4 → 4, nama file identik |
| terminal custody evidence | 0 |
| audit success retirement | 0 |

Interpretasi: setelah successor tidak lagi verified, kandidat lama menjadi newest verified dan karena itu tidak boleh diprune. Revalidasi final dalam write epoch menutup TOCTOU window yang divalidasi. Tidak ada partial deletion atau false success evidence.

## Skenario 5 — kapasitas volume dan ENOSPC pada cleanup retirement

Ada dua arti kapasitas yang divalidasi.

### 5a. Bounded logical capacity melalui count rotation

Pada happy path, count policy membuang tujuh paket redundant/outside-policy dan logical byte usage turun persis sebesar byte yang dilaporkan custody evidence. Ini membuktikan mekanisme capacity control yang menjadi dasar decision retention `0028` (nomor awal `0023`) bekerja pada paket nyata.

### 5b. Volume-full fault injection saat byte cleanup

Injeksi fault: wrapper filesystem melempar `ENOSPC` saat implementation mencoba membuat directory staging `<backup-id>.retirement-pending`. Ini adalah fault injection filesystem, bukan physical full disk.

Hasil saat failure:

| Bukti | Nilai |
|---|---|
| executor error code | `backup_retirement_incomplete` |
| error message | `retirement staging directory cannot be created after evidence commit: ENOSPC: no space left on device, write` |
| inventory candidate | `superseded` |
| terminal custody evidence committed | `true` |
| package files after failure | 4 file tetap ada |
| staging path exists | `false` |

Setelah fault dimatikan, `reconcileBackupPackageRetirement` dipanggil eksplisit oleh harness:

| Bukti | Nilai |
|---|---|
| reconciliation action | `completed_cleanup` |
| terminal evidence recognized | `true` |
| package files after reconciliation | 0 |
| terminal custody evidence count | tetap 1 |

Ini membuktikan ordering evidence-first: sistem tidak menghapus byte sebelum terminal custody commit, dan failure cleanup tidak meninggalkan state yang tidak dapat direkonsiliasi oleh primitive yang ada.

## Deviasi / temuan implementation

### 1. `RETENTION-ENOSPC-NO-CLI-RECONCILIATION` — implementation-gap

Severity: **implementation-gap**

Status: **didokumentasikan, tidak diperbaiki sesuai freeze**

Primitive `reconcileBackupPackageRetirement` terbukti dapat menyelesaikan cleanup setelah ENOSPC post-evidence, tetapi pada HEAD ini tidak ada command owner-facing CLI/runbook yang mengekspos rekonsiliasi tersebut. Akibatnya operator yang membaca runbook retention belum memiliki lane resmi untuk menuntaskan incomplete retirement setelah media/volume pulih.

Ini bukan bug correctness pada happy-path pruning, tetapi gap operability untuk failure recovery. Rekomendasi lane berikutnya: tambahkan/mendokumentasikan command rekonsiliasi owner-facing melalui lane implementation terpisah.

### 2. `RETENTION-AGE-FIXTURE-BOUNDARY` — validation-scope

Severity: **validation-scope**

Status: **batas validasi, bukan bug implementation**

Backup ages direproduksi dengan menulis ulang `backup_inventory.created_at` pada disposable fixture setelah real protected packages dibuat dan diverifikasi. Ini valid untuk menguji union/count planner dan executor atas mixed ages, tetapi tidak membuktikan integrity cryptographic atas timestamp inventory production.

## Deviasi yang diselidiki tetapi tidak dinyatakan bug

1. **Exit code `1` pada blocked execute** — konsisten dengan maksud runbook “STOP dan review evidence”; exit nonzero hanya muncul saat execution memang menemukan blocked candidate. Dry-run review tetap exit `0` dan tidak destructive.
2. **Prune backup yang tampak masih “monthly/weekly” secara kalender kasar** — bukan bug. Count coverage adalah union atas restore point aktual. Bila restore point lain yang lebih baru sudah menjadi representative bulan/minggu yang sama, backup redundant dapat menjadi `outside_policy`.
3. **Inventory menjadi `superseded` sebelum byte hilang pada ENOSPC** — bukan bug dalam desain evidence-first. Terminal evidence dan inventory transition commit sebelum byte movement; byte lama tetap ada fail-closed dan dapat dibersihkan lewat rekonsiliasi.

## Yang tidak diklaim

- Tidak ada physical USB/media hardware test.
- Tidak ada physical full-disk test; ENOSPC adalah fault injection deterministic.
- Tidak ada production activation/restore.
- Tidak ada concurrent multi-process writer di luar controlled TOCTOU seam.
- Tidak ada pengujian annual/yearly closing karena memang tidak diotomatisasi oleh policy.
- Tidak ada klaim capacity projection lima tahun baru; validasi membuktikan exact byte accounting dan bounded count behavior, sementara proyeksi kapasitas tetap milik `docs/reviews/data-retention-growth-2026-12.md`.

## Kesimpulan

Protected-backup retention pada HEAD yang divalidasi **memenuhi kontrak runbook untuk skenario end-to-end yang diminta lane**: mixed-age rotation, dry-run default, owner-approved execute, successor validation sebelum prune, final TOCTOU revalidation, USB non-interference, exact byte accounting, dan recoverability logical pada volume-full cleanup failure.

Satu gap implementation perlu dibawa ke backlog operator-facing: **rekonsiliasi incomplete retirement belum terekspos melalui CLI/runbook** (`RETENTION-ENOSPC-NO-CLI-RECONCILIATION`).
