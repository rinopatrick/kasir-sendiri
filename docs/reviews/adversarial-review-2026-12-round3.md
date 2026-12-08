# Adversarial review round 3 — batch `effccbc..HEAD`

Tanggal review: 2026-12-08
Lane: read-only analysis. Dokumen ini satu-satunya file yang ditulis.
Branch review: `docs/adversarial-review-round3`
Range yang direview: `effccbc0d21c9b532fc4301507689748fe69db0e..d622e7febcf2b8a5a146814debe79fe3900fbfc1` (`effccbc..HEAD`, 7 commit, 39 file, +2621/-190).

## Scope dan metode

Saya membaca diff dan konteks runtime untuk tujuh commit batch:

1. `54b4229` backup capability matrix,
2. `a804333` manual hold approval-backed,
3. `d3330da` rescue opening receivables import,
4. `2f8973e` exact money reads fail closed,
5. `6ccf9cc` exact field provenance untuk clients,
6. `9395994` exact money static governance,
7. `35c0a75` unsupported drawer precision pair coverage.

Review ini statik/read-only terhadap kode produksi dan test evidence. Saya tidak menjalankan mutasi database/artifacts dan tidak mengubah kode produksi. Fokusnya adversarial: apakah klaim “exact”, “approval-backed”, “capability enforcement”, dan “dry-run non-mutating” benar-benar berdiri pada jalur produksi, bukan hanya pada nama type/test happy path.

## Ringkasan temuan

| ID | Severity | Area | Temuan |
|---|---:|---|---|
| R3-01 | **high** | exact/legacy authority | Exact sale seam masih menurunkan input exact ke JS `number` sebelum posting; price-floor dan inventory path tetap floating-point sehingga boundary exact dapat diputuskan salah. |
| R3-02 | **high** | exact/legacy provenance | Fraud/evidence exact masih dimanufaktur dari field legacy untuk semua sale, termasuk sale legacy-only; read model kemudian melabeli hasilnya `exact`. R2-05 belum authoritative. |
| R3-03 | **medium** | exact/legacy API contract | Satu field exact membuat seluruh sale masuk exact mode dan response diberi `exactStatus: exact`, padahal field lain boleh diam-diam fallback dari legacy number. |
| R3-04 | **high** | manual hold policy | Manual hold mengevaluasi policy dengan `locationId: null`; hard-deny rule yang scoped ke location device tidak pernah cocok. Approval object memang nyata, tetapi policy deny dapat dilewati. |
| R3-05 | **medium** | backup capability matrix | Matrix dipaksakan di service entrypoint, tetapi wiring capability create salah: semua `kind` diauthorize sebagai `manual_create`; scheduler `automatic_create` tidak dapat memakai service, sementara human dapat membuat kind `scheduled`. |
| R3-06 | **medium** | backup packaging/foundation | Sebagian matrix adalah packaging/aspirational, bukan enforcement nyata: `write_approved_encrypted_copy`, `retention_hold`, `restore`, dan export tidak punya konsumen implementasi yang sesuai; plaintext local copy tetap memakai capability lain. |
| R3-07 | **high** | rescue opening balance | Commit import tidak approval-backed: input tidak membawa approval object, service hanya capability-check, dan status batch `approved` dapat dicapai tanpa approval object. Posting juga tidak mengevaluasi ulang policy. |
| R3-08 | **medium** | rescue opening permission composition | Permission efektif commit adalah composite tersembunyi: `piutang.opening.import` + `accounting.cutover.post` + `bootstrap.read`; registry hanya mendokumentasikan surface pertama. |
| R3-09 | **medium** | cross-cutting error contract | Error approval manual hold tidak konsisten dengan sale/central approval contract: status/code berbeda dan expired/consumed/locked dikolaps ke satu `approval_invalid`. |

## Verdict per area

| Area | Verdict |
|---|---|
| 1. R2-05/06 exact/legacy authority | **FAIL — partial only.** R2-06 tampak diperbaiki, tetapi R2-05 masih gagal secara provenance dan exact sale authority masih floating-point pada jalur kritikal. |
| 2. Manual hold approval-backed | **PARTIAL.** Approval object benar eksplisit dan consume transaction-bound; payload union cukup ketat. Namun location-scoped hard deny bypass adalah high. |
| 3. Backup substrate task 3 | **PARTIAL.** Enforcement tidak opt-in pada entrypoint service yang ada, tetapi matrix salah-wire untuk create kind dan sebagian capability belum dikonsumsi implementasi nyata. |
| 4. Rescue opening balance integration | **PARTIAL.** Exact-money representation dan dry-run non-mutating kuat; commit tidak approval-backed dan permission composition tersembunyi. |
| 5. Cross-cutting consistency | **FAIL.** Error contract approval dan permission composition tidak konsisten; packaging registry mendahului enforcement nyata. |

