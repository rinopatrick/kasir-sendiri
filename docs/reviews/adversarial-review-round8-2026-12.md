> **Status arsip: SUPERSEDED — digantikan oleh [Adversarial Review Round 9](adversarial-review-round9-2026-12.md).** Round 9 memverifikasi continuity semantics, backup numeric-only lane, release-proof, dan writer-exclusion flake closed, tetapi provenance/gate masih partial dan control-DDL bypass baru ditemukan. Dokumen ini dipertahankan sebagai evidence historis dan bukan current gate verdict.

# Adversarial Review Round 8 — Closure Verification Round-7 Required Blockers

Review HEAD: `bc1d7e887efb3171a7dd16997b57e578b576c8e8` (`origin/main`). Lane read-only terhadap source; hanya dokumen ini yang ditambahkan. Worktree awal tidak memiliki `node_modules`, jadi `npm ci --ignore-scripts --no-audit --no-fund` dijalankan; `node_modules/` ignored dan bukan source change.

## 0. Keputusan akhir

**NO-GO untuk production migration window.**

Closure nyata sudah terjadi pada EM-8/9/10 write-exclusion epoch, exact-only boot + HTTP POS smoke, durable posture EM-10, production evidence generator, dan continuity drill file-backed. Namun window belum boleh dibuka karena:

1. **Blocker 8 / R7-05 OPEN:** runbook/capability matrix secara eksplisit masih baseline historis `ff887f5`, bukan regenerated HEAD final; dokumen bahkan masih menyatakan final operator entrypoint tidak ada.
2. **Blocker 5 / P0-5 PARTIAL:** backup/verify/drill lane-aware hanya numeric. Database base-shape yang distempel `PRAGMA user_version=901..905` diterima sampai protected backup + restore drill pass dan diberi manifest schema lane tersebut.
3. **Blocker 4 / P0-4 PARTIAL:** continuity drill nyata sudah pass, tetapi exact-money drill precondition validator menerima continuity artifact tanpa replay journal, semantic equality, atau activation-release proof.
4. **Blocker 3 / R7-03 PARTIAL:** production artifact generator ada dan test-helper dibedakan oleh gate, tetapi provenance marker copyable/self-attested dan gate belum merupakan enforcement boundary yang terintegrasi pada eksekusi migration production.

## 1. Evidence eksekusi

Commands yang dieksekusi pada `bc1d7e8` setelah dependency install:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck -- --pretty false
npm run check:exact-money-static
node --test \
  tests/exact-money-em8-migration.test.ts \
  tests/exact-money-em9-cutover.test.ts \
  tests/exact-money-em10-retirement.test.ts \
  tests/exact-money-chain-integration.test.ts \
  tests/exact-money-operator-entrypoint.test.ts \
  tests/exact-money-schema-boot-contract.test.ts \
  tests/exact-money-server-boot-smoke.test.ts \
  tests/backup-lane-schema.test.ts \
  tests/drill/drill-evidence.test.ts \
  tests/drill/continuity-runtime.test.ts
