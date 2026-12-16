# Analisis Coverage Gap Test Suite — 2026-12

Lane: `audit-coverage-gaps`\
HEAD saat analisis: `91336ed` (`origin/main` pada saat worktree dibuat)\
Sifat: **read-only analysis**. Tidak ada test baru, tidak ada perubahan implementation, tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 1. Ringkasan eksekutif

Test suite KasirSendiri sudah luas untuk integration behavior backend: pada HEAD ini ada **216 file test top-level**, dan run verifikasi audit ini mengeksekusi **1.847 test canonical dengan 0 failure**. Sementara itu `src/` berisi **249 modul TypeScript/TSX**. Untuk delapan domain yang diminta, ada **105 modul backend**; mayoritas service utama memiliki test integration yang kuat, terutama identity, backup, piutang, opname, dan exact-money.

Gap utamanya bukan “tidak ada test sama sekali”, melainkan pola berikut:

1. **Leaf implementation penting sering hanya tercakup incidental melalui service/integration test.** Risiko tertinggi: fraud evaluators (`aggregation-rules`, `refund-rules`, `evidence-writer`), sales-return helpers (`journal`, `refs`, `read-models`), backup continuity helpers, dan trust-anchor exact-money.
2. **Ada direct test yang sangat baik tetapi berada di luar pola canonical `npm test`.** `npm test` menjalankan `node --test tests/*.test.ts`; lima file `.test.ts` di `tests/drill/` dan `tests/scale/` berada di luar pola satu level itu. Ini paling material untuk continuity/restore drill evidence.
3. **Coverage UI sebagian besar adalah pure-model unit test dan static source assertion, bukan render/runtime component test.** 24 dari 36 screen `.tsx` memiliki sebagian evidence static langsung, tetapi 12 screen tidak memiliki evidence direct/static yang terdeteksi; browser QA ada sebagai harness terpisah, bukan bagian `npm test`, dan laporan browser QA terakhir di `docs/reviews/` tidak dapat dianggap current-proof tanpa re-run pada HEAD sekarang.
4. **Exact-money production chain memiliki integration/CLI adversarial coverage yang kuat**, termasuk key-substitution dan replay scenarios, tetapi trust-anchor dan database-file-instance tidak memiliki unit isolation matrix. Karena modul ini trust boundary migration, gap ini tetap prioritas tinggi walaupun integration suite sudah menangkap serangan end-to-end.

Prioritas tertinggi yang direkomendasikan: **P0 continuity/exact-evidence suite-topology**, **P0 trust-anchor unit isolation**, **P1 fraud evaluator direct matrix**, dan **P1 runtime browser/component coverage**. Rincian ada di bagian 5–7.

## 2. Metode, definisi, dan batasan

### 2.1 Metode

Audit ini memakai analisis statis read-only:

1. Inventarisasi seluruh file `src/**/*.ts` dan `src/**/*.tsx`.
2. Inventarisasi test canonical top-level `tests/*.test.ts` karena script package adalah `node --test tests/*.test.ts`.
3. Import graph statis: test dianggap direct-runtime terhadap modul bila mengimpor modul tersebut secara non-type-only.
4. Process-level evidence dicatat terpisah untuk modul yang dipanggil sebagai child process, khususnya `src/db/exact-money-production-migration.ts` dan `src/server/index.ts`.
5. Static source assertion dicatat terpisah untuk UI `.tsx` yang dibaca lewat `readFileSync`/helper `source(...)`; ini evidence direct tetapi lebih lemah daripada render/runtime test.
6. Reverse dependency reachability dipakai hanya sebagai indikator **incidental load**; bukan bukti branch/behavior coverage.

### 2.2 Definisi kelas coverage

| Kelas | Arti |
|---|---|
| **D** | Direct runtime test: test top-level mengimpor dan mengeksekusi modul/service secara langsung. |
| **CLI-D** | Direct process test: test menjalankan modul sebagai child process/CLI dan memvalidasi behavior. |
| **AUX-D** | Direct test ada, tetapi file test berada di luar pola canonical `tests/*.test.ts` (misalnya `tests/drill/`). |
| **STATIC** | Test membaca source UI dan menegakkan wiring/copy sebagai string assertion; bukan render/runtime proof. |
| **I** | Incidental/integration-only: modul tercapai lewat service/route/CLI lain. Bisa saja behavior-nya teruji kuat, tetapi tidak ada test yang memiliki contract modul itu secara langsung. |
| **T** | Type-only atau compile-time contract; tidak ada runtime behavior material yang perlu coverage tersendiri. |
| **N** | Tidak ditemukan evidence direct maupun reachability yang dapat diandalkan. |

### 2.3 Batasan penting

- Ini bukan line/branch coverage instrumentation. “Direct” berarti ada test yang mengimpor/menjalankan modul, bukan jaminan semua branch teruji.
- “Incidental” tidak berarti untested. Beberapa modul incidental justru memiliki scenario integration coverage yang kuat; gapnya adalah isolasi contract, diagnosability, dan regression precision.
- Audit ini tidak mengeksekusi ulang full test suite. Tujuannya memetakan coverage, bukan menggantikan `npm run verify`.
- Laporan domain lama di `docs/reviews/` dipakai sebagai konteks, bukan sebagai bukti current HEAD. Tidak ditemukan audit serupa yang secara khusus memetakan direct-vs-incidental coverage seluruh domain, jadi dokumen ini tidak menduplikasi audit sebelumnya.