**Verdict akhir: REJECT / belum siap dianggap menutup round 2.** Ada empat high-severity correctness/authorization issues. Batch boleh dilanjutkan hanya setelah R3-01/R3-02/R3-04/R3-07 diperbaiki atau explicitly risk-accepted oleh owner dengan scope transitional yang jujur.

---

## Temuan detail

### R3-01 — high: exact sale masih dieksekusi sebagai float pada jalur posting

**Severity:** high
**File:line:** `src/receivables/sale-credit.ts:57-63`, `src/receivables/sale-credit.ts:120`, `src/receivables/sale-credit.ts:142-157`, `src/posting.ts:485-488`

**Evidence**

- Komentar seam menyatakan string minor/quantity/percent “authoritative” (`src/receivables/sale-credit.ts:105-113`), tetapi implementasi pertama-tama memanggil `exactSaleInputToLegacy(input)` (`:120`).
- `exactLegacyNumber` hanya membandingkan decimal text dengan `String(number)`/round-trip decimal (`src/receivables/sale-credit.ts:57-63`; `src/lib/exact-number.ts:46-63`). Ini tidak berarti nilai decimal terwakili exact dalam binary IEEE-754; `0.1`, `33.333333`, dan banyak decimal lain tetap float binary.
- `postExactSaleDocument` memasukkan `legacy.lines`/`legacy.payments` ke `postSaleDocument` (`src/receivables/sale-credit.ts:142-149`) dan hanya menyertakan exact input sebagai cross-check (`:156`).
- Price floor tetap arithmetic JS number: `effectivePrice = input.unitPrice * (1 - discountPercent / 100)`, lalu dibandingkan terhadap `cost` dengan toleransi float `1e-9` (`src/posting.ts:485-488`).

**Repro reasoning**

Contoh boundary:

- exact unit price `100000000.00` major,
- exact discount `33.333333` percent,
- exact effective price seharusnya `66666667.00`,
- cost floor `66666667.00`.

Dalam arithmetic JS:

```text
100000000 * (1 - 33.333333 / 100)
= 66666666.99999999
```

Selisihnya sekitar `7.45e-9`, lebih besar dari toleransi `1e-9`, sehingga `effectivePrice + 1e-9 < cost` menjadi true dan sale pada equality boundary ditolak. Pada ukuran/signifikansi lain arah error dapat berbeda; yang penting bukan satu contoh acceptance/rejection, melainkan authority exact tidak menentukan hasil. Input exact hanya dipakai untuk agreement check dan beberapa total, sedangkan decision bisnis sensitif tetap diturunkan dari float.

**Rekomendasi**

- Teruskan exact qty/unit price/discount sebagai scaled integer/decimal ke sale posting dan evaluasi price floor dengan exact decimal/rational arithmetic, bukan `number`.
- Jika floor memang disengaja legacy selama transitional window, dokumentasikan sebagai non-authoritative compatibility rule dan blokir exact sale yang memerlukan precision di luar envelope aman; jangan klaim seam exact authoritative.
- Tambahkan regression test boundary di atas dengan nilai besar sehingga epsilon `1e-9` tidak menutupi error.

### R3-02 — high: provenance `exact` pada read model masih dapat dimanufaktur dari sale legacy-only

**Severity:** high
**File:line:** `src/payments.ts:899-913`, `src/fraud/evidence-writer.ts:39-42`, `src/fraud/evidence-writer.ts:65`, `src/server/http.ts:226-236`, `src/server/http.ts:255-257`

**Evidence**

- Setiap sale document, tanpa memandang apakah request memakai exact contract atau legacy contract, memanggil `captureSaleLineEvidence` dengan `line.qty`, `line.unitPrice`, `line.discountPercent` legacy numeric (`src/payments.ts:899-906`) dan `captureSalePaymentEvidence` dengan `payment.amount` legacy numeric (`:907-913`).
- Writer evidence mengkonversi nilai legacy tersebut menjadi exact-like integer (`legacyQuantityEvidenceToQuantity`, `legacyMajorRupiahEvidenceToMoneyMinor`, `legacyPercentEvidenceToPercentRate`) pada `src/fraud/evidence-writer.ts:39-42` dan `:65`.
- Read path kemudian memprioritaskan evidence columns dan menandai field sebagai `exact` (`src/server/http.ts:226-236`, `:255-257`, `:270-272`).

