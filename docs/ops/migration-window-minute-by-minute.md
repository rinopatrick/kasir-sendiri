# Rencana Menit-per-Menit Window Migrasi Produksi Exact-Money 90 Menit

> **STATUS: superseded / pending-r2-program untuk migration produksi monolitik.** Evidence scaling baru di `docs/reviews/migration-scaling-curve-2026-12.md` membuktikan chain EM-6..EM-10 saat ini **tidak memiliki completion finite** pada skala produksi: EM-6 gagal deterministic `RangeError: Invalid string length` pada fixture 100k/250k sales dan heap-OOM/exit 134 pada 500k. Produksi owner sekitar 2,9 juta sales. Bahkan lower-bound evidence-only sekitar 81–84 menit sudah melampaui budget chain monolitik T+10→T+68 yang hanya 58 menit. Dokumen ini tidak boleh dipakai untuk menjadwalkan atau menjalankan window migration produksi monolitik. Konten dipertahankan sebagai evidence historis/referensi kontrol; keputusan arsitektur pengganti menunggu program-r2, dengan `docs/ops/archive-cutoff-migration-design-2026-12.md` sebagai desain kontingensi yang belum GO.

**Status lama: rencana eksekusi operator; sekarang superseded / pending-r2-program.** Dokumen ini menurunkan `docs/ops/exact-money-production-migration-runbook.md` menjadi jadwal menit-per-menit untuk satu maintenance window 90 menit monolitik. Runbook induk tetap sumber historis command, binding artifact, dan gate frozen HEAD. Jika ada konflik, scaling blocker terbaru menang: rencana ini tidak boleh dipakai untuk produksi.

**Baseline implementasi:** `762dc179d635e6ecc0c2acaf81738f74b40e02c6` atau descendant documentation-only dengan diff kosong pada `src/`, `scripts/`, `package.json`, dan `package-lock.json`, diverifikasi sesuai runbook bagian 1. Satu perbedaan implementation surface membuat rencana ini invalid.

**Recalibration timing 2026-12-17:** dokumen ini sudah dikalibrasi ulang terhadap dry-run runbook r3 dan positive/realistic chain evidence. Analisis lengkap ada di `ops/migration-timing-analysis-2026-12/README.md`; extraction machine-readable ada di `ops/migration-timing-analysis-2026-12/measurements.json`. Dua konsekuensi utama: extrapolasi r2 `38,965m/58,448m` **superseded** karena berasal dari chain parsial/gagal, dan window 90 menit **tidak evidence-backed** untuk owner target mendekati 100k sale tanpa rehearsal production-scale atau accepted-risk eksplisit.

## 1. Evidence duration yang dipakai

Angka measured di bawah adalah evidence rehearsal, bukan SLA produksi. Dataset rehearsal: 400 item, 3.000 sale, 16.293 journal lines. Extrapolasi owner memakai 100.000 sale sebagai sensitivity analysis, bukan prediksi; strict-linear sengaja konservatif dan karena itu dipakai untuk menguji apakah window masih punya margin.