## 3. Topologi test suite

| Layer | Lokasi | Masuk `npm test` canonical? | Catatan coverage |
|---|---|---:|---|
| Unit/integration utama | `tests/*.test.ts` | Ya | 216 file; 1.847 test dieksekusi pada run verifikasi audit ini. Ini backbone verification. |
| Drill runtime/evidence | `tests/drill/*.test.ts` | **Tidak oleh pola `tests/*.test.ts`** | 2 file, termasuk continuity runtime dan drill evidence validation. Material untuk backup/exact-money. |
| Scale rehearsal | `tests/scale/*.test.ts` | **Tidak oleh pola `tests/*.test.ts`** | 3 file; scale penuh juga opt-in lewat env. Berguna untuk performance, bukan correctness gate harian. |
| Browser QA | `tests/browser-qa/` + `npm run test:browser` | Tidak; script terpisah | Harness browser end-to-end. Tidak menggantikan component/runtime test dalam suite canonical. |
| Helpers/fixtures | `tests/helpers/`, `tests/fixtures/` | Tidak langsung | Dipakai test utama; bukan coverage mandiri. |

Konsekuensi terbesar: **continuity runtime dan exact drill evidence memiliki direct test yang nyata, tetapi tidak otomatis berjalan sebagai bagian canonical `npm test`**. Karena `package.json`/`scripts/` berada dalam implementation freeze, rekomendasi praktis bukan mengubah script sekarang, melainkan mendokumentasikan dan menjalankan command eksplisit `node --test tests/drill/continuity-runtime.test.ts tests/drill/drill-evidence.test.ts` pada gate operasional/migrasi yang relevan.

## 4. Inventaris domain dan status coverage

### 4.1 Ringkasan kuantitatif backend

Hitungan ini hanya untuk modul backend yang dipetakan ke delapan domain. Modul client dibahas terpisah di bagian 4.10.

| Domain | Modul backend | Direct runtime/CLI | Incidental-only runtime | Type-only | Penilaian singkat |
|---|---:|---:|---:|---:|---|
| Sales | 13 | 9 | 3 | 1 | Service utama kuat; helper journal/ref/read-model returns masih incidental. |
| Fraud | 14 | 10 | 3 | 1 | Scanner/policy kuat; evaluator rules besar dan evidence-writer tidak punya direct unit matrix. |
| Backup | 23 | 20 | 3 | 0 | Backup package/restore kuat; continuity direct test ada tetapi di luar canonical suite. |
| Piutang | 21 | 18 | 2 | 1 | Coverage integration sangat luas; leaf duplicate-warning/money parser masih indirect. |
| Opname | 5 | 4 | 1 | 0 | Lifecycle kuat; conflict helper kecil masih indirect. |
| Transfer | 1 | 1 | 0 | 0 | Direct plus invariant/HTTP coverage memadai untuk modul kecil. |
| Identity | 10 | 9 | 0 | 1 | Coverage paling kuat dan dalam; gap utama bukan backend service melainkan UI runtime. |
| Exact-money | 18 | 15 | 3 | 0 | Migration chain kuat lewat direct integration/CLI; trust-anchor internals tetap kurang isolation. |
| **Total** | **105** | **86** | **15** | **4** | Direct breadth tinggi, tetapi gap terkonsentrasi pada trust/leaf logic berisiko. |

### 4.2 Sales

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| D | `src/payments.ts` | Direct lewat `payments.test.ts`, `cash-sessions.test.ts`, `accounting-invariant-harness.test.ts`, plus integration piutang/sales-return. Coverage luas untuk sale, drawer, exact input, idempotency, approval, concurrency. |
| D | `src/posting.ts` | Direct lewat `posting.test.ts`, `posting-invariants-fuzz.test.ts`, `inventory-invariants-audit.test.ts`, accounting/sales/transfer/opname integration. Ini salah satu coverage terkuat. |
| D | `src/read-models.ts` | Direct lewat `read-models.test.ts` dan stock projection tests. Coverage lebih kecil daripada posting tetapi ada. |
| D | `src/stock-exact.ts` | Direct lewat `perf-stock-query-path.test.ts`; bukan sekadar perf smoke karena juga memvalidasi exact stock equality, fail-closed missing exact evidence, dan independence dari full-scan view. |
| D | `src/sales-returns/claims.ts` | Direct lewat `sales-return-create.test.ts`; claim verification/reversal atomicity tercakup scenario. |
| D | `src/sales-returns/exact-math.ts` | Direct lewat `sales-return-exact-math.test.ts` dengan boundary monotonic/full-return/exact precision. |
| D | `src/sales-returns/returnable.ts` | Direct lewat `sales-return-returnable.test.ts` dan create/routes integration. |
| D | `src/sales-returns/reversal.ts` | Direct lewat create/returnable/inventory invariant tests. |
| D | `src/sales-returns/service.ts` | Direct lewat create/returnable/inventory invariant tests; route behavior juga kuat di `sales-return-routes.test.ts`. |
| I | `src/sales-returns/journal.ts` | Tidak diimpor langsung test; dipakai `service.ts`, `reversal.ts`, dan `claims.ts`. Scenario integration membuktikan happy/error paths, tetapi tidak ada direct matrix untuk journal-line dimension, balancing, sign, rounding, dan claim-verification variants. |
| I | `src/sales-returns/read-models.ts` | Tidak direct; tercakup lewat `sales-return-routes.test.ts` untuk list/detail/keyset/authorization. Belum ada direct matrix untuk cursor edge, permission/location filtering, malformed input, dan pagination boundary. |
| I | `src/sales-returns/refs.ts` | Tidak direct; dipakai service/reversal. Tidak ada direct uniqueness/race/sequence test khusus untuk `nextSalesReturnRef`. |
| T | `src/sales-returns/types.ts` | Type contract saja; tidak perlu runtime coverage mandiri. |