**Repro reasoning**

1. Post sale memakai legacy-only body dengan angka sederhana yang kebetulan representable, tanpa satu pun exact input field.
2. Sale tetap menulis fraud/evidence rows karena capture tidak conditional pada `input.exactInput`.
3. Read stock/movement selanjutnya menemukan evidence rows dan mengembalikan `exactStatus: exact`.
4. Client sekarang melihat provenance yang lebih kuat daripada kenyataan: nilai exact itu bukan berasal dari exact input authority, melainkan hasil konversi legacy REAL/numeric compatibility path.

Ini adalah regresi semantic terhadap tujuan R2-05. `exactStatus` memang sekarang ada, tetapi statusnya dapat berbohong pada level provenance. Masalah ini tidak bergantung pada floating divergence; bahkan bila nilainya numerically equal, lineage-nya salah.

**Rekomendasi**

- Capture evidence exact hanya dari exact input yang benar-benar ada, dengan provenance eksplisit (`exact_input`, `legacy_projection`, `legacy_derived`) di schema.
- Untuk sale legacy-only, evidence harus diberi status legacy-derived atau tidak dipakai sebagai sumber `exact` read model.
- Ubah writer/call signature agar menerima exact payload optional; jangan infer ulang dari legacy bila exact input ada.
- Tambahkan API regression: legacy-only sale tidak boleh menghasilkan `exactStatus: exact` pada read-back.

### R3-03 — medium: satu field exact membuat seluruh sale dilabeli exact meskipun field lain fallback legacy

**Severity:** medium
**File:line:** `src/server/http.ts:1559-1585`, `src/server/http.ts:1587-1593`, `src/server/http.ts:1607-1623`, `src/server/http.ts:1727-1748`

**Evidence**

- `exactMoneyField`, `exactQuantityField`, dan `exactPercentField` mengambil `exactValue ?? legacyValue` (`src/server/http.ts:1563`, `:1572`, `:1582`).
- `saleUsesExactContract` mengembalikan true bila **salah satu** exact key muncul pada salah satu line/payment (`src/server/http.ts:1587-1593`).
- Untuk non-credit sale, tidak ada requirement bahwa semua qty/price/discount/payment exact; check `!qty.exact`/`!unitPrice.exact`/`!amount.exact` hanya dilakukan saat financing/credit (`src/server/http.ts:1610`, `:1623`).
- Response kemudian memakai satu boolean `usesExactContract` dan mengisi semua `exactStatus` total sebagai `'exact'` (`src/server/http.ts:1738-1748`).

**Repro reasoning**

Kirim sale non-credit dengan `qtyExact` pada line tetapi hanya legacy `unitPrice` dan legacy payment `amount`. Satu exact key memicu exact mode. Missing exact fields diisi dari legacy number. Response tetap menyatakan `totalMinor`, `totalTenderedMinor`, `totalFinancedMinor`, dan `changeMinor` semuanya `exact`. Client tidak dapat membedakan input exact penuh dari mixed transitional input.

**Rekomendasi**

- Exact mode harus all-or-nothing per document, atau response harus membawa provenance per field/input dan aggregate status `mixed_legacy`/`legacy_only`.
- Jangan gunakan keberadaan satu exact key sebagai label document-level exact.
- Tambahkan contract test mixed input di atas.

### R3-04 — high: manual hold melewati location-scoped hard-deny policy

**Severity:** high
**File:line:** `src/customer-credit/service.ts:374-376`, `src/identity/authorization.ts:507`, `src/identity/authorization.ts:441`, `src/identity/authorization.ts:453`

**Evidence**

- Manual hold memanggil `evaluateActionPolicy(db, actor, MANUAL_HOLD_ACTION_TYPE, { locationId: null })` (`src/customer-credit/service.ts:375`).
- `evaluateActionPolicy` hanya memakai `actor.locationId` bila `context.locationId` **undefined**; explicit null meng-overridenya (`src/identity/authorization.ts:507`).
- Query rule hanya mengambil rule global (`location_id IS NULL`) atau rule yang sama persis dengan location context (`location_id = ?`) (`src/identity/authorization.ts:441`, `:453`). Dengan context null, rule location-specific tidak cocok.

