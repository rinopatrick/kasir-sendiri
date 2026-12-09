# Exact Money EM-6/EM-7/EM-9 Destructive Scope Patch

Status: executable scope patch, docs-only. Ini bukan approval implementasi, bukan ADR baru, dan tidak mengubah keputusan owner. Sumber otoritas: ADR 0014 untuk scale semantics (`docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md:19-26`), ADR 0017 untuk D1–D8 (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:1-43`), plan execution asli (`docs/design/exact-money-migration-execution-plan.md:175-356`), dan inventory refresh v18 (`docs/design/exact-money-migration-v18-inventory-refresh.md:74-109`).

Baseline factual dokumen ini adalah `main` terkini di worktree ini: schema authority `SCHEMA_VERSION = 19` (`src/db/schema.ts:17`) dan migrasi v15–v19 berjalan berurutan melalui attachment, opname, refund, fraud, lalu backup substrate (`src/db/schema.ts:694-698`). Nomor migrasi di dokumen ini tetap lane-local/non-final karena owner decision mewajibkan lock/renumber terhadap `main` saat integrasi (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:38-43`; backup migration sendiri juga menandai numbering v19 provisional pada lanes (`src/db/backup-substrate-migration.ts:1-4`)).

## 1. Verdict terhadap plan asli

1. **Arsitektur plan asli tetap valid:** expand/kontrak exact dahulu, rehearsal, lalu schema migration serial dalam maintenance window, rollback restore-only, exact menjadi single business authority, legacy hanya compatibility bounded (`docs/design/exact-money-migration-execution-plan.md:5-23`).
2. **EM-6 tidak executable literally.** Plan asli menamai lane-local `v15-exact-local` dan menganggap exact movement representation belum ada (`docs/design/exact-money-migration-execution-plan.md:280-294`); current main sudah v19 dan `movements.qty_scaled`/`unit_cost_minor` sudah ada nullable sejak v16 (`src/db/schema.ts:17`, `src/db/stock-opname-migration.ts:2-3`). EM-6 harus memakai/validasi kolom existing, bukan membuat ulang atau menganggapnya greenfield.
3. **EM-7 tetap slice rebuild utama, tetapi scope-nya melebar.** Selain `movements`, `sale_documents`, dan `payment_allocations` (`docs/design/exact-money-migration-execution-plan.md:296-310`), current main memiliki closed-session immutability trigger sehingga `cash_sessions` tidak dapat diperlakukan sebagai mutable-table biasa (`src/db/fraud-migration.ts:213-233`). `cash_sessions` harus masuk staging/rebuild terkontrol atau trigger-aware migration design; direct `UPDATE` backfill akan abort.
4. **Asumsi v18 tentang refund sudah berubah.** v18 refresh menemukan refund movement writer legacy-only (`docs/design/exact-money-migration-v18-inventory-refresh.md:71-72`, `docs/design/exact-money-migration-v18-inventory-refresh.md:95-107`). Current main tidak lagi demikian: refund create dan reversal menulis `qty_scaled`/`unit_cost_minor` bersama legacy shadow (`src/sales-returns/service.ts:194-198`, `src/sales-returns/reversal.ts:116-120`). Yang tersisa bukan writer legacy-only, melainkan provenance evidence refund yang masih legacy-derived dan dual-write legacy shadow.
5. **Fraud capture juga sudah berubah sejak v18.** v18 menggambarkan capture input JS number (`docs/design/exact-money-migration-v18-inventory-refresh.md:68-69`, `docs/design/exact-money-migration-v18-inventory-refresh.md:82-83`); current main menerima exact decimal/minor strings untuk qty/unit price/payment amount (`src/fraud/evidence-writer.ts:11-26`) dan mem-parse mereka exact (`src/fraud/evidence-writer.ts:33-50`, `src/fraud/evidence-writer.ts:55-69`). Namun list price dan cost masih dibaca dari legacy `items.price`/`movements.unit_cost` lalu dikonversi (`src/fraud/evidence-writer.ts:28-31`, `src/fraud/evidence-writer.ts:40-48`).
6. **EM-9 tetap integration cutover, tetapi acceptance asli belum cukup.** Current main masih memiliki legacy-only writers pada `payment_allocations`, `cash_sessions`, dan reminder outbox (`src/payments.ts:907-908`, `src/payments.ts:194-195`, `src/payments.ts:1149-1150`, `src/receivable-reminders/store.ts:230-235`). EM-9 harus membuktikan semua writer tersebut exact-authoritative atau dual-write exact lengkap sebelum exact storage dinyatakan authority.
7. **Retirement legacy tetap di EM-10, bukan EM-6/7/9.** Plan asli mengizinkan legacy REAL evidence retained physically selama migration slices dan retired hanya dalam compatibility window akhir (`docs/design/exact-money-migration-execution-plan.md:371-390`). Dokumen ini tidak memindahkan drop column/table ke EM-6/7/9.

## 2. Re-inventory current main

### 2.1 Kolom legacy money/quantity/percent yang masih ada

