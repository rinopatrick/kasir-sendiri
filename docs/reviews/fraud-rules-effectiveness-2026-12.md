# Audit Efektivitas Fraud Rules — Desember 2026

**Status:** audit empiris, rekomendasi saja. Tidak ada perubahan kode produksi.  
**Scope:** `src/fraud/policy.ts`, `src/fraud/scanner.ts`, `src/fraud/noncash-report.ts`, schema/evidence sales-return dan pembayaran.  
**Tanggal scan simulasi:** `2026-12-01T12:00:00.000Z`  
**Dataset fingerprint:** normal `3769dc659bfe55e4873a1e573a5ad14f4e040934974660de1a1cfb1b4d852f94`; injected `d9fde0c790010c162ffb49884b21b4f8f5d685b53f2cf491f38fd00b839ba467`

## 1. Verdict utama

**Rules engine berguna sebagai tripwire untuk fraud yang jelas dan melampaui threshold, tetapi belum efektif sebagai sistem deteksi refund/abuse operasional yang realistis.**

Hasil paling penting:

1. **Refund abuse adalah blind spot total: 0/7 instances detected.** Scanner tidak membaca `sales_return_documents`, `sales_return_lines`, `refund_allocations`, atau `refund_repayment_claims`; tidak ada rule refund-frequency, refund-value, refund-reason, refund-custody, damaged-no-restock, maupun unverified-external-refund.
2. **Fraud “low and slow” banyak lolos.** Semua skenario tersebar yang sengaja berada di bawah threshold lolos: small drawer shortage berjarak delapan hari (0/3), void tersebar (0/3), diskon kecil tersebar (0/4), override kecil tersebar (0/2), upward override (0/2), adjustment kecil tersebar (0/2).
3. **Noise operasional sudah material.** Dataset normal satu bulan menghasilkan 16 findings non-fraud: 0,53 finding/store-day, 4,92 finding per 1.000 sales, dan alert muncul pada 40% hari. Sumber noise terbesar: `af02.override_count_or_reduction` (7) dan `af03.rapid_reversal` (6).
4. **Rule agregasi diskon tidak bisa membedakan promo sah vs override jahat.** Evidence tidak menyimpan reason/approval/promotion id, sehingga campaign diskon normal memicu warning.
5. **Drawer skimming hanya terlihat jika kasir jujur mengisi counted cash.** Jika counted cash dipalsukan atau fraud diseimbangkan lewat refund/void palsu, AF-01 tidak punya anchor independen.
6. **Policy override dan policy lineage belum dapat dipercaya.** Probe eksplisit menunjukkan location override `enabled:false` tetap menghasilkan finding. Scan run dan finding juga menyimpan `policy_version_id=NULL`; tabel immutable policy version kosong.
7. **AF-05 bukan detector.** Ia read model manual untuk klaim non-cash penjualan, tidak menghasilkan finding dan tidak membaca repayment claim refund.
8. **AF-06 kuat untuk probe integritas langsung (3/3), tetapi itu baru lapisan tamper-evidence dasar**, bukan bukti bahwa fraud operasional tertangkap.

## 2. Metode

### 2.1 Dataset sintetis

Dataset dibuat di sandbox luar repo, tanpa mengubah production code. Generator memakai migration dan scanner produksi secara langsung:

- `applyMigrations` dari `src/db/schema.ts`
- `defaultFraudPolicyInput` + `validateFraudPolicyRules` dari `src/fraud/policy.ts`
- `runFraudScan` dari `src/fraud/scanner.ts`

Seed tetap: `20261201`. Fingerprint dataset stabil pada rerun (`deterministic=PASS`). Validation gate sandbox juga pass (`validate-results: PASS`).

Baseline normal merepresentasikan satu toko, satu bulan, dua shift per hari:

| Ukuran | Normal | Injected |
|---|---:|---:|
| cash sessions | 60 | 61 |
| sale documents | 3.253 | 3.287 |
| sale line evidence rows | 4.464 | 4.498 |
| movements | 4.490 | 4.543 |
| payment allocations | 3.253 | 3.287 |
| audit events | 3.332 | 3.394 |
| sales returns | 8 | 15 |
| refund allocations | 8 | 15 |

