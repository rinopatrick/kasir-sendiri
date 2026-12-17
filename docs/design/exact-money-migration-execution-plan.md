# Exact Money Migration Execution Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `executing-plans` only after Patrick explicitly approves implementation. This document is a docs-only planning artifact, not approval to implement, not an ADR, and not evidence that any owner gate is approved. Checkbox steps are for a later implementation lane.

**Status update 2026-12:** historical planning artifact; the production execution chain derived from it is `superseded / pending-r2-program` for monolithic production use. Scaling validation shows EM-6 deterministic/fatal failure at 100k–500k sales while production is about 2.9M sales. Do not use this plan alone to schedule production migration.

**Goal:** migrate KasirSendiri from mixed legacy numeric money/quantity/percent representations to exact canonical representations without corrupting immutable financial evidence, client compatibility, policy thresholds, backup/restore continuity, or parallel receivables/refund/opname work.

**Architecture:** freeze the approved scale semantics, expand exact API/domain contracts before destructive schema work, rehearse conversion against production-like backups, then run narrow serial SQLite migration slices with verified backups and restore-only rollback. Exact values become the single business authority; legacy numbers survive only as bounded compatibility projections and are retired by explicit contract phase.

**Tech Stack:** TypeScript, Node `node:sqlite`, bigint-backed exact primitives in `src/lib/exact-values.ts`, canonical decimal strings at API/canonical-JSON boundaries, SQLite `INTEGER` scaled columns, React/Vite client, `node --test`, Playwright browser QA.

Baseline: `7f3f5874bcb67ee562a1ed32c08958f59e7bb323`; current schema authority is `SCHEMA_VERSION = 14` in `src/db/schema.ts`.

## Global constraints

- ADR `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` is authoritative for closed scale/control-floor decisions; do not reopen them.
- IDR money minor scale is **2 / sen**; quantity scale is **6**; percent/rate fractional scale is **6**. Existing tax basis points are a separate documented representation.
- No new money/quantity/percent `REAL` columns, no new float arithmetic for business decisions, no raw JSON `number` for exact values, and no implicit factor-100 conversion.
- Money, quantity, percent, count, id, version, byte count, and age are distinct semantic types even when all are integral.
- Migration numbers in this document are lane-local ordering labels only. The orchestrator must lock final numbering against `main`.
- Runtime/schema implementation remains serial. Docs-only review, adversarial review, fixture design, and read-only research may run in parallel.
- Production migration is blocked until the open gates in §7 are answered and the backup/restore prerequisites in §3.0 are satisfied.
- Historical immutable rows are never repaired in place. Conversion uses atomic staging/rebuild preserving ids, refs, timestamps, actor/device evidence, idempotency keys, reversal links, triggers, and indexes.
- Post-commit rollback is restore of a verified pre-migration backup plus continuity/replay handling. There is no reverse SQL downgrade for immutable evidence.

## 0. Sources and authority precedence

### 0.1 Sources read

1. `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md`.
2. `docs/design/exact-money-transitional-api-boundary.md`.
3. `docs/design/exact-money-migration-plan.md` — useful inventory, but parts predate v12-v14.
4. `docs/design/refund-opname-implementation-sequencing-plan.md`, especially XG-6.
5. `docs/design/receivables-core-implementation-plan.md` and `receivables-core-implementation-spec.md`.
6. `docs/design/customer-credit-admin-ui-implementation-plan.md`.
7. `docs/design/payment-attachment-evidence-implementation-plan.md`.
8. `docs/design/backup-restore-operational-readiness.md`.
9. `src/lib/exact-values.ts`, `src/lib/exact-number.ts`, `src/lib/sqlite-bigint.ts`, `src/lib/canonical-json.ts`.
10. `src/db/schema.ts`, customer-credit v13, receivables v14, accounting/opening-balance migrations.
11. Relevant money boundary code in `src/payments.ts`, `src/posting.ts`, `src/transfers.ts`, `src/receivable-reminders/*`, `src/receivables/*`, `src/customer-credit/*`, `src/accounting/*`, `src/server/http.ts`, `src/server/customer-credit-routes.ts`, and client files under `src/client/*`.

`docs/design/exact-money-implementation-spec.md` is **absent** at this baseline. This plan does not treat it as an authority.

### 0.2 Precedence and baseline drift

Authority order: ADR 0014 for owner-approved decisions; current code/schema for factual inventory; newer plans that explicitly account for v13/v14; older analysis as historical context. Two examples of drift corrected here:

1. receivables docs written before v14 describe v14 as planned, but `MIGRATION_0014` is now present;
2. the older exact-money analysis says `receivable_reminder_open_items` is not created by production migrations, but v14 now creates it as a view with exact minor columns plus legacy compatibility casts.

## 1. Inventory: authoritative legacy versus exact representations

### 1.1 Legacy operational representations still authoritative

| Table.column | Current type | Current meaning/problem | Canonical target |
|---|---:|---|---|
| `items.price` | `INTEGER` | Legacy **whole-rupiah major-unit** list price; integral but not minor units. | `price_minor INTEGER`, scale-2 sen. |
| `movements.qty` | `REAL` | Signed quantity; binary float feeds `movement_stock` and reversal arithmetic. | `qty_scaled INTEGER`, signed scale-6 quantity. |
| `movements.unit_cost` | `REAL` nullable | Major-unit money evidence for valuation. | `unit_cost_minor INTEGER` nullable. |
| `movements.unit_price` | `REAL` nullable | Major-unit sale price evidence. | `unit_price_minor INTEGER` nullable. |
| `movements.discount_percent` | `REAL` nullable | Floating percent with no scale contract. | `discount_percent_scaled INTEGER` nullable, scale-6 percent units. |
| `cash_sessions.opening_float` | `REAL` | Major-unit money input. | `opening_float_minor INTEGER`. |
| `cash_sessions.expected_cash` | `REAL` nullable | Float-derived close expectation. | `expected_cash_minor INTEGER` nullable. |
| `cash_sessions.counted_cash` | `REAL` nullable | Major-unit counted money input. | `counted_cash_minor INTEGER` nullable. |
| `cash_sessions.difference` | `REAL` nullable | Float subtraction later multiplied by 100 for accounting. | `difference_minor INTEGER` nullable, signed. |
| `sale_documents.total` | `REAL` | Sale amount due/cart total. | `total_minor INTEGER`. |
| `sale_documents.total_paid` | `REAL` | Gross monetary tender; under receivables semantics it excludes financing. | Existing v14 `total_tendered_minor INTEGER`, populated for every sale in rebuild. |
| `sale_documents.change_amount` | `REAL` | Cash change/outflow compatibility value. | Existing v14 `change_minor INTEGER`, populated for every sale in rebuild. |
| `payment_allocations.amount` | `REAL` | Immutable tender/financing allocation amount. | `amount_minor INTEGER`. |
| `receivable_reminder_outbox_items.amount` | `REAL` | Durable notification evidence copied as float. | `amount_minor INTEGER`; legacy evidence retained through migration reporting until retirement. |
| `auth_policy_rules.limit_value` | `TEXT` | Integer text for `amount_minor`, but legacy production semantics are ambiguous because callers historically behaved scale-0-like. | Versioned exact minor threshold with owner-certified mapping; no silent ×100. |
| approval payload/summary money fields | mixed JSON numbers/strings | Sale-override decimal strings are currently derived after JS-number input; price-override discount amount rounds at scale 0. | New payload version using exact minor/decimal strings and explicit semantics; historical payloads preserved unchanged as evidence. |
| posting/idempotency payload/result JSON | JSON numbers | `posting_requests` hashes embed numeric shapes; changing wire type changes hash semantics. | Versioned exact payload contract plus owner-approved cross-deploy replay rule. |