`items.price` bukan REAL; ia legacy scale-0 INTEGER whole-rupiah dan tetap masuk scope karena konversinya adalah `price * 100` minor units, sesuai plan asli (`src/db/schema.ts:47-55`, `docs/design/exact-money-migration-execution-plan.md:54-60`, `docs/design/exact-money-migration-execution-plan.md:431-436`). Kolom REAL money/quantity/percent yang masih ada pada current-main schema adalah:

| Table.column | Current type / evidence | Exact state saat ini |
|---|---|---|
| `movements.qty` | `REAL NOT NULL` signed quantity (`src/db/schema.ts:102`) | `qty_scaled` sudah additive nullable (`src/db/stock-opname-migration.ts:2`); completeness belum ada. |
| `movements.unit_cost` | `REAL` nullable (`src/db/schema.ts:109`) | `unit_cost_minor` sudah additive nullable (`src/db/stock-opname-migration.ts:3`). |
| `movements.unit_price` | `REAL` nullable (`src/db/schema.ts:110`) | Tidak ada `unit_price_minor` base column; exact sale evidence ada hanya untuk exact-sale capture di fraud evidence (`src/db/fraud-migration.ts:45-50`). |
| `movements.discount_percent` | `REAL` nullable (`src/db/schema.ts:111`) | Tidak ada `discount_percent_scaled` base column; exact-sale capture menyimpan `discount_percent_units` terpisah (`src/db/fraud-migration.ts:48`). |
| `cash_sessions.opening_float` | `REAL NOT NULL` (`src/db/schema.ts:171`) | Tidak ada `opening_float_minor`. |
| `cash_sessions.expected_cash`, `counted_cash`, `difference` | `REAL` nullable (`src/db/schema.ts:174-176`) | Tidak ada `*_minor` base columns. |
| `sale_documents.total`, `total_paid`, `change_amount` | `REAL NOT NULL` (`src/db/schema.ts:189-191`) | v14 sudah menambah `total_tendered_minor`, `total_financed_minor`, `change_minor` nullable, tetapi tidak ada `total_minor` (`src/db/receivables-migration.ts:14-17`). |
| `payment_allocations.amount` | `REAL NOT NULL` (`src/db/schema.ts:201`) | Tidak ada `payment_allocations.amount_minor`; exact payment evidence terpisah ada di `fraud_sale_payment_evidence.amount_minor` untuk exact-sale capture (`src/db/fraud-migration.ts:60-69`). |
| `receivable_reminder_outbox_items.amount` | `REAL NOT NULL` (`src/db/schema.ts:524-535`) | Tidak ada `amount_minor` pada outbox. |

### 2.2 Exact columns/evidence yang sudah ada dan tidak boleh double-converted

| Surface | Current exact fact | Treatment |
|---|---|---|
| `movements.qty_scaled`, `unit_cost_minor` | additive nullable since v16 (`src/db/stock-opname-migration.ts:2-3`); exact stock projection sums only non-null exact rows (`src/db/stock-opname-migration.ts:5-12`) | Validate/backfill through staging/rebuild; do not recreate blindly. |
| `sale_documents.total_tendered_minor`, `total_financed_minor`, `change_minor` | v14 nullable exact split fields (`src/db/receivables-migration.ts:14-17`) | Preserve existing values; validate against allocations/total formula; add missing `total_minor` only through rebuild. |
| v14 receivable facts | `original_amount_minor`, `initial_outstanding_minor`, payment tender/allocation exact integer columns (`src/db/receivables-migration.ts:20-79`) | Born exact greenfield; do not treat as legacy or convert twice (`docs/design/exact-money-migration-execution-plan.md:337`). |
| `receivable_reminder_open_items` | exact projection `original_amount_minor`/`outstanding_amount_minor`, plus derived legacy casts `original_amount`/`outstanding_amount` (`src/db/receivables-migration.ts:272-288`) | Exact projection is truth; legacy casts are compatibility only and retire later. |
| v16 opname/inventory adjustment facts | exact scaled/minor columns including count observations and immutable inventory adjustment facts (`src/db/stock-opname-migration.ts:55-107`, `src/db/stock-opname-migration.ts:131-154`) | Born exact greenfield, but movement linkage must survive rebuild. |
| v17 refund facts | refund document/line/allocation exact minor/scaled columns (`src/db/refund-return-migration.ts:4-23`, `src/db/refund-return-migration.ts:27-50`, `src/db/refund-return-migration.ts:73-90`) | Born exact schema, but line `*_text` provenance may be legacy-derived; retain as immutable evidence. |
| v18 fraud evidence | `qty_units`, price/cost minor, discount units, payment amount minor (`src/db/fraud-migration.ts:41-69`) | Exact storage, mixed provenance: sale input exact, list price/cost still legacy-derived at capture (`src/fraud/evidence-writer.ts:28-50`). |

### 2.3 Writer inventory current main

