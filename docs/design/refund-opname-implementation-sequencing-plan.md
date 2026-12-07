# Refund/Return vs Stock Opname — Implementation Sequencing Plan

Status: docs-only lane-local planning, 2026-12-07. Baseline current schema: **v13** (`SCHEMA_VERSION = 13`). Dokumen ini bukan implementasi, bukan owner decision baru, dan bukan final migration numbering. Semua nomor migration di sini adalah placeholder lane-local yang wajib di-renumber orchestrator saat integrasi.

## 0. Rekomendasi eksekutif

Setelah `receivables-core` dan exact-money prerequisite stabil, urutan implementation yang direkomendasikan adalah:

1. **Stock opname/koreksi stok lebih dulu**.
2. **Refund/return penjualan setelahnya**.

Ini bukan penilaian bahwa refund kurang penting. Ini urutan conservative production-grade: opname memvalidasi exact immutable movement ledger, valuation, adjustment reversal, approval financial posting, audit, dan multi-process SQLite pada blast radius yang lebih kecil daripada refund. Refund kemudian dibangun di atas invariant inventory yang sudah terbukti, sambil menambah cash-out, repayment claim, drawer accounting, dan sale/payment anchoring yang lebih berisiko.

Per ADR 0014, refund/return dan stock opname boleh **direncanakan paralel**, tetapi runtime/schema/financial writes tetap serial terhadap receivables/exact-money dan terhadap satu sama lain di orchestrator/integration branch.

## 1. Sumber otoritas

Dokumen ini membaca dan tidak menggantikan:

- `docs/design/refund-return-implementation-spec.md`
- `docs/design/stock-opname-implementation-spec.md`
- `docs/design/exact-money-migration-plan.md`
- `docs/design/anti-fraud-implementation-spec.md`
- `docs/specs/2026-12-03-accounting-core.md`
- `docs/design/receivables-core-implementation-spec.md`
- `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md`
- schema current v13 di `src/db/schema.ts` dan `src/db/customer-credit-migration.ts`

Beberapa spec ditulis saat current main masih v11/v12. Dokumen ini memakai schema v13 sebagai fakta baseline, tanpa mengubah semantic spec. Bila implementation menemukan konflik baru, lane harus stop dan mencatat owner gate, bukan memilih diam-diam.

## 2. Urutan implementation yang direkomendasikan

### 2.1 Prerequisite sebelum keduanya

Kedua modul hanya boleh mulai implementation runtime setelah:

1. **Exact-money foundation** stabil: primitives canonical, decimal string wire contract, bigint/integer exact arithmetic, bigint-safe SQLite reads, compatibility rules, dan scale migration path.
2. **Exact movement/quantity posture** tersedia. Opname secara eksplisit tidak boleh posting ke `movements.qty REAL` sebagai truth baru; refund juga tidak boleh menambah quantity/money `REAL` baru.
3. **Receivables-core boundary** tidak lagi bergerak: exact minor primary contract, payment/reversal facts, origin-location doctrine, dan drawer cash integration jelas.
4. **Approval/canonical validator architecture** siap untuk action types baru tanpa melonggarkan validator existing.
5. **Owner gates blocking** pada bagian 7 sudah dijawab tertulis untuk scope yang akan diimplementasikan.

Full global exact-money cleanup tidak harus selesai sebelum desain/test design dimulai, tetapi posting financial/inventory production tidak boleh dibangun di atas representasi paralel atau menebak legacy scale.

### 2.2 Mengapa stock opname lebih dulu