npm run verify
```

Hasil aktual:

- `typecheck=0`, `static=0`, targeted tests `exit=0`.
- Full `npm run verify` pertama: **1556/1557 pass, 1 fail** pada `tests/exact-money-em7-migration.test.ts:317` dengan `no database-level writer denial inside the migration window`.
- Investigasi failure: probe hanya mencatat transition (`events.push` hanya ketika outcome berubah, `tests/exact-money-em7-migration.test.ts:140-145`); busy terakhir tercatat 1 ms sebelum window dan ok berikutnya 6 ms sesudah window, sehingga tidak ada transition di dalam window walau lock bekerja.
- Isolated rerun: `node --test tests/exact-money-em7-migration.test.ts` pass 17/17; dua rerun test tunggal writer-exclusion pass. Full `npm run verify` kedua pass **1557/1557** (`verify2_exit=0`). Adjudication: ini flaky timing/boundary artifact pada test, bukan regression write exclusion, tetapi tetap finding test reliability.

### Probe A — provenance generator dapat dipalsukan sebagai marker

Temporary script di luar repo menulis JSON manual tanpa observasi apa pun, hanya menyalin object `generator` production, lalu memanggil provenance gate. Output aktual:

```json
{"handWrittenWithoutObservationAccepted":true,"gate":"passed"}
```

Penyebab: `isExactMoneyProductionGeneratedArtifact` hanya membandingkan field JSON `generator` (`src/db/exact-money-operator-entrypoint.ts:497-504`); `assertExactMoneyProductionEvidenceProvenance` hanya memanggil test itu untuk setiap artifact (`src/db/exact-money-operator-entrypoint.ts:509-515`). Ini bukan signature/authenticity proof.

### Probe B — lane schema numeric-only diterima sebagai backup valid

Temporary script membuka database base identity test, menjalankan hanya `PRAGMA user_version = 905`, lalu memanggil production protected path `createProtectedBackup` dengan key/catalog fixture valid. Output aktual:

```json
{
  "coherence": {"kind":"exact-money-incomplete","schemaVersion":905},
  "outcome": {"accepted":true,"schemaVersion":905,"backupId":"9f17ed53-5fbe-4a28-8fc0-c407a463d728"}
}
```

Test repo sendiri melembagakan perilaku ini: satu base-shape `openIdentityTestDb` distempel berulang `PRAGMA user_version = 901..905` dan setiap kali menjalankan `createAndDrill` sampai pass (`tests/backup-lane-schema.test.ts:81-88`). Penyebab langsung: protected path hanya memakai `databaseSchemaVersion` + numeric `isBackupAwareSchemaVersion` (`src/backup/protected-service.ts:281-282`; pola sama di `src/backup/service.ts:197-199`). Restore drill hanya membandingkan numeric scratch/manifest/current (`src/backup/restore-drill.ts:186-193`), bukan marker/report/schema shape lane.

### Probe C — continuity precondition dapat pass tanpa replay/release proof

Temporary script memakai fixture drill yang valid secara hash/binding/window, tetapi continuity artifact hanya berisi tiga field enforcement. Output aktual:

```json
{
  "validatorAccepted": true,
  "error": null,
  "continuityEvidenceKeys": [
    "ownerOnlyReleaseProved",
    "counterSalesWithMarkerProductionEnforcement",
    "sensitiveAdminBlockedByContinuity"
  ],
  "requiresJournalChainValid": false,
  "requiresSemanticEquality": false,
  "requiresActivationReleased": false
}
```

Ini bukan hipotesis: validator continuity memang hanya memeriksa tiga field tersebut (`src/drill/exact-money-evidence.ts:134-139`), dan helper canonical test menulis continuity artifact persis hanya dengan tiga field itu (`tests/helpers/exact-money-drill-evidence.ts:92-96`).

### Probe D — variasi journal-mode flip di celah posture→epoch

Probe SQLite terpisah mencoba koneksi kedua membalik database WAL ke DELETE selagi handle pertama terbuka. Output aktual:

```json
{"flip":"error:database is locked","aMode":"wal","bMode":"wal"}
```

Jadi variasi `journal_mode` flip sederhana tidak berhasil pada SQLite ini. Ini tidak menghapus catatan hardening bahwa EM-10 posture dicek sebelum epoch, tetapi tidak saya klaim sebagai exploit.

## 2. Verdict per blocker round-7 §6

| §6 blocker | Verdict | Evidence utama |
|---|---|---|
| 1. EM-8 writer race satu write-exclusion epoch | **CLOSED** | validation, mapping/transition validation, credit snapshot, rebuild, report berada dalam migration callback dalam `BEGIN IMMEDIATE`; deterministic race test pass. |
| 2. exact-only boot + POS smoke post-EM-10 | **CLOSED** | server child process boot pada file DB post-chain; HTTP login → open drawer → exact sale → close pass. |
| 3. production operator entrypoint/artifact generator final | **PARTIAL** | generator file-backed nyata ada dan chain test memakainya unmodified; test-helper tanpa generator ditolak gate. Namun marker provenance copyable dan gate masih procedural/tidak terintegrasi sebagai execution boundary. |
| 4. continuity activation/release dan drill bukan `blocked_gap` | **PARTIAL** | corruption→activation→marked operation→journal replay→owner release pass pada drill nyata; tetapi precondition validator tidak mewajibkan replay/journal/release proof. |
| 5. backup/verify/drill lane-schema-aware 901..905 | **PARTIAL** | lane nyata pass dan 906 ditolak; stamped base-shape 901..905 juga pass backup+drill. |
| 6. durable posture EM-10 execution boundary | **CLOSED** | production execution menolak in-memory/non-WAL/non-FULL/unlocked/raw handle; production runtime memakai durable process-locked handle. |
| 7. EM-9/EM-10 validation dalam epoch/kontrol setara | **CLOSED** | precondition/readiness validation terjadi setelah `BEGIN IMMEDIATE`; deterministic writer-before-epoch tests pass. |
| 8. regenerate runbook/capability matrix HEAD final | **OPEN** | runbook sendiri menyatakan matrix baseline historis `ff887f5` dan wajib regenerate. |

## 3. Detail adversarial per blocker

### 3.1 Blocker 1 — EM-8 race — CLOSED

`runExactMoneyEm8Migration` menempatkan `validatePreconditions`, `validateMappings`, `validateApprovalTransitions`, dan keempat `readCreditTable` dalam migration callback (`src/db/exact-money-credit-policy-migration.ts:533-554`). `applyMigrations` memperoleh `BEGIN IMMEDIATE` sebelum callback (`src/db/schema.ts:757-785`). Validator membandingkan semantic snapshot artifact dengan live database (`src/db/exact-money-precondition-artifacts.ts:131-135`).

Race test menginjeksi writer commit tepat sebelum epoch; migration gagal, schema tetap 902, nilai writer `60000000` survive, dan object EM-8 tidak setengah-commit (`tests/exact-money-em8-migration.test.ts:235-277`). Race yang sama ditutup untuk EM-9 activation (`tests/exact-money-em9-cutover.test.ts:117-165`) dan EM-10 retirement (`tests/exact-money-em10-retirement.test.ts:284-325`). Writer sesudah epoch tidak dapat commit karena SQLite write lock; real concurrent-writer probe EM-7 pass pada isolated rerun. Saya tidak menemukan variasi race baru yang mengalahkan boundary ini.

### 3.2 Blocker 2 — boot dan POS smoke post-EM-10 — CLOSED

`tests/exact-money-server-boot-smoke.test.ts` membangun database file-backed sampai `user_version=905` memakai durable handle, menutup handle, spawn `src/server/index.ts` sebagai process terpisah, login HTTP, lalu:

- `POST /api/drawer/open` status 201 dengan `openingFloatMinor=10000000` (`tests/exact-money-server-boot-smoke.test.ts:102-104`);
- `POST /api/sales` exact (`qtyExact`, `unitPriceMinor`, `amountMinor`) status 201, total/tendered `375000`, change `0` (`tests/exact-money-server-boot-smoke.test.ts:106-116`);
- `POST /api/drawer/close` status 201 dan expected/counted/difference exact (`tests/exact-money-server-boot-smoke.test.ts:118-122`).

Ini memang HTTP/TCP, bukan direct service call. Boot contract juga membedakan intermediate maintenance lanes, dormant EM-9/EM-10, active EM-9, retired EM-10, dan incoherent marker (`tests/exact-money-schema-boot-contract.test.ts:60-120`; classifier di `src/runtime/schema-contract.ts:79-115`). Smoke tidak mencakup browser UI atau multi-user soak; itu hardening tambahan, bukan celah yang membatalkan boot contract yang diminta blocker.

### 3.3 Blocker 3 — operator entrypoint/artifact provenance — PARTIAL

Positive closure tidak boleh dihapus:

- Ada executable CLI surface di `src/db/exact-money-operator-entrypoint.ts:523-589` untuk `--slice em6..em10` yang menjalankan generator evidence.
- Generator memverifikasi actor owner/session/database identity, memperoleh continuous write-exclusion selama observasi 120 detik (`src/db/exact-money-operator-entrypoint.ts:120-146,149-168`), membuat backup dan restore-drill evidence, menjalankan two-process writer rehearsal, static guard EM-10, lalu menulis audit event (`src/db/exact-money-operator-entrypoint.ts:247-495`).
- Test file-backed membuktikan production evidence menggerakkan validator/migration consumers EM-7..EM-10 unmodified (`tests/exact-money-operator-entrypoint.test.ts:152`).
- Test-helper artifact tanpa generator metadata tidak dianggap production-generated (`tests/exact-money-operator-entrypoint.test.ts:109-115`), dan byte-valid artifact yang generator metadata-nya dihapus ditolak gate (`tests/exact-money-operator-entrypoint.test.ts:295-323`).

Residual adversarial:

1. Probe A membuktikan marker generator dapat disalin manual tanpa observasi; gate pass. Marker ini adalah provenance indicator, bukan authenticity proof.
2. `GENERATOR.boundary` sendiri menyatakan canonical validators tidak enforce generator provenance dan release gate wajib memanggil `assertExactMoneyProductionEvidenceProvenance` (`src/db/exact-money-operator-entrypoint.ts:55-60`). Itu boundary eksplisit, tetapi tetap procedural: tidak ada executable production migration wrapper yang memaksa gate sebelum library migration invocation.
3. Migration functions tetap public library. Chain test memang memanggil gate sebelum consumer (`tests/exact-money-operator-entrypoint.test.ts:190,199,213,232,245`), tetapi itu konvensi test, bukan technical enforcement.
4. CLI dapat menerima drill artifact paths eksternal (`src/db/exact-money-operator-entrypoint.ts:538-540`). Validator memeriksa bytes/binding/window/semantic fields, bukan provenance bahwa drill process benar-benar dieksekusi pada window itu oleh lane isolated.

Verdict **PARTIAL**: requirement “ada production generator yang melakukan observasi/check nyata” terpenuhi, tetapi bypass yang diminta round 8 belum ditolak secara teknis; boundary hanya documented/procedural.

### 3.4 Blocker 4 — continuity activation/release — PARTIAL

Positive closure kuat. Drill evidence aktual berstatus `pass` dan membuktikan real file-backed SQLite sequence: primary corruption, byte-verified protected backup activation, startup tanpa mutation, marked counter sale, unmarked sale blocked, sensitive admin blocked, premature activation release blocked, journal hash-chain valid, replay ke recovered primary, semantic equality, double-counting prevention, owner release, dan final integrity/FK clean (`tests/drill/evidence/current/continuity.evidence.json`; test assertions di `tests/drill/drill-evidence.test.ts:106-150`). Runtime service test juga file-backed dan membuktikan enforcement marker/admin/release (`tests/drill/continuity-runtime.test.ts:42-108`). Bentuk lama `blocked_gap` untuk capability memang tertutup.

Residual tetap material pada precondition boundary:

1. Probe C membuktikan exact-money drill validator menerima continuity artifact tanpa `replayMerge.journalChainValid`, `replayMerge.semanticEquality`, `release.activationReleased`, atau bukti replay apa pun.
2. Helper canonical yang dipakai migration tests memang hanya membuat tiga field enforcement shallow (`tests/helpers/exact-money-drill-evidence.ts:92-96`), sehingga chain precondition tests tidak membuktikan replay/release evidence.
3. Production release primitive masih attestation-based: `recordContinuityReplayMerge` memvalidasi shape input lalu menulis audit success (`src/backup/continuity.ts:204-230`); `continuityActivationReleaseBlocker` hanya mencari audit success (`src/backup/continuity.ts:232-244`). Runtime test bahkan memakai semantic hash literal `'a'.repeat(64)` lalu release pass (`tests/drill/continuity-runtime.test.ts:96-102`).

Verdict **PARTIAL**: capability lifecycle nyata sudah ada, tetapi evidence gate dan release control belum enforced terhadap replay proof yang mereka klaimkan.

### 3.5 Blocker 5 — backup/verify/drill lane schema — PARTIAL

Positive: protected backup/verify/restore drill pass pada chain nyata 904 (`tests/backup-lane-schema.test.ts:68-75`) dan final retired 905 (`tests/backup-lane-schema.test.ts:110-118`); numeric unsupported 906 ditolak (`tests/backup-lane-schema.test.ts:94-104`).

Negative: Probe B dan test matrix `tests/backup-lane-schema.test.ts:81-88` membuktikan numeric-only acceptance. Database base-shape yang distempel 901..905 tetap dibackup, diverifikasi, dan di-drill sebagai lane schema. Ini berarti fresh-backup precondition dapat menunjuk snapshot yang tidak memiliki migration report/activation/retirement marker atau exact schema shape lane yang sebenarnya. Strict same-schema restore tidak menyelamatkan kasus ini karena source dan target sama-sama fake stamped.

Verdict **PARTIAL**: lane-schema awareness numeric ada, tetapi klasifikasi state yang seharusnya ditolak belum benar untuk stamped/incoherent lane. Backup precondition production perlu coherence/shape/marker validation per lane, dengan maintenance lane tetap dapat dibuka untuk tujuan recovery yang sah.

### 3.6 Blocker 6 — durable posture — CLOSED

EM-10 production execution menolak in-memory, non-WAL, synchronous bukan FULL, handle tidak registered process-locked, sidecar lock tidak exclusively held, dan raw handle walau handle lain memegang lock (`src/db/exact-money-em10-retirement.ts:78-87`; tests `tests/exact-money-em10-retirement.test.ts:70-123`). Explicit in-memory test path menolak file handle dan tidak tersedia di luar `node:test` (`tests/exact-money-em10-retirement.test.ts:126-155`). Production runtime membuka database melalui `openDurableKasirDatabase` (`src/runtime/environment.ts:234-243`), yang menerapkan WAL/FULL/busy-timeout dan process lock (`src/db/durability.ts:70-86,154-190`).

Catatan hardening non-blocking: posture check terjadi sebelum `BEGIN IMMEDIATE` (`src/db/exact-money-em10-retirement.ts:568-583`). Probe journal-flip sederhana gagal karena database locked, jadi saya tidak mengklaim exploit aktif untuk celah itu.

### 3.7 Blocker 7 — EM-9/EM-10 epoch validation — CLOSED

EM-9 memperoleh `BEGIN IMMEDIATE`, revalidasi schema/state, lalu validate preconditions (`src/db/exact-money-em9-cutover.ts:165-188`). EM-10 juga revalidasi schema/authority/retirement state dalam epoch sebelum precondition/readiness/destructive retirement (`src/db/exact-money-em10-retirement.ts:577-586`). Deterministic writer-before-epoch tests pass dan membuktikan activation/retirement fail-closed tanpa report/state mutation.

Adjudicated non-finding: fallback zero-hash predecessor di EM-9 (`src/db/exact-money-em9-cutover.ts:172`) dan EM-10 (`src/db/exact-money-em10-retirement.ts:584`) bukan precondition-bypass vector. EM-9/EM-10 melempar error bila evidence undefined, lalu memvalidasi predecessor hash terhadap durable report sebelum canonical validation (`src/db/exact-money-em9-cutover.ts:90-99`; `src/db/exact-money-em10-retirement.ts:356-373`). Fallback hanya dievaluasi setelah evidence object dan predecessor hash valid; ia redundant/dead defensive value, bukan bukti bahwa predecessor dapat dikosongkan.

### 3.8 Blocker 8 — runbook/matrix regeneration — OPEN

Runbook secara eksplisit ditargetkan ke HEAD `ff887f5`, bukan `bc1d7e8` (`docs/ops/exact-money-production-migration-runbook.md:3`), memberi warning bahwa seluruh matriks harus divalidasi ulang bila commit bergerak (`docs/ops/exact-money-production-migration-runbook.md:7`), lalu menyatakan matrix §2 tetap baseline historis dan wajib regenerate pada HEAD final (`docs/ops/exact-money-production-migration-runbook.md:62`). Dokumen masih menyatakan tidak ada production operator entrypoint final dan operator tidak boleh mengeksekusi library langsung (`docs/ops/exact-money-production-migration-runbook.md:74,345,714`). Tidak ada machine-generated/current capability matrix untuk `bc1d7e8`. Ini kontradiksi langsung dengan implementation HEAD dan sendiri cukup untuk NO-GO.

## 4. Regression/new findings round 8

1. **R8-01 HIGH — continuity precondition semantics shallow.** Validator menerima continuity drill artifact tanpa replay/journal/release proof. Repro: Probe C. Fix: wajibkan `activation`, `operation`, `enforcement`, `replayMerge`, `release`, dan `finalPrimary` fields yang sama seperti real drill assertions; tambahkan negative test yang menghapus tiap field.
2. **R8-02 HIGH — backup lane schema numeric-only.** Base-shape database stamped 901..905 diterima sampai protected backup+drill pass. Repro: Probe B dan `tests/backup-lane-schema.test.ts:81-88`. Fix: validate lane shape/marker/report coherence atau label explicit `schema_number_only/not_lane_verified` dan jangan terima sebagai precondition backup.
3. **R8-03 MEDIUM — provenance marker self-attested dan gate procedural.** Repro: Probe A. Fix: production migration wrapper/entrypoint yang menjalankan provenance gate sebagai boundary wajib; bila evidence authenticity memang dimaksudkan sebagai security boundary, tambahkan signing/key binding atau dokumentasikan eksplisit bahwa marker hanya anti-test-helper, bukan anti-forgery.
4. **R8-04 MEDIUM — continuity replay release proof attestation-only.** Fix: replay verifier/engine production yang membaca journal/database state dan menghasilkan proof terstruktur; release activation harus memvalidasi proof itu, bukan hanya keberadaan audit success.
5. **R8-05 LOW — EM-7 writer-exclusion test flaky di boundary timing.** Full verify pertama fail, isolated/full rerun pass. Probe hanya menyimpan transition outcome, sehingga window singkat dapat tidak memiliki event dalam rentang assert. Fix: probe harus memverifikasi coverage/lock state dalam window atau assertion dibuat berbasis outcome interval, bukan timestamp transition pertama.
6. **R8-06 MEDIUM — runbook/operator documentation stale dan kontradiktif.** Fix: regenerate matrix/runbook pada final HEAD setelah R8-01..R8-04, termasuk exact CLI invocation per slice, provenance gate step, continuity evidence semantics, backup lane classification, dan stop/go gates.

## 5. Final verdict

Fix wave adalah kemajuan material dan beberapa blocker memang tuntas. Tetapi production migration window tetap **NO-GO** pada `bc1d7e8`. Alasan minimal yang reprodusibel: runbook belum regenerated pada HEAD final (OPEN), backup lane evidence dapat dibuat dari schema number palsu, continuity precondition dapat pass tanpa replay proof, dan provenance production masih procedural/copyable. Jangan memulai window sampai R8-01..R8-06 ditutup dan review berikutnya mengeksekusi ulang commands/probes di atas pada HEAD final.
