> **Status arsip: SUPERSEDED — digantikan oleh [Adversarial Review Round 10](adversarial-review-round10-2026-12.md).** Round 10 memverifikasi control-DDL bypass dan backup-lane coherence closed dalam scope/threat model yang didokumentasikan, tetapi runbook masih stale dan blocker two-CLI RB-01 tetap open. Dokumen ini dipertahankan sebagai evidence historis dan bukan current gate verdict.

# Adversarial Review Round 9 — Verifikasi Penutup Exact-Money Endgame

**Tanggal audit:** 2026-12  
**HEAD yang diaudit:** `364296bd1942b45d9098650f2496af98a65dcaf9` (`origin/main` pada saat audit)  
**Sifat audit:** read-only terhadap kode produksi. Semua probe ditulis/dijalankan di temporary directory di luar repo; tidak ada file implementasi produksi yang diubah.

## 0. Ringkas verdict

| Finding | Verdict round 9 | Alasan singkat |
|---|---|---|
| R8-01 continuity precondition semantics shallow | **CLOSED** | Probe C shallow artifact sekarang ditolak; penghapusan `activation`, `operation`, `enforcement`, `replayMerge`, `release`, `finalPrimary`, dan nested `proof` semuanya fail-closed. |
| R8-02 backup lane schema numeric-only | **CLOSED** | Numeric stamp `901..905` pada base-shape database ditolak sebagai `schema_number_only`; genuine lane chain diterima dan beberapa structural forgery ditolak. Residual coherence limitation dicatat sebagai R9-02. |
| R8-03 provenance marker self-attested / gate procedural | **PARTIAL** | Evidence-step entrypoint menegakkan provenance dan cross-installation artifact copy gagal end-to-end, tetapi primitive marker-copy masih pass by design, dan control-DDL steps baru dapat memutasi schema tanpa artifact-root/provenance/owner verification (R9-01). |
| R8-04 continuity replay release proof attestation-only | **CLOSED** | Release activation sekarang menyimpan structured proof, mem-parse proofHash canonical, dan me-revalidate proof terhadap journal + database state saat release; attestation-only audit dan tampered journal ditolak dalam eksekusi. |
| R8-05 EM-7 writer-exclusion flaky boundary | **CLOSED** | Assertion sekarang interval-overlap based; test file EM-7 pass deterministik 5/5 run, termasuk writer-exclusion test. |

**Verdict akhir untuk production migration window: `NO-GO`.**

Alasan penentu:

1. **R9-01 HIGH** — packaged production migration entrypoint masih memiliki mutation path `em9-control-ddl`/`em10-control-ddl` yang tidak memakai artifact root, tidak menjalankan provenance gate, dan tidak memverifikasi actor sebagai owner aktif. Dalam eksekusi nyata actor literal `not-an-owner` berhasil memajukan schema `903→904` dan `904→905` dengan output `status: pass`.
2. **R8-06 tetap OPEN** — runbook produksi masih menarget HEAD lama `bc1d7e887efb3171a7dd16997b57e578b576c8e8`, sedangkan HEAD aktual adalah `364296bd1942b45d9098650f2496af98a65dcaf9`; runbook juga masih menyatakan belum ada packaged CLI migration executor, padahal `src/db/exact-money-production-migration.ts` sekarang ada dan merupakan surface yang diaudit ini.
3. R9-02 memperlihatkan “report coherence” backup lane masih presence/format-level, bukan integrity/coherence penuh. Ini bukan blocker numerik R8-02, tetapi tidak boleh digambarkan sebagai anti-forgery proof.

`npm run verify` pass penuh (`1566/1566`) pada HEAD audit; itu evidence regression umum, tetapi tidak menutup boundary adversarial di atas.

## 1. Setup dan verification umum

Perintah yang dijalankan pada HEAD audit:

```powershell
npm ci --ignore-scripts
npm run verify
```

Hasil akhir:

```text
npm run verify exit=0
tests 1566
pass 1566
fail 0
exact-money static guard: ok (229 files scanned, 41 baselined legacy debt entries)
```

Catatan audit: worktree awal tidak memiliki dependency `typescript`, sehingga direct static guard/operator test awal gagal module resolution sebelum `npm ci`. Setelah dependency diinstal, hasil di atas adalah hasil yang valid pada HEAD yang sama.

Focused suites yang juga dieksekusi:

```text
node --test tests/drill/drill-evidence.test.ts       exit=0, pass 10/10
node --test tests/backup-lane-schema.test.ts         exit=0, pass 12/12
node --test tests/exact-money-operator-entrypoint.test.ts exit=0, pass 10/10
node --test tests/drill/continuity-runtime.test.ts   exit=0, pass 1/1
```

