# Audit Branch Lokal Unmerged — 2026-12

- **Lane:** `x/audit-unmerged-branches`
- **Base evidence:** `origin/main` `748586d6c42868c5ba478ea02358ccbc11a1ce26` (`748586d`, `merge: x/migration-dryrun-r3 — EM-9 blocker CLOSED, runbook CONDITIONAL GO`)
- **Tanggal evidence:** 2026-12-17, sesuai shell lokal
- **Sifat lane:** read-only audit. Tidak ada branch yang di-merge, dihapus, di-push, atau diubah. Freeze implementation tetap dihormati: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Deliverable:** inventaris branch lokal unmerged, verifikasi dua branch `x/` yang 0-ahead, dan rekomendasi housekeeping/post-migration.

## 1. Ringkasan eksekutif

Per `origin/main` `748586d`, hanya **12 branch lokal** yang masih mempunyai commit unmerged secara ancestry. Di antara branch `x/` lokal yang sudah ada sebelum lane ini, hanya **`x/feat-reminder-wa-r2`** yang masih unmerged. Lane `x/audit-unmerged-branches` sendiri dikecualikan dari inventory karena ia adalah branch kerja audit; pada saat evidence diambil lane ini belum mempunyai commit branch-only.

Dua branch yang diminta khusus sebagai “0 ahead” benar **0 commit ahead** dan tipnya ancestor of `origin/main`:

- `x/fix-mutation-rate-limits` — implementation-nya sudah masuk langsung melalui merge `ce3aeda` dan kemudian diperkuat oleh `6ddfa92`.
- `x/fix-double-submit-cart` — branch lama sudah menjadi ancestor; implementation perilaku double-submit yang actual masuk melalui lane r2 (`6300266`, merged by `bc20fea`).

Tidak ada branch yang layak diperlakukan sebagai **merge candidate utuh** pada freeze/current HEAD. Nilai yang masih tersisa berada dalam bentuk ide/implementasi referensial yang harus ditambang ulang menjadi lane prompt post-migration, bukan cherry-pick langsung.

### Tabel keputusan

Format count adalah `behind/ahead` dari `git rev-list --left-right --count origin/main...<branch>`.

| Branch | Tip | Count | Rekomendasi utama | Alasan ringkas |
|---|---:|---:|---|---|
| `backup/scraps-feat-antifraud-api` | `75679e9e23cf` | 646/1 | **extract ke lane-prompt** | Detail/digest/policy/redaction API masih bernilai konseptual, tetapi snapshot memakai vocabulary/permission lama dan tidak mergeable. |
| `backup/scraps-feat-antifraud-ui` | `7b9f3e3a8dfc` | 620/1 | **extract ke lane-prompt** | View-model fraud yang lebih kaya masih bernilai sebagai referensi; UI dasar scan/review sudah superseded oleh HEAD. |
| `backup/scraps-feat-kasir-credit-ui` | `e99762167d8d` | 646/1 | **extract ke lane-prompt** | Residual produk paling jelas: workflow cashier credit UI memang absent di HEAD. Snapshot stale secara exact-money/API sehingga tidak mergeable. |
| `backup/scraps-feat-receivables-openin` | `99a5aace49ac` | 618/1 | **abandon** | Kontrak opening receivables sudah explicitly rescued dan diperkuat di HEAD oleh `d3330da` + integration `d622e7f`. |
| `docs/adversarial-review-round6` | `edd90ad85996` | 476/1 | **abandon** | Blob dokumen final branch **bit-identical** dengan HEAD; patch sudah di-cherry-pick sebagai `52ef38a`. |
| `docs/operations-readiness-final` | `dffff5b1343a` | 903/3 | **abandon** | Substance sudah terintegrasi oleh `e3bc806` dan di-forward-update oleh `e1c4150`; delta branch adalah status/canonical stale. |
| `feat/identity-recovery-complete` | `9a7ba9cba335` | 884/7 | **abandon** | Ketiga file final branch bit-identical dengan HEAD; seluruh patch superseded. |
| `feat/identity-recovery-task14` | `32fb2fa54c2c` | 900/5 | **abandon** | Empat commit superseded; satu commit automatic device enrollment memang absent tetapi rejected-by-spec. |
| `fix/r11-replay-single-use-r2` | `547f2db5cec3` | 389/2 | **abandon** | Reproducer dan perbaikan single-use artifact sudah masuk HEAD melalui `3792e9b` dalam bentuk yang lebih integrated; wip-salvage explicitly not-for-merge. |
| `fix/r4-scale-harness` | `293a6ad4a9b1` | 526/1 | **extract ke lane-prompt** | Scope utama superseded; residual hanya ide configurable concurrency/README yang perlu dievaluasi ulang, bukan diambil apa adanya. |
| `proof/positive-chain-e2e` | `fa5785c8d8ad` | 389/1 | **abandon** | Satu-satunya delta adalah whitespace formatting di dokumen yang sudah ada; tidak ada substance baru. |
| `x/feat-reminder-wa-r2` | `53e3496c6f04` | 246/6 | **extract ke lane-prompt** | Fitur utama dan sebagian besar browser proof sudah masuk lewat implementasi paralel/current probe; residual nyata terutama privacy gate `customer.read` plus assertion persistence/template hardening kecil. |
| `x/fix-mutation-rate-limits` | `17a153daf9f5` | 236/0 | **abandon / delete-safe housekeeping** | 0 ahead; ancestor of HEAD dan direct implementation sudah merged. |
| `x/fix-double-submit-cart` | `bb188a439379` | 210/0 | **abandon / delete-safe housekeeping** | 0 ahead; branch lama ancestor, implementation r2 stable idempotency key sudah merged. |