| Evidence | Angka terdokumentasi | Cara rencana ini memakainya |
|---|---:|---|
| `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json`, dirangkum di runbook bagian 5.1 | total chain PASS `691.963,436 ms` ±11m32s; step total `682.890,457 ms`; evidence `671.144,231 ms`; migration/control/retire `11.746,226 ms` | baseline end-to-end measured terbaik pada 3.000 sale; provenance dataset schema-24, bukan production-scale proof |
| runbook bagian 5.1 | quiet-observation floor lima evidence `600.000 ms` = **10 menit** | floor yang tidak boleh dikompresi, di-retry parsial, atau dihapus dari jadwal |
| `ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-final-evidence.json` + first-run evidence | literal 12-step chain final `658.241 ms` = **10m58.241s**; first-run replication `664.502 ms` = **11m04.502s**; beda replikasi `6.261 ms` / 0,942% | membuktikan runbook amended executable end-to-end dan aggregate chain konsisten dengan positive-chain; dry-run harness tidak menyimpan per-step duration internal |
| positive-chain frozen HEAD di runbook bagian 2 | per evidence fixture: EM-6 124,535s; EM-7 124,477s; EM-8 124,518s; EM-9 142,800s; EM-10 143,934s; seluruh mutation/control/activate/retire di bawah 1s per step pada fixture; wall-clock total `663.887 ms` | per-step reference frozen HEAD; membuktikan floor ±120s per evidence dan overhead drill EM-9/EM-10; tidak dipakai sebagai janji waktu produksi |
| realistic rehearsal r3 per-step | EM-6 lane 2m07.735s; EM-7 lane 2m09.796s; EM-8 lane 2m06.983s; EM-9 evidence+activation 2m25.864s; EM-10 evidence+retirement 2m31.493s; control DDL masing-masing <0,6s | measured-vs-estimated per lane pada dataset 3k; EM-9/EM-10 adalah evidence lanes paling lambat karena drill bundle |
| strict-linear sensitivity dari realistic r3 | quiet floor 10m + overhead evidence non-quiet scaled 39,525m + migration/control/retire scaled 6,526m = **56,050m**; contingency 1,5x = **84,075m** | upper-bound sensitivity untuk 100k sale, bukan prediksi; menunjukkan desain T+10–T+68 tidak punya ruang untuk contingency strict-linear dan window 90m tidak evidence-backed untuk 100k sale |
| `docs/reviews/em10-migration-rehearsal-r2-2026-12.md` bagian 6 | extrapolasi lama **38,965m** / contingency **58,448m** | **superseded; jangan dipakai sebagai envelope maksimum** karena dihitung dari chain r2 parsial/gagal sebelum successful EM-10 evidence dan `em10-retire` |
| `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json` protected restore | protected restore incident RTO `408.218 ms`; create protected backup pre-window `209.343 ms`; pre-window verify `45.385 ms`; incident verify `46.751 ms`; decrypt/write `46.303 ms`; startup `33.586 ms`; operational smoke `229.735 ms`; first sale write `29.574 ms` | lower-scale restore/backup reference terbaru pada database ±11MB; produksi lebih besar dapat lebih lama |
| `docs/reviews/restore-drill-validation-2026-12.md` | owner drill wall-clock `3.214,171 ms`; controlled create protected backup `141.335 ms`; verify `38.449 ms`; protected restore drill `96.593 ms`; boot server `1.153,202 ms`; smoke POS per aksi 9–60ms pada fixture kecil | membuktikan drill/restore executable; tidak dianggap RTO produksi |
| realistic rehearsal r3 rollback probe | control rollback drill `1.346,579 ms`; policy restore-only, semantic equality true, reverse SQL absent | membuktikan tidak ada reverse SQL rollback; bukan batas waktu incident produksi |

**Aturan durasi:** floor quiet-writer adalah satu-satunya floor arsitektural yang pasti. Slot menit lain adalah budget operator/conservative control structure, bukan measurement. Dry-run r3 mengukur command wall-clock pada fixture synthetic kecil; realistic rehearsal mengukur dataset 3.000 sale tetapi tetap bukan produksi 100k. Jadwal sengaja menyediakan ruang untuk inventory writer, input EM-8, drill, backup final, smoke POS, scale/IO produksi, dan troubleshooting karena runbook bagian 5.1 menyatakan hal-hal itu belum termasuk baseline chain.

### 1.1 Measured-vs-estimated hasil recalibration r3

Budget adalah slot timeline di bagian 4. Realistic 3k adalah measurement paling relevan yang tersedia, bukan SLA produksi. Positive fixture/dry-run membuktikan reproducibility pada frozen implementation tetapi memakai dataset jauh lebih kecil.

| Window/fase | Budget current | Measured realistic 3k | Positive/dry-run corroboration | Delta vs budget | Interpretasi |
|---|---:|---:|---:|---:|---|
| T+10–T+16 EM-6 evidence+migrate | 6m00.000s | 2m07.735s | positive 2m04.978s | 3m52.265s lebih cepat | lebih cepat; 35,5% budget |
| T+16–T+22 EM-7 evidence+migrate | 6m00.000s | 2m09.796s | positive 2m04.906s | 3m50.204s lebih cepat | lebih cepat; 36,1% budget |
| T+22–T+28 EM-8 evidence+migrate | 6m00.000s | 2m06.983s | positive 2m05.059s | 3m53.017s lebih cepat | lebih cepat; 35,3% budget |
| T+28–T+29 EM-9 control DDL | 1m00.000s | 0m00.480s | positive 0m00.415s | 59.520s lebih cepat | correctness gate, bukan bottleneck duration |
| T+29–T+37 EM-9 evidence+activation | 8m00.000s | 2m25.864s | positive 2m23.327s | 5m34.136s lebih cepat | lebih cepat, tetapi EM-9 evidence termasuk lane lambat karena drill bundle |
| T+37–T+38 EM-10 control DDL | 1m00.000s | 0m00.539s | positive 0m00.473s | 59.461s lebih cepat | correctness gate, bukan bottleneck duration |
| T+38–T+46 EM-10 evidence+retirement | 8m00.000s | 2m31.493s | positive 2m24.468s | 5m28.507s lebih cepat | lebih cepat, tetapi EM-10 evidence adalah evidence paling lambat |
| T+10–T+68 seluruh chain allocation | 58m00.000s | 11m31.963s wall | dry-run r3 final 10m58.241s; first-run 11m04.502s; positive 11m03.887s | 46m28.037s headroom vs realistic | measured scale jauh lebih cepat; slack adalah reserve, bukan license kompresi |
| T+74–T+78 backup final lalu smoke POS | 4m00.000s | realistic final backup total 1.389s; smoke duration tidak tercatat | dry-run final backup+smoke 4.353s | sekitar 3m55s lebih cepat pada fixture | lebih cepat pada fixture; produksi besar/IO nyata dapat lebih lama |
| T+00–T+03 Gate 0 command subset | 3m00.000s | — | dry-run final 0.905s; first-run 1.039s | sekitar 2m59s lebih cepat | command cepat; human logging/owner decision tidak terukur |
| T+03–T+06 readiness inventory/input subset | 3m00.000s | — | dry-run final steps 07+08+09 total 2.786s | sekitar 2m57s lebih cepat | subset saja; custody/fisik/owner readiness tetap human gate |
| T+06–T+10 preflight command subset | 4m00.000s | — | dry-run final 2.829s; first-run 3.201s | sekitar 3m57s lebih cepat | command cepat; stop-writer operasional tidak terukur |