### 4.3 Fraud

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| I | `src/fraud/aggregation-rules.ts` | 507 LOC dan hanya dipakai `scanner.ts`. Scenario coverage kuat lewat `anti-fraud-stealth-aggregation.test.ts` dan scanner tests, tetapi tidak ada direct unit matrix untuk threshold boundary, rolling/calendar window, grouping key, severity/dedup transition, exact-unit conversion, dan coverage partial/unavailable. |
| D | `src/fraud/digest.ts` | Direct lewat `anti-fraud-scheduler-digest.test.ts` dan boundary test attachment; relatif sempit tetapi modul digest tidak sekompleks evaluator. |
| I | `src/fraud/evidence-writer.ts` | 238 LOC, tidak direct. Integration producer evidence memvalidasi capture melalui sale/payment paths, tetapi belum ada direct matrix untuk exact-authority transition, int64 boundary, malformed exact evidence, item/payment missing, dan partial write failure. |
| D | `src/fraud/exact-evidence.ts` | Direct lewat `anti-fraud-exact-evidence.test.ts`. |
| D | `src/fraud/health.ts` | Direct lewat scanner test; coverage sempit. |
| D | `src/fraud/noncash-report.ts` | Direct lewat `anti-fraud-noncash-report.test.ts`. |
| D | `src/fraud/policy-service.ts` | Direct lewat HTTP, policy-lineage, review, adversarial final tests. |
| D | `src/fraud/policy.ts` | Direct lewat banyak policy/scanner/scheduler/refund/stealth tests. |
| D | `src/fraud/read-models.ts` | Direct lewat read-model/review tests. |
| I | `src/fraud/refund-rules.ts` | 362 LOC, tidak direct. `anti-fraud-refund-rules.test.ts` memberi scenario integration yang baik melalui scanner, tetapi rule implementation tetap tidak memiliki direct matrix untuk threshold equality, window, peer-relative grouping, dedupe versioning, severity transition, dan exact minor boundaries. |
| D | `src/fraud/review-service.ts` | Direct lewat policy-review/fraud-lineage/adversarial tests. |
| D | `src/fraud/scanner.ts` | Direct lewat scanner/refund/stealth/policy/adversarial tests. Scanner sebagai orchestrator kuat, tetapi ini tidak sama dengan direct evaluator coverage. |
| D | `src/fraud/scheduler.ts` | Direct lewat scheduler-digest test. |
| T | `src/fraud/types.ts` | Type contract saja. |

### 4.4 Backup

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| I | `src/backup/artifact-provider.ts` | Tidak direct; divalidasi kuat secara incidental lewat `backup-artifact-provider.test.ts` yang menjalankan `attachment-artifact-provider.ts`. Gapnya direct characterization untuk `validateArtifactBlobRow`, sorting, total byte overflow/safe-integer, fingerprint validation, dan error code stability. |
| D | `src/backup/attachment-artifact-copy.ts` | Direct lewat copy artifact tests. |
| D | `src/backup/attachment-artifact-index.ts` | Direct lewat copy/index/integration/manifest/restore-drill tests. |
| D | `src/backup/attachment-artifact-provider.ts` | Direct lewat artifact-provider/copy-package/integration/manifest/restore/retention tests. |
| D | `src/backup/attachment-artifact-restore.ts` | Direct lewat restore drill tests. |
| D | `src/backup/capability-matrix.ts` | Direct lewat capability matrix tests. |
| D | `src/backup/catalog.ts` | Direct luas lewat catalog/operator/protected/ops tests. |
| D/CLI-D | `src/backup/cli.ts` | Direct import dan process-level operator CLI coverage. |
| AUX-D/I | `src/backup/continuity.ts` | Direct di `tests/drill/continuity-runtime.test.ts`, tetapi file itu di luar canonical `npm test`. Dalam suite utama continuity tercakup indirect lewat `backup-restore.test.ts` dan service flow. Ini gap topology P0. |
| AUX-D/I | `src/backup/continuity-replay.ts` | Direct di `tests/drill/continuity-runtime.test.ts` lewat journal append/semantic snapshot. Tidak masuk canonical suite; hash-chain/tamper/truncation/equality edge matrix harus dipastikan di gate drill atau dipindah ke test top-level oleh lane berwenang. |
| D | `src/backup/crypto-envelope.ts` | Direct lewat crypto envelope tests. |
| D | `src/backup/custody.ts` | Direct lewat attachment retention; relatif sempit tetapi ada. |
| D | `src/backup/key-management.ts` | Direct lewat key-management/authenticity/production-wiring/exact chain tests. |
| D | `src/backup/legacy-forward-restore.ts` | Direct lewat legacy-forward-restore test. |
| D | `src/backup/manifest.ts` | Direct lewat manifest/package/lane-schema tests. |
| D | `src/backup/production-key-custody.ts` | Direct lewat production wiring test. |
| D | `src/backup/protected-service.ts` | Direct luas lewat protected package/authenticity/operator/retention tests. |
| D | `src/backup/restore-drill.ts` | Direct lewat restore drill/integration/lane tests. |
| D | `src/backup/retention-policy.ts` | Direct lewat retention-policy test matrix. |
| D | `src/backup/retention.ts` | Direct lewat attachment retention test. |
| D | `src/backup/service-actor.ts` | Direct lewat capability/key-management tests. |
| D | `src/backup/service.ts` | Direct lewat restore/artifact/authenticity/capability tests. |
| D | `src/backup/signing.ts` | Direct sangat luas lewat signing/key-custody/operator/exact-money tests. |