“Abandon” dalam dokumen ini berarti **jangan dijadikan sumber merge/cherry-pick**. Penghapusan ref tetap keputusan owner/maintainer di luar lane ini; lane audit tidak menghapus apapun.

## 2. Audit serupa yang sudah ada dan bagaimana dokumen ini membangun di atasnya

Sebelum mulai saya menemukan audit terdahulu:

1. `docs/branch-inventory-2026-12.md` — lane `x/stale-branch-recon`, base lama `e44ca7e`, scope enam branch: `feat/identity-recovery-complete`, `feat/identity-recovery-task14`, `docs/operations-readiness-final`, `fix/r4-scale-harness`, `docs/adversarial-review-round6`, `audit/adversarial-round14`.
2. `docs/reviews/identity-branch-reconciliation-2026-12.md` — controlling evidence untuk dua branch identity recovery.
3. `docs/reviews/ops-readiness-reconciliation-2026-12.md` — controlling evidence untuk readiness backup/restore.

Dokumen ini **tidak mengulang audit tersebut mentah**. Untuk enam branch yang overlap, saya memvalidasi ulang status terhadap base baru `748586d` dan merangkum keputusan current. Scope diperluas ke semua branch unmerged lokal yang ada sekarang, termasuk backup scraps, R11 replay salvage, positive-chain salvage, dan `x/feat-reminder-wa-r2`.

Catatan scope: `audit/adversarial-round14` ada di audit lama tetapi **tidak lagi muncul** sebagai unmerged terhadap `origin/main` `748586d`; karena itu ia bukan bagian inventory current.

## 3. Metode evidence

Perintah inti yang dipakai:

```bash
git branch --format='%(refname:short)' --no-merged origin/main
git rev-list --left-right --count origin/main...<branch>
git log --reverse --format='%h %s' origin/main..<branch>
git diff --name-status origin/main...<branch>
git diff --stat origin/main...<branch>
git merge-base --is-ancestor <branch> origin/main
git rev-parse <branch>:<file>
git rev-parse origin/main:<file>
git show <commit>
rg -n <symbol-or-endpoint> src tests docs lane-prompts
```

Interpretasi yang dipakai:

- `git branch --no-merged origin/main` adalah inventory authoritative untuk “masih ada commit yang belum ancestor HEAD”.
- Count `behind/ahead` memakai three-dot symmetric difference; `ahead=0` berarti tidak ada commit unik secara ancestry.
- Untuk patch cherry-picked/reimplemented, ancestry saja tidak cukup. Saya membandingkan blob file akhir, commit counterpart, endpoint/symbols di HEAD, dan dokumen controlling evidence.
- Three-dot diff dipakai untuk melihat isi branch sejak merge-base; perbandingan final-to-HEAD dipakai untuk menilai apakah mengambil branch akan maju atau justru regresi.
- Tidak ada test branch yang dijalankan sebagai validasi implementation karena lane ini read-only terhadap implementation surface; evidence bersifat static/history audit.

## 4. Inventory lengkap branch unmerged current

Output `git branch --no-merged origin/main` pada base audit:

```text
backup/scraps-feat-antifraud-api
backup/scraps-feat-antifraud-ui
backup/scraps-feat-kasir-credit-ui
backup/scraps-feat-receivables-openin
docs/adversarial-review-round6
docs/operations-readiness-final
feat/identity-recovery-complete
feat/identity-recovery-task14
fix/r11-replay-single-use-r2
fix/r4-scale-harness
proof/positive-chain-e2e
x/feat-reminder-wa-r2
```

Tidak ada branch `x/` unmerged lain. Banyak branch `x/` lain masih ada sebagai refs lokal, tetapi tip mereka sudah ancestor of `origin/main` dan karenanya tidak masuk inventory unmerged.

## 5. Branch target eksplisit

### 5.1 `x/feat-reminder-wa-r2` — 6 ahead; extract, jangan merge utuh

Tip: `53e3496c6f04` (`test(piutang): prove WhatsApp actions in browser fixture`), count `246/6`.

Enam commit branch-only:

