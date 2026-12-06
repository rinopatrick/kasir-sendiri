# Exact Money, Quantity, and Rate Migration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `executing-plans` only after Patrick explicitly authorizes implementation. This document is analysis and planning only. Steps use checkbox (`- [ ]`) syntax for future tracking; they are **not** authorization to implement now.

**Goal:** migrate KasirSendiri numeric money, quantity, and rate/percent handling away from `REAL` and trust-boundary JS `number` arithmetic toward exact representations without breaking immutable ledger evidence, API clients, backup/restore, or accounting reconciliation.

**Architecture:** use exact integer minor units as canonical money, exact scaled integer/decimal quantity as canonical quantity, and exact scaled percent/rate values as a separate semantic type. Migrate contract-first, then domain arithmetic, then schema rebuild/backfill, then client cutover, then bounded compatibility removal.

**Pinned baseline:** exact tree/commit `40dd176bf14e79547f9ee3e6ada797403617a625` (`git rev-parse HEAD` verified in this worktree). **Scope:** docs-only. No production code, migration, schema, commit, merge, push, or PR is authorized by this document.

## Guardrails

- Do not conflate money, quantity, and rate/percent merely because all are numeric.
- Do not copy Ketoko implementation; Ketoko evidence remains behavioral reference only.
- Preserve immutable ledger semantics: correction/reversal rows, not updates/deletes, for movements, sale documents, allocations, and journals.
- Exact money/quantity/rate values must not cross HTTP/API boundaries as raw JSON `number`.
- Server canonical money arithmetic uses `bigint`; SQLite integer money reads use explicit bigint-safe handling.
- Implementation remains serial, TDD red-green-refactor, Patrick ownership gate applies, and `npm run verify` is the default verification.

## Confirmed target representation and decision boundary

The corrected orchestrator instruction defines the target as: **minor units bigint/integer untuk money, exact decimal strategy untuk quantity/rate bila relevan**. This document therefore treats that as the target direction, but it does **not** invent the remaining owner decisions:

1. money direction is confirmed: integer minor units (`bigint` in TypeScript domain arithmetic, SQLite `INTEGER`, decimal string at API/canonical JSON boundaries);
2. quantity direction is confirmed only as an exact decimal strategy. Fixed scale 6 is a design recommendation, not an owner decision;
3. rate/percent direction is confirmed only as an exact decimal strategy where relevant. Fixed scale 6 fractional percent digits is a design recommendation, not an owner decision;
4. existing tax basis points are already exact scaled integers, but they are a different rate representation and must not be silently equated with discount percent.

All unresolved precision, compatibility, and cleansing decisions are listed explicitly in section 11. Nothing in this document should be read as having decided them for Patrick.

## 1. Executive analysis

KasirSendiri is already partially exact:

- `src/lib/exact-number.ts` implements exact decimal arithmetic over bigint coefficients, exact rational division, half-up rounding, and decimal output.
- `src/lib/sqlite-bigint.ts` enforces explicit bigint SQLite reads.
- Accounting v7 tables/services mostly use `*_minor INTEGER`, bigint arithmetic, and decimal-string APIs.

The remaining problem is mixed representation, not absence of utilities:

1. Operational inventory, sales, drawer, transfers, approval payloads, piutang reminders, and the client still use `REAL`/JS `number`.
2. `items.price` is `INTEGER` but is interpreted as **major-unit rupiah**, not minor units.
3. Accounting minor units are effectively scale 2: sale `unitPrice=100000` produces journal evidence of `10000000` in tests.
4. Approval/policy code also uses names such as `amount_minor` and `discountMinor`, but `overrideDiscountAmountMinor` rounds at scale 0. Tests describe `2 × (12000 − 11000) = 2000` as minor units. That is whole-rupiah semantics, not scale-2 minor-unit semantics.
5. `formatMinorUnits` in accounting UI renders two decimal places, while approval/policy UI treats “minor” as whole-rupiah integer text. This scale conflict must be resolved before data migration.
6. Exact decimal parsing often occurs after values already became JS `number`; `String(number)` cannot recover user-entered decimal precision lost at the API/client boundary.
7. Inventory reconciliation parses legacy floats into exact decimals read-side. That is a repair shim, not canonical exact storage.

## 2. Semantic classification

| Class | Meaning | Valid operations | Rounding authority | Not the same as |
|---|---|---|---|---|
| Money | monetary amount in one currency, currently IDR | add/subtract same currency; multiply by exact quantity/rate; allocate with documented remainder rule | transaction/document boundary, normally half-up to currency minor scale | quantity, count, percent |
| Quantity | amount of item in a unit | add/subtract same item+unit; sign encodes movement direction; multiply by exact money unit values | input precision/scale validation; never money rounding | money, rate, count |
| Rate/percent | dimensionless ratio or percent | convert to exact ratio only inside exact arithmetic | field-specific scale contract | money, quantity |
| Count/id/version/bytes/age | integer operational facts | integer arithmetic | none | money/quantity even when integral |

Consequences: `qty` is not money; `discountPercent` is not quantity; `tax_rate_basis_points` is already exact but uses a different scale from discount percent; counts, ids, booleans, schema versions, sort orders, byte counts, and ages are outside this migration except for ordinary safe-integer review.

## 3. Schema inventory v1-v11

### 3.1 Floating or mixed-integer money/quantity/rate columns

