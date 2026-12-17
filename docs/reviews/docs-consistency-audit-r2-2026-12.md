# Audit konsistensi dokumentasi round 2 — 2026-12

**Lane:** `audit-docs-consistency-r2`  
**Base operasional:** `origin/main` = `748586d6c42868c5ba478ea02358ccbc11a1ce26`  
**Tanggal audit:** 2026-12  
**Sifat lane:** read-only terhadap implementation surface. `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak diubah. Koreksi langsung dibatasi pada referensi/typo minor di `docs/` dan di-commit terpisah.

## 1. Ringkasan eksekutif

Verdict: **konsistensi dokumentasi wave-3 membaik nyata dibanding audit r1, tetapi belum ada satu lifecycle map lintas-review untuk status validation/characterization terbaru.** Cross-reference executable dan reference hygiene dasar sekarang kuat: scan markdown tidak menemukan broken local link, semua referensi `npm run ...` valid, full commit hash pada dokumen wave-3 resolve, hash runbook r3 cocok dengan file current, dan implementation baseline frozen masih 0-diff terhadap HEAD. Supersession dry-run r1/r2 → r3 juga tertulis eksplisit dan tidak saling bertentangan.

Masalah material yang tersisa bukan broken link biasa, melainkan **fragmentasi verdict**:

1. Round 16/17 masih `OPEN CHARACTERIZATION` dengan relevance ke migration gate **undetermined**, sedangkan runbook operator menyatakan `software gates ALL PASS` tanpa menautkan triase round 16/17 atau characterization non-adversarial wave-3. Ini belum berarti verdict runbook salah untuk scope migration, tetapi tidak aman dibaca sebagai ringkasan seluruh risk current.
2. Temuan wave-3 non-adversarial — terutama exact-sale cost-evidence self-poisoning dari scale/capacity audit, EXP-01 invalid calendar date, dan DV-01 drawer-variance replay binding — belum direkonsiliasi dalam dokumen operator/migration gate ataupun backlog lane yang terlihat. Statusnya harus diputuskan: bukan migration-gate blocker, blocker operasional terpisah, atau accepted risk owner.
3. Dry-run r3 yang menutup blocker EM-9 menjadi `CONDITIONAL GO` hanya mudah ditemukan melalui supersession note di dokumen r1/r2. Runbook operator memang sudah memuat constraint hasil r3, tetapi tidak menautkan report r3; `docs/reviews/README.md` juga sengaja hanya menjadi index adversarial. Karena runbook tervalidasi byte-exact oleh hash, perbaikan yang aman adalah lifecycle index eksternal, bukan edit runbook tanpa revalidation.
4. Evidence sukses terbaru yang tersimpan adalah **1885 pass / 0 fail** pada dry-run r2/r3, tetapi fresh verification lane audit ini **tidak mereproduksi hasil hijau itu**: dua run `npm run verify` sama-sama berakhir **1884 pass / 1 fail dari 1885** pada timing assertion device-enrollment. Karena itu `1885/1885` harus dibaca sebagai evidence historis, bukan status verified current. Angka 1847/1870/1879 di dokumen lain juga evidence historis, tetapi tidak semua dokumen wave-3 memberi label “lane-time count, bukan invariant current” sejelas runbook migration/piutang.

Dua koreksi docs-only kecil dilakukan dan di-commit terpisah:

- `c2aa5b1` — memperbaiki duplikasi nomor `10.` menjadi `11.` pada urutan baca `docs/ops/README.md`.
- `31810bc` — mengoreksi referensi backup retention yang masih menyebut keputusan `0023` menjadi canonical `0028` sambil mempertahankan fakta historis nomor awal `0023`.

## 2. Scope dan metode

Audit membangun di atas `docs/reviews/docs-consistency-audit-2026-12.md` dan `docs/reviews/docs-drift-audit-2026-12.md`, tidak mengulang seluruh corpus r1. Fokus round 2 adalah perubahan setelah wave-3/merge terbaru:

- `docs/ops` dan `docs/runbooks` baru/diubah: operator hub, backup operations, shift operations, incident response, owner packet/playbook, exact-money migration runbook, owner migration automation.
- `docs/reviews` wave-3: adversarial round17, backup retention validation, edge-case r3, scale/capacity, migration dry-run r1/r2/r3, serta lifecycle index adversarial.
- `docs/decisions` hasil renumber 0023/0028.
- `lane-prompts/post-migration/01..10`.
- root `README.md` untuk akurasi instruksi dasar.

Pemeriksaan yang dilakukan:

1. Scan local markdown link pada 316 markdown files final termasuk report ini: **162 local links diperiksa, 0 broken**.
2. Scan referensi `npm run ...` pada 316 markdown files final termasuk report ini: **565 referensi, 12 script unik, 0 invalid** terhadap `package.json`.
3. Scan inline path pada dokumen wave-3. Kandidat missing yang tersisa adalah historical evidence/proposal/future implementation path yang memang diberi konteks, bukan broken link actionable; satu stale decision-number reference ditemukan terpisah dan sudah dikoreksi.
4. Validasi 11 unique full 40-hex commit tokens pada dokumen berubah: semuanya resolve sebagai git commit. Hash evidence SHA-256 tidak dicampur dengan commit hash.
5. Validasi frozen implementation baseline: `git diff 762dc179d635e6ecc0c2acaf81738f74b40e02c6..HEAD -- src scripts package.json package-lock.json` menghasilkan **0 file**.
6. Validasi SHA-256 current `docs/ops/exact-money-production-migration-runbook.md`: `b8e5bd1b02d20b3ce905a68ee0926d900dafa82f42dc46ca4390ced15d218dd1`, sama persis dengan hash yang tercatat di dry-run r3.
7. Validasi existence evidence artifact: 22 unique inline `ops/...` references pada core validation docs dry-run/backup-retention/scale/migration-runbook/ops-hub semuanya exist (**0 missing**), selain pemeriksaan markdown link repo-wide di atas.
8. Membandingkan verdict lintas review/index/runbook, numbering lane-prompts, test-count statements, dan HEAD/hash references.

Batasan: audit tidak menjalankan migration, backup fisik/USB, browser QA, atau reproduction implementation bug. Temuan implementation tidak di-fix sesuai freeze.

## 3. Hasil negative yang tidak menjadi temuan

- **Broken markdown cross-reference:** tidak ditemukan pada scan repo-wide.
- **Referensi npm script:** tidak ada nama script invalid. Script yang dirujuk meliputi `verify`, `test:browser`, `typecheck`, `check:exact-money-static`, `test:em10-retired`, `backup:operator`, `piutang:reminder:daily`, `recovery:owner`, `build`, `dev:api`, `dev:client`, dan `gate:posting`.
- **README root:** masih akurat untuk instruksi `npm install`/`npm run verify`, Node 26.x, runtime data root eksplisit, dan status `npm run test:browser` di luar verify.
- **Adversarial lifecycle index:** semua file adversarial batch/round 2–17 yang ada di `docs/reviews` terwakili di `docs/reviews/README.md`; status round15-final vs round16/17 tidak saling bertentangan.
- **ADR numbering:** filename dan heading ADR 0001–0028 continuous/unik; collision 0023 sudah diselesaikan dengan canonical POS draft `0023` dan backup retention `0028`.
- **Lane-prompts post-migration:** numbering `01` sampai `10` continuous, tanpa gap atau duplicate. Prompt berikutnya harus mulai dari `11`, bukan mengisi ulang nomor lama.
- **Frozen baseline:** `762dc179d635e6ecc0c2acaf81738f74b40e02c6` tetap ancestor HEAD dan implementation-surface diff terhadap HEAD adalah 0 file.
- **Hash runbook r3:** hash yang tercatat di report r3 cocok byte-for-byte dengan runbook current, jadi tidak ada drift dokumen runbook setelah validasi r3.
- **Automation owner:** pembagian `--report` untuk preflight/USB/post-smoke versus `power-loss-physical-evidence.json` tetap di `--work-dir` sekarang konsisten antara runbook automation dan execution playbook; script `.cmd`/`.ts` yang dirujuk ada.

## 4. Carryover eksplisit dari audit consistency r1

Audit r1 tidak diulang mentah-mentah. Status delapan temuannya pada wave-3 adalah:

| Temuan r1 | Status r2 | Evidence/penilaian |
|---|---|---|
| F-01 index adversarial stale/kontradiktif | **CLOSED sebagai index defect; residual dipindah ke F-01 r2** | `docs/reviews/README.md` kini memuat round15-final, round16, dan round17 dengan lifecycle berbeda. Round15 tidak lagi dibaca sebagai production GO; round16/17 eksplisit `OPEN CHARACTERIZATION`. Masalah residual adalah belum ada disposition terhadap migration gate, bukan index stale. |
| F-02 generalisasi `--report` owner automation | **CLOSED** | `docs/runbooks/owner-migration-automation.md` sekarang membedakan preflight/USB/post-smoke yang memakai `--report` dari power-loss drill yang menulis `power-loss-physical-evidence.json` di `--work-dir`; playbook mengulang pembagian yang sama. |
| F-03 collision ADR 0023 | **CLOSED canonical; satu stale citation dikoreksi lane ini** | POS draft canonical `0023`; backup retention renumber `0028` dan kedua ADR memuat catatan continuity. Sisa citation `0023` di backup-retention-validation dikoreksi pada commit `31810bc`. |
| F-04 conveyor brief aktif tetapi stale | **CLOSED** | `docs/ops/conveyor-resume-brief.md` kini memiliki banner `HISTORICAL SNAPSHOT ... DO NOT USE FOR CURRENT RESUME` dan pointer current. |
| F-05 absolute test count tidak reproducible | **PARTIALLY CLOSED / masih perlu standardisasi** | Runbook migration/piutang sudah melabeli `1847` sebagai frozen/versioned evidence. Dry-run r1/r2 membedakan 1870 vs 1885. Namun dokumen lain masih mencatat 1870/1879 tanpa label seragam; lihat F-04 r2. |
| F-06 citation ADR 0018 nonexistent di audit drift lama | **CLOSED sebagai live broken reference** | Round1 sudah menambahkan disposition/errata pada temuan itu; scan r2 tidak menemukan citation nonexistent serupa yang aktif di wave-3. |
| F-07 duplikasi command migration/playbook tanpa guard | **CLOSED untuk tiga command yang diaudit** | Kedua dokumen kini memakai marker `migration-command-guard` canonical/duplicate. Audit ini membandingkan blok `baseline-validation-v1`, `preflight-command-v1`, dan `post-migration-smoke-command-v1`: ketiganya ada di kedua file dan byte-identical. Guard masih berupa komentar/disiplin, bukan CI enforcement otomatis, tetapi memenuhi rekomendasi machine-checkable minimum. |
| F-08 wording capability otomatis ambigu | **CLOSED** | Owner decision packet sekarang menyatakan retention control-plane implemented tetapi scheduling/backup creation belum otomatis, dan `x/validate-owner-drills` diberi label lane merge historis, bukan command. |

Carryover systemic dari `docs/reviews/docs-drift-audit-2026-12.md` yang masih relevan: tidak ada `docs/archive/README.md` atau lifecycle map untuk review non-adversarial. R2 tidak menganggap itu broken link, tetapi menjadikannya bagian dari root cause F-03 r2.

## 5. Temuan utama

### F-01 — P1: verdict `software gates ALL PASS` tidak direkonsiliasi dengan characterization round16/17 yang masih undetermined

**Lokasi exact:**

- `docs/ops/exact-money-production-migration-runbook.md:3` menyatakan verdict software transition **PASS** dan production **NO-GO** sampai owner/fisik/window gates PASS.
- `docs/ops/exact-money-production-migration-runbook.md:700` menyatakan **software gates ALL PASS pada frozen HEAD**.
- `docs/reviews/README.md:26-27` menyatakan round16 dan round17 adalah **OPEN CHARACTERIZATION — belum dispositioned**, dengan migration-gate relevance **undetermined**.
- Round16 memuat `FAIL` approval intake diskon 101% serta `MIXED` Unicode/control/long-input; round17 memuat `FAIL` refund exact-overflow dan fraud fixed-window timing serta `MIXED` ledger control-reference/CSV whitespace-formula.

**Penilaian:** ini belum membuktikan bahwa verdict migration runbook salah. Round15-final memang ditutup untuk scope migration gate, dan round16/17 adalah characterization probe berbeda. Namun wording operator-facing `software gates ALL PASS` lebih luas daripada bukti disposition yang tersedia. Pembaca operator dapat menafsirkan tidak ada security/input-validation finding current, padahal index resmi menyatakan relevance ke migration gate belum ditentukan.

**Rekomendasi:** buat disposition eksplisit untuk setiap finding round16/17: `not migration-gate relevant`, `migration-gate blocker`, `post-migration blocker`, atau `owner accepted risk`. Karena edit langsung ke runbook akan mengubah hash yang divalidasi r3, tempat paling aman adalah lifecycle/reconciliation document eksternal yang dirujuk operator hub. Bila runbook sendiri nanti diamendemen, dry-run byte-exact perlu diulang atau delta docs-only harus dinyatakan dan divalidasi ulang secara eksplisit.

### F-02 — P1: characterization non-adversarial wave-3 belum masuk reconciliation/backlog operasional yang terlihat

**Lokasi exact:**

- `docs/reviews/scale-capacity-2026-12.md:13` mendokumentasikan correctness/availability P0 pada write path exact sale: self-poisoning dengan error `exact inventory cost evidence unavailable`.
- `docs/reviews/scale-capacity-2026-12.md:178` menyatakan bug write path exact sale adalah blocker independen dari angka sales.
- `docs/reviews/edge-case-findings-r3-2026-12.md:7` mendokumentasikan EXP-01 invalid calendar date dan DV-01 replay drawer-variance yang tidak mengikat `supersedesDecisionId`.
- Scan lintas `docs/ops`, `docs/runbooks`, dan `lane-prompts/post-migration` tidak menemukan referensi operasional/backlog untuk `exact inventory cost evidence unavailable`, EXP-01, DV-01, atau round17. Lane `09` memang mencakup R16 input-validation; lane `10` mencakup concurrency races, tetapi keduanya tidak menutup tiga kelompok temuan di atas.

**Penilaian:** temuan ini sudah didokumentasikan dengan benar sebagai implementation bug tanpa fix. Masalah dokumentasinya adalah tidak ada status reconciliation yang menjawab apakah temuan tersebut:

1. hanya berlaku pre-migration/transitional schema dan hilang pada final EM-10 retired;
2. tetap berlaku pasca-migration;
3. menjadi production blocker terpisah;
4. atau masuk accepted risk/backlog post-freeze.

Ini penting karena operator documentation hub dan migration runbook tidak memberi tahu pembaca bahwa ada P0/medium correctness findings pada implementation surface yang sama. Audit ini tidak menyatakan semuanya migration blocker; audit ini menyatakan **status gate-nya belum terdokumentasi konsisten**.

**Rekomendasi:** tambahkan reconciliation row per finding di lifecycle index/review-status matrix. Khusus scale exact-sale P0, prioritaskan determination pre/post EM-10 karena dapat mengubah apakah ia adalah operational blocker sekarang atau hanya transitional-risk evidence. Tambahkan lane prompt `11+` hanya setelah ownership gate/scope post-freeze diputuskan.

### F-03 — P2: dry-run r3 konsisten tetapi lifecycle discoverability-nya rapuh

**Lokasi exact:**

- `docs/reviews/migration-runbook-dryrun-2026-12.md:15` memuat supersession note r3 yang jelas: r1/r2 tetap evidence historis, blocker path-length menjadi **PASS/CLOSED**, dan production runbook software lane menjadi **CONDITIONAL GO**.
- `docs/reviews/migration-runbook-dryrun-r3-2026-12.md:11` dan `:135` konsisten dengan verdict yang sama.
- `docs/ops/exact-money-production-migration-runbook.md:772` menautkan hanya dokumen dry-run r1/r2 untuk empty-stderr caveat; tidak ada reverse-link langsung ke report r3 dari runbook/operator hub.
- `docs/reviews/README.md` adalah lifecycle map adversarial saja, sehingga dry-run migration tidak punya index lifecycle yang setara.

**Penilaian:** tidak ada kontradiksi verdict. Supersession r1/r2 → r3 benar, evidence artifact r3 ada, dan hash runbook masih cocok. Masalahnya adalah discoverability: pembaca yang masuk dari runbook atau operator hub dapat melihat caveat historis tanpa langsung melihat bahwa blocker EM-9 path-length sudah dimitigasi dan divalidasi end-to-end pada r3. Untungnya dokumen r1/r2 memang memiliki supersession note di bagian atas, sehingga jalur menuju r3 masih ada secara tidak langsung.

**Rekomendasi:** buat validation lifecycle index non-destruktif, misalnya `docs/reviews/validation-lifecycle-2026-12.md`, lalu tautkan dari `docs/ops/README.md`. Isi minimal: dry-run r1/r2 `SUPERSEDED` oleh r3; r3 `CURRENT scoped validation — CONDITIONAL GO`; backup retention `PASS scoped`; scale capacity `OPEN findings`; edge-case r3 `OPEN findings`; adversarial round16/17 `OPEN characterization`. Jangan mengedit runbook migration hanya untuk menambah link kecuali siap menangani perubahan hash evidence r3.

### F-04 — P2: test-count statements benar sebagai evidence historis, tetapi label versioning belum seragam

**Bukti current dan historis:**

- Evidence r2 dan r3 masing-masing memuat `tests 1885`, `pass 1885`, `fail 0`; itu adalah evidence sukses historis terbaru yang tersimpan.
- Fresh verification lane audit ini tidak mereproduksi hijau tersebut: dua run `npm run verify` berakhir `tests 1885`, `pass 1884`, `fail 1` pada `tests/identity-devices.test.ts:171`; lihat F-06.
- `docs/reviews/migration-runbook-dryrun-2026-12.md` secara eksplisit membedakan r1 `1870/1870` dan r2 `1885/1885`.
- `docs/ops/exact-money-production-migration-runbook.md` dan `docs/ops/piutang-operations-runbook.md` sudah memakai wording versioned evidence count untuk angka `1847`.
- `docs/reviews/scale-capacity-2026-12.md` masih mencatat `1.870 pass / 0 fail` pada verifikasi lane-nya.
- `docs/reviews/adversarial-round17-2026-12.md:72` mencatat `1879 tests pass, 0 fail` pada verifikasi lane-nya.

**Penilaian:** tidak ditemukan dokumen current-facing yang salah menyatakan count current adalah 1870/1879. Angka-angka itu akurat sebagai evidence point-in-time. Namun dokumen bertitle “Frozen HEAD” atau review security terbaru masih dapat dibaca operator sebagai expected count current. Lebih penting lagi, `1885 pass / 0 fail` di dry-run r2/r3 kini juga harus dibaca ketat sebagai evidence historis karena fresh verification lane ini gagal pada satu test; ia tidak boleh dipakai sebagai bukti suite current hijau tanpa run baru yang pass. Audit r1 sudah membuktikan absolute count berubah pada descendant test-only; wave-3 membuktikan hal yang sama lagi ketika count naik dari 1879 ke 1885.

**Rekomendasi:** standardkan suffix pendek pada verification section review baru: `count ini lane-time evidence, bukan exact invariant; gate current adalah exit 0 dan fail 0`. Untuk dokumen historis tidak perlu rewrite massal; cukup terapkan pada dokumen yang masih dipakai operator atau saat menyentuh dokumen tersebut untuk alasan lain.

### F-05 — P3: baseline HEAD lama di runbook operasional masih valid karena freeze, tetapi tidak self-proving bagi pembaca

**Lokasi dan penilaian:**

- `docs/ops/backup-operations-runbook.md` berlaku pada HEAD `91336ed263989056d485e85c03b55eb8452ab389`.
- `docs/ops/shift-operations-runbook.md` berlaku pada HEAD `cda1bab7543972058387e7589a914d3402a0e0d8`.
- HEAD sudah maju melalui merge dokumentasi/test-only, tetapi diff implementation surface terhadap frozen baseline tetap 0 file. Karena itu hash lama **tidak stale secara implementation**.
- `docs/ops/incident-response-runbook.md` hanya menyebut “HEAD worktree ini” tanpa hash exact. Itu cukup untuk dokumen lane-time, tetapi kurang machine-checkable bila nanti implementation benar-benar berubah.

**Rekomendasi:** untuk runbook operator baru, cantumkan full implementation baseline hash plus satu kalimat validity rule: tetap valid selama diff `src/ scripts/ package.json package-lock.json` kosong. Ini menghindari misinterpretasi bahwa hash lama berarti dokumen expired.

### F-06 — P1: fresh `npm run verify` current gagal pada timing assertion device-enrollment

**Lokasi exact:**

- `tests/identity-devices.test.ts:171-180` menangkap `beforeMs` sebelum memanggil `createDeviceEnrollment`, lalu menuntut `expiresMs - beforeMs <= 15 * 60_000 + 100`.
- `src/identity/device-service.ts:108-160` baru menghitung `nowMs` dan `expiresAt` setelah validasi input serta assertion capability di dalam `createDeviceEnrollment`. Dengan desain itu, selisih yang diukur test selalu `15 menit + waktu validasi/capability/random generation`, sehingga toleransi `+100 ms` bergantung pada kecepatan mesin.
- Dua run penuh `npm run verify` pada lane ini sama-sama gagal pada assertion yang sama: `tests 1885`, `pass 1884`, `fail 1`.
- Run terisolasi `node --test tests/identity-devices.test.ts` juga gagal pada test yang sama: `tests 13`, `pass 12`, `fail 1`.

**Penilaian:** penjelasan paling parsimonious dari evidence adalah **test timing assertion yang brittle/performance-dependent**, bukan bukti bahwa expiry implementation salah. Implementation memang tampak menetapkan expiry tepat 15 menit setelah timestamp internal pembuatan enrollment. Namun audit lane ini read-only dan tidak mengubah test/implementation; kesimpulan final harus diputuskan lane test/bugfix tersendiri. Yang pasti untuk dokumentasi: HEAD current **tidak dapat diklaim verified green** pada environment audit ini, dan evidence historis `1885 pass / 0 fail` tidak boleh dipakai sebagai status current tanpa rerun hijau.

**Rekomendasi:** buat lane test-only/bugfix setelah audit untuk memutuskan salah satu: (1) perbaiki assertion agar membandingkan `expiresAt` terhadap `created_at`/timestamp internal, (2) injeksikan clock, atau (3) beri toleransi jitter yang memang didesain untuk validasi pre-expiry. Setelah itu jalankan ulang full `npm run verify`; jangan menormalisasi failure ini tanpa disposition tertulis.

## 6. Koreksi langsung yang dilakukan lane ini

Dua koreksi docs-only dilakukan karena termasuk referensi/stale typo minor, masing-masing committed terpisah:

1. Commit `c2aa5b1` — `docs(ops): perbaiki numbering urutan baca`
   - `docs/ops/README.md` sebelumnya memiliki dua item bernomor `10.` pada urutan baca owner baru. Item opsional/teknis kini menjadi `11.`.
2. Commit `31810bc` — `docs(reviews): koreksi referensi ADR retention`
   - `docs/reviews/backup-retention-validation-2026-12.md` sebelumnya menyebut keputusan retention sebagai `0023`. Setelah renumber, `0023` canonical adalah POS cart draft dan backup retention adalah `0028`. Referensi kini menunjuk `0028` sambil menjelaskan bahwa evidence awal memang sempat memakai nomor `0023`, sehingga akurasi historis tidak dihapus.

Tidak ada koreksi lain yang dilakukan karena temuan utama bersifat substantive/status reconciliation, bukan typo minor atau broken reference sederhana.

## 7. Disposition eksplisit scope yang diminta

| Pertanyaan audit | Hasil |
|---|---|
| Cross-reference baru setelah wave-3 | **PASS untuk markdown/executable references**: 0 broken markdown link; 0 npm script invalid; evidence utama dry-run/retention/scale ada. Satu stale ADR-number reference ditemukan dan dikoreksi. |
| Verdict consistency lintas reviews | **PARTIAL**. Dry-run r1/r2/r3 konsisten; adversarial index konsisten. Namun runbook/operator gate belum merekonsiliasi round16/17, scale-capacity P0, EXP-01, dan DV-01. |
| Supersession r1/r2/r3 dry-run | **PASS dengan caveat discoverability**. Supersession note akurat dan verdict r3 konsisten; tidak ada central validation lifecycle index. |
| README/index accuracy | **MOSTLY PASS**. Root README akurat; adversarial index akurat; ops hub akurat setelah koreksi numbering. Index reviews tidak dimaksudkan untuk non-adversarial, sehingga fragmentation tetap ada. |
| Lane-prompts numbering continuity | **PASS**. `post-migration/01..10` continuous, tanpa gap/duplikasi. |
| Test count terbaru vs docs | **PARTIAL / verification saat ini FAIL**. Evidence sukses historis terbaru adalah 1885 pass / 0 fail, tetapi fresh `npm run verify` lane ini dua kali menghasilkan 1884 pass / 1 fail dari 1885. Counts 1847/1870/1879 adalah lane-time historical; label versioning belum seragam. |
| Hash/HEAD references stale | **PASS untuk commit hash**. Semua full commit hash pada dokumen berubah resolve; frozen baseline masih 0-diff implementation. Hash runbook r3 cocok dengan current. Baseline lama di runbook operasional valid karena freeze, bukan stale implementation. |

## 8. Rekomendasi prioritas

1. **P1 — triase failure `identity-devices` dan pulihkan gate `npm run verify` sebelum evidence `1885/1885` dipakai sebagai status current.** Pisahkan apakah ini test brittleness atau implementation bug; jangan menormalkan failure berulang.
2. **P1 — buat reconciliation matrix current** untuk round16/17, scale exact-sale P0, EXP-01, dan DV-01 dengan kolom: finding, evidence, pre/post-migration applicability, migration-gate relevance, production-gate relevance, owner decision needed, target lane.
3. **P1 — putuskan applicability exact-sale cost-evidence P0 terhadap final EM-10 retired.** Ini adalah temuan paling berpotensi mengubah readiness operasional, tetapi audit ini tidak cukup bukti untuk menyatakan apakah final retired schema menghilangkannya.
4. **P2 — buat validation lifecycle index non-adversarial** dan tautkan dari `docs/ops/README.md`; jangan mengubah migration runbook tanpa memperhitungkan hash evidence r3.
5. **P2 — standardkan label lane-time test count** pada verification sections yang masih operator-facing.
6. **P3 — tambahkan validity-rule hash implementation baseline** pada runbook operasional baru/berikutnya.
7. **P3 — saat menambah lane post-migration berikutnya gunakan `lane-prompts/post-migration/11-...`** dan pertahankan satu prompt per concern agar continuity tetap mudah diaudit.

## 9. Verifikasi lane audit ini

Implementation freeze tetap terjaga: tidak ada perubahan lane pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Dua commit koreksi hanya menyentuh `docs/`; report ini juga docs-only.

Verifikasi pertama `npm run verify` pada worktree gagal sebelum test karena dependency belum terinstal (`'tsc' is not recognized`). Itu adalah masalah environment workspace, bukan failure test. Dependency kemudian dipasang sesuai prosedur lane:

```powershell
npm ci --no-audit --no-fund
# exit 0
# added 27 packages in 3s
```

Setelah dependency terpasang, `npm run verify` dijalankan dua kali. Keduanya gagal pada test yang sama; typecheck dan exact-money static check berjalan melewati tahapnya sebelum suite test gagal:

```powershell
npm run verify
# run penuh 1: exit 1
# typecheck: pass
# exact-money static check: pass dengan baselined-debt output yang memang sudah ada
# tests 1885; pass 1884; fail 1; duration_ms 118158.4602
# failing: tests/identity-devices.test.ts:171:1
#   device enrollment creation returns plaintext once and stores only salted hash with exact expiry
#   AssertionError: expiresMs - beforeMs <= 15 * 60_000 + 100

npm run verify
# run penuh 2: exit 1
# typecheck: pass
# exact-money static check: pass dengan baselined-debt output yang memang sudah ada
# tests 1885; pass 1884; fail 1; duration_ms 166625.2466
# failing test dan assertion sama
```

Untuk membedakan failure full-suite dari interaksi test lain, file test yang gagal juga dijalankan terisolasi:

```powershell
node --test tests/identity-devices.test.ts
# exit 1
# tests 13; pass 12; fail 1; duration_ms 7701.8098
# failing test dan assertion sama
```

Kesimpulan verifikasi lane: **implementation compile/static guard pass, tetapi gate `npm run verify` current FAIL pada environment audit ini.** Failure berulang 3/3 pada assertion timing yang sama dan tidak disebabkan oleh perubahan lane ini karena lane hanya mengubah `docs/`; analisis awal menunjukkan assertion test bergantung pada overhead waktu validasi/permission sebelum timestamp expiry dibuat. Disposition akhir test-vs-implementation tetap harus dilakukan lane terpisah sebelum suite boleh diklaim green.