```text
95540cf feat(reminders): normalize Indonesian WhatsApp numbers
fb5821d feat(reminders): add customer WhatsApp message templates
51dbb11 feat(reminders): carry customer contacts into digest read model
e82c88b feat(piutang): add manual WhatsApp reminder actions
3fe76ad fix(reminders): gate customer contact details by master-data access
53e3496 test(piutang): prove WhatsApp actions in browser fixture
```

#### Apa yang sudah superseded

Implementasi paralel `x/feat-reminder-wa` sudah masuk ke `main` melalui merge `f0a99c6` (`union resolution with open-items pagination`). HEAD sekarang sudah mempunyai:

- `src/receivable-reminders/whatsapp.ts` dengan `normalizeIndonesianWhatsAppNumber`, `buildWhatsAppDeepLink`, dan `renderCustomerReminderMessage`;
- `tests/receivable-reminders-whatsapp.test.ts`;
- `reminderWhatsAppAction` di `src/client/screens/piutang-model.ts`;
- aksi WhatsApp manual, salin pesan, dan catat WA terkirim di `PiutangScreen`;
- contact fields pada digest/open items (`customerPhone`, `contactName`, `contactPhone`);
- static UI tests yang memastikan helper digunakan, clipboard dipakai, copy jujur, dan evidence memakai outcome `contacted`;
- hardening nondestructive dari `f38ef74`: membuka/copy WhatsApp tidak lagi menimpa draft follow-up yang sedang berjalan.

Dengan demikian lima dari enam commit secara scope besar sudah ter-cover secara semantic oleh implementasi paralel/current HEAD. Branch ini **bukan merge candidate**: field dan copy sudah berubah (`preferredContact*` di R2 vs `contact*` current), formatting helper berbeda, dan UX final HEAD sengaja memakai quick action `Catat WA terkirim` daripada flow R2.

#### Nilai unik yang masih tersisa

1. **Privacy gate customer master data (`3fe76ad`) — masih absent di HEAD.**
   R2 mengubah `readInAppDigest` agar actor dengan `piutang.reminder.view` tetapi tanpa `customer.read` tidak menerima `customerPhone`/contact person. Di HEAD, `readInAppDigest` masih hanya menegakkan `piutang.reminder.view`, lalu `readOpenItems` mengisi phone/contact ke digest. Ini adalah residual hardening privacy/permission yang genuine dan harus diputuskan/diimplementasikan post-migration, bukan di-fix diam-diam selama freeze.

2. **Browser-executable proof WhatsApp (`53e3496`) — sebagian besar superseded; residual hanya assertion persistence langsung.**
   HEAD sudah mempunyai `tests/browser-qa/r7-supplemental-probe.mjs` yang men-seed contact, memvalidasi kolom kontak, recipient/message `wa.me` exact, popup yang di-intercept, clipboard exact, POST follow-up dengan `outcome: contacted`, serta reachable/not-overflow di desktop dan mobile. Karena itu commit browser R2 **tidak** boleh diperlakukan sebagai bukti bahwa HEAD belum punya executable proof. Residual kecilnya hanya bahwa R2 membaca langsung row immutable `receivable_followups` di fixture DB, sedangkan probe current memvalidasi request/response dan UX tetapi tidak membaca row database akhir.

3. **Template day-count copy (`fb5821d`) — residual opsional, bukan hardening gap.**
   R2 memuat `daysUntilDue`/`daysOverdue` dalam copy dan memakai placeholder template dengan unresolved-placeholder throw. HEAD sudah tetap mem-parse amount exact melalui `parseMoneyMinorString` di `formatIdrMinor`, dan karena copy current dibangun langsung tanpa placeholder, risiko unresolved placeholder ala R2 tidak applicable. Yang benar-benar tersisa hanya keputusan product copy apakah jumlah hari perlu ditampilkan; ini bukan regression otomatis.

4. **Normalisasi bare leading-8 (`95540cf`) — perlu keputusan produk.**
   R2 menerima input yang langsung mulai `8...`; HEAD menolak bentuk itu dan menerima `08...`, `62...`, `+62...`. Ini bukan nilai yang otomatis harus di-port.

#### Rekomendasi

**Extract ke lane-prompt post-migration.** Lane baru sebaiknya sempit:

- memutuskan dan menguji privacy boundary `piutang.reminder.view` vs `customer.read`;
- bila privacy/behavior berubah, memperluas probe current (`r7-supplemental-probe.mjs` atau penerusnya) dengan nama field/copy current (`contactPhone`, `Catat WA terkirim`); jangan patch `tests/browser-qa/run.ts` ala R2 mentah;
- opsional: menambah direct immutable-row assertion untuk `receivable_followups` dan review product copy tentang penampilan jumlah hari.

Branch tidak boleh di-cherry-pick utuh karena akan berkonflik dengan union resolution current dan dapat meregresikan UX/hardening yang lebih baru.

### 5.2 `fix/r11-replay-single-use-r2` — 2 ahead; abandon, fully superseded

Tip: `547f2db5cec3` (`wip-salvage: uncommitted r11 replay single-use work preserved pre-freeze (NOT for merge during freeze)`), count `389/2`.