| Migration | Table.column | Type now | Class | Current issue | Target direction |
|---|---|---:|---|---|---|
| v1 | `items.price` | `INTEGER` | money | integer but **major-unit** legacy price, not target minor units | `price_minor INTEGER` |
| v1/v2 final | `movements.qty` | `REAL` | quantity | binary float; `movement_stock` uses floating `SUM(qty)` | exact scaled signed integer quantity |
| v2 | `movements.unit_cost` | `REAL` | money | floating major-unit cost feeding valuation | `unit_cost_minor INTEGER` |
| v2 | `movements.unit_price` | `REAL` | money | floating major-unit sale price evidence | `unit_price_minor INTEGER` |
| v2 | `movements.discount_percent` | `REAL` | percent | floating percent with no exact scale contract | `discount_percent_scaled INTEGER` or exact decimal equivalent |
| v5 | `cash_sessions.opening_float` | `REAL` | money | floating input/storage | `opening_float_minor INTEGER` |
| v5 | `cash_sessions.expected_cash` | `REAL` | money | float derivation | `expected_cash_minor INTEGER` |
| v5 | `cash_sessions.counted_cash` | `REAL` | money | floating input/storage | `counted_cash_minor INTEGER` |
| v5 | `cash_sessions.difference` | `REAL` | money | float subtraction later multiplied by 100 for accounting | `difference_minor INTEGER` |
| v5 | `sale_documents.total` | `REAL` | money | float cart total despite exact parallel check | `total_minor INTEGER` |
| v5 | `sale_documents.total_paid` | `REAL` | money | float payment sum | `total_paid_minor INTEGER` |
| v5 | `sale_documents.change_amount` | `REAL` | money | float subtraction/clamping | `change_amount_minor INTEGER` |
| v5 | `payment_allocations.amount` | `REAL` | money | floating tender allocation | `amount_minor INTEGER` |
| v10 | `receivable_reminder_outbox_items.amount` | `REAL` | money | floating outstanding amount copied into durable outbox evidence | `amount_minor INTEGER` |
| external/test source contract | `receivable_reminder_open_items.original_amount` | `REAL` in fixtures | money | production migrations do not create this table/view, but reminder service consumes it as `number` | exact `original_amount_minor` source contract |
| external/test source contract | `receivable_reminder_open_items.outstanding_amount` | `REAL` in fixtures | money | drives float digest totals/message/outbox | exact `outstanding_amount_minor` source contract |

### 3.2 Already target-like accounting columns

| Migration | Table.column | Class | Assessment |
|---|---|---|---|
| v7 | `accounting_journal_lines.debit_minor` / `credit_minor` | money | target-like integer storage; service uses bigint; API exposes decimal strings |
| v7 | `accounting_settlement_evidence.gross_minor` / `fee_minor` / `net_minor` | money | target-like integer storage with exact invariant |
| v7 | `accounting_drawer_variance_decisions.variance_minor` | money | target-like storage, but source `cash_sessions.difference` is floating |
| v7 | `accounting_opening_balance_lines.debit_minor` / `credit_minor` | money | target-like integer storage |
| v7 | `accounting_journal_lines.tax_rate_basis_points` | rate | already exact scaled integer, but scale differs from discount percent |

These should not be blindly rewritten; they require scale audit because operational inputs currently feed them through mixed major/minor conversions.

### 3.3 Derived objects and migration constraints

- v1 created `movements` with `qty REAL`; v2 rebuilt it as `movements_v2` with `qty`, `unit_cost`, `unit_price`, and `discount_percent` all `REAL`, copied rows, dropped the old table, renamed v2 back to `movements`, and recreated movement objects. Final v11 schema therefore has only `movements`, but the v2 rebuild is a useful precedent—and warning—for future exact-schema rebuilds.
- `movement_stock` is a view over signed `SUM(qty)` and must be recreated over exact scaled integer quantities.
- Immutable triggers exist on `movements`, `sale_documents`, and `payment_allocations`; rebuilds must preserve ids, refs, idempotency keys, reversal links, timestamps, actor/device evidence, indexes, and recreate triggers.
- v11 backup/restore copies physical SQLite snapshots. Cross-schema-version restore gates and rehearsal are part of migration design.
- SQLite cannot alter column affinity in place; use expand/contract table rebuilds in a future migration, never retroactive edits to v1-v11.

## 4. Target representation contract

### 4.1 Money

```ts
type MoneyMinor = bigint; // canonical IDR minor units
```

Storage: SQLite `INTEGER` columns named `*_minor`. API: decimal integer strings such as `"125000"`. Rules:

1. no raw JSON `number` for exact money;
2. server arithmetic uses `bigint`;
3. bigint-capable SQLite reads use `setReadBigInts(true)`/explicit exact guards;
4. formatting is presentation-only and never feeds arithmetic;
5. negative money is allowed only where semantics require signed values, such as variance.

**Blocking scale decision:** recommended resolution is scale 2 everywhere the word `Minor` appears, matching accounting storage/UI. Legacy operational values interpreted as major units therefore multiply by 100 during backfill. Existing scale-0 policy/approval values must be explicitly migrated or versioned; do not guess.

### 4.2 Quantity

Recommended representation:

```ts
type QuantityScaled = bigint; // coefficient at fixed QUANTITY_SCALE = 6
```

Example: `2.5` units → `2_500_000n`. Rules:

1. quantity input arrives as decimal text, not raw JSON number;
2. V1 rejects more than six fractional digits unless product spec defines rounding;
3. movement sign remains ledger semantics; outbound rows are negative where the existing contract says so, even if list APIs expose magnitude;
4. stock balances are exact signed scaled integer sums;
5. `quantity × unit cost/price` uses exact decimal arithmetic and rounds to money minor only at posting-line boundaries.

Alternative `{ coefficient bigint, scale smallint }` per row is more flexible but much harder to compare, index, sum, validate, and format. Fixed scale 6 is the recommended V1 simplification.

### 4.3 Rate/percent

Recommended discount representation:

```ts
type PercentScaled = bigint; // coefficient at fixed PERCENT_SCALE = 6 fractional percent digits
```

Example: `33.333%` → `33_333_000n`. Store percent units (`20` means 20%, not `0.20`). Convert to ratio only inside exact arithmetic. Keep valid range `[0,100]`.

`tax_rate_basis_points` is already exact but uses basis points (`1/100` percent). Do not mix it with scaled discount percent without explicit conversion.

### 4.4 Wire naming

Prefer exact decimal text for client-facing quantity/percent (`qtyExact: "2.5"`, `discountPercentExact: "33.333"`) and integer minor text for money (`amountMinor: "125000"`). Hide internal scale from ordinary clients unless the final API contract explicitly chooses scaled integer wire values. Confirm exact names before implementation.

## 5. Server/domain inventory

### 5.1 Cross-layer field matrix for floating or mixed-integer values