## 2. R8-01/R8-04 — Probe C continuity artifact

### 2.1 Eksekusi repro

Saya membuat probe temporary yang memakai fixture drill valid secara byte-hash/binding/window, lalu memodifikasi hanya continuity artifact dan menyegel ulang bundle hash dengan `writeExactMoneyDrillEvidenceBundle`. Control artifact yang tidak dimodifikasi tetap **ACCEPTED**, sehingga harness memang menguji validator yang benar.

Hasil aktual:

| Case | Outcome | Reject reason/inti penolakan |
|---|---|---|
| control-valid | ACCEPTED | — |
| probe-c-shallow round 8 | REJECTED | `continuity drill activation must be an object` |
| missing-activation | REJECTED | `continuity drill activation must be an object` |
| missing-operation | REJECTED | `continuity drill operation must be an object` |
| missing-enforcement | REJECTED | `continuity drill enforcement must be an object` |
| missing-replayMerge | REJECTED | `continuity drill replayMerge must be an object` |
| missing-release | REJECTED | `continuity drill release must be an object` |
| missing-finalPrimary | REJECTED | `continuity drill finalPrimary must be an object` |
| missing-replay-proof | REJECTED | `continuity drill replayMerge proof must be an object` |
| false-journal-chain | REJECTED | `does not prove a valid journal hash chain` |
| semantic-hash-unbound | REJECTED | `operation semantic hash is not bound to the replay proof` |
| corrupt-proof-hash | REJECTED | `proof hash does not match its canonical proof payload` |
| rowcount-double-count-resealed | REJECTED | `does not prevent duplicate replay rows` |
| false-semantic-equality-resealed | REJECTED | `does not prove semantic equality` |
| wrong-journal-head-resealed | REJECTED | `proof head is not the final commit entry hash` |

`resealed` berarti saya menghitung ulang `proofHash` canonical setelah mengubah payload, sehingga penolakan bukan hanya efek hash mismatch trivial.

### 2.2 Bukti implementasi/runtime

Validator sekarang mewajibkan journal hash chain, consumption, semantic equality, double-counting prevention, structured `proof`, binding activation/incarnation/journal, canonical proof hash, operation rows, release owner, dan final integrity (`src/drill/exact-money-evidence.ts:152-178`).

Runtime continuity test yang dieksekusi pass dan secara eksplisit membuktikan empat hal penting:

1. audit event `backup.continuity_replay_merge` yang hanya attestation tidak memenuhi release blocker;
2. journal hilang ditolak oleh `recordContinuityReplayMerge`;
3. tampered journal membuat `continuityActivationReleaseBlocker` gagal lagi walaupun audit success sudah ada;
4. setelah bytes journal dikembalikan dan proof aktual cocok dengan database state, blocker menjadi `null` dan owner release berhasil.

Eksekusi:

```text
node --test tests/drill/continuity-runtime.test.ts
exit=0
pass 1/1
```

### 2.3 Verdict

- **R8-01: CLOSED.**
- **R8-04: CLOSED.**

Boundary honesty: drill artifact tetap evidence terformat, bukan cryptographic proof atas proses drill yang dieksekusi; artifact yang sengaja dibuat lengkap oleh pihak yang memahami format masih merupakan attestation. Namun serangan round 8 yang shallow/tanpa replay proof sekarang memang tertutup, dan release runtime tidak lagi mempercayai audit success saja.

## 3. R8-02 — Probe B backup lane numeric-only

### 3.1 Eksekusi repro langsung

Probe temporary membuka base-shape identity database, menjalankan hanya `PRAGMA user_version = <lane>`, lalu memanggil production protected backup path `createProtectedBackup` dengan key/catalog valid.

Hasil aktual:

| Case | Classification | Backup outcome |
|---|---|---|
| numeric-901 | `schema_number_only` | REJECTED |
| numeric-902 | `schema_number_only` | REJECTED |
| numeric-903 | `schema_number_only` | REJECTED |
| numeric-904 | `schema_number_only` | REJECTED |
| numeric-905 | `schema_number_only` | REJECTED |
| boundary-23 | `base_schema` | classification base |
| boundary-900 | `unsupported_schema` | classification unsupported |
| boundary-906 | `unsupported_schema` | classification unsupported |

Contoh error untuk 901..905:

```text
backup schema <901..905> is schema_number_only: missing lane table exact_money_migration_reports; ...
```

### 3.2 Variasi forgery structural yang dieksekusi dalam suite repo