Dua commit branch-only:

```text
132df54 test: reproduce exact-money artifact replay gaps
547f2db wip-salvage: uncommitted r11 replay single-use work preserved pre-freeze (NOT for merge during freeze)
```

`132df54` menambahkan dua reproducer packaged CLI: replay satu artifact ke dua clone database byte-identical, dan replay setelah consumption walau schema gate di-rewind. `547f2db` adalah snapshot implementation salvage di `src/db/exact-money-*` plus tests.

HEAD sudah mengandung substance tersebut melalui commit `3792e9b fix: consume exact-money evidence artifacts atomically`. Pesan commit itu menyatakan consumption marker database-durable dicatat dalam transaction migration yang sama; replay tetap fail-closed walau schema gate di-rewind; predecessor evidence masih dapat dipakai control DDL dalam database file instance yang sama. File current `src/db/exact-money-precondition-artifacts.ts` berisi consumption manifest, database-file-instance binding, malformed/conflicting marker fail-closed, dan audit event atomic. `tests/exact-money-production-two-cli.test.ts` current juga sudah memuat kedua skenario replay.

Perbedaan bentuk implementation tidak membuat branch bernilai: salvage memecah logic ke `exact-money-artifact-consumption.ts` dan `exact-money-artifact-instance.ts`, sedangkan HEAD mengintegrasikan implementation ke precondition artifact path. Versi HEAD adalah versi yang benar-benar diratifikasi history dan mencakup seluruh EM-6/7/8/9/10/credit-policy consumers.

**Rekomendasi: abandon.** Tidak ada lane-prompt baru yang diperlukan. Branch hanya bernilai historis sebagai bukti bahwa salvage pernah ada; hash tip sudah tercatat di sini. Jangan merge wip-salvage karena commitnya sendiri diberi label not-for-merge.

### 5.3 `x/fix-mutation-rate-limits` — 0 ahead; incorporated, delete-safe housekeeping

Tip: `17a153daf9f5` (`Harden mutation replay exemption lifecycle`), count `236/0`.

Verifikasi:

- `git merge-base --is-ancestor x/fix-mutation-rate-limits origin/main` = true.
- Tidak ada branch-only commits dan tidak ada diff sejak merge-base.
- Merge introduction di HEAD: `ce3aeda merge: x/fix-mutation-rate-limits`.
- `17a153d` sendiri menyatakan dua hardening penting: replay fingerprint tidak boleh age-out saat traffic legitimate terus berjalan, dan setiap authenticated mutation route baru wajib mendeklarasikan permission class agar tidak fail-open.
- HEAD kemudian menambah `6ddfa92 fix(security): add per-target mutation rate limiting`, yang mencegah banyak akun authorized mengalikan throughput terhadap object bisnis yang sama.
- `tests/mutation-rate-limit.test.ts` current memiliki coverage burst limit, exact-replay exemption, aged replay, dan per-target limiting.

**Rekomendasi: abandon/delete-safe housekeeping.** Branch bukan hanya superseded; ia memang sudah incorporated by ancestry. Tidak ada nilai unik.

### 5.4 `x/fix-double-submit-cart` — 0 ahead; incorporated via r2, delete-safe housekeeping

Tip: `bb188a439379` (`merge: x/audit-concurrency-races`), count `210/0`.

Verifikasi:

- `git merge-base --is-ancestor x/fix-double-submit-cart origin/main` = true.
- Tidak ada branch-only commits.
- Branch lama ini sendiri terutama membawa audit/merge lineage; implementation behavior actual masuk melalui lane r2: `bc20fea merge: x/fix-double-submit-cart-r2 — stable idempotency key per cart session`.
- Commit implementation `6300266` menyatakan satu client idempotency key dipakai selama lifetime cart, sehingga repeated submit/network uncertainty mereplay sale yang sama alih-alih membuat duplicate; key hanya rotate setelah cart completed.
- HEAD evidence: `tests/kasir-model.test.ts` menguji key stable untuk repeated submissions dan rotate untuk cart baru; `tests/kasir-draft.test.ts` menguji persisted draft key serta stability setelah simulated reload.

**Rekomendasi: abandon/delete-safe housekeeping.** Tidak ada commit unik; jangan membangun lane baru dari branch lama ini. Bila ada residual logical-checkout invariant dari audit concurrency (same business payload dengan key berbeda), itu harus diperlakukan sebagai spec decision terpisah, bukan sebagai alasan menghidupkan branch ini.

## 6. Backup scraps — WIP snapshot pre-owner-travel

Keempat branch `backup/scraps-*` masing-masing berisi satu commit `wip scraps backup before owner travel` dari 2026-12-09. Mereka bukan branch implementation terencana; mereka snapshot working tree di atas feature lineage yang sebagian besar sudah merged. Karena itu pertanyaan utamanya bukan “apakah branch ini rapi” tetapi “apakah ada keadaan uncommitted yang belum diselamatkan”.