Baseline sengaja bukan “perfect world”. Ia berisi noise operasional yang wajar: promo diskon, koreksi/void cepat, retur normal, satu salah hitung kas non-fraud, satu kasir lupa close session, satu sensitive admin change sah, dan login failure sporadis. Karena itu metrik baseline disebut **false-positive/noise proxy**, bukan precision statistik final.

### 2.2 Fraud injection

59 labeled fraud/abuse instances disuntikkan pada actor terkontrol `dina`:

- discount abuse: high line discount, cluster diskon kecil, low-margin discount, diskon 8% tersebar
- price override: override besar, cluster override kecil, below-cost, upward override
- void manipulation: rapid void, frequency cluster, after-close void, void tersebar
- drawer skimming: shortage besar, warning-level, repeated small dalam 72 jam, small berjarak delapan hari
- inventory adjustment abuse: high value, frequency same-item, small tersebar
- refund abuse: anchored fake refund, damaged no-restock, no-reference cash refund schema-only, unverified non-cash refund claim
- security/integrity probes: login burst, approval-denied burst, sensitive permission change, clock rollback, hash mismatch, reversal mismatch, inconsistent cash closure

Catatan: service produksi saat ini menolak return non-anchored (`feature_disabled` pada `src/sales-returns/service.ts`), jadi skenario unanchored adalah **schema-only adversarial state**, bukan transaksi yang bisa dibuat lewat API saat ini. Skenario anchored tetap realistis pada jalur produksi.

### 2.3 Atribusi dan batasan

- Scan dijalankan sekali sebagai historical/month-end scan, bukan simulasi alert harian. Angka noise adalah proxy incident bulanan, bukan jumlah notifikasi operasional pasti.
- Deteksi instance dihitung dengan source-overlap antara ground truth dan `fraud_finding_sources`.
- `recallAnyRule` bukan counterfactual ablation; finding agregat dapat memuat beberapa instance. Namun fraud actor baseline dibuat bersih (tanpa diskon, reversal, adjustment, atau variance normal) untuk mengurangi contamination.
- Direct SQL generation mengasumsikan evidence capture aplikasi sudah bekerja. Dependensi ini diuji terpisah lewat missing-evidence probe.
- Dataset satu toko/satu bulan tidak cukup untuk confidence interval statistik. Gunakan hasil sebagai audit mekanistik dan prioritas engineering, bukan angka produksi final.

## 3. Inventarisasi rules aktif