| Dimensi | Alasan |
|---|---|
| Dependency | Opname adalah consumer paling langsung dari exact movement migration, moving-average cost exact, adjustment/reversal doctrine, dan per-location stock truth. Membangunnya lebih dulu memaksa invariant inventory exact dibuktikan end-to-end sebelum refund menggantungkan restock/reversal stok padanya. |
| Fraud risk | Opname dapat menyembunyikan shrinkage, tetapi tidak langsung mengeluarkan uang kepada pelanggan. Refund adalah direct cash-out/claim-out fraud surface: fake return, manipulasi channel, duplicate verification, dan drawer extraction. Kontrol approval/audit/fraud evidence sebaiknya terbukti dulu pada opname. |
| Schema risk | Opname mayoritas additive pada session/count/adjustment tables dan memakai movement type `adjust`/`reversal` existing. Refund menyentuh sale/payment allocation anchoring, cash-session expected-cash, refund allocation/claim lifecycle, COA/posting rule baru, dan guard behavior `postReversal` existing. Coupling refund lebih luas. |
| Accounting risk | Opname dapat memakai slot `inventory.adjustment` existing dengan hardening document linkage. Refund memerlukan akun/rule slots baru (`sales_return`, `sales_return_refund_clearing`, `2300`) dan exact revenue/COGS/inventory/cash/liability split. Kesalahan refund langsung salah saji revenue, kas, dan liability. |
| Reversal doctrine | Opname membuktikan adjustment reversal once-only dan original immutable. Refund memerlukan reversal whole-document yang mengikat inventory + money + claim state; lebih aman setelah reversal primitive dan guard generic reversal teruji. |
| Migration ordering | Opname memberi rehearsal untuk exact immutable movement rebuild tanpa sekaligus mengubah payment/cash settlement semantics. Refund kemudian menghindari migration inventory dan payment besar dalam satu langkah. |

### 2.3 Bila owner memilih refund lebih dulu

Tidak direkomendasikan. Bila owner tetap memilihnya karena urgensi operasional, hard blockers minimum:

1. exact movement migration/cutover cukup selesai untuk restock positive adjustment dan reversal exact;
2. guard generic inventory reversal untuk refs retur dirancang dan ditest sebelum endpoint return aktif;
3. expected-cash drawer formula direvisi exact dan reconciliation terhadap journal kas dibuktikan;
4. semua cash refund, reversal return, dan claim verification pilot memakai approval universal sesuai ADR 0014;
5. integrasi active-opname conflict diselesaikan eksplisit (XG-1), karena refund restock memakai movement `adjust` yang dapat bertabrakan dengan sesi opname;
6. implementation tetap serial terhadap schema opname berikutnya; tidak ada dua migration financial-write lanes paralel.

## 3. Overlap dan conflict map

### 3.1 Approval lifecycle

| Area | Shared doctrine | Konflik/keputusan |
|---|---|---|
| Lifecycle | Keduanya memakai approval existing `pending → approved/rejected/expired/cancelled`, lalu `consumed/revoked/expired`; requester tidak self-decide; one-time code; expiry; wrong-attempt lock; preflight di luar transaction; consume atomically dalam business transaction. | Opname punya internal review approval (`in_review→approved`) yang **bukan** financial posting approval. Jangan menyamakan boolean review dengan approval consume. |
| Canonical payload | Perubahan material invalidates approval; hash direcompute dalam transaction. | Refund mengecualikan cost/HPP dari approval payload agar tidak bocor, tetapi cost deterministic dari input dan direcompute server. Opname memakai compact `reviewPayloadHash` agar line besar tidak membengkakkan audit/request. |
| Metrics | Existing evaluator hanya pasti mendukung `amount_minor` + `gt`. | Refund menyebut `quantity_scaled`/`line_count` hanya bila engine mendukung. XG-2: putus amount-only V1 atau extension metric eksplisit; jangan menambah evaluator diam-diam. |
| Action types | Refund: `sales_return.create`, `sales_return.reverse`, `sales_return.claim.verify`. Opname: `inventory.opname.post`, `inventory.adjustment.create`, `inventory.adjustment.reverse`. | Validators terpisah tetapi service shared. Unknown/unsupported action harus fail-closed. |

### 3.2 Permission keys

- Refund memakai `sales_return.*`; opname memakai `inventory.opname.*` plus adjustment/reversal keys. Tidak ada synonym hyphen/underscore baru.
- Shared sensitive keys: `inventory.cost.read`, `inventory.adjust.create`, `inventory.reversal.create`, `remote.admin`, approval decide keys, location/device scoping, remoteRestricted, PIN allowlist.
- Restock retur ditulis service retur setelah `sales_return.create` valid; user tidak otomatis menerima generic `inventory.adjust.create`.
- Manual correction opname memang memakai `inventory.adjust.create`; posting opname memakai `inventory.opname.post`.
- Conservative baseline: cashier return create/read saja atau sesuai owner exact; cashier tanpa opname default; admin tidak default post approval/reversal/cost. Exact user/role grant tetap open (XG-3).
- Permission registry, route coverage, PIN allowlist, dan remoteRestricted adalah shared write surface: review boleh paralel, implementation serial.

### 3.3 Immutable inventory movements