`node --test tests/backup-lane-schema.test.ts` pass 12/12. Coverage yang relevan mencakup:

- genuine chain EM-6→EM-10 diterima pada lane states yang benar;
- real lane chain dengan satu column-level migration evidence dihapus ditolak;
- genuine EM-8 prefix yang distempel numerik ke 904 ditolak;
- active cutover marker yang tidak chained ke immutable activation report ditolak;
- dual-write lane tanpa exact stock projection ditolak;
- EM-7 report tanpa payment-channel policy hash ditolak;
- malformed lane evidence table tidak melempar raw SQLite error dan tidak diterima;
- extra immutable activation report di luar authority marker chain ditolak;
- unsupported schema numbers tidak dilabeli lane-aware.

### 3.3 Residual coherence probe

Saya juga mengubah evidence pada genuine EM-6 lane setelah migration:

| Mutation pada genuine EM-6 lane | Classification setelah mutation | Protected backup |
|---|---|---|
| control tanpa mutation | `exact_money_lane_verified/em6_conversion` | ACCEPTED |
| `target_hash` column report diganti ke valid hex `00..00` | tetap `exact_money_lane_verified/em6_conversion` | ACCEPTED |
| scan/converted/already/null counts dibuat `0` | tetap `exact_money_lane_verified/em6_conversion` | ACCEPTED |
| report `row_count` dibuat `999999999` | tetap `exact_money_lane_verified/em6_conversion` | ACCEPTED |

Ini tidak membuka kembali numeric-only bug: schema operational lane pada probe memang genuine. Tetapi ini membuktikan validator tidak memvalidasi isi report/column evidence secara integrity-complete; ia terutama memvalidasi presence, format, shape, marker chain, dan selected cross-links. Saya catat sebagai **R9-02**, bukan sebagai alasan membuka kembali numeric-stamp repro yang memang sudah tertutup.

### 3.4 Verdict

- **R8-02: CLOSED** untuk serangan numeric-only 901..905 dan structural forgery yang diminta.
- Residual: jangan mempresentasikan lane verification sebagai cryptographic/anti-tamper evidence atas isi migration report; lihat R9-02.

## 4. R8-03 — Probe A provenance dan entrypoint boundary

### 4.1 Primitive copy-marker lintas instalasi

Probe temporary menulis artifact manual tanpa observasi apa pun. Hasil aktual pada provenance primitive:

| Case | Outcome |
|---|---|
| donor-marker-control installation A | ACCEPTED |
| foreign artifact installation B tanpa marker | REJECTED (`production generator provenance missing`) |
| foreign artifact installation B dengan marker disalin dari installation A | **ACCEPTED** |
| foreign artifact installation C dengan marker disalin lalu binding/body diedit | **ACCEPTED** |

Jadi serangan primitive round 8 masih reproducible: generator marker tetap self-attested dan copyable. Bedanya, threat model sekarang eksplisit:

```text
The generator marker is an anti-test-helper and anti-accidental-bypass provenance indicator ...;
it is not anti-forgery evidence and is intentionally not a signing/key-binding security boundary.
```

Karena round 8 mengizinkan closure melalui documented boundary, saya tidak memakai fakta ini sendirian sebagai OPEN. Namun ini harus dipahami apa adanya: **marker bukan bukti authenticity**.

### 4.2 End-to-end copy artifact lintas instalasi

Saya membuat evidence EM-6 nyata pada `installation-A`, lalu menjalankan packaged migration entrypoint terhadap `installation-B`:

| Case | Exit | Schema target | Error |
|---|---:|---:|---|
| artifact root installation A disalin byte-for-byte ke target installation B | 1 | tetap 23 | `no valid passing restore-file drill verification is durable for the artifact-bound backup` |
| semua `installationId` artifact hasil copy diedit menjadi installation B | 1 | tetap 23 | error yang sama |

Kontrol positif: generation menghasilkan backup id nyata dan 7 canonical artifacts. Jadi copy artifact root lintas instalasi, apa adanya, tidak cukup untuk migration end-to-end.

Test repo yang dieksekusi juga membuktikan ordering gate pada evidence step: jika `semantic_snapshot.json` kehilangan object `generator`, `src/db/exact-money-production-migration.ts --step em6-migrate` gagal sebelum DDL dan schema tetap 23; setelah bytes asli dikembalikan, runner pass dan schema menjadi 901 (`tests/exact-money-operator-entrypoint.test.ts`, test packaged entrypoint, pass dalam 10/10 suite).

### 4.3 Boundary baru yang tidak tertutup