### 1.2 Exact or target-like representations already present

| Table.column | Current type | Assessment |
|---|---:|---|
| `accounting_journal_lines.debit_minor` / `credit_minor` | `INTEGER` | Already scale-2 exact money storage; service uses bigint-safe reads. Audit consistency, but do not rewrite blindly. |
| `accounting_settlement_evidence.gross_minor` / `fee_minor` / `net_minor` | `INTEGER` | Already scale-2 exact storage. |
| `accounting_opening_balance_lines.debit_minor` / `credit_minor` | `INTEGER` | Already scale-2 exact storage. |
| `accounting_drawer_variance_decisions.variance_minor` | `INTEGER` | Exact storage, but legacy source currently comes from floating `cash_sessions.difference`. |
| `accounting_journal_lines.tax_rate_basis_points` | `INTEGER` | Exact integer but basis-points semantics; never equate with scale-6 percent. |
| v14 `sale_documents.total_tendered_minor` / `total_financed_minor` / `change_minor` | `INTEGER` nullable | Correct exact types/receivables semantics, but currently additive integration fields. They are not a substitute for missing `total_minor`; rebuild/backfill makes them canonical for all sales. |
| v14 `receivable_documents.original_amount_minor` / `initial_outstanding_minor` | `INTEGER` | Already exact scale-2 money; `original_amount_unknown` controls nullable original evidence. |
| v14 `receivable_payment_documents.total_tendered_minor` / `cash_change_minor` / `total_allocated_minor` | `INTEGER` | Already exact and guarded by `total_tendered_minor - cash_change_minor = total_allocated_minor`. |
| v14 `receivable_payment_tenders.gross_minor` / `change_minor` | `INTEGER` | Already exact. |
| v14 `receivable_payment_allocations.amount_minor` | `INTEGER` | Already exact; amount positive, reversal sign derives from document/allocation type. |
| v14 `receivable_document_cancellations.cancelled_amount_minor` | `INTEGER` | Already exact. |
| v14 `receivable_reminder_open_items.original_amount_minor` / `outstanding_amount_minor` | view projection | Exact projection owned by receivables-core. Legacy `original_amount`/`outstanding_amount` casts in the same view are compatibility-only and must retire. |

### 1.3 XG-6 customer-credit v13 conflict

v13 customer-credit stores exact-safe canonical integer **text**, not SQLite integer:

- `customer_credit_global_policy.max_outstanding_amount_minor TEXT`
- `customer_credit_tier_policies.max_outstanding_amount_minor TEXT`
- `customer_credit_policies.max_outstanding_amount_minor TEXT`
- `customer_credit_evaluations.proposed_financed_amount_minor TEXT`
- `customer_credit_evaluations.projected_outstanding_amount_minor TEXT`

`src/customer-credit/money.ts` marks the contract provisional: unresolved scale, `sqlite-canonical-integer-text` storage, and non-final canonical type. ADR 0014 later closed the scale question at scale 2/sen and directed canonical SQLite money toward integer representation, but did not decide the provenance of digits written while the contract was provisional.

XG-6 therefore has two distinct parts:

1. representation conflict: v13 `TEXT` versus canonical SQLite `INTEGER`;
2. data-provenance conflict: whether existing digits were intended as scale-2 sen or were entered under an unresolved/provisional meaning.

Representation migration is mechanical. Provenance is not. Slice EM-8 requires owner-certified digit preservation, mapping, or re-entry; it never guesses and never multiplies by 100 implicitly.

### 1.4 Runtime/API/client boundary inventory

| Surface | Legacy state | Exact migration consequence |
|---|---|---|
| `POST /api/sales` | line `qty`, `unitPrice`, `discountPercent`, payment `amount`, response `total`, `totalPaid`, `change` are JS numbers. | Add exact input/output fields, reject conflicting dual input, retire numeric fields only after the compatibility window. |
| `POST /api/drawer/open` and `/api/drawer/close` | `openingFloat`, `countedCash`, expected/counted/difference numbers. | Add `openingFloatMinor`, `countedCashMinor`, `expectedCashMinor`, `differenceMinor` strings. |
| `GET/POST /api/transfers` | `qty` number; list exposes magnitude while storage is signed. | Add `qtyExact` decimal text plus explicit direction/magnitude contract. |
| stock/item read models | `price`, movement quantities/costs/prices/discounts, stock-card balances as numbers. | Add `priceMinor`, `qtyExact`, `unitCostMinor`, `unitPriceMinor`, `discountPercentExact`; preserve cost visibility rules. |
| `src/payments.ts` | `assertMoney` accepts finite numbers; drawer/sale totals use float arithmetic; `exactSaleTotals` is a parallel check. | Exact totals become sole authority; epsilon payment/floor comparisons disappear. |
| `src/posting.ts` | quantities/costs/prices/discounts are numbers; moving average and stock checks use REAL/`1e-9`. | Exact quantity/money arithmetic, no epsilon authority, exact valuation. |
| `src/accounting/sale-posting.ts` / `inventory-posting.ts` | exact minor output is computed only after legacy number input; `legacyQtyCostMinor` cannot recover lost input precision. | Move exact parsing upstream; consume exact typed values rather than raw numbers. |
| `src/accounting/drawer-reconciliation.ts` | converts REAL drawer difference through `exactMinorUnits(Number(...))`. | Read `difference_minor` after migration; before migration treat this as fail-closed compatibility shim. |
| `src/receivable-reminders/store.ts` / `engine.ts` | reads `original_amount`/`outstanding_amount` as `Number`, totals with JS addition, writes REAL outbox. | Switch adapter to `*_amount_minor`, bigint totals/sorting/messages, exact outbox `amount_minor`; legacy fields only derived compatibility during window. |
| `src/client/format.ts` | `rupiah(number)` and `signedQty(number)` pass through float. | Replace business rendering with exact string formatters; extract/reuse `formatMinorUnits` rather than duplicating it. |
| `src/client/screens/kasir-model.ts` / `KasirScreen.tsx` | sale/payment arithmetic and parsing use JS `Number`. | Client becomes input/editor only; server exact totals authoritative. Any local preview must use exact decimal logic or be non-authoritative. |
| `src/client/screens/PiutangScreen.tsx` and `piutang-model.ts` | amounts are numbers rendered through `rupiah(number)`. | Consume minor strings and render with exact formatter. |
| admin policy UI | canonicalizes integer text with `BigInt`, but copy says minor while legacy evaluation semantics are inconsistent. | Do not relabel or migrate displayed thresholds until §5 owner-certified versioning lands. |
| canonical JSON | finite JS numbers serialize deterministically; bigint is rejected. | Preserve bigint rejection. Exact values use `serializeExactValue` before canonical JSON/audit/idempotency payloads. |

## 2. Canonical target state

### 2.1 Semantic type matrix