`movements` immutable no-update/no-delete; types current `sale/purchase/transfer/adjust/bundle_out/reversal`; `movement_stock` projection per item-location.

- Opname: variance memakai `type='adjust'` positive/negative; reversal memakai `type='reversal'` dan `reversal_of`; `inventory_adjustments` menaut movement/journal.
- Refund: line `sellable` membuat positive `adjust` restock; reversal retur membuat reversal terhadap restock. Damaged tidak membuat movement dan tidak membalik COGS/asset.
- `postReversal` existing inventory-only dapat memisahkan stok dari uang. Refund spec mewajibkan guard agar refs return tidak direversal lewat endpoint generic.
- Opname memblokir standalone adjust/reversal item+location active, tetapi belum exact mengklasifikasi refund-generated restock/reversal. Ini XG-1; sebelum diputus conservative fail-closed = block refund yang menyentuh item+location active opname.
- Current v13 `movements.qty REAL`. Kedua modul exact-native tidak boleh menjadikan REAL truth baru. Rebuild immutable movement harus mempertahankan ids, refs, reversal links, timestamps, actor/device, sign semantics, dan triggers.

### 3.4 Accounting posting rules

| Area | Overlap | Conflict/risiko |
|---|---|---|
| Boundary | Semua journal lewat `postBusinessDocument`; modul tidak menulis journal lines langsung; journal immutable, balanced, exact, versioned. | Wrapper adjustment current tidak selalu meneruskan `journalId`; seam harus diperbaiki serial tanpa mengubah invariant accounting. |
| Opname | Negative adjustment Dr adjustment expense / Cr inventory asset; positive inverse. Zero-value boleh `not_required_zero_value`. | Reason taxonomy tidak mengubah account mapping V1. Missing/inactive mapping rollback total. |
| Refund | Rule slots baru `sales_return` dan `sales_return_refund_clearing`; akun `2300 Utang Refund Pelanggan` additive. Cash refund kredit kas; non-cash awalnya liability lalu clearing saat verified. | Jika `2300` sudah terpakai, migration fail-closed dan owner remap; jangan reuse akun lain diam-diam. |
| Receivables | Receivables menambah payment/reversal cash effects ke expected drawer. Refund menambah refund cash-out/reversal cash-in. | Formula drawer harus additive exact dan reconciliation tested; jangan overwrite formula receivables. |
| Backdating | Tidak ada backdating bebas. Receivables punya narrow guard untuk payment `received_at`. | Refund/opname tidak memakai narrow guard itu; ikuti semantics spec masing-masing. |

### 3.5 Reversal-only doctrine

Tidak ada edit/delete business facts; original immutable; reversal/counter-entry baru dengan actor/reason/approval/journal link; replay exact tidak meng-consume ulang.

1. Refund reversal: whole-document only; verified external claim blocks reversal; cash reversal hanya selama session allocation asal open; claim unverified menjadi `cancelled` atomically.
2. Opname/manual adjustment reversal: once-only; inverse exact qty/cost original; reversal bukan refund/revenue cancellation.
3. Generic inventory reversal: bukan refund/payment cancellation dan bukan substitution untuk domain reversal; endpoint overlap fail-closed bila target dimiliki domain lain.

### 3.6 Exact numeric types

| Semantic | Canonical target | Legacy conflict |
|---|---|---|
| Money | bigint domain, SQLite `INTEGER` `*_minor`, API decimal integer string, canonical IDR minor scale 2/sen. | Sebagian approval/policy legacy scale-0-like. Migrasi/versioning exact belum selesai; tidak boleh factor-100 implicit. |
| Quantity | fixed scale 6 coefficient integer/bigint; API decimal text; maksimum 6 fractional digits kecuali owner memutus rounding berbeda. | `movements.qty REAL`, stock view REAL, legacy epsilon/JS number. Exact movement migration blocking. |
| Percent/rate | scale 6 fractional percent digits untuk discount/rate baru; tax basis points existing berbeda. | Refund discount reversal dan sale legacy repeating decimals harus exact; jangan raw JSON number. |
| Cost/valuation | cost exact minor; qty × cost memakai exact decimal/rational, half-up hanya pada posting-line boundary. | Current `unit_cost/unit_price` legacy major-unit numeric; `*Minor` baru tidak dapat dipetakan tanpa migration/version. |
| JSON/audit | Decimal strings canonical; bigint tidak masuk JSON mentah. | Compatibility window, formatting, dan idempotency request shape masih exact-open. |

