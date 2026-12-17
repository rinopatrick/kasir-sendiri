# Analisis Timing Migration Window — 2026-12

**Status: evidence analysis validation lane; bukan otorisasi produksi.** Lane ini membaca evidence dry-run runbook r3 dan evidence timing yang sudah ada, lalu mengkalibrasi `docs/ops/migration-window-minute-by-minute.md`. Implementation surface tidak diubah.

Machine-readable extraction: `ops/migration-timing-analysis-2026-12/measurements.json`, dibuat ulang oleh `ops/migration-timing-analysis-2026-12/extract-measurements.mjs` dari evidence committed.

## 1. Sumber dan boundary measurement

| Sumber | Yang diukur | Batas validitas |
|---|---|---|
| `ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-final-evidence.json` | wall-clock setiap block PowerShell runbook pada final dry-run r3 | `durationMs` diukur harness di sekitar `powershell -File`; termasuk startup PowerShell dan capture pipe. Fixture synthetic kecil, bukan dataset produksi. |
| `ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-first-run-final-backup-missing-evidence.json` | run pertama r3 sebelum amendemen final-backup | Chain tetap PASS dan menjadi replikasi timing; smoke FAIL karena backup final belum dibuat. |
| `ops/exact-money-positive-chain/evidence/frozen-head-762dc17-summary.json` | 12 step internal chain, per-command duration pada fixture frozen HEAD | Fixture kecil schema-25; bukan skala produksi, tetapi provenance frozen HEAD paling kuat. |
| `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json` | 12 step internal chain pada dataset rehearsal 400 item / 3.000 sale / 5.760 movement / 16.293 journal lines | Dataset realistic lebih relevan untuk skala, tetapi evidence ber-label schema-24 dan tetap jauh di bawah owner target 100k sale. |
| `docs/reviews/em10-migration-rehearsal-r2-2026-12.md` | extrapolasi lama 100k sale | Superseded sebagai envelope maksimum karena dihitung dari chain parsial/gagal sebelum EM-10 selesai. |

Boundary penting:

1. Step `14-exact-money-literal-chain` pada dry-run r3 adalah **satu aggregate timing** untuk seluruh 12 step internal. Harness tidak menyimpan duration per command internal karena semua command berada dalam satu block PowerShell. Karena itu tabel per-step internal memakai positive-chain frozen HEAD dan realistic rehearsal, sedangkan dry-run r3 dipakai sebagai replikasi aggregate end-to-end.
2. `12-power-loss-prepare` berdurasi ±120 detik karena detached writer menahan pipe harness sampai timeout adaptation. Angka ini **bukan** durasi drill fisik, bukan SLA software, dan tidak boleh dipakai untuk kalibrasi menit window.
3. Semua extrapolasi 100k sale adalah sensitivity model, bukan SLA. Tidak ada measurement production-scale 100k sale.

## 2. Durasi terukur dry-run r3 per block runbook

`final` adalah final PASS run. `prelim` adalah run pertama yang chain-nya PASS tetapi smoke FAIL karena final backup belum ada. Kolom delta adalah final minus prelim.

| Step harness r3 | final | prelim | delta | Interpretasi timing |
|---|---:|---:|---:|---|
| `01-gate0-implementation-identity` | 905 ms | 1.039 ms | -134 ms | Jauh di bawah budget 3 menit, tetapi hanya command identity/checkout; tidak mencakup keputusan manusia. |
| `07-owner-inventory` | 920 ms | 994 ms | -74 ms | Subset readiness; owner decision/custody fisik tetap di luar pengukuran. |
| `08-em8-inventory` | 964 ms | 1.180 ms | -216 ms | Subset readiness EM-8. |
| `09-em8-validate-inputs` | 902 ms | 1.140 ms | -238 ms | Subset readiness EM-8. Total 07+08+09 final 2.786 ms vs prelim 3.314 ms. |
| `10-preflight` | 2.829 ms | 3.201 ms | -372 ms | Jauh di bawah budget 4 menit, tetapi tidak mencakup pekerjaan operasional menghentikan writer. |
| `11-usb-rotate` | 1.224 ms | 1.270 ms | -46 ms | prerequisite sebelum T+00 pada window produksi; bukan consumer menit window. |
| `12-power-loss-prepare` | 120.015 ms | 120.019 ms | -4 ms | **Invalid untuk timing**; timeout/pipe adaptation. Drill fisik tetap gate owner di luar harness. |
| `13-power-loss-verify` | 1.154 ms | 1.423 ms | -269 ms | Verify executable setelah crash adaptation; tetap bukan power pull fisik. |
| `14-exact-money-literal-chain` | **658.241 ms** | **664.502 ms** | **-6.261 ms** | Replikasi chain end-to-end. Final 10m58.241s; prelim 11m04.502s; beda replikasi 0,942%. |
| `15-final-backup-create-verify` | 3.365 ms | — | — | Final run saja; command explicit hasil amendemen r3. |
| `16-post-migration-smoke` | 988 ms | 1.044 ms FAIL pada prelim id `15-post-migration-smoke` | — | Final PASS. Prelim FAIL membuktikan dependency ordering backup final → smoke. |
| `17-retention-dry-run` | 1.799 ms | — | — | Command retention pada disposable fixture/copy; tidak ada di timeline window inti. |
| `18-retention-execute` | 1.881 ms | — | — | Sama; jangan dianggap production retention duration. |