`src/db/exact-money-production-migration.ts` memiliki dua cabang berbeda:

- evidence steps memanggil `loadArtifacts(...)`, dan `loadArtifacts` memanggil `assertExactMoneyProductionEvidenceProvenance` (`lines 61-67,117`);
- control steps `em9-control-ddl` dan `em10-control-ddl` kembali lebih awal pada `lines 90-115` dan tidak memakai artifact root/provenance gate sama sekali.

Pada control step, CLI hanya meminta string `--actor-user-id` dan `--predecessor-hash`. Hash predecessor bukan secret karena tersimpan di database lane. Actor tidak diverifikasi sebagai user/owner aktif.

Eksekusi nyata:

```text
em9-control-ddl --actor-user-id not-an-owner --predecessor-hash <em8ReportHash>
exit=0
stdout status=pass, schemaVersion 904, controlState em9-dormant-created
schema before/after: 903 -> 904
```

dan:

```text
em10-control-ddl --actor-user-id not-an-owner --predecessor-hash <em9ActivationReportHash>
exit=0
stdout status=pass, schemaVersion 905, controlState em10-dormant-created
schema before/after: 904 -> 905
```

Negative control dengan hash salah untuk EM-10 gagal (`EM-10 migration requires active EM-9 exact authority`), jadi ini bukan test path yang tidak memeriksa apa pun; masalahnya adalah predecessor hash saja tidak menggantikan provenance/owner/evidence boundary.

### 4.4 Verdict

- **R8-03: PARTIAL.**
  - evidence-step packaged entrypoint nyata dan gate dijalankan sebelum DDL;
  - threat model anti-forgery sekarang eksplisit;
  - artifact copy lintas installation yang tidak didukung durable backup evidence gagal end-to-end;
  - tetapi marker-copy primitive masih pass by design, dan control-DDL migration path tidak berada di boundary yang sama.

## 5. R8-05 — EM-7 writer-exclusion determinisme

Test writer sekarang mencatat intervals untuk seluruh outcome, bukan hanya transition event pertama. Assertion penting:

- `counts.ok > 0` membuktikan database memang writable di luar lock;
- `counts.busy > 0` membuktikan writer benar-benar ditolak selama migration;
- overlap dihitung sebagai irisan interval `busy` dengan `[migrationStartedAt, migrationFinishedAt]`;
- final interval harus `ok`, membuktikan lock released.

Eksekusi 5x:

```text
node --test tests/exact-money-em7-migration.test.ts
```

| Run | Exit | Tests | Pass | Fail | Writer-exclusion test |
|---:|---:|---:|---:|---:|---|
| 1 | 0 | 17 | 17 | 0 | pass |
| 2 | 0 | 17 | 17 | 0 | pass |
| 3 | 0 | 17 | 17 | 0 | pass |
| 4 | 0 | 17 | 17 | 0 | pass |
| 5 | 0 | 17 | 17 | 0 | pass |

Durasi writer test sekitar 0.99–1.08 detik pada setiap run; tidak ada missing transition/flap. **R8-05: CLOSED.**

## 6. Regression/new findings round 9

### R9-01 HIGH — control-DDL production migration bypasses provenance/evidence/owner boundary

**Status:** OPEN  
**Introduced/expanded by:** `fix: enforce exact-money production provenance gate` wave, karena packaged CLI baru kini menjadi migration surface resmi tetapi memiliki cabang control yang tidak gated.

Fakta eksekusi sudah dijelaskan di §4.3. Ringkasnya:

```json
{
  "case": "em9-control-ddl-no-artifact-root-nonowner-actor",
  "exit": 0,
  "schemaBefore": 903,
  "schemaAfter": 904,
  "actor": "not-an-owner"
}
```

```json
{
  "case": "em10-control-ddl-no-artifact-root-nonowner-actor",
  "exit": 0,
  "schemaBefore": 904,
  "schemaAfter": 905,
  "actor": "not-an-owner"
}
```

Mengapa ini material walaupun state masih dormant:

1. schema produksi berubah dan POS dapat masuk maintenance/non-operational contract;
2. tidak ada reverse SQL downgrade; rollback berarti restore backup;
3. actor audit/evidence dapat ditulis sebagai string arbitrer;
4. kontrol DDL adalah bagian migration production, jadi klaim “entrypoint adalah boundary wajib” belum benar untuk semua mutation path.

Fix minimum yang saya rekomendasikan:

- control-DDL harus memverifikasi `--actor-user-id` terhadap active owner/session/device seperti operator generator, atau menerima actor hanya dari evidence artifact yang sah;
- control-DDL harus memerlukan artifact/proof paket predecessor yang sesuai (misalnya evidence paket EM-8 untuk EM-9 control, evidence aktivasi EM-9 untuk EM-10 control), atau boundary alternatif yang secara eksplisit didokumentasikan dan diuji;
- negative tests harus membuktikan non-owner/missing artifact/missing provenance tidak dapat menjalankan control DDL melalui packaged entrypoint.

### R9-02 MEDIUM — backup-lane “report coherence” masih presence/format-level

**Status:** FIXED in this worktree, 2026-12-13; residual threat-model boundary documented below.
**Introduced/expanded by:** `fix: verify exact-money backup lane coherence` wave.

Lane classifier sekarang jauh lebih kuat terhadap numeric-only stamping dan structural deletion. Tetapi report rows dan column evidence rows tidak immutable dan validator tidak memvalidasi isi semantically. Pada genuine EM-6 lane, valid-hex target hash/count/row-count dapat diubah tanpa mengubah classification atau backup acceptance.

Ini bukan bypass numeric stamp dan tidak membuat shape palsu menjadi shape nyata. Namun dokumentasi/klaim “report coherence” harus dikurangi atau validator harus diperkuat. Minimal:

- pertimbangkan immutable triggers untuk report/column evidence jika memang evidence dimaksudkan durable;
- validasi arithmetic internal yang memang dapat divalidasi (`scanned = converted + alreadyExact + nullPreserved + rejected`, non-negative counts, dsb.);
- dokumentasikan bahwa report hash adalah attestation operasional, bukti integritas migration-time bukan anti-tamper database-level proof.

**Resolution note:** implementasi fix menambahkan immutable update/delete triggers untuk migration report dan column evidence, mewajibkan trigger itu ada dan berupa satu unconditional `BEFORE ... SELECT RAISE(ABORT, ...)`, menolak negative/non-integer counts, memvalidasi arithmetic count partition, cross-check report row count terhadap column evidence, dan pada schema EM-6 merekalkulasi count/source hash/target hash/report hash dari live frozen dual-write state. Pada lane EM-7+ data input EM-6 sudah di-transform/di-drop, sehingga evidence lama divalidasi sebagai durable chained evidence melalui immutability, arithmetic, schema transition, dan hash linkage; ini tidak diklaim sebagai live recomputation penuh. Trigger SQLite lokal tetap bukan signature anti-forgery terhadap attacker yang menguasai file/host atau melakukan offline binary rewrite.

### R8-06 tetap OPEN — runbook/operator documentation stale dan kini kontradiktif dengan fix wave

Ini bukan finding baru, tetapi tetap menjadi blocker migration window dan sekarang kontradiksinya lebih tajam:

- runbook target HEAD: `bc1d7e887efb3171a7dd16997b57e578b576c8e8`;
- HEAD audit/origin/main: `364296bd1942b45d9098650f2496af98a65dcaf9`;
- runbook menyatakan repository belum memaketkan CLI migration executor terpisah dan memakai harness Appendix A/B;
- pada HEAD audit packaged executor `src/db/exact-money-production-migration.ts` sudah ada dan justru memiliki boundary bug R9-01.

Runbook secara eksplisit menyatakan tidak berlaku bila HEAD berbeda. Karena HEAD memang berbeda, tidak ada operator runbook valid untuk window produksi.

## 7. Final adjudication

Progress fix wave nyata dan substansial:

- Probe C shallow continuity artifact tidak lagi pass.
- Numeric-only lane stamps tidak lagi menjadi backup precondition.
- Packaged evidence-step entrypoint ada dan menolak artifact tanpa provenance sebelum DDL.
- Release continuity tidak lagi attestation-only.
- EM-7 writer-exclusion test stabil dalam 5 eksekusi.
- Full verification pass 1566/1566.

Tetapi audit ini diminta untuk menilai production migration window, bukan sekadar apakah unit/integration suite hijau. Dua blocker tetap menentukan:

1. **NO-GO karena R9-01:** ada production mutation path di packaged entrypoint yang tidak berada dalam provenance/evidence/owner boundary.
2. **NO-GO karena R8-06:** tidak ada runbook valid untuk HEAD final; dokumen operator menarget commit lama dan mengajarkan harness yang tidak lagi sesuai implementasi.

**Final verdict: `NO-GO`. Jangan membuka production migration window pada `364296b`.**  
Window dapat dinilai ulang setelah minimal R9-01 ditutup, runbook diregenerasi pada HEAD final yang benar, dan probe control-DDL/provenance/backup/continuity di atas dieksekusi ulang pada HEAD tersebut.