### 1.2 Slack tersembunyi dan maknanya

Jika chain dimulai tepat T+10, measured completion adalah:

| Basis measured | Perkiraan chain selesai | Lebih awal vs planned active end T+46 | Headroom sampai hard gate T+68 |
|---|---:|---:|---:|
| dry-run r3 final aggregate 10m58.241s | T+20m58.241s | 25m01.759s | **47m01.759s** |
| positive fixture wall 11m03.887s | T+21m03.887s | 24m56.113s | **46m56.113s** |
| realistic 3k wall 11m31.963s | T+21m31.963s | 24m28.037s | **46m28.037s** |

Slack ini nyata pada measured scale, tetapi **bukan waktu kosong**. Ia adalah reserve untuk quiet-observation retry, writer yang ternyata masih aktif, artifact/drill invalid sebelum acceptance, database produksi yang lebih besar, IO backup/restore, dan troubleshooting. Operator boleh maju lebih awal ke closeout/post-verification bila chain lengkap dan semua gate pass; T+68 adalah latest hard gate, bukan waktu tunggu wajib. Lima floor observasi 10 menit tetap tidak dapat dikompresi.

## 2. Owner gates canonical R4 yang harus sudah tertulis

Window tidak boleh dibuka. Dokumen ini lifecycle R1 `SUPERSEDED`/`HISTORICAL-EVIDENCE` untuk chain monolitik, dan pada R4 owner approval migration tidak lagi diratifikasi sebagai enam keputusan legacy `OP-D1..OP-D6` yang VOID. Routing canonical adalah worksheet/register `docs/reviews/owner-packet-r4-2026-12.md` `owner-decision-register-r1` (core XG-01..XG-28 plus supplemental rows); packet penjelas `docs/ops/owner-decision-packet-2026-12.md` hanya memetakan legacy OP-D1–OP-D6 ke dua layer migration/non-migration. Tabel di bawah adalah pemetaan historis, bukan formulir isian.

| Decision | Isi yang harus ada sebelum T+00 | Dampak pada jadwal |
|---|---|---|
| OP-D1 trust boundary (legacy) | canonical: XG-25 untuk migration signing/trust evidence; residue host-risk harian bukan migration gate terpisah | tanpa XG-25/evidence custody yang sah, Gate 1/7/10 STOP |
| OP-D2 window timing (legacy) | canonical: XG-18 untuk cutoff/budget, XG-27 untuk rehearsal production-copy PASS, XG-28 untuk final GO/cutover | `$WindowStartedAt`/`$WindowEndsAt` tidak boleh diisi dari template 90m monolitik ini; evidence tidak reusable di luar window yang sah |
| OP-D3 signing-key custody (legacy) | canonical: XG-25 untuk production signing/custody migration; backup-key custody rutin tetap non-migration operational control | key/fingerprint harus dibuktikan dari custody independent; tidak boleh improvisasi saat evidence berjalan |
| OPR-D4-WHATSAPP reminder (legacy) | bukan gate migration XG; bila masih relevan hanya keputusan produk/operasional non-migration | tidak boleh menahan atau membuka window migration |
| OPR-D5-POS-DRAFT residual (legacy) | bukan gate migration XG; bila masih relevan hanya keputusan produk/security non-migration | tidak boleh dipakai sebagai accepted-risk migration |
| OP-D6/OPR-D6-USB-ROUTINE USB/hardware/power drill (legacy) | bagian migration evidence/backup/rehearsal masuk XG-17/XG-23/XG-27; rotasi/drill rutin sisanya non-migration | evidence fisik migration harus mengikuti artifact/rehearsal gate XG, bukan checklist legacy saja; power drill tidak boleh dipalsukan software |

