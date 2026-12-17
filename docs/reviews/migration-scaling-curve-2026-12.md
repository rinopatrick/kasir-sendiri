# Migration scaling curve validation — 2026-12

## Keputusan untuk owner

**Window migration monolitik tidak feasible.** Dengan implementasi exact-money chain saat ini, pertanyaan “berapa menit/jam pada 2,9 juta sales” tidak punya jawaban finite: chain **tidak berhasil diselesaikan sama sekali** pada skala fixture yang jauh lebih kecil.

1. Pada **100k sales** dan **250k sales**, EM6 gagal deterministic dengan `RangeError: Invalid string length` saat membuat canonical report.
2. Pada **500k sales**, EM6 mematikan seluruh proses Node dengan `FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory` / exit 134.
3. Produksi owner sekitar **2,9 juta sales**, yaitu 29× fixture 100k dan 5,8× fixture 500k. Kegagalan ini bukan noise timing dan tidak dapat diatasi hanya dengan menambah heap: pada 100k/250k batas panjang string V8 sudah dilanggar, sementara pada 500k heap sekitar 4 GB habis sebelum harness sempat mencatat error normal.
4. Bahkan jika defect memory EM6 diperbaiki, lower-bound evidence saja pada 2,9M sales adalah sekitar **81–84 menit** untuk 5 evidence slice + quiet floor, sebelum migration EM6-EM10, drill overhead EM9/EM10, backup akhir, integrity tambahan, dan gate manusia. Budget chain monolitik efektif T+10→T+68 hanya **58 menit**.

Kesimpulan operasional: **jangan jadwalkan migration produksi monolitik dengan runbook/chain saat ini.** EM6 report persistence harus direkayasa ulang streaming/chunked, lalu seluruh chain harus divalidasi ulang pada skala besar. Evidence architecture juga perlu diubah atau window dibagi, karena evidence floor saja sudah melampaui window.

## Sumber evidence

Raw evidence dan analyzer tersimpan di `ops/migration-scaling-curve-2026-12/`:

- `scale-100000-measurement.json`, `scale-250000-measurement.json`, `scale-500000-measurement.json`
- `scale-100000-protected-backup.json`, `scale-250000-protected-backup.json`, `scale-500000-protected-backup.json`
- `scale-500000-em6-fatal-oom.json` dan `.log`
- `scaling-analysis.json`
- harness: `measure-scaling.ts`, `measure-protected-backup.ts`, `analyze-scaling.py`

Fixture deterministic berasal dari `ops/scale-capacity-2026-12/fixtures/`:

| fixture | sale documents | movements | payment allocations | journal lines | database |
|---|---:|---:|---:|---:|---:|
| 100k | 100.000 | 173.895 | 100.000 | 523.793 | 296,6 MiB |
| 250k | 250.000 | 385.575 | 250.000 | 1.262.153 | 711,5 MiB |
| 500k | 500.000 | 739.973 | 500.000 | 2.495.949 | 1.401,5 MiB |

Lingkungan pengukuran: Windows 11 x64, Node v26.12.1, AMD Ryzen AI Max+ 395, 32 logical CPUs, RAM sekitar 59,75 GB. Satu run per skala; semua mutation pada copy disposable, bukan fixture asal dan bukan production data.

## Root cause hard blocker EM6

`src/db/exact-money-em6-migration.ts` membangun report final dengan seluruh row-level conversion evidence:

- `rows: columns.flatMap((column) => column.report.rows)` pada line 477;
- lalu `finishReport` meng-hash report tersebut.

`src/db/exact-money-conversion.ts` line 112-130 membuat `stableReportJson` sebagai **satu string canonical utuh** dengan recursive `join`, kemudian `sha256Canonical` mem-hash string itu. Ini memiliki dua biaya fatal:

1. seluruh `rows` conversion evidence dimaterialkan sebagai object graph di memory;
2. canonical JSON seluruh object graph digabung menjadi satu string monolitik.

Pada 100k/250k string itu melampaui panjang string maksimum JS/V8 (`Invalid string length`). Pada 500k object graph/garbage collection menghabiskan heap sebelum failure tersebut dapat ditangani. Ini adalah defect skala production, bukan artefact clock harness. Error terjadi setelah scan/conversion/staging/FK check, sehingga measured duration masih berguna sebagai indikator kerja EM6 sampai titik failure, tetapi **bukan** successful migration duration.

## Hasil measured per skala

Durasi dalam detik. `evidence-em6` tidak mengandung quiet floor 120 detik karena clock evidence dipercepat; quiet floor ditambahkan analitik. `sanitize` fixture tidak termasuk production chain dan tidak dipakai untuk estimasi.