### 4.5 Piutang

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| I | `src/customer-credit/duplicate-warning.ts` | Tidak direct, tetapi behavior duplicate warning diuji melalui `customer-merge.test.ts` dan `customer-credit-read-models.test.ts`. Gap direct normalization/boundary matrix kecil. |
| D | `src/customer-credit/merge.ts` | Direct lewat `customer-merge.test.ts`. |
| I | `src/customer-credit/money.ts` | Tidak direct sebagai modul parser, tetapi exact money behavior diuji lewat service/policy/schema/http tests. Direct parser matrix masih berguna untuk malformed canonical text dan positive/negative/zero boundary. |
| D | `src/customer-credit/policy.ts` | Direct lewat `customer-credit-policy.test.ts`. |
| D | `src/customer-credit/read-models.ts` | Direct berulang lewat read-model/service tests. |
| D | `src/customer-credit/service.ts` | Direct luas lewat service/http/evaluation/receivables integration. |
| D | `src/receivable-reminders/cli.ts` | Direct lewat CLI test. |
| D | `src/receivable-reminders/engine.ts` | Direct lewat engine test dengan timezone, exact minor, bucket, digest formatting, malformed input. |
| D | `src/receivable-reminders/service.ts` | Direct luas lewat service/integration tests. |
| D | `src/receivable-reminders/store.ts` | Direct lewat EM10/service/integration tests. |
| D | `src/receivable-reminders/telegram.ts` | Direct lewat CLI test. |
| T | `src/receivable-reminders/types.ts` | Type contract saja. |
| D | `src/receivable-reminders/whatsapp.ts` | Direct lewat WhatsApp formatting/deep-link tests. |
| D | `src/receivables/allocation.ts` | Direct lewat allocation test. |
| D | `src/receivables/exposure.ts` | Direct lewat exposure/opening-balance tests. |
| D | `src/receivables/opening-balance.ts` | Direct lewat opening-balance matrix. |
| D | `src/receivables/payment-journal.ts` | Direct lewat backdate approval test; coverage relatif sempit dibanding kompleksitas journal mutation. |
| D | `src/receivables/read-models.ts` | Direct lewat payment/read-model/schema/opening tests. |
| D | `src/receivables/receivable-service.ts` | Direct luas lewat payment/concurrency/drawer/reversal/reminder integration. |
| D | `src/receivables/sale-credit.ts` | Direct lewat sale-credit tests. |
| D | `src/receivables/types.ts` | Direct import dalam allocation test; sebagian besar type contract. |

### 4.6 Opname

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| I | `src/opname/conflicts.ts` | 27 LOC, tidak direct; dipakai `posting.ts` dan behavior `opname_active_session_conflict` diuji melalui lifecycle/API tests. Risiko rendah-sedang; direct table untuk overlap item/location/session state tetap berguna. |
| D | `src/opname/posting-service.ts` | Direct lewat lifecycle/valuation/inventory invariant tests. |
| D | `src/opname/primitives.ts` | Direct lewat primitives/lifecycle/valuation tests. |
| D | `src/opname/session-service.ts` | Direct lewat lifecycle/valuation/inventory invariant tests. |
| D | `src/opname/stock.ts` | Direct lewat opname API/transfer-stock/lifecycle tests. |

### 4.7 Transfer

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| D | `src/transfers.ts` | Direct lewat `transfers.test.ts`, plus accounting invariant, inventory invariant, HTTP permission/route, exact quantity, dan EM10 evidence tests. Untuk satu modul kecil ini coverage memadai; residual improvement adalah direct race/concurrent transfer matrix, tetapi itu sudah sebagian tercakup lewat invariant/concurrency lanes. |