### 6.1 `backup/scraps-feat-antifraud-api` — extract konsep, jangan pakai patch

Tip: `75679e9e23cf`, count `646/1`.

Isi snapshot:

- `src/fraud/access.ts`, `src/fraud/http-service.ts`, `src/server/fraud-routes.ts` baru;
- perubahan `src/fraud/read-models.ts`, `src/fraud/review-service.ts`, permission registry, server wiring;
- tests `anti-fraud-http` dan `anti-fraud-permissions` yang jauh lebih granular.

Scope yang terlihat di snapshot:

- scoped visibility/global security access (`visibleFraudLocations`, `canReadFraudFindingScope`);
- list keyset dengan filter severity/rule/location;
- detail endpoint `/api/fraud/findings/:id` dengan per-source redaction;
- digest endpoint `/api/fraud/digest`;
- policy endpoints `/api/fraud/policy` dan `/api/fraud/policy-versions`;
- strict query validation dan manual scan rate limit;
- negative tests unauthorized existence/redaction/exact strings.

HEAD sudah punya fraud API yang lebih baru tetapi lebih sempit:

- `GET /api/fraud/health`, `GET /api/fraud/findings`, `POST /api/fraud/findings/:id/reviews`, `POST /api/fraud/scans` di `src/server/fraud-routes.ts`;
- keyset pagination, canonical review dispositions, review authorization/conflict hardening, browser workflow lebih dari 100 findings;
- policy activation/create service ada di backend/tests, tetapi tidak ada HTTP policy management/digest/detail endpoints yang setara dengan snapshot.

Bagian snapshot yang sudah **superseded/conflicting**:

- vocabulary disposition lama (`acknowledged`, `investigating`, `explained`, `escalated`) tidak sama dengan canonical API current (`reviewed`, `false-positive`, `escalated` mapping);
- manual scan di snapshot memakai permission `fraud.read`, sedangkan HEAD memakai permission eksplisit `fraud.scan`;
- read model dan authorization current sudah diperkeras oleh lane `8ac6125`, `b7bc296`, `bce11ab`, `d470835` serta fraud policy lineage/aggregation lanes berikutnya;
- patch adalah satu wip commit besar dan tidak memisahkan migration/registry/server concerns.

Nilai unik yang masih ada adalah **desain permukaan detail/digest/policy/redaction** yang sesuai bagian HTTP dan UI minimum di `docs/design/anti-fraud-implementation-plan.md`, tetapi belum fully realized di HEAD.

**Rekomendasi: extract ke lane-prompt post-migration** bersama `backup/scraps-feat-antifraud-ui`. Jangan cherry-pick implementasi mentah. Lane baru harus menulis ulang terhadap permission/disposition/current schema, dengan snapshot ini hanya sebagai checklist perilaku. Lane tersebut juga harus memeriksa status owner gate **AF-G3** untuk configurable list-price/HPP visibility; detail/redaction tidak boleh mengasumsikan field cost/list sensitif boleh diekspos hanya karena scrap lama menampilkannya.

### 6.2 `backup/scraps-feat-antifraud-ui` — extract konsep bersama API, jangan pakai patch

Tip: `7b9f3e3a8dfc`, count `620/1`.

Isi snapshot:

- `src/client/fraud-api.ts` typed client yang lebih luas;
- `src/client/screens/admin/FraudScreen.tsx` dan `src/client/screens/admin/fraud-model.ts`;
- tests `client-anti-fraud-model.test.ts`;
- route/nav/permissions wiring dan browser smoke entries.

Nilai unik yang terlihat:

- copy bahwa fraud finding adalah **sinyal detektif**, bukan bukti final/keputusan bersalah;
- copy append-only/immutable yang eksplisit;
- exact rendering untuk money/quantity/percent/count tanpa float;
- grouping findings, filter serialization/deep links, coverage copy yang tidak pernah menyebut partial coverage sebagai “no fraud”;
- detail view model redaction-aware dengan source permission links;
- review submission validation disposition/reason/CAS;
- policy panel untuk versions/activation.

HEAD sekarang sudah mempunyai `src/client/screens/FraudScreen.tsx` functional: health scan, manual scan, list findings dengan keyset accumulation, unreviewed filter, review disposition, audit/result feedback, **dan detail panel** yang menampilkan observed/threshold/window, evidence source ringkas, serta review terakhir. Lane browser QA r4 juga membuktikan workflow review menembus >100 findings. Jadi basis UI dan sebagian detail operasional **sudah superseded**; snapshot tidak boleh dianggap satu-satunya implementasi detail.

Residual UI yang masih bernilai lebih sempit daripada kesan pertama dari diff: bukan “detail panel” itu sendiri, melainkan model redaction-aware/per-source permission links, copy coverage yang lebih ketat, grouping/filter serialization/deep links, digest surface, dan policy management panel. Snapshot masih berguna sebagai referensi UX/model untuk lane lanjutan anti-fraud, terutama bila API detail/digest/policy dibuat.