## 3. Prasyarat sebelum T+00 — tidak memakan window

Semua item ini wajib selesai sebelum menit nol. Jika belum selesai, window dibatalkan, bukan “dikejar sambil jalan”.

1. Checkout diverifikasi terhadap baseline dan diff implementation surface kosong.
2. `npm ci`, `npm run verify`, probe adversarial round15-final, dan test custody sesuai runbook bagian 4 sudah pass pada mesin migration yang sama.
3. Variabel PowerShell runbook bagian 6.1 sudah benar; artifact root EM-6/7/8/9/10 berbeda dan kosong; input EM-8 `PolicyMappingFile` serta `ApprovalTransitionFile` parse-check pass.
4. Adapter drill Appendix A tersimpan persis sebagai `$DrillAdapter`; command drill tidak diubah.
5. Signing key diprovision/register/rotate melalui `docs/runbooks/backup-key-custody.md`; private key hanya di media owner; fingerprint dibaca ulang dari custody/catalog independent.
6. Backup protected pre-window ada, coherent, dan verified; USB rotation serta recovery copies sesuai kontrol OPR-D6-USB-ROUTINE dan evidence XG-17/XG-23/XG-27 yang relevan selesai.
7. Hardware restore drill dan power-loss physical evidence owner lengkap.
8. Toko dinyatakan tutup; POS server, sync, restore job, backup writer, dan semua SQLite writer lain siap dihentikan.
9. Owner/approver/witness hadir atau tersedia pada channel keputusan yang disepakati; actor owner, session, dan device aktif.
10. **Superseded:** untuk chain monolitik current tidak ada production-scale timing evidence atau accepted-risk yang dapat melengkapi keputusan window XG-18/XG-27/XG-28. EM-6 gagal deterministic/fatal jauh di bawah produksi ±2,9 juta sales; keputusan window canonical XG-18/XG-27/XG-28 harus menunggu arsitektur program-r2.
11. Log hari-H di bagian 8 sudah disiapkan dengan nama operator, approver, witness, window ID, timezone UTC, dan baseline hash.

## 4. Timeline menit-per-menit 90 menit

> **Boundary scaling:** seluruh timeline T+00→T+90 di bawah adalah template historis chain monolitik. Budget T+10→T+68 sudah tidak valid pada skala produksi karena evidence floor saja 81–84 menit dan EM-6 tidak complete. Jangan mengisi atau mengeksekusi tabel ini sebagai window nyata sebelum program-r2 menghasilkan desain dan validasi baru.

`T+00` adalah waktu mulai window UTC yang ditandatangani owner. “Target” adalah budget operator; “hard gate” adalah keputusan wajib. Setelah recalibration r3, menit pada tabel dibaca sebagai **latest control checkpoints**, bukan waktu tunggu wajib: bila satu lane selesai lebih awal dan gate-nya PASS, operator boleh melanjutkan fase berikutnya lebih awal dengan tetap mencatat actual start/end. T+68 tetap latest hard gate untuk chain completion; slack measured-scale tidak boleh dipakai untuk retry liar, patch artifact, atau kompresi quiet floor.