| Layer/file | Field(s) still `number`/mixed | Class | Notes |
|---|---|---|---|
| `src/payments.ts` | `PaymentInput.amount`; `SaleDocumentLine.unitPrice`; `SaleDocumentResult.total/totalPaid/change` | money | sale/payment boundary and result are floating major units |
| `src/payments.ts` | `DrawerSession.openingFloat/expectedCash/countedCash/difference`; `OpenDrawerInput.openingFloat`; `CloseDrawerInput.countedCash`; `CloseDrawerResult.expectedCash/countedCash/difference` | money | drawer lifecycle uses floating money end to end |
| `src/payments.ts` approval artifacts | summary `qty`, `requestedUnitPrice`, `listUnitPrice`, `discountPercent` as numbers; `discountMinor`, `totalDiscountMinor` as integer-like numbers | quantity/money/rate/mixed money | payload decimal text is derived after float input; “minor” currently scale-0 semantics |
| `src/posting.ts` | `PurchasePosting.qty`, `SalePosting.qty`, `TransferPosting.qty`, `AdjustPosting.qty`, `MovementInsert.qty` | quantity | canonical posting input and insert path |
| `src/posting.ts` | `PurchasePosting.unitCost`, `SalePosting.unitPrice`, `AdjustPosting.unitCost`, `MovementInsert.unitCost/unitPrice` | money | movement evidence and valuation inputs |
| `src/posting.ts` | `SalePosting.discountPercent`, `MovementInsert.discountPercent` | percent | floating percent |
| `src/posting.ts` | `NegativeStockOverride.requestedQty/availableQty`; `stockAt` result | quantity | negative-stock decision and audit payload use floating quantities |
| `src/read-models.ts` / `src/client/types.ts` | `ItemRow.price` | money | integer mixed major-unit price exposed as number |
| `src/read-models.ts` / `src/client/types.ts` | `StockSummaryRow.quantities/total`; `MovementRow.qty/unitCost/unitPrice/discountPercent`; `StockCard.saldoAwal/saldoAkhir/totalMasuk/totalKeluar`; `StockCardRow.masuk/keluar/saldo` | quantity/money/percent | operational read models expose floats |
| `src/transfers.ts` / client type | `InstantTransferInput.qty`, `TransferRecord.qty` | quantity | storage is signed, API list exposes positive magnitude |
| `src/accounting/sale-posting.ts` | `ExactSaleLineInput.qty/unitPrice/discountPercent`, `ExactSalePaymentInput.amount` | quantity/money/percent | exact totals are computed only after legacy number input |
| `src/accounting/types.ts`, `posting-rules.ts` | `taxRateBasisPoints?: number` / `taxRateBasisPoints: number` | rate | exact scaled integer semantics, but JS number type; do not confuse with discount percent scale |
| `src/identity/types.ts` | `ActionPolicyContext.amountMinor?: number` | money, integer mixed | scale is inconsistent and bigint values are saturated/converted through number in callers |
| `src/receivable-reminders/types.ts` | `ReceivableOpenItem.originalAmount/outstandingAmount`; digest bucket `amount`; `totalAmount`; priority customer `amount` | money | all reminder money is float |
| `src/receivable-reminders/store.ts` | delivery/retry item `outstandingAmount`; outbox `amount` write/update | money | durable REAL copy |
| `src/receivable-reminders/engine.ts` | `formatIdr(amount:number)`, bucket accumulation, priority sorting | money | float arithmetic and rounded display |
| approval policy evaluation | `overrideDiscountAmountMinor` return number | money, integer mixed | exact decimal internally but rounds scale 0 and returns JS number |
| accounting drawer reconciliation | input `cash_sessions.difference` number converted by `exactMinorUnits` | money | exact minor output but legacy float source |

Non-target numeric fields seen in the same files—ids, counts, retry counts, ages in days, payload/schema versions, bytes, sort orders, line numbers, booleans, and foreign keys—remain ordinary integer operational facts unless a separate safe-integer audit says otherwise.

### 5.2 `src/posting.ts` — inventory movements

- `PurchasePosting.qty/unitCost`, `SalePosting.qty/unitPrice/discountPercent`, transfer/adjust qty/cost are `number`.
- `insertMovement` writes REAL quantity/money/percent.
- `stockAt` and negative-stock checks compare floating view results.
- `averageCost` uses SQLite floating `SUM(qty * unit_cost) / SUM(qty)` plus JS arithmetic.
- sale floor comparison uses `unitPrice * (1 - discountPercent / 100)` and `1e-9` epsilon.
- reversals invert quantities/costs as numbers.
- All are core migration surfaces; epsilon comparisons must disappear.

### `src/payments.ts` — sale documents and drawer

- `PaymentInput.amount`, sale lines, opening/counted cash are `number`.
- `assertMoney` accepts any finite number.
- sale totals/payment totals/change and drawer expected/difference are computed with floating arithmetic and epsilon tolerance.
- `exactSaleTotals` currently acts as a parallel exact check against float-derived stored values. After migration it must become the single authority.
- `salePriceOverridePayload` canonicalizes through `JSON.stringify(number)`: deterministic but not exact relative to original decimal input.
- `overrideDiscountAmountMinor` rounds scale 0, conflicting with accounting scale 2.
- close drawer uses float sums/subtraction; migration uses bigint minor sums.

### Accounting modules

- `src/accounting/sale-posting.ts`: exact totals use scale 2 but still accept `number`; cost uses legacy float movement evidence.
- `src/accounting/inventory-posting.ts`: `legacyQtyCostMinor` converts number inputs after precision loss; payload strings use `String(number)`, not authoritative input decimal text.
- `src/accounting/posting-rules.ts`, `journal-service.ts`, `custody.ts`, `cutover.ts`: strongest exact-money modules; mostly bigint and decimal-string API boundaries.
- `src/accounting/read-models.ts`: money reports mostly bigint/string; inventory reconciliation repair-parses REAL qty/cost and exposes quantity as decimal string.
- `src/accounting/drawer-reconciliation.ts`: multiplies floating `difference` by 100 and hard-fails if not exactly representable; should instead read `difference_minor` after migration.
- Policy evaluation still converts bigint amounts to JS `number` with saturation because policy context uses `amountMinor: number`; include this in scale/type alignment.

### `src/transfers.ts`

- input qty is `number`; storage outbound rows are negative; `listTransfers` exposes positive magnitude via `-Number(row.qty)`.
- Migration must preserve signed storage semantics while documenting API magnitude/direction.