| Writer | Current write behavior | EM consequence |
|---|---|---|
| generic `insertMovement` | always writes legacy `qty`, `unit_cost`, `unit_price`, `discount_percent`; writes `qty_scaled` and `unit_cost_minor`, deriving exact columns when representable (`src/posting.ts:276-289`) | Not exact-complete: no unit price/discount exact columns exist, and dirty legacy values can yield null exact columns. |
| sale movement | exact sale path passes exact qty units into movement insert, but cost/price/discount still live in legacy columns (`src/posting.ts:572-625`) | EM-7 must rebuild complete movement evidence; EM-9 must stop relying on legacy sale movement fields. |
| purchase/transfer/adjust/generic reversal | all route through legacy-number inputs and `insertMovement` (`src/posting.ts:553-568`, `src/posting.ts:632-648`, `src/posting.ts:659-683`, `src/posting.ts:727-745`) | EM-6 staging cannot assume exact completeness; EM-9 needs exact input/write seam for every movement type. |
| opname exact movement writer | computes exact quantity/cost, but still writes compatibility `qty`/`unit_cost` shadow plus `qty_scaled`/`unit_cost_minor` (`src/opname/stock.ts:35-69`) | Already exact-paired; EM-9 can remove shadow authority, EM-10 retires shadow storage/write need. |
| refund inventory movement | writes exact `qty_scaled`/`unit_cost_minor` plus legacy `qty`/`unit_cost` (`src/sales-returns/service.ts:191-198`) | v18 legacy-only writer defect is fixed; still dual-write and evidence provenance must be audited. |
| refund reversal movement | writes exact inverse `qty_scaled`/cost minor plus legacy projection (`src/sales-returns/reversal.ts:113-123`) | same as refund create. |
| sale document insert | writes legacy totals and partial exact split fields, but no `total_minor` (`src/payments.ts:892-893`) | EM-7 rebuild required. |
| payment allocation insert | writes legacy `amount` only (`src/payments.ts:907-908`) | EM-7 rebuild required; EM-9 writer cutover mandatory. |
| drawer open/close | opening and close writes only legacy REAL fields (`src/payments.ts:188-197`, `src/payments.ts:1137-1150`) | EM-6/7 schema and EM-9 writer cutover mandatory. |
| reminder outbox | read model uses exact minor projection (`src/receivable-reminders/store.ts:47-76`), but durable outbox writes legacy REAL `amount` converted from exact minor (`src/receivable-reminders/store.ts:79-85`, `src/receivable-reminders/store.ts:230-235`) | Scheduler/CLI is a live legacy writer and must stop in quiet window, then cut over in EM-9. |

### 2.4 Legacy-derived evidence/read paths

1. HTTP movement projection prefers fraud evidence for sale qty/unit price/discount, then non-sale `qty_scaled`, then legacy REAL fallback; cost uses movement `unit_cost_minor` or evidence cost before legacy fallback (`src/server/http.ts:225-275`). These are compatibility read paths, not authority proof.
2. Drawer exact response fields are still projections from legacy REAL opening/expected/counted/difference values (`src/server/http.ts:285-299`).
3. Returnable-sale evidence derives original qty, unit price, discount percent, and cost by parsing legacy movement REAL values; precision failure marks `legacy_precision_unsupported` (`src/sales-returns/returnable.ts:86-112`). During create, existing movement `unit_cost` overrides evidence text (`src/sales-returns/service.ts:79-84`). Therefore refund `unit_price_text`, `discount_percent_text`, and `unit_cost_text` are immutable exact-shaped evidence but often legacy-derived; they are not proof of born-exact sale evidence (`src/db/refund-return-migration.ts:33-41`).
4. Fraud sale-line capture stores exact integer evidence parsed from exact input strings, but list price and cost are still derived from legacy master/movement values (`src/fraud/evidence-writer.ts:28-50`). Payment capture amount is exact input string (`src/fraud/evidence-writer.ts:55-69`).
5. Attachment reporting explicitly falls back to `ROUND(pa.amount * 100)` when fraud payment exact evidence is absent (`src/attachments/reporting.ts:123-130`); that is a legacy-derived compatibility projection and must not become migration authority.
6. Reminder open-item reads already consume exact minor columns, not legacy casts (`src/receivable-reminders/store.ts:47-76`). The legacy casts exist only in the v14 compatibility view (`src/db/receivables-migration.ts:280-285`).

### 2.5 API field matrix legacy versus exact

Route inventory note: current core money/quantity mutation routes are `POST /api/transfers`, `POST /api/drawer/open`, `POST /api/drawer/close`, and `POST /api/sales`; there is no direct purchase/adjust HTTP mutation route in `createRouteDefinitions` (`src/server/http.ts:2827-2838`). Purchase/adjust remain domain/internal writers and therefore stay in the writer inventory even though they are not public HTTP fields today. Receivables, opname, refund, fraud, and attachment routes are separate module route trees mounted before these core routes (`src/server/http.ts:2814-2817`, `src/server/http.ts:2838-2839`).