Final harness wall-clock `895.008 ms` (14m55.008s) mencakup `npm ci`, `npm run verify` 74.195 ms, custody setup, power-loss adaptation, chain, final backup, smoke, retention, dan cleanup. Angka ini **bukan** estimasi window produksi karena banyak item adalah prerequisite sebelum T+00.

## 3. Durasi terukur 12 step internal chain

Dry-run r3 tidak memecah 12 step ini; ia mengukur aggregate 658.241 ms. Per-step berikut berasal dari positive-chain frozen HEAD dan realistic rehearsal r3. `Δ realistic-positive` menunjukkan tambahan waktu pada dataset 3.000 sale dibanding fixture kecil.

| Step internal | positive fixture schema-25 | realistic 3k schema-24 | Δ realistic-positive | Catatan |
|---|---:|---:|---:|---|
| `evidence-em6` | 124.535 ms | 125.281,618 ms | +746,618 ms | ±120s adalah quiet floor; overhead realistic hanya ±5,282s. |
| `em6-migrate` | 443 ms | 2.452,965 ms | +2.009,965 ms | Migration tetap detik-kecil pada 3k, tetapi scale-sensitive. |
| `evidence-em7` | 124.477 ms | 126.335,949 ms | +1.858,949 ms | Sedikit lebih lambat dari EM-6 pada realistic. |
| `em7-migrate` | 429 ms | 3.460,499 ms | +3.031,499 ms | Migration paling lambat pada realistic. |
| `evidence-em8` | 124.518 ms | 125.476,311 ms | +958,311 ms | Overhead non-quiet ±5,476s. |
| `em8-migrate` | 541 ms | 1.506,960 ms | +965,960 ms | Input mapping/transition valid; tetap detik-kecil. |
| `em9-control-ddl` | 415 ms | 480,500 ms | +65,500 ms | Control DDL sub-detik. |
| `evidence-em9` | 142.800 ms | 144.617,274 ms | +1.817,274 ms | Lebih lambat dari EM-6/7/8 karena drill bundle; ±22,8–24,6s di atas quiet floor. |
| `em9-activate` | 527 ms | 1.246,540 ms | +719,540 ms | Activation tetap detik-kecil. |
| `em10-control-ddl` | 473 ms | 539,314 ms | +66,314 ms | Control DDL sub-detik. |
| `evidence-em10` | 143.934 ms | 149.433,079 ms | +5.499,079 ms | Evidence paling lambat; drill + archive/audit export membuatnya scale-sensitive. |
| `em10-retire` | 534 ms | 2.059,448 ms | +1.525,448 ms | Retirement tetap detik-kecil pada 3k. |
| **Total** | **663.626 ms** | **682.890,457 ms** | **+19.264,457 ms** | Positive wall-clock 663.887 ms; realistic wall-clock 691.963,436 ms. |

Fakta struktural: lima evidence invocation membawa quiet-observation floor tetap `600.000 ms` = 10 menit. Pada realistic 3k, seluruh variable work non-quiet hanya `82.890,457 ms` = 1m22.890s, terdiri dari overhead evidence non-quiet `71.144,231 ms` plus migration/control/retire `11.746,226 ms`. Karena itu floor arsitektural mendominasi duration pada skala measured.