| Semantic type | Scale | Domain representation | SQLite representation | Canonical wire representation | Example |
|---|---:|---|---|---|---|
| IDR money | 2 / sen | `MoneyMinor` versioned object wrapping bigint minor units | `INTEGER` minor units, signed only where domain permits sign | canonical integer decimal string in `*Minor` fields | Rp12.000,00 → `"1200000"` |
| Quantity | 6 | `Quantity` versioned object wrapping bigint scaled units | `INTEGER` scaled signed units | canonical decimal string in `qtyExact` or approved equivalent | `2.5` → internal `2500000` |
| Percent/rate | 6 fractional percent digits | `PercentRate` versioned object wrapping bigint scaled units | `INTEGER` scaled percent units | canonical decimal string in `discountPercentExact` or approved equivalent | `33.333%` → internal `33333000` |
| Tax rate basis points | existing basis points | separate exact integer semantic | `INTEGER` | unchanged existing contract | 10% → `1000` bps |
| Count/id/version/bytes/age | integer operational fact | safe integer or bigint only when required | existing `INTEGER`/`TEXT` design | existing JSON contract | outside this migration |

### 2.2 Wire and persistence rules

1. New exact money fields use `*Minor` and carry integer decimal strings. Fractional minor units, raw JSON numbers, exponent notation, thousands separators, leading zeros, negative zero, and whitespace-padded values are invalid.
2. Quantity/percent exact fields use canonical decimal strings with at most six fractional digits. Trailing zeros inside scale canonicalize away; any digit beyond scale is rejected, not rounded.
3. `PercentRate` stores percentage points: `"20"` means 20%, not ratio `0.20`. Conversion to ratio occurs only inside exact arithmetic.
4. Runtime arithmetic uses semantic objects in `src/lib/exact-values.ts`; cross-kind or cross-scale arithmetic/comparison fails closed.
5. Exact objects never enter canonical JSON, audit JSON, idempotency payload JSON, or result JSON directly. Use `serializeExactValue` first.
6. SQLite exact columns use signed 64-bit integer affinity. Values outside that range fail closed before write. Exact reads use bigint read mode/explicit guards; no silent `Number` conversion.
7. `movement_stock` target truth is exact signed sum of scale-6 movement quantities. A derived floating compatibility projection may exist only temporarily and must be non-authoritative.
8. Movement sign semantics remain ledger semantics. APIs exposing magnitude must state direction separately.
9. Rounding to money minor happens only at transaction/document posting boundaries with explicit rounding authority. The currently implemented mode is `half-up`, symmetric away from zero for negative halves.
10. Formatting is presentation-only and never feeds arithmetic.

### 2.3 Recommended exact wire names for freeze

The transitional boundary leaves endpoint names open. This plan recommends:

| Legacy field | Recommended exact field | Shape |
|---|---|---|
| `price` | `priceMinor` | money minor string |
| `qty` | `qtyExact` | quantity decimal string |
| `unitCost` | `unitCostMinor` | money minor string |
| `unitPrice` | `unitPriceMinor` | money minor string |
| `discountPercent` | `discountPercentExact` | percent decimal string |
| `amount` | `amountMinor` | money minor string |
| `openingFloat` | `openingFloatMinor` | money minor string |
| `countedCash` | `countedCashMinor` | money minor string |
| `expectedCash` | `expectedCashMinor` | money minor string |
| `difference` | `differenceMinor` | signed money minor string |
| `total`, `totalPaid`, `change` | `totalMinor`, `totalTenderedMinor`, `changeMinor` | money minor strings; `totalFinancedMinor` appears when credit sale is active |
| reminder `originalAmount`, `outstandingAmount` | `originalAmountMinor`, `outstandingAmountMinor` | money minor strings |

This matrix is a recommendation for owner/orchestrator freeze, not a silent final decision.

## 3. Safe serial migration execution slices

### 3.0 Migration-wide operating posture

Every production behavior or schema slice uses this posture:

- [ ] Create a fresh verified backup before the slice; record backup id, schema version, app version, hash, actor/device, and semantic counts outside mutable database state.
- [ ] Run at least one restore-file drill of that backup into the matching pre-slice app version before production cutover.
- [ ] Stop POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, and any other database writer. Treat migration as a maintenance window even though SQLite serializes writers.
- [ ] Use one writer process. `BEGIN IMMEDIATE` is necessary but not sufficient operational proof; rehearse two-process startup/writer behavior.
- [ ] Keep each migration atomic. Failure before commit rolls back in-transaction. Failure/abort after commit restores the verified pre-slice backup; do not write reverse SQL against immutable evidence.
- [ ] Record conversion counts, rejected rows, semantic checksums, and hash/manifest evidence in a migration report stored outside rows being rewritten.
- [ ] Do not continue while verification has unresolved financial-invariant, foreign-key, trigger, or semantic-count failures.

Required rollback artifacts for every schema slice: verified pre-slice backup/copy, pre-slice semantic-count export, app/schema version pair that can read the backup, restore drill evidence, owner-approved continuity posture for post-backup transactions, and the stopped/restarted process list.

### Slice EM-0 — owner freeze, fixture, and rehearsal packet

**Files later implementation may create/modify:** owner-approved decision record outside this lane, migration rehearsal scripts under `scripts/`, synthetic/anonymized fixture builders under `tests/helpers/`, focused fixtures under `tests/fixtures/`. Do not commit production secrets or real personal data.

- [ ] Collect exact answers for §7 owner decisions.
- [ ] Freeze exact wire names, compatibility phases, policy-threshold mapping, idempotency cutover, cleansing policy, execution mode, rollback acceptance, and display policy.
- [ ] Build a populated pre-migration v14 fixture containing integer rupiah prices, fractional quantities, repeating discount percent, reversal rows, negative adjustments, null cost/price, open/closed drawer sessions, split payments, reminder outbox rows in every status, customer-credit policies/evaluations, auth policy rules, pending/consumed approvals, v14 receivable rows, plus a separate dirty float-noise negative fixture.
- [ ] Record baseline semantic snapshot/hash.
- [ ] Rehearse backup creation and restore-file verification.
- [ ] Obtain orchestrator schema lock and final migration numbers.

**Backup:** fixture-generation backup plus repository rollback point; no production schema touch.
**Rollback:** discard rehearsal packet or restore fixture.
**Verification/exit:** owner answers exact; clean fixture migrates or fails as designed; restore drill passes; orchestrator confirms no parallel runtime/schema lane active.

### Slice EM-1 — exact contract hardening and static guards, no schema change

**Files:** `src/lib/exact-values.ts`, `tests/exact-values.test.ts`, `tests/fixtures/exact-values-v1.json`, `src/lib/sqlite-bigint.ts`, future `scripts/check-exact-money-static.ts`, `package.json` only to wire the guard, focused tests.

- [ ] Extend fixture vectors for grammar, leading-zero/negative-zero/exponent/thousands-separator rejection, over-scale rejection even when excess digits are zero, canonical trailing-zero normalization, bigint-safe large values, signed half-up boundaries, semantic kind/scale mismatch, malformed versioned objects, and conflicting exact/legacy pairs.
- [ ] Pin canonical payload hash stability for canonical-equivalent exact strings and hash changes for material differences.
- [ ] Add static checks that fail on new money/quantity/percent `REAL` columns, new epsilon authority, `parseFloat`/unsafe `Number(...)` conversion of exact wire fields, implicit factor-100 conversion, and direct bigint insertion into canonical JSON.
- [ ] Freeze TypeScript DTO names and semantic type mapping before endpoint work.