### 4.8 Identity

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| D/I | `src/identity/admin-service.ts` | Satu direct import muncul di migration test, tetapi coverage behavior utama datang dari `identity-admin-api.test.ts` yang sangat luas. Ini contoh integration coverage yang kuat; direct unit decomposition bukan prioritas tinggi. |
| D | `src/identity/approvals.ts` | Direct sangat luas lewat `identity-approvals.test.ts` dan banyak domain approval integration. |
| D | `src/identity/audit.ts` | Direct lewat audit/http/scanner/exact operator tests. |
| D | `src/identity/authorization.ts` | Direct sangat luas lewat permissions, admin API, sessions, devices, backup, opname registry, read-scope tests. |
| D | `src/identity/bootstrap.ts` | Direct lewat `identity-http-auth.test.ts` termasuk remote bootstrap escape hatch. |
| D | `src/identity/credentials.ts` | Direct lewat credentials/http/admin/recovery/session tests. |
| D | `src/identity/device-service.ts` | Direct lewat devices/http/api tests. |
| D | `src/identity/permission-registry.ts` | Direct lewat permission registry/coverage/domain permission tests. |
| D | `src/identity/session-service.ts` | Direct lewat sessions/recovery/capability tests. |
| T | `src/identity/types.ts` | Type contract saja. |

### 4.9 Exact-money

| Kelas | Modul | Evidence dan penilaian |
|---|---|---|
| D | `src/db/exact-money-conversion.ts` | Direct lewat EM7 migration test dan chain integration. |
| D | `src/db/exact-money-credit-policy-migration.ts` | Direct lewat EM8/operator/chain tests. |
| I | `src/db/exact-money-database-file-instance.ts` | Tidak direct; tercapai melalui operator/production CLI. Belum ada unit matrix untuk inode/device/mtime/size comparison, clone database, rename/copy semantics, dan platform differences. Karena dipakai trust-anchor anti-replay, ini bagian gap P0/P1. |
| D | `src/db/exact-money-em10-retirement.ts` | Direct lewat EM10/operator/schema-boot/chain/backup-lane tests. |
| D | `src/db/exact-money-em6-migration.ts` | Direct lewat EM6/chain/runtime/operator/trust-anchor integration. |
| D | `src/db/exact-money-em7-migration.ts` | Direct lewat EM7/chain/runtime/operator tests. |
| D | `src/db/exact-money-em8-precondition-artifacts.ts` | Direct lewat operator entrypoint test. |
| D | `src/db/exact-money-em9-cutover.ts` | Direct lewat EM9/chain/runtime/operator/schema tests. |
| D | `src/db/exact-money-operator-entrypoint.ts` | Direct dan process-level lewat operator entrypoint/two-cli tests. |
| D | `src/db/exact-money-precondition-artifacts.ts` | Direct lewat operator entrypoint test. |
| CLI-D/I | `src/db/exact-money-production-migration.ts` | Tidak diimpor direct, tetapi dijalankan eksplisit sebagai CLI oleh `exact-money-production-two-cli.test.ts` dan `exact-money-operator-entrypoint.test.ts`. Integration adversarial kuat: genuine chain, forged window, artifact rebinding, cross-owner/installation, trigger-drop forgery, key substitution, replay clone, consumption reuse, concurrent invocation. Gap residual adalah unit decomposition/error localization, bukan absence of end-to-end proof. |
| D | `src/db/exact-money-rehearsal.ts` | Direct lewat EM5 rehearsal test. |
| I | `src/db/exact-money-trust-anchor.ts` | Tidak direct; diverifikasi incidental lewat production migration CLI. Test end-to-end sudah mencakup key substitution dan rotation, tetapi tidak ada direct matrix untuk fingerprint recomputation, malformed anchor rows, artifact hash manifest canonicalization, unknown/revoked key, database file mismatch, replay consumption, dan error-code stability. Prioritas tinggi karena trust boundary. |
| AUX-D/I | `src/drill/exact-money-evidence.ts` | Direct di `tests/drill/drill-evidence.test.ts`, tetapi tidak masuk canonical `npm test`; dalam suite utama validator tercapai lewat EM9/EM10 artifact validation. Ini bagian gap topology continuity/drill. |
| D | `src/lib/exact-money-semantic-snapshot.ts` | Direct lewat rehearsal/adversarial/ops migration tests. |
| D | `src/lib/exact-number.ts` | Direct lewat accounting-money/exact-values tests. |
| D | `src/lib/exact-values.ts` | Direct lewat exact-values serta fraud/opname/receivables boundary tests. |
| D | `src/lib/exact-wire-contract.ts` | Direct lewat `exact-wire-contract.test.ts`; relatif sempit tetapi kontrak wire memang kecil. |

### 4.10 Client/UI per domain

UI tidak dapat dinilai dengan standar yang sama seperti backend karena sebagian besar test canonical tidak me-render React component. Pola yang ada adalah:

- pure model/helper unit test (`*-model.ts`, draft/announcement/helper) — **runtime direct dan berguna**;
- static source assertion terhadap `.tsx`/`App.tsx` — **direct tetapi lemah** karena hanya membuktikan string/wiring ada;
- browser QA harness — **runtime end-to-end tetapi bukan bagian `npm test`** dan harus dijalankan ulang pada HEAD current sebelum dijadikan evidence.