## 4. Measured-vs-estimated terhadap timeline current

Budget merujuk slot `docs/ops/migration-window-minute-by-minute.md` sebelum recalibration. “Realistic 3k” adalah ukuran paling relevan yang tersedia, bukan target produksi.

| Window/fase | Budget current | Measured realistic 3k | Positive fixture | Delta budget vs realistic | Verdict measured |
|---|---:|---:|---:|---:|---|
| T+10–T+16 EM-6 evidence+migrate | 6m00.000s | 2m07.735s | 2m04.978s | 3m52.265s lebih cepat | **lebih cepat**; hanya 35,5% budget |
| T+16–T+22 EM-7 evidence+migrate | 6m00.000s | 2m09.796s | 2m04.906s | 3m50.204s lebih cepat | **lebih cepat**; 36,1% budget |
| T+22–T+28 EM-8 evidence+migrate | 6m00.000s | 2m06.983s | 2m05.059s | 3m53.017s lebih cepat | **lebih cepat**; 35,3% budget |
| T+28–T+29 EM-9 control DDL | 1m00.000s | 0m00.480s | 0m00.415s | 59.520s lebih cepat | **jauh lebih cepat**; correctness gate, bukan bottleneck |
| T+29–T+37 EM-9 evidence+activation | 8m00.000s | 2m25.864s | 2m23.327s | 5m34.136s lebih cepat | **lebih cepat**, tetapi evidence EM-9 termasuk lane lambat karena drill |
| T+37–T+38 EM-10 control DDL | 1m00.000s | 0m00.539s | 0m00.473s | 59.461s lebih cepat | **jauh lebih cepat**; correctness gate, bukan bottleneck |
| T+38–T+46 EM-10 evidence+retirement | 8m00.000s | 2m31.493s | 2m24.468s | 5m28.507s lebih cepat | **lebih cepat**, tetapi evidence EM-10 paling lambat |
| T+10–T+68 seluruh chain allocation | 58m00.000s | 11m31.963s wall realistic | 11m03.887s positive wall; dryrun final 10m58.241s | 46m28.037s headroom vs realistic | **measured scale jauh lebih cepat**, tetapi ini reserve bukan license kompresi |
| T+74–T+78 backup final lalu smoke POS | 4m00.000s | realistic backup total 1.389s; smoke duration tidak tercatat di realistic evidence | dryrun final backup+smoke 4.353s | sekitar 3m55s lebih cepat pada fixture | **lebih cepat pada fixture**; produksi besar dapat lebih lama |
| T+00–T+03 Gate 0 | 3m00.000s | — | dryrun final 0.905s | sekitar 2m59s lebih cepat | **lebih cepat**, tetapi hanya command surface; human log tidak terukur |
| T+03–T+06 readiness inventory/input subset | 3m00.000s | — | dryrun final steps 07+08+09 total 2.786s | sekitar 2m57s lebih cepat | **lebih cepat**, tetapi owner/custody/fisik tidak terukur |
| T+06–T+10 preflight command subset | 4m00.000s | — | dryrun final 2.829s | sekitar 3m57s lebih cepat | **lebih cepat**, tetapi stop-writer operasional tidak terukur |

Kesimpulan measured-vs-estimated:

- Semua lane migration **lebih cepat** dari slot operator pada measured scale.
- Tidak ada step mutation/control yang menjadi bottleneck duration; bottleneck arsitektural adalah quiet-observation floor 5 × 120 detik.
- EM-9/EM-10 evidence **lebih lambat** dari EM-6/7/8 karena drill bundle: EM-9 realistic 144.617s dan EM-10 realistic 149.433s versus EM-6/7/8 realistic 125.282–126.336s.
- Final backup + smoke sangat cepat pada fixture, tetapi waktu backup/restore file adalah byte/IO-sensitive dan tidak boleh diextrapolasi sebagai janji untuk database produksi besar.

## 5. Slack tersembunyi

Jika chain dimulai tepat T+10:

| Basis measured | Perkiraan chain selesai | Lebih awal vs planned active end T+46 | Headroom sampai hard gate T+68 |
|---|---:|---:|---:|
| dry-run r3 final aggregate 10m58.241s | T+20m58.241s | 25m01.759s | **47m01.759s** |
| positive fixture wall 11m03.887s | T+21m03.887s | 24m56.113s | **46m56.113s** |
| realistic 3k wall 11m31.963s | T+21m31.963s | 24m28.037s | **46m28.037s** |