### `src/receivable-reminders/*`

- open-item original/outstanding amounts are `number` read from a REAL fixture/source contract.
- digest totals use JS addition and priority sorting uses numeric subtraction.
- outbox copies amount into durable REAL evidence.
- piutang core must become exact-native; do not treat reminder module as non-money merely because it is notification logic.

### Canonical JSON, approval binding, and idempotency inventory

- `src/lib/canonical-json.ts` v1 serializes finite JS numbers with shortest-round-trip JSON number bytes and rejects bigint/non-finite values. That is deterministic, but it is not an exact decimal input contract.
- `src/identity/approvals.ts` already validates canonical sale-override payload numerics as decimal **strings** in the stored approval artifact. However `src/payments.ts` currently constructs those strings from shortest-round-trip JS numbers after the HTTP/client boundary has already accepted numbers. The target migration is therefore not “introduce decimal strings” from zero; it is “move decimal-string input upstream and remove float provenance”.
- `src/posting.ts` idempotency uses its own `stableStringify` payload hash and stores `result_json` in `posting_requests`. Raw numeric request shapes are part of those hashes/results. Changing `qty`, `unitPrice`, `discountPercent`, `amount`, or drawer fields from numbers to strings can make a retry of the same logical operation conflict with a pre-deploy idempotency record. This is an API/idempotency compatibility decision, not merely a type refactor.
- Bigint values must never be inserted directly into canonical payload/audit/result JSON. Existing accounting doctrine correctly uses decimal strings at those boundaries; preserve that rule.

## 6. HTTP/API inventory

| Endpoint/surface | Current numeric representation | Target notes |
|---|---|---|
| `GET /api/bootstrap` | item `price`, stock quantities, transfer qty, drawer money as numbers | dual-represent then exact-only; exact clients must not derive canonical values from legacy fields |
| `GET /api/stock/summary` | `price`, per-location quantities, totals as numbers | `priceMinor` string and exact quantity text/scaled values |
| `GET /api/items/:id/movements` and stock card | `qty`, `unitCost`, `unitPrice`, `discountPercent`, `masuk/keluar/saldo` numbers | exact quantity/money/percent; preserve cost visibility rules |
| `GET`/`POST /api/transfers` | qty number; list exposes positive magnitude | exact decimal input/output and explicit direction/magnitude contract |
| `POST /api/drawer/open` | `openingFloat` number | exact minor string or exact decimal input converted server-side; response exact minor string |
| `POST /api/drawer/close` | `countedCash` number; expected/counted/difference numbers | exact minor strings end to end |
| `POST /api/sales` | line qty/unitPrice/discountPercent and payment amount numbers; response total/totalPaid/change numbers | exact strings in; `totalMinor/totalPaidMinor/changeMinor` strings out |
| `POST /api/approvals` sale override payload | same raw numeric cart/payment fields | canonical payload must preserve normalized exact decimal text, not serialize floats |
| approval summaries | `discountMinor`/`totalDiscountMinor` numbers, currently scale-0 semantics | decimal strings and unified scale |
| accounting journal correction/reversal | `debitMinor`/`creditMinor` strings and journal totals as strings | already target shape; document scale |
| accounting opening-balance cutover detail | line `debitMinor`/`creditMinor` and totals as bigint-derived decimal strings | already target shape; preserve canonical input hash behavior |
| settlement evidence | `grossMinor`/`feeMinor`/`netMinor` strings | already target shape; document scale |
| accounting reports | minor money strings; inventory quantity decimal string | mostly aligned and useful precedent; inventory quantity derives from legacy REAL until schema migration |
| drawer exceptions | expected/counted/variance minor strings | target shape, but source drawer data currently REAL |
| piutang reminder APIs | original/outstanding/bucket/total amounts numbers | minor strings; outbox integer minor |
| policy endpoints | amount minor string in admin UI, but backend context/evaluation uses number and inconsistent scale | unify scale and bigint-safe comparison |

## 7. Client inventory

| Client surface | Floating/mixed field or behavior | Class | Migration concern |
|---|---|---|---|
| `src/client/types.ts` `ItemRow.price` | `number` mirror of integer major-unit price | money | integer mixed, not target minor units |
| `src/client/types.ts` stock/movement types | quantities/total, movement qty, unitCost/unitPrice, discountPercent, stock-card balances | quantity/money/percent | all exposed as number |
| `src/client/types.ts` `TransferRecord.qty` | number magnitude | quantity | sign/direction semantics must stay explicit |
| `src/client/types.ts` `DrawerSession` | openingFloat/expectedCash/countedCash/difference numbers | money | exact minor strings needed |
| `src/client/screens/kasir-model.ts` | `SaleLine.qty/unitPrice/discountPercent`, `PaymentAllocationInput.amount`; subtotal/total/payment/shortage/change arithmetic | quantity/money/percent | floating business arithmetic in UI |
| `src/client/screens/KasirScreen.tsx` | `Number(...)` for qty, prices, discounts, payment amounts, openingFloat/countedCash; submits raw numbers | quantity/money/percent | precision is lost before server validation |
| `src/client/format.ts` | `rupiah(value:number)` with up to 8 fraction digits; `signedQty(value:number)` | money/quantity | formatting floats can display binary artifacts and cannot represent bigint-scale money |
| `src/client/screens/TransferScreen.tsx` | parses `qty` via `Number`, submits number, displays raw numeric qty | quantity | decimal text must remain text |
| `src/client/screens/StockScreen.tsx` | raw numeric quantities and stock-card balances in display | quantity | exact quantity formatting needed |
| `src/client/screens/piutang-model.ts` | original/outstanding/bucket/total/priority amounts as numbers | money | digest type must become minor strings |
| `src/client/screens/PiutangScreen.tsx` | displays those amounts through `rupiah(number)` | money | exact formatting required |
| `src/client/screens/admin/approval-model.ts` | payload decimal text helpers are exact-string oriented, but server summary cross-check expects numbers and `discountMinor/totalDiscountMinor` are numbers | money/quantity/percent mixed | approval artifact types and scale must be unified |
| `src/client/screens/admin/accounting-model.ts` | `formatMinorUnits(minor:string)` uses exact string manipulation and two decimal places | money | aligned with scale-2 recommendation but not with scale-0 approval/policy display |
| `src/client/screens/admin/policy-model.ts` | minor threshold text uses BigInt canonicalization/comparison | money | good exact shape, but scale semantics unresolved |
| `src/client/accounting-api.ts` | journal/report money already mostly string; inventory quantity is string | money/quantity | closest existing target API pattern; preserve rather than regress |