| Waktu | Fase dan aksi operator | Bukti minimum | GO/NO-GO exact |
|---|---|---|---|
| T+00–T+03 | **Gate 0 implementation identity.** Verifikasi baseline/diff implementation surface; catat hostname, operator, actor, window ID, artifact roots. | output command baseline; log identitas lengkap | GO hanya bila command bagian 1 runbook pass. NO-GO: batalkan window; belum ada mutation, tidak ada restore. |
| T+03–T+06 | **Gate 1/2/3/4/10 readiness confirmation.** Pada template historis ini, konfirmasi owner approval canonical XG-01..XG-28 yang berlaku, custody key/fingerprint independent, USB/recovery copies, hardware/power evidence, software verification masih berlaku. | reference owner decision XG; fingerprint source; evidence drill/hardware; witness | GO hanya bila semua ada. NO-GO: abort pre-mutation; cabut private key dari mesin; jadwalkan window baru bila perlu. |
| T+06–T+10 | **Gate 5 quiet freeze.** Hentikan POS/backup/restore/sync/CLI writer lain; inventory writer; jalankan preflight resmi. Jangan mulai observasi evidence sebelum writer benar-benar berhenti. | `preflight-report.json` `HASIL AKHIR: PASS`; writer inventory zero remaining | GO untuk mutation hanya bila preflight exit 0, zero writer, backup valid/tidak basi, disk cukup, artifact lama tidak ada, adapter/input EM-8 valid. NO-GO: abort pre-mutation; jangan generate evidence. |
| T+10–T+16 | **EM-6 lane.** Generate evidence EM-6 pada schema 25 lalu `em6-migrate`; simpan CLI output immutable dan report hash. | evidence EM-6 pass; report hash SHA-256 lowercase; schema 901; exit 0 | GO bila evidence fresh di window, quiet >=120s, artifact/signature/hash valid, migration exit 0, FK/integrity clean, rejected rows zero. NO-GO apa pun: STOP; lihat matriks rollback fase B. |
| T+16–T+22 | **EM-7 lane.** Evidence EM-7 pada schema 901 lalu `em7-migrate` dengan predecessor hash EM-6. | schema 902; predecessor binding benar; artifact EM-7 fresh | Kriteria sama. Hash predecessor harus berasal dari output run ini, bukan copy manual/dokumen. |
| T+22–T+28 | **EM-8 lane.** Evidence EM-8 pada schema 902 lalu `em8-migrate` dengan predecessor EM-7, mapping file, transition file. | schema 903; rejected rows zero; input EM-8 binding benar | Kriteria sama. Mapping/transition invalid atau rejected rows >0 = STOP. |
| T+28–T+29 | **EM-9 control DDL.** Jalankan `em9-control-ddl` memakai artifact EM-8 dan actor owner. | schema 904 dormant; exit 0 | GO hanya bila artifact predecessor EM-8 valid dan schema tepat 904 dormant. NO-GO: jangan evidence/activation; rollback restore-only. |
| T+29–T+37 | **EM-9 evidence + activation.** Evidence EM-9 dengan drill bundle asli lalu `em9-activate`. | drill restore/power/continuity/rollback pass; continuity replay proof v1 lengkap; activation hash valid | GO bila proof current, journal hash chain valid, semantic equality/double-count prevention pass, activation exit 0. NO-GO: STOP, jangan patch proof atau artifact. |
| T+37–T+38 | **EM-10 control DDL.** Jalankan `em10-control-ddl` memakai artifact EM-9 activation evidence. | schema 905 dormant; exit 0 | GO hanya bila predecessor activation binding cocok. NO-GO: jangan retire; rollback restore-only. |
| T+38–T+46 | **EM-10 evidence + retirement.** Evidence EM-10 dengan drill bundle lalu `em10-retire`. | schema 905; retirement marker `retired`; final report hash valid | GO bila evidence fresh, drill pass, retirement exit 0, exact-only shape terlihat. NO-GO: STOP; state dormant/intermediate bukan operasional. |
| T+46–T+56 | **Buffer pertama / closeout chain.** Validasi ulang report chain, hash predecessor, artifact manifest/audit anchor, integrity/FK, dan log CLI. Bila chain sudah lengkap lebih awal, closeout ini boleh dimulai lebih awal. Bila ada slippage produksi, lanjutkan lane yang sah tanpa mengubah urutan. | checklist artifact/hash/integrity lengkap | Ini bukan waktu kosong yang boleh dihapus. GO hanya bila semua step 12/12 dalam run ini pass. Bila satu gate evidence gagal sebelum artifact accepted, regenerasi hanya melalui lane sah; tidak ada edit artifact. |
| T+56–T+68 | **Buffer kedua / rehearsal ulang terbatas.** Cadangan untuk quiet-observation yang harus diulang, writer masih terdeteksi lalu dibuktikan berhenti, drill artifact invalid sebelum acceptance, atau slippage dataset. Tidak boleh memulai mutation baru setelah T+60 kecuali chain masih berada dalam satu lane yang sudah sah dan operator yakin selesai sebelum T+68. Bila buffer tidak dipakai karena chain sudah PASS, operator tidak menunggu sampai T+68; lanjutkan post-verification. | alasan pemakaian buffer, waktu mulai/selesai retry, evidence retry yang sah | hard checkpoint T+68: bila chain belum selesai, STOP forward progress. Window berubah menjadi incident/rollback atau closeout; jangan mengejar retirement di sisa menit. |
| T+68 | **Gate 8 chain completion hard gate.** Operator menyatakan chain lengkap atau tidak lengkap. Evaluasi boleh dilakukan lebih awal bila chain sudah selesai; T+68 adalah batas terakhir, bukan earliest start. | status 12 step dan hash final | GO hanya bila schema 905, marker retired, report final valid, FK/integrity clean. NO-GO: rollback/incident lane; toko tetap tutup. |
| T+68–T+74 | **Post-migration verification.** Verifikasi schema final, retirement marker, shape exact-only, tidak ada staging/projection legacy yang seharusnya retired, integrity/FK, startup aplikasi production. Boleh mulai lebih awal setelah Gate 8 PASS. | output query/check dan boot log | GO hanya bila semua item runbook bagian 11 pass. Bila boot fail-closed, itu perlindungan benar; jangan bypass. |
| T+74–T+78 | **Backup final lalu smoke POS.** Buat dan verify protected backup final terlebih dahulu, baru jalankan `post-migration-smoke.cmd`; ordering ini wajib karena smoke memeriksa backup final schema 905. | backup final verified; smoke report `HASIL AKHIR: PASS` | GO hanya bila backup final valid dan smoke exit 0. Backup/smoke FAIL = traffic POS tetap tertutup. |
| T+78–T+82 | **Custody closeout.** Archive CLI output, migration reports, audit export, smoke report, backup metadata; lepas private signing key dari mesin; amankan artifact ke custody yang disepakati. | manifest artifact final; witness custody; key removed confirmation | GO hanya bila tidak ada secret/private key di artifact/log/chat dan fingerprint/anchor custody valid. |
| T+82–T+86 | **Gate 9 owner reopen decision.** Owner memutuskan buka traffic atau tetap tutup. | owner decision reopen/tidak, waktu, approver | GO buka hanya bila Gate 5–10 runtime semua PASS. Satu FAIL = tetap tutup dan incident lane. |
| T+86–T+90 | **Controlled reopen dan closeout.** Buka traffic terbatas; observasi transaction pertama; tutup log window. Jika rollback/incident sedang berjalan, jangan buka traffic; gunakan waktu ini untuk handoff incident resmi. | first operational transaction atau incident handoff; log lengkap ditandatangani | Window berakhir T+90. Keberhasilan migration tidak diklaim sebelum post-migration evidence dan owner signoff lengkap. |