Slack ini “tersembunyi” karena timeline lama menunggu sampai T+46/T+68 sebelum post-verification. Recalibration yang aman:

1. Operator boleh **maju lebih awal** ke closeout/post-verification bila chain lengkap dan semua gate pass; T+68 adalah latest hard gate, bukan waktu tunggu wajib.
2. Slack measured-scale harus tetap diperlakukan sebagai reserve untuk quiet-observation retry, writer yang ternyata masih aktif, artifact/drill invalid sebelum acceptance, ukuran database produksi, IO backup/restore, dan troubleshooting.
3. Slack tidak boleh dipakai untuk memulai mutation baru sembarangan, mengedit artifact, menjalankan retry di luar lane sah, atau memadatkan quiet floor.
4. Lima floor observasi 10 menit tidak dapat dikompresi; measured slack hanya ada di sekitar floor, bukan di dalam floor.

## 6. Recalibration extrapolasi 100k sale — estimasi lama superseded

Timeline lama memakai extrapolasi r2: quiet floor 10m + overhead evidence 24,543m + migration/control/activation 4,423m = **38,965m**, contingency 1,5× = **58,448m**. Angka ini tidak boleh lagi disebut envelope maksimum chain karena input r2 adalah chain parsial/gagal:

- r2 hanya memiliki empat evidence yang completed plus `evidence-em10` yang FAIL;
- r2 tidak memasukkan overhead successful `evidence-em10` dalam bentuk final;
- r2 tidak memasukkan `em10-retire` sama sekali;
- karena itu r2 under-count untuk full successful chain.

Recalculation memakai full successful realistic r3 dengan metode conservative yang sama (semua variable non-quiet di-scale linear `100000/3000 = 33,333333`):

| Komponen strict-linear r3 | Menit |
|---|---:|
| quiet floor evidence | 10,000m |
| overhead evidence non-quiet scaled | 39,525m |
| migration/control/retire scaled | 6,526m |
| **subtotal chain sebelum closeout** | **56,050m** |
| **dengan contingency 1,5×** | **84,075m** |

Konsekuensi timing bila chain start T+10 dan hard gate tetap T+68:

- strict-linear baseline selesai sekitar **T+66,050**; hanya ada ±1,95 menit margin, sebelum post-verification;
- strict-linear contingency selesai sekitar **T+94,075**; tidak muat dalam hard gate T+68 maupun window 90 menit;
- latest start untuk strict-linear baseline adalah **T+11,950**;
- latest start untuk strict-linear contingency adalah **T-16,075**, artinya contingency itu mustahil dimuat dalam desain T+10–T+68.

Ada sensitivity alternatif dua titik yang memperlakukan variable fixture kecil sebagai constant dan hanya men-scale delta realistic 3k. Model itu menghasilkan baseline ±21,763m dan contingency ±32,644m. Namun model ini **low confidence** karena hanya dua titik data, fixture kecil tidak memisahkan constant versus scale-sensitive work secara langsung, dan provenance schema realistic/positive berbeda. Ia tidak boleh dipakai untuk membuktikan window aman.

Keputusan recalibration yang jujur:

1. Angka r2 `38,965m/58,448m` **superseded**.
2. Untuk owner target mendekati 100k sale, window 90 menit **tidak evidence-backed** tanpa rehearsal production-scale atau measurement tambahan yang memisahkan constant overhead dari scale-sensitive work.
3. Sebelum owner mengunci window, production-like rehearsal pada dataset mendekati skala nyata dan hardware kelas produksi harus mengukur ulang chain, backup final, smoke, dan restore path. Bila owner tetap memakai 90 menit tanpa measurement itu, risk acceptance harus tertulis eksplisit dan abort/incident criteria tidak boleh dilonggarkan.

## 7. Checkpoint go/no-go yang time-critical