`src/client/accounting-api.ts` `JournalListResponse.total` is a row count, not money, and is therefore out of scope. Client `locationId`, `itemId`, bank ids, ages, counts, and similar integers are also non-target operational integers.

## 8. Numeric tests: current coverage and gaps

Useful existing coverage:

- `tests/accounting-money.test.ts`: exact decimal parsing, half-up rounding, exact rational tax division.
- `tests/sqlite-bigint.test.ts`: proves explicit bigint read mode matters.
- `tests/accounting-sale-integration.test.ts`: minor-unit journal results and hard failure for float/exact mismatch.
- `tests/approval-sale-integration.test.ts`: exact `4999.5` policy boundary and canonical approval binding.
- journal/posting-rules/read-model/API tests: existing bigint minor behavior.
- payments/cash-sessions/movements/posting/transfers/kasir-model/format/receivable-reminder tests: pin the current legacy behavior and will need systematic rewriting.

Required new coverage:

1. decimal input parser/canonicalization (`"2.5"` vs `"2.50"`, trailing zeros, malformed input, exponent rejection/acceptance decision);
2. repeated fractional quantity accumulation without drift;
3. repeating discount percent such as `33.333`;
4. half-up rounding boundary cases including signed amounts;
5. backfill tests for every column in section 3.1, including null unit cost/price, negative/reversal movements, open/closed drawer sessions, and outbox rows;
6. scale-consistency tests across sale journals, approval summaries, policy thresholds, and accounting formatting;
7. API dual-read/dual-write compatibility and conflict detection;
8. bigint values beyond JS safe integer;
9. backup/restore pre- and post-migration rehearsal;
10. concurrency/idempotency payload-hash stability after decimal canonicalization.

## 9. Phased implementation plan

### Phase 0 — semantic freeze and decision record

**Files:** future decision doc under `docs/decisions/`; update relevant spec only after owner approval.

- [ ] Confirm IDR minor scale; recommendation scale 2 everywhere `Minor` appears.
- [ ] Confirm quantity scale; recommendation fixed scale 6.
- [ ] Confirm discount percent scale; recommendation fixed scale 6 fractional percent digits.
- [ ] Confirm wire names (`qtyExact` vs `qtyScaled`, `discountPercentExact` vs scaled integer).
- [ ] Decide migration/versioning of existing policy `limit_value` and approval summary values.
- [ ] Write canonical decimal/hash fixtures.

Exit: one unambiguous scale matrix; no mixed meaning of “minor”.

### Phase 1 — exact numeric primitives

**Files:** future changes to `src/lib/exact-number.ts`; possible new `src/lib/exact-money.ts`, `exact-quantity.ts`, `exact-percent.ts`; new focused tests.

- [ ] Write failing tests for parsing, canonicalization, arithmetic, comparison, scale rejection, and conversion.
- [ ] Add branded constructors/parsers for money minor, quantity scaled, percent scaled.
- [ ] Add exact conversion to/from existing `ExactDecimal` only at well-defined boundaries.
- [ ] Implement minimally; refactor duplication.
- [ ] Run focused tests, then `npm run verify`.

Exit: exact primitives exist independent of API/SQLite.

### Phase 2 — API contract expansion

**Files:** `src/server/http.ts`, `src/client/types.ts`, HTTP/approval tests.

- [ ] Add exact response fields beside legacy fields: `priceMinor`, exact quantity/percent fields, exact drawer/sale/piutang money fields.
- [ ] Accept exact decimal-string mutation inputs while temporarily accepting legacy number inputs.
- [ ] Reject conflicting duplicates (`qty` and `qtyExact` both present but different after canonicalization).
- [ ] Canonicalize approval payload from exact strings.
- [ ] Keep legacy response fields derived from canonical exact values during transition, marked deprecated in contract docs.
- [ ] Test old-client compatibility and new exact clients.
- [ ] Run `npm run verify`.

Exit: exact contract exists before schema migration.

### Phase 3 — domain arithmetic cutover on legacy storage

**Files:** `src/payments.ts`, `src/posting.ts`, `src/transfers.ts`, `src/accounting/sale-posting.ts`, `src/accounting/inventory-posting.ts`, read models, reminder engine/service.

- [ ] Make exact sale totals the single authority; remove float totals and epsilon payment/floor comparisons.
- [ ] Replace moving-average valuation with exact row calculation or exact integer/scaled aggregation; prefer correctness first.
- [ ] Replace stock comparisons with exact scaled comparisons.
- [ ] Replace drawer expected/difference arithmetic with bigint minor arithmetic.
- [ ] Replace piutang totals/sorting/message amounts with bigint minor arithmetic.
- [ ] Temporarily derive legacy REAL compatibility writes from exact canonical values if old readers still need them.
- [ ] Add regression tests for fractional quantities, repeating discounts, split payments, change, drawer variance, transfer/reversal valuation, and piutang totals.
- [ ] Run `npm run verify`.

Exit: no business decision depends on binary float arithmetic even if legacy columns remain.

### Phase 4 — schema migration sequence after current v12 and rehearsal

**Files:** future new migration modules under `src/db/`; register in `src/db/schema.ts` only after approval. Do not edit v1-v11 retroactively.

The existing runner already has the right baseline posture for small migrations: `PRAGMA busy_timeout = 1000`, `BEGIN IMMEDIATE`, all migrations inside one transaction, `PRAGMA foreign_key_check`, explicit `COMMIT`, and `ROLLBACK` on error (`src/db/schema.ts` lines 649-681). It does **not** by itself prove multi-process exclusivity beyond SQLite write locking, so future exact-money rehearsal must include concurrent-process behavior rather than assuming no second app/process opens the database.

Recommended migration slices, with numbering provisional rather than fixed:

1. **Next additive migration (provisionally v13+): exact representation where mutation is legal, plus validation metadata, no behavior cutover.** `items`, `cash_sessions`, and reminder outbox rows can receive exact columns because their rows are mutable in the existing design. Immutable evidence tables (`movements`, `sale_documents`, `payment_allocations`) must not receive in-place row backfills because their no-update triggers make that strategy invalid; use staging tables or defer them to rebuild. Do not drop or reinterpret legacy columns in that first additive migration.
2. **Following backfill migration: mutable tables/staging tables.** Convert legacy rows in deterministic batches inside one migration transaction or an explicitly resumable migration design. Record conversion counts and unconvertible rows. If any unconvertible row is outside the owner-approved cleansing rule, migration must fail closed and roll back rather than silently rounding. Immutable evidence backfill goes only into staging/rebuild tables, never updates the original immutable rows.
3. **Following table rebuild/swap migration for immutable operational evidence.** Rebuild `movements`, `sale_documents`, `payment_allocations`, and affected indexes/triggers atomically; recreate `movement_stock` over exact integer quantities; preserve ids, refs, idempotency keys, reversal links, timestamps, actor/device evidence, and sign semantics. Validate trigger recreation because the original no-update/no-delete triggers are intentionally hostile to naive `UPDATE`/`DELETE` backfills.
4. **Following remainder migration for tables and contracts.** Rebuild/convert `items`, `cash_sessions`, `receivable_reminder_outbox_items`, and the exact `receivable_reminder_open_items` source contract. Validate v7 accounting minor-unit consistency; do not “repair” accounting rows unless an owner-approved scale decision proves they are wrong.
5. **Later cleanup migrations only after compatibility window.** Remove deprecated legacy columns/API fields only after backups, restore drills, client rollout, and owner approval. This must not be bundled with first exact-storage cutover.

Backfill rules:

- Legacy operational money is major-unit evidence unless a column-specific audit proves otherwise. Under scale-2 money semantics, whole-rupiah legacy `1000` becomes `100000` minor units.
- `items.price INTEGER` is not already minor units; it is major-unit legacy evidence.
- Legacy quantity and percent `REAL` values are interpreted as exact decimal text only through a documented deterministic conversion. Values exceeding accepted scale are either rejected or cleansed by explicit owner-approved rule; never silently rounded.
- Sale/payment invariants after backfill: per sale, sum allocation minor units equals `total_paid_minor`; `change_amount_minor = max(0,total_paid_minor-total_minor)` under existing document semantics; journal totals remain balanced exactly.
- Movement validation after backfill: row count, signed quantity sum per item/location, direction/location consistency, reversal links, and immutable trigger behavior all match the pre-migration semantic snapshot within the documented conversion rule.

Rollback posture:

- In-transaction failure rolls back schema/data conversion automatically.
- Post-commit rollback is **not** an in-place downgrade. It is restore from verified pre-migration backup plus continuity/restore-gate handling. This matches the v11 backup metadata model (`backup_inventory`, `backup_copies`, `backup_verifications`, `restore_incarnations`, `continuity_markers`) rather than improvising reverse SQL.
- Before production migration, require a verified pre-migration backup and at least one restore-file drill. Record schema version and semantic counts in backup verification metadata.
- A rollback drill must verify that restoring the pre-exact-migration backup into the matching pre-exact-migration app version does not silently run forward migrations in the wrong process.

Concurrency/process-lock posture:

- `BEGIN IMMEDIATE` prevents a second writer from entering the migration write transaction, but the app must also operationally prevent normal POS writes during migration because a writer may either block/fail or write legacy-shaped rows before/after conversion in ways the migration cannot reason about.
- Rehearse two-process startup against the same database: one migrating, one opening normal app traffic. Expected behavior must be written down before implementation; if automatic migration is unsafe for production multi-process startup, production migration becomes an explicit owner-triggered maintenance action instead of ordinary app boot.
- Scheduler/CLI processes such as piutang reminder runs must be stopped or blocked during migration. Otherwise they can write REAL outbox amounts while the migration is converting the same table.
- Backup scheduler/restore operations must not run concurrently with migration. Treat migration as a maintenance window even if SQLite technically serializes writes.

Exit: migration rehearsal passes on realistic legacy copies including dirty fractional data, two-process startup behavior is proven, and rollback means tested backup restore rather than untested reverse migration.

### Phase 5 — storage read/write cutover

**Files:** all affected server modules and DB mapping helpers.

- [ ] Make exact columns canonical writes/reads.
- [ ] Stop reading legacy REAL values as authority.
- [ ] Convert movement stock sums to integer arithmetic.
- [ ] Update inventory valuation/reconciliation to consume exact movement evidence.
- [ ] Update drawer reconciliation to read `difference_minor` directly.
- [ ] Use bigint-safe reads wherever integer money may exceed JS safe integer or exactness must be proven.
- [ ] Run accounting invariant harness, reconciliation tests, and `npm run verify`.

Exit: exact storage is authoritative.

### Phase 6 — client cutover

**Files:** client types, formatters, Kasir/Stock/Transfer/Piutang/admin screens and models.

- [ ] Replace numeric DTOs with exact string/scaled contracts.
- [ ] Keep input as decimal text; validate syntax client-side but treat server validation as authoritative.
- [ ] Remove float sale/payment arithmetic or confine it to non-authoritative preview only if exact behavior is proven identical; preferably use exact preview/server totals.
- [ ] Replace `rupiah(number)` with exact minor-string formatting and unify accounting/approval display conventions.
- [ ] Format quantities exactly without binary float artifacts or meaningless trailing zeros.
- [ ] Update approval screens to validate decimal artifacts as strings/BigInt-safe values.
- [ ] Update piutang display to minor strings.
- [ ] Run client tests and `npm run verify`.

Exit: no client business arithmetic uses JS `number` for money/quantity/rate.

### Phase 7 — piutang exact-native alignment

**Files:** `src/receivable-reminders/*` and future piutang core modules.

- [ ] Convert open-item source contract, digest totals, priority sorting, messages, and outbox evidence to minor units.
- [ ] Decide whether reminder open items remain a projection/view or become real receivable document storage.
- [ ] Build future piutang core exact-native rather than repeating REAL fixtures.
- [ ] Run focused piutang tests and `npm run verify`.

### Phase 8 — compatibility removal and invariant hardening