## 5. Checkpoint go/no-go ringkas

| Checkpoint | GO exact | NO-GO exact |
|---|---|---|
| C0 T+00 | baseline/diff valid; owner gates XG canonical yang berlaku tertulis; owner/witness siap | checkout salah, surface berubah, keputusan owner hilang |
| C1 T+10 | preflight PASS; writer zero; backup pre-window valid; key/fingerprint custody valid | writer aktif, artifact root kotor, backup invalid/basi, key/fingerprint tidak independent |
| C2 setelah setiap migration step | exit 0; schema exact; report pass/active sesuai; predecessor hash benar; rejected rows zero; integrity/FK clean | error apa pun, report fail, invariant violation, artifact hash/signature/binding mismatch |
| C3 sebelum activation/retirement | drill bundle asli pass; continuity proof current dan lengkap; owner/installation/window binding valid | proof lama/attestation-only, drill hilang/fail, artifact beda slice/window/owner/installation/process |
| C4 T+68 | 12/12 chain pass; schema 905; EM-10 retired | chain belum lengkap atau satu step gagal |
| C5 sebelum reopen | startup production pass; smoke POS PASS; final protected backup dibuat+verified sebelum smoke; artifact custody lengkap | boot/smoke/backup/custody apa pun FAIL |

### 5.1 Checkpoint yang time-critical setelah recalibration

| Checkpoint | Kelas timing | Alasan |
|---|---|---|
| C1 T+10 quiet freeze/preflight | **paling time-critical** | Delay start chain langsung memakan envelope T+10–T+68. Strict-linear sensitivity dari realistic r3 memberi latest start baseline hanya ±T+11,950; model contingency-nya tidak muat sama sekali. Writer aktif harus diselesaikan sebelum evidence; jangan mengejar sambil jalan. |
| C2 setelah migration step | correctness-critical, bukan duration-critical | Mutation/control measured sub-detik sampai ±3,5 detik pada realistic 3k. Failure satu step tetap STOP karena state/hash/predecessor invalid, bukan karena duration. |
| C3 sebelum activation/retirement | correctness-critical dengan late-chain timing risk | EM-9/EM-10 evidence adalah lane paling lambat karena drill bundle. Failure di sini terjadi setelah beberapa menit chain dan retry memakan hard-gate reserve. |
| C4 T+68 chain completion | **absolute hard gate** | Chain belum lengkap = STOP forward progress. Strict-linear baseline yang start T+10 selesai ±T+66,050; strict-linear contingency selesai ±T+94,075 sehingga tidak dapat dijadikan janji dalam window 90m. |
| backup final → smoke | **dependency-critical dan time-critical** | Run pertama r3 membuktikan chain PASS tetapi smoke FAIL bila backup final schema 905 belum ada. Backup final create/verify wajib mendahului smoke. |
| C5 sebelum reopen | **release-blocking** | Startup, smoke, backup final, dan custody harus PASS. Failure di sini menahan traffic meskipun chain selesai lebih awal. |
| owner decision T+82–T+86 | human-latency critical | Keputusan owner yang terlambat dapat menghabiskan window meskipun software selesai. Owner/approver harus tersedia pada channel keputusan. |