| Domain UI | Evidence existing | Gap utama |
|---|---|---|
| Sales/kasir/retur | `kasir-model`, `kasir-draft`, `kasir-announcements`, `sales-return-model`, `sales-return-admin-model` punya runtime model tests. `KasirScreen.tsx`, `SalesReturnScreen.tsx`, `admin/SalesReturnsScreen.tsx` punya static assertions. | Tidak ada component render/interaction test canonical. `src/client/sales-return-api.ts` hanya type/static evidence; behavior fetch wrapper tidak dieksekusi. |
| Fraud | Tidak ditemukan direct/static evidence untuk `src/client/screens/FraudScreen.tsx` dan `src/client/fraud-api.ts` pada scan ini. | Ini salah satu gap UI paling jelas. Browser QA pernah mencapture route fraud, tetapi itu harness terpisah dan bukan canonical regression test. |
| Backup | `backup-api` dan `admin/backup-model` punya direct test; `admin/BackupScreen.tsx` punya static assertions. | Tidak ada runtime UI create/verify/drill workflow di canonical suite. Browser QA final lama berhenti di backup pada HEAD audit lama; harus direvalidasi current HEAD bila dipakai sebagai evidence. |
| Piutang/customer credit | `piutang-model`, draft, customer policy/evaluation/hold/model tests kuat; `PiutangScreen.tsx` dan `PiutangOpenItems.tsx` punya static assertions. | `CustomerScreen.tsx` dan hampir semua panel `screens/customer/*` tidak memiliki direct/static evidence. `customer-api.ts` tidak punya runtime wrapper coverage. |
| Opname | `opname-model` dan draft punya direct tests; `OpnameScreen.tsx` punya static assertions. | `opname-api.ts` tidak punya runtime wrapper coverage; tidak ada canonical interaction render test untuk count/review/approval workflow. |
| Transfer | `transfer-model` direct dan `TransferScreen.tsx` static. | Tidak ada runtime interaction proof canonical untuk submit/error/idempotency UI. |
| Identity/admin | `auth.ts`, admin/approval/audit/device/policy models banyak direct tests; banyak admin screens punya static assertions. | `RolesScreen.tsx` dan `useIdentityCatalogs.ts` tidak ditemukan evidence direct/static. `admin-api.ts` tidak dieksekusi. Auth/admin screens tetap tidak punya render/interaction canonical coverage. |
| Exact-money UI seam | `exact-input.ts` direct lewat `client-exact-input.test.ts`; exact-money transition tests memeriksa beberapa screen statically. | Static exact-first assertions bagus, tetapi tidak membuktikan formatted input behavior di browser runtime. |

Observasi kuantitatif UI:

- `src/client` berisi **81 modul TS/TSX**; **39 `.tsx`**, dengan **36 screen `.tsx`**.
- Dari scan static, **24/36 screen `.tsx`** memiliki setidaknya satu static source assertion/reference langsung.
- **12/36 screen `.tsx`** tidak memiliki evidence direct/static terhadap source screen tersebut dalam top-level tests: `CustomerScreen`, `FraudScreen`, `admin/RolesScreen`, dan sembilan panel customer (`ContactPersonsPanel`, `CreditEvaluationPanel`, `CreditPolicyEditor`, `CustomerDetail`, `CustomerList`, `EffectivePolicyPanel`, `ManualHoldPanel`, `PolicyDimensionInput`, `TypeTierSettingsPanel`). Catatan nuance: `RolesScreen` memang muncul sebagai nama component dalam static assertion route di `App.tsx`, tetapi source `screens/admin/RolesScreen.tsx` sendiri tidak dibaca/dijalankan; itu evidence route wiring indirect, bukan coverage screen.
- API wrapper tanpa evidence runtime/direct yang terdeteksi: `accounting-api.ts`, `admin-api.ts`, `customer-api.ts`, `fraud-api.ts`, `opname-api.ts`.

## 5. Tabel gap prioritas

Prioritas menggabungkan criticality business/security, ukuran/kompleksitas modul, dan seberapa jauh coverage saat ini hanya incidental.