**Rekomendasi: extract ke lane-prompt post-migration** sebagai satu lane bersama API anti-fraud. Jangan merge atau cherry-pick langsung: path `admin/FraudScreen` dan contract API-nya bergantung pada snapshot lama, sedangkan HEAD sudah memakai route/screen/disposition/permission model yang lebih baru.

### 6.3 `backup/scraps-feat-kasir-credit-ui` — residual paling besar; extract high priority

Tip: `e99762167d8d`, count `646/1`.

Isi snapshot sangat besar:

- `src/client/credit-api.ts`;
- `src/client/screens/KasirCreditPanel.tsx`;
- modifikasi besar `KasirScreen`, `kasir-model`, `types`, API, CSS;
- `tests/client-kasir-credit-model.test.ts` dan browser QA additions.

Fitur konseptual di snapshot:

- memilih customer kredit di cashier;
- membaca effective credit policy;
- menjalankan advisory credit evaluation;
- menampilkan projected exposure global, overdue, status hold, lineage due date;
- override due date dengan reason;
- request/entry approval credit;
- membedakan tender money vs financing sehingga change tidak pernah berasal dari kredit;
- exact money/quantity input hygiene sebelum payload `/api/sales`.

HEAD saat ini **tidak mempunyai cashier credit form**. Ini bukan inferensi semata: `docs/panduan-operator/panduan-kasir.md` secara eksplisit memberi batasan bahwa layar kasir tidak menampilkan kanal Kredit/Piutang dan tidak menyediakan pilihan customer/jatuh tempo; `docs/panduan-operator/panduan-owner.md` juga menyatakan tidak ada form kasir untuk penjualan kredit/piutang pada versi saat ini. Browser QA current membuat credit-sale piutang lewat API fixture, bukan UI kasir.

Artinya branch ini memang mengandung residu produk yang signifikan dan aligned dengan spec piutang/customer-credit. Namun snapshot **tidak executable/mergeable** terhadap HEAD:

- ada transitional `legacyScale0PriceToMinor`, sedangkan cashier current sudah exact-money (`qtyExact`, `unitPriceMinor` canonical strings);
- kontrak evaluasi kreditnya security-incompatible dengan HEAD: snapshot mengirim `openDocuments` dari client, sedangkan endpoint current `/api/customers/:id/credit-evaluation` eksplisit menolak key itu karena exposure harus disuplai server-side adapter; endpoint exposure `/api/piutang/customers/:customerId/exposure` sendiri sudah ada di HEAD tetapi shape/consumer-nya harus dipetakan ulang;
- types/payment/cart model sudah berubah jauh oleh exact-only migration, draft persistence, accessibility, dan idempotency hardening;
- implementation berada dalam satu wip commit, bukan TDD lane yang clean;
- otorisasi/server enforcement harus dinilai ulang terhadap approval dan credit-policy contracts current.

**Rekomendasi: extract ke lane-prompt post-migration, priority tinggi.** Ini adalah satu-satunya backup scrap yang menurut audit ini jelas memetakan ke absent user-facing capability yang masih diakui docs. Lane prompt harus menuntun reimplementation bersih dari spec/current APIs, menggunakan snapshot sebagai reference UX/validation saja. Jangan keep dengan harapan bisa direbase/merge; nilai branch adalah reference material.

### 6.4 `backup/scraps-feat-receivables-openin` — abandon, explicitly rescued

Tip: `99a5aace49ac`, count `618/1`.

Snapshot berisi `src/receivables/opening-balance.ts` 553 lines dan tests 368 lines untuk dry-run/commit import opening receivables.

HEAD sudah menyelamatkan dan memperkuat kontrak ini. Commit `d3330da feat: rescue opening receivables import contract` secara eksplisit menyatakan: “Preserve the uncommitted Task 11 opening-balance implementation and integrate it with the current exact-money, permission, journal-linkage, and audit contracts.” Integration merge-nya adalah `d622e7f merge: rescue receivables opening balance - union permission registry`.

Bukti current lebih kuat daripada snapshot:

- `src/receivables/opening-balance.ts` current 628 lines vs snapshot 553;
- approval-backed commit dengan payload version `receivables-opening-import-commit-v1`;
- approval payload mismatch fail-closed tanpa consume;
- journal linkage, exact checksum, batch AR reconciliation, audit write, permission matrix tests;
- tests current 466 lines vs snapshot 368.

**Rekomendasi: abandon.** Tidak ada residual unik yang layak ditambang. Branch ini adalah contoh backup yang sudah berhasil diselamatkan ke main.

## 7. Branch dari audit stale sebelumnya — status current

### 7.1 `docs/adversarial-review-round6` — abandon, exact same document already in HEAD

Tip: `edd90ad85996`, count `476/1`.

Satu commit `docs: update adversarial review verification baseline` mengubah `docs/reviews/adversarial-review-round6-2026-12.md`.

