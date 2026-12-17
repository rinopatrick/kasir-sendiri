# Validasi Scale Harness Cutoff Profile — 2026-12

Lane: `validate-cutoff-profile-scale`
Basis integrasi: `faa7a34a37a298ea25f205015dc16f39480ae98e`
Tanggal evidence: 2026-12-18
Harness yang divalidasi: `ops/cutoff-profile-2026-12/run.ts`

## Ringkasan keputusan

Harness cutoff profiler **PASS** untuk validasi skala dan read-only behavior pada fixture deterministic **100k dan 250k sale documents**. Tidak ada input yang berubah: SHA-256, byte size, dan mtime input identik sebelum/sesudah profiling; tidak ada sidecar `-wal`/`-shm`/`-journal` yang muncul.

Hasil utama:

1. **Wall time mendekati linear terhadap row volume.** 100k sales selesai 11,848 detik; 250k sales selesai 29,893 detik. Rasio wall 2,523× dibanding rasio stream rows 2,4065×.
2. **Memory praktis flat pada dua titik skala.** Peak working set ter-sample 84,73 MiB pada 100k dan 85,23 MiB pada 250k (rasio 1,0059×). Ini konsisten dengan desain aggregate-only: SQLite melakukan agregasi, Node tidak membangun array row-level production.
3. **Output kecil dan aggregate-only.** 114.307 bytes pada 100k dan 566.911 bytes pada 250k. Output ratio lebih besar dari row ratio karena fixture 250k mencakup 714–721 hari histogram versus 120–127 hari pada 100k.
4. **Correctness aggregate pass.** 262/262 check pass pada setiap skala, termasuk direct count/min/max stream, jumlah histogram, open receivables, operational tail, independent timeRows, closure sederhana, dan arithmetic cutoff.
5. **Scan behavior bukan single-pass.** Query plan menunjukkan full scan berulang untuk histogram/minmax/timeRows, sedangkan closure memakai gabungan table scan dan indexed probes. Harness memory-safe pada skala yang diuji, tetapi tetap I/O-scan-intensive.

Ini bukan production GO. Fixture synthetic besar membuktikan behavior harness, bukan distribusi produksi aktual dan bukan correctness selector migrasi canonical.

## Fixture dan metode

Fixture berasal dari generator deterministic repo `ops/scale-capacity-2026-12/generate-fixture.ts`, schema user version 25. Fixture tidak committed karena memang gitignored; evidence hanya menyimpan metadata non-sensitif dan hasil aggregate.

| fixture | seed profile | database | semantic dataset hash | persiapan fixture |
|---|---:|---:|---|---:|
| 100k | seed `20260331`, 120 hari | 310.964.224 bytes (296,6 MiB) | `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254` | 119,439 s |
| 250k | seed `20510331`, 714 hari | 746.098.688 bytes (711,5 MiB) | `b334442973c632480e2a1dfc2a39c162f0fd0c45ffd0f2e54d93daeb5e9e1437` | 325,296 s |

Row volume yang diprofilkan:

| stream | 100k | 250k |
|---|---:|---:|
| sale documents | 100.000 | 250.000 |
| movements | 173.895 | 385.575 |
| payment allocations | 100.000 | 250.000 |
| journal entries | 105.153 | 262.653 |
| journal lines | 523.793 | 1.262.153 |
| receivable documents | 8.333 | 20.833 |
| receivable payment documents | 5.000 | 12.500 |
| receivable payment allocations | 5.000 | 12.500 |
| cash sessions | 360 | 2.142 |
| stock opname sessions | 3 | 3 |
| audit events | 1 | 1 |
| attachments/links, sales returns | 0 | 0 |
| **total stream rows** | **1.021.538** | **2.458.360** |

Perintah yang diukur:

```powershell
node ops/cutoff-profile-2026-12/run.ts `
  ops/scale-capacity-2026-12/fixtures/scale-<scale>.sqlite `
  --reference-now <fixture-business-next-utc-midnight> `
  --scratch-root C:/ops