**Backup:** no database mutation; normal git rollback point is sufficient.
**Rollback:** revert the code/test change; no data rollback.
**Verification/exit:** exact-value tests pass, static guard fails seeded violations, `npm run typecheck` passes, endpoint behavior unchanged.

### Slice EM-2 — additive exact API contract expansion

**Files:** `src/server/http.ts`, `src/client/types.ts`, `src/client/api.ts`, `src/client/piutang-api.ts`, API/approval/contract tests; customer-credit routes only for consistency.

- [ ] Add exact response fields beside legacy fields on bootstrap, stock summary/card, transfers, drawer, sale, reminder digest, and relevant policy/customer-credit surfaces.
- [ ] Accept exact mutation fields beside legacy numeric mutation fields during transition.
- [ ] Resolve dual input through `resolveTransitionalExactField` or equivalent: exact input parses as exact; legacy input converts only through explicit versioned conversion; both present must agree exactly; conflict/malformed scale/missing required input fails closed.
- [ ] Canonicalize approval payloads from exact input text rather than `String(number)`.
- [ ] Keep legacy response fields derived from canonical exact values where possible; never derive exact authority from legacy fields.
- [ ] Keep transport/body-size/canonical-payload budgets fail-closed.

**Backup:** pre-deploy database backup because behavior changes, plus git rollback.
**Rollback:** redeploy previous server/client pair. If erroneous financial writes occurred, correct through reversal/domain correction, not row editing.
**Verification/exit:** old numeric clients pass, exact clients pass, mixed conflicting input rejected, malformed input rejected, approval hashes match fixtures, no exact value round-trips through float authority.

### Slice EM-3 — domain arithmetic cutover while legacy storage still exists

**Files:** `src/payments.ts`, `src/posting.ts`, `src/transfers.ts`, `src/accounting/sale-posting.ts`, `src/accounting/inventory-posting.ts`, `src/accounting/drawer-reconciliation.ts`, `src/receivable-reminders/engine.ts`, `src/receivable-reminders/store.ts`, read models, focused domain tests.

- [ ] Make sale totals, payment sufficiency/change, price floor, stock availability, transfer/adjust reversal quantities, valuation, drawer expected/difference, policy amounts, and reminder totals derive from exact semantic values inside the transaction.
- [ ] Remove `1e-9` and all epsilon authority from business decisions.
- [ ] Convert exact values to legacy storage only at the persistence edge in this temporary phase; label those writes compatibility representations.
- [ ] For pre-schema REAL storage, use deterministic shortest-round-trip decimal extraction and reject values that cannot round-trip within approved scale. Do not silently cleanse.
- [ ] Do not trust aggregate REAL SQL sums as exact truth. Either compute exact row aggregation through validated extraction or constrain this phase until exact schema lands; prove the choice with fixtures.
- [ ] Keep posting/idempotency behavior unchanged unless the owner-approved EM-2 rule explicitly versions it.

**Backup:** verified pre-deploy backup; this slice changes financial decision behavior.
**Rollback:** redeploy prior code. Posted rows remain immutable facts; reconcile through reversal/correction and owner-reviewed operational notes.
**Verification/exit:** accounting invariant harness, sale/payment/drawer/transfer/reversal tests, fractional quantity accumulation, repeating discount, half-up boundaries, multi-process concurrency, and `npm run verify` pass; no business decision depends on float arithmetic.

### Slice EM-4 — client exact input/rendering cutover

**Files:** `src/client/types.ts`, `src/client/format.ts`, shared exact formatter module, `kasir-model.ts`, `KasirScreen.tsx`, `TransferScreen.tsx`, `StockScreen.tsx`, `piutang-model.ts`, `PiutangScreen.tsx`, admin policy/approval/accounting screens, client tests.

- [ ] Extract/reuse exact minor formatting based on `formatMinorUnits`; do not duplicate divergent implementations.
- [ ] Parse operator input as text/grapheme digits with explicit Indonesian grouping/decimal rules; never route conversion through binary float.
- [ ] Submit exact fields and stop submitting legacy numeric fields in current client.
- [ ] Render quantities/percents canonically without binary artifacts; render money through exact minor strings.
- [ ] Keep server validation authoritative; client validation is fast feedback only.
- [ ] Implement owner-approved trailing-zero policy distinctly for admin/backoffice and cashier/retail surfaces.

**Backup:** pre-deploy backup and browser-release artifact; no schema change.
**Rollback:** redeploy previous client; server dual compatibility keeps rollback valid.
**Verification/exit:** tests cover large minor strings beyond JS safe integer, negative variance, trailing zeros, quantity scale-6 rendering, malformed input, and no `Number` conversion; browser QA covers sale, drawer variance, fractional transfer, piutang, policy preview, approval rendering.

### Slice EM-5 — production-like migration rehearsal and cleansing report, no production mutation

**Files:** migration rehearsal implementation under `src/db/`, fixture/negative tests, report generator under `scripts/`, verification evidence in implementation lane.

- [ ] Implement conversion/reporting against copies only.
- [ ] Extend migration runner minimally so exact conversion can run in TypeScript inside the same migration transaction; do not attempt binary-float-to-decimal conversion in ad hoc SQL. Existing migrations remain immutable.
- [ ] Produce deterministic cleansing report keyed by table/column/row id: scanned count, converted count, exact output hash, unconvertible value, shortest-round-trip evidence, scale violation, proposed owner action.
- [ ] Prove mutable-table conversion and immutable staging/rebuild conversion on populated fixture.
- [ ] Prove dirty-noise fixture fails closed unless owner explicitly approved a different cleansing rule.
- [ ] Rehearse two-process startup and scheduler-block behavior.
- [ ] Rehearse restore of pre-migration backup into matching pre-migration app and post-migration backup into post-migration app.

**Backup:** copies of rehearsal databases before every rehearsal run.
**Rollback:** delete/replace rehearsal copies; there is no production effect.
**Verification/exit:** report complete/actionable; repeated runs deterministic; clean fixture passes and negative fixture fails as approved; restore drills pass; owner signs go/no-go.

### Slice EM-6 — additive exact schema plus mutable-table/staging backfill

**Files:** future `src/db/exact-money-additive-migration.ts`, narrowly extended migration runner in `src/db/schema.ts`, conversion helpers under `src/db/exact-money-conversion.ts`, migration report tables/helpers, schema tests. Lane-local label `v15-exact-local`, non-final.

- [ ] Add exact columns only where rows are mutable and column addition is safe: `items.price_minor`; `cash_sessions.opening_float_minor`, `expected_cash_minor`, `counted_cash_minor`, `difference_minor`; `receivable_reminder_outbox_items.amount_minor`.
- [ ] Add migration metadata/report tables for slice id, table/column, row counts, conversion hash, rejected rows, report hash, actor/process, schema version, timestamps.
- [ ] Create staging tables for immutable evidence conversion: movements, sale documents, payment allocations. Staging rows preserve original ids/evidence and carry exact converted values/status/hash.
- [ ] Convert mutable rows in deterministic primary-key order inside the migration transaction or an explicitly resumable transaction design. Any unapproved unconvertible row aborts migration.
- [ ] Backfill immutable-evidence staging rows without updating original immutable rows.
- [ ] Validate constraints before commit; preserve null only where null semantics already exist.
- [ ] Leave legacy columns in place during this slice.

