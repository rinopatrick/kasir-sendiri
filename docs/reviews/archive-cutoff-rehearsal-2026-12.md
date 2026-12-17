# Validasi rehearsal archive-cutoff — 2026-12

Lane: `validate-archive-cutoff-rehearsal-r2`  
Status: **validasi mechanism-level pada fixture; BUKAN production GO**  
Tanggal evidence: 2026-12-17/18 UTC  
Batas lane: tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`; tidak menyentuh production data. Semua mutation hanya terjadi pada copy disposable fixture, dan copy runtime dihapus setelah hash/evidence ditulis.

## 1. Jawaban singkat untuk owner

1. **Mekanisme copy-forward archive-cutoff yang sempit dapat dieksekusi pada fixture 100k/250k.** Harness membuat copy disposable, memilih rows recent plus state/reference closure, menurunkan opening inventory baseline, dan memverifikasi invariant moving-average terhadap full history.
2. **Invariant moving-average pass penuh pada semua run:** 12/12 run pass; 256 item sampel per run; 3.072 pemeriksaan sampel termasuk repetisi; **0 mismatch**. Verifikasi membandingkan artefak baseline+copied rows aktual, bukan hanya membuktikan algebra di atas kertas.
3. **Cutoff 14 hari tetap arah yang benar dibanding 1/3 bulan, tetapi belum evidence-proven GO.** Pada distribusi fixture, date-only 14 hari berada di bawah zona deterministic failure 100k sale documents. Namun closure piutang open/partial menarik rows lama secara material: pada fixture 250k, date-window hanya 2.512 sale documents tetapi seleksi final menjadi **14.896 sale documents**; core rows naik dari **24.355 menjadi 150.982** (rasio 6,1992×). Ini membuktikan bahwa cutoff tanggal saja tidak dapat dipakai tanpa measurement open-state tail produksi.
4. Semua window fixture yang diukur berada di dalam peta evidence yang sudah dikenal, tetapi sebagian besar berada di **gap unproven**: di atas proof sukses 3k dan di bawah failure deterministic 100k. Hanya date-only 14 hari pada fixture 250k yang masih ≤3k; setelah open-state closure pun ia keluar dari zona proof 3k.
5. Estimasi mechanism-level untuk copy-forward 14 hari pada production-sized source 2,9M sale documents adalah sekitar **3,27 menit, CI95 statistik 2,33–4,21 menit**, pada skenario 800 sale/hari dengan closure inflation rata-rata fixture. Pada envelope peak 4.000 sale/hari estimasi menjadi **4,23 menit, CI95 3,51–4,96 menit**; pada worst closure fixture **4,88 menit, CI95 4,16–5,60 menit**. Ini adalah **lower-bound mekanisme yang diukur**, bukan estimasi full migration dan bukan bukti window produksi aman.

Angka menit tersebut harus dibaca dengan batas keras: ia **tidak termasuk** redesign/fix EM6 exact-money conversion, EM7–EM10, accounting/clearing baseline, federated reporting bridge, signing ceremony, owner gates, protected backup production, restore drill, ataupun index/constraint strategy target yang sebenarnya. Dengan evidence existing `migration-scaling-curve`, protected backup create+verify saja menambah sekitar **2,97–3,85 menit** tergantung model; itu sensitivity tambahan, bukan bagian CI rehearsal ini.

## 2. Artefak evidence

Harness dan analyzer:

- `ops/archive-cutoff-rehearsal-2026-12/archive-cutoff-rehearsal.ts`
- `ops/archive-cutoff-rehearsal-2026-12/run-rehearsal.ts`
- `ops/archive-cutoff-rehearsal-2026-12/analyze-rehearsal.ts`
- `ops/archive-cutoff-rehearsal-2026-12/analysis.json`

Evidence mentah 12 run:

- `ops/archive-cutoff-rehearsal-2026-12/evidence/scale-{100000,250000}-{14d,1m,3m}-r{1,2}.json`

Reproduksi:

```bash
node ops/archive-cutoff-rehearsal-2026-12/archive-cutoff-rehearsal.ts 100000,250000 14d,1m,3m 2
node ops/archive-cutoff-rehearsal-2026-12/analyze-rehearsal.ts
```

Fixture deterministic dibuat ulang karena direktori fixture awal kosong. Fixture asli hanya dibaca; harness menyalinnya ke runtime disposable.

| fixture | sale documents | movements | journal lines | bytes | dataset hash |
|---|---:|---:|---:|---:|---|
| 100k | 100.000 | 173.895 | 523.793 | 310.964.224 | `6915223926dbc9239b366611aa09736fe713cd76dd087d090d50cdf72ea49254` |
| 250k | 250.000 | 385.575 | 1.262.153 | 746.098.688 | `b334442973c632480e2a1dfc2a39c162f0fd0c45ffd0f2e54d93daeb5e9e1437` |

## 3. Apa yang dieksekusi harness

Untuk setiap `(scale, window, repeat)` harness:

1. copy fixture asli ke `runtime/` disposable;
2. hash SHA-256 copy sumber;
3. menentukan `referenceNow` sebagai midnight UTC berikutnya setelah timestamp bisnis terbaru lintas sales/movements/payments/journals/receipts/opname;
4. menentukan cutoff boundary:
   - `14d`: tepat 14 hari kalender;
   - `1m`: 1 bulan kalender dengan clamp end-of-month;
   - `3m`: 3 bulan kalender dengan clamp end-of-month;
5. membangun seleksi:
   - rows transactional dalam `[cutoffBoundary, referenceNow)`;
   - semua receivable `open`/`partial` dengan `outstanding_minor > 0` tanpa batas umur;
   - sale/payment/journal lineage yang dibutuhkan oleh receivable tersebut;
   - cash sessions overlap/open/lineage, current masters, projection state, fraud evidence, opname recent/active, dan rows pendukung lain yang ada di fixture;
6. copy-forward rows itu ke target SQLite terpisah memakai `CREATE TABLE AS SELECT` untuk simulasi throughput;
7. menurunkan opening baseline:
   - quantity exact per `(item_id, location_id)` dari signed `qty_scaled` sebelum cutoff;
   - cost evidence company-wide per item sebagai numerator `Σ qty_scaled × unit_cost_minor` dan denominator `Σ qty_scaled` atas rows costed sebelum cutoff;
   - hash streaming untuk kedua baseline;
8. memverifikasi sampel item bahwa baseline + copied hot rows reproduksi full-history quantity/cost numerator/denominator pada `referenceNow`;
9. hash target copy-forward dan menulis evidence JSON.

Baseline quantity berisi 30.000 rows dan cost baseline 10.000 rows pada semua fixture (10.000 item × 3 lokasi untuk quantity; satu aggregate cost company-wide per item).

## 4. Volume cutoff yang terukur

`date sales` adalah sale documents murni dalam window tanggal. `selected sales` menambahkan sale lama yang masih direferensikan piutang open/partial. `date core` dan `selected core` adalah sale documents + movements + payment allocations + journal entries + journal lines.

| fixture/window | date sales | selected sales | date core rows | selected core rows | closure ratio | copied rows total | evidence zone date-only |
|---|---:|---:|---:|---:|---:|---:|---|
| 100k / 14d | 5.920 | 10.634 | 56.712 | 104.855 | 1,8489× | 189.451 | above 3k proof, below 100k failure |
| 100k / 1m | 20.103 | 24.103 | 190.446 | 231.203 | 1,2140× | 350.709 | above 3k proof, below 100k failure |
| 100k / 3m | 69.294 | 70.765 | 653.494 | 668.484 | 1,0229× | 908.955 | above 3k proof, below 100k failure |
| 250k / 14d | 2.512 | 14.896 | 24.355 | 150.982 | 6,1992× | 269.264 | date-only ≤3k proof; final selection keluar proof |
| 250k / 1m | 8.558 | 20.630 | 81.298 | 204.730 | 2,5183× | 337.894 | above 3k proof, below 100k failure |
| 250k / 3m | 29.812 | 40.854 | 280.861 | 393.734 | 1,4019× | 579.227 | above 3k proof, below 100k failure |

Interpretasi:

- Tidak ada window fixture yang mencapai 100k sale documents date-only, jadi tidak ada yang masuk zona deterministic failure EM6 berdasarkan sale documents.
- Tetapi “di bawah failure” bukan “terbukti aman”. Hanya ada proof sukses realistic di 3k; seleksi final 14 hari pada kedua skala sudah jauh di atas 3k.
- Closure tail fixture sangat besar karena generator sengaja meninggalkan banyak invoice open/partial lama. Ini **bukan estimasi tail produksi**. Justru temuan pentingnya adalah bahwa tail semacam itu mengubah volume seleksi secara dominan dan wajib diukur dari production copy sebelum D2 dianggap executable.
- Distribusi fixture tidak homogen: 100k memakai 120 hari seed, sedangkan 250k memakai 714 hari. Karena itu volume date window tidak boleh dibandingkan seolah kedua fixture punya sales/day sama.
- Repeats deterministic: repeat `r1/r2` mengukur variasi runtime pada data yang sama, bukan distribusi data baru.

## 5. Wall-time per tahap pada fixture

Rata-rata dua repeat, dalam detik. `copy+hash` menggabungkan copy sumber disposable dan SHA-256 sumber; `profile+selection` menggabungkan profiling boundary dan open-state closure analysis.

| fixture/window | copy+hash | profile+selection | copy-forward | baseline moving-average | invariant 256 samples | target hash | total wall |
|---|---:|---:|---:|---:|---:|---:|---:|
| 100k / 14d | 0,80 | 0,66 | 2,86 | 3,43 | 3,62 | 0,03 | 11,42 |
| 100k / 1m | 0,45 | 0,90 | 1,38 | 2,70 | 5,78 | 0,06 | 11,28 |
| 100k / 3m | 0,46 | 2,72 | 2,60 | 2,83 | 21,85 | 0,15 | 30,63 |
| 250k / 14d | 1,14 | 1,15 | 1,91 | 7,86 | 4,30 | 0,05 | 16,41 |
| 250k / 1m | 1,25 | 2,00 | 8,41 | 6,82 | 5,36 | 0,06 | 23,90 |
| 250k / 3m | 1,10 | 1,87 | 2,39 | 5,97 | 8,70 | 0,09 | 20,19 |

Catatan measurement:

- Ada outlier I/O nyata: `250k/1m/r2` copy-forward 15,3 detik dibanding r1 1,5 detik; `100k/3m/r2` invariant 27,6 detik dibanding r1 16,1 detik. Analyzer mempertahankan noise ini daripada menghapusnya.
- Baseline derivation naik dari sekitar 2,7–3,4 detik pada 100k menjadi 6,0–7,9 detik pada 250k karena scan pre-cutoff movements membesar.
- Invariant verification pada harness relatif mahal pada window besar karena target dibuat dengan CTAS tanpa index produksi; ini konservatif/harness-specific. Target production seharusnya punya schema/index strategy eksplisit, tetapi strategi itu belum diimplementasikan atau diukur di lane ini.
- Total tidak selalu naik dengan window karena beberapa tahap scan source total dan noise I/O mendominasi; jangan membaca satu run sebagai kurva halus.

## 6. Verifikasi invariant moving-average

Hasil: **pass pada semua run**.

| skala/window | repeats | samples per run | mismatch maksimum |
|---|---:|---:|---:|
| 100k / 14d, 1m, 3m | 2 per window | 256 | 0 |
| 250k / 14d, 1m, 3m | 2 per window | 256 | 0 |

Yang diverifikasi untuk setiap item sampel:

1. quantity baseline per lokasi + quantity copied rows `>= cutoff` sama dengan quantity full-history pada `referenceNow`;
2. denominator cost evidence `Σ qty_scaled` pada baseline + hot sama dengan full-history;
3. numerator cost evidence `Σ qty_scaled × unit_cost_minor` pada baseline + hot sama dengan full-history.

Test negative-control di `tests/archive-cutoff-rehearsal.test.ts` menunjukkan verifier melaporkan mismatch ketika copied hot movement sengaja dihilangkan. Jadi pass bukan tautologi artifact-free: verifier membaca baseline/copied artifacts dan membandingkannya dengan full-history source.

Batas correctness:

- Ini validasi **inventory moving-average** saja. Accounting opening balance, clearing debit lots, piutang reversal semantics, dan reporting bridge belum dibuktikan.
- Sampel deterministic 256 item bukan full-population proof. Untuk production gate, validation harus full-population atau risk-based sample yang owner setujui, dengan digest aggregate seluruh baseline.
- Fixture memakai exact columns `qty_scaled`/`unit_cost_minor` yang sudah ada di schema 25. Lane ini tidak membuktikan conversion dari legacy REAL ke exact columns; itu tetap pekerjaan EM6.

## 7. Estimasi production-sized 2,9M sales

### 7.1 Metode

Analyzer memakai 12 duration observations (6 konfigurasi scale/window × 2 repeat). Model sengaja sederhana:

- strict linear through origin untuk tahap byte-driven atau row-driven;
- bivariate no-intercept `sourceSales + copiedRowsTotal` untuk copy-forward, karena tahap ini memindai source besar sekaligus menulis rows seleksi;
- CI95 mean-prediction small-sample; lalu total menggabungkan variance stage dengan asumsi independen. Karena asumsi itu lemah, output juga menyimpan upper/lower fully-correlated conservative envelope.

Production exposure memakai rasio fixture yang sama dengan cutoff analysis: 1,73895 movements/sale dan 10,02841 core rows/sale. Ukuran database production diproyeksikan linear dari fixture menjadi sekitar **8.704.843.776 bytes = 8,107 GiB** (CI byte projection kasar 6,625–9,589 GiB; tidak dipropagasikan ke interval stage).

Closure produksi tidak diketahui. Karena itu analyzer memakai skenario, bukan satu klaim:

- `date-only-800`: 800 sale/hari, tanpa closure inflation;
- `fixture-closure-800`: 800 sale/hari, closure ratio mean fixture 14d = **4,0241×**;
- `fixture-closure-4000`: 4.000 sale/hari, ratio mean sama;
- `worst-fixture-closure-4000`: 4.000 sale/hari, ratio maksimum fixture = **6,1992×**.

### 7.2 Hasil estimasi mechanism-level

| scenario | central | CI95 statistik | conservative correlated envelope |
|---|---:|---:|---:|
| 14d, 800/day, no closure | 3,089 menit | 2,093–4,085 | 1,752–4,426 |
| 14d, 800/day, fixture closure mean | **3,270 menit** | **2,330–4,209** | **1,959–4,581** |
| 14d, 4.000/day, fixture closure mean | 4,231 menit | 3,506–4,956 | 2,985–5,476 |
| 14d, 4.000/day, worst fixture closure | 4,880 menit | 4,159–5,602 | 3,558–6,203 |

Decomposition central untuk skenario planning `fixture-closure-800`:

| tahap | central menit | CI95 menit |
|---|---:|---:|
| archive byte-copy + SHA-256 source | 0,232 | 0,198–0,267 |
| source profiling + boundary/open-state selection | 0,373 | 0,226–0,521 |
| copy-forward recent rows + state closure | 0,817 | 0,000–1,741 |
| derive opening moving-average baseline | 1,588 | 1,430–1,746 |
| sampled invariant verification, CTAS/no-index harness | 0,257 | 0,210–0,303 |
| hash copy-forward target artifact | 0,002 | 0,002–0,002 |

Interpretasi honest:

- Dominan terbesar adalah scan/derivation baseline moving-average atas ±5,0 juta movements projected production, bukan volume hot 14 hari. Ini berarti baseline derivation tetap scale-sensitive walaupun cutoff pendek.
- Copy-forward juga memindai source 2,9M sales karena schema saat ini tidak punya index `sale_documents(created_at)`; index/copy strategy implementation dapat mengubah angka ini, tetapi belum boleh diasumsikan.
- CI copy-forward lebar karena outlier I/O dan extrapolasi jauh dari 250k ke 2,9M. Lower stage CI dipotong di nol karena durasi negatif tidak fisik.
- Interval adalah statistik fixture pada satu mesin Windows/Ryzen, bukan SLA. Repeat berbagi hardware/data shape dan volumenya deterministic. Uncertainty produksi yang sebenarnya lebih besar.

### 7.3 Yang tidak termasuk estimasi

Estimasi di atas **bukan runtime migration produksi end-to-end**. Ia mengecualikan minimal:

1. perbaikan EM6 streaming/chunked dan conversion exact-money yang sebenarnya;
2. EM7, EM8, EM9 activation/cutover, EM10 retirement;
3. accounting/clearing opening baseline derivation dan validation;
4. federated exact reporting bridge crossing boundary;
5. signing boundary manifest, owner witness, human gates;
6. protected backup/restore drills production;
7. target schema constraints, index builds, vacuum/checkpoint/backup final;
8. production open-state/reference-closure measurement.

Sebagai sensitivity saja, evidence `docs/reviews/migration-scaling-curve-2026-12.md` memberi protected backup create+verify production-scale sekitar **2,97–3,85 menit** tergantung model. Menambahkannya ke mechanism rehearsal 800/day akan membawa subtotal kasar sekitar **6,2–7,1 menit**, masih tanpa komponen exclusion di atas. Ini tidak boleh dipakai sebagai production window karena EM6 sendiri masih blocker P0.

## 8. Verdict terhadap desain 14 hari

**Narrow verdict: mechanism copy-forward + opening moving-average baseline layak dilanjutkan ke implementasi terukur.** Lane ini membuktikan invariant inventory dapat diturunkan dan diverifikasi secara executable pada copy fixture 100k/250k.

**GO verdict: tetap NO-GO untuk production archive-cutoff saat ini.** Alasannya bukan lagi hanya teori:

1. seleksi 14 hari final berada di gap unproven di atas 3k success proof;
2. open-state closure dapat mendominasi volume dan belum diukur pada production;
3. EM6 masih deterministic failure/fatal OOM pada chain lama dan belum direkayasa ulang;
4. accounting/clearing baseline dan federated bridge belum ada proof;
5. target harness CTAS bukan operational exact DB dengan constraints/indexes/signing.

Dengan demikian rekomendasi cutoff analysis tetap masuk akal: **14 hari adalah risk-minimizing hot window dibanding 1/3 bulan**, tetapi ia belum menjadi angka aman. Evidence lane ini memperkuat alasan memilih pendek, sekaligus memperjelas bahwa bottleneck berikutnya adalah state closure + baseline correctness + EM6 streaming, bukan sekadar tanggal cutoff.

## 9. Measurement wajib berikutnya

Sebelum owner D2/cutoff final dapat dianggap executable:

1. **Histogram production copy**: sale documents, movements, payments, journal rows, bytes per rolling 7/14/30/62/90 hari.
2. **Open-state closure census production**: count/umur piutang open-partial, sale/payment/journal lineage yang ditarik, clearing lots, returnable sale references, open cash sessions, active opname sessions.
3. **Full-population baseline validation** atau explicit owner-approved sampling, dengan digest baseline/input/output.
4. **Target-schema rehearsal** memakai constraints/indexes nyata, termasuk index build timing dan validation timing yang bukan CTAS scan artifact.
5. **Accounting/clearing baseline proof** dan crossing-report oracle terhadap full-conversion fixture.
6. **EM6 streaming redesign regression** pada volume seleksi aktual × safety factor, lalu rehearsal end-to-end copy production.

## 10. Kesimpulan

Lane r2 berhasil memvalidasi bagian sempit tetapi kritikal dari desain archive-cutoff: copy-forward selection dan opening moving-average inventory baseline dapat dieksekusi, diukur, dan diverifikasi pada fixture besar tanpa menyentuh production data. Evidence juga membuktikan secara kuantitatif bahwa state/reference closure dapat membatalkan manfaat cutoff tanggal jika tidak diukur. Estimasi mechanism-level production-sized berada di orde menit tunggal untuk data movement/baseline inventory, tetapi ini lower-bound yang tidak mencakup migration chain sesungguhnya. Production archive-cutoff tetap **NO-GO** sampai blocker P0 dan correctness gates di atas ditutup dengan evidence.