**Repro reasoning**

1. Buat hard-deny policy untuk action `customer.credit_hold.write` pada location 1.
2. Actor device terikat location 1 dan punya capability + approval valid.
3. Manual hold tetap mengevaluasi policy seolah location null, sehingga rule deny location 1 tidak masuk kandidat.
4. Mutation lanjut selama tidak ada global deny.

Ini bukan masalah approval object: consume memang transaction-bound. Masalahnya overlay policy yang seharusnya tidak dapat di-approve/di-bypass tidak dievaluasi pada scope yang benar.

**Rekomendasi**

- Pass `Number(actor.locationId)` pada preflight dan consume-time evaluation.
- Tambahkan regression test location-scoped deny untuk manual hold.
- Audit call site `evaluateActionPolicy` lain yang explicitly mengirim null; null harus berarti intentionally global-only, bukan default operasional.

### R3-05 — medium: backup capability create salah-wire; `automatic_create` tidak reachable, human dapat menulis kind scheduled

**Severity:** medium
**File:line:** `src/backup/service.ts:99-113`, `src/backup/service.ts:170-173`, `src/backup/capability-matrix.ts:30-33`, `src/backup/capability-matrix.ts:98-100`

**Evidence**

- Matrix memberi `backup.scheduler` capability `automatic_create` dan `write_approved_encrypted_copy` (`src/backup/capability-matrix.ts:30-33`).
- Human explicitly ditolak untuk `automatic_create` (`src/backup/capability-matrix.ts:98-100`).
- Namun service tidak pernah memetakan `kind` ke capability. Semua create diauthorize melalui permission `'backup.create'` yang dipetakan tetap ke `'manual_create'` (`src/backup/service.ts:101-113`).
- `createLocalBackup` tetap menerima `kind` arbitrary dari whitelist `manual|scheduled|pre_update|pre_restore|drill` (`src/backup/service.ts:170-173`).

**Repro reasoning**

- Direct domain call `createLocalBackup(db, humanOwner, { kind: 'scheduled', ... })` lolos sebagai `manual_create`, lalu menulis inventory berjenis `scheduled` walau human tidak boleh memakai `automatic_create`.
- Sebaliknya `backupServiceActor('backup.scheduler')` yang menurut matrix memiliki `automatic_create` tetap gagal memakai service create karena service meminta capability `manual_create`.

Jadi enforcement memang tidak opt-in — semua service entrypoint memanggil `authorize` — tetapi authority yang ditegakkan bukan capability yang benar.

**Rekomendasi**

- Pisahkan API `createManualBackup` vs `createAutomaticBackup`, atau turunkan capability dari `kind`/caller operation.
- Buat scheduler end-to-end yang benar-benar memakai service actor dan automatic capability.
- Tolak `kind != 'manual'` untuk human/manual path sampai scheduler substrate ada.

### R3-06 — medium: sebagian backup capability matrix adalah packaging/aspirational, bukan enforcement nyata

**Severity:** medium
**File:line:** `src/backup/capability-matrix.ts:6-13`, `src/backup/capability-matrix.ts:46-51`, `src/backup/service.ts:101-107`, `src/backup/service.ts:427-476`, `src/identity/permission-registry.ts:704-735`

**Evidence**

- Matrix mendeklarasikan capability luas: encrypted copy, retention hold, export bytes, restore, remote restore (`src/backup/capability-matrix.ts:6-13`).
- Permission registry juga menambahkan internal surfaces untuk retention hold, catalog orchestration, copy orchestration, dan process actors (`src/identity/permission-registry.ts:704-735`).
- Tetapi service map hanya memakai enam permission existing dan memetakan copy ke `copy_tracked_local` (`src/backup/service.ts:99-107`).
- Implementasi copy yang nyata menyalin plaintext snapshot/manifest ke local working copy dan verification status; tidak ada encryption/package protection maupun `approvedDestinationId` (`src/backup/service.ts:427-476`).
- Tidak ada konsumen production untuk retention hold; restore/export tetap fail-closed/reserved.

**Repro reasoning**

Ini bukan remote bypass pada HTTP/CLI yang ada: route dan CLI memang lewat service. Risikonya berbeda: operator/reviewer dapat membaca matrix/registry sebagai capability aktual padahal sebagian hanya nomenklatur masa depan. Scheduler diberi `write_approved_encrypted_copy`, tetapi tidak ada operasi copy terenkripsi yang dapat ia lakukan; sebaliknya plaintext local copy tetap berjalan melalui capability lain.