**Backup:** verified pre-migration backup immediately before execution; post-migration backup after commit/verification.
**Rollback:** automatic transaction rollback before commit; after commit restore pre-migration backup plus continuity procedure. Do not drop exact columns as rollback.
**Verification/exit:** atomic migration, clean `PRAGMA foreign_key_check`, exact/legacy counts match, rejected rows zero or approved, semantic checksums match rehearsal, conversion report complete, runtime authority not yet switched.

### Slice EM-7 — immutable operational evidence rebuild and exact sale normalization

**Files:** future `src/db/exact-money-evidence-rebuild-migration.ts`, `src/db/schema.ts`, schema/invariant/posting/payment/receivables tests. Lane-local label `v16-exact-local`, non-final.

- [ ] Rebuild `movements` with `qty_scaled INTEGER`, `unit_cost_minor INTEGER`, `unit_price_minor INTEGER`, `discount_percent_scaled INTEGER`, preserving id/type/item/from/to/ref/created_at/device/idempotency/reversal/note/actor evidence.
- [ ] Rebuild `sale_documents` with exact `total_minor INTEGER` plus v14 canonical split fields `total_tendered_minor`, `total_financed_minor`, `change_minor`; preserve `customer_id` and v14 linkage/evidence. Persist per-row split provenance (`existing_v14_exact`, `legacy_reconciled_inference`, `owner_corrected`) in final immutable evidence and report observed/inferred/owner-corrected counts separately from the legacy compatibility conversion.
- [ ] Rebuild `payment_allocations` with `amount_minor INTEGER`, preserving ids, sale refs, channels, banks, idempotency keys, timestamps, and financing channel semantics.
- [ ] Validate per sale: allocation facts reconcile to tender/financing facts under the frozen receivables formula; `total_tendered_minor + total_financed_minor - total_minor = change_minor`; change is non-negative and never exceeds monetary tender. Derive monetary/financing channel classification from the `payment_channels`/combination-policy snapshot and hash that metadata into the migration report.
- [ ] Recreate `movement_stock` over exact signed scale-6 quantities. Any legacy `qty` projection is temporary/non-authoritative.
- [ ] Drop/recreate dependent indexes, immutable triggers, reversal unique index, views, and v14 receivable views in dependency order in one transaction. Preserve foreign-key relationships to v14 receivable documents.
- [ ] Compare semantic snapshot: row count, ids, refs, signed quantity sum per item/location, direction consistency, reversal links, sale totals, allocation totals, drawer linkage, open/closed sessions, receivable references. Enforce the exact cash close invariant (`counted - expected = difference`) as a database constraint for later open-to-close transitions, not only as a one-time migration check.

**Backup:** fresh pre-rebuild backup if EM-6 and EM-7 are not one maintenance window; otherwise EM-6 backup plus post-EM-6 verification artifact.
**Rollback:** automatic transaction rollback before commit; otherwise restore pre-rebuild backup.
**Verification/exit:** no orphan receivable/payment rows, foreign keys clean, immutable triggers reject update/delete, exactly-one reversal invariant intact, movement stock equals semantic snapshot under approved conversion rules, sale/payment formulas exact, journals balance without rewriting journal rows.

### Slice EM-8 — XG-6 customer-credit and policy-threshold exact conversion

**Files:** future `src/db/exact-money-credit-policy-migration.ts`, `src/customer-credit/money.ts`, `src/customer-credit/service.ts`, `src/customer-credit/policy.ts`, `src/identity/types.ts`, `src/identity/authorization.ts`, `src/identity/admin-service.ts`, focused tests. Lane-local label `v17-exact-local`, non-final.

- [ ] Rebuild v13 customer-credit money columns from canonical integer `TEXT` to SQLite `INTEGER` using the owner-certified provenance decision.
- [ ] Preserve policy lineage/version fields, evaluation ids/hashes/input/output JSON, actor/device/timestamp evidence, immutable evaluation triggers, and merge facts.
- [ ] Introduce exact policy-threshold representation for `auth_policy_rules` without silently reinterpreting `limit_value`.
- [ ] Require complete owner-certified mapping for every active amount-based legacy rule before exact enforcement. Mapping records rule id, legacy text, legacy interpretation, exact minor value, actor, evidence hash, approval reference.
- [ ] Expire/cancel/reissue pending approval artifacts whose payload semantics cross the wire/version boundary; never rewrite consumed/historical payloads.
- [ ] Move `ActionPolicyContext.amountMinor` away from JS `number` to bigint/exact semantic input or canonical string adapter that fails closed; remove saturation at `Number.MAX_SAFE_INTEGER` as business behavior.

**Backup:** fresh verified pre-slice backup plus export of active policy rules and pending approvals.
**Rollback:** transaction rollback before commit; after commit restore pre-slice backup and reconcile only owner-approved policy/approval deltas.
**Verification/exit:** all active rules have exact certified values; malformed/unmapped rules fail closed and appear in report; customer-credit evaluations retain hashes/semantics; threshold tests cover equality, one sen below/above, large values, and factor-100 regression probes.

### Slice EM-9 — exact storage authority and integration cutover

**Files:** server persistence/read-model modules in §1.4, `src/receivables/*`, `src/receivable-reminders/*`, `src/accounting/*`, HTTP/client contract tests.

- [ ] Make exact columns/views the only business authority for reads and writes.
- [ ] Read exact integers with bigint-safe statements where exactness matters; fail if bigint mode is absent.
- [ ] Update reminder adapter to `original_amount_minor`/`outstanding_amount_minor`; use bigint totals, ordering, message generation, API digest, and outbox writes.
- [ ] Update drawer reconciliation to read `difference_minor`, not REAL conversion.
- [ ] Update inventory valuation/reconciliation to consume exact quantity/cost evidence.
- [ ] Keep legacy API response fields only as derived projections during approved compatibility window.
- [ ] Validate v14 receivable exact columns were already target-like and were not converted twice.

**Backup:** verified backup before deployment because write authority changes.
**Rollback:** redeploy previous code only if schema supports it; otherwise restore pre-cutover backup. Financial writes after cutover remain immutable facts requiring reversal/replay analysis.
**Verification/exit:** accounting invariant harness, receivables allocation/exposure, reminder, drawer, inventory valuation, sale/payment/transfer/posting, multi-process, bigint fail-closed, API contract, browser smoke, and `npm run verify` pass.

### Slice EM-10 — compatibility retirement and legacy cleansing completion

**Files:** future cleanup migration, server/client contract removals, static guard tests, final verification evidence. Lane-local label `v18+-exact-local`, non-final and only after the approved compatibility window.

- [ ] Remove legacy numeric request fields according to §4 P4/P5.
- [ ] Remove legacy numeric response fields only after evidence shows no supported consumer remains.
- [ ] Drop or stop projecting legacy REAL compatibility fields that remain in mutable tables/views, including reminder `original_amount`/`outstanding_amount` view casts and outbox `amount`, only after audit/export evidence preserves required history.
- [ ] Drop temporary staging tables only after migration reports and backup artifacts are archived; retain report metadata needed for audit.
- [ ] Enable strict static guard in verification: no new money/quantity/percent REAL, no float business arithmetic, no implicit factor-100, no unsafe exact-boundary `Number` conversion.
- [ ] Produce final migration acceptance evidence and owner handoff.

**Backup:** fresh verified backup before cleanup because contract/column removal is operationally destructive.
**Rollback:** restore pre-cleanup backup or reintroduce compatibility by forward fix as a new explicit decision.
**Verification/exit:** all §6.4 exit criteria pass; exact-only contract tests pass; no forbidden static patterns remain; restore drill and browser/runtime verification pass.