## 6. Trigger rollback dan abort per fase

Rollback migration adalah **restore-only**. Tidak ada reverse SQL rollback; operator tidak boleh mengedit `PRAGMA user_version`, table, trigger, view, marker, artifact, hash, atau report secara manual.

| Fase | Trigger abort/rollback | Prosedur |
|---|---|---|
| A. T+00–T+10 pre-mutation | gate owner/environment/quiet/preflight FAIL; waktu tidak cukup; power/environment tidak stabil | STOP sebelum evidence/mutation. Tidak perlu restore karena belum ada mutation migration. Cabut key, dokumentasikan, buka kembali hanya atas keputusan owner atau jadwalkan ulang. |
| B. EM-6/7/8 mutation sudah dimulai | exit non-zero, report fail, schema tidak sesuai, rejected rows, writer aktif, artifact mismatch, power loss | freeze writer; jangan boot lane intermediate sebagai operasional; restore protected backup pre-window yang verified; analisis continuity/replay bila ada write di luar freeze; buat owner incident reference. |
| C. EM-9/EM-10 control DDL dormant | DDL exit non-zero, predecessor artifact invalid, schema dormant salah, actor/session/device invalid | jangan activate/retire; restore-only dari protected backup pre-window; treat dormant/intermediate DB sebagai non-operasional. |
| D. EM-9 activation atau EM-10 retirement lane | drill gagal, continuity proof tidak current/lengkap, artifact/signature/hash mismatch, activation/retirement error | STOP; restore-only. Continuity lane harus membuktikan proof `continuity_replay_merge_proof` v1, journal chain, semantic equality, double-count prevention, owner release, final integrity. Attestation lama tidak cukup. |
| E. Post-migration sebelum reopen | boot fail-closed, smoke FAIL, backup final gagal, final shape/marker/integrity invalid | traffic tetap tertutup. Bila final state invalid, restore pre-window backup. Bila final state valid tetapi backup final gagal, boleh retry backup final hanya bila penyebab jelas, masih dalam window, dan tidak mengubah database; kalau tidak yakin, incident lane. |
| F. Setelah reopen/T+90 | defect atau failure operasional ditemukan | window migration sudah ditutup; gunakan incident/backup continuity lane normal, bukan improvisasi rollback dalam log window. |

Protected restore rehearsal realistic r3 memberi lower-scale incident RTO `408.218 ms` pada database ±11MB (`incident verify 46.751 ms` + decrypt/write `46.303 ms` + startup `33.586 ms` + operational smoke `229.735 ms` + first sale write `29.574 ms`). Angka ini lebih baru daripada referensi r2 `306.767 ms`, tetapi tetap bukan janji RTO produksi: database produksi dapat lebih besar dan continuity replay/merge belum diukur untuk skenario counter tetap beroperasi. Karena itu rollback tidak dijamin selesai di dalam sisa 90 menit; konsekuensi operasionalnya adalah toko tetap tutup sampai owner incident release.

## 7. Aturan buffer rehearsal ulang

Buffer T+46–T+68 bukan license untuk mencoba ulang sembarangan. Setelah recalibration r3, buffer juga tidak boleh dianggap cukup untuk target 100k sale: strict-linear sensitivity memberi chain baseline 56,050 menit dan contingency 84,075 menit, sehingga delay start chain secara langsung menggerus hard gate. Bila chain tidak dapat mulai tepat T+10, operator harus segera menilai abort/reschedule berdasarkan measurement production-scale yang sah atau owner timing decision tertulis; jangan menganggap “masih ada buffer” tanpa hitung sisa chain.

Boleh memakai buffer hanya bila semua benar:

1. kegagalan terjadi sebelum artifact evidence lane tersebut diterima/di-commit sebagai evidence sah;
2. penyebab teridentifikasi dan dapat diperbaiki tanpa mengubah implementation surface, artifact lama, atau command produksi;
3. writer inventory diulang dan quiet observation penuh >=120 detik tetap dijalankan;
4. evidence digenerate ulang melalui packaged CLI/lane sah pada schema yang benar, bukan file lama yang dipatch;
5. sisa waktu masih cukup sampai hard gate T+68 plus post-verification minimum.