**Files:** remaining legacy references plus a separate cleanup migration only after backup/audit confirmation.

- [ ] Remove legacy number API fields only after the announced compatibility window.
- [ ] Remove `1e-9` epsilon comparisons and float arithmetic.
- [ ] Remove hot-path repair parsing of REAL legacy values.
- [ ] Drop legacy floating columns only in a separate owner-approved cleanup migration.
- [ ] Add static guard tests for forbidden patterns in domain paths (`qty: number`, `amount: number`, `unitPrice: number`, `discountPercent: number`, new REAL money/quantity columns).
- [ ] Re-run migration rehearsal, backup/restore tests, invariant harness, and `npm run verify`.

Exit: exact representation is the only authority or compatibility shims are explicitly bounded.

## 10. Risk register

| Risk | Impact | Mitigation |
|---|---|---|
| scale-0 vs scale-2 “minor” conflict | factor-100 corruption of thresholds/accounting | explicit owner decision; migration/versioning of policy and approval artifacts |
| legacy REAL noise | backfill may not be exactly representable | rehearsal, cleansing report, fail closed or owner-approved rounding |
| immutable evidence rebuild | historical ledger corruption | preserve ids/refs/hashes/reversal links; semantic checksums; recreate triggers |
| JSON number precision loss | server cannot recover input precision | string API contract before schema cutover |
| SQLite integer width/read mode | silent precision failure/throws | bigint domain type and explicit bigint reads/tests |
| movement sign confusion | outbound stock becomes positive/negative incorrectly | signed storage contract plus magnitude API documentation |
| quantity/percent scale too small | legitimate measurements rejected | owner precision decision and rejection/cleansing report |
| cross-version backup restore | old backup restored into new app or vice versa | schema-version gates, runbook, restore rehearsal |
| concurrent startup/writer during migration | mixed legacy/exact rows or migration failure | maintenance-window posture, process rehearsal, scheduler/CLI stop rule |
| client/server skew | old clients break | dual-accept/dual-response transition with conflict detection |
| approval hash drift | valid approvals invalidated | canonical decimal fixtures and explicit outstanding-approval cutover rule |
| posting idempotency shape drift | same logical retry across deploy conflicts or replays incorrectly | owner-approved idempotency compatibility/versioning rule and replay tests |
| policy threshold semantics | approvals required/skipped incorrectly | audit-visible threshold conversion and boundary tests |
| CSV semantics drift | exported values change units silently | keep `minor` headers explicit; golden CSV tests before/after |
| customer-credit/receivables parallel contract drift | exact-money lane and piutang lanes build incompatible amount types | shared contract decision and boundary tests before either implementation hardens |

## 11. Owner decisions still needed — do not invent

These are explicitly unresolved. They are decision questions for Patrick/owner, not hidden assumptions:

1. **Canonical money minor scale.** Is `minor` always IDR scale 2 (“sen”) as used by accounting, or scale 0 whole rupiah as some approval/policy tests currently imply? Recommendation: scale 2, but this is not decided here.
2. **Policy threshold migration.** Are existing `amount_minor`/`limit_value` values re-interpreted, multiplied by 100, versioned, or manually re-entered after the scale decision?
3. **Quantity precision/scale.** Is fixed scale 6 sufficient for retail quantities, or must quantity store `{coefficient,scale}`/support another precision? What input digits are rejected versus rounded?
4. **Discount percent precision/scale.** Is scale 6 fractional percent digits sufficient for values such as `33.333%`, and how are longer recurring decimals handled?
5. **API compatibility window.** How long must legacy numeric request/response fields remain supported for installed clients, and is there a hard app-version floor?
6. **Legacy REAL cleansing.** If existing rows contain non-representable float noise, fail migration, round half-up, or require manual correction? This must be data-driven from a production-like backup.
7. **Migration execution mode.** Is automatic migration on app boot acceptable, or must exact-money migrations be an explicit owner-triggered maintenance action with POS/scheduler/backup processes stopped?
8. **Rollback acceptance.** Does owner accept backup-restore-only rollback after commit, including downtime/continuity implications documented in backup-restore readiness work?
9. **Receivables boundary.** Should `receivable_reminder_open_items` remain a projection owned by `receivables-core`, a compatibility view owned by reminder integration, or a temporary test-only contract? This must be coordinated with the parallel customer-credit-policy/receivables-core lanes.
10. **Formatting/display semantics.** Should IDR minor scale 2 always display two decimals in accounting, while cashier/retail UI hides trailing `,00`? Formatting is presentation, but consistency expectations need owner/product approval.
11. **Posting idempotency compatibility.** When request wire shape changes from numbers to decimal strings, are pre-deploy `posting_requests` records expired/versioned, translated, or allowed to conflict? Define the operational answer before API cutover.

## 12. Integration risk with parallel customer-credit-policy / receivables-core

The capability map makes `customer-credit-policy` owner of customer/tier/terms/limits/hold and `receivables-core` owner of receivable documents, allocations/tenders, open items, outstanding exact values, and facts consumed by reminders (`docs/specs/2026-12-02-credit-receivables-capability-map.md`). The reminder module must only read those facts and write outbox/ack/follow-up state; it must not mutate receivable documents or payment state.

That boundary is currently not fully implemented in the pinned tree:

- `receivable_reminder_open_items` is not created by production migrations v1-v11; the UI explicitly reports that receivables-core has not yet supplied the contract.
- `src/receivable-reminders/store.ts` reads `original_amount`/`outstanding_amount` as `Number` from that external contract.
- `receivable_reminder_outbox_items.amount` is a v10 `REAL` durable copy (`src/db/schema.ts` lines 513-529).
- `PiutangScreen` formats amounts through the legacy `rupiah(number)` path.
- `docs/specs/2026-12-03-customer-credit-policy.md` exists in the pinned tree as the parallel policy contract lane.

Integration requirements:

1. Do not let this exact-money migration freeze a reminder-specific money representation independently of `receivables-core`. Exact minor-unit shape and scale must be the same across sale, journal, open receivables, reminder digest, and outbox.
2. Do not migrate `receivable_reminder_open_items` as though it were authoritative production schema. It is an integration contract/projection until receivables-core lands.
3. Coordinate schema sequencing with any parallel customer-credit-policy or receivables-core migration. Numeric migration version numbers must not assume those lanes are merged; conflict resolution must happen at integration time with owner awareness.
4. If receivables-core introduces exact-native documents before exact-money schema migration, reminder migration can become a projection rewrite rather than a data cleanse. If it does not, reminder outbox still needs its own conversion because v10 rows are durable evidence.
5. Customer credit limits and financed amounts are money semantics even when they originate in customer-credit-policy. They must use the same money scale and canonical minor type; otherwise credit enforcement can differ from sale/journal reality by factor 100 or rounding behavior.
6. Reminder scheduler/CLI must be included in migration process-lock planning because it can write outbox rows outside the POS request path.
7. `customer-credit-policy` requires race-free projected-limit evaluation (`docs/specs/2026-12-03-customer-credit-policy.md`). Its transaction/locking strategy must be designed together with exact-money posting and migration locking; otherwise concurrent credit sales can either bypass limits or migration maintenance assumptions can be invalidated by a parallel lane.

## 13. Test plan invariants

The future implementation test plan must prove these invariants, not merely update expectations mechanically:

1. **No float rounding authority:** no sale total, payment sufficiency, stock comparison, valuation, drawer variance, policy threshold, approval amount, or piutang total is decided by binary floating arithmetic or epsilon tolerance.
2. **Journal balance exact:** every posted/corrected journal has exact debit sum equal exact credit sum; no plug account is introduced to mask rounding.
3. **Sale identity exact:** `sum(paymentsMinor) - changeMinor = collectibleMinor = sum(netLineMinor)` under the accounting-core rule, with zero tolerance.
4. **Quantity conservation:** signed exact sum of movements per item/location equals stock read model; transfers have equal magnitude outbound/inbound; reversals negate exact original quantities.
5. **Money round-trip:** API decimal string → domain bigint → SQLite INTEGER → bigint-safe read → API decimal string preserves exact value, including values beyond JS safe integer.
6. **CSV compatibility:** accounting CSV exports continue to use explicit `minor` headers and string minor values; inventory quantity CSV values remain exact decimal strings. `csvText` currently serializes rows directly (`src/client/screens/admin/accounting-model.ts` lines 118-126), while report columns already label money as minor (`AccountingScreen.tsx` lines 272-307); golden CSV tests must pin this before changing API/types.
7. **API compatibility:** during transition, legacy numeric fields and exact string fields are consistent; mixed conflicting input is rejected; removal of legacy fields is covered by contract tests only after the compatibility window.
8. **Rupiah formatting:** negative sign placement, thousand grouping, decimal scale, hidden trailing-zero policy, and exact large minor values are tested without passing through `Number`. Current legacy `rupiah(number)` behavior is only the old baseline, not the target authority.
9. **Legacy DB migration:** pre-migration fixture database with integer rupiah, fractional quantity, repeating discount, reversal rows, open/closed drawer sessions, split payments, null cost/price, reminder outbox rows, and dirty float noise migrates deterministically or fails with an actionable cleansing report.
10. **Rollback/restore:** backup created before migration restores into a matching pre-migration app and passes semantic counts; post-migration backup restores into post-migration app. No reverse SQL downgrade is assumed.
11. **Concurrency/process lock:** migration under two app processes and a scheduler/CLI writer either completes safely with documented blocking or fails closed without mixed writes.
12. **Approval/policy exactness:** repeating decimal and half-up boundary cases such as the existing `4999.5` fixture remain exact after canonical scale migration; payload hashes are stable for canonical equivalent inputs and change for material differences.
13. **Piutang exactness:** open-item outstanding values, bucket totals, priority totals, rendered messages, API digest, UI display, and durable outbox amounts agree exactly.
14. **Idempotency/canonical JSON compatibility:** bigint never enters canonical/audit/result JSON; decimal strings have one canonical form; replay/conflict behavior across pre- and post-migration request shapes follows the owner-approved rule.

## 14. Safest implementation slice recommendation

The safest first implementation slice is **not schema migration**. It is:

1. owner decision record for canonical scale/precision/compatibility questions in section 11;
2. exact numeric primitives plus contract tests;
3. API exact-field expansion and domain exact arithmetic on top of legacy storage, without changing v1-v11 schema semantics;
4. migration rehearsal design only after exact behavior is already the runtime authority.

This order minimizes irreversible data risk. It lets the system prove exact behavior, compatibility, formatting, journal balance, and piutang/accounting integration before touching immutable historical rows. The first schema migration should be attempted only after those slices are green and a production-like backup has been rehearsed with conversion/cleansing reports.

Within that recommendation, the safest concrete first task after owner decisions is money-only exact primitives + sale/drawer API contract expansion. Quantity/percent storage migration should follow only after sale and drawer money semantics are stable, because quantity and percent have separate precision decisions and should not be forced through the same scale contract.

## 15. Immediate safe next actions

No production implementation is authorized here. Recommended next documentation/governance actions:

1. Patrick answers section 11 decision questions; the answers should be recorded in a decision document before implementation.
2. Coordinate the scale/contract answer with the parallel `customer-credit-policy` and `receivables-core` lanes before either side hardens API/schema types.
3. If implementation is later approved, start with section 14's safest slice, serially, in a fresh execution lane using TDD; do not begin by editing schema migrations.
4. Re-run this inventory if the implementation baseline moves beyond `40dd176bf14e79547f9ee3e6ada797403617a625`.

## 16. Verification performed for this analysis

- Verified `git rev-parse HEAD` equals `40dd176bf14e79547f9ee3e6ada797403617a625`.
- Read required exact-number and SQLite bigint helpers.
- Inspected schema migrations v1-v11, including migration runner lines 649-681, v10 reminder outbox lines 513-529, and v11 backup metadata lines 552-640.
- Inspected posting, payments, transfers, operational/accounting read models, accounting posting/reconciliation, HTTP routes, piutang reminder modules, client types/models/screens/formatters, CSV export construction, and numeric tests.
- Re-read capability-map and receivables-core references relevant to parallel customer-credit-policy/receivables integration.
- This is docs-only verification; `npm run verify` was not run because no source, migration, test, package, or executable file was changed.
- No production source file, migration file, test file, or package file was modified.