## 4. Number→string API compatibility window

### 4.1 Exact phases

| Phase | Server behavior | Client/support posture | Required exit evidence |
|---|---|---|---|
| P0 — current legacy baseline | Numeric legacy fields are the only complete operational contract; exact primitives exist but endpoint cutover is absent. | Current clients. | Inventory and fixtures frozen. |
| P1 — additive exact read expansion | Exact response fields beside legacy fields. Legacy input remains accepted; exact input enabled route-by-route after tests. | No breakage for old clients; exact consumers can migrate reads. | Contract tests prove both shapes present and mutually consistent. |
| P2 — dual-accept/dual-response | Exact input preferred; legacy input accepted through explicit versioned conversion; conflicting duplicate input rejected. Legacy output remains derived compatibility. | Old and new clients coexist. | Conflict matrix, parser tests, approval hash fixtures, old-client smoke pass. |
| P3 — exact-preferred deprecation | Current client no longer sends legacy fields. Legacy input/output remains only for approved compatibility. Usage observable/auditable. | Exact client normal; legacy clients supported only inside declared window. | Usage evidence identifies remaining legacy fields/consumers. |
| P4 — write cutoff | Legacy numeric mutation input rejected. Read compatibility may remain derived. | Old clients cannot mutate; they receive clear upgrade/maintenance error. | Contract tests prove old writes fail safely without partial side effects. |
| P5 — read retirement/removal | Legacy numeric response fields and derived REAL projections removed. | Exact-only clients. | Exact-only contract tests, static guard, cleanup migration verification pass. |

### 4.2 Permitted coexistence

- Exact storage authority plus derived legacy response fields during P1-P4.
- Legacy numeric input plus exact input only when one is absent or both agree exactly after canonical conversion.
- Legacy REAL evidence columns retained physically during migration slices, but never as business authority after EM-9.
- v14 reminder exact projection plus legacy REAL view casts until P5.
- Old immutable posting/idempotency records plus new exact records under an owner-approved version/cutover rule.

### 4.3 Forbidden coexistence

- Two independent write authorities for the same money/quantity/percent fact.
- Acceptance of conflicting exact and legacy input as optional truth.
- Implicit scale-0↔scale-2 conversion or UI copy saying “minor” while semantics are unresolved.
- New endpoints accepting raw JSON numbers for exact money/quantity/percent.
- Business decisions mixing exact bigint arithmetic with epsilon/float arithmetic.
- bigint values embedded directly in canonical JSON or audit payload JSON.

### 4.4 Retirement requirements

Retire a legacy field only when the exact replacement is production-like verified, no supported client/scheduler/CLI still uses the legacy field, approval/idempotency behavior follows the owner-approved rule, audit/export evidence is preserved, static guards prevent reintroduction, and owner approves P4/P5 timing after seeing usage evidence.

### 4.5 Posting idempotency compatibility recommendation

Conservative recommendation: do not translate old `posting_requests` payload hashes into exact hashes. Treat wire shape as part of the idempotency contract version, drain/stop POS writes during deploy, and start an explicit exact idempotency namespace/version. A cross-deploy retry of an old in-flight operation fails closed into an operator-visible reconciliation path rather than silently duplicating or matching a different payload. Owner acceptance is required because this can force re-entry after a poorly timed deploy.

## 5. Exact policy-threshold migration/versioning

### 5.1 Problem inventory

`auth_policy_rules.metric` currently supports `amount_minor` with `limit_value TEXT`. `evaluateActionPolicy` parses the limit as bigint text, but callers supply `context.amountMinor` as a JS safe integer. Price-override evaluation computes exact decimal discount then rounds at scale 0, while accounting money is scale 2. Admin UI already describes input as “unit minor exact”. Production data can therefore be ambiguous even though the text shape is exact-safe.

Approval artifacts add a second problem: payload hashes are correct for historical payload shape, but numeric strings were often derived after JS-number input. Pending artifacts crossing the cutover cannot be assumed equivalent to exact-input artifacts.

### 5.2 Target versioning design

1. Add explicit amount-policy contract version/scale representation rather than changing meaning in place.
2. Store exact threshold as scale-2 minor integer in SQLite, or use canonical integer text only if orchestrator approves a deliberate exception; conservative target is integer.
3. Keep legacy `limit_value` readable as historical evidence during migration, but not authoritative after exact activation.
4. Preserve historical/consumed approval payloads unchanged. They are evidence of what was approved, not migration input.
5. New approval payload version embeds exact decimal/minor strings and semantic field names.
6. Pending approval artifacts at cutover are expired/cancelled and reissued under the new payload version.

### 5.3 Owner-certified migration procedure

- [ ] Export every active and inactive amount-based rule with id, action type, subject, location, priority, flags, legacy `limit_value`, updated actor/time, and current hash.
- [ ] Generate a mapping sheet requiring exact minor value and provenance choice for every active rule. Inactive rules may remain unmapped only if they cannot affect decisions; activation requires mapping.
- [ ] Owner or owner-delegated authority approves the mapping outside the migration artifact.
- [ ] Migration validates completeness, canonical integer syntax, non-negative domain constraints, and no duplicate/conflicting rule identities.
- [ ] Migration writes exact threshold fields and a report linking legacy value → exact value → approval evidence hash.
- [ ] Runtime evaluation compares exact bigint minor values end to end and never saturates large amounts into JS numbers.
- [ ] If any active rule is unmapped or malformed, migration fails closed before commit.

### 5.4 Conservative recommendation

Because digit meaning is genuinely ambiguous, the production-grade default is **manual certified re-entry/mapping**, not automatic ×100. Automatic ×100 is acceptable only if owner evidence proves every active legacy threshold was authored as whole rupiah. Digit preservation is acceptable only if owner evidence proves every value was already intended as sen. Migration must not infer either answer from the word “minor” alone.

## 6. Legacy REAL/numeric/outbox cleansing plan

### 6.1 Deterministic extraction and conversion rules

1. `items.price INTEGER` is exact legacy whole-rupiah evidence. Conversion is `price_minor = price * 100` with signed 64-bit range validation.
2. Legacy REAL money values are treated as decimal major-unit evidence only through deterministic shortest-round-trip extraction, then parsed as exact decimal. Conversion to minor is exact multiplication by 100. Any fraction not representable at scale 2 is unconvertible unless the owner-approved cleansing rule says otherwise.
3. Legacy REAL quantities/percents use the same deterministic extraction, targeting scale 6. Digits beyond scale are never rounded silently.
4. Null unit cost/price remains null; null does not mean zero.
5. Signed quantity sign is preserved exactly. Reversal rows are converted like original rows; sign is not recomputed from type alone.
6. SQLite integer range is checked before insert. Overflow fails migration.
7. The conversion report stores enough evidence to reproduce every row decision without storing secrets or unnecessary personal data.

### 6.2 Cleansing decision tree

| Finding | Default production-grade action | Owner-approved alternative |
|---|---|---|
| Exact representable at target scale | Convert deterministically. | none needed |
| Nonzero digits beyond scale | Fail migration and produce row-level correction report. | Owner approves manual correction or narrow rounding rule before rerun. |
| Zero digits beyond scale | Still reject per parser contract; report for correction/evidence. | Owner may approve canonicalization only where evidence proves trailing zeros. |
| Float accumulation noise visible in shortest-round-trip extraction | Treat as unconvertible noise; do not assume intended decimal. | Owner approves manual correction based on business evidence. |
| SQLite integer overflow | Fail closed. | No rounding alternative; owner must correct source/evidence scope. |
| Null nullable evidence | Preserve null. | none |
| Null in required target fact | Fail closed. | Owner supplies evidenced correction or marks source unknown where domain supports that flag. |