Audit stale sebelumnya sudah menilai patch ini valuable/docs-only dan cherry-pick sebagai `52ef38a`. Verifikasi current:

- blob `docs/adversarial-review-round6:docs/reviews/adversarial-review-round6-2026-12.md` = blob `origin/main` untuk file yang sama (`3b3e9352d7`);
- `git log` file di HEAD memang berisi `52ef38a docs: update adversarial review verification baseline`.

Branch tetap tampil unmerged hanya karena commit asli `edd90ad` berbeda hash dari cherry-pick. Tidak ada delta content.

**Rekomendasi: abandon/delete-safe setelah owner housekeeping.** Jangan cherry-pick lagi.

### 7.2 `docs/operations-readiness-final` — abandon, superseded by integration/alignment

Tip: `dffff5b1343a`, count `903/3`.

Tiga commit branch-only menambah `docs/design/backup-restore-operational-readiness.md` versi readiness final lama.

Controlling evidence di `docs/reviews/ops-readiness-reconciliation-2026-12.md` dan audit stale sebelumnya tetap valid:

- substance diintegrasikan ke main oleh `e3bc806 docs: integrate backup restore readiness package`;
- status kemudian di-forward-update oleh `e1c4150 docs: align backup capability status`;
- blob branch berbeda dari HEAD, tetapi delta-nya adalah canonical/status lama yang justru stale terhadap implementation current.

**Rekomendasi: abandon.** Mengambil file branch akan mengembalikan klaim lama dan meregresikan dokumentasi.

### 7.3 `feat/identity-recovery-complete` — abandon, final files bit-identical

Tip: `9a7ba9cba335`, count `884/7`.

Tujuh commit recovery hardening/docs. Verifikasi current terhadap HEAD:

- `docs/runbooks/identity-recovery.md` blob branch = HEAD;
- `scripts/recover-owner.ts` blob branch = HEAD;
- `tests/identity-recovery.test.ts` blob branch = HEAD.

Ini mengonfirmasi laporan identity reconciliation: patch-patch branch sudah masuk melalui counterpart/reimplementation, dan final state tidak menyimpan apapun yang hilang.

**Rekomendasi: abandon/delete-safe setelah owner housekeeping.** Tidak ada extraction.

### 7.4 `feat/identity-recovery-task14` — abandon; unique commit rejected-by-spec

Tip: `32fb2fa54c2c`, count `900/5`.

Lima commit branch-only. Empat superseded menurut `docs/reviews/identity-branch-reconciliation-2026-12.md`; satu commit `6ad83d2 feat: add atomic recovery device enrollment` memang tidak ada di HEAD.

Namun absence itu bukan missing work yang boleh diambil. Current runbook/spec menyatakan recovery tidak membuat device enrollment/session otomatis; enrollment otomatis memerlukan owner decision dan spec baru. File final branch juga berbeda dari HEAD karena HEAD membawa hardening yang lebih baru; mengambil file branch akan regresi.

**Rekomendasi: abandon.** Bila automatic/first-trusted-device enrollment suatu hari diinginkan, buat spec baru dari nol. Jangan menambang patch ini sebagai implementation shortcut.

### 7.5 `fix/r4-scale-harness` — extract ide residual kecil; bukan implementation source

Tip: `293a6ad4a9b1`, count `526/1`.

Commit `fix: make scale rehearsal evidence operational and honest` mengubah `scripts/scale/*` dan `tests/scale/*` secara besar. Audit stale sebelumnya sudah menunjukkan:

- remote counterpart `origin/fix/r4-scale-harness` sudah ancestor main;
- scope utama local commit — canonical dataset hashing, protected backup verification, operational write/concurrency rehearsal — masuk ke main dalam dua commit split yang lebih baru;
- current `scripts/scale/rehearse-production-scale.ts` sudah punya `writeOperations` dan rehearsal exact paths yang jauh lebih current;
- commit local adalah mixed scripts/tests/README, bukan docs-only, sehingga tidak eligible untuk port ringan.

Nilai residual hanya konseptual: README yang lebih rinci dan ide configurable concurrency measurement. Keduanya tidak dapat disalin karena sebagian factual stale terhadap implementation current.

**Rekomendasi: extract ke lane-prompt low-priority** bila owner masih ingin mengevaluasi configurable concurrency/documentation harness. Kalau owner menilai ide itu tidak perlu, branch dapat diabandon karena implementation scope utama sudah superseded. Jangan merge/rebase branch ini.

## 8. Salvage dokumentasi `proof/positive-chain-e2e` — abandon

Tip: `fa5785c8d8ad`, count `389/1`.

Commit: `wip-salvage: uncommitted positive-chain doc revision preserved (NOT for merge during freeze)`.

Satu-satunya file adalah `docs/reviews/positive-chain-proof-2026-12.md`, dengan diff empat baris. Isi substantive dokumen sudah ada di HEAD melalui `7ebde0d docs: prove exact-money positive chain end to end`. Delta salvage hanya menghapus trailing double-space Markdown hard-break pada empat metadata lines; itu formatting churn, bahkan dapat mengurangi rendering line-break yang disengaja.