```

Reference explicit dipakai:

- 100k: `2026-04-07T00:00:00.000Z`
- 250k: `2027-11-22T00:00:00.000Z`

Alasannya: fixture hasil seeding memuat satu audit bootstrap pada wall-clock pembuatan fixture (2026-12-17). Pada fixture 100k, operational business history berakhir 2026-04-06; bila reference default dipakai, audit artifact synthetic itu menjadi timestamp terbaru dan hot window cutoff menjadi tidak representatif. Reference explicit menambatkan measurement ke horizon bisnis fixture. Mode derivasi default sudah divalidasi pada fixture kecil di review WS-03a.

Wall time diukur dengan `System.Diagnostics.Stopwatch` pada child process `node` exact; stdout/stderr dialihkan ke file. Memory adalah `PeakWorkingSet64` yang disample setiap 10 ms. Satu run per skala.

## Hasil wall time, memory, output, read-only

| metric | 100k | 250k | ratio 250k/100k |
|---|---:|---:|---:|
| sale documents | 100.000 | 250.000 | 2,5× |
| database bytes | 310.964.224 | 746.098.688 | 2,3993× |
| stream rows | 1.021.538 | 2.458.360 | 2,4065× |
| wall time | **11,848 s** | **29,893 s** | **2,523×** |
| peak working set | **84,73 MiB** | **85,23 MiB** | **1,0059×** |
| report bytes | **114.307** | **566.911** | **4,9595×** |
| stream rows/wall second | 86.220,8 | 82.239,1 | — |
| exit/stderr | 0 / empty | 0 / empty | — |

`stream rows/wall second` memakai distinct logical stream rows sekali sebagai numerator; physical scan volume lebih besar karena histogram, min/max, timeRows per cutoff, dan closure memang membaca stream berulang.

Read-only proof:

| fixture | SHA-256 input before | SHA-256 input after | bytes/mtime | write sidecars |
|---|---|---|---|---|
| 100k | `c90d40803d427aad43c87340ad4f66e5f4a210a5380848c26bb77c559bb29aa8` | identical | unchanged | none |
| 250k | `affe34cbf8e56e736f379b7a07d6c6157b56ad2298f8800e8ebbe44cf3589e14` | identical | unchanged | none |

`input.openedReadOnly=true` juga dilaporkan oleh harness pada kedua output.

## Correctness aggregate

Validator independent membaca fixture yang sama secara read-only dan membandingkan report harness terhadap aggregate yang dihitung ulang. **262/262 check pass pada 100k dan 262/262 pass pada 250k.**

Cakupan correctness:

- `totalRows`, timestamp pertama, dan timestamp terakhir untuk seluruh 14 stream dibanding direct SQL;
- jumlah daily dan monthly histogram sama dengan total rows modulo malformed timestamp;
- malformed timestamp dan future rows dibanding direct SQL;
- open/partial receivable total, split status, oldest document date, bucket counts, dan outstanding exact-minor;
- active cash-session dan opname tail counts;
- `timeRows` seluruh stream untuk cutoff 14/30/62/90 dihitung ulang independent memakai perbandingan UTC-date lexicographic dalam satu scan per stream;
- `referenceClosureRows` dihitung ulang independent untuk sales, receivable documents, cash sessions, dan stock opname sessions;
- arithmetic `timeRows + referenceClosureRows = estimatedSelectedRows` per stream dan total.

Ringkasan cutoff totals:

| scale | cutoff | timeRows | referenceClosureRows | estimatedSelectedRows |
|---:|---:|---:|---:|---:|
| 100k | 14 | 58.112 | 23.859 | 81.971 |
| 100k | 30 | 186.358 | 20.426 | 206.784 |
| 100k | 62 | 441.086 | 13.711 | 454.797 |
| 100k | 90 | 666.896 | 7.405 | 674.301 |
| 250k | 14 | 24.946 | 62.835 | 87.781 |
| 250k | 30 | 79.345 | 61.339 | 140.684 |
| 250k | 62 | 185.857 | 58.588 | 244.445 |
| 250k | 90 | 279.996 | 56.170 | 336.166 |

Residual boundary: closure untuk payment/movement/journal/attachment/audit/return evidence divalidasi untuk arithmetic consistency pada skala besar; semantik row-level link evidence tersebut sudah dicakup small deterministic harness tests, bukan dihitung ulang row-by-row di lane skala ini.

## Scan behavior

`EXPLAIN QUERY PLAN` pada schema fixture menunjukkan pola berikut:

- histogram sales: `SCAN sale_documents` plus `USE TEMP B-TREE FOR GROUP BY`;
- combined `MIN/MAX` sales: `SCAN sale_documents`;
- `timeRows` memakai predicate `datetime(created_at)`: `SCAN sale_documents`;
- closure sales: `SCAN s`, dengan indexed probes ke `receivable_documents_sale_unique_idx`, outstanding projection, dan cash session rowid;
- closure payment allocations: probe `payment_allocations_sale_idx`, tetapi selected-sales list tetap memerlukan scan sales dan correlated closure probes;
- closure journal lines: journal entry memakai `accounting_journal_source_idx`, lines memakai covering autoindex `journal_id`;
- open receivables: scan `receivable_outstanding_projection` lalu indexed lookup receivable document.

Interpretasi: `substr()`/`datetime()` mencegah plain timestamp index menjadi range elimination. Harness memang tidak materialisasi rows di memory, tetapi ia membaca stream besar berulang untuk profiling dan cutoff estimates. Scaling measured mendekati linear; memory tetap flat pada dua skala ini.

Extrapolasi kasar ke production shape 2,9 juta sales hanya lower-bound synthetic: memakai throughput measured ±82–86k stream rows/s dan rasio fixture ±9,8 stream rows/sale, pekerjaan scan setara ±28,5 juta stream rows berada di orde **5–6 menit** pada mesin validasi. Ini **bukan** kapasitas proof: produksi punya distribusi closure, fragmentasi, index/page layout, hardware POS, dan histogram 10 tahun yang berbeda. Namun tidak ada indikasi memory linear terhadap row count pada harness aggregate-only ini.

## Batasan evidence

1. Fixture synthetic deterministic, bukan copy produksi. Distribusi piutang/open state dan timestamp tidak sama dengan produksi.
2. Attachments/links dan sales-return documents berjumlah nol pada fixture; audit events hanya satu row bootstrap. Cabang volume untuk stream tersebut tidak ikut tertekan pada skala ini.
3. Active opname sessions berjumlah nol setelah seeding fixture; cash session active tail tetap tervalidasi.
4. Satu run per skala. Tidak ada repetisi statistik untuk memisahkan noise CPU/disk/cache.
5. `PeakWorkingSet64` disample 10 ms; transient allocation sangat pendek dapat terlewat, tetapi fase SQLite agregasi yang panjang adalah dominan.
6. Generator fixture menambahkan measurement identity credentials random setelah seeding. Credential synthetic itu tidak disalin ke evidence; semantic dataset hash memang mengecualikan identity installation.
7. Skala dihentikan di 250k karena target lane memang minimal 100k dan 250k bila feasible. Fixture 250k saja 711,5 MiB dan memerlukan 325,296 detik persiapan; fixture mendekati 2,9 juta sales diperkirakan multi-GB (orde 8–9 GB berdasarkan byte/sale fixture) plus generation/profiling yang jauh lebih lama. Disk `C:` saat validasi 93% terpakai dengan 66 GiB bebas, jadi fixture production-scale synthetic tidak sebanding dengan kebutuhan lane ini.

## Verifikasi repo

Percobaan pertama `npm run verify` gagal environmental karena dependency belum terinstal:

```text
'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