**Current v13 representation conflict:** `MIGRATION_0013` customer-credit tables menyimpan beberapa `*_minor` sebagai `TEXT` decimal digits, sedangkan exact-money plan/ADR 0014 menargetkan canonical SQLite integer representation untuk money. Ini bukan discrepansi kecil: evaluasi kredit, policy limits, sale/journal/invoice exact money, refund amounts, dan opname valuation tidak boleh berkembang menjadi dua storage semantics paralel. Orchestrator/owner harus memutus apakah `TEXT` v13 adalah compatibility exception yang dimigrasikan ke `INTEGER`, ataukah canonical storage contract diamendemen eksplisit dengan bigint-safe validation. Keputusan ini harus ada sebelum exact-money/receivables handoff dianggap stabil.

## 4. Provisional migration numbering — non-final lane-local only

Current schema v13. ADR 0014 mewajibkan nomor migration lane bersifat lokal dan orchestrator renumber. Tabel ini hanya dependency ordering:

| Placeholder | Owner lane | Isi konseptual | Serial dependency |
|---|---|---|---|
| v15 | exact-money | additive/staging exact representation untuk mutable rows + validation metadata; bukan cleanup destructive | setelah v13 dan koordinasi receivables |
| v16 | exact-money | backfill mutable/staging + rehearsal report; immutable evidence tidak diupdate in-place | v15 + backup/cleansing gate |
| v17 | exact-money/receivables | rebuild/swap immutable operational evidence dan/atau receivables exact-native schema sesuai integrasi final | v16; orchestrator menentukan split aktual |
| v18 | stock-opname | additive session/count/observation/interim tables + immutable triggers, posting tetap disabled bila exact movement belum siap | exact movement contract stabil |
| v19 | stock-opname | first-class `inventory_adjustments`, reversal evidence, document sequences, indexes/constraints posting | v18 + posting/accounting seam siap |
| v20 | refund-return | COA/rule slots additive (`2300` bila available), return docs/lines/allocations/claims/reversals, triggers/indexes | opname invariant hijau + refund gates |
| v21 | refund-return | hardening tambahan bila integrasi membutuhkan sequence/guard/index/compatibility migration terpisah | v20; bukan tempat menyelundupkan multi-tender/unanchored |

Rules: migration additive/transactional/forward-only; jangan edit migration yang sudah merged; tidak ada migration paralel refund/opname; orchestrator memegang lock penomoran. Jika exact-money/receivables memakai v15-v17 atau lebih, placeholder modul digeser.

## 5. Paralel vs serial

### Aman paralel

Docs/review/adversarial review; threat-model traceability; test/fixture/golden exact-math design; browser QA harness expansion tanpa schema production; read-only schema/backup profiling; migration rehearsal planning; owner-gate interview drafting; UI prototype/test harness yang tidak merge runtime/schema sebelum contract stabil.

### Wajib serial

`src/db/schema.ts`, migration modules, `user_version` ordering, immutable evidence rebuild/swap; posting service/journal rules/payment/refund allocation/movement writes/drawer close calculation; permission registry/route coverage/PIN/remote enforcement; approval validators/policy metric extension/canonical JSON compatibility; generic reversal guard dan posting seam changes; integration migrations refund/opname/receivables/exact-money.

### Koordinasi paralel dengan kontrak dulu

Permission keys, action types, exact wire contract, audit event names, report shapes, dan error taxonomy dapat dikunci dalam docs/review paralel. Setelah orchestrator menyetujui kontrak, test design dan UI copy dapat paralel; implementation write tetap serial.

## 6. Task breakdown vertical slices

Setiap slice wajib TDD red-green-refactor, exact types, immutable/audit-first, dan stop bila owner gate blocking belum exact. Acceptance criteria berikut minimum; test matrix lengkap tetap milik spec sumber.

### 6.0 Shared foundation

#### SH-0 — Owner decision freeze + integration contract

Serial governance. Acceptance: owner menjawab tertulis blocking gates untuk slice berikutnya; orchestrator menulis final migration ordering/lock; XG-1/XG-2/XG-3 diputus atau scope terdampak diblokir; tidak ada runtime/schema change. Verification: structural review + decision record + `git diff --check` docs artifacts.

#### SH-1 — Exact-money/receivables handoff readiness