**Rekomendasi: abandon.** Tidak ada substance baru dan tidak ada lane-prompt yang perlu dibuat.

## 9. Rekomendasi lane-prompt yang layak dibuat post-migration

Audit ini tidak membuat lane-prompt baru karena scope tugas adalah inventory/audit. Bila owner menyetujui rekomendasi extraction, prioritasnya adalah:

1. **Post-migration cashier credit sale UI** — dari residual `backup/scraps-feat-kasir-credit-ui`.
   Scope: customer selection, advisory evaluation memakai server-side exposure/current contract, due date policy/override, approval request/consume, exact financing-vs-tender math, browser QA. Ini adalah absent capability yang saat ini explicitly documented sebagai limitation operator.

2. **Post-migration fraud detail/digest/policy/redaction surface** — gabungan konsep `backup/scraps-feat-antifraud-api` + `backup/scraps-feat-antifraud-ui`.
   Scope: detail endpoint dengan source redaction, digest endpoint, policy list/create/activation API sesuai current permission decisions, exact/redaction-aware UI. Harus ditulis ulang terhadap disposition `reviewed|false-positive|escalated`, `fraud.scan`, policy lineage, dan aggregation hardening current.

3. **Post-migration WhatsApp reminder privacy hardening** — dari `x/feat-reminder-wa-r2`.
   Scope: keputusan privacy gate `customer.read`, implementation bila disetujui, penyesuaian probe current bila behavior berubah, optional direct immutable-row assertion untuk `receivable_followups`, dan optional product-copy review tentang penampilan jumlah hari. Jangan mengulang proof wa.me/copy/catat WA yang sudah ada di `tests/browser-qa/r7-supplemental-probe.mjs` kecuali untuk memperluasnya.

4. **Low-priority scale harness configurability/docs** — dari `fix/r4-scale-harness` hanya bila owner masih peduli configurable concurrency/README.
   Jangan buka kembali scope implementation yang sudah superseded.

## 10. Branch yang aman diabandon tanpa extraction

Tidak ada kehilangan nilai substance yang teridentifikasi bila refs berikut diabandon setelah owner housekeeping:

- `backup/scraps-feat-receivables-openin` — rescued explicitly oleh `d3330da`/`d622e7f`;
- `docs/adversarial-review-round6` — blob final exact sama dengan HEAD melalui `52ef38a`;
- `docs/operations-readiness-final` — superseded oleh `e3bc806` + `e1c4150`;
- `feat/identity-recovery-complete` — ketiga file final bit-identical dengan HEAD;
- `feat/identity-recovery-task14` — superseded kecuali automatic enrollment yang rejected-by-spec;
- `fix/r11-replay-single-use-r2` — replay single-use fix sudah integrated oleh `3792e9b`;
- `proof/positive-chain-e2e` — whitespace-only salvage;
- `x/fix-mutation-rate-limits` — 0 ahead/ancestor, implementation dan hardening lanjutan sudah HEAD;
- `x/fix-double-submit-cart` — 0 ahead/ancestor, implementation r2 sudah HEAD.

Sekali lagi, lane ini tidak menghapus refs. “Aman diabandon” adalah keputusan nilai, bukan tindakan destructive.

## 11. Risiko dan catatan freeze

1. **Jangan cherry-pick implementation apapun selama freeze.** Semua kandidat residual menyentuh `src/` atau `scripts/` dan harus menunggu post-migration lane.
2. **Patch lama tidak compatible dengan current exact-money/permission contracts.** Ini terutama berlaku untuk cashier credit dan fraud scraps.
3. **Privacy gate WhatsApp adalah temuan implementation current yang sengaja hanya didokumentasikan.** Saya tidak mengubah implementation sesuai instruksi freeze.
4. **Ancestry 0-ahead adalah bukti kuat incorporated untuk dua branch `x/fix-*`, tetapi semantic verification tetap dilakukan** melalui merge commits, commit bodies, dan tests current agar tidak salah menyatakan “hanya kebetulan ancestor”.
5. **Rekomendasi extraction bukan approval implementation.** Owner tetap harus memutuskan scope post-migration dan apakah behavior lama masih sesuai keputusan produk terbaru.

## 12. Verifikasi lane

`npm run verify` dijalankan di worktree lane ini setelah dependencies dipasang dengan `npm ci` (run pertama gagal karena `node_modules`/`tsc` belum ada di worktree). Hasil final:

- `tsc --noEmit` — pass;
- `node scripts/check-exact-money-static.ts` — pass; output berisi baseline-debt entries yang memang sudah dibaselined, bukan failure baru;
- `npm test` — **1885 pass, 0 fail, 0 skipped**;
- exit code `npm run verify` — **0**.

Tidak ada perubahan implementation; `git status --short` setelah verify hanya menunjukkan dokumen ini sebagai file baru.