### 6.3 Reminder outbox/open-item cleansing

- `receivable_reminder_outbox_items.amount REAL` is durable evidence even though it is notification data. Convert to `amount_minor` with the same fail-closed money rules.
- Do not delete or rewrite legacy amount evidence during initial conversion. Retirement occurs only after audit/export and compatibility exit.
- v14 `receivable_reminder_open_items` is a projection owned by receivables-core, not a base table to cleanse. Its exact `*_amount_minor` columns are projection truth; legacy REAL casts are derived compatibility and retire in P5.
- Scheduler/CLI must stop during migration because it can write new REAL outbox rows while conversion runs. After EM-9 it writes only exact minor values.

### 6.4 Cleansing exit criteria

Migration is incomplete until all are true:

1. every legacy money/quantity/percent row in §1.1 has an outcome: converted exactly, owner-certified corrected, or explicitly preserved as non-authoritative evidence outside the business path;
2. zero unreviewed unconvertible rows remain;
3. no runtime read uses legacy REAL as business authority;
4. no scheduler/CLI/API path can write a new legacy REAL money/quantity/percent fact;
5. exact row counts and semantic checksums reconcile to the pre-migration snapshot under approved conversion rules;
6. accounting journal debit/credit sums remain exactly balanced without plug rows;
7. reminder digest/open-item/outbox amounts agree exactly across projection, API, UI, and durable evidence;
8. backup/restore drill passes pre- and post-migration;
9. static guards prove no new REAL money/quantity/percent columns and no forbidden float arithmetic;
10. owner receives final conversion, exception, rollback-evidence, and remaining-shim report.

## 7. Owner decision brief — genuinely open decisions only

### 7.1 Closed by ADR 0014; do not reopen

- money minor scale 2/sen;
- quantity scale 6;
- percent/rate fractional scale 6, with existing basis-points fields separate;
- no new money REAL/float arithmetic;
- legacy approval/policy scale-0-like values must be migrated or versioned explicitly, never implicit ×100;
- exact-minor primary contract for receivables/reminders;
- receivables owns `receivable_reminder_open_items` projection;
- runtime/schema implementation is serial and lane-local migration numbers are non-final;
- full global exact migration is not required before receivables greenfield work, but exact primitives/contracts must be stable.

### 7.2 Open owner/orchestrator decisions

| Decision | Conservative production-grade recommendation | Consequence if approved | Consequence if rejected/deferred | Rollback posture |
|---|---|---|---|---|
| **D1 — exact endpoint field names/wire contract freeze.** Approve §2.3 matrix or explicit alternatives. | Approve the matrix as written; it is explicit and consistent with existing `*Minor` accounting strings. | API/client/schema work can start without contract drift. | Endpoint expansion blocks; inventing names risks parallel contracts/rework. | Before P2, contract-only alias change; after adoption, rollback needs compatibility aliases. |
| **D2 — compatibility window length and hard version floor.** How long P2/P3 last and when P4/P5 start. | Shortest evidence-based window: exact client shipped first, one full operational reconciliation cycle observed, then write cutoff; read retirement only after no supported consumer remains. | Predictable retirement and bounded shim surface. | Shims persist indefinitely and migration never exits. | Delaying P4/P5 is safe; reinstating removed compatibility is a new decision. |
| **D3 — posting idempotency cross-deploy rule.** Translate, version/expire, or conflict old numeric-shape records. | Version/expire at a drained maintenance boundary; do not translate hashes; fail cross-shape retries closed for operator reconciliation. | Prevents silent duplicate/conflicting posting across deploy. | Duplicate/false-conflict risk unresolved; implementation stops. | Restore pre-deploy backup if cutover botches; replay/reissue under owner review. |
| **D4 — legacy policy threshold provenance/mapping.** Manual certified mapping, owner-approved ×100, digit preservation, or re-entry. | Manual certified mapping for every active rule; inactive unmapped rules cannot activate. | Exact enforcement starts without hidden factor-100 corruption. | EM-8 blocks; automatic conversion unsafe. | Restore pre-EM-8 backup; rerun with corrected mapping. |
| **D5 — XG-6 customer-credit v13 provenance/representation.** Treat digits as certified scale-2 sen, require re-entry/mapping, or version/quarantine. | If customer-credit has not carried production financial meaning, owner may certify digit preservation after export review; otherwise manual mapping/re-entry. Representation becomes INTEGER either way. | Removes TEXT/integer conflict without inventing scale provenance. | Customer-credit exact integration/admin UI finalization and receivables exposure trust block. | Restore pre-conversion backup; later corrections only through audited policy updates. |
| **D6 — REAL cleansing policy for non-representable values.** Fail closed, manual correction, or narrow approved rounding. | Fail closed by default; require evidence-backed manual correction. Rounding only as explicit exception after profiling. | Prevents silent alteration of financial evidence. | Dirty production data blocks migration until corrected. | Fail-closed needs no rollback; correction decisions become audit evidence. |
| **D7 — migration execution mode.** Automatic on boot versus explicit owner-triggered maintenance. | Explicit owner-triggered maintenance with POS/scheduler/backup/restore stopped and two-process rehearsal. | Strongest protection against mixed legacy/exact writes. | Automatic boot means owner accepts higher concurrency/operational risk and implementation must prove stronger process locking. | Abort before commit is transaction rollback; after commit backup restore. |
| **D8 — backup-restore-only rollback acceptance.** Owner accepts downtime, continuity markers, replay analysis, no reverse SQL downgrade. | Accept only with pre-slice verified backup, restore drill, documented replay/continuity procedure. | Schema migration may proceed under honest rollback semantics. | Exact schema migration must not proceed. | This is the rollback policy itself; rejection means stop. |
| **D9 — IDR display trailing zeros.** Accounting/admin always two decimals versus cashier/retail hiding trailing `,00`. | Admin/backoffice always two decimals; cashier may hide trailing `,00` only as deliberate consistent product rule. | UI copy/rendering can be finalized without mixed scale signals. | Client cutover blocks or ships inconsistent visual semantics. | Presentation-only forward fix; no data rollback. |

### 7.3 External blockers not re-decided here

Backup/restore production activation gates from ADR 0013/readiness work, payment-attachment external-byte backup scope, and receivables backoffice non-cash evidence gate are external dependencies, not exact-money decisions. Production activation may depend on them; this document does not approve them.

## 8. Test and verification matrix