| Checkpoint | Time-critical? | Alasan recalibrated |
|---|---|---|
| C0 T+00 implementation identity/owner readiness | **Ya, tetapi pre-window dominated** | Salah checkout atau keputusan owner hilang = batalkan sebelum mutation. Duration command kecil; latency manusia dominan. |
| C1 T+10 quiet freeze/preflight | **Paling time-critical** | Delay start chain langsung memakan envelope T+10–T+68. Strict-linear baseline hanya memberi latest start T+11,950. Writer aktif harus diselesaikan sebelum evidence; jangan “kejar sambil jalan”. |
| C2 setelah migration step | **Correctness-critical, bukan duration-critical** | Mutation/control measured sub-detik sampai ±3,5 detik pada realistic 3k. Kegagalan satu step tetap STOP karena state/hash/predecessor invalid, bukan karena duration. |
| C3 sebelum activation/retirement | **Correctness-critical dengan late-chain timing risk** | EM-9/EM-10 evidence adalah lane evidence paling lambat karena drill. Failure di sini terjadi setelah beberapa menit chain dan retry memakan hard-gate reserve. |
| C4 T+68 chain completion | **Absolute hard gate** | Jika chain belum lengkap, STOP forward progress. Strict-linear contingency tidak muat sama sekali; measured-scale slack tidak menjamin production scale. |
| Final protected backup sebelum smoke | **Dependency-critical dan time-critical** | Run pertama r3 membuktikan chain PASS tetapi smoke FAIL bila backup schema-905 final belum ada. Jangan ubah ordering. |
| C5 sebelum reopen | **Ya** | Startup, smoke, backup final, dan custody harus PASS. Failure di sini menahan traffic meskipun chain sudah selesai. |
| Owner decision T+82–T+86 | **Human-latency critical** | Keputusan owner yang terlambat dapat menghabiskan window meskipun software selesai lebih awal. Owner/approver harus tersedia. |
| T+90 closeout/incident handoff | **Absolute** | Setelah window berakhir, defect/failure masuk incident lane normal; tidak ada improvisasi rollback dalam log window. |

## 8. Restore/backup timing yang harus diperbarui di dokumen window

Evidence realistic r3 memberi angka lebih baru dibanding r2:

| Area | realistic r3 measured | Batas |
|---|---:|---|
| final protected backup create | 303,343 ms | fixture/schema-24 11,17 MB snapshot |
| final protected backup verify | 42,944 ms | fixture |
| final protected backup total | 1.388,588 ms | termasuk packaging/inventory overhead harness |
| protected backup pre-window create | 209,343 ms | pre-window protected backup path |
| pre-window verify | 45,385 ms | pre-window |
| incident authenticity verification | 46,751 ms | bagian RTO |
| decrypt + write restored SQLite | 46,303 ms | bagian RTO |
| runtime startup | 33,586 ms | bagian RTO |
| operational smoke | 229,735 ms | bagian RTO |
| first operational sale write | 29,574 ms | bagian RTO |
| **protected restore incident RTO** | **408,218 ms** | measured lower-scale RTO, bukan janji produksi 100k |
| rollback control drill | 1.346,579 ms | restore-only drill; bukan continuity replay/merge production |

Angka ini menggantikan referensi lama protected restore RTO r2 `306,767 ms` sebagai lower-scale reference terbaru, tetapi tetap tidak mengubah kesimpulan utama: rollback restore-only tidak dijamin selesai dalam sisa window karena continuity replay/merge belum diukur untuk counter yang tetap beroperasi.

## 9. Rekomendasi operasional untuk dokumen window

1. Pertahankan quiet floor dan hard gates; jangan kompres berdasarkan fixture.
2. Ubah interpretasi T+68 dari “tunggu sampai menit itu” menjadi **latest hard gate**: operator boleh maju lebih awal bila chain lengkap dan gate pass.
3. Tandai extrapolasi r2 superseded; jangan lagi menyebut 58,448m sebagai envelope maksimum.
4. Tambahkan syarat production-scale timing evidence untuk owner target 100k sale, atau owner accepted-risk eksplisit bahwa 90 menit belum terbukti.
5. Perlakukan slack measured-scale sebagai reserve retry/incident, bukan waktu kosong.
6. Jangan gunakan `12-power-loss-prepare` 120 detik sebagai duration drill; itu artefak harness.
7. Jangan mengubah implementation surface untuk timing gap ini. Gap yang perlu implementation nanti, misalnya per-step timing internal chain dalam harness, cukup didokumentasikan.