Dependencies: exact-money + receivables. Acceptance: decimal string/bigint/SQLite integer round-trip terbukti; exact movement qty/cost contract available; approval/policy scale versioning tidak ambiguous; drawer formula receivables terdokumentasi/tested sehingga refund additive; tidak ada `REAL` baru untuk money/qty. Verification: `npm run verify`, exact invariant tests, migration rehearsal + backup/restore drill, multi-process writer/scheduler tests.

#### SH-2 — Shared test fixture/harness design

Boleh paralel sebagai design; implementation harness serial bila menyentuh shared files. Acceptance: fixtures fractional qty, repeating discount, split tender, negative stock, multi-location, active opname, open/closed drawer, approval expiry/wrong-attempt, crash-before-commit; expected values decimal/minor strings; race matrix child-process terdefinisi; tidak ada fabricated alert/customer/deposit/purchase-return behavior. Verification: fixture review, kemudian focused fixture tests saat implementation.

### 6.1 Stock opname slices — serial SO-1 → SO-7

#### SO-1 — Schema foundation + permission/approval registration, posting disabled

Files likely: future `src/db/*opname*migration.ts`, `src/db/schema.ts`, permission registry/seed, approval validators, schema tests. Acceptance: additive v18-style session/line/observation/interim tables dengan immutable triggers; no new `REAL`; keys/action types registered; posting endpoint absent/hard-disabled until exact movement ready; no batch/expiry/import/attachment placeholder. Verification: schema trigger/FK/CHECK/index tests, registry coverage, migration rehearsal, `npm run verify` implementation lane.

#### SO-2 — Explicit count sheet lifecycle + count entry

Acceptance: create draft explicit item list, activate, submit count, cancel non-terminal; one active session/location; count unsigned scale 6; zero count distinct from missing; observations immutable and recount creates new attempt; blind mode tidak membocorkan book/variance/cost; visible mode requires permission + `inventory.stock.read`; transitions CAS/versioned; sale/purchase/transfer selama counting tercatat interim tanpa mengubah pinned count. Verification: lifecycle tests, exact qty API tests, two-process activation/count idempotency races, permission/location/CSRF/audit tests.

#### SO-3 — Review, recount decision, conflict scan, approval payload hash

Acceptance: review only `in_review`; included/excluded deterministic; incomplete/unvalued blocks approve; `reviewPayloadHash` compact hash changes on line/qty/cost/reason/highwater and stable for large sessions; movement conflict policy conservative enforced; canonical `inventory.opname.post` approval payload exact; internal review approval tidak disamakan dengan financial approval. Verification: golden hash/payload drift, conflict scan, approval request/decide/expiry/wrong-attempt/self-decision, bounded audit/no cost leak tests.

#### SO-4 — Posting opname end-to-end

Acceptance: posting hanya dari frozen `approved` session dengan version/hash cocok dan approval valid; nonzero variance menghasilkan first-class adjustment document, movement direction benar, journal balanced exact, audit, status terminal atomically; zero variance no movement/journal; positive valuation `count_snapshot_cost`; explicit free cost rejected; failure mapping/account/approval/audit rollback total; replay exact returns original. Verification: posting/accounting tests, half-up boundaries, two-process posting race, crash-before-commit no partial effects, `npm run verify`.

#### SO-5 — Manual stock correction + adjustment reversal

Acceptance: manual correction reason/note/exact qty/cost/amount/document/journal/approval; negative universal approval; positive threshold zero until owner exact; reversal once-only inverse original qty/cost; active opname conflict blocks standalone adjustment/reversal; reversal tidak menyentuh payment/refund/revenue. Verification: cost rejection, policy precedence, reversal unique/immutable/journal inverse, active-opname child-process conflict tests.

#### SO-6 — Reporting, audit, anti-fraud projection inputs

Acceptance: variance qty/value, shrinkage gross loss/gain non-netted, kartu stok drill-down, recurring item/actor/location patterns; actor counter/reviewer/poster dibedakan; cost/value redacted without `inventory.cost.read`; source links cukup untuk detector inventory corrections; legacy adjustment without reason remains uncategorized. Verification: reporting golden fixtures, redaction/permission, anti-fraud contract, audit payload review.

#### SO-7 — UI minimum + hardening/operational acceptance

Acceptance: UI create/count/review/approve/post/report covers loading/empty/error/disabled/approval/conflict; staff/admin/owner-remote/mobile states permission-shaped; exact strings tidak lewat JS `Number`; migration restore drill dan race suite complete; opname acceptance criteria section 21 terpenuhi. Verification: browser QA/manual states, frontend/anti-slop review, `npm run verify`, focused multi-process race tests, structural spec traceability.