| Area | Existing authority to preserve | Required new/updated verification | Command/probe |
|---|---|---|---|
| Parser behavior | `tests/exact-values.test.ts`, `tests/fixtures/exact-values-v1.json` | Grammar acceptance/rejection, whitespace/plus/exponent/thousands/leading-zero/negative-zero, canonical trailing-zero normalization. | `node --test tests/exact-values.test.ts`; then `npm test`. |
| Scale rejection | exact-values scale/constructor tests | Over-scale digits rejected even when zero; quantity/percent scale-6 boundary; money fractional minor rejected; SQLite int64 overflow fail-closed. | focused exact-values and migration conversion tests. |
| Arithmetic/rounding | exact-number and exact-values arithmetic tests | repeated fractional quantity accumulation, repeating percent, signed half-up, no float drift, explicit rounding authority required. | focused exact-values/accounting-money tests. |
| Hash fixtures/canonical JSON | canonical payload fixture vectors | canonical-equivalent exact strings stable hash; material differences alter hash; bigint object rejection; approval payload vectors across versions. | exact-values fixture tests plus approval integration tests. |
| Schema static shape | receivables/customer-credit/accounting schema tests | additive shape, immutable rebuild shape, trigger/index/view recreation, FK check, exactly-one reversal, no double conversion of v14 exact columns. | focused schema tests and `PRAGMA foreign_key_check`. |
| Populated DB upgrade probe | migration runner tests | clean populated v14 fixture upgrades deterministically; dirty fixture fails with actionable row-level report; repeated runs same hash; no production data committed. | migration rehearsal script/test against copy. |
| Backup/restore | backup restore/operator tests | pre-slice backup verifies; restore into matching pre-migration app; post-migration backup restores into post-migration app; wrong app/schema combination fails or is gated explicitly. | backup/restore drill evidence plus focused tests. |
| API contract | HTTP/client/reminder API tests | P1-P5 matrix: exact-only, legacy-only, both-agree, both-conflict, malformed/overscale, write cutoff, read retirement, no partial side effects. | API contract tests then `npm run verify`. |
| Domain invariants | accounting invariant harness, posting/payment/transfer/cash tests | sale payment equality, journal balance, quantity conservation, transfer equal magnitude, reversal exact negation, drawer exact variance, one-sen policy boundaries. | `npm run verify` plus invariant harness. |
| Concurrency/idempotency | accounting multiprocess and posting idempotency tests | two-process migration posture, drained-writes proof, cross-version replay/conflict behavior, no duplicate financial write. | multiprocess and idempotency tests. |
| Reminder/piutang | reminder engine/store/service/HTTP tests, receivables allocation/exposure tests | exact projection, bucket totals, priority totals, rendered messages, API digest, UI display, durable outbox agree exactly; legacy casts only compatibility. | focused reminder/receivables tests and browser piutang scenario. |
| Client rendering/input | client model/format tests | bigint-safe large strings, negative variance, trailing-zero policy, Indonesian input parsing, no `Number` conversion, quantity scale-6 rendering, malformed input feedback. | client tests and `npm run test:browser` at UI stage. |
| Static no-float/no-new-REAL guard | no complete existing guard | scan fails seeded violations in migrations/domain/API/client; detects epsilon authority, implicit ×100, `parseFloat`/unsafe `Number`, direct bigint JSON. | guard script wired into `npm run verify` in implementation lane. |
| Final production-like evidence | browser QA smoke plan | cashier sale/change, drawer variance, fractional transfer/stock card, piutang reminder, policy threshold/approval, backup drill evidence, exact rendering. | `npm run verify` and `npm run test:browser`, artifacts referenced in implementation report. |

## 9. Conflict and parallelism map

| Lane/system | Conflict surface | Required coordination | What may run in parallel |
|---|---|---|---|
| Receivables-core | v14 exact tables already exist; sale documents have additive financing exact fields; reminder projection owned by receivables. | Do not rebuild/re-convert v14 exact receivable facts as legacy. Exact migration supplies missing operational sale/payment authority and populates v14 sale split fields consistently. Runtime/schema writes serial. | Read-only review, allocation/exposure tests that do not change shared schema/runtime. |
| Refund/return | Financial writes, inventory movements, valuation, approval payloads, migration numbering, XG gates. | Refund implementation consumes exact types after foundation; XG-6 resolved here. Sale/refund/opname financial write lanes remain serial. | Refund docs/spec review, fixture design, non-runtime UI copy review. |
| Stock opname | Quantity scale, count snapshots, valuation cost, movement conflicts, migration numbering. | Exact quantity/money target stable before opname valuation/posting hardens. Adjustment semantics must not be reinvented. | Planning/docs, fixture matrix, read-only adversarial review. |
| Customer-credit UI | XG-6 representation/provenance, exact parser/formatter duplication, admin two-decimal display policy, exposure adapter. | Resolve D5 before final production claims. Reuse shared exact input/format helpers. Do not implement receivables open-items/payment UI in customer-credit lane. | Presentational components against frozen types, copy/accessibility/anti-slop review, unit test design. |
| Payment attachments | Separate additive schema lane competing for migration numbers; external bytes outside SQLite backup scope; links target sale/payment objects. | Orchestrator schema lock/renumbering mandatory. Exact migration does not mutate attachment object types. Once attachments exist, backup scope must include external bytes before production backup claims. | Attachment security/storage design and docs; no shared schema write. |
| Accounting core | Already exact minor but receives inputs from legacy operational evidence; journals immutable. | Validate consistency; never repair journals to hide conversion defects. Genuine accounting correction is owner-approved reversal/correction. | Read-only accounting invariant review. |
| Identity/approvals/policy | Payload hashes, threshold scale, pending approvals, `amountMinor` bigint boundary. | Execute §5 before exact enforcement; expire/reissue pending artifacts at cutover rather than rewriting evidence. | Read-only permission matrix review. |
| Backup/restore | Migration rollback depends on verified backups, correct app/schema pairing, continuity markers, process exclusion. | Fresh backup and drill before every schema slice. Restore operations stopped during migration. | Backup test improvements that do not change production schema/runtime. |
| Browser QA harness | No shared schema mutation. | Browser scenarios designed early but run against integrated implementation. | Harness expansion and fixture/scenario drafting. |

## 10. Stop conditions

Implementation must stop and escalate rather than improvise when any of these occurs:

1. owner answer missing/ambiguous for D1-D9 where the next slice depends on it;
2. production-like cleansing report contains unreviewed unconvertible rows;
3. active policy rule lacks certified exact mapping;
4. customer-credit digit provenance cannot be certified but EM-8 is asked to preserve/convert it;
5. migration cannot prove process exclusivity/maintenance posture;
6. immutable rebuild would lose ids, refs, reversal links, actor/device evidence, timestamps, idempotency keys, triggers, indexes, or v14 receivable references;
7. sale/payment/journal/quantity semantic checksums do not reconcile exactly under approved conversion rules;
8. backup verification or restore drill fails;
9. a parallel lane needs the next migration number or writes shared financial runtime/schema;
10. compatibility retirement would break a still-supported client/scheduler/CLI.

## 11. Docs-only validation record

This document was written in docs-only lane `docs/exact-money-migration-execution-plan` at baseline `7f3f5874bcb67ee562a1ed32c08958f59e7bb323`. It intentionally does not modify runtime code, schema, tests, package files, ADRs, `main`, or production data.

Structural validation required before commit:

- every user-required section is present: inventory including XG-6, canonical target, serial slices with backup/rollback/verification, compatibility window, policy threshold versioning, REAL/outbox cleansing and exit criteria, owner decision brief separated from ADR-closed matters, test/verification matrix, and conflict/parallelism map;
- no unresolved placeholder tokens are present;
- `git diff --check` is clean;
- the only committed file is `docs/design/exact-money-migration-execution-plan.md`.

No `npm run verify` claim is made for this docs-only artifact because no executable source, test, schema, or package file changed. Final command output is reported in the lane completion report rather than invented here before execution.