| step | 100k | 250k | 500k | interpretasi |
|---|---:|---:|---:|---|
| `integrity-check-premigration-schema25` | 9,023 | 27,795 | 56,744 | primitive integrity check pass |
| `backup-create-copy-sha256` | 0,506 | 1,177 | 2,596 | copy + sha256 backup operator-evidence pass |
| `backup-verify-restore-copy-integrity` | 10,617 | 27,360 | 92,077 | restore-copy integrity pass; titik 500k superlinear/outlier I/O |
| `evidence-em6-scale-dependent-real-work` | 28,769 | 77,017 | 146,213 | satu slice evidence scale-dependent pass |
| `em6-exact-money-conversion` | 58,521 fail | 134,555 fail | ±291,923 fatal | time-to-failure/OOM, bukan completion |
| `protected-backup-create` | 4,730 | 14,215 | 29,352 | production protected backup create pass |
| `protected-backup-verify-authenticity` | 0,383 | 0,937 | 1,741 | production authenticity verify pass |

Catatan 500k EM6: harness tidak dapat checkpoint karena proses abort. Nilai ±291,923 detik dihitung transparan dari timestamp fatal GC 593,644 detik dikurangi total step completed 301,721 detik; sedikit overhead antar-step masih termasuk. Detail ada di `scale-500000-em6-fatal-oom.json`.

## Fit scaling dan extrapolasi ke 2,9 juta sales

Tiga model dipakai tanpa menyembunyikan ketidakpastian:

- strict linear melalui origin;
- linear dengan intercept;
- power-law `t = a × sales^p` yang difit pada log-log.

Hanya ada tiga titik primary sesuai instruksi (100k/250k/500k), satu run per skala. Akibatnya residual df sangat kecil; CI power-law khususnya menjadi sangat lebar dan tidak boleh dibaca sebagai jaminan operasional. CI di bawah adalah mean-confidence interval model, bukan run-to-run noise. Nilai target dalam menit.

| metric | model | R2 arithmetic | exponent | target 2,9M | CI95 target |
|---|---|---:|---:|---:|---:|
| integrity pre-migration | strict linear | 0,9954 | — | 5,43 | 4,83–6,03 |
| integrity pre-migration | linear | 0,9996 | — | 5,71 | 4,33–7,08 |
| integrity pre-migration | power | 0,9958 | 1,147 | 7,32 | 1,15–46,51 |
| operator backup copy+sha256 | strict linear | 0,9948 | — | 0,25 | 0,22–0,27 |
| operator backup copy+sha256 | linear | 0,9963 | — | 0,25 | 0,08–0,43 |
| operator backup copy+sha256 | power | 0,9947 | 1,011 | 0,25 | 0,03–1,94 |
| operator backup verify restore-copy | strict linear | 0,9142 | — | 8,08 | 3,47–12,70 |
| operator backup verify restore-copy | linear | 0,9664 | — | 9,85 | -11,82–31,52 |
| operator backup verify restore-copy | power | 0,9677 | 1,326 | 14,19 | 0,02–11472,97 |
| satu slice evidence EM6 | strict linear | 0,9982 | — | 14,27 | 13,35–15,20 |
| satu slice evidence EM6 | linear | 0,9983 | — | 14,13 | 7,53–20,73 |
| satu slice evidence EM6 | power | 0,9971 | 1,014 | 14,80 | 3,66–59,91 |
| EM6 time-to-failure | strict linear | 0,9963 | — | 27,79 | 25,14–30,45 |
| EM6 time-to-failure | linear | 0,9970 | — | 28,35 | 10,30–46,39 |
| EM6 time-to-failure | power | 0,9951 | 0,994 | 27,06 | 3,86–189,73 |
| protected backup create | strict linear | 0,9956 | — | 2,80 | 2,50–3,10 |
| protected backup create | linear | 0,9999 | — | 2,95 | 2,55–3,34 |
| protected backup create | power | 0,9974 | 1,138 | 3,70 | 0,87–15,71 |
| protected backup verify | strict linear | 0,9953 | — | 0,17 | 0,15–0,19 |
| protected backup verify | linear | 0,9986 | — | 0,16 | 0,09–0,23 |
| protected backup verify | power | 0,9990 | 0,942 | 0,15 | 0,07–0,33 |

Interpretasi bentuk kurva:

- Evidence EM6 hampir linear (`p=1,014`).
- EM6 time-to-failure juga hampir linear (`p=0,994`), tetapi ini bukan completion time.
- Integrity hampir linear sampai sedikit superlinear (`p=1,147`).
- Protected backup create sedikit superlinear (`p=1,138`).
- Backup restore-copy verify tampak superlinear (`p=1,326`) terutama karena titik 500k 92 detik. Dengan satu run per skala, tidak dapat dibedakan antara superlinearitas algoritmik, cache/disk pressure, atau noise I/O.

## Arithmetic window monolitik

Window chain efektif dari runbook adalah T+10 sampai hard gate T+68: **58 menit**. Quiet floor evidence saat ini adalah 5 × 120 detik = **10 menit**.

Lower-bound yang sangat sederhana:

`5 × extrapolated one-EM6-evidence-slice + 10 menit quiet floor`

Ini sengaja konservatif karena tidak menambah drill EM9/EM10, backup/integrity terpisah, EM6-EM10 migration, control DDL, owner gates, atau final protected backup.