### 6.2 Refund/return slices — serial RR-1 → RR-7 setelah opname

#### RR-1 — Schema foundation + COA/posting registration, posting disabled

Acceptance: additive v20-style `sales_return_documents`, `sales_return_lines`, `refund_allocations`, `refund_repayment_claims`, `sales_return_reversals` dengan immutable/state triggers; akun `2300` dan rule slots additive only if no collision; permission/action validators registered; unanchored reserved/fail-closed; no new `REAL`; posting disabled until prerequisites/XG gates closed. Verification: schema static/no-new-REAL, immutable trigger/FK/CHECK, account mapping validation, migration rehearsal.

#### RR-2 — Returnable read model + remaining quantity exact

Acceptance: anchored sale lookup by ref/original movement ids with non-enumerating errors and location scope; remaining returnable qty exact monoton dari immutable return lines minus effective reversals, bukan stock balance; sale inventory-reversed legacy ineligible; duplicate original movement rejected; unsupported bundle/composite fail-closed; cost redaction and exact strings. Verification: exact math goldens (fractional partials, repeating discount, cumulative full return), legacy conversion tests, permission/location/remote tests, concurrent consistency tests.

#### RR-3 — Anchored return creation end-to-end, single allocation, cash first

Acceptance: create atomically writes return docs/lines, sellable positive adjust movements, damaged no movement, one allocation, balanced journal, approval consume, audit, idempotency result; cash refund server-computed only, session/cash availability exact, reduces expected cash; cross-location forbidden; original payment allocations immutable; pilot cash approval universal; no unanchored/multi-tender/deposit/potong piutang/purchase return. Verification: create/drawer/journal/inventory/approval matrix, replay/conflict/restart idempotency, insufficient drawer/session/device mismatch, `npm run verify`.

#### RR-4 — Non-cash repayment claim + manual verification clearing

Acceptance: non-cash allocation creates `unverified` liability claim and never affects drawer; verification only exact-approved verifier, method/reference/reason wajib, pilot approval universal; verification journal Dr refund payable/Cr custody asset exact and CAS `unverified→verified` atomically; concurrent/duplicate verification truthful; original sale allocations unchanged; evidence labeled manual attestation/reference, not automatic bank reconciliation. Verification: claim lifecycle/CAS/journal, duplicate reference inputs, permission/audit bounded payload, CAS rollback atomicity tests.

#### RR-5 — Whole-document return reversal + generic reversal guard

Acceptance: reversal whole-document only, inverse inventory/journal exact, unverified claim cancelled atomically, audit/idempotency complete; verified claim blocks reversal; cash reversal blocked after original session closed; generic `postReversal` refuses return-owned refs with actionable error; cash-in attribution exact while original session open; negative stock behavior tidak memisahkan money/stock. Verification: reversal state/once-only races, guard regressions, drawer close/open boundaries, journal inverse/`reversal_of` uniqueness tests.

#### RR-6 — Cashier/admin UI minimum + evidence states

Acceptance: cashier lookup/line/condition/reason/channel/approval/result states complete; admin return list/detail, claim queue, verification, reversal controls permission-shaped; no cost leak; exact formatting presentation-only; attachment reserved types shown unavailable/future unless attachment lane active; no fake photo proof. Verification: UI/model states, browser QA critical flow, frontend/anti-slop review, permission-shaped negative tests.

#### RR-7 — Fraud/audit/reporting inputs + final hardening

Acceptance: deterministic audit inputs for return frequency/value, cash refund ratio, channel mismatch, post-discount return, requester-approver pair, damaged ratio, claim aging/duplicate reference, reversal-after-restock-sale, round/repeated small returns, probing attempts; denied attempts bounded/no secrets/bytes; docs state manual verification limitation and no customer serial-returner V1; refund test matrix complete. Verification: anti-fraud contract fixtures, audit payload review, full `npm run verify`, focused concurrency/idempotency/schema guard tests, structural traceability review.

## 7. Remaining owner gates yang masih exact-open

ADR 0014 sudah menetapkan control floor: money scale 2, quantity scale 6, percent scale 6; anchored-only refund; single allocation; purchase return/deposit/potong piutang/write-off deferred; cash refund/reversal/verification approval pilot; blind-count default; one active opname session/location; universal opname posting/reversal approval; positive manual correction threshold zero; count snapshot cost; cross-location return dilarang. Jangan reopen keputusan itu.