| Prioritas | Domain | Modul/area | Status saat ini | Risiko bila tidak ditutup | Rekomendasi test |
|---|---|---|---|---|---|
| **P0** | Backup + exact-money | `tests/drill/continuity-runtime.test.ts` dan `tests/drill/drill-evidence.test.ts` berada di luar canonical `npm test`; modul terkait `backup/continuity.ts`, `backup/continuity-replay.ts`, `drill/exact-money-evidence.ts` | AUX-D/I | Direct test ada tetapi bisa tidak berjalan pada gate utama; regression continuity/restore evidence dapat lolos pada `npm test` hijau. | Jalankan eksplisit `node --test tests/drill/continuity-runtime.test.ts tests/drill/drill-evidence.test.ts` pada gate migrasi/backup. Untuk lane test masa depan, tambahkan top-level regression ringan untuk hash-chain journal, tamper/truncation, replay equality, double-count prevention, release blocker, dan drill bundle validation. Jangan mengubah `package.json` selama freeze tanpa approval eksplisit. |
| **P0** | Exact-money | `src/db/exact-money-trust-anchor.ts` + `src/db/exact-money-database-file-instance.ts` | I melalui production CLI | End-to-end attack tests kuat tetapi kegagalan sulit dilokalisasi; edge kecil pada file-instance/fingerprint binding dapat tersembunyi di balik fixture integration besar. | Direct unit matrix: recompute fingerprint dari public key bytes, substituted/re-signed key, unknown/revoked/rotated key, malformed anchor row, artifact hash canonical ordering, consumed artifact replay, byte-identical clone database, rename/copy/inode/device/mtime/size cases, platform-specific stat behavior. |
| **P1** | Fraud | `src/fraud/aggregation-rules.ts` | I melalui scanner | 507 LOC rule logic dapat regres pada boundary walaupun scenario scanner tetap pass; stealth/evasion adalah area sensitif. | Direct evaluator fixtures: threshold exactly below/at/above, rolling vs calendar window, grouping actor/location/item, multi-day accumulation, severity upgrades, dedup key/version stability, partial/unavailable coverage, exact money/percent/quantity conversion. |
| **P1** | Fraud | `src/fraud/refund-rules.ts` | I melalui scanner | 362 LOC refund abuse logic; recall/refund detection adalah high business impact. | Direct evaluator matrix untuk refund frequency/value-share/custody/external verification: peer-relative baseline, verification window boundary, exact minor ±1, return reversal/cancellation, actor/location scoping, dedupe refresh/noise suppression. |
| **P1** | Fraud/sales | `src/fraud/evidence-writer.ts` | I melalui sale/payment producer integration | Evidence capture adalah input semua fraud detection; salah capture exact/legacy dapat membuat rules false-negative/positive. | Direct capture tests untuk exact authority inactive/active/EM10 retired, malformed exact values, missing item/payment/channel, int64 boundary, duplicate capture/idempotency, atomicity/audit failure. |
| **P1** | UI lintas domain | React screens dan API wrappers | STATIC/model-only + browser harness terpisah | Static string assertion tidak menangkap runtime state bugs, focus loss, failed fetch handling, form serialization, atau interaction regressions. | Perluas browser QA atau tambahkan component-level browser/DOM tests di `tests/` tanpa mengubah implementation. Prioritas pertama: `FraudScreen`, `CustomerScreen` + customer panels, `RolesScreen`, API wrappers fraud/customer/opname/admin/accounting. |
| **P1** | Sales returns | `src/sales-returns/journal.ts`, `refs.ts`, `read-models.ts` | I melalui service/routes | Return/refund adalah money-integrity path; helper leaf menentukan journal correctness, ref uniqueness, authorization/pagination. | Direct tests: balanced journal lines/sign/dimensions untuk sellable/damaged/cash/external/reversal/claim verification; ref sequence race/uniqueness/replay; keyset cursor stability, location scoping, permission redaction, malformed filter/cursor. |
| **P2** | Backup | `src/backup/artifact-provider.ts` | I melalui attachment artifact provider tests | Validator fail-closed penting untuk coverage integrity; regression error classification dapat mengubah omission behavior. | Direct characterization untuk malformed hash/state/count/byte size, sorting determinism, sum overflow/safe integer, fingerprint validation, error code/message stability. |
| **P2** | Exact-money | `src/db/exact-money-production-migration.ts` | CLI-D kuat | CLI integration kuat tetapi monolitik; failure diagnosis mahal dan branch interleaving precondition/DDL/evidence tidak mudah dipetakan. | Tambahkan unit decomposition untuk argument validation, precondition ordering, lock ownership, consumption marking, provenance errors, dry/inert behavior before DDL. Pertahankan CLI adversarial suite sebagai acceptance gate. |
| **P2** | Piutang | `src/customer-credit/money.ts`, `duplicate-warning.ts` | I | Risiko lebih rendah karena integration coverage sudah menangkap behavior; gap terutama edge parser/normalization. | Direct table tests canonical integer text, malformed plus/zero/negative/leading-zero/oversized values; duplicate matching normalized phone/name boundary and deterministic ordering. |
| **P3** | Opname | `src/opname/conflicts.ts` | I | Modul kecil dan behavior konflik sudah muncul di lifecycle tests; risiko residual rendah. | Direct table test overlap by item/location/session state, empty overlap, multiple overlaps, error message/code stability. |
| **P3** | Transfer | `src/transfers.ts` | D + integration | Tidak ada gap besar; modul kecil dan invariant coverage baik. | Optional hardening: concurrent transfer race against same stock bucket dan exact/legacy conflict matrix bila belum sepenuhnya tercakup di inventory invariant suite. |

## 6. Temuan implementation-adjacent yang hanya didokumentasikan

Sesuai freeze, temuan berikut **tidak difix** dan bukan bagian test plan aktif lane ini:

1. `src/accounting/money.ts` tampak sebagai re-export murni dari `src/lib/exact-number.ts` dan tidak ditemukan importer runtime di `src/`/`tests/` pada scan exact-import. Jika ini public compatibility seam, perlu test contract kecil; jika dead code, keputusan removal harus menunggu lane implementation pasca-freeze/approval.
2. `src/accounting/permissions.ts` berisi konstanta permission accounting tetapi tidak ditemukan importer exact pada scan. Permission aktual tampak dikelola lewat identity/registry/route surfaces. Ini mungkin dead constants atau dokumentasi executable yang belum dipakai; jangan dihapus dalam lane ini.
3. Tidak ada bug implementation baru yang dibuktikan dalam audit ini. Temuan di atas adalah observasi coverage/maintainability, bukan klaim defect runtime.