Wajib abort bila:

- mutation lane berikutnya sudah terjadi dan failure menuntut state sebelumnya;
- artifact/hash/report harus diedit agar “cocok”;
- operator tergoda menjalankan command produksi sebagai dry-run di database produksi;
- private key/fingerprint custody diragukan;
- power/hardware tidak stabil;
- chain belum selesai pada T+68.

## 8. Template log eksekusi hari-H

Copy tabel ini ke log operator sebelum window. Semua waktu UTC. Isi `planned` hanya referensi; `actual` wajib diisi saat kejadian.

```text
Window ID:
Tanggal UTC:
Baseline implementation hash:
Host/mesin:
Operator:
Owner actor user id:
Approved by:
Witness:
Owner decision refs OP-D1/OP-D2/OP-D3/OPR-D4/OPR-D5/OPR-D6 (historical/VOID mapping only):
Artifact roots EM6/EM7/EM8/EM9/EM10:
Backup pre-window ID/hash:
Trusted evidence signing key fingerprint source:
Private key mounted at / removed at:
```

| Planned | Actual start | Actual end | Step/gate | Result PASS/FAIL | Evidence file/output | Hash/report/schema | Operator initial | Notes/abort reason |
|---|---|---|---|---|---|---|---|---|
| T+00–T+03 |  |  | Gate 0 implementation identity |  |  |  |  |  |
| T+03–T+06 |  |  | Owner/custody/software readiness |  |  |  |  |  |
| T+06–T+10 |  |  | Quiet freeze + preflight |  |  |  |  |  |
| T+10–T+16 |  |  | evidence-em6 + em6-migrate |  |  |  |  |  |
| T+16–T+22 |  |  | evidence-em7 + em7-migrate |  |  |  |  |  |
| T+22–T+28 |  |  | evidence-em8 + em8-migrate |  |  |  |  |  |
| T+28–T+29 |  |  | em9-control-ddl |  |  |  |  |  |
| T+29–T+37 |  |  | evidence-em9 + em9-activate |  |  |  |  |  |
| T+37–T+38 |  |  | em10-control-ddl |  |  |  |  |  |
| T+38–T+46 |  |  | evidence-em10 + em10-retire |  |  |  |  |  |
| T+46–T+56 |  |  | buffer pertama / chain closeout |  |  |  |  |  |
| T+56–T+68 |  |  | buffer kedua / retry sah |  |  |  |  |  |
| T+68 |  |  | hard gate chain completion |  |  |  |  |  |
| T+68–T+74 |  |  | post-migration verification |  |  |  |  |  |
| T+74–T+78 |  |  | final protected backup create/verify lalu smoke POS |  |  |  |  |  |
| T+78–T+82 |  |  | artifact/custody closeout |  |  |  |  |  |
| T+82–T+86 |  |  | owner reopen decision |  |  |  |  |  |
| T+86–T+90 |  |  | controlled reopen / incident handoff |  |  |  |  |  |

```text
Quiet observation proof per slice:
EM6 start/end/seconds:
EM7 start/end/seconds:
EM8 start/end/seconds:
EM9 start/end/seconds:
EM10 start/end/seconds:

Final schema:
EM-10 retirement status:
Final retirement report hash:
Integrity check result:
Foreign key check violations:
Post-migration smoke report path/result:
Final protected backup id/hash:
Artifact custody destination:
Private key removed confirmed by/time:
Owner reopen decision/time:
Incident reference if any:
Operator signature/time:
Owner signature/time:
Witness signature/time:
```

## 9. Prinsip operator terakhir

1. Sepuluh menit quiet-writer floor adalah floor historis chain lama, bukan target performa; pada skala produksi evidence floor total justru melampaui window.
2. T+68 adalah latest hard gate historis untuk rencana monolitik 90 menit, tetapi rencana itu superseded; tidak ada production GO yang boleh diturunkan darinya.
3. Slack measured-scale adalah reserve produksi/retry/incident, bukan license kompresi, patch artifact, atau retry liar.
4. Evidence tidak reusable antar-window, antar-schema, antar-slice, atau antar-owner/installation binding.
5. Positive-chain PASS pada frozen HEAD bukan izin melewati owner decision atau runtime gate.
6. Satu FAIL berarti STOP; tidak ada patch manual, wrapper produksi baru, copy plaintext, atau reverse SQL.
7. Keberhasilan hanya boleh diklaim setelah schema 905 retired, startup dan smoke POS pass, protected backup final verified sebelum smoke, artifact custody lengkap, dan owner signoff tercatat.