**Rekomendasi**

- Pisahkan `implemented` vs `reserved-future` secara eksplisit dalam matrix dan permission registry.
- Jangan beri service actor capability yang belum mempunyai implementation consumer.
- Bila plaintext local working copy memang diizinkan transitional, namai capability/status operational apa adanya; jangan menyamakannya dengan approved encrypted copy.

### R3-07 — high: commit rescue opening balance tidak approval-backed

**Severity:** high
**File:line:** `src/receivables/opening-balance.ts:42-50`, `src/receivables/opening-balance.ts:270-274`, `src/receivables/opening-balance.ts:471-500`, `src/accounting/cutover.ts:330-332`, `src/accounting/cutover.ts:360-363`, `src/accounting/cutover.ts:417-463`

**Evidence**

- Input `CreateOpeningReceivablesInput` hanya berisi batch id, posting/import idempotency key, mode, expected guards, dan documents; tidak ada approval object (`src/receivables/opening-balance.ts:42-50`).
- Authorization import hanya `requireCapability(..., 'piutang.opening.import', ...)` per origin location (`src/receivables/opening-balance.ts:270-274`).
- Commit langsung memanggil `postOpeningBalanceBatch` dan insert documents (`src/receivables/opening-balance.ts:495-508`); tidak ada `consumeApproval` untuk payload import/checksum.
- Status batch `approved` sendiri dapat dicapai tanpa approval object bila actor punya capability dan policy tidak require approval (`src/accounting/cutover.ts:330-332`, `:360-363`).
- `postOpeningBalanceBatch` tidak mengevaluasi policy lagi; ia hanya capability-check dan status-check (`src/accounting/cutover.ts:417-463`).

**Repro reasoning**

1. Actor dengan `accounting.cutover.post` membuat batch dan memanggil `approveOpeningBalanceBatch` tanpa approval object. Karena tidak ada policy require-approval, status menjadi `approved`.
2. Actor yang sama/operator lain dengan `piutang.opening.import` memanggil commit import.
3. Commit memposting opening journal dan membuat immutable receivable facts tanpa approval object apa pun yang mengikat checksum dokumen, batch, mode commit, atau operator intent.
4. Jika policy diperketat setelah batch approved tetapi sebelum posting/import, posting path tidak mengevaluasi ulang policy tersebut.

**Positif yang tetap diakui**

- Dry-run berhenti sebelum transaksi/post/insert (`src/receivables/opening-balance.ts:482-493`) dan validation/authorization yang terlihat read-only. Saya tidak menemukan write bisnis pada dry-run.
- Representation money di import ini sendiri memakai canonical integer string/bigint dan SQLite bigint exact, bukan float.

**Rekomendasi**

- Tambahkan approval object eksplisit untuk commit import, dengan payload mengikat `openingBalanceBatchId`, checksum dokumen, document count, posting/import idempotency key, location set, dan mode `commit`.
- Consume approval atomik dalam transaksi commit setelah revalidasi state.
- Re-evaluate cutover policy saat posting, bukan hanya saat approval status dibuat.
- Jika desain akhirnya memang capability-only, ubah dokumentasi/terminologi: jangan klaim approval-backed.

### R3-08 — medium: permission composition commit opening import tersembunyi dan tidak sesuai registry surface

**Severity:** medium
**File:line:** `src/receivables/opening-balance.ts:270-274`, `src/receivables/opening-balance.ts:499`, `src/accounting/cutover.ts:423`, `src/accounting/journal-service.ts:279-283`, `src/identity/permission-registry.ts:607-608`

**Evidence**

- Import check permission `piutang.opening.import` (`src/receivables/opening-balance.ts:270-274`).
- Commit kemudian memanggil `postOpeningBalanceBatch` (`src/receivables/opening-balance.ts:499`), yang juga menuntut `accounting.cutover.post` pada semua batch locations (`src/accounting/cutover.ts:423`).
- `postBusinessDocument` menambahkan requirement `bootstrap.read` (`src/accounting/journal-service.ts:279-283`).
- Registry internal surface hanya mendokumentasikan `domain:piutang.opening.import -> piutang.opening.import` (`src/identity/permission-registry.ts:607-608`); composite dependency ini tidak terlihat sebagai satu kontrak operasional.

**Repro reasoning**