## 7. Rekomendasi test plan bertahap

### Fase 0 — pastikan gate yang sudah ada benar-benar terlihat

Tanpa menulis test baru dan tanpa mengubah frozen files:

1. Gunakan `npm run verify` sebagai gate canonical utama.
2. Untuk backup/migration/continuity signoff, jalankan eksplisit:
   - `node --test tests/drill/continuity-runtime.test.ts tests/drill/drill-evidence.test.ts`
   - `node --test tests/scale/*.test.ts` bila scale evidence relevan, dengan catatan full rehearsal tetap opt-in.
   - `npm run test:browser` bila UI evidence akan dikutip.
3. Catat command dan hasilnya di audit/runbook evidence. Jangan menganggap browser QA atau drill evidence sebagai bagian `npm test` hanya karena file berada di bawah `tests/`.

### Fase 1 — tutup trust/disaster-recovery gaps

1. Direct unit matrix untuk `exact-money-trust-anchor` dan `exact-money-database-file-instance`.
2. Direct atau top-level regression untuk continuity replay hash-chain/tamper/truncation/double-count/release blocker.
3. Direct validator matrix untuk drill evidence bundle yang dapat berjalan di canonical suite tanpa harus menjalankan full drill berat.

Acceptance target: seorang reviewer dapat menunjuk test yang membuktikan masing-masing invariant trust-anchor/continuity tanpa membaca ulang seluruh CLI integration fixture.

### Fase 2 — tutup fraud evaluator isolation

1. Buat direct evaluator fixture untuk `aggregation-rules` dan `refund-rules` yang tidak melewati scanner kecuali sebagai integration smoke akhir.
2. Parameterisasi threshold equality, windows, grouping, dedupe, severity, exact units, dan partial coverage.
3. Tambahkan direct evidence-writer tests untuk capture correctness dan atomicity.

Acceptance target: regression pada satu rule menunjuk ke test rule tersebut, bukan hanya membuat scanner test besar gagal dengan diff finding yang opaque.

### Fase 3 — tutup money/document helper gaps

1. Sales-return journal helper: balance, dimensions, exact rounding, sign reversal, idempotent/reversal/claim verification variants.
2. Sales-return refs: uniqueness and conflict behavior, termasuk simulated concurrent creation bila harness concurrency sudah ada.
3. Sales-return read-models: permission/location redaction, cursor stability, malformed cursor, pagination boundary.
4. Piutang money/duplicate-warning parser matrix sebagai hardening lanjutan.

### Fase 4 — naikkan UI dari static ke runtime evidence

1. Prioritas pertama browser/runtime coverage untuk `FraudScreen`, `CustomerScreen` dan panel customer, `RolesScreen`, serta opname/backup interaction flows.
2. Tambahkan API-wrapper contract tests atau cover wrapper lewat browser interaction nyata; jangan hanya static-import type.
3. Pertahankan static source assertions sebagai guard copy/accessibility, tetapi jangan menghitungnya sebagai proof interaksi.
4. Re-run browser QA pada HEAD current sebelum mengutip laporan lama sebagai evidence.

## 8. Kesimpulan

Coverage backend KasirSendiri sudah jauh di atas rata-rata project sejenis: service utama memiliki integration tests yang dalam, adversarial exact-money/backup coverage kuat, dan piutang/opname/identity sangat luas. Namun test suite masih memiliki **gap struktural** pada tiga titik:

1. direct drill/continuity evidence tidak berada dalam canonical test glob;
2. beberapa leaf implementation paling sensitif hanya diuji incidental melalui integration besar;
3. UI runtime proof belum setara dengan backend proof karena canonical suite dominan pure-model/static-source assertions.

Urutan penutupan yang paling efektif adalah **P0 continuity/trust-anchor**, lalu **P1 fraud evaluator + UI runtime**, kemudian sales-return/backup leaf hardening. Tidak ada test baru yang ditulis dalam lane ini; dokumen ini murni peta gap dan rekomendasi rencana test.

## Lampiran A — Bukti verifikasi audit

Verifikasi dijalankan di worktree lane setelah dependency diinstal dengan `npm ci --ignore-scripts --no-audit --no-fund`; hash `package.json` dan `package-lock.json` tidak berubah, dan tidak ada file implementation yang dimodifikasi.

1. `npm run verify` — **exit 0**. Typecheck pass, static exact-money check hanya melaporkan baselined debt yang sudah ada, dan canonical `npm test` melaporkan **1.847 pass / 0 fail / 0 skipped** dalam ±139,6 detik.
2. `node --test tests/drill/continuity-runtime.test.ts tests/drill/drill-evidence.test.ts` — **exit 0**, **11 pass / 0 fail** dalam ±96,9 detik. Ini membuktikan dua hal sekaligus: drill direct test memang ada dan valid, tetapi file-file tersebut berada di luar glob canonical `tests/*.test.ts` sehingga harus dipanggil eksplisit sampai gate topology diubah oleh lane yang berwenang.