Namun floor/rekomendasi tidak berarti semua gate selesai. Berikut yang masih exact-open dan tidak boleh dianggap resolved.

### 7.1 Cross-module gates

| Gate | Exact decision needed | Blocking scope |
|---|---|---|
| XG-1 | Apakah refund-generated restock/reversal saat item+location active opname blocked, allowed-and-recorded sebagai interim domain-linked adjustment, atau owner exception lain? | Refund create/reversal yang menyentuh active opname. Sebelum diputus: block/fail-closed. |
| XG-2 | Apakah V1 policy tetap amount-only `amount_minor`, atau owner menyetujui extension metrics `quantity_scaled`/`line_count` dengan canonical semantics apa? | Threshold non-amount refund. Jangan menambah metric diam-diam. |
| XG-3 | Matrix exact user/role untuk semua operational dan decide keys kedua modul per location/remote/PIN. | Role seed/user grant production. |
| XG-4 | Final migration order/renumber setelah exact-money dan receivables integration aktual. | Setiap migration modul. Placeholder v15-v21 bukan jawaban. |
| XG-6 | Reconcile v13 customer-credit `*_minor` TEXT storage dengan exact-money canonical SQLite integer representation: migrate, version, atau amend contract secara eksplisit? | Exact-money/receivables handoff dan semua consumer refund/opname valuation. |
| XG-5 | Cash drawer accountability exact: cashier-owned-only vs shared drawer, dan bagaimana refund/piutang payment/reversal effects digabung dalam close/reconciliation. | Cash refund activation dan close semantics final. |

### 7.2 Exact-money gates

1. **Policy threshold migration:** legacy `amount_minor`/`limit_value` di-reinterpret, ×100, versioned, atau manually re-entered. ADR memutus scale target, bukan prosedur data exact.
2. **API compatibility window:** berapa lama legacy numeric fields didukung dan apakah ada hard app-version floor.
3. **Legacy REAL cleansing:** fail migration, half-up, atau manual correction untuk float noise, diputus dari production-like backup; tidak boleh silently round.
4. **Migration execution mode:** automatic on boot vs explicit owner-triggered maintenance dengan POS/scheduler/backup stopped.
5. **Rollback acceptance:** owner menerima backup-restore-only rollback dan downtime/continuity implication.
6. **Formatting/display semantics:** kapan scale-2 ditampilkan penuh vs trailing `,00` disembunyikan per surface.
7. **Posting idempotency compatibility:** pre-deploy posting requests expired/versioned/translated/conflict saat wire shape berubah.
8. **Input rounding/rejection edge:** untuk input melebihi precision atau recurring decimal yang tidak representable, rejection vs rounding policy final harus tertulis konsisten.

### 7.3 Refund/return gates

| Gate | Status exact-open |
|---|---|
| RR-G4 | User/role exact untuk `sales_return.create`, `refund.cash`, `refund.external`, `reverse`, `claim.verify`, decide keys per location/remote/PIN. |
| RR-G5 | Matrix threshold exact untuk return creation/non-cash small cases. Pilot universal untuk cash/reversal/verification sudah floor, tetapi angka/scope noncash create tidak boleh dikarang. |
| RR-G6 | Retur tanpa struk tetap disabled. Aktivasi future: cap nilai/frequency, valuation cost, fraud policy, attachment requirements semuanya open. |
| RR-G7 | Method verification mana yang final untuk pilot dan siapa verifier exact. Bila standards berbeda per channel, harus tertulis. |
| RR-G8 | Damaged evidence exact: note minimum jelas, tetapi kapan photo/attachment wajib, threshold apa, dan bagaimana backup bytes memengaruhi pilot masih open. |
| RR-G10 | Historical correction path untuk sale yang sudah inventory-reversed legacy; refund-only correction memerlukan owner-approved accounting/manual refund spec terpisah. |
| RR-G13 | Kapan attachment object types diaktifkan, retention, dan apakah external bytes backup blocker pilot. Reservasi registry bukan upload activation. |
| RR-G14 | Kapan purchase return lane boleh mulai setelah supplier/payable/procurement prerequisites; tetap deferred. |
| RR-G15 | Cash refund cashier-owned session vs shared drawer exact accountability model. |