Policy publik punya 13 keys di [`src/fraud/policy.ts`](../../src/fraud/policy.ts#L81). Scanner mengeluarkan 20 emitted rule IDs dari [`src/fraud/scanner.ts`](../../src/fraud/scanner.ts#L62).

| Policy key / area | Default | Emitted rule | Trigger aktual | Evidence utama |
|---|---|---|---|---|
| `af01.cash_variance` | critical Rp50.000; warning Rp10.000 atau 1% expected | `af01.cash_variance` | closed session dengan signed difference melewati threshold absolute/percent | `cash_session` |
| sama | 3 session / 168 jam; signed sum Rp10.000 | `af01.repeated_cash_variance` | repeated same-sign variance per cashier+location+sign dalam rolling 7 hari | cash sessions anchor+contributing |
| sama | 16 jam | `af01.long_open_session` | session masih open lebih dari threshold pada scan time | `cash_session` |
| `af02.line_reduction_percent` | 10% | `af02.line_reduction_percent` | unit price efektif setidaknya 10% di bawah list price | immutable sale line evidence + sale document |
| `af02.posting_margin_exception` | margin minimum 5% | `af02.margin_below_cost` | effective unit price di bawah unit cost; critical | sale line evidence |
| sama | margin minimum 5% | `af02.low_margin` | effective margin positif tetapi di bawah 5% | sale line evidence |
| `af02.override_count_or_reduction` | 5 sale refs atau Rp100.000 | `af02.override_count_or_reduction` | reduction positif digrup per actor+location+UTC day; trigger jika distinct refs atau total reduction melewati threshold | sale document refs |
| `af03.rapid_reversal` | 10 menit | `af03.rapid_reversal` | reversal terhadap movement asli dalam threshold | reversal + original movement |
| `af03.reversal_frequency` | 3 dokumen | `af03.reversal_frequency` | reversal digrup per actor+location+UTC day; menghitung distinct original sale refs | reversal movements |
| tidak ada key eksplisit | tidak configurable | `af03.after_close_reversal` | reversal sale movement setelah cash session close | reversal + original + cash session |
| `af03.adjustment_frequency_or_value` | 3 rows / `windowHours=24` / Rp100.000 | `af03.adjustment_frequency_or_value` | adjustment digrup per actor+location+item+UTC calendar day; count atau absolute qty×cost | adjustment movements |
| `af04.sensitive_audit_access` | enabled | `af04.sensitive_change` | successful sensitive action pada allowlist auth/config/policy/device | audit event |
| `af04.login_failure_burst` | 5 / 15 menit | `af04.login_failure_burst` | burst per actor+device | audit events |
| `af04.approval_denied_burst` | 5 / 15 menit | `af04.approval_denied_burst` | burst denied consume/decide/cancel/revoke per actor+device | audit events |
| `af04.clock_rollback` | enabled | `af04.clock_rollback` | audit action `security.clock_rollback_detected` | audit event |
| `af05.noncash_claim_report` | enabled | **tidak ada emitted finding** | hanya read model manual non-cash sale payment claims | sale payment evidence |
| `af06.document_integrity` | enabled | `af06.missing_reversal_original` | reversal menunjuk original yang tidak ada | movement |
| sama | enabled | `af06.reversal_inverse_mismatch` | item/qty reversal bukan inverse original | reversal+original movement |
| sama | enabled | `af06.multiple_reversals` | satu original punya lebih dari satu reversal | movement |
| sama | enabled | `af06.audit_payload_hash_mismatch` | hash payload audit tidak cocok | audit event |
| sama | enabled | `af06.cash_session_closure_inconsistent` | counted-expected tidak sama dengan difference | cash session |

Catatan inventory penting:

- `payment_allocations` dimuat ke facts tetapi tidak dipakai oleh evaluator manapun; grep hanya menemukan read dan pass-through.
- `windowHours` pada `af03.adjustment_frequency_or_value` terdefinisi di policy, tetapi implementasi memakai UTC calendar day, bukan rolling window.
- `af03.after_close_reversal` berada di luar policy control.
- `af03.after_close_reversal` menghitung detik tetapi memberi `observedKind='duration_ms'`; `af03.rapid_reversal` juga menghitung detik tetapi memberi kind `count`. Ini defect evidence unit, walaupun bukan bug trigger utama.

## 4. Hasil empiris

### 4.1 Recall per fraud pattern

| Pattern | Instances | Detected by any rule | Recall any-rule | Stealth instances | Stealth detected |
|---|---:|---:|---:|---:|---:|
| refund abuse | 7 | 0 | **0%** | 4 | 0 |
| discount abuse | 12 | 8 | 66,7% | 4 | 0 |
| price override | 11 | 7 | 63,6% | 2 | 0 |
| void manipulation | 8 | 5 | 62,5% | 3 | 0 |
| drawer skimming | 8 | 5 | 62,5% | 3 | 0 |
| inventory adjustment abuse | 6 | 4 | 66,7% | 2 | 0 |
| security control abuse | 3 | 3 | 100% | 0 | n/a |
| integrity tampering | 4 | 4 | 100% | 0 | n/a |
| **total** | **59** | **36** | **61,0%** | **18** | **0** |

Interpretasi: angka 61% bukan berarti sistem cukup baik. Sebagian besar true positive memang sengaja dibuat melampaui threshold yang sudah ada. Yang lebih penting: **semua 18 stealth/evasion instances lolos**, dan refund abuse recall nol.

### 4.2 Recall targeted per emitted rule

Tabel ini hanya mengukur instance yang memang dirancang melampaui trigger rule tersebut.

| Rule | Targeted instances | Detected | Targeted recall | Catatan |
|---|---:|---:|---:|---|
| `af01.cash_variance` | 2 | 2 | 100% | obvious threshold positives |
| `af01.repeated_cash_variance` | 3 | 3 | 100% | repeated small dalam 72 jam |
| `af02.line_reduction_percent` | 3 | 3 | 100% | reduction besar |
| `af02.low_margin` | 1 | 1 | 100% | fixture valid <5% |
| `af02.margin_below_cost` | 1 | 1 | 100% | critical |
| `af02.override_count_or_reduction` | 10 | 10 | 100% | cluster/ref aggregation |
| `af03.adjustment_frequency_or_value` | 4 | 4 | 100% | count/value obvious positives |
| `af03.after_close_reversal` | 1 | 1 | 100% | after-close obvious |
| `af03.rapid_reversal` | 1 | 1 | 100% | rapid obvious |
| `af03.reversal_frequency` | 3 | 3 | 100% | frequency cluster |
| AF-04 burst/sensitive/clock | 4 | 4 | 100% | direct audit probes |
| AF-06 integrity probes | 3 | 3 | 100% | direct tamper probes |

Kesimpulan yang benar bukan “semua rule recall 100%”. Kesimpulan yang benar: **trigger yang sudah ada bekerja bila fraud berada persis di bentuk yang dimodelkan**. Efektivitas rendah muncul saat pola digeser sedikit: lebih kecil, lebih jarang, tersebar, berlawanan arah harga, atau dilakukan lewat refund.

### 4.3 False-positive/noise proxy pada data normal

Normal-only month menghasilkan:

- **16 findings** total: 15 warning, 1 critical
- **0,53 finding/store-day**
- **4,92 finding/1.000 sales**
- findings muncul pada **12/30 hari (40%)**

Distribusi:

| Rule | Count | Share noise | Interpretasi |
|---|---:|---:|---|
| `af02.override_count_or_reduction` | 7 | 43,8% | promo/manual discount sah teragregasi sebagai override |
| `af03.rapid_reversal` | 6 | 37,5% | koreksi operasional cepat diperlakukan sama seperti void fraud |
| `af01.cash_variance` | 1 | 6,3% | salah hitung kas non-fraud |
| `af01.long_open_session` | 1 | 6,3% | lupa close shift |
| `af04.sensitive_change` | 1 critical | 6,3% | user creation sah tetapi tetap critical security alert |

Noise ini tidak otomatis berarti rule salah. Beberapa alert memang useful hygiene signal. Tetapi jika semuanya masuk queue fraud dengan severity sama, reviewer akan cepat mengalami alert fatigue.

## 5. Verdict per rule family

### AF-01 cash variance — **useful tetapi bergantung pada self-report**

**Yang bekerja:** shortage besar dan repeated small dalam 72 jam terdeteksi.  
**Yang lolos:** Rp4.000 shortage yang dipisah delapan hari; counted cash yang sengaja dipalsukan; fraud yang diseimbangkan melalui refund/void.  
**Noise:** satu salah hitung legitimate menghasilkan warning; satu lupa close menghasilkan warning.

Verdict: **partially effective, high evasion risk**.

Rekomendasi konseptual:

- recompute expected drawer cash independently dari payment allocations net-of-change, refund allocations, dan approved cash movements; jangan hanya percaya `expected_cash`/`counted_cash` yang tersimpan;
- tambahkan rolling 30-day signed/absolute variance aggregation, bukan hanya 168 jam;
- pisahkan operational miscount review dari theft-pattern scoring;
- korelasikan variance dengan refund/void/adjustment actor yang sama dalam 24-72 jam.

### AF-02 discount/price override — **trigger bekerja, precision buruk, upward override buta**

**Yang bekerja:** reduction >=10%, below-cost, low-margin, dan cluster agregat.  
**Yang lolos:** diskon/override 5-8% yang tersebar; upward override 15%.  
**Noise:** 7 warning pada data normal karena promo/manual diskon sah.

Verdict: **effective for crude abuse, weak for realistic controlled abuse**.

Akar masalah:

- evidence hanya melihat list price vs unit price/discount; tidak ada reason, approval id, promotion id, atau actor capability context;
- reduction negatif (harga dinaikkan) tidak dimodelkan sama sekali;
- threshold count per UTC day mudah dihindari dengan dispersal.

Rekomendasi konseptual:

- capture discount reason/promotion id/approval id dalam immutable evidence;
- tambahkan explicit upward override rule: unit price > list price tanpa approval harus warning/critical tergantung capability;
- rolling 7/30-day aggregation dengan lower sensitivity, bukan hanya UTC day;
- scoring berbasis deviation dari harga normal item, bukan threshold flat global;
- pisahkan legitimate promo campaign dari manual override di read model.

### AF-03 reversal/void — **deteksi cluster bekerja, low-frequency evasion mudah**

**Yang bekerja:** rapid void, tiga dokumen void dalam satu hari, after-close void.  
**Yang lolos:** satu void pada hari pertama dan dua pada hari berikutnya, semua di luar rapid window.  
**Noise:** 6 rapid reversal legitimate pada baseline.

Verdict: **useful tripwire, easy to pace below threshold**.

Catatan evidence: unit observed tidak konsisten (`count`/`duration_ms` padahal nilai dihitung detik).

Rekomendasi konseptual:

- tambahkan rolling 7/30-day reversal rate per actor dan per terminal, dinormalisasi terhadap jumlah sale;
- tambahkan rule void-before-close dan void-after-refund correlation;
- capture reversal reason/type agar koreksi customer-facing tidak sama bobotnya dengan void mencurigakan;
- perbaiki unit evidence menjadi duration seconds/ms yang benar;
- put `after_close_reversal` under explicit policy control.

### AF-03 adjustment — **high-value/count detection bekerja, struktur grouping mudah dievade dan return restock menimbulkan noise**

**Yang bekerja:** adjustment high value dan repeated same-item count.  
**Yang lolos:** small adjustments tersebar dan split berdasarkan item/hari.  
**Noise probe:** tiga legitimate sellable return restocks untuk item/actor/day yang sama menghasilkan satu `af03.adjustment_frequency_or_value` finding, karena service merepresentasikan restock sebagai `type='adjust'` dengan note `sales_return:<reason>`.

Verdict: **double-edged: fraud cover dan false-positive source**.

Akar masalah:

- grouping mencakup `item_id`, jadi memecah shrinkage antar item menurunkan count dan value per grup;
- `windowHours` policy tidak dipakai; implementasi calendar day;
- legitimate return restock tidak dibedakan dari manual inventory write-down.

Rekomendasi konseptual:

- linkage eksplisit adjustment ke return line atau classification manual-vs-return;
- exclude atau downgrade pure restock yang konsisten dengan approved return, lalu evaluasi anomali pada return document itu sendiri;
- tambahkan cross-item rolling value aggregation per actor/location;
- implement `windowHours` as documented atau hapus field agar policy tidak berbohong;
- track negative adjustment ratio terhadap sales volume, bukan hanya absolute rows.

### AF-04 security/control events — **bekerja untuk probe langsung, tetapi sensitive-change severity perlu konteks**

Semua injected login burst, approval denied burst, sensitive permission change, dan clock rollback terdeteksi. Baseline juga menghasilkan satu critical untuk `auth.user.create` sah.

Verdict: **high recall for audit-visible events, context-poor severity**.

Rekomendasi konseptual:

- sensitive changes perlu approval/correlation context; tidak semua successful admin change layak critical fraud alert;
- tambahkan impossible-time/off-hours/device-change context sebagai score amplifier;
- pisahkan security monitoring dari fraud queue bila reviewer berbeda.

### AF-05 non-cash claim — **bukan fraud detector**

Tidak ada emitted scanner rule. `src/fraud/noncash-report.ts` hanya read model manual atas `fraud_sale_payment_evidence` untuk sale payment non-cash. Ia tidak membaca `refund_repayment_claims`.

Verdict: **reporting control, zero automated recall**.

Rekomendasi konseptual:

- tambahkan detector untuk refund repayment claims: unverified age, amount, count per actor/channel, missing external reference, duplicate claim;
- bedakan sale-payment reconciliation report dari refund repayment risk;
- expose verification status transitions sebagai immutable evidence agar scanner dapat menilai aging.

### AF-06 document integrity — **sangat baik untuk probe langsung, tetapi scope sempit**

Semua injected AF-06 integrity probes terdeteksi (3/3): inverse mismatch, hash mismatch, cash closure inconsistent. Clock rollback juga terdeteksi, tetapi melalui AF-04. Missing/multiple reversal juga ada sebagai rule tetapi tidak diinject karena sebagian shape sudah dicegah constraint database.

Verdict: **effective tamper-evidence layer, not sufficient fraud detection**.

Rekomendasi konseptual:

- pertahankan dan perluas integrity checks ke refund allocation arithmetic, payment allocation sum, dan sale document total invariants;
- alert pada evidence gaps yang tumbuh, bukan hanya coverage partial summary;
- pertimbangkan signed checkpoint/hash chain bila threat model mencakup DB writer yang dapat mengubah rows lama.

## 6. Blind spot terbesar, diranking

### P0 — Refund abuse tidak terlihat sama sekali

Evidence source: scanner `readFacts` hanya membaca cash sessions, sale line evidence, movements, sale documents, payment allocations, audit events. Tidak ada return/refund tables. Injected 7 refund scenarios semuanya undetected:

- anchored fake refund cash-out;
- large anchored refund claimed damaged tanpa inventory restock;
- empat no-reference cash refund schema-only;
- unverified external non-cash refund claim.

Ini adalah gap paling besar karena returns service sendiri sudah punya data exact-money yang kaya: receipt mode, original movement, condition, inventory movement, refund allocation, settlement kind, cash session, journal, approval, reason. Scanner hanya belum memakainya.

Rekomendasi rule baru yang perlu dievaluasi/backtest, bukan implementasi langsung:

1. refund count/value per actor+location rolling 1/7/30 hari;
2. cash refund amount share terhadap cash sales pada session yang sama;
3. refund tanpa restock untuk condition sellable atau damaged tanpa inspection note;
4. refund berulang untuk item/actor/customer/original sale yang sama;
5. refund ke channel berbeda dari pembayaran asli;
6. external repayment claim unverified melewati umur tertentu;
7. refund setelah close atau tepat sebelum close;
8. reason concentration/entropy rendah per actor;
9. serial-returner/customer-level scoring berdasarkan return rate rolling 12 bulan, terinspirasi fraud scoring reverse-logistics; no-receipt dan multiple returns same week menambah risk score.

Candidate threshold awal untuk backtest (bukan rekomendasi final produksi): warning pada >=3 refund docs atau >=Rp250.000/7 hari per actor-location; critical pada >=Rp1.000.000/7 hari atau damaged/no-restock high-value >=Rp50.000 tanpa approval. Threshold harus dikalibrasi terhadap volume toko.

### P0 — Cash integrity tidak independen

AF-01 hanya melihat selisih yang tercatat. Scanner tidak membuktikan bahwa expected cash sesuai payment/refund evidence. Fraudster yang mengubah counted cash atau menyeimbangkan theft melalui refund/void dapat membuat variance nol.

Rekomendasi: recomputation rule `af01.expected_cash_inconsistent` atau sejenisnya: expected drawer = opening + (cash sale allocations - sale change) - cash refunds + approved cash adjustments; flag bila stored expected/actual tidak cocok. Ini harus menjadi bagian evidence lineage, bukan hanya review manual.

### P1 — Low-and-slow evasion universal

Semua stealth instances lolos. Root cause bukan satu threshold buruk, melainkan model deteksi yang terlalu atomik:

- hari UTC bukan rolling window;
- grouping terlalu sempit (item/day/actor);
- threshold tunggal tanpa baseline volume;
- tidak ada cumulative risk score lintas rule.

Rekomendasi: multi-window cumulative scoring. Contoh konseptual: satu event kecil tidak alert, tetapi small variance + refund + void + adjustment oleh actor sama dalam 7 hari meningkatkan score. Ini mengurangi false positive dibanding sekadar menurunkan semua threshold.

### P1 — Upward price override benar-benar buta

Fraud tidak selalu menurunkan harga. Kasir dapat menaikkan harga dan mengambil selisih, terutama pada pelanggan tidak melek harga. Karena AF-02 hanya memproses `reduction > 0`, upward override 15% tidak menghasilkan finding apapun.

Rekomendasi: rule eksplisit untuk `unit_price != list_price` tanpa approval, dengan direction-aware severity. Upward override sebaiknya tidak menunggu threshold diskon.

### P1 — Evidence capture adalah single point of failure

Control probe: satu sale movement tanpa `fraud_sale_line_evidence` membuat coverage `partial` dan **zero AF-02 findings**, meskipun legacy movement menyimpan harga override. Scanner memang melaporkan coverage partial, tetapi tetap tidak ada finding.

Rekomendasi:

- tambahkan detector/evidence-gap finding berkecepatan tinggi ketika sale movement tidak punya evidence;
- pertimbangkan fallback conservative evaluation dari legacy columns hanya sebagai degraded mode, dengan label evidence quality jelas;
- monitor evidence gap rate per scan.

### P1 — Return restock noise memberi cover bagi fraud

Control probe: tiga legitimate restock adjustments menghasilkan satu adjustment finding. Ini berarti fraudster dapat menyembunyikan write-down jahat di antara retur normal, sementara reviewer menerima noise retur sebagai normal.

Rekomendasi: scanner harus memahami hubungan `sales_return_lines.inventory_movement_id`, bukan hanya movement type. Jangan hanya suppress; gunakan linkage untuk memisahkan restock legitimate dari manual adjustment dan untuk mendeteksi restock yang tidak konsisten dengan return document.

### P1 — Location override dan policy lineage rusak

Probe: policy root `af01.cash_variance` aktif, location override `enabled:false`; scanner tetap emit finding. Ini menunjukkan location override tidak diterapkan evaluator.

Empirical scan juga menunjukkan:

- `fraud_scan_runs.policy_version_id=NULL`
- `fraud_findings.policy_version_id=NULL` by insert shape
- `fraud_policy_versions` kosong

Rekomendasi: persist immutable policy version sebelum scan dan reference id itu pada scan/findings. Terapkan location override dengan inheritance yang sama seperti validator, atau hapus fitur override sampai evaluator mendukungnya.

### P2 — Policy/config mismatch kecil tetapi penting

- `af03.adjustment_frequency_or_value.windowHours` tidak dipakai.
- `af03.after_close_reversal` tidak configurable.
- policy key `af04.sensitive_audit_access` emit `af04.sensitive_change`; tidak fatal, tetapi matrix audit/config harus eksplisit.
- unit evidence rapid/after-close salah label.

Rekomendasi: tambahkan machine-readable rule inventory test yang membandingkan policy keys, emitted rule ids, threshold fields, dan observed units.

### P2 — Full-table scan membatasi operasionalisasi

`readFacts` memuat seluruh movements/audit/payments/sales ke memory. Pada dataset kecil ini cepat, tetapi desain ini akan menjadi bottleneck scan harian toko besar. Ini bukan gap detection utama, tetapi dapat memaksa scan jarang/jendela panjang sehingga recall praktis turun.

Rekomendasi: jadwalkan incremental/windowed scan dengan checkpoint yang benar, tetapi jangan mengorbankan immutable evidence completeness.

## 7. Rekomendasi prioritas

### P0 — Bangun refund fraud detection dulu

Prioritas tertinggi karena recall saat ini nol dan data domain sudah ada. Minimal rule set yang layak diuji:

1. `af07.refund_frequency_or_value`: count/value rolling per actor+location.
2. `af07.cash_refund_concentration`: cash refunds sebagai share cash sales/session.
3. `af07.refund_without_restock`: sellable/high-value refund tanpa inventory restock atau inspection evidence.
4. `af07.external_refund_unverified`: repayment claims aging/unverified.
5. `af07.refund_payment_mismatch`: refund channel/custody tidak cocok original payment.
6. `af07.refund_before_or_after_close`: refund timing around drawer close.
7. `af07.serial_return_pattern`: customer/item/actor recurrence, dengan score ala reverse-logistics.

### P0 — Perbaiki policy traceability

Sebelum tuning threshold, pastikan setiap finding dapat menjawab: policy version apa, location override apa, rule version apa. Tanpa itu hasil threshold tuning tidak auditable.

### P1 — Tambahkan independent cash reconciliation

AF-01 harus berhenti bergantung pada self-reported variance. Recompute expected cash dari immutable financial evidence dan gunakan refund/void linkage sebagai risk amplifier.

### P1 — Rework AF-02 berbasis context, bukan hanya threshold

- capture promotion/discount reason/approval;
- detect upward override;
- rolling windows dan per-item price deviation;
- kalibrasi threshold menggunakan baseline normal per store.

### P1 — Rework adjustment semantics

- classify return restock vs manual adjustment;
- implement rolling window;
- aggregate cross-item value;
- use negative adjustment ratios, not just absolute count.

### P1 — Ubah alert pipeline menjadi risk scoring bertahap

Jangan hanya menurunkan thresholds. Gabungkan weak signals lintas rules:

- small variance + refund cash + reversal + adjustment actor sama;
- off-hours/device anomaly;
- repeated below-threshold behavior;
- missing evidence/coverage degradation.

### P2 — Noise reduction

- reversal reason dan operational context;
- promo-aware suppression;
- sensitive change approval context;
- severity tuning supaya hygiene alerts tidak membanjiri fraud queue.

### P2 — Perluas AF-06 invariant checks

Tambahkan checks untuk payment allocation sums, refund allocation arithmetic, return line arithmetic, journal linkage, dan evidence missing rates.

## 8. Reproduksibilitas dan artefak

Artefak sandbox berada di luar repo sesuai instruksi: `../fraud-audit-sandbox/` relatif terhadap root parent worktree pada mesin audit. Artefak tidak di-commit karena berisi SQLite besar dan harness eksperimental.

Verifikasi yang dijalankan:

- `node fraud-audit-sandbox/audit-harness.mjs` — pass
- `node fraud-audit-sandbox/validate-results.mjs` — pass
- `npm run verify` — pass, 1.724 tests
- rerun deterministic fingerprint comparison — pass, injected fingerprint tetap `d9fde0c790010c162ffb49884b21b4f8f5d685b53f2cf491f38fd00b839ba467`

Control probes:

| Probe | Result |
|---|---|
| sale movement tanpa sale-line evidence | coverage `partial`, AF-02 findings `0` |
| 3 legitimate return restock adjustments same actor/item/day | 1 `af03.adjustment_frequency_or_value` finding |
| location override disables AF-01 | finding tetap emitted, override ignored |

## 9. Kesimpulan

Rules saat ini adalah fondasi yang baik untuk immutable evidence dan tamper detection, tetapi belum cukup untuk fraud operasional nyata. Mereka menangkap pola besar yang memang dirancang melampaui threshold; mereka tidak menangkap refund abuse sama sekali dan dapat dihindari dengan pacing sederhana. Noise promo dan reversal operasional juga cukup tinggi untuk menciptakan alert fatigue.

Keputusan engineering berikutnya sebaiknya bukan “turunkan semua threshold”. Prioritas yang lebih benar:

1. direct refund detection;
2. policy/version/override correctness;
3. independent cash reconciliation;
4. context-aware discount/override detection;
5. rolling multi-signal risk scoring;
6. return-aware adjustment classification.

Semua rekomendasi di atas sengaja berhenti di level desain/threshold candidates. Implementasi harus melalui spec, backtest pada dataset berlabel, dan review threshold terhadap false-positive cost.