| model evidence | evidence 5 slice + quiet | ditambah EM6 time-to-failure saja |
|---|---:|---:|
| strict linear | 81,37 menit | 109,16 menit |
| linear intercept | 80,65 menit | 109,00 menit |
| power-law | 84,00 menit | 111,06 menit |

Dengan demikian, bahkan lower-bound evidence-only central estimate melampaui budget 58 menit sekitar **22,6–26,0 menit**. Menambahkan time-to-failure EM6 saja membawa lower-bound menjadi sekitar **109–111 menit (1,82–1,85 jam)** sebelum semua step downstream. Angka ini bukan estimasi completion; completion aktual current implementation adalah **tidak pernah** karena proses gagal/crash.

CI tidak menyelamatkan window secara evidence-based. Untuk model strict linear evidence, bahkan lower CI 13,35 menit/slice menghasilkan floor `5×13,35+10 = 76,75 menit`, masih di atas 58 menit. Power-law CI memang sangat lebar karena hanya tiga titik; itu alasan untuk tidak overclaim, bukan alasan menganggap window feasible.

## Perbandingan dengan evidence 3k yang lama

Evidence realistic 3k (`ops/migration-timing-analysis-2026-12/measurements.json`) menunjukkan total chain sekitar 11,53 menit, tetapi 10 menit di antaranya quiet floor; total migration aktual hanya sekitar 11,75 detik. Dataset itu hanya 3.000 sale documents, 5.760 movements, 16.293 journal lines, dan database sekitar 11,7 MB. Fixture 100k saja sudah 33× sales dan 25× ukuran database. Oleh karena itu extrapolasi strict-linear lama tidak valid sebagai bukti production readiness — lane ini sekarang menunjukkan hard failure jauh sebelum 2,9M.

## Validity boundaries

1. Fixture synthetic deterministic bukan copy production. Namun shape data besar dan production code path nyata dipakai; failure memory terjadi di production implementation, sehingga blocker tetap valid.
2. Copy fixture harus disanitasi untuk inkonsistensi cash reconciliation synthetic. Step sanitizer ini eksplisit diberi nama `not-production-chain`, hanya mengubah copy disposable, dan tidak dimasukkan ke estimasi window.
3. Quiet floor tidak diukur ulang; clock accelerated. Nilai fixed 10 menit ditambahkan analitik sesuai protocol.
4. EM9/EM10 drill artifact memakai drill fixture internal production adapter. Komponen drill mostly fixed; tidak ada large-scale downstream measurement karena EM6 gagal lebih dulu.
5. Satu run per skala. Tidak ada repetisi, sehingga noise disk/CPU tidak dapat dipisahkan secara statistik.
6. Operator backup copy/hash dan protected backup diukur terpisah karena keduanya berbeda: yang pertama plain copy/hash restore-check, yang kedua encrypted+signed+cataloged.
7. Tidak ada measurement successful EM7/EM8/EM9/EM10 pada 100k+ karena chain tidak pernah melewati EM6. Angka 1k hanya memvalidasi harness, bukan dasar extrapolasi production.

## Rekomendasi blocking

1. **Block window monolitik dan production cutover** sampai EM6 report persistence direkayasa ulang. Canonical hash harus streaming/incremental per row/chunk; jangan menyimpan semua `rows` di memory dan jangan membuat satu string canonical monolitik.
2. Tambahkan regression proof skala besar untuk EM6 setelah fix. Minimal 500k harus pass tanpa fatal heap dan idealnya 1M+ atau fixture yang mendekati 2,9M sebelum owner window dipertimbangkan.
3. Setelah EM6 fix, ulangi full isolated-chain scaling untuk EM7, EM8, EM9 activation, EM10 retirement, reindex, integrity, dan protected backup. Saat ini tidak ada evidence valid untuk downstream scale production.
4. Redesign evidence cadence/architecture. Lima full evidence scan/backup cycles secara struktural menghasilkan floor sekitar 81–84 menit pada 2,9M dengan model central. Opsi yang perlu dievaluasi: incremental row-digest/checkpoint reuse, chunked migration/evidence, parallel hashing/copy yang aman, mengurangi duplikasi backup per slice, atau memecah cutover menjadi staged window.
5. Ukur repetisi minimal 3× per skala untuk primitive yang rawan I/O, terutama restore-copy verify, sebelum memakai exponent superlinear sebagai kapasitas final.
6. Update runbook/timing analysis agar strict-linear extrapolation lama diberi label invalid untuk production-scale exact-money chain dan tidak dipakai sebagai approval evidence.

## Final answer

- **Berapa menit/jam chain di 2,9M rows dengan implementasi saat ini?** Tidak finite; chain gagal sebelum completion. EM6 sudah gagal pada 100k/250k dan fatal OOM pada 500k.
- **Apakah window monolitik feasible?** Tidak. Hard failure saja sudah cukup untuk menolak. Bahkan dalam skenario hypothetical setelah memory defect diperbaiki, evidence-only lower-bound central sekitar 81–84 menit melampaui 58 menit, dan lower-bound yang hanya menambah EM6 time-to-failure sudah sekitar 109–111 menit sebelum downstream migration selesai.