| Surface | Legacy field(s) current | Exact field(s) current | Matrix status |
|---|---|---|---|
| item bootstrap/stock rows | `price` number; response still includes it | `priceMinor` string plus `exactStatus.priceMinor` (`src/server/http.ts:185-197`; client type keeps both (`src/client/types.ts:314`)) | additive read projection; mutation matrix not frozen here. |
| transfer mutation | `qty` number accepted | `qtyExact` decimal string accepted; dual agreement enforced through transitional helper (`src/server/http.ts:2288-2305`, helper call at `src/server/http.ts:2297`) | P2 dual-accept on this route. |
| transfer/read movement quantity | `qty` number | `qtyExact` plus `exactStatus.qtyExact` (`src/server/http.ts:198-209`, `src/server/http.ts:225-234`) | exact if exact storage/evidence exists; otherwise legacy-only/dirty marker. |
| sale line mutation | `qty`, `unitPrice`, `discountPercent` numbers | `qtyExact`, `unitPriceMinor`, `discountPercentExact`; exact sale contract is all-or-nothing (`src/server/http.ts:1571-1594`) | P2 dual-accept with exact-preferred path. |
| sale payment mutation | `amount` number | `amountMinor` integer string (`src/server/http.ts:1596-1612`) | P2 dual-accept; credit sale requires exact input (`src/server/http.ts:1587-1602`). |
| sale response | `total`, `totalPaid`, `change` numbers remain in domain result (`src/payments.ts:79-83`) | `totalMinor`, `totalTenderedMinor`, `totalFinancedMinor`, `changeMinor`, plus exactStatus (`src/payments.ts:1016-1026`, `src/server/http.ts:1721-1731`) | additive response; partial exact storage only. |
| drawer open/close mutation | `openingFloat`, `countedCash` numbers | `openingFloatMinor`, `countedCashMinor` strings through transitional helpers (`src/server/http.ts:1228-1264`) | P2 dual-accept. |
| drawer response | `openingFloat`, `expectedCash`, `countedCash`, `difference` numbers | `openingFloatMinor`, `expectedCashMinor`, `countedCashMinor`, `differenceMinor`, but all are projected from legacy REAL (`src/server/http.ts:285-299`) | additive read shim, not storage authority. |
| cashier client | current client submits exact sale fields (`src/client/screens/kasir-model.ts:74-80`) and exact drawer fields (`src/client/screens/KasirScreen.tsx:105-114`) | same | P3 behavior for current client; legacy server input remains for compatibility. |
| reminders/piutang | legacy response/view casts exist | exact `originalAmountMinor`/`outstandingAmountMinor` are server/read-model truth (`src/receivable-reminders/store.ts:47-76`; client digest uses `amountMinor` (`src/client/screens/piutang-model.ts:28-36`)) | exact-read mostly cut over, durable outbox still legacy. |

## 3. Cross-slice execution posture required by D7/D8

These preconditions are blocking gates for EM-6, EM-7, and EM-9; missing evidence means stop, not proceed-with-risk.