`npm ci` kemudian dijalankan. Hash `package-lock.json` sebelum dan sesudah install identik:

```text
99c73691a7f825402dc95b530871cefccc87bdee79ce8cf898822a158ebe86c3
```

`npm run verify` diulang dan **PASS**:

```text
tests 1936
pass 1936
fail 0
duration_ms 108347.1113
```

Freeze compliance: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Deliverable hanya berada di `ops/cutoff-profile-2026-12/scale-evidence/` dan dokumen review ini.

## Evidence files

Evidence machine-readable dan raw aggregate reports tersimpan di:

- `ops/cutoff-profile-2026-12/scale-evidence/scale-validation.json` — ringkasan machine-readable, correctness checks, scaling comparison, method, limitations;
- `ops/cutoff-profile-2026-12/scale-evidence/scale-100000-report.json` — raw aggregate-only profiler output 100k;
- `ops/cutoff-profile-2026-12/scale-evidence/scale-250000-report.json` — raw aggregate-only profiler output 250k;
- `ops/cutoff-profile-2026-12/scale-evidence/scale-*-measurement.json` — wall time, peak working set, stdout/stderr bytes, exit code;
- `ops/cutoff-profile-2026-12/scale-evidence/scale-*-readonly.json` — hash/bytes/mtime before-after dan sidecar check;
- `ops/cutoff-profile-2026-12/scale-evidence/query-plans-scale-100000.json` — evidence query plan scan/index behavior.

## Rekomendasi handoff

1. Harness boleh dipakai untuk production-copy profiling sebagai **read-only aggregate measurement**, dengan chain-of-custody copy tetap di WS-04/runbook.
2. Saat copy produksi nyata dipakai, biarkan reference default hanya jika audit/business timestamp memang koheren; bila copy/artifact synthetic mempunyai audit wall-clock anomaly, tetapkan `--reference-now` explicit yang signed di evidence.
3. Jangan membaca runtime profiler sebagai bukti EM6 migration feasibility. Harness ini profiling cutoff; blocker monolithic EM6 tetap harus diselesaikan melalui streaming/chunked redesign.
4. Untuk production copy, ukur ulang stream rows dan closure inflation aktual. Extrapolasi synthetic di sini hanya lower-bound orde waktu, bukan jadwal operasional.