Buat role operator migration dengan dua permission yang tampak masuk akal dari nama domain: `piutang.opening.import` dan `accounting.cutover.post`. Dry-run dapat lolos sebagian, tetapi commit gagal di dalam posting journal karena `bootstrap.read` tidak ada. Ini adalah authorization composition surprise dan membuat runbook/role packaging tidak dapat diprediksi dari registry.

**Rekomendasi**

- Hilangkan requirement `bootstrap.read` dari internal journal posting atau gantikan dengan permission domain yang benar.
- Jika composite memang disengaja, modelkan sebagai permission bundle/runbook requirement dan tambahkan test role minimal end-to-end.
- Registry harus menyatakan semua enforcement surfaces yang dilalui commit, bukan hanya outermost permission.

### R3-09 — medium: error contract manual hold tidak konsisten dengan approval flow lain

**Severity:** medium
**File:line:** `src/server/customer-credit-routes.ts:25-37`, `src/server/customer-credit-routes.ts:77`, `src/server/http.ts:386-400`, `src/server/http.ts:1783-1785`

**Evidence**

- Manual hold approval-required dikembalikan sebagai HTTP `409` code lowercase `approval_required` (`src/server/customer-credit-routes.ts:25-29`).
- Sale override approval-required dikembalikan sebagai HTTP `403` code uppercase `APPROVAL_REQUIRED` (`src/server/http.ts:1783-1785`).
- Central approval mapper membedakan `approval_consumed`, `approval_expired`, `approval_locked`, `approval_mismatch`, dan `approval_invalid` (`src/server/http.ts:386-400`).
- Customer-credit route malah memetakan hampir semua error approval ke `approval_invalid`, dengan khusus `approval_payload_mismatch` (`src/server/customer-credit-routes.ts:31-34`).

**Repro reasoning**

Client/operator automation yang sudah menangani sale approval flow tidak dapat memakai state machine yang sama untuk manual hold. Expired vs consumed vs locked—yang membutuhkan remediation berbeda—tidak dapat dibedakan. Ini bukan sekadar kosmetik karena approval flow sengaja machine-readable.

**Rekomendasi**

- Satukan status/code approval-required lintas domain (pilih satu kontrak dan migrasikan client).
- Reuse central `approvalConflictCode` untuk manual hold.
- Tambahkan contract test matrix expired/consumed/locked/mismatch pada manual hold dan sale.

---

## Hal yang tampak benar / tidak saya jadikan temuan

1. **R2-06 precision pair tampak diperbaiki.** `exactOrLegacyMinor` sekarang memanggil `minorUnitsOfLegacyMoney` dan tidak menelan precision error; mismatch/precision unsupported akan throw (`src/payments.ts:563-578`). Test API baru juga mencakup unsupported pair drawer (`tests/exact-money-api-contract.test.ts` sekitar lines 286-312).
2. **Manual hold approval object bukan sekadar rename.** Ada payload versioned, policyVersion, location binding, canonical hash validation, preflight `validateApprovalForConsumption`, dan consume di transaksi sebelum update (`src/customer-credit/service.ts:353-416`). Payload validator menolak unknown keys baik di route request maupun canonical approval registry (`src/server/http.ts:1982-2004`; `src/identity/approvals.ts:532-576`).
3. **Backup enforcement tidak opt-in pada service functions yang ada.** HTTP dan CLI sama-sama masuk ke service, dan service memanggil `authorize` internal sebelum create/list/verify/copy/drill/restore-prepare. Tidak ada route backup yang memanggil SQLite/filesystem copy langsung tanpa service.
4. **Opening receivables dry-run tampak non-mutating untuk business facts.** Mode dry-run return sebelum transaksi, posting journal, insert receivable, atau audit success. Validation hanya read batch/customer/location/capability state.
5. **Opening receivables money representation sendiri exact.** Input menolak JSON number/raw bigint untuk money, memakai canonical minor-unit strings dan bigint SQLite; saya tidak menemukan float residue dalam perhitungan total/checksum import.

## Prioritas perbaikan yang saya rekomendasikan

1. **R3-07** — putuskan dan implementasikan approval contract commit opening import.
2. **R3-01 + R3-02** — perbaiki exact authority/provenance sebagai satu slice; jangan hanya menambah label.
3. **R3-04** — perbaiki location policy evaluation manual hold.
4. **R3-05/R3-06** — selaraskan backup matrix dengan operasi yang benar-benar ada.
5. **R3-08/R3-09/R3-03** — rapatkan permission/error/exact input contract sebelum batch berikutnya menumpuk abstraksi baru.