1. **Owner-triggered maintenance only.** No automatic on-boot migration. POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, and every other database writer are stopped; one writer process; two-process startup/writer rehearsal required (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:30-33`).
2. **Restore-only rollback accepted only with evidence.** Require pre-slice verified backup, restore-file drill evidence, documented replay/continuity procedure, semantic-count exports, downtime acceptance, continuity markers, and no reverse SQL downgrade (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:34-36`). Backup substrate has immutable verification/protected-copy evidence tables (`src/db/backup-substrate-migration.ts:64-88`) and copy/custody evidence (`src/db/backup-substrate-migration.ts:120-179`); use those artifacts where production activation allows.
3. **Current rehearsal evidence is necessary but not sufficient.** EM-0 tests prove a fixture backup report and restore-file drill report can be produced without activating production restore (`tests/exact-money-em0-rehearsal.test.ts:79-95`), but production slices require fresh production-like backup/drill evidence immediately before execution.
4. **Serial integration gate.** No parallel runtime/schema lane may be active; final migration number must lock against main (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:38-43`).
5. **Quiet-window scope.** In addition to POS/scheduler/backup/restore, freeze manual SQL, support scripts, attachment reporting/backfill jobs, refund/opname posting, and any process that can call posting routes. `BEGIN IMMEDIATE` is required but not sufficient operational proof (`docs/design/exact-money-migration-execution-plan.md:181-189`).
6. **Rollback posture.** Before commit: transaction rollback. After commit: restore verified pre-slice backup plus continuity/replay analysis. Never hand-edit immutable financial rows and never write reverse SQL downgrade as a first-class rollback (`docs/design/exact-money-migration-execution-plan.md:21-23`, `docs/design/exact-money-migration-execution-plan.md:292-294`, `docs/design/exact-money-migration-execution-plan.md:308-310`, `docs/design/exact-money-migration-execution-plan.md:339-341`).

## 4. EM-6 scope patch — additive schema + mutable/staging conversion

### 4.1 Rescoped objective

EM-6 becomes the first exact destructive-schema execution slice after current v19, not “v15”. It adds missing exact surfaces and builds deterministic conversion/staging evidence while leaving legacy columns physically in place. It must not switch runtime authority and must not drop anything.

### 4.2 Exact operations

**DDL additive**

1. Add `items.price_minor INTEGER` nullable first, then validate non-null conversion before later tightening. Source legacy is scale-0 integer, conversion `price * 100` (`src/db/schema.ts:47-55`, `docs/design/exact-money-migration-execution-plan.md:431`).
2. Add `cash_sessions.opening_float_minor`, `expected_cash_minor`, `counted_cash_minor`, `difference_minor` nullable. Do **not** direct-update rows: v18 trigger permits only the atomic open-to-close business transition and blocks ordinary updates (`src/db/fraud-migration.ts:213-233`).
3. Add `receivable_reminder_outbox_items.amount_minor` nullable; legacy `amount REAL` remains (`src/db/schema.ts:524-535`).
4. Create migration metadata/report tables recording slice id, table/column, row counts, source/target hashes, rejected rows, actor/process, schema version, and timestamp, as required by original EM-6 (`docs/design/exact-money-migration-execution-plan.md:284-294`).
5. Create staging tables for immutable evidence conversion of `movements`, `sale_documents`, `payment_allocations`, and now `cash_sessions`. Staging must preserve original ids, refs, timestamps, actor/device/idempotency evidence, source legacy values, converted exact values, conversion status, and row hash. `cash_sessions` staging is a scope addition forced by v18 immutability.

**Data migration**

1. Convert `items.price` in primary-key order using exact integer multiplication by 100 with int64 range checks (`docs/design/exact-money-migration-execution-plan.md:431-436`).
2. Convert reminder outbox rows in deterministic id order from legacy `amount` to `amount_minor` using deterministic decimal extraction and fail-closed scale-2 representability (`docs/design/exact-money-migration-execution-plan.md:431-456`).
3. Do not update base `cash_sessions` rows. Instead stage every row and classify it as exact-convertible, owner-correction-required, or unconvertible under D6 (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:26-29`).
4. Stage all `movements`, preserving and validating existing non-null `qty_scaled`/`unit_cost_minor` rather than overwriting them (`src/db/stock-opname-migration.ts:2-3`). Missing exact values are converted from legacy REAL only when exactly representable; mismatches between existing exact and legacy-derived values fail closed.
5. Stage all `sale_documents` and validate existing v14 exact split fields when present (`src/db/receivables-migration.ts:14-17`). Stage all `payment_allocations`, using fraud exact payment evidence only as corroborating provenance, never as silent authority for rows where legacy allocation evidence conflicts (`src/db/fraud-migration.ts:60-69`).
6. Produce deterministic row-level rejected-row report. Non-representable values block migration under D6; no silent rounding (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:26-29`).

**Ordering constraints**

1. Complete pre-slice D7/D8 gates before DDL.
2. Lock final migration number immediately before implementation; current main user version is 19 (`src/db/schema.ts:17`).
3. EM-6 must complete and verify before EM-7 starts; if both run in one maintenance window, treat them as separate atomic migrations with a post-EM-6 verification artifact.
4. Runtime authority remains unchanged until EM-9; EM-6 must not make reads depend on partially populated exact columns.

**Rollback posture**

Before commit: transaction rollback. After commit: restore pre-EM-6 backup; do not drop exact columns as rollback (`docs/design/exact-money-migration-execution-plan.md:292-294`).

### 4.3 EM-6 acceptance criteria + verification

- Migration is atomic and final `PRAGMA foreign_key_check` is clean, matching the original exit requirement (`docs/design/exact-money-migration-execution-plan.md:292-294`).
- Every item row has exact `price_minor`; unconverted or unreviewed item-row exceptions are zero.
- Every outbox row has exact `amount_minor`; otherwise migration aborts. Scheduler/CLI remained stopped for the whole window.
- Staging covers 100% of movements, sale documents, payment allocations, and cash sessions; counts/checksums reconcile to the pre-slice semantic snapshot.
- Existing v16/v14 exact values are preserved; any double-conversion or mismatch count is zero.
- Rejected-row report is complete; unreviewed unconvertible rows are zero.
- Runtime behavior and API responses remain legacy/transitional; no exact authority switch is claimed.

## 5. EM-7 scope patch — immutable evidence rebuild and sale normalization

### 5.1 Rescoped objective

EM-7 rebuilds immutable operational evidence into complete exact form while preserving legacy evidence columns physically as non-authoritative compatibility evidence. It now includes `cash_sessions` because current-main trigger semantics make ordinary mutable backfill impossible (`src/db/fraud-migration.ts:213-233`).

### 5.2 Exact operations

**Rebuild `movements`**

1. Rebuild with complete `qty_scaled INTEGER NOT NULL`, `unit_cost_minor INTEGER` nullable where legacy null semantics exist, new `unit_price_minor INTEGER` nullable, and new `discount_percent_scaled INTEGER` nullable. Preserve legacy `qty`, `unit_cost`, `unit_price`, `discount_percent` physically for evidence/compatibility until EM-10.
2. Preserve `id`, `type`, `item_id`, direction fields, `ref_id`, `created_at`, `device_id`, `idempotency_key`, `actor_id`, `reversal_of`, and `note` exactly as required by original EM-7 (`docs/design/exact-money-migration-execution-plan.md:300-306`).
3. Preserve existing exact `qty_scaled`/`unit_cost_minor` when valid; fill missing exact values only from approved staging conversions. Do not treat refund/opname rows as special after validation because current writers already dual-write exact plus legacy (`src/opname/stock.ts:48-68`, `src/sales-returns/service.ts:194-195`, `src/sales-returns/reversal.ts:119-120`).
4. Preserve dependent identity references: fraud sale-line evidence keys `movement_id` (`src/db/fraud-migration.ts:41-43`), refund line anchors and inventory movement ids (`src/db/refund-return-migration.ts:31-43`), and inventory adjustments `movement_id` (`src/db/stock-opname-migration.ts:131-144`). Rebuild must keep row ids stable; it must not rewrite dependent evidence.
5. Recreate immutable triggers and exactly-one reversal index. Current triggers reject update/delete (`src/db/schema.ts:34-39`) and the one-reversal index is created in migration 0003 (`src/db/schema.ts:129-132`).

**Rebuild stock projections**

1. Do **not** repurpose legacy `movement_stock` as exact in EM-7. Current `movement_stock` sums REAL `qty` (`src/db/schema.ts:25-32`) and current transitional readers still use it as compatibility authority.
2. Rebuild/replace `movement_stock_exact` so it covers all rows after conversion, not only rows with non-null exact data. The current v16 view intentionally excludes null exact rows (`src/db/stock-opname-migration.ts:5-12`), which is correct pre-rebuild but insufficient afterward.
3. Keep legacy `movement_stock` as derived compatibility until EM-10; EM-9 switches business reads away from it.

**Rebuild `sale_documents`**

1. Add/populate `total_minor INTEGER NOT NULL`; make/populate canonical exact split facts `total_tendered_minor`, `total_financed_minor`, and `change_minor` while preserving existing v14 values when valid (`src/db/receivables-migration.ts:14-17`).
2. Preserve legacy `total`, `total_paid`, `change_amount` physically until EM-10 (`src/db/schema.ts:189-191`).
3. Validate the frozen formula `total_tendered_minor + total_financed_minor - total_minor = change_minor`, non-negative change, and change not exceeding monetary tender (`docs/design/exact-money-migration-execution-plan.md:301-304`).
4. Preserve `customer_id` and sale linkage because receivable documents reference `sale_ref` (`src/db/receivables-migration.ts:20-26`) and sales-return documents reference original sales (`src/db/refund-return-migration.ts:4-13`).

**Rebuild `payment_allocations`**

1. Add/populate `amount_minor INTEGER NOT NULL`; preserve legacy `amount` physically until EM-10 (`src/db/schema.ts:196-203`).
2. Preserve allocation ids because fraud payment evidence keys `allocation_id` (`src/db/fraud-migration.ts:60-65`), refund allocations reference original payment allocations (`src/db/refund-return-migration.ts:73-84`), and attachment evidence/reporting joins allocation ids (`src/attachments/reporting.ts:123-130`).
3. Validate allocation sum + financing facts against sale tender/financing facts and reject orphan/mismatched rows.

**Rebuild/convert `cash_sessions`**

1. Populate exact opening/expected/counted/difference minor values for every row from staging.
2. Preserve legacy opening/expected/counted/difference physically until EM-10 (`src/db/schema.ts:171-176`).
3. Recreate the v18 closed-session immutability trigger with exact columns included in protected identity/evidence checks; current trigger protects only legacy fields (`src/db/fraud-migration.ts:213-233`).
4. Preserve ids because sale documents, receivable payment documents, refund allocations, and sales-return reversals reference `cash_session_id` (`src/db/schema.ts:184-201`, `src/db/receivables-migration.ts:62-79`, `src/db/refund-return-migration.ts:73-90`, `src/db/refund-return-migration.ts:142-156`).

**Ordering constraints**

1. EM-6 staging/report verification must be complete and hash-locked before EM-7 starts.
2. Drop/recreate dependent views, indexes, triggers, and v14 receivable views in dependency order inside one transaction, as original EM-7 requires (`docs/design/exact-money-migration-execution-plan.md:304-306`).
3. Rebuild order must respect references without disabling evidence preservation: parent identity ids remain stable; foreign keys are checked only after all rebuilds complete.
4. If EM-6 and EM-7 are separate windows, EM-7 requires a fresh verified pre-rebuild backup (`docs/design/exact-money-migration-execution-plan.md:308-309`).

**Rollback posture**

Before commit: transaction rollback. After commit: restore pre-rebuild backup and run continuity/replay analysis; no reverse SQL rewrite of immutable rows (`docs/design/exact-money-migration-execution-plan.md:308-310`, `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:34-36`).

### 5.3 EM-7 acceptance criteria + verification

- `PRAGMA foreign_key_check` clean; no orphan sale/payment/receivable/refund/fraud/opname rows.
- Row counts, ids, refs, timestamps, actor/device/idempotency keys, reversal links, and immutable evidence hashes match the EM-6 staging snapshot.
- Movement quantity conservation holds per item/location under signed scale-6 arithmetic; exactly-one reversal invariant holds; immutable triggers reject update/delete.
- `movement_stock_exact` is complete for all movements and matches the approved semantic snapshot; legacy `movement_stock` remains only a compatibility projection.
- Sale formula holds for every sale; allocation sums reconcile; pre-credit rows have financed minor zero and correct tender/change facts.
- Cash-session exact values reconcile opening + exact movement effects to expected/difference; open/closed state and idempotency keys are unchanged.
- Refund/opname/fraud dependent ids still resolve; no evidence row was re-keyed or double-converted.
- Journal rows are not rewritten; journal debit/credit sums remain balanced as original EM-7 requires (`docs/design/exact-money-migration-execution-plan.md:310`).

## 6. EM-9 scope patch — exact authority and integration cutover

### 6.1 Rescoped objective

EM-9 is primarily a runtime authority cutover, but it is destructive in operational effect: legacy fields stop being business authority even if they remain physically present. It must cover all current-main writers/readers, not only the pre-v18 surfaces listed in the original plan (`docs/design/exact-money-migration-execution-plan.md:327-341`).

### 6.2 Exact operations

1. Switch sale posting to exact input/end-to-end arithmetic. Current exact seam already treats exact strings as authoritative but converts them back to legacy numeric boundary because tables are REAL (`src/receivables/sale-credit.ts:105-120`); after EM-7 this compatibility conversion must no longer be authority.
2. Switch all movement writers — purchase, sale, transfer, adjust, reversal, opname, refund create/reversal — to write complete exact columns (`qty_scaled`, `unit_cost_minor`, `unit_price_minor`, `discount_percent_scaled` where domain-applicable). Current generic insert lacks unit price/discount exact persistence (`src/posting.ts:276-289`).
3. Switch stock availability, moving-average cost, transfer equality, reversal inverse quantities, inventory valuation, and opname book/cost reads to exact storage. Current exact helpers already fail when exact evidence is missing (`src/posting.ts:303-323`, `src/posting.ts:398-420`; opname equivalents at `src/opname/stock.ts:88-133`), but legacy fallbacks remain elsewhere (`src/posting.ts:336-349`, `src/posting.ts:382-391`).
4. Switch sale document and payment allocation writes to exact columns. Current writes are legacy + partial exact sale fields and legacy-only allocation amount (`src/payments.ts:892-908`).
5. Switch drawer open/close and drawer reconciliation to exact columns. Current expected drawer computation still converts opening float and legacy sale/payment amounts through compatibility extraction when exact evidence is absent (`src/payments.ts:1048-1079`) and close writes only legacy columns (`src/payments.ts:1146-1150`).
6. Switch reminder digest/outbox writes to exact `amount_minor`; scheduler/CLI may restart only after this cutover is verified. Current outbox conversion deliberately writes REAL minor units as legacy compatibility (`src/receivable-reminders/store.ts:79-85`, `src/receivable-reminders/store.ts:230-235`).
7. Switch HTTP/client compatibility behavior according to D2/P-phases: exact input preferred, legacy input only inside approved bounded window, conflict rejection, and legacy response fields derived from exact authority rather than the reverse (`docs/design/exact-money-migration-execution-plan.md:358-390`; current sale/transfer/drawer matrices in §2.5).
8. Treat fraud/refund legacy-derived evidence as immutable evidence with provenance labels. Do not rewrite or drop it in EM-9. New fraud capture must source exact base fields after cutover; current list/cost provenance remains legacy-derived (`src/fraud/evidence-writer.ts:28-50`).
9. Update attachment/payment evidence reporting fallback policy. The `ROUND(pa.amount * 100)` fallback (`src/attachments/reporting.ts:123-130`) may remain only as clearly-labelled compatibility for pre-cutover rows, never as exact authority.
10. Validate v14 receivable exact columns were not re-converted (`docs/design/exact-money-migration-execution-plan.md:337`).

### 6.3 Ordering constraints and quiet window

1. EM-7 verification must be complete before EM-9 deployment.
2. Deploy/cutover requires the same D7 writer drain and D8 backup evidence because write authority changes (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:30-36`).
3. Stop scheduler/CLI before deployment; do not restart until exact outbox write verification passes. Original plan already requires this because scheduler can write new REAL rows (`docs/design/exact-money-migration-execution-plan.md:453-456`).
4. Server and current client must deploy as a compatible pair. The current cashier already submits exact fields (`src/client/screens/kasir-model.ts:74-80`, `src/client/screens/KasirScreen.tsx:105-114`), but server legacy input remains part of the approved compatibility window.
5. Posting idempotency cross-shape behavior follows D3: do not hash-translate old numeric-shape records; drain writers and fail cross-shape retries closed (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:14-17`).

### 6.4 Rollback posture

If no post-cutover financial write has committed, redeploying the previous server/client pair is acceptable only while schema and compatibility writes still support it. Once exact-only writes or schema assumptions have committed, rollback is restore pre-cutover backup plus replay/continuity analysis; immutable financial writes after cutover remain facts and are corrected only by reversal/domain correction (`docs/design/exact-money-migration-execution-plan.md:339-341`).

### 6.5 EM-9 acceptance criteria + verification

- No runtime business decision uses epsilon/float authority; residual legacy conversion is limited to derived compatibility projection at persistence/API edges.
- Exact sale/payment/drawer/transfer/reversal/opname/refund/reminder tests pass with bigint-safe reads and malformed/dirty exact storage failing closed.
- New rows written after cutover have complete exact columns; legacy shadow values, when still written for compatibility, agree exactly and are never read as authority.
- Scheduler/CLI produces outbox rows with exact `amount_minor`; legacy `amount` is either derived compatibility or absent from new-write authority.
- API matrix passes legacy-only, exact-only, both-agree, both-conflict, malformed/overscale, write-cutoff, and no-partial-side-effect cases (`docs/design/exact-money-migration-execution-plan.md:516-522`).
- Browser smoke covers sale/change, drawer variance, fractional transfer/stock card, piutang reminder, refund/return, and opname exact rendering (`docs/design/exact-money-migration-execution-plan.md:520-522`).
- Accounting invariants and journal balance pass without rewriting journal rows; receivables allocation/exposure and reminder totals agree exactly across projection, API, UI, and durable evidence (`docs/design/exact-money-migration-execution-plan.md:458-471`).
- `npm run verify` passes in the implementation lane; docs-only patch does not itself claim runtime verification.

## 7. Explicit divergence register

| Original/current assumption | Current-main verification | Required patch |
|---|---|---|
| EM-6 label `v15-exact-local` (`docs/design/exact-money-migration-execution-plan.md:282`) | current schema is v19 (`src/db/schema.ts:17`) | lock next final number at integration; no semantic reliance on lane-local number. |
| exact movement columns created by EM-7 (`docs/design/exact-money-migration-execution-plan.md:300`) | `qty_scaled`/`unit_cost_minor` already exist nullable (`src/db/stock-opname-migration.ts:2-3`) | validate/preserve/backfill; add only missing exact fields through rebuild. |
| `cash_sessions` mutable-table backfill (`docs/design/exact-money-migration-execution-plan.md:284-289`) | closed/open row updates are blocked except atomic open-to-close transition (`src/db/fraud-migration.ts:213-233`) | stage/rebuild cash sessions; recreate trigger including exact columns. |
| `movement_stock` itself recreated exact (`docs/design/exact-money-migration-execution-plan.md:304`) | current system already has separate `movement_stock_exact` (`src/db/stock-opname-migration.ts:5-12`) | keep names semantically distinct: exact view becomes complete authority; legacy view stays compatibility until EM-10. |
| v18 said refund writers were legacy-only (`docs/design/exact-money-migration-v18-inventory-refresh.md:96`) | current refund create/reversal writes exact pairs (`src/sales-returns/service.ts:194-195`, `src/sales-returns/reversal.ts:119-120`) | remove “repair writer” blocker; retain provenance/dual-write audit. |
| v18 said fraud capture accepted JS number (`docs/design/exact-money-migration-v18-inventory-refresh.md:82`) | current capture interface uses exact strings (`src/fraud/evidence-writer.ts:11-26`) | narrow remaining fraud issue to legacy-derived list price/cost provenance. |
| original EM-9 file list predates v15+ (`docs/design/exact-money-migration-execution-plan.md:327-337`) | opname/refund/fraud/backup surfaces now exist (`src/db/schema.ts:694-698`) | EM-9 acceptance must cover those writers/readers and their dependencies. |

## 8. Slice go/no-go checklist

For each slice, implementation may start only when all boxes are evidenced in the implementation report:

- [ ] final migration number locked against current main; no parallel runtime/schema lane active;
- [ ] D7 quiet window plan names every stopped process and one writer owner;
- [ ] two-process startup/writer rehearsal evidence attached;
- [ ] fresh pre-slice backup id/hash/schema/app version recorded;
- [ ] restore-file drill evidence recorded for that backup;
- [ ] semantic-count export written outside mutable database state;
- [ ] continuity/replay procedure and owner acceptance recorded under D8;
- [ ] rejected-row/cleansing policy evidence satisfies D6;
- [ ] post-commit verification hash and post-slice backup evidence recorded before the next slice starts.

This patch keeps the original plan executable, but only with the explicit current-main corrections above. Without the cash-session rebuild correction, complete-movement rebuild correction, exact-authority writer matrix, and provenance-aware treatment of refund/fraud evidence, EM-6/7/9 would be under-scoped against current main.