### 7.4 Stock-opname gates

| Gate | Status exact-open |
|---|---|
| OP-G3 exception | Recount ideal actor berbeda sudah floor. Prosedur owner-approved exception untuk staffing kecil dan review `same_actor_recount` masih harus exact saat dipakai. |
| OP-G8 | Role seed/user assignment final, mobile/count access, PIN allowance exact. Baseline cashier no-access/password-only bukan assignment lengkap. |
| OP-G11 | Konfirmasi factual saat implementation bahwa batch/expiry memang belum ada. Bila sudah ada, stop dan revisi spec; jangan aggregate diam-diam. |
| OP-G12 | Apakah internal review approval `in_review→approved` harus actor berbeda dari counter untuk variance non-zero. Financial posting approval tetap ada, tetapi staffing trade-off belum final. |
| OP-G13 | Helper full-location/all-master-items future. Explicit item list canonical sudah diputus; helper activation tetap owner decision dan harus materialize explicit lines. |

### 7.5 Anti-fraud gates yang relevan

Refund/opname dapat membangun evidence inputs tanpa menunggu detector production activation, tetapi production alert readiness masih exact-open:

- AF-G1 numeric rule values, severity, timezone, scan/stale SLA, digest/delivery mode.
- AF-G2 cashier discount/override dan below-HPP exception/minimum margin policy.
- AF-G3 list-price/HPP visibility defaults for fraud/detail/bootstrap.
- AF-G4 finding read/review/global-security/configure permissions, conflict/self-review, relation to second count.
- AF-G5 evidence/audit retention, archive/hold, storage budget, purge rules.
- AF-G6 external anchored continuity, hash-chain/off-device replica requirements, restore/evidence survival approval.
- AF-G7 SQLite journal/checkpoint/busy retry operational contract dan shared multi-process anti-probing budget.
- AF-G8 activation of absent workflows dan transfer custody semantics; no fabricated refund/receivable/attachment alerts.
- AF-G9 remote read-only fraud visibility, raw audit boundary, support/OS maintenance exception authority.

### 7.6 Accounting operational questions

Accounting core sudah memutus COA seed, clean cutover evidence, discount treatment, PPN default none, simple QRIS/transfer user experience, drawer variance record-first, per-location stock, dan integer minor exact. Yang masih perlu jawaban implementation/owner sebelum aktivasi terkait:

1. custody mapping seed/default per payment channel aktif tanpa hardcode satu toko;
2. format evidence settlement/bank mutation yang kelak boleh memindahkan provider custody ke bank otomatis;
3. UI exception/reconciliation minimum yang permissioned tetapi operable;
4. detail batching/idempotency cutover migration;
5. disposition workflow exact untuk drawer variance/record-first review bila refund/receivable payment ikut memengaruhi expected cash.

## 8. Implementation stop conditions

Lane implementation harus stop, bukan improvisasi, bila:

1. schema migration lain masuk dulu sehingga placeholder nomor tidak cocok;
2. exact movement canonical belum tersedia tetapi posting diminta;
3. approval/policy data legacy ambiguous scale dan owner belum memilih migration/versioning;
4. active opname berinteraksi dengan refund restock tanpa XG-1;
5. `2300` collision atau posting rule mapping hilang/inactive;
6. cash drawer formula receivables/refund tidak dapat direkonsiliasi exact;
7. attachment/bank evidence dibutuhkan sebagai proof tetapi lane attachment/reconciliation belum ada;
8. requirement batch/expiry/import/deposit/potong piutang/purchase return muncul sebagai “small addition”;
9. test menunjukkan float/epsilon/JS number menjadi authority untuk money/qty exact baru;
10. owner gate apa pun di bagian 7 yang berdampak pada slice sedang berjalan belum tertulis.

## 9. Verification plan untuk sequencing document ini

Lane ini docs-only. Verifikasi minimum yang sah:

1. `git diff --check` bersih;
2. structural self-review terhadap enam output wajib: rekomendasi urutan, overlap/conflict map, vertical slices dengan acceptance+verification, provisional v15+ numbering non-final, parallel vs serial, exact-open owner gates;
3. tidak ada perubahan pada runtime `src`, schema files, tests, package files, main, push, merge, atau PR.

Verifikasi implementation masa depan tetap `npm run verify` plus focused tests yang disebut per slice; dokumen ini tidak mengklaim verification runtime apa pun.
